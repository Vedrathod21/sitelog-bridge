import { computeTotalHours } from './models.ts';
import type { DailyLog, ExportTemplateId, PayrollPolicy, TimeEntry } from './models.ts';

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
  // Neutralize spreadsheet formula prefixes only on untrusted text
  const safe =
    /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value)
      ? `'${value}`
      : value;
  if (
    safe.includes(',') ||
    safe.includes('"') ||
    safe.includes('\n') ||
    safe.includes('\r')
  ) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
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

export function buildTemplateCsv(
  log: DailyLog,
  templateId: ExportTemplateId,
): { filename: string; csv: string } {
  const prefix = `sitelog_${log.project_id}_${log.log_date}`;
  if (templateId === 'standard_payroll') {
    return {
      filename: `${prefix}_payroll.csv`,
      csv: rowsToCsv(entriesToPayrollRows(log.entries), PAYROLL_COLUMNS),
    };
  }

  if (templateId === 'adp_workforce') {
    const cols = ['File Number', 'Employee Name', 'Work Date', 'Reg Hours', 'O/T Hours', 'Temp Dept', 'Job Code', 'Pay Code', 'Memo'] as const;
    const rows = log.entries.map((e) => ({
      'File Number': e.employee_id,
      'Employee Name': e.employee_name,
      'Work Date': e.work_date,
      'Reg Hours': e.hours_regular.toFixed(2),
      'O/T Hours': e.hours_ot.toFixed(2),
      'Temp Dept': e.project_id,
      'Job Code': e.cost_code,
      'Pay Code': e.pay_type.toUpperCase(),
      Memo: e.notes || (e.hours_dt > 0 ? `DT:${e.hours_dt.toFixed(2)}` : ''),
    }));
    return { filename: `${prefix}_adp_template.csv`, csv: rowsToCsv(rows, cols) };
  }

  if (templateId === 'paychex_flex') {
    const cols = ['WorkerID', 'WorkerName', 'PayDate', 'Project', 'CostCode', 'Regular', 'Overtime', 'Doubletime', 'Classification'] as const;
    const rows = log.entries.map((e) => ({
      WorkerID: e.employee_id,
      WorkerName: e.employee_name,
      PayDate: e.work_date,
      Project: e.project_id,
      CostCode: e.cost_code,
      Regular: e.hours_regular.toFixed(2),
      Overtime: e.hours_ot.toFixed(2),
      Doubletime: e.hours_dt.toFixed(2),
      Classification: e.classification,
    }));
    return { filename: `${prefix}_paychex_template.csv`, csv: rowsToCsv(rows, cols) };
  }

  if (templateId === 'quickbooks_time') {
    const cols = ['username', 'fname_lname', 'local_date', 'jobcode_1', 'jobcode_2', 'hours', 'notes'] as const;
    const rows = log.entries.map((e) => ({
      username: e.employee_id,
      fname_lname: e.employee_name,
      local_date: e.work_date,
      jobcode_1: e.project_name,
      jobcode_2: `${e.cost_code} ${e.cost_code_desc}`.trim(),
      hours: computeTotalHours(e).toFixed(2),
      notes: e.notes || `R:${e.hours_regular} OT:${e.hours_ot} DT:${e.hours_dt}`,
    }));
    return { filename: `${prefix}_quickbooks_template.csv`, csv: rowsToCsv(rows, cols) };
  }

  if (templateId === 'sage_300_cre') {
    const cols = ['Employee', 'Job', 'CostCode', 'Date', 'RegularHours', 'OvertimeHours', 'DoubleTimeHours', 'Class', 'ApprovedBy'] as const;
    const rows = log.entries.map((e) => ({
      Employee: e.employee_id,
      Job: e.project_id,
      CostCode: e.cost_code,
      Date: e.work_date,
      RegularHours: e.hours_regular.toFixed(2),
      OvertimeHours: e.hours_ot.toFixed(2),
      DoubleTimeHours: e.hours_dt.toFixed(2),
      Class: e.classification,
      ApprovedBy: e.approved_by || '',
    }));
    return { filename: `${prefix}_sage_template.csv`, csv: rowsToCsv(rows, cols) };
  }

  // procore_timecard
  const cols = ['Employee ID', 'Employee Name', 'Date', 'Project Number', 'Cost Code', 'Time Type', 'Hours', 'Description'] as const;
  const rows = log.entries.map((e) => ({
    'Employee ID': e.employee_id,
    'Employee Name': e.employee_name,
    Date: e.work_date,
    'Project Number': e.project_id,
    'Cost Code': e.cost_code,
    'Time Type': e.pay_type,
    Hours: computeTotalHours(e).toFixed(2),
    Description: e.notes || e.cost_code_desc,
  }));
  return { filename: `${prefix}_procore_template.csv`, csv: rowsToCsv(rows, cols) };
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

export function validateForPayroll(
  entries: TimeEntry[],
  policy?: Partial<PayrollPolicy>,
): string[] {
  const hardLimit = policy?.hard_daily_limit ?? 24;
  const warningLimit = policy?.warning_daily_hours ?? 12;
  const issues: string[] = [];
  const seenKeys = new Map<string, number>();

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
    if (total > hardLimit) {
      issues.push(`Entry ${e.entry_id} (${e.employee_name}): >${hardLimit} hours in one day`);
    } else if (total > warningLimit) {
      issues.push(
        `Entry ${e.entry_id} (${e.employee_name}): ${total}h exceeds ${warningLimit}h policy warning threshold`,
      );
    }
    if (e.review_flagged) {
      issues.push(`Entry ${e.entry_id} (${e.employee_name}): flagged for human OCR review`);
    }
    if (e.employee_id && e.cost_code) {
      const key = `${e.employee_id}|${e.work_date}|${e.cost_code}`;
      const count = (seenKeys.get(key) ?? 0) + 1;
      seenKeys.set(key, count);
      if (count > 1) {
        issues.push(
          `Entry ${e.entry_id} (${e.employee_name}): potential duplicate for ${e.work_date} / ${e.cost_code}`,
        );
      }
    }
  }
  return issues;
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPrintableReportHtml(log: DailyLog): string {
  const rowsHtml = log.entries
    .map(
      (e) => `
      <tr>
        <td>${escapeHtml(e.employee_id)}</td>
        <td>${escapeHtml(e.employee_name)}</td>
        <td>${escapeHtml(e.classification)}</td>
        <td class="mono">${escapeHtml(e.cost_code)}</td>
        <td>${escapeHtml(e.cost_code_desc)}</td>
        <td class="num">${e.hours_regular.toFixed(2)}</td>
        <td class="num">${e.hours_ot.toFixed(2)}</td>
        <td class="num">${e.hours_dt.toFixed(2)}</td>
        <td class="num bold">${computeTotalHours(e).toFixed(2)}</td>
        <td>${escapeHtml(e.approved_by || '')}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SITELOG BRIDGE — ${escapeHtml(log.project_id)} ${escapeHtml(log.log_date)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
    header { border-bottom: 2px solid #080f1d; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: baseline; }
    h1 { font-size: 20px; margin: 0; letter-spacing: 0.06em; }
    .brand { font-size: 11px; color: #8a6d33; text-transform: uppercase; letter-spacing: 0.14em; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
    .field { border: 1px solid #e2e8f0; padding: 10px; border-radius: 6px; }
    .label { font-size: 10px; text-transform: uppercase; color: #64748b; letter-spacing: 0.08em; }
    .val { font-size: 13px; font-weight: 600; margin-top: 2px; }
    section { margin-bottom: 18px; }
    h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.1em; color: #334155; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; }
    .num { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, monospace; }
    .mono { font-family: ui-monospace, monospace; }
    .bold { font-weight: 700; }
    footer { margin-top: 28px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 10px; }
    @media print { .no-print { display: none; } body { margin: 16px; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom: 16px; text-align: right;">
    <button onclick="window.print()" style="padding: 8px 16px; background: #080f1d; color: #fff; border: none; border-radius: 6px; cursor: pointer;">Print / Save as PDF</button>
  </div>
  <header>
    <div>
      <div class="brand">Cloud Dynasty · Beyond Boundaries. Beyond Time.</div>
      <h1>SITELOG BRIDGE — Daily Site Report</h1>
    </div>
    <div class="mono" style="font-size: 12px;">Log #${escapeHtml(log.log_id)} · ${escapeHtml(log.status.toUpperCase())}</div>
  </header>
  <div class="grid">
    <div class="field"><div class="label">Project</div><div class="val">${escapeHtml(log.project_name)} (${escapeHtml(log.project_id)})</div></div>
    <div class="field"><div class="label">Date</div><div class="val">${escapeHtml(log.log_date)}</div></div>
    <div class="field"><div class="label">Superintendent</div><div class="val">${escapeHtml(log.superintendent || '—')}</div></div>
    <div class="field"><div class="label">Weather</div><div class="val">${escapeHtml((log.weather + ' ' + (log.temperature || '')).trim() || '—')}</div></div>
  </div>
  <section><h2>Work Performed</h2><p style="font-size: 13px; margin: 0;">${escapeHtml(log.work_performed || '(none recorded)')}</p></section>
  <section><h2>Delays &amp; Issues</h2><p style="font-size: 13px; margin: 0;">${escapeHtml(log.delays || '(none recorded)')}</p></section>
  <section><h2>Safety Observations</h2><p style="font-size: 13px; margin: 0;">${escapeHtml(log.safety_notes || '(none recorded)')}</p></section>
  <section>
    <h2>Crew Time Allocation (${log.entries.length} entries · ${log.total_crew_hours.toFixed(2)} total hours)</h2>
    <table>
      <thead><tr><th>ID</th><th>Worker</th><th>Role</th><th>Code</th><th>Description</th><th>Reg</th><th>OT</th><th>DT</th><th>Total</th><th>Approved By</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </section>
  <footer>
    <span>Generated from SITELOG BRIDGE · Source: ${escapeHtml(log.source)}</span>
    <span>Equipment: ${escapeHtml(log.equipment || '—')} · Visitors: ${escapeHtml(log.visitors || '—')}</span>
  </footer>
</body>
</html>`;
}
