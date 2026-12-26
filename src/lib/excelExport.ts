import ExcelJS from 'exceljs';
import type { CostCodeBudget, DailyLog, PayrollPolicy, ProjectExpense, Worker } from './models.ts';
import { centsToDollars, computeEntryLaborCostCents, computeTotalHours } from './models.ts';
import { JOBCOST_COLUMNS, PAYROLL_COLUMNS, entriesToJobCostRows, entriesToPayrollRows } from './exportEngine.ts';

export async function buildDailyLogExcelBuffer(params: {
  log: DailyLog;
  workers: Worker[];
  policy: PayrollPolicy;
  budgets: CostCodeBudget[];
  expenses: ProjectExpense[];
  issues: string[];
}): Promise<Buffer> {
  const { log, workers, policy, budgets, expenses, issues } = params;
  const workerMap = new Map(workers.map((w) => [w.employee_id, w]));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SITELOG BRIDGE — Cloud Dynasty';
  workbook.created = new Date();

  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF080F1D' },
  };
  const headerFont: Partial<ExcelJS.Font> = {
    bold: true,
    color: { argb: 'FFC8A96B' },
    size: 10,
  };

  // Sheet 1: Payroll Export (exact 18-column contract)
  const wsPayroll = workbook.addWorksheet('Payroll Export');
  wsPayroll.addRow([...PAYROLL_COLUMNS]);
  wsPayroll.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
  });
  for (const row of entriesToPayrollRows(log.entries)) {
    wsPayroll.addRow(PAYROLL_COLUMNS.map((c) => row[c]));
  }
  wsPayroll.columns.forEach((col) => {
    col.width = 18;
  });

  // Sheet 2: Job Cost (exact 10-column contract + calculated labor cost if rate configured)
  const wsJc = workbook.addWorksheet('Job Cost');
  wsJc.addRow([...JOBCOST_COLUMNS, 'LaborCost', 'RateConfigured']);
  wsJc.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
  });
  const jcRows = entriesToJobCostRows(log.entries);
  log.entries.forEach((e, idx) => {
    const costCents = computeEntryLaborCostCents(e, workerMap.get(e.employee_id), policy);
    const base = JOBCOST_COLUMNS.map((c) => jcRows[idx][c]);
    wsJc.addRow([
      ...base,
      costCents !== null ? centsToDollars(costCents) : '',
      costCents !== null ? 'Yes' : 'No',
    ]);
  });
  wsJc.columns.forEach((col) => {
    col.width = 18;
  });

  // Sheet 3: Cost Summary
  const wsCost = workbook.addWorksheet('Cost Summary');
  wsCost.addRow(['Cost Code', 'Hours', 'Budget (USD)', 'Recorded Labor Cost (USD)', 'Expenses (USD)']);
  wsCost.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
  });
  const codeHours = new Map<string, number>();
  const codeLabor = new Map<string, number>();
  for (const e of log.entries) {
    const cc = e.cost_code || '(unassigned)';
    codeHours.set(cc, (codeHours.get(cc) ?? 0) + computeTotalHours(e));
    const lc = computeEntryLaborCostCents(e, workerMap.get(e.employee_id), policy);
    if (lc !== null) codeLabor.set(cc, (codeLabor.get(cc) ?? 0) + lc);
  }
  const budgetMap = new Map(budgets.filter((b) => b.project_id === log.project_id).map((b) => [b.cost_code, b.budget_cents]));
  const expMap = new Map<string, number>();
  for (const exp of expenses.filter((x) => x.project_id === log.project_id)) {
    expMap.set(exp.cost_code, (expMap.get(exp.cost_code) ?? 0) + exp.amount_cents);
  }
  const allCodes = new Set([...codeHours.keys(), ...budgetMap.keys(), ...expMap.keys()]);
  for (const cc of Array.from(allCodes).sort()) {
    wsCost.addRow([
      cc,
      Math.round((codeHours.get(cc) ?? 0) * 100) / 100,
      budgetMap.has(cc) ? centsToDollars(budgetMap.get(cc)!) : '',
      codeLabor.has(cc) ? centsToDollars(codeLabor.get(cc)!) : '',
      expMap.has(cc) ? centsToDollars(expMap.get(cc)!) : '',
    ]);
  }
  wsCost.columns.forEach((col) => {
    col.width = 22;
  });

  // Sheet 4: Daily Log Summary & Validation
  const wsSummary = workbook.addWorksheet('Daily Log Summary');
  wsSummary.addRow(['Field', 'Value']);
  wsSummary.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
  });
  const kv: Array<[string, string | number]> = [
    ['Platform', 'SITELOG BRIDGE — Cloud Dynasty'],
    ['Project ID', log.project_id],
    ['Project Name', log.project_name],
    ['Log ID', log.log_id],
    ['Date', log.log_date],
    ['Status', log.status],
    ['Source', log.source],
    ['Superintendent', log.superintendent],
    ['Weather', `${log.weather} ${log.temperature || ''}`.trim()],
    ['Crew Hours', log.total_crew_hours],
    ['Entries', log.entries.length],
    ['Work Performed', log.work_performed],
    ['Delays', log.delays],
    ['Safety Notes', log.safety_notes],
    ['Equipment', log.equipment],
    ['Materials Received', log.materials_received],
    ['Visitors', log.visitors],
    ['Payroll Policy', `${policy.policy_name} (OT ${policy.ot_multiplier}x, DT ${policy.dt_multiplier}x)`],
    ['Validation Issues', issues.length === 0 ? 'None (clean)' : issues.join('; ')],
  ];
  for (const row of kv) wsSummary.addRow(row);
  wsSummary.getColumn(1).width = 24;
  wsSummary.getColumn(2).width = 64;

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
