export type EntryStatus = 'draft' | 'submitted' | 'approved' | 'exported';

export type PayType =
  | 'regular'
  | 'overtime'
  | 'doubletime'
  | 'prevailing'
  | 'travel';

export type UserRole =
  | 'super_admin'
  | 'company_admin'
  | 'project_manager'
  | 'superintendent'
  | 'foreman'
  | 'payroll_manager'
  | 'accountant'
  | 'field_worker'
  | 'viewer';

export type RolePermission =
  | 'logs:read'
  | 'logs:write'
  | 'logs:approve'
  | 'exports:run'
  | 'projects:write'
  | 'workforce:write'
  | 'costs:read'
  | 'costs:write'
  | 'safety:write'
  | 'equipment:write'
  | 'materials:write'
  | 'audit:read'
  | 'settings:write'
  | 'ai:use';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  company_admin: 'Company Admin',
  project_manager: 'Project Manager',
  superintendent: 'Site Superintendent',
  foreman: 'Foreman',
  payroll_manager: 'Payroll Manager',
  accountant: 'Accountant',
  field_worker: 'Field Worker',
  viewer: 'Read-Only Viewer',
};

export const ROLE_PERMISSIONS: Record<UserRole, RolePermission[]> = {
  super_admin: [
    'logs:read', 'logs:write', 'logs:approve', 'exports:run', 'projects:write',
    'workforce:write', 'costs:read', 'costs:write', 'safety:write',
    'equipment:write', 'materials:write', 'audit:read', 'settings:write', 'ai:use',
  ],
  company_admin: [
    'logs:read', 'logs:write', 'logs:approve', 'exports:run', 'projects:write',
    'workforce:write', 'costs:read', 'costs:write', 'safety:write',
    'equipment:write', 'materials:write', 'audit:read', 'settings:write', 'ai:use',
  ],
  project_manager: [
    'logs:read', 'logs:write', 'logs:approve', 'exports:run', 'projects:write',
    'costs:read', 'costs:write', 'safety:write', 'equipment:write', 'materials:write', 'audit:read', 'ai:use',
  ],
  superintendent: [
    'logs:read', 'logs:write', 'logs:approve', 'exports:run',
    'safety:write', 'equipment:write', 'materials:write', 'ai:use',
  ],
  foreman: [
    'logs:read', 'logs:write', 'safety:write', 'equipment:write', 'materials:write', 'ai:use',
  ],
  payroll_manager: [
    'logs:read', 'exports:run', 'workforce:write', 'costs:read', 'audit:read', 'ai:use',
  ],
  accountant: [
    'logs:read', 'exports:run', 'costs:read', 'costs:write', 'audit:read', 'ai:use',
  ],
  field_worker: ['logs:read', 'logs:write', 'safety:write'],
  viewer: ['logs:read', 'costs:read', 'audit:read'],
};

export function hasPermission(role: UserRole, permission: RolePermission): boolean {
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}

export interface PayrollPolicy {
  policy_name: string;
  regular_daily_limit: number;
  ot_multiplier: number;
  dt_multiplier: number;
  warning_daily_hours: number;
  hard_daily_limit: number;
  currency: string;
  updated_at: string;
}

export const DEFAULT_PAYROLL_POLICY: PayrollPolicy = {
  policy_name: 'Standard Daily Overtime (Configurable)',
  regular_daily_limit: 8,
  ot_multiplier: 1.5,
  dt_multiplier: 2.0,
  warning_daily_hours: 12,
  hard_daily_limit: 24,
  currency: 'USD',
  updated_at: '2026-12-26T00:00:00.000Z',
};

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
  shift?: string | null;
  availability?: 'available' | 'assigned' | 'on_leave' | 'inactive';
  notes?: string | null;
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
  source: string; // manual | paper_photo | ocr_ai | voice | import
  created_at: string;
  approved_by: string | null;
  approved_at: string | null;
  total_hours: number;
  confidence?: number | null;
  review_flagged?: boolean;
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
  ocr_doc_id?: string | null;
  client_request_id?: string | null;
  total_crew_hours: number;
}

export interface Project {
  project_id: string;
  project_name: string;
  location: string;
  manager: string;
  superintendent: string;
  status: 'active' | 'on_hold' | 'completed';
  budget_cents: number | null;
  start_date: string;
  target_end_date: string;
  progress_pct: number;
  notes: string;
  created_at: string;
}

export interface ProjectMilestone {
  milestone_id: string;
  project_id: string;
  title: string;
  owner: string;
  start_date?: string;
  due_date: string;
  depends_on?: string[];
  progress_pct: number;
  status: 'pending' | 'in_progress' | 'completed' | 'delayed';
  notes: string;
  created_at: string;
}

export interface CostCodeBudget {
  project_id: string;
  cost_code: string;
  budget_cents: number;
  planned_hours: number;
  updated_at: string;
}

export interface ProjectExpense {
  expense_id: string;
  project_id: string;
  cost_code: string;
  expense_date: string;
  category: 'material' | 'equipment' | 'subcontractor' | 'overhead' | 'other';
  vendor: string;
  description: string;
  amount_cents: number;
  status: 'recorded' | 'approved';
  created_at: string;
}

export interface SafetyRecord {
  record_id: string;
  project_id: string;
  record_date: string;
  type: 'observation' | 'incident' | 'near_miss' | 'toolbox_talk' | 'inspection';
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  description: string;
  assigned_to: string;
  corrective_action: string;
  status: 'open' | 'in_review' | 'resolved';
  created_at: string;
}

export interface EquipmentItem {
  equipment_id: string;
  name: string;
  category: string;
  project_id: string;
  status: 'active' | 'idle' | 'maintenance' | 'retired';
  operating_hours: number;
  downtime_hours: number;
  last_maintenance_date: string;
  next_inspection_date: string;
  notes: string;
  created_at: string;
}

export interface MaterialRecord {
  material_id: string;
  project_id: string;
  record_date: string;
  item_name: string;
  supplier: string;
  unit: string;
  quantity_received: number;
  quantity_used: number;
  status: 'received' | 'in_stock' | 'low_stock' | 'depleted';
  notes: string;
  created_at: string;
}

export interface OcrCorrectionEntry {
  timestamp: string;
  actor: string;
  field: string;
  previous_value: string;
  new_value: string;
}

export interface OcrDocumentRecord {
  doc_id: string;
  sha256_hash: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  provider: 'gemini-helium' | 'heuristic-text';
  raw_text: string;
  overall_confidence: number | null;
  flagged_fields: string[];
  linked_log_id: string | null;
  corrections: OcrCorrectionEntry[];
  created_at: string;
}

export type ExportTemplateId =
  | 'standard_payroll'
  | 'adp_workforce'
  | 'paychex_flex'
  | 'quickbooks_time'
  | 'sage_300_cre'
  | 'procore_timecard';

export interface ExportTemplateSpec {
  id: ExportTemplateId;
  name: string;
  system: string;
  mode: 'file_template';
  description: string;
}

export const EXPORT_TEMPLATES: ExportTemplateSpec[] = [
  {
    id: 'standard_payroll',
    name: 'Standard SITELOG Payroll CSV',
    system: 'SITELOG BRIDGE',
    mode: 'file_template',
    description: 'Original 18-column contract compatible with existing downstream scripts.',
  },
  {
    id: 'adp_workforce',
    name: 'ADP Workforce Import Template',
    system: 'ADP',
    mode: 'file_template',
    description: 'CSV column layout formatted for ADP batch import. Live OAuth API connector available when secrets are configured.',
  },
  {
    id: 'paychex_flex',
    name: 'Paychex Flex Import Template',
    system: 'Paychex',
    mode: 'file_template',
    description: 'CSV column layout formatted for Paychex import. Live OAuth API connector available when secrets are configured.',
  },
  {
    id: 'quickbooks_time',
    name: 'QuickBooks Time Import Template',
    system: 'QuickBooks',
    mode: 'file_template',
    description: 'CSV column layout formatted for QuickBooks import. Live Intuit OAuth connector available when secrets are configured.',
  },
  {
    id: 'sage_300_cre',
    name: 'Sage 300 CRE Job-Cost Template',
    system: 'Sage',
    mode: 'file_template',
    description: 'CSV column layout formatted for Sage job-cost import. Live OAuth connector available when secrets are configured.',
  },
  {
    id: 'procore_timecard',
    name: 'Procore Timecard Import Template',
    system: 'Procore',
    mode: 'file_template',
    description: 'CSV column layout formatted for Procore timecard import. Live OAuth connector available when secrets are configured.',
  },
];

export interface ExportHistoryRecord {
  export_id: string;
  log_id: string;
  project_id: string;
  template_id: ExportTemplateId;
  format: 'csv' | 'xlsx' | 'docx' | 'pdf' | 'json' | 'pdf_html' | 'summary' | 'bundle' | 'api_sync';
  filename: string;
  idempotency_key: string;
  record_count: number;
  status: 'completed' | 'failed';
  exported_by: string;
  exported_at: string;
  error_message: string | null;
}

export interface IntegrationSyncLog {
  sync_id: string;
  connector_id: Exclude<ExportTemplateId, 'standard_payroll'>;
  system: string;
  log_id: string;
  project_id: string;
  idempotency_key: string;
  endpoint: string;
  http_status: number | null;
  status: 'synced' | 'failed';
  external_ref: string | null;
  response_excerpt: string;
  synced_by: string;
  synced_at: string;
}

export interface AuditEvent {
  audit_id: string;
  timestamp: string;
  actor_name: string;
  actor_role: UserRole;
  action: string;
  entity_type: string;
  entity_id: string;
  project_id: string | null;
  summary: string;
}

export interface AnomalyItem {
  id: string;
  severity: 'warning' | 'critical';
  category:
    | 'missing_cost_code'
    | 'unknown_worker'
    | 'duplicate_entry'
    | 'excessive_hours'
    | 'zero_or_negative'
    | 'missing_metadata'
    | 'unapproved_export'
    | 'low_confidence';
  project_id: string;
  log_id: string;
  log_date: string;
  message: string;
  entry_id?: string;
}

export interface OcrExtractedEntry {
  name: string;
  employee_id?: string | null;
  hours_regular: number;
  hours_ot: number;
  hours_dt?: number;
  cost_code: string;
  confidence?: number | null;
  review_note?: string | null;
}

export interface OcrExtractionResult {
  project: string | null;
  project_id?: string | null;
  date: string | null;
  weather: string | null;
  temperature: string | null;
  superintendent: string | null;
  work_performed: string;
  delays: string;
  safety_notes: string;
  entries: OcrExtractedEntry[];
  raw: string;
  overall_confidence?: number | null;
  flagged_fields?: string[];
}

export function shortId(): string {
  return Math.random().toString(16).slice(2, 10);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function toCents(dollars: number): number {
  return Math.round(Number(dollars || 0) * 100);
}

export function centsToDollars(cents: number): number {
  return Math.round(cents) / 100;
}

export function formatCurrency(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(centsToDollars(cents));
}

export function computeTotalHours(entry: {
  hours_regular: number;
  hours_ot: number;
  hours_dt: number;
}): number {
  // Integer hundredths prevent floating-point drift (e.g. 0.1 + 0.2 !== 0.3)
  const r = Math.round(Number(entry.hours_regular || 0) * 100);
  const ot = Math.round(Number(entry.hours_ot || 0) * 100);
  const dt = Math.round(Number(entry.hours_dt || 0) * 100);
  return (r + ot + dt) / 100;
}

export function computeCrewHours(entries: TimeEntry[]): number {
  const sumHundredths = entries.reduce(
    (acc, e) => acc + Math.round(computeTotalHours(e) * 100),
    0,
  );
  return sumHundredths / 100;
}

export function computeEntryLaborCostCents(
  entry: Pick<TimeEntry, 'hours_regular' | 'hours_ot' | 'hours_dt'>,
  worker: Worker | undefined,
  policy: PayrollPolicy,
): number | null {
  if (!worker || worker.default_rate === null || worker.default_rate === undefined) {
    return null;
  }
  const rateCents = Math.round(Number(worker.default_rate) * 100);
  if (!Number.isFinite(rateCents) || rateCents <= 0) return null;
  const regCents = Math.round(Number(entry.hours_regular || 0) * rateCents);
  const otCents = Math.round(Number(entry.hours_ot || 0) * rateCents * policy.ot_multiplier);
  const dtCents = Math.round(Number(entry.hours_dt || 0) * rateCents * policy.dt_multiplier);
  return regCents + otCents + dtCents;
}

export function createTimeEntry(partial: Partial<TimeEntry>): TimeEntry {
  const hours_regular = Math.round(Number(partial.hours_regular ?? 0) * 100) / 100;
  const hours_ot = Math.round(Number(partial.hours_ot ?? 0) * 100) / 100;
  const hours_dt = Math.round(Number(partial.hours_dt ?? 0) * 100) / 100;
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
    confidence: partial.confidence ?? null,
    review_flagged: partial.review_flagged ?? false,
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
    ocr_doc_id: partial.ocr_doc_id ?? null,
    client_request_id: partial.client_request_id ?? null,
    total_crew_hours: computeCrewHours(entries),
  };
}

export const DEFAULT_COST_CODES: CostCode[] = [
  { code: '01-100', description: 'General Conditions / Supervision', phase: 'General', active: true },
  { code: '03-100', description: 'Concrete Formwork', phase: 'Concrete', active: true },
  { code: '03-200', description: 'Reinforcing Steel', phase: 'Concrete', active: true },
  { code: '03-300', description: 'Cast-in-Place Concrete', phase: 'Concrete', active: true },
  { code: '04-200', description: 'Unit Masonry', phase: 'Masonry', active: true },
  { code: '05-100', description: 'Structural Steel', phase: 'Metals', active: true },
  { code: '06-100', description: 'Rough Carpentry', phase: 'Carpentry', active: true },
  { code: '07-200', description: 'Insulation', phase: 'Thermal', active: true },
  { code: '08-100', description: 'Doors & Frames', phase: 'Openings', active: true },
  { code: '09-200', description: 'Gypsum Board', phase: 'Finishes', active: true },
  { code: '09-900', description: 'Painting', phase: 'Finishes', active: true },
  { code: '22-000', description: 'Plumbing', phase: 'MEP', active: true },
  { code: '23-000', description: 'HVAC', phase: 'MEP', active: true },
  { code: '26-000', description: 'Electrical', phase: 'MEP', active: true },
  { code: '31-000', description: 'Earthwork', phase: 'Sitework', active: true },
  { code: '32-000', description: 'Exterior Improvements', phase: 'Sitework', active: true },
];

// No fabricated hourly pay rates — users configure real company rates in Workforce.
export const DEFAULT_WORKERS: Worker[] = [
  { employee_id: 'E001', name: 'James Rivera', classification: 'Foreman', union: null, default_rate: null, shift: 'Day', availability: 'assigned', notes: null },
  { employee_id: 'E002', name: 'Maria Santos', classification: 'Carpenter', union: null, default_rate: null, shift: 'Day', availability: 'assigned', notes: null },
  { employee_id: 'E003', name: 'Omar Khan', classification: 'Laborer', union: null, default_rate: null, shift: 'Day', availability: 'assigned', notes: null },
  { employee_id: 'E004', name: 'Lisa Chen', classification: 'Electrician', union: null, default_rate: null, shift: 'Day', availability: 'assigned', notes: null },
  { employee_id: 'E005', name: 'Derek Brooks', classification: 'Laborer', union: null, default_rate: null, shift: 'Day', availability: 'assigned', notes: null },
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
