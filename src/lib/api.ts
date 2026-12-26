import type { CostCode, DailyLog, PayType, TimeEntry, Worker } from './models.ts';
import type { ExportBundle } from './exportEngine.ts';

export interface DailyLogWithIssues extends DailyLog {
  validation_issues?: string[];
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getSamplePaper: () => request<{ raw_text: string }>('/api/sample-paper'),

  listLogs: () => request<{ logs: DailyLogWithIssues[] }>('/api/logs'),
  getLog: (logId: string) =>
    request<{ log: DailyLog; issues: string[] }>(`/api/logs/${encodeURIComponent(logId)}`),
  createLog: (payload: {
    project_id: string;
    project_name: string;
    log_date?: string;
    superintendent?: string;
    weather?: string;
    temperature?: string;
    work_performed?: string;
    delays?: string;
    safety_notes?: string;
  }) => request<{ log: DailyLog; issues: string[] }>('/api/logs', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  updateLog: (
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
      >
    >,
  ) =>
    request<{ log: DailyLog; issues: string[] }>(`/api/logs/${encodeURIComponent(logId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  ingestPaper: (payload: {
    raw_text: string;
    project_id: string;
    project_name: string;
    log_date?: string;
  }) =>
    request<{ log: DailyLog; issues: string[] }>('/api/logs/ingest', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addEntry: (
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
  ) =>
    request<{ entry: TimeEntry; log: DailyLog; issues: string[] }>(
      `/api/logs/${encodeURIComponent(logId)}/entries`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  updateEntry: (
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
    }>,
  ) =>
    request<{ entry: TimeEntry; log: DailyLog; issues: string[] }>(
      `/api/logs/${encodeURIComponent(logId)}/entries/${encodeURIComponent(entryId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  deleteEntry: (logId: string, entryId: string) =>
    request<{ ok: boolean; log: DailyLog; issues: string[] }>(
      `/api/logs/${encodeURIComponent(logId)}/entries/${encodeURIComponent(entryId)}`,
      { method: 'DELETE' },
    ),

  validateLog: (logId: string) =>
    request<{ valid: boolean; issues: string[] }>(
      `/api/logs/${encodeURIComponent(logId)}/validate`,
      { method: 'POST' },
    ),
  approveLog: (logId: string, approved_by: string) =>
    request<{ log: DailyLog; issues: string[] }>(
      `/api/logs/${encodeURIComponent(logId)}/approve`,
      { method: 'POST', body: JSON.stringify({ approved_by }) },
    ),
  previewExport: (logId: string) =>
    request<{ bundle: ExportBundle; issues: string[] }>(
      `/api/logs/${encodeURIComponent(logId)}/export/preview`,
    ),
  exportLog: (logId: string) =>
    request<{ log: DailyLog; bundle: ExportBundle; issues: string[] }>(
      `/api/logs/${encodeURIComponent(logId)}/export`,
      { method: 'POST' },
    ),

  listCostCodes: () => request<{ cost_codes: CostCode[] }>('/api/cost-codes'),
  addCostCode: (payload: { code: string; description: string; phase?: string }) =>
    request<{ cost_code: CostCode; cost_codes: CostCode[] }>('/api/cost-codes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listWorkers: () => request<{ workers: Worker[] }>('/api/workers'),
  addWorker: (payload: {
    employee_id: string;
    name: string;
    classification?: string;
    union?: string;
  }) =>
    request<{ worker: Worker; workers: Worker[] }>('/api/workers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
