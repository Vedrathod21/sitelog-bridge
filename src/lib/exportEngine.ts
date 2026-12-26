import { computeTotalHours } from './models.ts';
import type { DailyLog, TimeEntry } from './models.ts';

export const PAYROLL_COLUMNS = [
  'EmployeeID',
  'EmployeeName',
  'WorkDate',
  'ProjectID',
  'ProjectName',
  'CostCode',
  'CostCodeDescription',
  'HoursRegular',
  'HoursOT',
  'HoursDT',
  'TotalHours',
  'PayType',
  'Classification',
  'Notes',
  'Status',
  'Source',
  'EntryID',
  'ApprovedBy',
] as const;

export const JOBCOST_COLUMNS = [
  'ProjectID',
  'ProjectName',
  'CostCode',
  'CostCodeDescription',
  'WorkDate',
  'EmployeeID',
  'EmployeeName',
  'Hours',
  'PayType',
  'Classification',
] as const;

export type PayrollRow = Record<(typeof PAYROLL_COLUMNS)[number], string>;
export type JobCostRow = Record<(typeof JOBCOST_COLUMNS)[number], string>;

export interface ExportBundle {
  prefix: string;
  filenames: {
    payroll_csv: string;
    jobcost_csv: string;
    json: string;
    summary: string;
  };
  payroll_csv: string;
  jobcost_csv: string;
  json: string;
  summary: string;
}

export function entriesToPayrollRows(entries: TimeEntry[]): PayrollRow[] {
  return entries.map((e) => ({
    EmployeeID: e.employee_id,
    EmployeeName: e.employee_name,
    WorkDate: e.work_date,
    ProjectID: e.project_id,
    ProjectName: e.project_name,
    CostCode: e.cost_code,
    CostCodeDescription: e.cost_code_desc,
    HoursRegular: e.hours_regular.toFixed(2),
    HoursOT: e.hours_ot.toFixed(2),
    HoursDT: e.hours_dt.toFixed(2),
    TotalHours: computeTotalHours(e).toFixed(2),
    PayType: e.pay_type,
    Classification: e.classification,
    Notes: e.notes,
    Status: e.status,
    Source: e.source,
    EntryID: e.entry_id,
    ApprovedBy: e.approved_by || '',
  }));
}

export function entriesToJobCostRows(entries: TimeEntry[]): JobCostRow[] {
  return entries.map((e) => ({
    ProjectID: e.project_id,
    ProjectName: e.project_name,
    CostCode: e.cost_code,
    CostCodeDescription: e.cost_code_desc,
    WorkDate: e.work_date,
    EmployeeID: e.employee_id,
    EmployeeName: e.employee_name,
    Hours: computeTotalHours(e).toFixed(2),
    PayType: e.pay_type,
    Classification: e.classification,
  }));
}

function escapeCsvCell(value: string): string {
  if (
    value.includes(',') ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r')
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function rowsToCsv<T extends Record<string, string>>(
  rows: T[],
  columns: readonly string[],
): string {
  const header = columns.join(',');
  const lines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(String(row[col] ?? ''))).join(','),
  );
  return [header, ...lines].join('\r\n') + '\r\n';
}

export function buildSummaryText(log: DailyLog, prefix: string): string {
  const payrollName = `${prefix}_payroll.csv`;
  const jobcostName = `${prefix}_jobcost.csv`;
  const jsonName = `${prefix}_dailylog.json`;
  const weatherLine = `${log.weather} ${log.temperature || ''}`.trim();

  const lines = [
    'SITELOG BRIDGE — SAME-DAY FIELD EXPORT',
    'Cloud Dynasty | Beyond Boundaries. Beyond Time.',
    '='.repeat(50),
    `Project      : ${log.project_name} (${log.project_id})`,
    `Date         : ${log.log_date}`,
    `Superintendent: ${log.superintendent}`,
    `Weather      : ${weatherLine}`,
    `Crew Hours   : ${log.total_crew_hours}`,
    `Entries      : ${log.entries.length}`,
    `Status       : ${log.status}`,
    `Source       : ${log.source}`,
    '',
    'Work Performed:',
    log.work_performed || '(none)',
    '',
    'Delays / Issues:',
    log.delays || '(none)',
    '',
    'Safety Notes:',
    log.safety_notes || '(none)',
    '',
    'Time Entries:',
  ];

  for (const e of log.entries) {
    lines.push(
      `  ${e.employee_name} (${e.employee_id}) | ${e.cost_code} | ` +
        `R:${e.hours_regular} OT:${e.hours_ot} DT:${e.hours_dt} | ${computeTotalHours(e)}h`,
    );
  }

  lines.push('');
  lines.push('Files generated:');
  lines.push(`  - ${payrollName}`);
  lines.push(`  - ${jobcostName}`);
  lines.push(`  - ${jsonName}`);

  return lines.join('\n');
}

export function buildExportBundle(log: DailyLog, customPrefix?: string): ExportBundle {
  const prefix = customPrefix || `sitelog_${log.project_id}_${log.log_date}`;
  const payrollCsv = rowsToCsv(entriesToPayrollRows(log.entries), PAYROLL_COLUMNS);
  const jobcostCsv = rowsToCsv(entriesToJobCostRows(log.entries), JOBCOST_COLUMNS);
  const json = JSON.stringify(log, null, 2);
  const summary = buildSummaryText(log, prefix);

  return {
    prefix,
    filenames: {
      payroll_csv: `${prefix}_payroll.csv`,
      jobcost_csv: `${prefix}_jobcost.csv`,
      json: `${prefix}_dailylog.json`,
      summary: `${prefix}_summary.txt`,
    },
    payroll_csv: payrollCsv,
    jobcost_csv: jobcostCsv,
    json,
    summary,
  };
}

export function validateForPayroll(entries: TimeEntry[]): string[] {
  const issues: string[] = [];
  for (const e of entries) {
    if (!e.employee_id || e.employee_id === 'UNK') {
      issues.push(`Entry ${e.entry_id}: missing EmployeeID`);
    }
    if (!e.cost_code) {
      issues.push(`Entry ${e.entry_id} (${e.employee_name}): missing CostCode`);
    }
    const total = computeTotalHours(e);
    if (total <= 0) {
      issues.push(`Entry ${e.entry_id} (${e.employee_name}): zero hours`);
    }
    if (e.hours_regular < 0 || e.hours_ot < 0 || e.hours_dt < 0) {
      issues.push(`Entry ${e.entry_id}: negative hours`);
    }
    if (total > 24) {
      issues.push(`Entry ${e.entry_id} (${e.employee_name}): >24 hours in one day`);
    }
  }
  return issues;
}
