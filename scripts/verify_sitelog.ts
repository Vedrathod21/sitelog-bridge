import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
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
import { buildSiteIntelligence } from '../src/lib/intelligenceEngine.ts';
import {
  api,
  clearRememberedLogs,
  getRememberedLog,
  parseContentDispositionFilename,
  rememberLogs,
  setClientActor,
} from '../src/lib/api.ts';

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

  // 15. SiteLogService.hydrateLog validation & non-destructive merge
  assert.throws(
    () => svc.hydrateLog({ log_id: '', project_id: 'PRJ-1', project_name: 'Bad' }),
    /Invalid log_id/,
    'hydrateLog must reject empty log_id before mutating state',
  );
  assert.throws(
    () => svc.hydrateLog({ log_id: 'BAD-1', project_id: '../evil', project_name: 'Bad' }),
    /Invalid project_id/,
    'hydrateLog must reject invalid project_id references',
  );
  assert.throws(
    () =>
      svc.hydrateLog({
        log_id: 'BAD-2',
        project_id: 'PRJ-2026-014',
        project_name: 'Downtown Commercial Tower',
        log_date: 'not-a-date',
      }),
    /Invalid log_date/,
    'hydrateLog must reject malformed log_date',
  );
  assert.throws(
    () =>
      svc.hydrateLog({
        log_id: demoLog.log_id,
        project_id: 'PRJ-DIFFERENT',
        project_name: 'Other Site',
      }),
    /does not match existing log project/,
    'hydrateLog must reject conflicting project_id for existing log',
  );

  const countBeforeHydrate = demoLog.entries.length;
  const mergedLog = svc.hydrateLog(
    {
      ...demoLog,
      entries: [
        ...demoLog.entries,
        {
          entry_id: 'ENT-HYDRATE-MERGE-1',
          employee_id: 'E001',
          cost_code: '01-100',
          hours_regular: 2,
          hours_ot: 0,
          hours_dt: 0,
        },
      ],
    },
    { name: 'Sync User', role: 'payroll_manager' },
  );
  assert.equal(
    mergedLog.entries.length,
    countBeforeHydrate + 1,
    'hydrateLog must merge missing entries without losing existing entries',
  );
  assert.equal(svc.listAuditEvents()[0]?.action, 'hydrate_log_merge');

  // 16. Live Express HTTP routes: RBAC enforcement + all 8 export download kinds + hydration
  const prevDataPath = process.env.SITELOG_DATA_PATH;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sitelog-verify-'));
  process.env.SITELOG_DATA_PATH = path.join(tempDir, 'sitelog_store.json');
  const { app } = await import('../src/serverApp.ts');
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Unexpected server address');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Viewer must receive 403 for writes, hydration, preview, exports, and backups
    for (const [method, endpoint] of [
      ['POST', '/api/logs'],
      ['POST', '/api/logs/hydrate'],
      ['GET', '/api/logs/LOG-DEMO-014/export/preview'],
      ['GET', '/api/logs/LOG-DEMO-014/export/payroll'],
      ['GET', '/api/logs/LOG-DEMO-014/export/xlsx'],
      ['GET', '/api/logs/LOG-DEMO-014/export/docx'],
      ['GET', '/api/logs/LOG-DEMO-014/export/pdf'],
      ['GET', '/api/logs/LOG-DEMO-014/export/report'],
      ['POST', '/api/logs/LOG-DEMO-014/export'],
      ['GET', '/api/system/backup'],
    ] as const) {
      const r = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-sitelog-role': 'viewer',
          'x-sitelog-actor': 'Read Only Viewer',
        },
        body: method === 'POST' ? '{}' : undefined,
      });
      assert.equal(r.status, 403, `Viewer must receive HTTP 403 for ${method} ${endpoint}`);
      const body = (await r.json()) as { error?: string };
      assert.ok(body.error && body.error.length > 0, '403 response must include JSON error message');
    }

    // Payroll Manager retains export preview + all 8 export download routes
    const previewRes = await fetch(`${baseUrl}/api/logs/LOG-DEMO-014/export/preview`, {
      headers: { 'x-sitelog-role': 'payroll_manager', 'x-sitelog-actor': 'Payroll Lead' },
    });
    assert.equal(previewRes.status, 200, 'Payroll manager must retain access to export preview');

    const expectedExports: Array<{
      kind: string;
      mime: string;
      dispositionPrefix: string;
      magic?: string;
    }> = [
      { kind: 'payroll', mime: 'text/csv', dispositionPrefix: 'attachment;' },
      { kind: 'jobcost', mime: 'text/csv', dispositionPrefix: 'attachment;' },
      { kind: 'json', mime: 'application/json', dispositionPrefix: 'attachment;' },
      { kind: 'summary', mime: 'text/plain', dispositionPrefix: 'attachment;' },
      {
        kind: 'xlsx',
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dispositionPrefix: 'attachment;',
        magic: 'PK',
      },
      {
        kind: 'docx',
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        dispositionPrefix: 'attachment;',
        magic: 'PK',
      },
      { kind: 'pdf', mime: 'application/pdf', dispositionPrefix: 'attachment;', magic: '%PDF-' },
      { kind: 'report', mime: 'text/html', dispositionPrefix: 'inline;' },
    ];

    for (const exp of expectedExports) {
      const r = await fetch(`${baseUrl}/api/logs/LOG-DEMO-014/export/${exp.kind}`, {
        headers: { 'x-sitelog-role': 'payroll_manager', 'x-sitelog-actor': 'Payroll Lead' },
      });
      assert.equal(r.status, 200, `Export kind "${exp.kind}" must return 200`);
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      assert.ok(ct.includes(exp.mime), `Export "${exp.kind}" expected ${exp.mime}, got ${ct}`);
      const cd = r.headers.get('content-disposition') || '';
      assert.ok(
        cd.startsWith(exp.dispositionPrefix),
        `Export "${exp.kind}" Content-Disposition must start with ${exp.dispositionPrefix}, got ${cd}`,
      );
      if (exp.magic) {
        const buf = Buffer.from(await r.arrayBuffer());
        assert.equal(
          buf.subarray(0, exp.magic.length).toString('ascii'),
          exp.magic,
          `Export "${exp.kind}" payload must start with ${exp.magic}`,
        );
      }
    }

    const unknownRes = await fetch(`${baseUrl}/api/logs/LOG-DEMO-014/export/unknown_fmt`, {
      headers: { 'x-sitelog-role': 'super_admin' },
    });
    assert.equal(unknownRes.status, 400, 'Unknown export kind must return 400 JSON');

    // Foreman can hydrate/write logs but receives 403 on exports
    const foremanExportRes = await fetch(`${baseUrl}/api/logs/LOG-DEMO-014/export/payroll`, {
      headers: { 'x-sitelog-role': 'foreman', 'x-sitelog-actor': 'Site Foreman' },
    });
    assert.equal(foremanExportRes.status, 403, 'Foreman without exports:run must receive 403 on export download');

    // End-to-end live HTTP 404 -> atomic POST with log_snapshot -> 200 download (no cross-instance race)
    const origLiveWindow = (globalThis as { window?: unknown }).window;
    const origLiveFetch = globalThis.fetch;
    try {
      const liveStorageMap = new Map<string, string>();
      (globalThis as { window?: unknown }).window = {
        localStorage: {
          getItem: (k: string) => liveStorageMap.get(k) ?? null,
          setItem: (k: string, v: string) => liveStorageMap.set(k, v),
          removeItem: (k: string) => liveStorageMap.delete(k),
        },
      };
      clearRememberedLogs();
      const missingLog = {
        ...demoLog,
        log_id: 'LOG-REMOTE-404-TEST',
        project_id: 'PRJ-2026-014',
        project_name: 'Downtown Commercial Tower',
        entries: demoLog.entries.slice(0, 2),
      };
      rememberLogs([missingLog]);
      const liveCalls: string[] = [];
      globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = String(input);
        liveCalls.push(`${init?.method ?? 'GET'} ${rawUrl}`);
        const fullUrl = rawUrl.startsWith('/') ? `${baseUrl}${rawUrl}` : rawUrl;
        return origLiveFetch(fullUrl, init);
      }) as typeof fetch;

      setClientActor('super_admin', 'Workspace Admin');
      const liveDl = await api.downloadLogExport(
        'LOG-REMOTE-404-TEST',
        'payroll',
        'adp_workforce',
        'fallback.csv',
      );
      assert.equal(liveDl.filename, 'sitelog_PRJ-2026-014_2026-12-26_adp_template.csv');
      assert.deepEqual(liveCalls, [
        'GET /api/logs/LOG-REMOTE-404-TEST/export/payroll?template=adp_workforce',
        'POST /api/logs/LOG-REMOTE-404-TEST/export/payroll',
      ]);

      // Cold-instance atomic POST snapshot routes (preview, PDF, approve) and RBAC enforcement
      const coldLogId = 'LOG-COLD-INSTANCE-TEST';
      const coldSnapshot = {
        ...demoLog,
        log_id: coldLogId,
        project_id: 'PRJ-2026-014',
        project_name: 'Downtown Commercial Tower',
        status: 'draft',
        entries: demoLog.entries.slice(0, 2),
      };

      const viewerColdRes = await origLiveFetch(`${baseUrl}/api/logs/${coldLogId}/export/pdf`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sitelog-role': 'viewer',
          'x-sitelog-actor': 'Read Only Viewer',
        },
        body: JSON.stringify({ template_id: 'standard_payroll', log_snapshot: coldSnapshot }),
      });
      assert.equal(viewerColdRes.status, 403, 'Viewer must not hydrate or export via POST log_snapshot');

      const coldPreviewRes = await origLiveFetch(`${baseUrl}/api/logs/${coldLogId}/export/preview`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sitelog-role': 'super_admin',
          'x-sitelog-actor': 'Workspace Admin',
        },
        body: JSON.stringify({ template_id: 'standard_payroll', log_snapshot: coldSnapshot }),
      });
      assert.equal(coldPreviewRes.status, 200, 'Cold-instance POST export preview with log_snapshot must return 200');

      const coldPdfId = 'LOG-COLD-PDF-TEST';
      const coldPdfRes = await origLiveFetch(`${baseUrl}/api/logs/${coldPdfId}/export/pdf`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sitelog-role': 'payroll_manager',
          'x-sitelog-actor': 'Payroll Lead',
        },
        body: JSON.stringify({
          template_id: 'standard_payroll',
          log_snapshot: { ...coldSnapshot, log_id: coldPdfId },
        }),
      });
      assert.equal(coldPdfRes.status, 200, 'Cold-instance POST PDF export with log_snapshot must return 200');
      const coldPdfBytes = Buffer.from(await coldPdfRes.arrayBuffer());
      assert.equal(
        coldPdfBytes.subarray(0, 5).toString('ascii'),
        '%PDF-',
        'Cold-instance PDF export must return valid PDF magic bytes',
      );

      const coldApproveId = 'LOG-COLD-APPROVE-TEST';
      const coldApproveRes = await origLiveFetch(`${baseUrl}/api/logs/${coldApproveId}/approve`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sitelog-role': 'super_admin',
          'x-sitelog-actor': 'Workspace Admin',
        },
        body: JSON.stringify({
          approver_name: 'R. Alvarez',
          override_warnings: true,
          log_snapshot: { ...coldSnapshot, log_id: coldApproveId },
        }),
      });
      assert.equal(coldApproveRes.status, 200, 'Cold-instance POST approve with log_snapshot must return 200');
      const coldApproveJson = (await coldApproveRes.json()) as { log: { status: string; log_id: string } };
      assert.equal(coldApproveJson.log.log_id, coldApproveId);
      assert.equal(coldApproveJson.log.status, 'approved');

      // Security response headers on Express API responses
      const healthRes = await origLiveFetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(healthRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.ok((healthRes.headers.get('permissions-policy') || '').includes('camera=()'));

      // Milestone start_date & depends_on round-trip persistence
      const m1Res = await origLiveFetch(`${baseUrl}/api/milestones`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sitelog-role': 'project_manager',
          'x-sitelog-actor': 'PM Tester',
        },
        body: JSON.stringify({
          project_id: 'PRJ-2026-014',
          title: 'Foundation Sign-off',
          start_date: '2026-12-01',
          due_date: '2026-12-05',
          owner: 'R. Alvarez',
        }),
      });
      assert.equal(m1Res.status, 201, 'Milestone creation must succeed for project_manager');
      const m1Json = (await m1Res.json()) as { milestone: { milestone_id: string; start_date?: string } };
      assert.equal(m1Json.milestone.start_date, '2026-12-01');

      const m2Res = await origLiveFetch(`${baseUrl}/api/milestones`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sitelog-role': 'project_manager',
          'x-sitelog-actor': 'PM Tester',
        },
        body: JSON.stringify({
          project_id: 'PRJ-2026-014',
          title: 'Level 1 Slab Pour',
          start_date: '2026-12-06',
          due_date: '2026-12-10',
          depends_on: [m1Json.milestone.milestone_id],
          status: 'in_progress',
        }),
      });
      assert.equal(m2Res.status, 201);
      const m2Json = (await m2Res.json()) as {
        milestone: { milestone_id: string; start_date?: string; depends_on?: string[] };
      };
      assert.deepEqual(m2Json.milestone.depends_on, [m1Json.milestone.milestone_id]);

      const m2PatchRes = await origLiveFetch(`${baseUrl}/api/milestones/${m2Json.milestone.milestone_id}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          'x-sitelog-role': 'project_manager',
          'x-sitelog-actor': 'PM Tester',
        },
        body: JSON.stringify({ start_date: '2026-12-07', status: 'delayed' }),
      });
      assert.equal(m2PatchRes.status, 200);
      const m2PatchJson = (await m2PatchRes.json()) as {
        milestone: { start_date?: string; status: string; depends_on?: string[] };
      };
      assert.equal(m2PatchJson.milestone.start_date, '2026-12-07');
      assert.equal(m2PatchJson.milestone.status, 'delayed');
      assert.deepEqual(m2PatchJson.milestone.depends_on, [m1Json.milestone.milestone_id]);

      // GET /api/intelligence is readable by viewer (logs:read), returns valid health & signals, no secrets
      const intelRes = await origLiveFetch(`${baseUrl}/api/intelligence?project_id=PRJ-2026-014`, {
        headers: { 'x-sitelog-role': 'viewer', 'x-sitelog-actor': 'Read Only Viewer' },
      });
      assert.equal(intelRes.status, 200, 'Viewer with logs:read may read /api/intelligence');
      const intelRaw = await intelRes.text();
      assert.ok(!intelRaw.includes('GEMINI_API_KEY'), 'Intelligence payload must never leak secrets');
      const intelJson = JSON.parse(intelRaw) as {
        intelligence: {
          project_health: Array<{
            project_id: string;
            health_score: number;
            health: string;
            delayed_milestones: number;
            overdue_milestones: number;
            labor_cost_cents: number | null;
          }>;
          signals: Array<{ basis: string }>;
          cost_code_variance: Array<{ cost_code: string; labor_cost_cents: number | null }>;
        };
      };
      const prjHealth = intelJson.intelligence.project_health.find((p) => p.project_id === 'PRJ-2026-014');
      assert.ok(prjHealth, 'Intelligence must include PRJ-2026-014 health scorecard');
      assert.ok(prjHealth.health_score >= 0 && prjHealth.health_score <= 100);
      assert.ok(['healthy', 'watch', 'at_risk'].includes(prjHealth.health));
      assert.equal(prjHealth.delayed_milestones, 1, 'Health scorecard must count delayed milestone');
      assert.ok(prjHealth.overdue_milestones >= 1, 'Health scorecard must flag overdue milestone');
      assert.equal(prjHealth.labor_cost_cents, null, 'Labor cost must remain null when worker rates are unset');
      assert.ok(
        intelJson.intelligence.signals.every((s) => s.basis === 'verified_fact' || s.basis === 'calculated_estimate'),
        'Every intelligence signal must label its basis',
      );
      assert.ok(
        intelJson.intelligence.signals.length > 0,
        'Intelligence must emit actionable signals for delayed/overdue milestone',
      );

      // Direct unit check: combined labor + expense budget variance with configured worker rate
      const rateWorker = { ...DEFAULT_WORKERS[0], default_rate: 50 };
      const varReport = buildSiteIntelligence({
        projects: svc.listProjects().filter((p) => p.project_id === 'PRJ-2026-014'),
        milestones: [],
        logs: [
          {
            ...demoLog,
            entries: [
              createTimeEntry({
                employee_id: rateWorker.employee_id,
                employee_name: rateWorker.name,
                cost_code: '03-300',
                hours_regular: 8,
                hours_ot: 2,
                hours_dt: 0,
              }),
            ],
          },
        ],
        workers: [rateWorker],
        budgets: [
          {
            budget_id: 'BUD-T1',
            project_id: 'PRJ-2026-014',
            cost_code: '03-300',
            budget_cents: 100000, // $1,000.00
            planned_hours: 12,
          },
        ],
        expenses: [
          {
            expense_id: 'EXP-T1',
            project_id: 'PRJ-2026-014',
            cost_code: '03-300',
            category: 'material',
            vendor: 'ReadyMix Co',
            description: 'Concrete pour',
            amount_cents: 30000, // $300.00
            incurred_date: '2026-12-26',
            created_at: '2026-12-26T12:00:00Z',
          },
        ],
        safetyRecords: [],
        equipment: [],
        materials: [],
        anomalies: [],
        policy: DEFAULT_PAYROLL_POLICY,
        referenceDate: '2026-12-28',
      });
      const vRow = varReport.cost_code_variance.find((r) => r.cost_code === '03-300');
      assert.ok(vRow, 'Variance row for 03-300 must be produced');
      // Labor: 8*50 + 2*50*1.5 = $550 (55000 cents); Expense: $300 (30000 cents); Actual: $850 (85000 cents); Variance: +$150 (15000 cents)
      assert.equal(vRow.labor_cost_cents, 55000);
      assert.equal(vRow.expense_cents, 30000);
      assert.equal(vRow.actual_cost_cents, 85000);
      assert.equal(vRow.variance_cents, 15000);
      assert.equal(vRow.utilization_pct, 85);
    } finally {
      globalThis.fetch = origLiveFetch;
      if (origLiveWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = origLiveWindow;
      }
      setClientActor('super_admin', 'Workspace Admin');
      clearRememberedLogs();
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevDataPath === undefined) {
      delete process.env.SITELOG_DATA_PATH;
    } else {
      process.env.SITELOG_DATA_PATH = prevDataPath;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  // 17. Client localStorage cache resilience, SSR safety, Content-Disposition parsing & 404 single retry
  assert.equal(
    parseContentDispositionFilename(
      `attachment; filename="fallback.xlsx"; filename*=UTF-8''sitelog_PRJ_2026.xlsx`,
      'default.xlsx',
    ),
    'sitelog_PRJ_2026.xlsx',
  );
  assert.equal(
    parseContentDispositionFilename('attachment; filename="../../etc/passwd"', 'safe.csv'),
    'passwd',
  );

  // SSR mode (no window): must not throw
  clearRememberedLogs();
  rememberLogs([demoLog]);
  assert.equal(getRememberedLog(demoLog.log_id)?.log_id, demoLog.log_id, 'SSR memory cache works without window');

  // Simulated browser localStorage with corrupted + stale + valid entries
  const storeMap = new Map<string, string>();
  const mockStorage = {
    get length() {
      return storeMap.size;
    },
    clear: () => storeMap.clear(),
    key: (idx: number) => Array.from(storeMap.keys())[idx] ?? null,
    getItem: (k: string) => storeMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storeMap.set(k, v);
    },
    removeItem: (k: string) => {
      storeMap.delete(k);
    },
  };
  const origWindow = (globalThis as { window?: unknown }).window;
  const origFetch = globalThis.fetch;
  try {
    (globalThis as { window?: unknown }).window = { localStorage: mockStorage };
    clearRememberedLogs();

    // Corrupted JSON in localStorage must not crash and must be removed
    mockStorage.setItem('sitelog_known_logs_v1', '{broken-json');
    assert.equal(getRememberedLog('LOG-DEMO-014'), null);
    assert.equal(mockStorage.getItem('sitelog_known_logs_v1'), null);

    // Invalid/stale entries must be dropped while keeping valid entry compact
    const staleEntry = {
      log: { ...demoLog, log_id: 'LOG-STALE-OLD' },
      cached_at: Date.now() - 40 * 24 * 60 * 60 * 1000,
    };
    const corruptEntry = { log: { log_id: '', entries: null }, cached_at: Date.now() };
    const oversizedLog = {
      ...demoLog,
      ocr_raw_text: 'X'.repeat(5000),
      paper_image_path: 'data:image/png;base64,AAA',
    };
    mockStorage.setItem(
      'sitelog_known_logs_v1',
      JSON.stringify([staleEntry, corruptEntry, { log: oversizedLog, cached_at: Date.now() }]),
    );
    const recovered = getRememberedLog(demoLog.log_id);
    assert.ok(recovered, 'Valid cached log must survive cleanup');
    assert.equal(getRememberedLog('LOG-STALE-OLD'), null, 'Stale cache entry (>30d) must be pruned');
    assert.ok((recovered.ocr_raw_text?.length ?? 0) <= 2000, 'Cached OCR text must be compacted');
    assert.equal(recovered.paper_image_path, null, 'Data URI must be stripped from compact cache');

    // Mock fetch: first GET download 404 -> atomic POST with log_snapshot -> 200 with filename
    const calls: string[] = [];
    let postedSnapshotLogId: string | undefined;
    let attempt = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      if (method === 'GET' && url.includes('/export/xlsx') && attempt === 0) {
        attempt += 1;
        return new Response(JSON.stringify({ error: 'Daily log not found' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'POST' && url === `/api/logs/${demoLog.log_id}/export/xlsx`) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          log_snapshot?: { log_id?: string };
        };
        postedSnapshotLogId = parsed.log_snapshot?.log_id;
      }
      return new Response('PK\u0003\u0004excel-bytes', {
        status: 200,
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': 'attachment; filename="sitelog_server_name.xlsx"',
        },
      });
    }) as typeof fetch;

    setClientActor('payroll_manager', 'Payroll Lead');
    const dl = await api.downloadLogExport(demoLog.log_id, 'xlsx', 'standard_payroll', 'fallback.xlsx');
    assert.equal(dl.filename, 'sitelog_server_name.xlsx', 'Must preserve server Content-Disposition filename');
    assert.equal(postedSnapshotLogId, demoLog.log_id, 'POST retry must embed cached log_snapshot');
    assert.deepEqual(calls, [
      `GET /api/logs/${demoLog.log_id}/export/xlsx?template=standard_payroll`,
      `POST /api/logs/${demoLog.log_id}/export/xlsx`,
    ]);

    // Server 403 error must fail loudly without triggering hydration retry
    calls.length = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ error: 'Role "Read-Only Viewer" does not have permission "exports:run".' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    await assert.rejects(
      () => api.downloadLogExport(demoLog.log_id, 'pdf', 'standard_payroll', 'fallback.pdf'),
      /exports:run/,
    );
    assert.equal(calls.length, 1, 'Non-404 error must not trigger hydration retry');
  } finally {
    globalThis.fetch = origFetch;
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = origWindow;
    }
    setClientActor('super_admin', 'Workspace Admin');
    clearRememberedLogs();
  }

  console.log('ALL SITELOG BRIDGE REGRESSION & ENTERPRISE TESTS PASSED');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
