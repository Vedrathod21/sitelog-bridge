import {
  DEFAULT_COST_CODES,
  DEFAULT_WORKERS,
  SAMPLE_PAPER_LOG,
  computeCrewHours,
  createDailyLog,
  createTimeEntry,
} from './models.ts';
import type { CostCode, DailyLog, PayType, TimeEntry, Worker } from './models.ts';
import { mapOcrToDailyLog, simulateOcrFromPaperText } from './ocrBridge.ts';
import { buildExportBundle, validateForPayroll } from './exportEngine.ts';
import type { ExportBundle } from './exportEngine.ts';

export class SiteLogService {
  private logs = new Map<string, DailyLog>();
  private costCodes = new Map<string, CostCode>();
  private workers = new Map<string, Worker>();

  constructor(seedDemo = true) {
    for (const c of DEFAULT_COST_CODES) {
      this.costCodes.set(c.code, { ...c });
    }
    for (const w of DEFAULT_WORKERS) {
      this.workers.set(w.employee_id, { ...w });
    }
    if (seedDemo) {
      const demo = this.ingestPaperText(
        SAMPLE_PAPER_LOG,
        'PRJ-2026-014',
        'Downtown Commercial Tower',
        '2026-12-26',
      );
      this.approve(demo.log_id, 'James Rivera');
    }
  }

  listCostCodes(): CostCode[] {
    return Array.from(this.costCodes.values());
  }

  addCostCode(code: string, description: string, phase?: string | null): CostCode {
    const cc: CostCode = {
      code: code.trim(),
      description: description.trim(),
      phase: phase ?? null,
      active: true,
    };
    this.costCodes.set(cc.code, cc);
    return cc;
  }

  listWorkers(): Worker[] {
    return Array.from(this.workers.values());
  }

  addWorker(
    employeeId: string,
    name: string,
    classification?: string | null,
    union?: string | null,
    defaultRate?: number | null,
  ): Worker {
    const w: Worker = {
      employee_id: employeeId.trim(),
      name: name.trim(),
      classification: classification ?? null,
      union: union ?? null,
      default_rate: defaultRate ?? null,
    };
    this.workers.set(w.employee_id, w);
    return w;
  }

  createLog(params: {
    project_id: string;
    project_name: string;
    log_date?: string;
    superintendent?: string;
    weather?: string;
    temperature?: string | null;
    work_performed?: string;
    delays?: string;
    safety_notes?: string;
  }): DailyLog {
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
      source: 'manual',
      status: 'draft',
    });
    this.logs.set(log.log_id, log);
    return log;
  }

  ingestPaperText(
    rawText: string,
    projectId = 'PRJ-001',
    projectName = 'Demo Commercial Tower',
    logDate?: string | null,
  ): DailyLog {
    const workers = this.listWorkers();
    const codes = this.listCostCodes();
    const ocrData = simulateOcrFromPaperText(rawText, workers);
    const log = mapOcrToDailyLog(
      ocrData,
      projectId,
      projectName,
      logDate,
      workers,
      codes,
    );

    // Enrich with known workers and cost codes
    for (const e of log.entries) {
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
    }
    log.total_crew_hours = computeCrewHours(log.entries);
    this.logs.set(log.log_id, log);
    return log;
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
    return te;
  }

  updateTimeEntry(
    logId: string,
    entryId: string,
    patch: Partial<
      Pick<
        TimeEntry,
        'cost_code' | 'hours_regular' | 'hours_ot' | 'hours_dt' | 'pay_type' | 'notes' | 'employee_id'
      >
    >,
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
    });

    log.entries[idx] = updated;
    log.total_crew_hours = computeCrewHours(log.entries);
    return updated;
  }

  deleteTimeEntry(logId: string, entryId: string): boolean {
    const log = this.logs.get(logId);
    if (!log) return false;
    const prevLen = log.entries.length;
    log.entries = log.entries.filter((e) => e.entry_id !== entryId);
    log.total_crew_hours = computeCrewHours(log.entries);
    return log.entries.length < prevLen;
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
    return log;
  }

  validate(logId: string): string[] {
    const log = this.logs.get(logId);
    if (!log) return ['Log not found'];
    return validateForPayroll(log.entries);
  }

  approve(logId: string, approvedBy: string): DailyLog | null {
    const log = this.logs.get(logId);
    if (!log) return null;
    const now = new Date().toISOString();
    log.status = 'approved';
    for (const e of log.entries) {
      e.status = 'approved';
      e.approved_by = approvedBy;
      e.approved_at = now;
    }
    return log;
  }

  export(logId: string): { log: DailyLog; bundle: ExportBundle; issues: string[] } | null {
    const log = this.logs.get(logId);
    if (!log) return null;
    const issues = validateForPayroll(log.entries);
    const bundle = buildExportBundle(log);
    log.status = 'exported';
    for (const e of log.entries) {
      e.status = 'exported';
    }
    // Re-serialize JSON and summary to reflect exported status
    const finalBundle = buildExportBundle(log);
    void bundle;
    return { log, bundle: finalBundle, issues };
  }

  previewExport(logId: string): { bundle: ExportBundle; issues: string[] } | null {
    const log = this.logs.get(logId);
    if (!log) return null;
    return {
      bundle: buildExportBundle(log),
      issues: validateForPayroll(log.entries),
    };
  }

  getLog(logId: string): DailyLog | null {
    return this.logs.get(logId) ?? null;
  }

  listLogs(): DailyLog[] {
    return Array.from(this.logs.values()).sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    );
  }
}
