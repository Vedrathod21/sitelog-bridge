import assert from 'node:assert/strict';
import {
  DEFAULT_PAYROLL_POLICY,
  DEFAULT_WORKERS,
  EXPORT_TEMPLATES,
  SAMPLE_PAPER_LOG,
  computeEntryLaborCostCents,
  computeTotalHours,
  createTimeEntry,
  hasPermission,
  toCents,
} from '../src/lib/models.ts';
import { mapOcrToDailyLog, simulateOcrFromPaperText } from '../src/lib/ocrBridge.ts';
import {
  JOBCOST_COLUMNS,
  PAYROLL_COLUMNS,
  buildExportBundle,
  buildPrintableReportHtml,
  buildTemplateCsv,
  validateForPayroll,
} from '../src/lib/exportEngine.ts';
import { buildDailyLogExcelBuffer } from '../src/lib/excelExport.ts';
import { buildDailyLogDocxBuffer, buildDailyLogPdfBuffer } from '../src/lib/dossierExport.ts';
import {
  CONNECTOR_SPECS,
  buildProviderPayload,
  computeSyncIdempotencyKey,
  dispatchLiveSync,
} from '../src/lib/integrations.ts';
import { SiteLogService } from '../src/lib/service.ts';
import { suggestCostCodes } from '../src/lib/costCodeSuggest.ts';

async function run() {
  // 1. Decimal-safe hours & integer-cent labor cost
  const decEntry = createTimeEntry({
    employee_id: 'E101',
    employee_name: 'Marcus Chen',
    cost_code: '03-300',
    hours_regular: 0.1,
    hours_ot: 0.2,
    hours_dt: 0,
  });
  assert.equal(computeTotalHours(decEntry), 0.3, 'Hundredths-hour sum must avoid 0.30000000000000004');

  const unconfiguredWorker = DEFAULT_WORKERS[0];
  assert.equal(unconfiguredWorker.default_rate, null, 'Default workers must not fabricate pay rates');
  assert.equal(
    computeEntryLaborCostCents(decEntry, unconfiguredWorker, DEFAULT_PAYROLL_POLICY),
    null,
    'Cost must be null when worker hourly rate is unconfigured',
  );

  const configuredWorker = { ...unconfiguredWorker, default_rate: 50 };
  const costEntry = createTimeEntry({
    employee_id: configuredWorker.employee_id,
    employee_name: configuredWorker.name,
    cost_code: '03-300',
    hours_regular: 8,
    hours_ot: 2,
    hours_dt: 1,
  });
  // 8 * 50 = 400; 2 * 50 * 1.5 = 150; 1 * 50 * 2.0 = 100 => $650.00 = 65000 cents
  assert.equal(
    computeEntryLaborCostCents(costEntry, configuredWorker, DEFAULT_PAYROLL_POLICY),
    toCents(650),
    'Integer-cent OT/DT payroll cost must match configured multipliers',
  );

  // 2. Heuristic OCR parser on original SAMPLE_PAPER_LOG
  const ocr = simulateOcrFromPaperText(SAMPLE_PAPER_LOG, DEFAULT_WORKERS);
  const parsedLog = mapOcrToDailyLog(ocr, 'PRJ-2026-014', 'Downtown Commercial Tower', '2026-12-26', DEFAULT_WORKERS);
  assert.equal(parsedLog.entries.length, 5, 'Should parse all 5 crew entries from SAMPLE_PAPER_LOG');
  assert.equal(parsedLog.total_crew_hours, 40, 'Sample paper log total crew hours should be 40');
  assert.equal(parsedLog.weather, 'Sunny', 'Should extract weather keyword from SAMPLE_PAPER_LOG');
  assert.equal(parsedLog.temperature, '62F', 'Should extract temperature from SAMPLE_PAPER_LOG');
  assert.ok(parsedLog.work_performed.includes('Level 3'), 'Should retain work_performed lines');
  assert.ok(parsedLog.delays.length > 0, 'Should extract delays');
  assert.ok(parsedLog.safety_notes.length > 0, 'Should extract safety notes');

  // 3. Payroll validation rules
  const badEntries = [
    createTimeEntry({ employee_id: 'E101', employee_name: 'Marcus Chen', cost_code: '', hours_regular: 8 }),
    createTimeEntry({ employee_id: 'E102', employee_name: 'Elena Rostova', cost_code: '03-300', hours_regular: 0 }),
    createTimeEntry({ employee_id: 'E103', employee_name: 'Devon Brooks', cost_code: '03-300', hours_regular: 13 }),
    createTimeEntry({ employee_id: 'E103', employee_name: 'Devon Brooks', cost_code: '03-300', hours_regular: 2 }),
    createTimeEntry({ employee_id: 'E104', employee_name: 'Priya Nair', cost_code: '03-300', hours_regular: 17 }),
    createTimeEntry({ employee_id: 'E105', employee_name: 'Tomás Garza', cost_code: '03-300', hours_regular: 8, review_flagged: true }),
  ];
  const issues = validateForPayroll(badEntries, DEFAULT_PAYROLL_POLICY);
  assert.ok(issues.some((i) => i.toLowerCase().includes('costcode')), 'Flags missing cost code');
  assert.ok(issues.some((i) => i.toLowerCase().includes('zero')), 'Flags zero/negative hours');
  assert.ok(issues.some((i) => i.toLowerCase().includes('duplicate')), 'Flags duplicate attendance');
  assert.ok(issues.some((i) => i.includes('16 hours') || i.includes('12h')), 'Flags hours over policy thresholds');
  assert.ok(issues.some((i) => i.toLowerCase().includes('review')), 'Flags OCR review entries');

  // 4. Exports: original 18-col & 10-col contracts, CSV formula neutralization, templates, HTML escaping
  const svc = new SiteLogService({ seedDemo: true, storePath: null });
  const demoLog = svc.listLogs('PRJ-2026-014')[0];
  assert.ok(demoLog, 'Seeded demo log PRJ-2026-014 should exist');

  const bundle = buildExportBundle(demoLog);
  const payrollHeader = bundle.payroll_csv.split(/\r?\n/)[0];
  const jobcostHeader = bundle.jobcost_csv.split(/\r?\n/)[0];
  assert.equal(payrollHeader, PAYROLL_COLUMNS.join(','), 'Payroll CSV header must preserve 18-column contract');
  assert.equal(jobcostHeader, JOBCOST_COLUMNS.join(','), 'Job-cost CSV header must preserve 10-column contract');

  const formulaLog = svc.createLog({
    project_id: 'PRJ-SEC',
    project_name: 'Security Test Site',
    log_date: '2026-12-27',
    superintendent: '=CMD()',
    work_performed: '<script>alert(1)</script>',
  });
  svc.addTimeEntry(formulaLog.log_id, {
    employee_id: 'E101',
    cost_code: '03-300',
    hours_regular: 8,
    notes: '+1+1',
  });
  const secBundle = buildExportBundle(svc.getLog(formulaLog.log_id)!);
  assert.ok(secBundle.payroll_csv.includes("'+1+1"), 'Formula-injection cells must be escaped in CSV');
  const html = buildPrintableReportHtml(svc.getLog(formulaLog.log_id)!);
  assert.ok(!html.includes('<script>alert(1)</script>'), 'Printable HTML must escape user content');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'Printable HTML should contain escaped text');

  for (const tpl of EXPORT_TEMPLATES) {
    const out = buildTemplateCsv(demoLog, tpl.id);
    assert.ok(out.csv.length > 20 && out.filename.endsWith('.csv'), `Template ${tpl.id} should generate CSV`);
  }

  // 5. Excel (.xlsx) buffer generation
  const xlsxBuf = await buildDailyLogExcelBuffer({
    log: demoLog,
    workers: svc.listWorkers(),
    policy: svc.getPayrollPolicy(),
    budgets: [],
    expenses: [],
    issues: [],
  });
  assert.ok(xlsxBuf.length > 1000, 'Excel .xlsx buffer should be non-empty');
  assert.equal(xlsxBuf.subarray(0, 2).toString('ascii'), 'PK', 'XLSX buffer must have ZIP magic header');

  // 6. Service isolation, SHA-256 duplicate detection, OCR correction history, RBAC, audit, anomalies, metrics
  const dup = svc.findDuplicateOcrDocument(SAMPLE_PAPER_LOG);
  assert.ok(dup, 'SHA-256 duplicate detection must match seeded SAMPLE_PAPER_LOG');

  const prj2Logs = svc.listLogs('PRJ-SEC');
  assert.equal(prj2Logs.length, 1, 'Project filter must isolate logs by project');
  assert.equal(svc.listLogs('PRJ-2026-014').length, 1, 'PRJ-2026-014 must remain isolated');

  const demoEntry = demoLog.entries[0];
  svc.updateTimeEntry(demoLog.log_id, demoEntry.entry_id, { hours_regular: 7.5 }, { name: 'Tester', role: 'superintendent' });
  const docAfter = svc.listOcrDocuments().find((d) => d.doc_id === demoLog.ocr_doc_id);
  assert.ok(docAfter && docAfter.corrections.length === 1, 'OCR correction history must record edits');
  assert.equal(docAfter.corrections[0].previous_value, '8');
  assert.equal(docAfter.corrections[0].new_value, '7.5');

  assert.equal(hasPermission('viewer', 'logs:write'), false, 'Viewer must not write logs');
  assert.equal(hasPermission('viewer', 'logs:read'), true, 'Viewer must read logs');
  assert.equal(hasPermission('super_admin', 'settings:write'), true, 'Super Admin must update settings');
  assert.equal(hasPermission('foreman', 'logs:approve'), false, 'Foreman must not approve payroll logs');

  assert.ok(svc.listAuditEvents().length > 0, 'Audit trail must capture mutations');
  assert.ok(svc.detectAnomalies('PRJ-SEC').length > 0, 'Anomaly detector must flag missing weather on PRJ-SEC');
  const metrics = svc.getDashboardMetrics();
  assert.equal(metrics.total_projects, 2, 'Dashboard metrics must count both active projects');
  assert.equal(metrics.total_labor_cost_cents, null, 'Dashboard labor cost must stay null when no worker rates are configured');

  // 7. Export approval gate (blocks unapproved draft log unless explicitly overridden)
  const blockedExport = svc.export(formulaLog.log_id, 'standard_payroll', { name: 'Auditor', role: 'payroll_manager' });
  assert.ok(blockedExport && blockedExport.blocked === true, 'Unapproved draft log export must be blocked');
  assert.ok(blockedExport.reasons.length > 0, 'Blocked export must state reasons');

  const overrideExport = svc.export(
    formulaLog.log_id,
    'standard_payroll',
    { name: 'Admin', role: 'super_admin' },
    { overrideUnapproved: true },
  );
  assert.ok(overrideExport && overrideExport.blocked === false, 'Explicit override export must proceed');
  assert.equal(
    svc.listAuditEvents()[0]?.action,
    'export_bundle_override',
    'Override export must record explicit export_bundle_override audit event',
  );

  // 8. Secret-free workspace backup snapshot
  const snapshot = svc.getBackupSnapshot({ name: 'Admin', role: 'super_admin' });
  assert.equal(snapshot.schema_version, 2);
  assert.equal(snapshot.state.projects.length, 2);
  assert.ok(!JSON.stringify(snapshot).includes('GEMINI_API_KEY'), 'Backup snapshot must not expose secrets');

  // 9. Deterministic cost-code suggestion engine
  const formSug = suggestCostCodes('Continued formwork and shoring on Level 3', svc.listCostCodes());
  assert.equal(formSug[0]?.code, '03-100', 'Should suggest 03-100 for formwork');
  const elecSug = suggestCostCodes('Electrical rough-in conduit and panel wiring', svc.listCostCodes());
  assert.equal(elecSug[0]?.code, '26-000', 'Should suggest 26-000 for electrical');
  const rebarSug = suggestCostCodes('Placed reinforcing rebar steel columns', svc.listCostCodes());
  assert.equal(rebarSug[0]?.code, '03-200', 'Should suggest 03-200 for reinforcing steel');

  // 10. Duplicate-safe offline sync replay via client_request_id
  const syncKey = 'cli-test-offline-001';
  const syncLog1 = svc.createLog({
    project_id: 'PRJ-SYNC',
    project_name: 'Offline Sync Site',
    log_date: '2026-12-28',
    client_request_id: syncKey,
  });
  const syncLog2 = svc.createLog({
    project_id: 'PRJ-SYNC',
    project_name: 'Offline Sync Site',
    log_date: '2026-12-28',
    client_request_id: syncKey,
  });
  assert.equal(syncLog1.log_id, syncLog2.log_id, 'Replaying client_request_id must not create duplicate logs');
  assert.equal(syncLog1.source, 'offline_sync', 'Synced draft should be tagged offline_sync');

  // 11. Dashboard date-range filter accuracy (demo log is 39.5h after test #6 adjusted entry 0 from 8h -> 7.5h)
  const filteredMetrics = svc.getDashboardMetrics({ date_from: '2026-12-26', date_to: '2026-12-26' });
  assert.equal(filteredMetrics.total_logs, 1, 'Date filter 2026-12-26 must match only demo log');
  assert.equal(filteredMetrics.total_hours, 39.5, 'Date filter 2026-12-26 must report 39.5h after test #6 edit');

  // 12. Standalone binary Word (.docx) dossier generation
  const docxBuf = await buildDailyLogDocxBuffer({
    log: demoLog,
    workers: svc.listWorkers(),
    policy: svc.getPayrollPolicy(),
    budgets: [],
    expenses: [],
    safetyRecords: [],
    issues: [],
  });
  assert.ok(docxBuf.length > 3000, 'DOCX dossier buffer should be non-empty');
  assert.equal(docxBuf.subarray(0, 2).toString('ascii'), 'PK', 'DOCX buffer must have ZIP/OOXML magic header');

  // 13. Standalone binary PDF (.pdf) dossier generation
  const pdfBuf = await buildDailyLogPdfBuffer({
    log: demoLog,
    workers: svc.listWorkers(),
    policy: svc.getPayrollPolicy(),
    budgets: [],
    expenses: [],
    safetyRecords: [],
    issues: [],
  });
  assert.ok(pdfBuf.length > 1500, 'PDF dossier buffer should be non-empty');
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-', 'PDF buffer must start with %PDF- signature');

  // 14. Live connector payload builders, idempotency keys & honest 503 when credentials are unset
  assert.equal(CONNECTOR_SPECS.length, 5, 'All 5 payroll/ERP connectors must be registered');
  for (const spec of CONNECTOR_SPECS) {
    const payload = buildProviderPayload(spec.id, demoLog);
    assert.ok(payload && typeof payload === 'object', `Connector ${spec.id} must build structured payload`);
    const k1 = computeSyncIdempotencyKey(spec.id, demoLog);
    const k2 = computeSyncIdempotencyKey(spec.id, demoLog);
    assert.equal(k1, k2, `Idempotency key for ${spec.id} must be deterministic`);
  }
  await assert.rejects(
    () => dispatchLiveSync({ connectorId: 'adp_workforce', log: demoLog, token: null }),
    (err: Error & { status?: number; code?: string }) =>
      err.status === 503 && err.code === 'CONNECTOR_NOT_CONFIGURED',
    'Unconfigured connector must fail honestly with HTTP 503 CONNECTOR_NOT_CONFIGURED',
  );

  console.log('ALL SITELOG BRIDGE REGRESSION & ENTERPRISE TESTS PASSED');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
