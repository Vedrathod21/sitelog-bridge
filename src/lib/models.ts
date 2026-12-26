export type EntryStatus = 'draft' | 'submitted' | 'approved' | 'exported';

export type PayType =
  | 'regular'
  | 'overtime'
  | 'doubletime'
  | 'prevailing'
  | 'travel';

export interface CostCode {
  code: string;
  description: string;
  phase?: string | null;
  active: boolean;
}

export interface Worker {
  employee_id: string;
  name: string;
  classification?: string | null;
  union?: string | null;
  default_rate?: number | null;
}

export interface TimeEntry {
  entry_id: string;
  employee_id: string;
  employee_name: string;
  project_id: string;
  project_name: string;
  cost_code: string;
  cost_code_desc: string;
  work_date: string; // YYYY-MM-DD
  hours_regular: number;
  hours_ot: number;
  hours_dt: number;
  pay_type: PayType;
  notes: string;
  classification: string;
  status: EntryStatus;
  source: string; // manual | paper_photo | voice | import
  created_at: string;
  approved_by: string | null;
  approved_at: string | null;
  total_hours: number;
}

export interface DailyLog {
  log_id: string;
  project_id: string;
  project_name: string;
  log_date: string; // YYYY-MM-DD
  weather: string;
  temperature: string | null;
  site_conditions: string;
  work_performed: string;
  delays: string;
  safety_notes: string;
  visitors: string;
  equipment: string;
  materials_received: string;
  superintendent: string;
  entries: TimeEntry[];
  status: EntryStatus;
  source: string;
  created_at: string;
  paper_image_path: string | null;
  ocr_raw_text: string | null;
  total_crew_hours: number;
}

export interface OcrExtractedEntry {
  name: string;
  hours_regular: number;
  hours_ot: number;
  cost_code: string;
}

export interface OcrExtractionResult {
  project: string | null;
  date: string | null;
  weather: string | null;
  temperature: string | null;
  superintendent: string | null;
  work_performed: string;
  delays: string;
  safety_notes: string;
  entries: OcrExtractedEntry[];
  raw: string;
}

export function shortId(): string {
  return Math.random().toString(16).slice(2, 10);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function computeTotalHours(entry: {
  hours_regular: number;
  hours_ot: number;
  hours_dt: number;
}): number {
  return Math.round((entry.hours_regular + entry.hours_ot + entry.hours_dt) * 100) / 100;
}

export function computeCrewHours(entries: TimeEntry[]): number {
  const sum = entries.reduce((acc, e) => acc + computeTotalHours(e), 0);
  return Math.round(sum * 100) / 100;
}

export function createTimeEntry(partial: Partial<TimeEntry>): TimeEntry {
  const hours_regular = Number(partial.hours_regular ?? 0);
  const hours_ot = Number(partial.hours_ot ?? 0);
  const hours_dt = Number(partial.hours_dt ?? 0);
  return {
    entry_id: partial.entry_id || shortId(),
    employee_id: partial.employee_id ?? '',
    employee_name: partial.employee_name ?? '',
    project_id: partial.project_id ?? '',
    project_name: partial.project_name ?? '',
    cost_code: partial.cost_code ?? '',
    cost_code_desc: partial.cost_code_desc ?? '',
    work_date: partial.work_date || todayIso(),
    hours_regular,
    hours_ot,
    hours_dt,
    pay_type: partial.pay_type || 'regular',
    notes: partial.notes ?? '',
    classification: partial.classification ?? '',
    status: partial.status || 'draft',
    source: partial.source || 'manual',
    created_at: partial.created_at || new Date().toISOString(),
    approved_by: partial.approved_by ?? null,
    approved_at: partial.approved_at ?? null,
    total_hours: computeTotalHours({ hours_regular, hours_ot, hours_dt }),
  };
}

export function createDailyLog(partial: Partial<DailyLog>): DailyLog {
  const entries = (partial.entries ?? []).map((e) => ({
    ...e,
    total_hours: computeTotalHours(e),
  }));
  return {
    log_id: partial.log_id || shortId(),
    project_id: partial.project_id ?? '',
    project_name: partial.project_name ?? '',
    log_date: partial.log_date || todayIso(),
    weather: partial.weather ?? '',
    temperature: partial.temperature ?? null,
    site_conditions: partial.site_conditions ?? '',
    work_performed: partial.work_performed ?? '',
    delays: partial.delays ?? '',
    safety_notes: partial.safety_notes ?? '',
    visitors: partial.visitors ?? '',
    equipment: partial.equipment ?? '',
    materials_received: partial.materials_received ?? '',
    superintendent: partial.superintendent ?? '',
    entries,
    status: partial.status || 'draft',
    source: partial.source || 'manual',
    created_at: partial.created_at || new Date().toISOString(),
    paper_image_path: partial.paper_image_path ?? null,
    ocr_raw_text: partial.ocr_raw_text ?? null,
    total_crew_hours: computeCrewHours(entries),
  };
}

export const DEFAULT_COST_CODES: CostCode[] = [
  { code: '01-100', description: 'General Conditions / Supervision', phase: null, active: true },
  { code: '03-100', description: 'Concrete Formwork', phase: null, active: true },
  { code: '03-200', description: 'Reinforcing Steel', phase: null, active: true },
  { code: '03-300', description: 'Cast-in-Place Concrete', phase: null, active: true },
  { code: '04-200', description: 'Unit Masonry', phase: null, active: true },
  { code: '05-100', description: 'Structural Steel', phase: null, active: true },
  { code: '06-100', description: 'Rough Carpentry', phase: null, active: true },
  { code: '07-200', description: 'Insulation', phase: null, active: true },
  { code: '08-100', description: 'Doors & Frames', phase: null, active: true },
  { code: '09-200', description: 'Gypsum Board', phase: null, active: true },
  { code: '09-900', description: 'Painting', phase: null, active: true },
  { code: '22-000', description: 'Plumbing', phase: null, active: true },
  { code: '23-000', description: 'HVAC', phase: null, active: true },
  { code: '26-000', description: 'Electrical', phase: null, active: true },
  { code: '31-000', description: 'Earthwork', phase: null, active: true },
  { code: '32-000', description: 'Exterior Improvements', phase: null, active: true },
];

export const DEFAULT_WORKERS: Worker[] = [
  { employee_id: 'E001', name: 'James Rivera', classification: 'Foreman', union: null, default_rate: null },
  { employee_id: 'E002', name: 'Maria Santos', classification: 'Carpenter', union: null, default_rate: null },
  { employee_id: 'E003', name: 'Omar Khan', classification: 'Laborer', union: null, default_rate: null },
  { employee_id: 'E004', name: 'Lisa Chen', classification: 'Electrician', union: null, default_rate: null },
  { employee_id: 'E005', name: 'Derek Brooks', classification: 'Laborer', union: null, default_rate: null },
];

export const SAMPLE_PAPER_LOG = `DAILY SITE LOG
Project: Downtown Commercial Tower  Job# PRJ-2026-014
Date: 12/26/2026
Weather: Clear / Sunny  62F
Superintendent: James Rivera

Work Performed:
Continued formwork on Level 3. Placed reinforcing steel for columns C12-C18.
Electrical rough-in started on Level 2 mechanical room.

Crew Hours:
James Rivera     8.0   01-100
Maria Santos     8.0   03-100
Omar Khan        6.0  2.0OT  03-200
Lisa Chen        8.0   26-000
Derek Brooks     8.0   03-300

Delays: Concrete truck delayed 45 min due to traffic.
Safety: Toolbox talk completed. No incidents.`;
