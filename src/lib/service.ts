import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DEFAULT_COST_CODES,
  DEFAULT_PAYROLL_POLICY,
  DEFAULT_WORKERS,
  SAMPLE_PAPER_LOG,
  computeCrewHours,
  computeEntryLaborCostCents,
  computeTotalHours,
  createDailyLog,
  createTimeEntry,
  shortId,
  todayIso,
} from './models.ts';
import type {
  AnomalyItem,
  AuditEvent,
  CostCode,
  CostCodeBudget,
  DailyLog,
  EquipmentItem,
  ExportHistoryRecord,
  ExportTemplateId,
  IntegrationSyncLog,
  MaterialRecord,
  OcrDocumentRecord,
  PayType,
  PayrollPolicy,
  Project,
  ProjectExpense,
  ProjectMilestone,
  SafetyRecord,
  TimeEntry,
  UserRole,
  Worker,
} from './models.ts';
import { mapOcrToDailyLog, simulateOcrFromPaperText } from './ocrBridge.ts';
import { buildExportBundle, buildTemplateCsv, validateForPayroll } from './exportEngine.ts';
import type { ExportBundle } from './exportEngine.ts';
import { buildSiteIntelligence } from './intelligenceEngine.ts';
import type { SiteIntelligenceReport } from './intelligenceEngine.ts';

interface PersistedState {
  schema_version: number;
  payroll_policy: PayrollPolicy;
  projects: Project[];
  milestones: ProjectMilestone[];
  cost_codes: CostCode[];
  cost_code_budgets: CostCodeBudget[];
  expenses: ProjectExpense[];
  workers: Worker[];
  logs: DailyLog[];
  safety_records: SafetyRecord[];
  equipment: EquipmentItem[];
  materials: MaterialRecord[];
  ocr_documents: OcrDocumentRecord[];
  export_history: ExportHistoryRecord[];
  integration_sync_logs?: IntegrationSyncLog[];
  audit_events: AuditEvent[];
}

export interface ActorContext {
  name: string;
  role: UserRole;
}

export interface DashboardMetrics {
  active_projects: number;
  total_projects: number;
  total_workers: number;
  configured_rate_workers: number;
  total_logs: number;
  total_entries: number;
  total_hours: number;
  regular_hours: number;
  ot_hours: number;
  dt_hours: number;
  total_labor_cost_cents: number | null;
  total_expenses_cents: number;
  total_budget_cents: number | null;
  pending_approvals: number;
  open_safety_items: number;
  active_equipment: number;
  maintenance_equipment: number;
  low_stock_materials: number;
  delayed_logs: number;
  validation_issue_count: number;
  exports_completed: number;
  cost_code_distribution: Array<{ code: string; description: string; hours: number; labor_cost_cents: number }>;
  daily_hours_trend: Array<{ date: string; regular: number; ot: number; dt: number; total: number }>;
  project_breakdown: Array<{
    project_id: string;
    project_name: string;
    status: string;
    progress_pct: number;
    hours: number;
    log_count: number;
    budget_cents: number | null;
    labor_cost_cents: number;
    expense_cents: number;
    open_safety: number;
  }>;
  anomalies: AnomalyItem[];
}

export class SiteLogService {
  private readonly storePath: string | null;
  private lastLoadedMtimeMs = 0;
  private payrollPolicy: PayrollPolicy = { ...DEFAULT_PAYROLL_POLICY };
  private projects = new Map<string, Project>();
  private milestones = new Map<string, ProjectMilestone>();
  private costCodes = new Map<string, CostCode>();
  private costCodeBudgets = new Map<string, CostCodeBudget>();
  private expenses = new Map<string, ProjectExpense>();
  private workers = new Map<string, Worker>();
  private logs = new Map<string, DailyLog>();
  private safetyRecords = new Map<string, SafetyRecord>();
  private equipment = new Map<string, EquipmentItem>();
  private materials = new Map<string, MaterialRecord>();
  private ocrDocuments = new Map<string, OcrDocumentRecord>();
  private exportHistory: ExportHistoryRecord[] = [];
  private integrationSyncLogs: IntegrationSyncLog[] = [];
  private auditEvents: AuditEvent[] = [];

  constructor(options: { seedDemo?: boolean; storePath?: string | null } = {}) {
    const seedDemo = options.seedDemo ?? true;
    const isVercel = Boolean(
      process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME,
    );
    this.storePath =
      options.storePath === null
        ? null
        : options.storePath ||
          process.env.SITELOG_DATA_PATH ||
          (isVercel
            ? path.join('/tmp', 'sitelog_store.json')
            : path.resolve(process.cwd(), 'data', 'sitelog_store.json'));

    const loaded = this.loadFromDisk();
    if (!loaded) {
      for (const c of DEFAULT_COST_CODES) {
        this.costCodes.set(c.code, { ...c });
      }
      for (const w of DEFAULT_WORKERS) {
        this.workers.set(w.employee_id, { ...w });
      }
      if (seedDemo) {
        this.seedOriginalDemo();
      }
      this.persist();
    }
  }

  getStorageMode(): string {
    if (!this.storePath) return 'in-memory';
    if (
      (process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME) &&
      !process.env.SITELOG_DATA_PATH
    ) {
      return 'vercel-ephemeral-tmp';
    }
    return 'local-json-atomic';
  }

  private seedOriginalDemo(): void {
    // Seed ONLY the original project & SAMPLE_PAPER_LOG from Vedrathod21/sitelog-bridge.
    // No fabricated financial rates, expenses, safety incidents, or fake metrics.
    const now = new Date().toISOString();
    this.projects.set('PRJ-2026-014', {
      project_id: 'PRJ-2026-014',
      project_name: 'Downtown Commercial Tower',
      location: '',
      manager: '',
      superintendent: 'James Rivera',
      status: 'active',
      budget_cents: null,
      start_date: '2026-12-26',
      target_end_date: '',
      progress_pct: 0,
      notes: 'Seeded from original SITELOG BRIDGE demo dataset (Vedrathod21/sitelog-bridge).',
      created_at: now,
    });

    const demo = this.ingestPaperText(
      SAMPLE_PAPER_LOG,
      'PRJ-2026-014',
      'Downtown Commercial Tower',
      '2026-12-26',
      { name: 'System Seed', role: 'super_admin' },
      false,
      {
        fixedLogId: 'LOG-DEMO-014',
        fixedDocId: 'DOC-DEMO-014',
        fixedEntryPrefix: 'ENT-DEMO-014',
      },
    );
    this.approve(demo.log_id, 'James Rivera', { name: 'James Rivera', role: 'superintendent' }, false);
    this.recordAudit(
      { name: 'System Seed', role: 'super_admin' },
      'seed_demo',
      'daily_log',
      demo.log_id,
      demo.project_id,
      'Initialized workspace with original SITELOG BRIDGE PRJ-2026-014 demo log (no fabricated rates or incidents).',
    );
  }

  private loadFromDisk(): boolean {
    if (!this.storePath) return false;
    try {
      if (!fs.existsSync(this.storePath)) return false;
      const stat = fs.statSync(this.storePath);
      const raw = fs.readFileSync(this.storePath, 'utf-8');
      const data = JSON.parse(raw) as Partial<PersistedState>;
      if (!data || typeof data !== 'object') return false;

      this.projects.clear();
      this.milestones.clear();
      this.costCodes.clear();
      this.costCodeBudgets.clear();
      this.expenses.clear();
      this.workers.clear();
      this.logs.clear();
      this.safetyRecords.clear();
      this.equipment.clear();
      this.materials.clear();
      this.ocrDocuments.clear();

      if (data.payroll_policy) {
        this.payrollPolicy = { ...DEFAULT_PAYROLL_POLICY, ...data.payroll_policy };
      }
      for (const c of data.cost_codes ?? DEFAULT_COST_CODES) this.costCodes.set(c.code, c);
      for (const w of data.workers ?? DEFAULT_WORKERS) this.workers.set(w.employee_id, w);
      for (const p of data.projects ?? []) this.projects.set(p.project_id, p);
      for (const m of data.milestones ?? []) this.milestones.set(m.milestone_id, m);
      for (const b of data.cost_code_budgets ?? []) {
        this.costCodeBudgets.set(`${b.project_id}|${b.cost_code}`, b);
      }
      for (const e of data.expenses ?? []) this.expenses.set(e.expense_id, e);
      for (const l of data.logs ?? []) this.logs.set(l.log_id, l);
      for (const s of data.safety_records ?? []) this.safetyRecords.set(s.record_id, s);
      for (const eq of data.equipment ?? []) this.equipment.set(eq.equipment_id, eq);
      for (const mat of data.materials ?? []) this.materials.set(mat.material_id, mat);
      for (const doc of data.ocr_documents ?? []) this.ocrDocuments.set(doc.doc_id, doc);
      this.exportHistory = data.export_history ?? [];
      this.integrationSyncLogs = data.integration_sync_logs ?? [];
      this.auditEvents = data.audit_events ?? [];
      this.lastLoadedMtimeMs = stat.mtimeMs;
      return true;
    } catch (err) {
      console.error('[SiteLogService] Failed to load persisted store:', err);
      return false;
    }
  }

  private syncFromDiskIfNewer(): void {
    if (!this.storePath) return;
    try {
      if (!fs.existsSync(this.storePath)) return;
      const stat = fs.statSync(this.storePath);
      if (stat.mtimeMs > this.lastLoadedMtimeMs) {
        this.loadFromDisk();
      }
    } catch {
      // non-fatal on ephemeral filesystem races
    }
  }

  private persist(): void {
    if (!this.storePath) return;
    try {
      const dir = path.dirname(this.storePath);
      fs.mkdirSync(dir, { recursive: true });
      const snapshot: PersistedState = {
        schema_version: 2,
        payroll_policy: this.payrollPolicy,
        projects: Array.from(this.projects.values()),
        milestones: Array.from(this.milestones.values()),
        cost_codes: Array.from(this.costCodes.values()),
        cost_code_budgets: Array.from(this.costCodeBudgets.values()),
        expenses: Array.from(this.expenses.values()),
        workers: Array.from(this.workers.values()),
        logs: Array.from(this.logs.values()),
        safety_records: Array.from(this.safetyRecords.values()),
        equipment: Array.from(this.equipment.values()),
        materials: Array.from(this.materials.values()),
        ocr_documents: Array.from(this.ocrDocuments.values()),
        export_history: this.exportHistory,
        integration_sync_logs: this.integrationSyncLogs.slice(0, 300),
        audit_events: this.auditEvents.slice(0, 500),
      };
      const tmp = `${this.storePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf-8');
      fs.renameSync(tmp, this.storePath);
      this.lastLoadedMtimeMs = fs.statSync(this.storePath).mtimeMs;
    } catch (err) {
      console.error('[SiteLogService] Failed to persist store:', err);
    }
  }

  private recordAudit(
    actor: ActorContext | undefined,
    action: string,
    entity_type: string,
    entity_id: string,
    project_id: string | null,
    summary: string,
  ): void {
    this.auditEvents.unshift({
      audit_id: shortId(),
      timestamp: new Date().toISOString(),
      actor_name: actor?.name || 'Workspace User',
      actor_role: actor?.role || 'superintendent',
      action,
      entity_type,
      entity_id,
      project_id,
      summary,
    });
    if (this.auditEvents.length > 500) {
      this.auditEvents.length = 500;
    }
  }

  private ensureProject(projectId: string, projectName: string, superintendent = ''): Project {
    const existing = this.projects.get(projectId);
    if (existing) return existing;
    const project: Project = {
      project_id: projectId,
      project_name: projectName,
      location: '',
      manager: '',
      superintendent,
      status: 'active',
      budget_cents: null,
      start_date: todayIso(),
      target_end_date: '',
      progress_pct: 0,
      notes: '',
      created_at: new Date().toISOString(),
    };
    this.projects.set(projectId, project);
    return project;
  }

  // ---------- Payroll Policy ----------
  getPayrollPolicy(): PayrollPolicy {
    return { ...this.payrollPolicy };
  }

  updatePayrollPolicy(
    patch: Partial<Omit<PayrollPolicy, 'updated_at'>>,
    actor?: ActorContext,
  ): PayrollPolicy {
    this.payrollPolicy = {
      ...this.payrollPolicy,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    this.recordAudit(
      actor,
      'update_policy',
      'payroll_policy',
      'default',
      null,
      `Updated payroll policy: OT ${this.payrollPolicy.ot_multiplier}x, DT ${this.payrollPolicy.dt_multiplier}x, daily warn ${this.payrollPolicy.warning_daily_hours}h.`,
    );
    this.persist();
    return this.getPayrollPolicy();
  }

  // ---------- Projects & Milestones ----------
  listProjects(): Project[] {
    return Array.from(this.projects.values()).sort((a, b) =>
      a.project_id.localeCompare(b.project_id),
    );
  }

  upsertProject(input: Partial<Project> & { project_id: string; project_name: string }, actor?: ActorContext): Project {
    const id = input.project_id.trim();
    const existing = this.projects.get(id);
    const project: Project = {
      project_id: id,
      project_name: input.project_name.trim(),
      location: input.location ?? existing?.location ?? '',
      manager: input.manager ?? existing?.manager ?? '',
      superintendent: input.superintendent ?? existing?.superintendent ?? '',
      status: input.status ?? existing?.status ?? 'active',
      budget_cents:
        input.budget_cents !== undefined ? input.budget_cents : existing?.budget_cents ?? null,
      start_date: input.start_date ?? existing?.start_date ?? todayIso(),
      target_end_date: input.target_end_date ?? existing?.target_end_date ?? '',
      progress_pct: Math.min(100, Math.max(0, Number(input.progress_pct ?? existing?.progress_pct ?? 0))),
      notes: input.notes ?? existing?.notes ?? '',
      created_at: existing?.created_at ?? new Date().toISOString(),
    };
    this.projects.set(id, project);
    this.recordAudit(
      actor,
      existing ? 'update_project' : 'create_project',
      'project',
      id,
      id,
      `${existing ? 'Updated' : 'Created'} project ${project.project_name} (${id}).`,
    );
    this.persist();
    return project;
  }

  listMilestones(projectId?: string): ProjectMilestone[] {
    const all = Array.from(this.milestones.values());
    return (projectId ? all.filter((m) => m.project_id === projectId) : all).sort((a, b) =>
      (a.due_date || '9999').localeCompare(b.due_date || '9999'),
    );
  }

  addMilestone(
    input: {
      project_id: string;
      title: string;
      owner?: string;
      start_date?: string;
      due_date?: string;
      depends_on?: string[];
      progress_pct?: number;
      status?: ProjectMilestone['status'];
      notes?: string;
    },
    actor?: ActorContext,
  ): ProjectMilestone {
    const milestone: ProjectMilestone = {
      milestone_id: shortId(),
      project_id: input.project_id.trim(),
      title: input.title.trim(),
      owner: input.owner?.trim() || '',
      start_date: input.start_date?.trim() || '',
      due_date: input.due_date || '',
      depends_on: Array.isArray(input.depends_on)
        ? input.depends_on.map((d) => String(d).trim()).filter(Boolean)
        : [],
      progress_pct: Math.min(100, Math.max(0, Number(input.progress_pct ?? 0))),
      status: input.status || 'pending',
      notes: input.notes?.trim() || '',
      created_at: new Date().toISOString(),
    };
    this.milestones.set(milestone.milestone_id, milestone);
    this.recordAudit(
      actor,
      'create_milestone',
      'milestone',
      milestone.milestone_id,
      milestone.project_id,
      `Added milestone "${milestone.title}".`,
    );
    this.persist();
    return milestone;
  }

  updateMilestone(
    milestoneId: string,
    patch: Partial<Omit<ProjectMilestone, 'milestone_id' | 'created_at'>>,
    actor?: ActorContext,
  ): ProjectMilestone | null {
    const existing = this.milestones.get(milestoneId);
    if (!existing) return null;
    const updated: ProjectMilestone = {
      ...existing,
      ...patch,
      progress_pct: Math.min(100, Math.max(0, Number(patch.progress_pct ?? existing.progress_pct))),
    };
    this.milestones.set(milestoneId, updated);
    this.recordAudit(
      actor,
      'update_milestone',
      'milestone',
      milestoneId,
      updated.project_id,
      `Updated milestone "${updated.title}" (${updated.status}, ${updated.progress_pct}%).`,
    );
    this.persist();
    return updated;
  }

  deleteMilestone(milestoneId: string, actor?: ActorContext): boolean {
    const existing = this.milestones.get(milestoneId);
    if (!existing) return false;
    this.milestones.delete(milestoneId);
    this.recordAudit(
      actor,
      'delete_milestone',
      'milestone',
      milestoneId,
      existing.project_id,
      `Removed milestone "${existing.title}".`,
    );
    this.persist();
    return true;
  }

  // ---------- Cost Codes & Budgets & Expenses ----------
  listCostCodes(): CostCode[] {
    return Array.from(this.costCodes.values());
  }

  addCostCode(code: string, description: string, phase?: string | null, actor?: ActorContext): CostCode {
    const cc: CostCode = {
      code: code.trim(),
      description: description.trim(),
      phase: phase ?? null,
      active: true,
    };
    this.costCodes.set(cc.code, cc);
    this.recordAudit(
      actor,
      'upsert_cost_code',
      'cost_code',
      cc.code,
      null,
      `Saved cost code ${cc.code} (${cc.description}).`,
    );
    this.persist();
    return cc;
  }

  listBudgets(projectId?: string): CostCodeBudget[] {
    const all = Array.from(this.costCodeBudgets.values());
    return projectId ? all.filter((b) => b.project_id === projectId) : all;
  }

  upsertBudget(
    input: { project_id: string; cost_code: string; budget_cents: number; planned_hours: number },
    actor?: ActorContext,
  ): CostCodeBudget {
    const key = `${input.project_id}|${input.cost_code}`;
    const budget: CostCodeBudget = {
      project_id: input.project_id.trim(),
      cost_code: input.cost_code.trim(),
      budget_cents: Math.max(0, Math.round(input.budget_cents)),
      planned_hours: Math.max(0, Math.round(input.planned_hours * 100) / 100),
      updated_at: new Date().toISOString(),
    };
    this.costCodeBudgets.set(key, budget);
    this.recordAudit(
      actor,
      'upsert_budget',
      'cost_code_budget',
      key,
      budget.project_id,
      `Set budget for ${budget.cost_code} on ${budget.project_id}.`,
    );
    this.persist();
    return budget;
  }

  listExpenses(projectId?: string): ProjectExpense[] {
    const all = Array.from(this.expenses.values());
    return (projectId ? all.filter((e) => e.project_id === projectId) : all).sort((a, b) =>
      b.expense_date.localeCompare(a.expense_date),
    );
  }

  addExpense(
    input: {
      project_id: string;
      cost_code: string;
      expense_date?: string;
      category: ProjectExpense['category'];
      vendor: string;
      description: string;
      amount_cents: number;
    },
    actor?: ActorContext,
  ): ProjectExpense {
    const expense: ProjectExpense = {
      expense_id: shortId(),
      project_id: input.project_id.trim(),
      cost_code: input.cost_code.trim(),
      expense_date: input.expense_date || todayIso(),
      category: input.category,
      vendor: input.vendor.trim(),
      description: input.description.trim(),
      amount_cents: Math.max(0, Math.round(input.amount_cents)),
      status: 'recorded',
      created_at: new Date().toISOString(),
    };
    this.expenses.set(expense.expense_id, expense);
    this.recordAudit(
      actor,
      'create_expense',
      'expense',
      expense.expense_id,
      expense.project_id,
      `Recorded ${expense.category} expense (${expense.vendor}) under ${expense.cost_code}.`,
    );
    this.persist();
    return expense;
  }

  deleteExpense(expenseId: string, actor?: ActorContext): boolean {
    const existing = this.expenses.get(expenseId);
    if (!existing) return false;
    this.expenses.delete(expenseId);
    this.recordAudit(
      actor,
      'delete_expense',
      'expense',
      expenseId,
      existing.project_id,
      `Deleted expense ${expenseId}.`,
    );
    this.persist();
    return true;
  }

  // ---------- Workers ----------
  listWorkers(): Worker[] {
    return Array.from(this.workers.values());
  }

  addWorker(
    employeeId: string,
    name: string,
    classification?: string | null,
    union?: string | null,
    defaultRate?: number | null,
    shift?: string | null,
    availability?: Worker['availability'],
    actor?: ActorContext,
  ): Worker {
    const id = employeeId.trim();
    const existing = this.workers.get(id);
    const w: Worker = {
      employee_id: id,
      name: name.trim(),
      classification: classification ?? existing?.classification ?? null,
      union: union ?? existing?.union ?? null,
      default_rate:
        defaultRate !== undefined ? defaultRate : existing?.default_rate ?? null,
      shift: shift ?? existing?.shift ?? 'Day',
      availability: availability ?? existing?.availability ?? 'assigned',
      notes: existing?.notes ?? null,
    };
    this.workers.set(w.employee_id, w);
    this.recordAudit(
      actor,
      existing ? 'update_worker' : 'create_worker',
      'worker',
      w.employee_id,
      null,
      `${existing ? 'Updated' : 'Added'} worker ${w.name} (${w.employee_id}).`,
    );
    this.persist();
    return w;
  }

  // ---------- Daily Logs ----------
  createLog(
    params: {
      project_id: string;
      project_name: string;
      log_date?: string;
      superintendent?: string;
      weather?: string;
      temperature?: string | null;
      work_performed?: string;
      delays?: string;
      safety_notes?: string;
      equipment?: string;
      materials_received?: string;
      visitors?: string;
      client_request_id?: string;
    },
    actor?: ActorContext,
  ): DailyLog {
    if (params.client_request_id) {
      for (const existing of this.logs.values()) {
        if (existing.client_request_id === params.client_request_id) {
          return existing;
        }
      }
    }
    this.ensureProject(params.project_id, params.project_name, params.superintendent || '');
    const log = createDailyLog({
      project_id: params.project_id,
      project_name: params.project_name,
      log_date: params.log_date,
      superintendent: params.superintendent || '',
      weather: params.weather || '',
      temperature: params.temperature ?? null,
      work_performed: params.work_performed || '',
      delays: params.delays || '',
      safety_notes: params.safety_notes || '',
      equipment: params.equipment || '',
      materials_received: params.materials_received || '',
      visitors: params.visitors || '',
      source: params.client_request_id ? 'offline_sync' : 'manual',
      status: 'draft',
    });
    if (params.client_request_id) {
      log.client_request_id = params.client_request_id;
    }
    this.logs.set(log.log_id, log);
    this.recordAudit(
      actor,
      'create_log',
      'daily_log',
      log.log_id,
      log.project_id,
      `Created daily log for ${log.project_name} (${log.log_date})${params.client_request_id ? ' via offline sync' : ''}.`,
    );
    this.persist();
    return log;
  }

  hydrateLog(
    incoming: Omit<Partial<DailyLog>, 'entries'> & {
      log_id: string;
      entries?: Array<Partial<TimeEntry>>;
    },
    actor?: ActorContext,
  ): DailyLog {
    const createValidationError = (message: string, status = 400): Error & { status: number } => {
      const err = new Error(message) as Error & { status: number };
      err.status = status;
      return err;
    };

    if (!incoming || typeof incoming !== 'object') {
      throw createValidationError('Invalid log snapshot payload');
    }

    const logId = typeof incoming.log_id === 'string' ? incoming.log_id.trim() : '';
    if (!logId || logId.length > 60 || /[\s\\/\0]|\.\./.test(logId)) {
      throw createValidationError('Invalid log_id in hydration payload');
    }

    const projectId = typeof incoming.project_id === 'string' ? incoming.project_id.trim() : '';
    if (!projectId || projectId.length > 40 || /[\s\\/\0]|\.\./.test(projectId)) {
      throw createValidationError('Invalid project_id reference in hydration payload');
    }

    const projectName =
      typeof incoming.project_name === 'string' ? incoming.project_name.trim() : '';
    if (!projectName || projectName.length > 120) {
      throw createValidationError('Invalid project_name in hydration payload');
    }

    const rawDate =
      typeof incoming.log_date === 'string' ? incoming.log_date.trim() : '';
    if (rawDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      throw createValidationError('Invalid log_date format (expected YYYY-MM-DD)');
    }
    const logDate = rawDate || todayIso();

    if (incoming.entries !== undefined && !Array.isArray(incoming.entries)) {
      throw createValidationError('entries must be an array');
    }
    const rawEntries = incoming.entries ?? [];
    if (rawEntries.length > 500) {
      throw createValidationError('Too many entries in hydration payload');
    }

    const seenEntryIds = new Set<string>();
    const validatedEntries: Array<Partial<TimeEntry> & { entry_id: string }> = [];
    for (const rawEntry of rawEntries) {
      if (!rawEntry || typeof rawEntry !== 'object') {
        throw createValidationError('Invalid time entry in hydration payload');
      }
      const entryId = typeof rawEntry.entry_id === 'string' ? rawEntry.entry_id.trim() : '';
      if (!entryId || entryId.length > 60 || /[\s\\/\0]|\.\./.test(entryId)) {
        throw createValidationError('Invalid entry_id in hydration payload');
      }
      if (seenEntryIds.has(entryId)) continue;
      seenEntryIds.add(entryId);

      const empId = typeof rawEntry.employee_id === 'string' ? rawEntry.employee_id.trim() : '';
      if (!empId) {
        throw createValidationError(`Entry "${entryId}" is missing employee_id`);
      }

      const reg = Number(rawEntry.hours_regular ?? 0);
      const ot = Number(rawEntry.hours_ot ?? 0);
      const dt = Number(rawEntry.hours_dt ?? 0);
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
        throw createValidationError(`Entry "${entryId}" has invalid hours`);
      }

      const rawPayType = String(rawEntry.pay_type || 'regular');
      const payType: PayType =
        rawPayType === 'overtime' ||
        rawPayType === 'doubletime' ||
        rawPayType === 'prevailing' ||
        rawPayType === 'travel'
          ? rawPayType
          : rawPayType === 'double_time'
            ? 'doubletime'
            : 'regular';

      validatedEntries.push({
        ...rawEntry,
        entry_id: entryId,
        employee_id: empId,
        hours_regular: reg,
        hours_ot: ot,
        hours_dt: dt,
        pay_type: payType,
      });
    }

    const existing = this.logs.get(logId);
    if (existing) {
      if (existing.project_id !== projectId) {
        throw createValidationError(
          `Hydration project reference "${projectId}" does not match existing log project "${existing.project_id}".`,
          409,
        );
      }

      const existingIds = new Set(existing.entries.map((e) => e.entry_id));
      let addedCount = 0;
      for (const entry of validatedEntries) {
        if (existingIds.has(entry.entry_id)) continue;
        existingIds.add(entry.entry_id);
        const worker = this.workers.get(entry.employee_id || '');
        const code = String(entry.cost_code || '').trim();
        const cc = code ? this.costCodes.get(code) : undefined;
        existing.entries.push(
          createTimeEntry({
            ...entry,
            project_id: existing.project_id,
            project_name: existing.project_name,
            work_date:
              entry.work_date && /^\d{4}-\d{2}-\d{2}$/.test(entry.work_date)
                ? entry.work_date
                : existing.log_date,
            employee_name: worker?.name || entry.employee_name || entry.employee_id,
            classification: worker?.classification || entry.classification || '',
            cost_code: code,
            cost_code_desc: cc?.description || entry.cost_code_desc || '',
          }),
        );
        addedCount += 1;
      }

      let metadataUpdated = false;
      const fillIfEmpty = <K extends 'weather' | 'superintendent' | 'work_performed' | 'delays' | 'safety_notes' | 'equipment' | 'materials_received' | 'visitors'>(
        key: K,
      ) => {
        const val = typeof incoming[key] === 'string' ? incoming[key]!.trim() : '';
        if (!existing[key] && val) {
          existing[key] = val;
          metadataUpdated = true;
        }
      };
      fillIfEmpty('weather');
      fillIfEmpty('superintendent');
      fillIfEmpty('work_performed');
      fillIfEmpty('delays');
      fillIfEmpty('safety_notes');
      fillIfEmpty('equipment');
      fillIfEmpty('materials_received');
      fillIfEmpty('visitors');
      if (existing.temperature === null && incoming.temperature) {
        existing.temperature = String(incoming.temperature);
        metadataUpdated = true;
      }

      if (addedCount > 0 || metadataUpdated) {
        existing.total_crew_hours = computeCrewHours(existing.entries);
        this.recordAudit(
          actor,
          'hydrate_log_merge',
          'daily_log',
          existing.log_id,
          existing.project_id,
          `Merged ${addedCount} missing entr${addedCount === 1 ? 'y' : 'ies'} into existing log #${existing.log_id}.`,
        );
        this.persist();
      }
      return existing;
    }

    const knownProject = this.projects.get(projectId);
    const canonicalProjectName = knownProject?.project_name || projectName;
    if (!knownProject) {
      this.ensureProject(projectId, canonicalProjectName, incoming.superintendent || '');
    }

    const normalizedEntries: TimeEntry[] = validatedEntries.map((entry) => {
      const worker = this.workers.get(entry.employee_id || '');
      const code = String(entry.cost_code || '').trim();
      const cc = code ? this.costCodes.get(code) : undefined;
      return createTimeEntry({
        ...entry,
        project_id: projectId,
        project_name: canonicalProjectName,
        work_date:
          entry.work_date && /^\d{4}-\d{2}-\d{2}$/.test(entry.work_date)
            ? entry.work_date
            : logDate,
        employee_name: worker?.name || entry.employee_name || entry.employee_id,
        classification: worker?.classification || entry.classification || '',
        cost_code: code,
        cost_code_desc: cc?.description || entry.cost_code_desc || '',
      });
    });

    const safeOcrDocId =
      incoming.ocr_doc_id && this.ocrDocuments.has(incoming.ocr_doc_id)
        ? incoming.ocr_doc_id
        : null;

    const hydrated = createDailyLog({
      ...incoming,
      log_id: logId,
      project_id: projectId,
      project_name: canonicalProjectName,
      log_date: logDate,
      ocr_doc_id: safeOcrDocId,
      entries: normalizedEntries,
    });
    this.logs.set(hydrated.log_id, hydrated);
    this.recordAudit(
      actor,
      'hydrate_log',
      'daily_log',
      hydrated.log_id,
      hydrated.project_id,
      `Synced log #${hydrated.log_id} (${hydrated.entries.length} entries) to active serverless instance.`,
    );
    this.persist();
    return hydrated;
  }

  // ---------- OCR Documents (Immutable Evidence + SHA-256 Duplicate Detection) ----------
  findDuplicateOcrDocument(rawOrBase64: string): OcrDocumentRecord | null {
    const hash = crypto.createHash('sha256').update(rawOrBase64).digest('hex');
    for (const doc of this.ocrDocuments.values()) {
      if (doc.sha256_hash === hash) return doc;
    }
    return null;
  }

  listOcrDocuments(): OcrDocumentRecord[] {
    return Array.from(this.ocrDocuments.values()).sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    );
  }

  registerOcrDocument(
    params: {
      rawPayloadForHash: string;
      filename: string;
      mime_type: string;
      size_bytes: number;
      provider: OcrDocumentRecord['provider'];
      raw_text: string;
      overall_confidence: number | null;
      flagged_fields: string[];
      linked_log_id: string | null;
      fixedDocId?: string;
    },
    shouldPersist = true,
  ): OcrDocumentRecord {
    const sha256_hash = crypto
      .createHash('sha256')
      .update(params.rawPayloadForHash)
      .digest('hex');
    const doc: OcrDocumentRecord = {
      doc_id: params.fixedDocId || shortId(),
      sha256_hash,
      filename: params.filename,
      mime_type: params.mime_type,
      size_bytes: params.size_bytes,
      provider: params.provider,
      raw_text: params.raw_text,
      overall_confidence: params.overall_confidence,
      flagged_fields: params.flagged_fields,
      linked_log_id: params.linked_log_id,
      corrections: [],
      created_at: new Date().toISOString(),
    };
    this.ocrDocuments.set(doc.doc_id, doc);
    if (shouldPersist) this.persist();
    return doc;
  }

  ingestPaperText(
    rawText: string,
    projectId = 'PRJ-001',
    projectName = 'Demo Commercial Tower',
    logDate?: string | null,
    actor?: ActorContext,
    shouldPersist = true,
    fixedIds?: { fixedLogId?: string; fixedDocId?: string; fixedEntryPrefix?: string },
  ): DailyLog {
    const workers = this.listWorkers();
    const codes = this.listCostCodes();
    this.ensureProject(projectId, projectName);
    const ocrData = simulateOcrFromPaperText(rawText, workers);
    const log = mapOcrToDailyLog(ocrData, projectId, projectName, logDate, workers, codes);
    if (fixedIds?.fixedLogId) {
      log.log_id = fixedIds.fixedLogId;
    }

    log.entries.forEach((e, idx) => {
      if (fixedIds?.fixedEntryPrefix) {
        e.entry_id = `${fixedIds.fixedEntryPrefix}-${idx + 1}`;
      }
      if (e.employee_id === 'UNK') {
        const found = workers.find(
          (w) => w.name.toLowerCase() === e.employee_name.toLowerCase(),
        );
        if (found) {
          e.employee_id = found.employee_id;
          e.classification = found.classification || '';
        }
      }
      if (e.cost_code && this.costCodes.has(e.cost_code)) {
        e.cost_code_desc = this.costCodes.get(e.cost_code)!.description;
      }
      e.status = 'submitted';
    });
    log.total_crew_hours = computeCrewHours(log.entries);

    const flagged: string[] = [];
    if (!log.weather) flagged.push('weather');
    if (!log.superintendent) flagged.push('superintendent');
    if (log.entries.some((e) => !e.cost_code)) flagged.push('missing_cost_code');

    const doc = this.registerOcrDocument(
      {
        rawPayloadForHash: rawText,
        filename: 'pasted_paper_log.txt',
        mime_type: 'text/plain',
        size_bytes: Buffer.byteLength(rawText, 'utf-8'),
        provider: 'heuristic-text',
        raw_text: rawText,
        overall_confidence: null,
        flagged_fields: flagged,
        linked_log_id: log.log_id,
        fixedDocId: fixedIds?.fixedDocId,
      },
      shouldPersist,
    );
    log.ocr_doc_id = doc.doc_id;
    this.logs.set(log.log_id, log);
    this.recordAudit(
      actor,
      'ingest_paper_text',
      'daily_log',
      log.log_id,
      log.project_id,
      `Ingested paper text via heuristic parser (${log.entries.length} entries).`,
    );
    if (shouldPersist) this.persist();
    return log;
  }

  ingestAiExtractedLog(
    params: {
      project_id: string;
      project_name: string;
      log_date: string;
      weather: string;
      temperature: string | null;
      superintendent: string;
      work_performed: string;
      delays: string;
      safety_notes: string;
      equipment: string;
      materials_received: string;
      raw_text: string;
      filename: string;
      mime_type: string;
      size_bytes: number;
      base64HashSource: string;
      overall_confidence: number;
      flagged_fields: string[];
      entries: Array<{
        name: string;
        employee_id: string | null;
        cost_code: string;
        hours_regular: number;
        hours_ot: number;
        hours_dt: number;
        confidence: number;
        review_note: string | null;
      }>;
    },
    actor?: ActorContext,
  ): { log: DailyLog; document: OcrDocumentRecord } {
    this.ensureProject(params.project_id, params.project_name, params.superintendent);
    const workers = this.listWorkers();

    const mappedEntries = params.entries.map((ent) => {
      const matchedWorker =
        (ent.employee_id && this.workers.get(ent.employee_id)) ||
        workers.find((w) => w.name.toLowerCase() === ent.name.toLowerCase());
      const cc = ent.cost_code ? this.costCodes.get(ent.cost_code) : undefined;
      const needsReview =
        ent.confidence < 0.8 || !ent.cost_code || !matchedWorker || Boolean(ent.review_note);

      return createTimeEntry({
        employee_id: matchedWorker?.employee_id || ent.employee_id || 'UNK',
        employee_name: matchedWorker?.name || ent.name,
        project_id: params.project_id,
        project_name: params.project_name,
        cost_code: ent.cost_code || '',
        cost_code_desc: cc?.description || '',
        work_date: params.log_date,
        hours_regular: Number(ent.hours_regular || 0),
        hours_ot: Number(ent.hours_ot || 0),
        hours_dt: Number(ent.hours_dt || 0),
        classification: matchedWorker?.classification || '',
        notes: ent.review_note ? `OCR review: ${ent.review_note}` : '',
        source: 'ocr_ai',
        status: 'draft',
        confidence: ent.confidence,
        review_flagged: needsReview,
      });
    });

    const log = createDailyLog({
      project_id: params.project_id,
      project_name: params.project_name,
      log_date: params.log_date,
      weather: params.weather,
      temperature: params.temperature,
      superintendent: params.superintendent,
      work_performed: params.work_performed,
      delays: params.delays,
      safety_notes: params.safety_notes,
      equipment: params.equipment,
      materials_received: params.materials_received,
      source: 'ocr_ai',
      ocr_raw_text: params.raw_text,
      entries: mappedEntries,
      status: 'draft',
    });

    const document = this.registerOcrDocument({
      rawPayloadForHash: params.base64HashSource,
      filename: params.filename,
      mime_type: params.mime_type,
      size_bytes: params.size_bytes,
      provider: 'gemini-helium',
      raw_text: params.raw_text,
      overall_confidence: params.overall_confidence,
      flagged_fields: params.flagged_fields,
      linked_log_id: log.log_id,
    });
    log.ocr_doc_id = document.doc_id;
    this.logs.set(log.log_id, log);
    this.recordAudit(
      actor,
      'ingest_ocr_ai',
      'daily_log',
      log.log_id,
      log.project_id,
      `Extracted ${log.entries.length} entries from "${params.filename}" via Gemini OCR (${Math.round(params.overall_confidence * 100)}% overall confidence).`,
    );
    this.persist();
    return { log, document };
  }

  addTimeEntry(
    logId: string,
    params: {
      employee_id: string;
      employee_name?: string;
      cost_code: string;
      hours_regular?: number;
      hours_ot?: number;
      hours_dt?: number;
      pay_type?: PayType;
      notes?: string;
      source?: string;
    },
    actor?: ActorContext,
  ): TimeEntry | null {
    const log = this.logs.get(logId);
    if (!log) return null;

    const worker = this.workers.get(params.employee_id);
    const cc = this.costCodes.get(params.cost_code);

    const te = createTimeEntry({
      employee_id: params.employee_id,
      employee_name: worker?.name || params.employee_name || params.employee_id,
      project_id: log.project_id,
      project_name: log.project_name,
      cost_code: params.cost_code,
      cost_code_desc: cc?.description || '',
      work_date: log.log_date,
      hours_regular: Number(params.hours_regular ?? 0),
      hours_ot: Number(params.hours_ot ?? 0),
      hours_dt: Number(params.hours_dt ?? 0),
      pay_type: params.pay_type || 'regular',
      classification: worker?.classification || '',
      notes: params.notes || '',
      source: params.source || 'manual',
      status: 'submitted',
    });

    log.entries.push(te);
    log.total_crew_hours = computeCrewHours(log.entries);
    this.recordAudit(
      actor,
      'add_entry',
      'time_entry',
      te.entry_id,
      log.project_id,
      `Added ${te.total_hours}h for ${te.employee_name} (${te.cost_code || 'no cost code'}) on ${log.log_date}.`,
    );
    this.persist();
    return te;
  }

  updateTimeEntry(
    logId: string,
    entryId: string,
    patch: Partial<
      Pick<
        TimeEntry,
        | 'cost_code'
        | 'hours_regular'
        | 'hours_ot'
        | 'hours_dt'
        | 'pay_type'
        | 'notes'
        | 'employee_id'
        | 'review_flagged'
      >
    >,
    actor?: ActorContext,
  ): TimeEntry | null {
    const log = this.logs.get(logId);
    if (!log) return null;
    const idx = log.entries.findIndex((e) => e.entry_id === entryId);
    if (idx === -1) return null;

    const existing = log.entries[idx];
    const nextCode = patch.cost_code ?? existing.cost_code;
    const nextEmpId = patch.employee_id ?? existing.employee_id;
    const worker = this.workers.get(nextEmpId);
    const cc = this.costCodes.get(nextCode);

    // Record OCR correction history if linked to an immutable OCR document
    if (log.ocr_doc_id && this.ocrDocuments.has(log.ocr_doc_id)) {
      const doc = this.ocrDocuments.get(log.ocr_doc_id)!;
      if (patch.cost_code !== undefined && patch.cost_code !== existing.cost_code) {
        doc.corrections.push({
          timestamp: new Date().toISOString(),
          actor: actor?.name || 'Workspace User',
          field: `${existing.employee_name}.cost_code`,
          previous_value: existing.cost_code,
          new_value: patch.cost_code,
        });
      }
      if (patch.hours_regular !== undefined && patch.hours_regular !== existing.hours_regular) {
        doc.corrections.push({
          timestamp: new Date().toISOString(),
          actor: actor?.name || 'Workspace User',
          field: `${existing.employee_name}.hours_regular`,
          previous_value: String(existing.hours_regular),
          new_value: String(patch.hours_regular),
        });
      }
    }

    const updated = createTimeEntry({
      ...existing,
      ...patch,
      employee_id: nextEmpId,
      employee_name: worker?.name || existing.employee_name,
      classification: worker?.classification || existing.classification,
      cost_code: nextCode,
      cost_code_desc: cc?.description || '',
      hours_regular: Number(patch.hours_regular ?? existing.hours_regular),
      hours_ot: Number(patch.hours_ot ?? existing.hours_ot),
      hours_dt: Number(patch.hours_dt ?? existing.hours_dt),
      // Editing clears review_flagged only when explicitly set or user fills missing code
      review_flagged:
        patch.review_flagged !== undefined
          ? patch.review_flagged
          : patch.cost_code
            ? false
            : existing.review_flagged,
    });

    log.entries[idx] = updated;
    log.total_crew_hours = computeCrewHours(log.entries);
    this.persist();
    return updated;
  }

  deleteTimeEntry(logId: string, entryId: string, actor?: ActorContext): boolean {
    const log = this.logs.get(logId);
    if (!log) return false;
    const target = log.entries.find((e) => e.entry_id === entryId);
    if (!target) return false;
    log.entries = log.entries.filter((e) => e.entry_id !== entryId);
    log.total_crew_hours = computeCrewHours(log.entries);
    this.recordAudit(
      actor,
      'delete_entry',
      'time_entry',
      entryId,
      log.project_id,
      `Removed time entry for ${target.employee_name} (${target.total_hours}h).`,
    );
    this.persist();
    return true;
  }

  updateLogMeta(
    logId: string,
    patch: Partial<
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
        | 'site_conditions'
        | 'equipment'
        | 'materials_received'
        | 'visitors'
      >
    >,
    actor?: ActorContext,
  ): DailyLog | null {
    const log = this.logs.get(logId);
    if (!log) return null;
    Object.assign(log, patch);
    if (patch.project_id || patch.project_name || patch.log_date) {
      for (const e of log.entries) {
        if (patch.project_id) e.project_id = patch.project_id;
        if (patch.project_name) e.project_name = patch.project_name;
        if (patch.log_date) e.work_date = patch.log_date;
      }
    }
    this.recordAudit(
      actor,
      'update_log_meta',
      'daily_log',
      log.log_id,
      log.project_id,
      `Updated daily log metadata for ${log.log_date}.`,
    );
    this.persist();
    return log;
  }

  validate(logId: string): string[] {
    const log = this.logs.get(logId);
    if (!log) return ['Log not found'];
    return validateForPayroll(log.entries, this.payrollPolicy);
  }

  approve(
    logId: string,
    approvedBy: string,
    actor?: ActorContext,
    shouldPersist = true,
  ): DailyLog | null {
    const log = this.logs.get(logId);
    if (!log) return null;
    const now = new Date().toISOString();
    log.status = 'approved';
    for (const e of log.entries) {
      e.status = 'approved';
      e.approved_by = approvedBy;
      e.approved_at = now;
      e.review_flagged = false;
    }
    this.recordAudit(
      actor,
      'approve_log',
      'daily_log',
      log.log_id,
      log.project_id,
      `Approved log #${log.log_id} (${log.total_crew_hours}h) as ${approvedBy}.`,
    );
    if (shouldPersist) this.persist();
    return log;
  }

  export(
    logId: string,
    templateId: ExportTemplateId = 'standard_payroll',
    actor?: ActorContext,
    options?: { overrideUnapproved?: boolean },
  ):
    | {
        blocked: false;
        log: DailyLog;
        bundle: ExportBundle;
        issues: string[];
        record: ExportHistoryRecord;
      }
    | {
        blocked: true;
        reasons: string[];
        issues: string[];
      }
    | null {
    const log = this.logs.get(logId);
    if (!log) return null;
    const issues = validateForPayroll(log.entries, this.payrollPolicy);
    const reasons: string[] = [];
    if (log.status !== 'approved' && log.status !== 'exported') {
      reasons.push(`Log status is "${log.status}" (requires superintendent approval before finalizing export).`);
    }
    if (log.entries.some((e) => e.review_flagged)) {
      reasons.push('One or more entries remain flagged for human OCR review.');
    }
    if (issues.length > 0) {
      reasons.push(`${issues.length} validation issue(s) remain unresolved.`);
    }

    if (reasons.length > 0 && !options?.overrideUnapproved) {
      return { blocked: true, reasons, issues };
    }

    log.status = 'exported';
    for (const e of log.entries) {
      e.status = 'exported';
    }
    const bundle = buildExportBundle(log);
    const idempotencyKey = crypto
      .createHash('sha256')
      .update(`${log.log_id}|${templateId}|${log.entries.length}|${log.total_crew_hours}`)
      .digest('hex')
      .slice(0, 16);

    const record: ExportHistoryRecord = {
      export_id: shortId(),
      log_id: log.log_id,
      project_id: log.project_id,
      template_id: templateId,
      format: 'bundle',
      filename: bundle.filenames.payroll_csv,
      idempotency_key: idempotencyKey,
      record_count: log.entries.length,
      status: 'completed',
      exported_by: actor?.name || 'Workspace User',
      exported_at: new Date().toISOString(),
      error_message: null,
    };
    this.exportHistory.unshift(record);
    this.recordAudit(
      actor,
      reasons.length > 0 ? 'export_bundle_override' : 'export_bundle',
      'export',
      record.export_id,
      log.project_id,
      reasons.length > 0
        ? `Exported bundle WITH EXPLICIT OVERRIDE (${templateId}, ${log.entries.length} entries) for log #${log.log_id}: ${reasons.join(' ')}`
        : `Exported same-day bundle (${templateId}, ${log.entries.length} entries) for log #${log.log_id}.`,
    );
    this.persist();
    return { blocked: false, log, bundle, issues, record };
  }

  getBackupSnapshot(actor?: ActorContext): {
    exported_at: string;
    schema_version: number;
    state: PersistedState;
  } {
    const exported_at = new Date().toISOString();
    this.recordAudit(
      actor,
      'download_backup',
      'system',
      'backup',
      null,
      `Generated workspace JSON backup snapshot (${this.logs.size} logs, ${this.projects.size} projects).`,
    );
    this.persist();
    return {
      exported_at,
      schema_version: 2,
      state: {
        schema_version: 2,
        payroll_policy: this.payrollPolicy,
        projects: Array.from(this.projects.values()),
        milestones: Array.from(this.milestones.values()),
        cost_codes: Array.from(this.costCodes.values()),
        cost_code_budgets: Array.from(this.costCodeBudgets.values()),
        expenses: Array.from(this.expenses.values()),
        workers: Array.from(this.workers.values()),
        logs: Array.from(this.logs.values()),
        safety_records: Array.from(this.safetyRecords.values()),
        equipment: Array.from(this.equipment.values()),
        materials: Array.from(this.materials.values()),
        ocr_documents: Array.from(this.ocrDocuments.values()),
        export_history: this.exportHistory,
        integration_sync_logs: this.integrationSyncLogs.slice(0, 300),
        audit_events: this.auditEvents.slice(0, 500),
      },
    };
  }

  recordSingleExport(
    logId: string,
    templateId: ExportTemplateId,
    format: ExportHistoryRecord['format'],
    filename: string,
    actor?: ActorContext,
  ): ExportHistoryRecord | null {
    const log = this.logs.get(logId);
    if (!log) return null;
    const idempotencyKey = crypto
      .createHash('sha256')
      .update(`${log.log_id}|${templateId}|${format}|${log.total_crew_hours}`)
      .digest('hex')
      .slice(0, 16);
    const record: ExportHistoryRecord = {
      export_id: shortId(),
      log_id: log.log_id,
      project_id: log.project_id,
      template_id: templateId,
      format,
      filename,
      idempotency_key: idempotencyKey,
      record_count: log.entries.length,
      status: 'completed',
      exported_by: actor?.name || 'Workspace User',
      exported_at: new Date().toISOString(),
      error_message: null,
    };
    this.exportHistory.unshift(record);
    this.persist();
    return record;
  }

  getTemplateExport(logId: string, templateId: ExportTemplateId) {
    const log = this.logs.get(logId);
    if (!log) return null;
    return buildTemplateCsv(log, templateId);
  }

  listExportHistory(projectId?: string): ExportHistoryRecord[] {
    return projectId
      ? this.exportHistory.filter((r) => r.project_id === projectId)
      : this.exportHistory;
  }

  hasCompletedIntegrationSync(idempotencyKey: string): IntegrationSyncLog | null {
    return (
      this.integrationSyncLogs.find(
        (s) => s.idempotency_key === idempotencyKey && s.status === 'synced',
      ) ?? null
    );
  }

  recordIntegrationSync(
    entry: Omit<IntegrationSyncLog, 'sync_id' | 'synced_at'>,
    actor?: ActorContext,
  ): IntegrationSyncLog {
    const record: IntegrationSyncLog = {
      ...entry,
      sync_id: shortId(),
      synced_at: new Date().toISOString(),
    };
    this.integrationSyncLogs.unshift(record);
    if (this.integrationSyncLogs.length > 300) {
      this.integrationSyncLogs.length = 300;
    }
    this.recordAudit(
      actor,
      record.status === 'synced' ? 'integration_sync_ok' : 'integration_sync_failed',
      'integration',
      record.sync_id,
      record.project_id,
      `${record.system} API sync ${record.status} for log #${record.log_id} (HTTP ${record.http_status ?? 'N/A'}).`,
    );
    this.persist();
    return record;
  }

  listIntegrationSyncLogs(limit = 100): IntegrationSyncLog[] {
    return this.integrationSyncLogs.slice(0, limit);
  }

  previewExport(logId: string): { bundle: ExportBundle; issues: string[] } | null {
    this.syncFromDiskIfNewer();
    const log = this.logs.get(logId);
    if (!log) return null;
    return {
      bundle: buildExportBundle(log),
      issues: validateForPayroll(log.entries, this.payrollPolicy),
    };
  }

  getLog(logId: string): DailyLog | null {
    this.syncFromDiskIfNewer();
    return this.logs.get(logId) ?? null;
  }

  listLogs(projectId?: string): DailyLog[] {
    this.syncFromDiskIfNewer();
    const all = Array.from(this.logs.values());
    return (projectId ? all.filter((l) => l.project_id === projectId) : all).sort((a, b) =>
      b.log_date.localeCompare(a.log_date) || b.created_at.localeCompare(a.created_at),
    );
  }

  // ---------- Safety & Compliance ----------
  listSafetyRecords(projectId?: string): SafetyRecord[] {
    const all = Array.from(this.safetyRecords.values());
    return (projectId ? all.filter((r) => r.project_id === projectId) : all).sort((a, b) =>
      b.record_date.localeCompare(a.record_date),
    );
  }

  addSafetyRecord(
    input: Omit<SafetyRecord, 'record_id' | 'created_at'>,
    actor?: ActorContext,
  ): SafetyRecord {
    const record: SafetyRecord = {
      ...input,
      record_id: shortId(),
      created_at: new Date().toISOString(),
    };
    this.safetyRecords.set(record.record_id, record);
    this.recordAudit(
      actor,
      'create_safety_record',
      'safety_record',
      record.record_id,
      record.project_id,
      `Logged ${record.type} (${record.severity}): "${record.title}".`,
    );
    this.persist();
    return record;
  }

  updateSafetyStatus(
    recordId: string,
    status: SafetyRecord['status'],
    correctiveAction?: string,
    actor?: ActorContext,
  ): SafetyRecord | null {
    const existing = this.safetyRecords.get(recordId);
    if (!existing) return null;
    existing.status = status;
    if (correctiveAction !== undefined) existing.corrective_action = correctiveAction;
    this.recordAudit(
      actor,
      'update_safety_record',
      'safety_record',
      recordId,
      existing.project_id,
      `Updated safety record "${existing.title}" to ${status}.`,
    );
    this.persist();
    return existing;
  }

  // ---------- Equipment ----------
  listEquipment(projectId?: string): EquipmentItem[] {
    const all = Array.from(this.equipment.values());
    return projectId ? all.filter((eq) => eq.project_id === projectId) : all;
  }

  addEquipment(
    input: Omit<EquipmentItem, 'created_at'>,
    actor?: ActorContext,
  ): EquipmentItem {
    const id = input.equipment_id.trim();
    const existing = this.equipment.get(id);
    const item: EquipmentItem = {
      ...input,
      equipment_id: id,
      created_at: existing?.created_at ?? new Date().toISOString(),
    };
    this.equipment.set(id, item);
    this.recordAudit(
      actor,
      existing ? 'update_equipment' : 'create_equipment',
      'equipment',
      id,
      item.project_id,
      `${existing ? 'Updated' : 'Registered'} equipment ${item.name} (${item.status}).`,
    );
    this.persist();
    return item;
  }

  // ---------- Materials ----------
  listMaterials(projectId?: string): MaterialRecord[] {
    const all = Array.from(this.materials.values());
    return (projectId ? all.filter((m) => m.project_id === projectId) : all).sort((a, b) =>
      b.record_date.localeCompare(a.record_date),
    );
  }

  addMaterial(
    input: Omit<MaterialRecord, 'material_id' | 'created_at'>,
    actor?: ActorContext,
  ): MaterialRecord {
    const record: MaterialRecord = {
      ...input,
      material_id: shortId(),
      created_at: new Date().toISOString(),
    };
    this.materials.set(record.material_id, record);
    this.recordAudit(
      actor,
      'create_material',
      'material',
      record.material_id,
      record.project_id,
      `Logged material "${record.item_name}" (${record.quantity_received} ${record.unit} received).`,
    );
    this.persist();
    return record;
  }

  updateMaterial(
    materialId: string,
    patch: Partial<Pick<MaterialRecord, 'quantity_used' | 'status' | 'notes'>>,
    actor?: ActorContext,
  ): MaterialRecord | null {
    const existing = this.materials.get(materialId);
    if (!existing) return null;
    Object.assign(existing, patch);
    this.recordAudit(
      actor,
      'update_material',
      'material',
      materialId,
      existing.project_id,
      `Updated material "${existing.item_name}" (used: ${existing.quantity_used} ${existing.unit}).`,
    );
    this.persist();
    return existing;
  }

  // ---------- Audit ----------
  listAuditEvents(limit = 100): AuditEvent[] {
    return this.auditEvents.slice(0, limit);
  }

  // ---------- Anomaly Detection (Deterministic) ----------
  detectAnomalies(projectId?: string): AnomalyItem[] {
    const logs = this.listLogs(projectId);
    const items: AnomalyItem[] = [];

    for (const log of logs) {
      if (!log.superintendent) {
        items.push({
          id: `${log.log_id}-super`,
          severity: 'warning',
          category: 'missing_metadata',
          project_id: log.project_id,
          log_id: log.log_id,
          log_date: log.log_date,
          message: `Log #${log.log_id} is missing a superintendent name.`,
        });
      }
      if (!log.weather) {
        items.push({
          id: `${log.log_id}-weather`,
          severity: 'warning',
          category: 'missing_metadata',
          project_id: log.project_id,
          log_id: log.log_id,
          log_date: log.log_date,
          message: `Log #${log.log_id} has no weather condition recorded.`,
        });
      }
      if (log.status === 'exported' && log.entries.some((e) => !e.approved_by)) {
        items.push({
          id: `${log.log_id}-unapproved`,
          severity: 'critical',
          category: 'unapproved_export',
          project_id: log.project_id,
          log_id: log.log_id,
          log_date: log.log_date,
          message: `Log #${log.log_id} was exported without superintendent approval on all entries.`,
        });
      }

      const dupKeys = new Set<string>();
      for (const e of log.entries) {
        const total = computeTotalHours(e);
        if (!e.cost_code) {
          items.push({
            id: `${e.entry_id}-cc`,
            severity: 'critical',
            category: 'missing_cost_code',
            project_id: log.project_id,
            log_id: log.log_id,
            log_date: log.log_date,
            entry_id: e.entry_id,
            message: `${e.employee_name} (${total}h) on ${log.log_date} is missing a cost code.`,
          });
        }
        if (!e.employee_id || e.employee_id === 'UNK') {
          items.push({
            id: `${e.entry_id}-unk`,
            severity: 'critical',
            category: 'unknown_worker',
            project_id: log.project_id,
            log_id: log.log_id,
            log_date: log.log_date,
            entry_id: e.entry_id,
            message: `Unmatched worker "${e.employee_name}" on ${log.log_date}.`,
          });
        }
        if (total <= 0 || e.hours_regular < 0 || e.hours_ot < 0 || e.hours_dt < 0) {
          items.push({
            id: `${e.entry_id}-hrs`,
            severity: 'critical',
            category: 'zero_or_negative',
            project_id: log.project_id,
            log_id: log.log_id,
            log_date: log.log_date,
            entry_id: e.entry_id,
            message: `${e.employee_name} has invalid/zero hours (${total}h) on ${log.log_date}.`,
          });
        } else if (total > this.payrollPolicy.warning_daily_hours) {
          items.push({
            id: `${e.entry_id}-excess`,
            severity: total > this.payrollPolicy.hard_daily_limit ? 'critical' : 'warning',
            category: 'excessive_hours',
            project_id: log.project_id,
            log_id: log.log_id,
            log_date: log.log_date,
            entry_id: e.entry_id,
            message: `${e.employee_name} logged ${total}h on ${log.log_date} (policy threshold: ${this.payrollPolicy.warning_daily_hours}h).`,
          });
        }
        if (e.review_flagged || (e.confidence !== null && e.confidence !== undefined && e.confidence < 0.8)) {
          items.push({
            id: `${e.entry_id}-conf`,
            severity: 'warning',
            category: 'low_confidence',
            project_id: log.project_id,
            log_id: log.log_id,
            log_date: log.log_date,
            entry_id: e.entry_id,
            message: `OCR entry for ${e.employee_name} on ${log.log_date} requires human review.`,
          });
        }
        const key = `${e.employee_id}|${e.work_date}|${e.cost_code}`;
        if (e.employee_id && e.cost_code) {
          if (dupKeys.has(key)) {
            items.push({
              id: `${e.entry_id}-dup`,
              severity: 'warning',
              category: 'duplicate_entry',
              project_id: log.project_id,
              log_id: log.log_id,
              log_date: log.log_date,
              entry_id: e.entry_id,
              message: `Duplicate attendance detected for ${e.employee_name} (${e.cost_code}) on ${log.log_date}.`,
            });
          } else {
            dupKeys.add(key);
          }
        }
      }
    }
    return items;
  }

  // ---------- Live Database-Computed Dashboard Metrics ----------
  getDashboardMetrics(filter?: {
    project_id?: string;
    date_from?: string;
    date_to?: string;
  }): DashboardMetrics {
    const projectId = filter?.project_id || undefined;
    const projects = projectId
      ? Array.from(this.projects.values()).filter((p) => p.project_id === projectId)
      : Array.from(this.projects.values());
    const logs = this.listLogs(projectId).filter((l) => {
      if (filter?.date_from && l.log_date < filter.date_from) return false;
      if (filter?.date_to && l.log_date > filter.date_to) return false;
      return true;
    });
    const workers = this.listWorkers();
    const safety = this.listSafetyRecords(projectId);
    const eq = this.listEquipment(projectId);
    const mats = this.listMaterials(projectId);
    const exps = this.listExpenses(projectId);
    const anomalies = this.detectAnomalies(projectId);

    let regHundredths = 0;
    let otHundredths = 0;
    let dtHundredths = 0;
    let totalEntries = 0;
    let hasAnyRateCost = false;
    let laborCostCents = 0;
    const ccAgg = new Map<string, { code: string; description: string; hoursHundredths: number; labor_cost_cents: number }>();
    const trendAgg = new Map<string, { date: string; regH: number; otH: number; dtH: number }>();
    const projAgg = new Map<string, { hoursH: number; logCount: number; laborCents: number }>();

    for (const log of logs) {
      const pEntry = projAgg.get(log.project_id) ?? { hoursH: 0, logCount: 0, laborCents: 0 };
      pEntry.logCount += 1;
      const tEntry = trendAgg.get(log.log_date) ?? { date: log.log_date, regH: 0, otH: 0, dtH: 0 };

      for (const e of log.entries) {
        totalEntries += 1;
        const r = Math.round(e.hours_regular * 100);
        const ot = Math.round(e.hours_ot * 100);
        const dt = Math.round(e.hours_dt * 100);
        regHundredths += r;
        otHundredths += ot;
        dtHundredths += dt;
        tEntry.regH += r;
        tEntry.otH += ot;
        tEntry.dtH += dt;
        pEntry.hoursH += r + ot + dt;

        const lc = computeEntryLaborCostCents(e, this.workers.get(e.employee_id), this.payrollPolicy);
        if (lc !== null) {
          hasAnyRateCost = true;
          laborCostCents += lc;
          pEntry.laborCents += lc;
        }

        const ccKey = e.cost_code || 'Unassigned';
        const ccDesc = e.cost_code_desc || (ccKey === 'Unassigned' ? 'Missing Cost Code' : ccKey);
        const cEntry = ccAgg.get(ccKey) ?? { code: ccKey, description: ccDesc, hoursHundredths: 0, labor_cost_cents: 0 };
        cEntry.hoursHundredths += r + ot + dt;
        if (lc !== null) cEntry.labor_cost_cents += lc;
        ccAgg.set(ccKey, cEntry);
      }

      trendAgg.set(log.log_date, tEntry);
      projAgg.set(log.project_id, pEntry);
    }

    const totalExpensesCents = exps.reduce((s, x) => s + x.amount_cents, 0);
    const configuredBudgets = projects.filter((p) => p.budget_cents !== null);
    const totalBudgetCents =
      configuredBudgets.length > 0
        ? configuredBudgets.reduce((s, p) => s + (p.budget_cents ?? 0), 0)
        : null;

    return {
      active_projects: projects.filter((p) => p.status === 'active').length,
      total_projects: projects.length,
      total_workers: workers.length,
      configured_rate_workers: workers.filter((w) => w.default_rate !== null && w.default_rate !== undefined).length,
      total_logs: logs.length,
      total_entries: totalEntries,
      total_hours: (regHundredths + otHundredths + dtHundredths) / 100,
      regular_hours: regHundredths / 100,
      ot_hours: otHundredths / 100,
      dt_hours: dtHundredths / 100,
      total_labor_cost_cents: hasAnyRateCost ? laborCostCents : null,
      total_expenses_cents: totalExpensesCents,
      total_budget_cents: totalBudgetCents,
      pending_approvals: logs.filter((l) => l.status === 'draft' || l.status === 'submitted').length,
      open_safety_items: safety.filter((s) => s.status !== 'resolved').length,
      active_equipment: eq.filter((x) => x.status === 'active').length,
      maintenance_equipment: eq.filter((x) => x.status === 'maintenance').length,
      low_stock_materials: mats.filter((m) => m.status === 'low_stock' || m.status === 'depleted').length,
      delayed_logs: logs.filter((l) => l.delays.trim().length > 0).length,
      validation_issue_count: anomalies.filter((a) => a.severity === 'critical').length,
      exports_completed: this.listExportHistory(projectId).filter((r) => r.status === 'completed').length,
      cost_code_distribution: Array.from(ccAgg.values())
        .map((c) => ({
          code: c.code,
          description: c.description,
          hours: c.hoursHundredths / 100,
          labor_cost_cents: c.labor_cost_cents,
        }))
        .sort((a, b) => b.hours - a.hours),
      daily_hours_trend: Array.from(trendAgg.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((d) => ({
          date: d.date,
          regular: d.regH / 100,
          ot: d.otH / 100,
          dt: d.dtH / 100,
          total: (d.regH + d.otH + d.dtH) / 100,
        })),
      project_breakdown: projects.map((p) => {
        const agg = projAgg.get(p.project_id) ?? { hoursH: 0, logCount: 0, laborCents: 0 };
        const pExp = exps
          .filter((x) => x.project_id === p.project_id)
          .reduce((s, x) => s + x.amount_cents, 0);
        const pSafety = safety.filter((s) => s.project_id === p.project_id && s.status !== 'resolved').length;
        return {
          project_id: p.project_id,
          project_name: p.project_name,
          status: p.status,
          progress_pct: p.progress_pct,
          hours: agg.hoursH / 100,
          log_count: agg.logCount,
          budget_cents: p.budget_cents,
          labor_cost_cents: agg.laborCents,
          expense_cents: pExp,
          open_safety: pSafety,
        };
      }),
      anomalies,
    };
  }

  getSiteIntelligence(projectId?: string): SiteIntelligenceReport {
    const projects = projectId
      ? Array.from(this.projects.values()).filter((p) => p.project_id === projectId)
      : Array.from(this.projects.values());
    return buildSiteIntelligence({
      projects,
      milestones: this.listMilestones(projectId),
      logs: this.listLogs(projectId),
      workers: this.listWorkers(),
      budgets: this.listBudgets(projectId),
      expenses: this.listExpenses(projectId),
      safetyRecords: this.listSafetyRecords(projectId),
      equipment: this.listEquipment(projectId),
      materials: this.listMaterials(projectId),
      anomalies: this.detectAnomalies(projectId),
      policy: this.payrollPolicy,
    });
  }

  buildGroundedAssistantContext(projectId?: string): string {
    const metrics = this.getDashboardMetrics({ project_id: projectId });
    const logs = this.listLogs(projectId).slice(0, 25).map((l) => ({
      log_id: l.log_id,
      project_id: l.project_id,
      project_name: l.project_name,
      log_date: l.log_date,
      status: l.status,
      weather: l.weather,
      temperature: l.temperature,
      superintendent: l.superintendent,
      work_performed: l.work_performed,
      delays: l.delays,
      safety_notes: l.safety_notes,
      total_crew_hours: l.total_crew_hours,
      entries: l.entries.map((e) => ({
        employee_id: e.employee_id,
        employee_name: e.employee_name,
        cost_code: e.cost_code,
        hours_regular: e.hours_regular,
        hours_ot: e.hours_ot,
        hours_dt: e.hours_dt,
        total_hours: e.total_hours,
        approved_by: e.approved_by,
        source: e.source,
      })),
    }));

    return JSON.stringify(
      {
        payroll_policy: this.payrollPolicy,
        metrics,
        projects: this.listProjects(),
        milestones: this.listMilestones(projectId),
        logs,
        safety_records: this.listSafetyRecords(projectId).slice(0, 25),
        equipment: this.listEquipment(projectId).slice(0, 25),
        materials: this.listMaterials(projectId).slice(0, 25),
        budgets: this.listBudgets(projectId),
        expenses: this.listExpenses(projectId).slice(0, 25),
        workers_with_configured_rates: this.listWorkers().filter((w) => w.default_rate !== null),
      },
      null,
      2,
    );
  }
}
