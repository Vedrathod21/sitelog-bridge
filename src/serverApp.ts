import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import { z } from 'zod';
import { SiteLogService } from './lib/service.ts';
import type { ActorContext } from './lib/service.ts';
import {
  EXPORT_TEMPLATES,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  SAMPLE_PAPER_LOG,
  hasPermission,
  toCents,
} from './lib/models.ts';
import type { ExportTemplateId, PayType, RolePermission, UserRole } from './lib/models.ts';
import { buildPrintableReportHtml } from './lib/exportEngine.ts';
import { suggestCostCodes } from './lib/costCodeSuggest.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteProviderToken,
  getProviderToken,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveProviderToken,
} from './lib/oauthHelpers.ts';
import {
  CONNECTOR_MAP,
  buildAuthorizeUrl,
  buildConnectorStatusList,
  computeSyncIdempotencyKey,
  dispatchLiveSync,
  exchangeAuthorizationCode,
  resolveSyncEndpoint,
} from './lib/integrations.ts';
import type { ConnectorId } from './lib/integrations.ts';

const service = new SiteLogService({ seedDemo: true });
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '16mb' }));
app.use(cookieParser());

// Global security headers for Node/Express runtime (matches Vercel config)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  next();
});

const rateBuckets = new Map<string, number[]>();
function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number): express.RequestHandler {
  return (req, res, next) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${bucketName}:${clientIp}`;
    const existing = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (existing.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    existing.push(now);
    rateBuckets.set(key, existing);
    // Bound map growth
    if (rateBuckets.size > 5000) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey) rateBuckets.delete(oldestKey);
    }
    next();
  };
}

const aiRateLimit = createRateLimiter('ai', 30, 60_000);
const sensitiveOpLimit = createRateLimiter('sensitive', 60, 60_000);

const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  partitioned: true,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  partitioned: true,
  path: '/auth/callback',
};

const ALLOWED_ROLES = Object.keys(ROLE_LABELS) as UserRole[];
const ALLOWED_OCR_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const ALLOWED_TEMPLATE_IDS = new Set<ExportTemplateId>(
  EXPORT_TEMPLATES.map((t) => t.id),
);

function paramStr(value: string | string[] | undefined): string {
  return Array.isArray(value) ? String(value[0] ?? '') : String(value ?? '');
}

function getActor(req: express.Request): ActorContext {
  const rawRole = String(req.header('x-sitelog-role') || 'super_admin');
  const role: UserRole = ALLOWED_ROLES.includes(rawRole as UserRole)
    ? (rawRole as UserRole)
    : 'viewer';
  const name = String(req.header('x-sitelog-actor') || ROLE_LABELS[role]).slice(0, 80);
  return { name, role };
}

function sanitizeDownloadFilename(rawName: string, fallback = 'sitelog_export'): string {
  const cleaned = String(rawName || '')
    .replace(/[\r\n\0"';\\]/g, '_')
    .replace(/\.\.+/g, '.')
    .split('/')
    .pop()!
    .trim()
    .replace(/[^\w.\- ]+/g, '_')
    .replace(/\s+/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback;
  }
  return cleaned.slice(0, 140);
}

function setDownloadHeaders(
  res: express.Response,
  contentType: string,
  filename: string,
  disposition: 'attachment' | 'inline' = 'attachment',
) {
  const safe = sanitizeDownloadFilename(filename);
  const asciiFallback = safe.replace(/[^\x20-\x7e]/g, '_');
  res.setHeader('Content-Type', contentType);
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safe)}`,
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
}

function requirePermission(permission: RolePermission): express.RequestHandler {
  return (req, res, next) => {
    const actor = getActor(req);
    if (!hasPermission(actor.role, permission)) {
      res.status(403).json({
        error: `Role "${ROLE_LABELS[actor.role]}" does not have permission "${permission}".`,
        code: 'FORBIDDEN',
        required_permissions: [permission],
      });
      return;
    }
    next();
  };
}

function requireAnyPermission(...permissions: RolePermission[]): express.RequestHandler {
  return (req, res, next) => {
    const actor = getActor(req);
    if (
      permissions.length === 0 ||
      !permissions.some((permission) => hasPermission(actor.role, permission))
    ) {
      res.status(403).json({
        error: `Role "${ROLE_LABELS[actor.role]}" lacks permission (${permissions.join(' or ')}).`,
        code: 'FORBIDDEN',
        required_permissions: permissions,
      });
      return;
    }
    next();
  };
}

function handleApiError(res: express.Response, err: unknown, fallback = 'Internal server error') {
  const e = err as Error & { status?: number; code?: string };
  const status = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
  console.error('[SITELOG API]', e?.message || err);
  res.status(status).json({
    error: e?.message || fallback,
    code: e?.code || undefined,
  });
}

// Health & Meta
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'sitelog-bridge',
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
    version: '2.0.0',
    ai_configured: Boolean(process.env.GEMINI_API_KEY),
    storage: service.getStorageMode(),
  });
});

app.get('/api/meta', (_req, res) => {
  res.json({
    roles: ALLOWED_ROLES.map((id) => ({
      id,
      label: ROLE_LABELS[id],
      permissions: ROLE_PERMISSIONS[id],
    })),
    export_templates: EXPORT_TEMPLATES,
    ai_configured: Boolean(process.env.GEMINI_API_KEY),
    payroll_policy: service.getPayrollPolicy(),
  });
});

app.get('/api/sample-paper', (_req, res) => {
  res.json({ raw_text: SAMPLE_PAPER_LOG });
});

// Dashboard Analytics (100% live from records)
app.get('/api/dashboard', requirePermission('logs:read'), (req, res) => {
  const project_id = req.query.project_id ? String(req.query.project_id) : undefined;
  const date_from = req.query.date_from ? String(req.query.date_from) : undefined;
  const date_to = req.query.date_to ? String(req.query.date_to) : undefined;
  res.json({
    metrics: service.getDashboardMetrics({ project_id, date_from, date_to }),
    payroll_policy: service.getPayrollPolicy(),
  });
});

// Deterministic Site Intelligence (health scores, combined labor+expense variance, risk signals)
app.get('/api/intelligence', requirePermission('logs:read'), (req, res) => {
  const project_id = req.query.project_id ? String(req.query.project_id) : undefined;
  res.json({
    intelligence: service.getSiteIntelligence(project_id),
  });
});

// Payroll Policy
app.get('/api/policy', requirePermission('logs:read'), (_req, res) => {
  res.json({ policy: service.getPayrollPolicy() });
});

app.patch('/api/policy', requirePermission('settings:write'), (req, res) => {
  const schema = z.object({
    policy_name: z.string().min(1).max(120).optional(),
    regular_daily_limit: z.number().min(1).max(16).optional(),
    ot_multiplier: z.number().min(1).max(4).optional(),
    dt_multiplier: z.number().min(1).max(5).optional(),
    warning_daily_hours: z.number().min(4).max(24).optional(),
    hard_daily_limit: z.number().min(8).max(24).optional(),
    currency: z.string().length(3).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid policy' });
    return;
  }
  const policy = service.updatePayrollPolicy(parsed.data, getActor(req));
  res.json({ policy });
});

// Projects & Milestones
app.get('/api/projects', requirePermission('logs:read'), (_req, res) => {
  res.json({ projects: service.listProjects(), milestones: service.listMilestones() });
});

app.post('/api/projects', requirePermission('projects:write'), (req, res) => {
  const schema = z.object({
    project_id: z.string().min(1).max(40),
    project_name: z.string().min(1).max(120),
    location: z.string().max(120).optional(),
    manager: z.string().max(80).optional(),
    superintendent: z.string().max(80).optional(),
    status: z.enum(['active', 'on_hold', 'completed']).optional(),
    budget_dollars: z.number().min(0).nullable().optional(),
    start_date: z.string().max(20).optional(),
    target_end_date: z.string().max(20).optional(),
    progress_pct: z.number().min(0).max(100).optional(),
    notes: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project' });
    return;
  }
  const { budget_dollars, ...rest } = parsed.data;
  const project = service.upsertProject(
    {
      ...rest,
      budget_cents:
        budget_dollars === undefined
          ? undefined
          : budget_dollars === null
            ? null
            : toCents(budget_dollars),
    },
    getActor(req),
  );
  res.status(201).json({ project, projects: service.listProjects() });
});

app.post('/api/milestones', requirePermission('projects:write'), (req, res) => {
  const schema = z.object({
    project_id: z.string().min(1),
    title: z.string().min(1).max(160),
    owner: z.string().max(80).optional(),
    start_date: z.string().max(20).optional(),
    due_date: z.string().max(20).optional(),
    depends_on: z.array(z.string().max(60)).max(20).optional(),
    progress_pct: z.number().min(0).max(100).optional(),
    status: z.enum(['pending', 'in_progress', 'completed', 'delayed']).optional(),
    notes: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid milestone' });
    return;
  }
  const milestone = service.addMilestone(parsed.data, getActor(req));
  res.status(201).json({ milestone, milestones: service.listMilestones() });
});

app.patch('/api/milestones/:milestoneId', requirePermission('projects:write'), (req, res) => {
  const schema = z.object({
    title: z.string().min(1).max(160).optional(),
    owner: z.string().max(80).optional(),
    start_date: z.string().max(20).optional(),
    due_date: z.string().max(20).optional(),
    depends_on: z.array(z.string().max(60)).max(20).optional(),
    progress_pct: z.number().min(0).max(100).optional(),
    status: z.enum(['pending', 'in_progress', 'completed', 'delayed']).optional(),
    notes: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid milestone update' });
    return;
  }
  const updated = service.updateMilestone(
    paramStr(req.params.milestoneId),
    parsed.data,
    getActor(req),
  );
  if (!updated) {
    res.status(404).json({ error: 'Milestone not found' });
    return;
  }
  res.json({ milestone: updated, milestones: service.listMilestones() });
});

app.delete('/api/milestones/:milestoneId', requirePermission('projects:write'), (req, res) => {
  const ok = service.deleteMilestone(paramStr(req.params.milestoneId), getActor(req));
  if (!ok) {
    res.status(404).json({ error: 'Milestone not found' });
    return;
  }
  res.json({ ok: true, milestones: service.listMilestones() });
});

// Cost Codes, Budgets & Expenses
app.get('/api/cost-codes/suggest', requirePermission('logs:read'), (req, res) => {
  const text = String(req.query.text ?? '').slice(0, 1000);
  res.json({
    suggestions: suggestCostCodes(text, service.listCostCodes(), 3),
    note: 'Deterministic keyword suggestion — human confirmation required.',
  });
});

app.get('/api/cost-codes', requirePermission('logs:read'), (_req, res) => {
  res.json({ cost_codes: service.listCostCodes() });
});

app.post('/api/cost-codes', requirePermission('costs:write'), (req, res) => {
  const schema = z.object({
    code: z.string().min(1).max(30),
    description: z.string().min(1).max(160),
    phase: z.string().max(60).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid cost code' });
    return;
  }
  const cc = service.addCostCode(
    parsed.data.code,
    parsed.data.description,
    parsed.data.phase || null,
    getActor(req),
  );
  res.status(201).json({ cost_code: cc, cost_codes: service.listCostCodes() });
});

app.get('/api/costs', requirePermission('costs:read'), (req, res) => {
  const project_id = req.query.project_id ? String(req.query.project_id) : undefined;
  res.json({
    budgets: service.listBudgets(project_id),
    expenses: service.listExpenses(project_id),
    metrics: service.getDashboardMetrics({ project_id }),
    policy: service.getPayrollPolicy(),
  });
});

app.post('/api/budgets', requirePermission('costs:write'), (req, res) => {
  const schema = z.object({
    project_id: z.string().min(1),
    cost_code: z.string().min(1),
    budget_dollars: z.number().min(0),
    planned_hours: z.number().min(0).default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid budget' });
    return;
  }
  const budget = service.upsertBudget(
    {
      project_id: parsed.data.project_id,
      cost_code: parsed.data.cost_code,
      budget_cents: toCents(parsed.data.budget_dollars),
      planned_hours: parsed.data.planned_hours,
    },
    getActor(req),
  );
  res.status(201).json({ budget, budgets: service.listBudgets() });
});

app.post('/api/expenses', requirePermission('costs:write'), (req, res) => {
  const schema = z.object({
    project_id: z.string().min(1),
    cost_code: z.string().min(1),
    expense_date: z.string().optional(),
    category: z.enum(['material', 'equipment', 'subcontractor', 'overhead', 'other']),
    vendor: z.string().min(1).max(120),
    description: z.string().min(1).max(300),
    amount_dollars: z.number().min(0.01),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense' });
    return;
  }
  const expense = service.addExpense(
    {
      project_id: parsed.data.project_id,
      cost_code: parsed.data.cost_code,
      expense_date: parsed.data.expense_date,
      category: parsed.data.category,
      vendor: parsed.data.vendor,
      description: parsed.data.description,
      amount_cents: toCents(parsed.data.amount_dollars),
    },
    getActor(req),
  );
  res.status(201).json({ expense, expenses: service.listExpenses() });
});

app.delete('/api/expenses/:expenseId', requirePermission('costs:write'), (req, res) => {
  const ok = service.deleteExpense(paramStr(req.params.expenseId), getActor(req));
  if (!ok) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }
  res.json({ ok: true, expenses: service.listExpenses() });
});

// Workers
app.get('/api/workers', requirePermission('logs:read'), (_req, res) => {
  res.json({ workers: service.listWorkers() });
});

app.post('/api/workers', requirePermission('workforce:write'), (req, res) => {
  const schema = z.object({
    employee_id: z.string().min(1).max(30),
    name: z.string().min(1).max(120),
    classification: z.string().max(80).nullable().optional(),
    union: z.string().max(80).nullable().optional(),
    default_rate: z.number().min(0).max(500).nullable().optional(),
    shift: z.string().max(40).nullable().optional(),
    availability: z.enum(['available', 'assigned', 'on_leave', 'inactive']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid worker' });
    return;
  }
  const worker = service.addWorker(
    parsed.data.employee_id,
    parsed.data.name,
    parsed.data.classification ?? null,
    parsed.data.union ?? null,
    parsed.data.default_rate !== undefined ? parsed.data.default_rate : undefined,
    parsed.data.shift ?? null,
    parsed.data.availability,
    getActor(req),
  );
  res.status(201).json({ worker, workers: service.listWorkers() });
});

// Daily Logs
app.get('/api/logs', requirePermission('logs:read'), (req, res) => {
  const project_id = req.query.project_id ? String(req.query.project_id) : undefined;
  const logs = service.listLogs(project_id).map((log) => ({
    ...log,
    validation_issues: service.validate(log.log_id),
  }));
  res.json({ logs });
});

app.get('/api/logs/:logId', requirePermission('logs:read'), (req, res) => {
  const log = service.getLog(paramStr(req.params.logId));
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  res.json({ log, issues: service.validate(log.log_id) });
});

app.post('/api/logs', requirePermission('logs:write'), (req, res) => {
  const schema = z.object({
    project_id: z.string().min(1).max(40),
    project_name: z.string().min(1).max(120),
    log_date: z.string().optional(),
    superintendent: z.string().max(80).optional(),
    weather: z.string().max(80).optional(),
    temperature: z.string().max(30).optional(),
    work_performed: z.string().max(2000).optional(),
    delays: z.string().max(1000).optional(),
    safety_notes: z.string().max(1000).optional(),
    equipment: z.string().max(1000).optional(),
    materials_received: z.string().max(1000).optional(),
    visitors: z.string().max(500).optional(),
    client_request_id: z.string().min(4).max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid daily log' });
    return;
  }
  const existed = parsed.data.client_request_id
    ? service.listLogs().some((l) => l.client_request_id === parsed.data.client_request_id)
    : false;
  const log = service.createLog(parsed.data, getActor(req));
  res.status(existed ? 200 : 201).json({
    log,
    deduplicated: existed,
    issues: service.validate(log.log_id),
  });
});

app.post('/api/logs/ingest', sensitiveOpLimit, requirePermission('logs:write'), (req, res) => {
  const schema = z.object({
    raw_text: z.string().trim().min(1, 'raw_text is required').max(50000),
    project_id: z.string().trim().min(1).max(40).default('PRJ-2026-014'),
    project_name: z.string().trim().min(1).max(120).default('Downtown Commercial Tower'),
    log_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'log_date must be YYYY-MM-DD')
      .optional(),
    allow_duplicate: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'raw_text is required' });
    return;
  }
  const { raw_text, project_id, project_name, log_date, allow_duplicate } = parsed.data;
  if (!allow_duplicate) {
    const dup = service.findDuplicateOcrDocument(raw_text);
    if (dup) {
      res.status(409).json({
        error: `Duplicate document detected (already ingested as doc #${dup.doc_id} on ${dup.created_at.slice(0, 10)}).`,
        duplicate_doc_id: dup.doc_id,
        linked_log_id: dup.linked_log_id,
      });
      return;
    }
  }

  const log = service.ingestPaperText(raw_text, project_id, project_name, log_date, getActor(req));
  res.status(201).json({ log, issues: service.validate(log.log_id) });
});

const HYDRATE_SAFE_ID_REGEX = /^(?!.*\.\.)[^\s\\/\0]+$/;
const HYDRATE_PAY_TYPE_ENUM = z.enum([
  'regular',
  'overtime',
  'doubletime',
  'double_time',
  'prevailing',
  'travel',
]);
const HYDRATE_ENTRY_SCHEMA = z.object({
  entry_id: z.string().trim().min(1).max(60).regex(HYDRATE_SAFE_ID_REGEX, 'Invalid entry_id'),
  employee_id: z.string().trim().min(1).max(40),
  employee_name: z.string().max(120).optional().default(''),
  project_id: z.string().max(40).optional(),
  project_name: z.string().max(120).optional(),
  cost_code: z.string().max(40).optional().default(''),
  cost_code_desc: z.string().max(160).optional().default(''),
  work_date: z.string().max(20).optional(),
  hours_regular: z.number().min(0).max(24),
  hours_ot: z.number().min(0).max(24),
  hours_dt: z.number().min(0).max(24),
  pay_type: HYDRATE_PAY_TYPE_ENUM.optional(),
  notes: z.string().max(500).optional(),
  classification: z.string().max(80).optional(),
  status: z.enum(['draft', 'submitted', 'approved', 'exported']).optional(),
  source: z.string().max(40).optional(),
  created_at: z.string().max(40).optional(),
  approved_by: z.string().max(80).nullable().optional(),
  approved_at: z.string().max(40).nullable().optional(),
  confidence: z.number().nullable().optional(),
  review_flagged: z.boolean().optional(),
});
const HYDRATE_LOG_SNAPSHOT_SCHEMA = z.object({
  log_id: z.string().trim().min(1).max(60).regex(HYDRATE_SAFE_ID_REGEX, 'Invalid log_id'),
  project_id: z.string().trim().min(1).max(40).regex(HYDRATE_SAFE_ID_REGEX, 'Invalid project_id'),
  project_name: z.string().trim().min(1).max(120),
  log_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid log_date')
    .optional(),
  weather: z.string().max(120).optional(),
  temperature: z.string().max(40).nullable().optional(),
  site_conditions: z.string().max(500).optional(),
  work_performed: z.string().max(4000).optional(),
  delays: z.string().max(2000).optional(),
  safety_notes: z.string().max(2000).optional(),
  visitors: z.string().max(1000).optional(),
  equipment: z.string().max(2000).optional(),
  materials_received: z.string().max(2000).optional(),
  superintendent: z.string().max(80).optional(),
  status: z.enum(['draft', 'submitted', 'approved', 'exported']).optional(),
  source: z.string().max(40).optional(),
  created_at: z.string().max(40).optional(),
  ocr_raw_text: z.string().max(20000).nullable().optional(),
  ocr_doc_id: z.string().max(60).nullable().optional(),
  client_request_id: z.string().max(100).nullable().optional(),
  entries: z.array(HYDRATE_ENTRY_SCHEMA).max(500).default([]),
});

function hydrateValidatedLog(
  rawLog: z.infer<typeof HYDRATE_LOG_SNAPSHOT_SCHEMA>,
  actor: ActorContext,
) {
  const normalizedInput = {
    ...rawLog,
    entries: rawLog.entries.map((entry) => ({
      ...entry,
      pay_type: (entry.pay_type === 'double_time' ? 'doubletime' : entry.pay_type) as PayType | undefined,
    })),
  };
  return service.hydrateLog(normalizedInput, actor);
}

function maybeHydrateFromBody(req: express.Request, targetLogId: string): void {
  if (service.getLog(targetLogId)) return;
  const candidate = (req.body as { log_snapshot?: unknown } | undefined)?.log_snapshot;
  if (!candidate || typeof candidate !== 'object') return;
  const actor = getActor(req);
  if (!hasPermission(actor.role, 'logs:write') && !hasPermission(actor.role, 'exports:run')) {
    return;
  }
  const parsed = HYDRATE_LOG_SNAPSHOT_SCHEMA.safeParse(candidate);
  if (!parsed.success || parsed.data.log_id !== targetLogId) return;
  hydrateValidatedLog(parsed.data, actor);
}

app.post('/api/logs/hydrate', requireAnyPermission('logs:write', 'exports:run'), (req, res) => {
  try {
    const schema = z.object({ log: HYDRATE_LOG_SNAPSHOT_SCHEMA });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid log snapshot' });
      return;
    }
    const log = hydrateValidatedLog(parsed.data.log, getActor(req));
    res.json({ log, issues: service.validate(log.log_id) });
  } catch (err) {
    handleApiError(res, err, 'Failed to hydrate daily log');
  }
});

// Real Multimodal Document OCR (Photo / PDF via Gemini)
app.get('/api/ocr/documents', requirePermission('logs:read'), (_req, res) => {
  res.json({ documents: service.listOcrDocuments() });
});

app.post('/api/ocr/extract', aiRateLimit, requirePermission('logs:write'), async (req, res) => {
  try {
    const base64Data = String(req.body?.base64_data ?? '').trim();
    const mimeType = String(req.body?.mime_type ?? '').trim().toLowerCase();
    const filename = String(req.body?.filename ?? 'uploaded_log').replace(/[^\w.\- ]/g, '_').slice(0, 120);
    const project_id = String(req.body?.project_id || 'PRJ-2026-014').trim();
    const project_name = String(req.body?.project_name || 'Downtown Commercial Tower').trim();
    const fallbackDate = String(req.body?.log_date || new Date().toISOString().slice(0, 10));
    const allowDuplicate = Boolean(req.body?.allow_duplicate);

    if (!base64Data) {
      res.status(400).json({ error: 'Uploaded file content is empty.' });
      return;
    }
    if (!ALLOWED_OCR_MIME.has(mimeType)) {
      res.status(400).json({
        error: 'Unsupported file type. Upload a JPG, PNG, WEBP image or PDF document.',
      });
      return;
    }
    const approxBytes = Math.floor((base64Data.length * 3) / 4);
    if (approxBytes > 10 * 1024 * 1024) {
      res.status(413).json({ error: 'File exceeds the 10 MB upload limit.' });
      return;
    }
    if (!allowDuplicate) {
      const dup = service.findDuplicateOcrDocument(base64Data);
      if (dup) {
        res.status(409).json({
          error: `Duplicate document detected (matches doc #${dup.doc_id} uploaded ${dup.created_at.slice(0, 10)}).`,
          duplicate_doc_id: dup.doc_id,
          linked_log_id: dup.linked_log_id,
        });
        return;
      }
    }

    const { extractDocumentWithGemini } = await import('./lib/aiService.ts');
    const extracted = await extractDocumentWithGemini({
      base64Data,
      mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      filename,
      workers: service.listWorkers(),
      costCodes: service.listCostCodes(),
    });

    const { log, document } = service.ingestAiExtractedLog(
      {
        project_id: extracted.project_id || project_id,
        project_name: extracted.project_name || project_name,
        log_date: extracted.log_date || fallbackDate,
        weather: extracted.weather || '',
        temperature: extracted.temperature || null,
        superintendent: extracted.superintendent || '',
        work_performed: extracted.work_performed || '',
        delays: extracted.delays || '',
        safety_notes: extracted.safety_notes || '',
        equipment: extracted.equipment || '',
        materials_received: extracted.materials_received || '',
        raw_text: extracted.raw_text || '',
        filename,
        mime_type: mimeType,
        size_bytes: approxBytes,
        base64HashSource: base64Data,
        overall_confidence: extracted.overall_confidence,
        flagged_fields: extracted.flagged_fields,
        entries: extracted.entries,
      },
      getActor(req),
    );

    res.status(201).json({
      log,
      document,
      issues: service.validate(log.log_id),
    });
  } catch (err) {
    handleApiError(res, err, 'Failed to process document with AI OCR.');
  }
});

app.patch('/api/logs/:logId', requirePermission('logs:write'), (req, res) => {
  const schema = z.object({
    project_id: z.string().min(1).max(40).optional(),
    project_name: z.string().min(1).max(120).optional(),
    log_date: z.string().max(20).optional(),
    weather: z.string().max(80).optional(),
    temperature: z.string().max(30).nullable().optional(),
    superintendent: z.string().max(80).optional(),
    work_performed: z.string().max(4000).optional(),
    delays: z.string().max(2000).optional(),
    safety_notes: z.string().max(2000).optional(),
    site_conditions: z.string().max(1000).optional(),
    equipment: z.string().max(2000).optional(),
    materials_received: z.string().max(2000).optional(),
    visitors: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid daily log update' });
    return;
  }
  const targetLogId = paramStr(req.params.logId);
  maybeHydrateFromBody(req, targetLogId);
  const log = service.updateLogMeta(
    targetLogId,
    parsed.data,
    getActor(req),
  );
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  res.json({ log, issues: service.validate(log.log_id) });
});

// Time Entries
app.post('/api/logs/:logId/entries', requirePermission('logs:write'), (req, res) => {
  const schema = z.object({
    employee_id: z.string().min(1).max(40),
    employee_name: z.string().max(120).optional(),
    cost_code: z.string().max(40).optional().default(''),
    hours_regular: z.number().min(0).max(24).optional().default(0),
    hours_ot: z.number().min(0).max(24).optional().default(0),
    hours_dt: z.number().min(0).max(24).optional().default(0),
    pay_type: z
      .enum(['regular', 'overtime', 'doubletime', 'double_time', 'prevailing', 'travel'])
      .optional()
      .default('regular'),
    notes: z.string().max(500).optional().default(''),
    source: z.string().max(40).optional().default('manual'),
  });
  const parsed = schema.safeParse({
    ...req.body,
    hours_regular: req.body?.hours_regular !== undefined ? Number(req.body.hours_regular) : undefined,
    hours_ot: req.body?.hours_ot !== undefined ? Number(req.body.hours_ot) : undefined,
    hours_dt: req.body?.hours_dt !== undefined ? Number(req.body.hours_dt) : undefined,
  });
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid time entry' });
    return;
  }
  const logId = paramStr(req.params.logId);
  maybeHydrateFromBody(req, logId);
  const normalizedPayType: PayType =
    parsed.data.pay_type === 'double_time' ? 'doubletime' : parsed.data.pay_type;
  const entry = service.addTimeEntry(
    logId,
    {
      ...parsed.data,
      pay_type: normalizedPayType,
    },
    getActor(req),
  );
  if (!entry) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  const log = service.getLog(logId)!;
  res.status(201).json({ entry, log, issues: service.validate(log.log_id) });
});

app.patch('/api/logs/:logId/entries/:entryId', requirePermission('logs:write'), (req, res) => {
  const schema = z.object({
    employee_id: z.string().min(1).max(40).optional(),
    cost_code: z.string().max(40).optional(),
    hours_regular: z.number().min(0).max(24).optional(),
    hours_ot: z.number().min(0).max(24).optional(),
    hours_dt: z.number().min(0).max(24).optional(),
    pay_type: z
      .enum(['regular', 'overtime', 'doubletime', 'double_time', 'prevailing', 'travel'])
      .optional(),
    notes: z.string().max(500).optional(),
    review_flagged: z.boolean().optional(),
  });
  const parsed = schema.safeParse({
    ...req.body,
    hours_regular: req.body?.hours_regular !== undefined ? Number(req.body.hours_regular) : undefined,
    hours_ot: req.body?.hours_ot !== undefined ? Number(req.body.hours_ot) : undefined,
    hours_dt: req.body?.hours_dt !== undefined ? Number(req.body.hours_dt) : undefined,
  });
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid time entry update' });
    return;
  }
  const logId = paramStr(req.params.logId);
  const entryId = paramStr(req.params.entryId);
  maybeHydrateFromBody(req, logId);
  const normalizedPayType = parsed.data.pay_type
    ? ((parsed.data.pay_type === 'double_time' ? 'doubletime' : parsed.data.pay_type) as PayType)
    : undefined;
  const entry = service.updateTimeEntry(
    logId,
    entryId,
    {
      ...parsed.data,
      pay_type: normalizedPayType,
    },
    getActor(req),
  );
  if (!entry) {
    res.status(404).json({ error: 'Entry not found' });
    return;
  }
  const log = service.getLog(logId)!;
  res.json({ entry, log, issues: service.validate(log.log_id) });
});

app.delete('/api/logs/:logId/entries/:entryId', requirePermission('logs:write'), (req, res) => {
  const logId = paramStr(req.params.logId);
  const entryId = paramStr(req.params.entryId);
  maybeHydrateFromBody(req, logId);
  const ok = service.deleteTimeEntry(logId, entryId, getActor(req));
  if (!ok) {
    res.status(404).json({ error: 'Entry not found' });
    return;
  }
  const log = service.getLog(logId)!;
  res.json({ ok: true, log, issues: service.validate(log.log_id) });
});

// Validation, Approval, Exports
app.post('/api/logs/:logId/validate', requirePermission('logs:read'), (req, res) => {
  const logId = paramStr(req.params.logId);
  maybeHydrateFromBody(req, logId);
  const log = service.getLog(logId);
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  const issues = service.validate(log.log_id);
  res.json({ valid: issues.length === 0, issues });
});

app.post('/api/logs/:logId/approve', requirePermission('logs:approve'), (req, res) => {
  const schema = z.object({
    approved_by: z.string().trim().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid approver name' });
    return;
  }
  const actor = getActor(req);
  const logId = paramStr(req.params.logId);
  maybeHydrateFromBody(req, logId);
  const approvedBy = parsed.data.approved_by || actor.name || 'Superintendent';
  const log = service.approve(logId, approvedBy, actor);
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  res.json({ log, issues: service.validate(log.log_id) });
});

app.get('/api/exports/history', requirePermission('logs:read'), (req, res) => {
  const project_id = req.query.project_id ? String(req.query.project_id) : undefined;
  res.json({
    history: service.listExportHistory(project_id),
    templates: EXPORT_TEMPLATES,
  });
});

function sendExportPreview(
  res: express.Response,
  logId: string,
  rawTemplateInput: string,
) {
  const preview = service.previewExport(logId);
  if (!preview) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  const rawTemplate = rawTemplateInput as ExportTemplateId;
  const templateId = ALLOWED_TEMPLATE_IDS.has(rawTemplate) ? rawTemplate : 'standard_payroll';
  const templateCsv = service.getTemplateExport(logId, templateId);
  res.json({
    ...preview,
    template_id: templateId,
    template_csv: templateCsv,
  });
}

app.get('/api/logs/:logId/export/preview', requirePermission('exports:run'), (req, res) => {
  sendExportPreview(res, paramStr(req.params.logId), String(req.query.template || 'standard_payroll'));
});

app.post('/api/logs/:logId/export/preview', requirePermission('exports:run'), (req, res) => {
  const logId = paramStr(req.params.logId);
  maybeHydrateFromBody(req, logId);
  const tpl = String(req.body?.template_id || req.query.template || 'standard_payroll');
  sendExportPreview(res, logId, tpl);
});

app.post('/api/logs/:logId/export', requirePermission('exports:run'), (req, res) => {
  const logId = paramStr(req.params.logId);
  maybeHydrateFromBody(req, logId);
  const rawTemplate = String(req.body?.template_id || 'standard_payroll') as ExportTemplateId;
  const templateId = ALLOWED_TEMPLATE_IDS.has(rawTemplate) ? rawTemplate : 'standard_payroll';
  const overrideUnapproved = Boolean(req.body?.override_unapproved);
  const exported = service.export(logId, templateId, getActor(req), {
    overrideUnapproved,
  });
  if (!exported) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  if (exported.blocked) {
    res.status(422).json({
      error: exported.reasons.join(' '),
      blocked: true,
      reasons: exported.reasons,
      issues: exported.issues,
    });
    return;
  }
  res.json(exported);
});

async function sendLogExport(
  req: express.Request,
  res: express.Response,
  logId: string,
  kind: string,
  rawTemplateInput: string,
) {
  try {
    const ALLOWED_KINDS = new Set(['payroll', 'jobcost', 'json', 'summary', 'xlsx', 'docx', 'pdf', 'report']);
    if (!ALLOWED_KINDS.has(kind)) {
      res.status(400).json({ error: `Unknown export kind "${kind}".` });
      return;
    }

    const log = service.getLog(logId);
    if (!log) {
      res.status(404).json({ error: 'Daily log not found' });
      return;
    }
    const preview = service.previewExport(logId)!;
    const { bundle, issues } = preview;
    const rawTemplate = rawTemplateInput as ExportTemplateId;
    const templateId = ALLOWED_TEMPLATE_IDS.has(rawTemplate) ? rawTemplate : 'standard_payroll';

    if (kind === 'payroll') {
      const result = service.getTemplateExport(logId, templateId)!;
      setDownloadHeaders(res, 'text/csv; charset=utf-8', result.filename, 'attachment');
      res.send(result.csv);
      return;
    }
    if (kind === 'jobcost') {
      setDownloadHeaders(res, 'text/csv; charset=utf-8', bundle.filenames.jobcost_csv, 'attachment');
      res.send(bundle.jobcost_csv);
      return;
    }
    if (kind === 'json') {
      setDownloadHeaders(res, 'application/json; charset=utf-8', bundle.filenames.json, 'attachment');
      res.send(bundle.json);
      return;
    }
    if (kind === 'summary') {
      setDownloadHeaders(res, 'text/plain; charset=utf-8', bundle.filenames.summary, 'attachment');
      res.send(bundle.summary);
      return;
    }
    if (kind === 'xlsx') {
      const { buildDailyLogExcelBuffer } = await import('./lib/excelExport.ts');
      const buf = await buildDailyLogExcelBuffer({
        log,
        workers: service.listWorkers(),
        policy: service.getPayrollPolicy(),
        budgets: service.listBudgets(log.project_id),
        expenses: service.listExpenses(log.project_id),
        issues,
      });
      const filename = sanitizeDownloadFilename(`${bundle.prefix}.xlsx`, 'sitelog_export.xlsx');
      service.recordSingleExport(log.log_id, templateId, 'xlsx', filename, getActor(req));
      setDownloadHeaders(
        res,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename,
        'attachment',
      );
      res.send(buf);
      return;
    }
    if (kind === 'docx') {
      const { buildDailyLogDocxBuffer } = await import('./lib/dossierExport.ts');
      const buf = await buildDailyLogDocxBuffer({
        log,
        workers: service.listWorkers(),
        policy: service.getPayrollPolicy(),
        budgets: service.listBudgets(log.project_id),
        expenses: service.listExpenses(log.project_id),
        safetyRecords: service.listSafetyRecords(log.project_id),
        issues,
      });
      const filename = sanitizeDownloadFilename(`${bundle.prefix}_dossier.docx`, 'sitelog_dossier.docx');
      service.recordSingleExport(log.log_id, templateId, 'docx', filename, getActor(req));
      setDownloadHeaders(
        res,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        filename,
        'attachment',
      );
      res.send(buf);
      return;
    }
    if (kind === 'pdf') {
      const { buildDailyLogPdfBuffer } = await import('./lib/dossierExport.ts');
      const buf = await buildDailyLogPdfBuffer({
        log,
        workers: service.listWorkers(),
        policy: service.getPayrollPolicy(),
        budgets: service.listBudgets(log.project_id),
        expenses: service.listExpenses(log.project_id),
        safetyRecords: service.listSafetyRecords(log.project_id),
        issues,
      });
      const filename = sanitizeDownloadFilename(`${bundle.prefix}_dossier.pdf`, 'sitelog_dossier.pdf');
      service.recordSingleExport(log.log_id, templateId, 'pdf', filename, getActor(req));
      setDownloadHeaders(res, 'application/pdf', filename, 'attachment');
      res.send(buf);
      return;
    }
    if (kind === 'report') {
      const filename = sanitizeDownloadFilename(`${bundle.prefix}_report.html`, 'sitelog_report.html');
      setDownloadHeaders(res, 'text/html; charset=utf-8', filename, 'inline');
      res.send(buildPrintableReportHtml(log));
      return;
    }
  } catch (err) {
    handleApiError(res, err, 'Export failed');
  }
}

app.get('/api/logs/:logId/export/:kind', requirePermission('exports:run'), async (req, res) => {
  await sendLogExport(
    req,
    res,
    paramStr(req.params.logId),
    paramStr(req.params.kind),
    String(req.query.template || 'standard_payroll'),
  );
});

app.post('/api/logs/:logId/export/:kind', requirePermission('exports:run'), async (req, res) => {
  const logId = paramStr(req.params.logId);
  maybeHydrateFromBody(req, logId);
  await sendLogExport(
    req,
    res,
    logId,
    paramStr(req.params.kind),
    String(req.body?.template_id || req.query.template || 'standard_payroll'),
  );
});

// Live Payroll & ERP API Connectors (ADP, Paychex, QuickBooks, Sage, Procore)
app.get('/api/integrations', requirePermission('logs:read'), (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  res.json({
    connectors: buildConnectorStatusList((providerId) => getProviderToken(sid, providerId)),
    sync_logs: service.listIntegrationSyncLogs(50),
    callback_url: getRedirectUri('/auth/callback'),
  });
});

app.get('/api/integrations/:connectorId/auth-url', requirePermission('exports:run'), (req, res) => {
  const connectorId = paramStr(req.params.connectorId);
  const spec = CONNECTOR_MAP.get(connectorId);
  if (!spec) {
    res.status(404).json({ error: `Unknown connector "${connectorId}".` });
    return;
  }
  if (spec.auth_flow !== 'oauth_auth_code') {
    res.status(400).json({
      error: `${spec.name} uses server-side OAuth client_credentials. Set ${spec.env_client_id} and ${spec.env_client_secret} in Settings > Secrets.`,
    });
    return;
  }
  try {
    const { state, nonce } = createOAuthState(connectorId);
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });
    const url = buildAuthorizeUrl(spec, state);
    res.json({ url });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Connector credentials not configured.',
    });
  }
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const realmId = typeof req.query['realmId'] === 'string' ? req.query['realmId'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

  const check = consumeOAuthState(state, stateNonce);
  if (error || !code || !check.valid) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, check.valid ? check.providerId : undefined, error || 'Invalid OAuth state'));
    return;
  }

  const spec = CONNECTOR_MAP.get(check.providerId);
  if (!spec) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, check.providerId, 'Unknown connector'));
    return;
  }

  try {
    const tokens = await exchangeAuthorizationCode(spec, code);
    const existingSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionId = existingSid || crypto.randomBytes(32).toString('hex');
    saveProviderToken(sessionId, spec.id, {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      realmId,
      expiresAt: tokens.expiresAt,
      connectedAt: new Date().toISOString(),
    });
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...SESSION_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true, spec.id));
  } catch (err) {
    console.error('[OAUTH CALLBACK]', err);
    // Avoid 502/503/504 inside AI Studio's proxy on callback routes.
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          spec.id,
          err instanceof Error ? err.message : 'Token exchange failed',
        ),
      );
  }
});

app.post('/api/integrations/:connectorId/disconnect', requirePermission('exports:run'), (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (sid && !isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const connectorId = paramStr(req.params.connectorId);
  deleteProviderToken(sid, connectorId);
  res.json({ ok: true });
});

app.post('/api/integrations/:connectorId/sync/:logId', sensitiveOpLimit, requirePermission('exports:run'), async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (sid && !isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const connectorId = paramStr(req.params.connectorId) as ConnectorId;
  const spec = CONNECTOR_MAP.get(connectorId);
  if (!spec) {
    res.status(404).json({ error: `Unknown connector "${connectorId}".` });
    return;
  }
  const logId = paramStr(req.params.logId);
  maybeHydrateFromBody(req, logId);
  const log = service.getLog(logId);
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }

  const overrideUnapproved = Boolean(req.body?.override_unapproved);
  const issues = service.validate(log.log_id);
  if ((log.status !== 'approved' && log.status !== 'exported') || issues.length > 0) {
    if (!overrideUnapproved) {
      res.status(422).json({
        error: 'Log must be approved with zero warnings before live API sync, or explicitly override.',
        issues,
      });
      return;
    }
  }

  const idemKey = computeSyncIdempotencyKey(connectorId, log);
  const existingSync = service.hasCompletedIntegrationSync(idemKey);
  if (existingSync) {
    res.json({ ok: true, deduplicated: true, sync_log: existingSync });
    return;
  }

  const actor = getActor(req);
  const token = getProviderToken(sid, connectorId);
  try {
    const result = await dispatchLiveSync({ connectorId, log, token });
    const ok = result.httpStatus >= 200 && result.httpStatus < 300;
    const syncLog = service.recordIntegrationSync(
      {
        connector_id: connectorId,
        system: spec.system,
        log_id: log.log_id,
        project_id: log.project_id,
        idempotency_key: result.idempotencyKey,
        endpoint: result.endpoint,
        http_status: result.httpStatus,
        status: ok ? 'synced' : 'failed',
        external_ref: result.externalRef,
        response_excerpt: result.responseExcerpt,
        synced_by: actor.name,
      },
      actor,
    );
    if (ok) {
      service.recordSingleExport(log.log_id, connectorId, 'api_sync', `${spec.system}:${result.externalRef || result.idempotencyKey}`, actor);
      res.json({ ok: true, sync_log: syncLog });
    } else {
      res.status(502).json({
        ok: false,
        error: `${spec.system} API returned HTTP ${result.httpStatus}: ${result.responseExcerpt || 'Request rejected'}`,
        sync_log: syncLog,
      });
    }
  } catch (err) {
    const e = err as Error & { status?: number };
    const status = typeof e?.status === 'number' ? e.status : 503;
    let endpointHint = spec.token_url;
    try {
      endpointHint = resolveSyncEndpoint(spec, log, token);
    } catch {
      // Keep fallback hint
    }
    const syncLog = service.recordIntegrationSync(
      {
        connector_id: connectorId,
        system: spec.system,
        log_id: log.log_id,
        project_id: log.project_id,
        idempotency_key: idemKey,
        endpoint: endpointHint,
        http_status: null,
        status: 'failed',
        external_ref: null,
        response_excerpt: (e?.message || 'Sync failed').slice(0, 400),
        synced_by: actor.name,
      },
      actor,
    );
    res.status(status).json({
      ok: false,
      error: e?.message || `Failed to sync with ${spec.name}.`,
      sync_log: syncLog,
    });
  }
});

// Safety & Compliance
app.get('/api/safety', requirePermission('logs:read'), (req, res) => {
  const project_id = req.query.project_id ? String(req.query.project_id) : undefined;
  res.json({ records: service.listSafetyRecords(project_id) });
});

app.post('/api/safety', requirePermission('safety:write'), (req, res) => {
  const schema = z.object({
    project_id: z.string().min(1),
    record_date: z.string().optional(),
    type: z.enum(['observation', 'incident', 'near_miss', 'toolbox_talk', 'inspection']),
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    title: z.string().min(1).max(160),
    description: z.string().max(1500).default(''),
    assigned_to: z.string().max(80).default(''),
    corrective_action: z.string().max(1000).default(''),
    status: z.enum(['open', 'in_review', 'resolved']).default('open'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid safety record' });
    return;
  }
  const record = service.addSafetyRecord(
    {
      ...parsed.data,
      record_date: parsed.data.record_date || new Date().toISOString().slice(0, 10),
    },
    getActor(req),
  );
  res.status(201).json({ record, records: service.listSafetyRecords() });
});

app.patch('/api/safety/:recordId', requirePermission('safety:write'), (req, res) => {
  const schema = z.object({
    status: z.enum(['open', 'in_review', 'resolved']),
    corrective_action: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status' });
    return;
  }
  const updated = service.updateSafetyStatus(
    paramStr(req.params.recordId),
    parsed.data.status,
    parsed.data.corrective_action,
    getActor(req),
  );
  if (!updated) {
    res.status(404).json({ error: 'Safety record not found' });
    return;
  }
  res.json({ record: updated, records: service.listSafetyRecords() });
});

// Equipment & Materials
app.get('/api/operations', requirePermission('logs:read'), (req, res) => {
  const project_id = req.query.project_id ? String(req.query.project_id) : undefined;
  res.json({
    equipment: service.listEquipment(project_id),
    materials: service.listMaterials(project_id),
  });
});

app.post('/api/equipment', requirePermission('equipment:write'), (req, res) => {
  const schema = z.object({
    equipment_id: z.string().min(1).max(30),
    name: z.string().min(1).max(120),
    category: z.string().max(60).default('Heavy'),
    project_id: z.string().min(1),
    status: z.enum(['active', 'idle', 'maintenance', 'retired']).default('active'),
    operating_hours: z.number().min(0).default(0),
    downtime_hours: z.number().min(0).default(0),
    last_maintenance_date: z.string().default(''),
    next_inspection_date: z.string().default(''),
    notes: z.string().max(500).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid equipment' });
    return;
  }
  const item = service.addEquipment(parsed.data, getActor(req));
  res.status(201).json({ item, equipment: service.listEquipment() });
});

app.post('/api/materials', requirePermission('materials:write'), (req, res) => {
  const schema = z.object({
    project_id: z.string().min(1),
    record_date: z.string().optional(),
    item_name: z.string().min(1).max(120),
    supplier: z.string().max(120).default(''),
    unit: z.string().max(30).default('units'),
    quantity_received: z.number().min(0),
    quantity_used: z.number().min(0).default(0),
    status: z.enum(['received', 'in_stock', 'low_stock', 'depleted']).default('received'),
    notes: z.string().max(500).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid material' });
    return;
  }
  const record = service.addMaterial(
    {
      ...parsed.data,
      record_date: parsed.data.record_date || new Date().toISOString().slice(0, 10),
    },
    getActor(req),
  );
  res.status(201).json({ record, materials: service.listMaterials() });
});

app.patch('/api/materials/:materialId', requirePermission('materials:write'), (req, res) => {
  const schema = z.object({
    item_name: z.string().min(1).max(120).optional(),
    supplier: z.string().max(120).optional(),
    unit: z.string().max(30).optional(),
    quantity_received: z.number().min(0).optional(),
    quantity_used: z.number().min(0).optional(),
    status: z.enum(['received', 'in_stock', 'low_stock', 'depleted']).optional(),
    notes: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid material update' });
    return;
  }
  const updated = service.updateMaterial(
    paramStr(req.params.materialId),
    parsed.data,
    getActor(req),
  );
  if (!updated) {
    res.status(404).json({ error: 'Material record not found' });
    return;
  }
  res.json({ record: updated, materials: service.listMaterials() });
});

// Workspace Backup Snapshot (no secrets included)
app.get('/api/system/backup', sensitiveOpLimit, requirePermission('settings:write'), (req, res) => {
  const snapshot = service.getBackupSnapshot(getActor(req));
  const dateTag = snapshot.exported_at.slice(0, 10);
  setDownloadHeaders(res, 'application/json; charset=utf-8', `sitelog_backup_${dateTag}.json`, 'attachment');
  res.send(JSON.stringify(snapshot, null, 2));
});

// Audit Trail & Anomalies
app.get('/api/audit', requirePermission('audit:read'), (_req, res) => {
  res.json({
    events: service.listAuditEvents(150),
    anomalies: service.detectAnomalies(),
  });
});

// AI Construction Site Assistant (strictly grounded in live database records)
app.post('/api/ai/assistant', aiRateLimit, requirePermission('ai:use'), async (req, res) => {
  try {
    const schema = z.object({
      question: z.string().min(1).max(2000),
      mode: z.enum(['qa', 'daily_summary', 'weekly_report', 'anomaly_review']).default('qa'),
      project_id: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid question' });
      return;
    }
    const contextJson = service.buildGroundedAssistantContext(parsed.data.project_id || undefined);
    const { runSiteAssistant } = await import('./lib/aiService.ts');
    const result = await runSiteAssistant({
      question: parsed.data.question,
      mode: parsed.data.mode,
      contextJson,
    });
    res.json(result);
  } catch (err) {
    handleApiError(res, err, 'AI Site Assistant request failed.');
  }
});


// Return JSON 404 for unmatched /api routes instead of falling through to SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// JSON error boundary for Express middleware/runtime failures (e.g., malformed JSON, 413)
app.use(
  (
    err: Error & { status?: number; statusCode?: number; code?: string },
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err?.status === 'number'
        ? err.status
        : typeof err?.statusCode === 'number'
          ? err.statusCode
          : 500;
    console.error('[SITELOG MIDDLEWARE]', req.method, req.originalUrl, err?.message || err);
    if (req.originalUrl.startsWith('/api') || req.headers.accept?.includes('application/json')) {
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err?.message || 'Unexpected server error',
        code: err?.code || undefined,
      });
      return;
    }
    res.status(status >= 400 && status < 600 ? status : 500).send('Unexpected server error');
  },
);

export { app, service };
export default app;

