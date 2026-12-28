import type {
  AnomalyItem,
  AuditEvent,
  CostCode,
  CostCodeBudget,
  DailyLog,
  EquipmentItem,
  ExportHistoryRecord,
  ExportTemplateId,
  ExportTemplateSpec,
  IntegrationSyncLog,
  MaterialRecord,
  OcrDocumentRecord,
  PayType,
  PayrollPolicy,
  Project,
  ProjectExpense,
  ProjectMilestone,
  RolePermission,
  SafetyRecord,
  TimeEntry,
  UserRole,
  Worker,
} from './models.ts';
import type { DashboardMetrics } from './service.ts';
import type { SiteIntelligenceReport } from './intelligenceEngine.ts';
import type { ExportBundle } from './exportEngine.ts';

export interface DailyLogWithIssues extends DailyLog {
  validation_issues?: string[];
}

export interface ConnectorStatus {
  id: Exclude<ExportTemplateId, 'standard_payroll'>;
  system: string;
  name: string;
  auth_flow: 'oauth_auth_code' | 'client_credentials';
  configured: boolean;
  connected: boolean;
  oauth_session_active: boolean;
  realm_id: string | null;
  connected_at: string | null;
  missing_env: string[];
  extra_env_vars: string[];
  developer_portal: string;
  description: string;
}

export interface RoleMeta {
  id: UserRole;
  label: string;
  permissions: RolePermission[];
}

let activeRole: UserRole = 'super_admin';
let activeActorName = 'Workspace Admin';

export function setClientActor(role: UserRole, name: string) {
  activeRole = role;
  activeActorName = name;
}

export function getClientActor() {
  return { role: activeRole, name: activeActorName };
}

const KNOWN_LOGS_KEY = 'sitelog_known_logs_v1';
const MAX_REMEMBERED_LOGS = 25;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CACHED_OCR_TEXT = 2000;

interface CachedLogEnvelope {
  log: DailyLog;
  cached_at: number;
}

const knownLogs = new Map<string, CachedLogEnvelope>();
const inflightHydrations = new Map<string, Promise<boolean>>();
let lastSerializedStorage: string | null = null;

function getSafeStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    const storage = window.localStorage;
    if (
      !storage ||
      typeof storage.getItem !== 'function' ||
      typeof storage.setItem !== 'function' ||
      typeof storage.removeItem !== 'function'
    ) {
      return null;
    }
    return storage;
  } catch {
    return null;
  }
}

function isSafeId(val: unknown, maxLen: number): val is string {
  return (
    typeof val === 'string' &&
    val.trim().length > 0 &&
    val.trim().length <= maxLen &&
    !/[\s\\/\0]|\.\./.test(val)
  );
}

function normalizeAndCompactLog(candidate: unknown): DailyLog | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const raw = candidate as Partial<DailyLog>;
  if (
    !isSafeId(raw.log_id, 60) ||
    !isSafeId(raw.project_id, 40) ||
    typeof raw.project_name !== 'string' ||
    !raw.project_name.trim() ||
    !Array.isArray(raw.entries)
  ) {
    return null;
  }

  const projectId = raw.project_id.trim();
  const projectName = raw.project_name.trim().slice(0, 120);
  const logDate =
    typeof raw.log_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.log_date.trim())
      ? raw.log_date.trim()
      : new Date().toISOString().slice(0, 10);

  const normalizedEntries: TimeEntry[] = [];
  for (const item of raw.entries.slice(0, 500)) {
    if (!item || typeof item !== 'object') return null;
    const e = item as Partial<TimeEntry>;
    if (!isSafeId(e.entry_id, 60) || typeof e.employee_id !== 'string' || !e.employee_id.trim()) {
      return null;
    }
    const reg = Number(e.hours_regular ?? 0);
    const ot = Number(e.hours_ot ?? 0);
    const dt = Number(e.hours_dt ?? 0);
    if (
      !Number.isFinite(reg) ||
      !Number.isFinite(ot) ||
      !Number.isFinite(dt) ||
      reg < 0 ||
      ot < 0 ||
      dt < 0 ||
      reg > 24 ||
      ot > 24 ||
      dt > 24
    ) {
      return null;
    }
    const totalHours = Math.round((reg + ot + dt) * 100) / 100;
    normalizedEntries.push({
      entry_id: e.entry_id.trim(),
      employee_id: e.employee_id.trim(),
      employee_name: String(e.employee_name ?? e.employee_id).slice(0, 120),
      project_id: projectId,
      project_name: projectName,
      cost_code: String(e.cost_code ?? '').slice(0, 40),
      cost_code_desc: String(e.cost_code_desc ?? '').slice(0, 160),
      work_date:
        typeof e.work_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.work_date.trim())
          ? e.work_date.trim()
          : logDate,
      hours_regular: reg,
      hours_ot: ot,
      hours_dt: dt,
      pay_type:
        e.pay_type === 'overtime' ||
        e.pay_type === 'doubletime' ||
        e.pay_type === 'prevailing' ||
        e.pay_type === 'travel'
          ? e.pay_type
          : String(e.pay_type || '') === 'double_time'
            ? 'doubletime'
            : 'regular',
      notes: String(e.notes ?? '').slice(0, 500),
      classification: String(e.classification ?? '').slice(0, 80),
      status: e.status || 'draft',
      source: String(e.source ?? 'manual').slice(0, 40),
      created_at: typeof e.created_at === 'string' ? e.created_at : new Date().toISOString(),
      approved_by: e.approved_by ?? null,
      approved_at: e.approved_at ?? null,
      total_hours: totalHours,
      confidence: typeof e.confidence === 'number' && Number.isFinite(e.confidence) ? e.confidence : null,
      review_flagged: Boolean(e.review_flagged),
    });
  }

  const totalCrewHours =
    normalizedEntries.reduce((acc, e) => acc + Math.round(e.total_hours * 100), 0) / 100;

  return {
    log_id: raw.log_id.trim(),
    project_id: projectId,
    project_name: projectName,
    log_date: logDate,
    weather: String(raw.weather ?? '').slice(0, 120),
    temperature: raw.temperature ?? null,
    site_conditions: String(raw.site_conditions ?? '').slice(0, 500),
    work_performed: String(raw.work_performed ?? '').slice(0, 4000),
    delays: String(raw.delays ?? '').slice(0, 2000),
    safety_notes: String(raw.safety_notes ?? '').slice(0, 2000),
    visitors: String(raw.visitors ?? '').slice(0, 1000),
    equipment: String(raw.equipment ?? '').slice(0, 2000),
    materials_received: String(raw.materials_received ?? '').slice(0, 2000),
    superintendent: String(raw.superintendent ?? '').slice(0, 80),
    entries: normalizedEntries,
    status: raw.status || 'draft',
    source: String(raw.source ?? 'manual').slice(0, 40),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    paper_image_path:
      typeof raw.paper_image_path === 'string' && !raw.paper_image_path.startsWith('data:')
        ? raw.paper_image_path
        : null,
    ocr_raw_text:
      typeof raw.ocr_raw_text === 'string'
        ? raw.ocr_raw_text.slice(0, MAX_CACHED_OCR_TEXT)
        : null,
    ocr_doc_id: raw.ocr_doc_id ?? null,
    client_request_id: raw.client_request_id ?? null,
    total_crew_hours: totalCrewHours,
  };
}

function writeKnownLogsToStorage(storage: Storage | null) {
  if (!storage) return;
  try {
    const compact = Array.from(knownLogs.values()).slice(-MAX_REMEMBERED_LOGS);
    if (compact.length === 0) {
      storage.removeItem(KNOWN_LOGS_KEY);
      lastSerializedStorage = null;
    } else {
      const serialized = JSON.stringify(compact);
      storage.setItem(KNOWN_LOGS_KEY, serialized);
      lastSerializedStorage = serialized;
    }
  } catch {
    // ignore storage quota or restricted-context errors; in-memory Map stays authoritative
  }
}

function loadKnownLogsFromStorage() {
  const storage = getSafeStorage();
  if (!storage) return;

  let raw: string | null = null;
  try {
    raw = storage.getItem(KNOWN_LOGS_KEY);
  } catch {
    return;
  }
  if (!raw) {
    lastSerializedStorage = null;
    return;
  }
  if (raw === lastSerializedStorage) {
    return;
  }

  const now = Date.now();
  let dirty = false;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      knownLogs.clear();
      storage.removeItem(KNOWN_LOGS_KEY);
      lastSerializedStorage = null;
      return;
    }

    lastSerializedStorage = raw;
    knownLogs.clear();
    for (const item of parsed) {
      const maybeEnvelope = item as Partial<CachedLogEnvelope> | null;
      const hasEnvelope =
        Boolean(maybeEnvelope && typeof maybeEnvelope === 'object' && 'log' in maybeEnvelope);
      const cachedAt =
        hasEnvelope &&
        typeof maybeEnvelope?.cached_at === 'number' &&
        Number.isFinite(maybeEnvelope.cached_at)
          ? maybeEnvelope.cached_at
          : now;
      if (now - cachedAt > CACHE_TTL_MS) {
        dirty = true;
        continue;
      }
      const normalized = normalizeAndCompactLog(hasEnvelope ? maybeEnvelope?.log : item);
      if (!normalized) {
        dirty = true;
        continue;
      }
      knownLogs.set(normalized.log_id, { log: normalized, cached_at: cachedAt });
    }
    if (knownLogs.size > MAX_REMEMBERED_LOGS) {
      const trimmed = Array.from(knownLogs.values()).slice(-MAX_REMEMBERED_LOGS);
      knownLogs.clear();
      for (const entry of trimmed) {
        knownLogs.set(entry.log.log_id, entry);
      }
      dirty = true;
    }
  } catch {
    knownLogs.clear();
    try {
      storage.removeItem(KNOWN_LOGS_KEY);
    } catch {
      // ignore cleanup error
    }
    return;
  }

  if (dirty) {
    writeKnownLogsToStorage(storage);
  }
}

export function clearRememberedLogs() {
  knownLogs.clear();
  lastSerializedStorage = null;
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.removeItem(KNOWN_LOGS_KEY);
    } catch {
      // ignore storage error
    }
  }
}

export function rememberLogs(items: Array<DailyLog | null | undefined>) {
  loadKnownLogsFromStorage();
  const now = Date.now();
  let changed = false;
  for (const item of items) {
    const normalized = normalizeAndCompactLog(item);
    if (normalized) {
      knownLogs.set(normalized.log_id, { log: normalized, cached_at: now });
      changed = true;
    }
  }
  if (knownLogs.size > MAX_REMEMBERED_LOGS) {
    const trimmed = Array.from(knownLogs.values()).slice(-MAX_REMEMBERED_LOGS);
    knownLogs.clear();
    for (const entry of trimmed) {
      knownLogs.set(entry.log.log_id, entry);
    }
    changed = true;
  }
  if (changed) {
    writeKnownLogsToStorage(getSafeStorage());
  }
}

export function getRememberedLog(logId: string): DailyLog | null {
  if (!isSafeId(logId, 60)) return null;
  loadKnownLogsFromStorage();
  const entry = knownLogs.get(logId.trim());
  if (!entry) return null;
  if (Date.now() - entry.cached_at > CACHE_TTL_MS) {
    knownLogs.delete(entry.log.log_id);
    writeKnownLogsToStorage(getSafeStorage());
    return null;
  }
  return entry.log;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function parseContentDispositionFilename(
  disposition: string | null | undefined,
  fallbackFilename: string,
): string {
  const raw = String(disposition || '');
  let extracted: string | null = null;

  const utf8Match = raw.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      extracted = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
    } catch {
      extracted = utf8Match[1].trim();
    }
  }
  if (!extracted) {
    const quotedMatch = raw.match(/filename\s*=\s*"([^"]+)"/i);
    if (quotedMatch?.[1]) {
      extracted = quotedMatch[1];
    }
  }
  if (!extracted) {
    const bareMatch = raw.match(/filename\s*=\s*([^;\r\n]+)/i);
    if (bareMatch?.[1]) {
      extracted = bareMatch[1].trim();
    }
  }

  const sanitized = (extracted || '')
    .split(/[\\/]/)
    .pop()!
    .replace(/[\r\n\0"']/g, '')
    .trim();

  if (!sanitized || sanitized === '.' || sanitized === '..') {
    return fallbackFilename;
  }
  return sanitized;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-sitelog-role': activeRole,
      'x-sitelog-actor': activeActorName,
      ...(init?.headers || {}),
    },
  });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  let data: { error?: string } | null = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText) as { error?: string };
    } catch {
      const snippet = rawText
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
      if (!res.ok) {
        throw new ApiError(snippet ? `${snippet} (${res.status})` : `Request failed (${res.status})`, res.status);
      }
      if (contentType.includes('text/html') || /^\s*<!doctype\s+html/i.test(rawText)) {
        throw new Error(
          `Backend API route ${url} returned HTML instead of JSON. Confirm api/index.js is deployed on Vercel.`,
        );
      }
      throw new Error(`Invalid JSON response received from ${url}.`);
    }
  }
  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return (data ?? {}) as T;
}

async function tryHydrate(logId: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  const existing = inflightHydrations.get(logId);
  if (existing) return existing;

  const cached = getRememberedLog(logId);
  if (!cached) return false;

  const promise = (async () => {
    try {
      const res = await request<{ log: DailyLog }>('/api/logs/hydrate', {
        method: 'POST',
        body: JSON.stringify({ log: cached }),
      });
      if (res?.log) {
        rememberLogs([res.log]);
      }
      return true;
    } catch {
      return false;
    } finally {
      inflightHydrations.delete(logId);
    }
  })();

  inflightHydrations.set(logId, promise);
  return promise;
}

function injectLogSnapshotIntoInit(init: RequestInit | undefined, snapshot: DailyLog): RequestInit | null {
  const method = (init?.method || 'GET').toUpperCase();
  if (method !== 'POST' && method !== 'PATCH' && method !== 'DELETE') {
    return null;
  }
  let payload: Record<string, unknown> = {};
  if (typeof init?.body === 'string' && init.body.trim()) {
    try {
      const parsed = JSON.parse(init.body) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return null;
      }
      payload = parsed as Record<string, unknown>;
    } catch {
      return null;
    }
  } else if (init?.body !== undefined && init?.body !== null) {
    return null;
  }
  return {
    ...init,
    method,
    body: JSON.stringify({ ...payload, log_snapshot: snapshot }),
  };
}

async function requestLogScoped<T>(logId: string, url: string, init?: RequestInit): Promise<T> {
  try {
    return await request<T>(url, init);
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) {
      throw err;
    }
    const cached = getRememberedLog(logId);
    if (!cached) {
      throw err;
    }

    // Atomic single-request retry with inline log_snapshot prevents cross-instance 404s on Vercel
    const withSnapshot = injectLogSnapshotIntoInit(init, cached);
    if (withSnapshot) {
      return await request<T>(url, withSnapshot);
    }

    // For GET requests, hydrate and retry up to 2 times in case serverless routing hits a sibling instance
    let lastErr: unknown = err;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const ok = await tryHydrate(logId);
      if (!ok) break;
      try {
        return await request<T>(url, init);
      } catch (retryErr) {
        if (!(retryErr instanceof ApiError && retryErr.status === 404)) {
          throw retryErr;
        }
        lastErr = retryErr;
      }
    }
    throw lastErr;
  }
}

export const api = {
  getMeta: () =>
    request<{
      roles: RoleMeta[];
      export_templates: ExportTemplateSpec[];
      ai_configured: boolean;
      payroll_policy: PayrollPolicy;
    }>('/api/meta'),
  getSamplePaper: () => request<{ raw_text: string }>('/api/sample-paper'),

  getDashboard: (params?: { project_id?: string; date_from?: string; date_to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.project_id) qs.set('project_id', params.project_id);
    if (params?.date_from) qs.set('date_from', params.date_from);
    if (params?.date_to) qs.set('date_to', params.date_to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ metrics: DashboardMetrics; payroll_policy: PayrollPolicy }>(`/api/dashboard${suffix}`);
  },
  getIntelligence: (projectId?: string) => {
    const suffix = projectId ? `?project_id=${encodeURIComponent(projectId)}` : '';
    return request<{ intelligence: SiteIntelligenceReport }>(`/api/intelligence${suffix}`);
  },

  updatePolicy: (patch: Partial<PayrollPolicy>) =>
    request<{ policy: PayrollPolicy }>('/api/policy', { method: 'PATCH', body: JSON.stringify(patch) }),

  listProjects: () => request<{ projects: Project[]; milestones: ProjectMilestone[] }>('/api/projects'),
  upsertProject: (payload: {
    project_id: string;
    project_name: string;
    location?: string;
    manager?: string;
    superintendent?: string;
    status?: Project['status'];
    budget_dollars?: number | null;
    start_date?: string;
    target_end_date?: string;
    progress_pct?: number;
    notes?: string;
  }) => request<{ project: Project; projects: Project[] }>('/api/projects', { method: 'POST', body: JSON.stringify(payload) }),
  addMilestone: (payload: {
    project_id: string;
    title: string;
    owner?: string;
    start_date?: string;
    due_date?: string;
    depends_on?: string[];
    progress_pct?: number;
    status?: ProjectMilestone['status'];
    notes?: string;
  }) => request<{ milestone: ProjectMilestone; milestones: ProjectMilestone[] }>('/api/milestones', { method: 'POST', body: JSON.stringify(payload) }),
  updateMilestone: (milestoneId: string, patch: Partial<ProjectMilestone>) =>
    request<{ milestone: ProjectMilestone; milestones: ProjectMilestone[] }>(
      `/api/milestones/${encodeURIComponent(milestoneId)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
    ),
  deleteMilestone: (milestoneId: string) =>
    request<{ ok: boolean; milestones: ProjectMilestone[] }>(
      `/api/milestones/${encodeURIComponent(milestoneId)}`,
      { method: 'DELETE' },
    ),

  listLogs: async (projectId?: string) => {
    const res = await request<{ logs: DailyLogWithIssues[] }>(
      `/api/logs${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`,
    );
    if (Array.isArray(res?.logs)) rememberLogs(res.logs);
    return res;
  },
  getLog: async (logId: string) => {
    const res = await requestLogScoped<{ log: DailyLog; issues: string[] }>(
      logId,
      `/api/logs/${encodeURIComponent(logId)}`,
    );
    if (res?.log) rememberLogs([res.log]);
    return res;
  },
  hydrateLog: async (log: DailyLog) => {
    const res = await request<{ log: DailyLog; issues: string[] }>('/api/logs/hydrate', {
      method: 'POST',
      body: JSON.stringify({ log }),
    });
    if (res?.log) rememberLogs([res.log]);
    return res;
  },
  createLog: async (payload: {
    project_id: string;
    project_name: string;
    log_date?: string;
    superintendent?: string;
    weather?: string;
    temperature?: string;
    work_performed?: string;
    delays?: string;
    safety_notes?: string;
    equipment?: string;
    materials_received?: string;
    visitors?: string;
    client_request_id?: string;
  }) => {
    const res = await request<{ log: DailyLog; deduplicated?: boolean; issues: string[] }>('/api/logs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res?.log) rememberLogs([res.log]);
    return res;
  },
  updateLog: async (
    logId: string,
    payload: Partial<
      Pick<
        DailyLog,
        | 'project_id'
        | 'project_name'
        | 'log_date'
        | 'weather'
        | 'temperature'
        | 'superintendent'
        | 'work_performed'
        | 'delays'
        | 'safety_notes'
        | 'equipment'
        | 'materials_received'
        | 'visitors'
      >
    >,
  ) => {
    const res = await requestLogScoped<{ log: DailyLog; issues: string[] }>(
      logId,
      `/api/logs/${encodeURIComponent(logId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    if (res?.log) rememberLogs([res.log]);
    return res;
  },
  ingestPaper: async (payload: {
    raw_text: string;
    project_id: string;
    project_name: string;
    log_date?: string;
    allow_duplicate?: boolean;
  }) => {
    const res = await request<{ log: DailyLog; issues: string[] }>('/api/logs/ingest', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res?.log) rememberLogs([res.log]);
    return res;
  },

  listOcrDocuments: () => request<{ documents: OcrDocumentRecord[] }>('/api/ocr/documents'),
  extractOcrDocument: async (payload: {
    base64_data: string;
    mime_type: string;
    filename: string;
    project_id: string;
    project_name: string;
    log_date?: string;
    allow_duplicate?: boolean;
  }) => {
    const res = await request<{ log: DailyLog; document: OcrDocumentRecord; issues: string[] }>('/api/ocr/extract', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res?.log) rememberLogs([res.log]);
    return res;
  },

  addEntry: async (
    logId: string,
    payload: {
      employee_id: string;
      cost_code: string;
      hours_regular: number;
      hours_ot: number;
      hours_dt: number;
      pay_type?: PayType;
      notes?: string;
    },
  ) => {
    const res = await requestLogScoped<{ entry: TimeEntry; log: DailyLog; issues: string[] }>(
      logId,
      `/api/logs/${encodeURIComponent(logId)}/entries`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
    if (res?.log) rememberLogs([res.log]);
    return res;
  },
  updateEntry: async (
    logId: string,
    entryId: string,
    payload: Partial<{
      employee_id: string;
      cost_code: string;
      hours_regular: number;
      hours_ot: number;
      hours_dt: number;
      pay_type: PayType;
      notes: string;
      review_flagged: boolean;
    }>,
  ) => {
    const res = await requestLogScoped<{ entry: TimeEntry; log: DailyLog; issues: string[] }>(
      logId,
      `/api/logs/${encodeURIComponent(logId)}/entries/${encodeURIComponent(entryId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    );
    if (res?.log) rememberLogs([res.log]);
    return res;
  },
  deleteEntry: async (logId: string, entryId: string) => {
    const res = await requestLogScoped<{ ok: boolean; log: DailyLog; issues: string[] }>(
      logId,
      `/api/logs/${encodeURIComponent(logId)}/entries/${encodeURIComponent(entryId)}`,
      { method: 'DELETE' },
    );
    if (res?.log) rememberLogs([res.log]);
    return res;
  },

  validateLog: (logId: string) =>
    requestLogScoped<{ valid: boolean; issues: string[] }>(
      logId,
      `/api/logs/${encodeURIComponent(logId)}/validate`,
      { method: 'POST' },
    ),
  approveLog: async (logId: string, approved_by: string) => {
    const res = await requestLogScoped<{ log: DailyLog; issues: string[] }>(
      logId,
      `/api/logs/${encodeURIComponent(logId)}/approve`,
      { method: 'POST', body: JSON.stringify({ approved_by }) },
    );
    if (res?.log) rememberLogs([res.log]);
    return res;
  },
  previewExport: async (logId: string, templateId: ExportTemplateId = 'standard_payroll') => {
    const url = `/api/logs/${encodeURIComponent(logId)}/export/preview?template=${encodeURIComponent(templateId)}`;
    try {
      return await request<{
        bundle: ExportBundle;
        issues: string[];
        template_id: ExportTemplateId;
        template_csv: { filename: string; csv: string };
      }>(url);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) {
        throw err;
      }
      const cached = getRememberedLog(logId);
      if (!cached) {
        throw err;
      }
      return await request<{
        bundle: ExportBundle;
        issues: string[];
        template_id: ExportTemplateId;
        template_csv: { filename: string; csv: string };
      }>(`/api/logs/${encodeURIComponent(logId)}/export/preview`, {
        method: 'POST',
        body: JSON.stringify({ template_id: templateId, log_snapshot: cached }),
      });
    }
  },
  exportLog: async (
    logId: string,
    template_id: ExportTemplateId = 'standard_payroll',
    override_unapproved = false,
  ) => {
    const res = await requestLogScoped<{
      log: DailyLog;
      bundle: ExportBundle;
      issues: string[];
      record: ExportHistoryRecord;
    }>(logId, `/api/logs/${encodeURIComponent(logId)}/export`, {
      method: 'POST',
      body: JSON.stringify({ template_id, override_unapproved }),
    });
    if (res?.log) rememberLogs([res.log]);
    return res;
  },
  downloadLogExport: async (
    logId: string,
    kind: 'payroll' | 'jobcost' | 'json' | 'summary' | 'xlsx' | 'docx' | 'pdf' | 'report',
    templateId: ExportTemplateId,
    fallbackFilename: string,
  ): Promise<{ blob: Blob; filename: string; contentType: string }> => {
    const getUrl = `/api/logs/${encodeURIComponent(logId)}/export/${encodeURIComponent(kind)}?template=${encodeURIComponent(templateId)}`;
    let res = await fetch(getUrl, {
      credentials: 'include',
      headers: {
        'x-sitelog-role': activeRole,
        'x-sitelog-actor': activeActorName,
      },
    });
    if (res.status === 404) {
      const cached = getRememberedLog(logId);
      if (cached) {
        // Single-request atomic POST carries log_snapshot directly to whichever Vercel instance handles the export
        res = await fetch(
          `/api/logs/${encodeURIComponent(logId)}/export/${encodeURIComponent(kind)}`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'x-sitelog-role': activeRole,
              'x-sitelog-actor': activeActorName,
            },
            body: JSON.stringify({ template_id: templateId, log_snapshot: cached }),
          },
        );
      }
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok) {
      let errMsg = `Export failed (${res.status})`;
      try {
        const rawErr = await res.text();
        if (rawErr) {
          try {
            const parsed = JSON.parse(rawErr) as { error?: string };
            if (parsed?.error) errMsg = parsed.error;
          } catch {
            const snippet = rawErr
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 160);
            if (snippet) errMsg = `${snippet} (${res.status})`;
          }
        }
      } catch {
        // ignore stream read error
      }
      throw new ApiError(errMsg, res.status);
    }
    if (kind !== 'report' && contentType.includes('text/html')) {
      throw new ApiError(
        `Export route ${getUrl} returned HTML instead of ${kind} file. Check server deployment.`,
        502,
      );
    }
    const filename = parseContentDispositionFilename(
      res.headers.get('content-disposition'),
      fallbackFilename,
    );
    return { blob: await res.blob(), filename, contentType };
  },
  listExportHistory: () =>
    request<{ history: ExportHistoryRecord[]; templates: ExportTemplateSpec[] }>('/api/exports/history'),

  listCostCodes: () => request<{ cost_codes: CostCode[] }>('/api/cost-codes'),
  suggestCostCodes: (text: string) =>
    request<{
      suggestions: Array<{
        code: string;
        description: string;
        matched_keywords: string[];
        score: number;
        basis: 'keyword_match';
      }>;
      note: string;
    }>(`/api/cost-codes/suggest?text=${encodeURIComponent(text)}`),
  addCostCode: (payload: { code: string; description: string; phase?: string }) =>
    request<{ cost_code: CostCode; cost_codes: CostCode[] }>('/api/cost-codes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCosts: (projectId?: string) =>
    request<{
      budgets: CostCodeBudget[];
      expenses: ProjectExpense[];
      metrics: DashboardMetrics;
      policy: PayrollPolicy;
    }>(`/api/costs${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`),
  upsertBudget: (payload: {
    project_id: string;
    cost_code: string;
    budget_dollars: number;
    planned_hours: number;
  }) => request<{ budget: CostCodeBudget; budgets: CostCodeBudget[] }>('/api/budgets', { method: 'POST', body: JSON.stringify(payload) }),
  addExpense: (payload: {
    project_id: string;
    cost_code: string;
    expense_date?: string;
    category: ProjectExpense['category'];
    vendor: string;
    description: string;
    amount_dollars: number;
  }) => request<{ expense: ProjectExpense; expenses: ProjectExpense[] }>('/api/expenses', { method: 'POST', body: JSON.stringify(payload) }),
  deleteExpense: (expenseId: string) =>
    request<{ ok: boolean; expenses: ProjectExpense[] }>(`/api/expenses/${encodeURIComponent(expenseId)}`, { method: 'DELETE' }),

  listWorkers: () => request<{ workers: Worker[] }>('/api/workers'),
  addWorker: (payload: {
    employee_id: string;
    name: string;
    classification?: string | null;
    union?: string | null;
    default_rate?: number | null;
    shift?: string | null;
    availability?: Worker['availability'];
  }) =>
    request<{ worker: Worker; workers: Worker[] }>('/api/workers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSafety: (projectId?: string) =>
    request<{ records: SafetyRecord[] }>(
      `/api/safety${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`,
    ),
  addSafety: (payload: Omit<SafetyRecord, 'record_id' | 'created_at'>) =>
    request<{ record: SafetyRecord; records: SafetyRecord[] }>('/api/safety', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSafety: (recordId: string, status: SafetyRecord['status'], corrective_action?: string) =>
    request<{ record: SafetyRecord; records: SafetyRecord[] }>(
      `/api/safety/${encodeURIComponent(recordId)}`,
      { method: 'PATCH', body: JSON.stringify({ status, corrective_action }) },
    ),

  getOperations: (projectId?: string) =>
    request<{ equipment: EquipmentItem[]; materials: MaterialRecord[] }>(
      `/api/operations${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`,
    ),
  addEquipment: (payload: Omit<EquipmentItem, 'created_at'>) =>
    request<{ item: EquipmentItem; equipment: EquipmentItem[] }>('/api/equipment', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  addMaterial: (payload: Omit<MaterialRecord, 'material_id' | 'created_at'>) =>
    request<{ record: MaterialRecord; materials: MaterialRecord[] }>('/api/materials', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMaterial: (materialId: string, patch: Partial<Pick<MaterialRecord, 'quantity_used' | 'status' | 'notes'>>) =>
    request<{ record: MaterialRecord; materials: MaterialRecord[] }>(
      `/api/materials/${encodeURIComponent(materialId)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
    ),

  getAudit: () =>
    request<{ events: AuditEvent[]; anomalies: AnomalyItem[] }>('/api/audit'),

  askAssistant: (payload: {
    question: string;
    mode: 'qa' | 'daily_summary' | 'weekly_report' | 'anomaly_review';
    project_id?: string;
  }) =>
    request<{ answer: string; model: string }>('/api/ai/assistant', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listConnectors: () =>
    request<{
      connectors: ConnectorStatus[];
      sync_logs: IntegrationSyncLog[];
      callback_url: string;
    }>('/api/integrations'),
  getConnectorAuthUrl: (connectorId: ConnectorStatus['id']) =>
    request<{ url: string }>(`/api/integrations/${encodeURIComponent(connectorId)}/auth-url`),
  disconnectConnector: (connectorId: ConnectorStatus['id']) =>
    request<{ ok: boolean }>(`/api/integrations/${encodeURIComponent(connectorId)}/disconnect`, {
      method: 'POST',
    }),
  syncLogToConnector: (
    connectorId: ConnectorStatus['id'],
    logId: string,
    overrideUnapproved = false,
  ) =>
    requestLogScoped<{
      ok: boolean;
      deduplicated?: boolean;
      sync_log: IntegrationSyncLog;
      error?: string;
    }>(logId, `/api/integrations/${encodeURIComponent(connectorId)}/sync/${encodeURIComponent(logId)}`, {
      method: 'POST',
      body: JSON.stringify({ override_unapproved: overrideUnapproved }),
    }),
};
