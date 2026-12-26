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
const knownLogs = new Map<string, DailyLog>();

function loadKnownLogsFromStorage() {
  if (knownLogs.size > 0 || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(KNOWN_LOGS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as DailyLog[];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item.log_id === 'string') {
          knownLogs.set(item.log_id, item);
        }
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function rememberLogs(items: Array<DailyLog | null | undefined>) {
  loadKnownLogsFromStorage();
  let changed = false;
  for (const item of items) {
    if (item && typeof item.log_id === 'string') {
      knownLogs.set(item.log_id, item);
      changed = true;
    }
  }
  if (changed && typeof window !== 'undefined') {
    try {
      const compact = Array.from(knownLogs.values()).slice(-25);
      window.localStorage.setItem(KNOWN_LOGS_KEY, JSON.stringify(compact));
    } catch {
      // ignore storage quota errors
    }
  }
}

export function getRememberedLog(logId: string): DailyLog | null {
  loadKnownLogsFromStorage();
  return knownLogs.get(logId) ?? null;
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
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
  const cached = getRememberedLog(logId);
  if (!cached) return false;
  try {
    await request<{ log: DailyLog }>('/api/logs/hydrate', {
      method: 'POST',
      body: JSON.stringify({ log: cached }),
    });
    return true;
  } catch {
    return false;
  }
}

async function requestLogScoped<T>(logId: string, url: string, init?: RequestInit): Promise<T> {
  try {
    return await request<T>(url, init);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404 && (await tryHydrate(logId))) {
      return await request<T>(url, init);
    }
    throw err;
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
    due_date?: string;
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
  previewExport: (logId: string, templateId: ExportTemplateId = 'standard_payroll') =>
    requestLogScoped<{
      bundle: ExportBundle;
      issues: string[];
      template_id: ExportTemplateId;
      template_csv: { filename: string; csv: string };
    }>(
      logId,
      `/api/logs/${encodeURIComponent(logId)}/export/preview?template=${encodeURIComponent(templateId)}`,
    ),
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
  ): Promise<{ blob: Blob; filename: string }> => {
    const url = `/api/logs/${encodeURIComponent(logId)}/export/${encodeURIComponent(kind)}?template=${encodeURIComponent(templateId)}`;
    const doFetch = () =>
      fetch(url, {
        credentials: 'include',
        headers: {
          'x-sitelog-role': activeRole,
          'x-sitelog-actor': activeActorName,
        },
      });
    let res = await doFetch();
    if (res.status === 404 && (await tryHydrate(logId))) {
      res = await doFetch();
    }
    if (!res.ok) {
      let errMsg = `Export failed (${res.status})`;
      try {
        const json = (await res.json()) as { error?: string };
        if (json?.error) errMsg = json.error;
      } catch {
        // ignore non-JSON error
      }
      throw new Error(errMsg);
    }
    const disp = res.headers.get('content-disposition') || '';
    const match = disp.match(/filename="([^"]+)"/i);
    const filename = match?.[1] || fallbackFilename;
    return { blob: await res.blob(), filename };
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
