import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SiteLogService } from './src/lib/service.ts';
import { SAMPLE_PAPER_LOG } from './src/lib/models.ts';
import type { PayType } from './src/lib/models.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const HOST = '0.0.0.0';

const service = new SiteLogService(true);
const app = express();
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'sitelog-bridge', version: '1.0.0' });
});

// Sample paper log (from original cli.py)
app.get('/api/sample-paper', (_req, res) => {
  res.json({ raw_text: SAMPLE_PAPER_LOG });
});

// Cost codes
app.get('/api/cost-codes', (_req, res) => {
  res.json({ cost_codes: service.listCostCodes() });
});

app.post('/api/cost-codes', (req, res) => {
  const code = String(req.body?.code ?? '').trim();
  const description = String(req.body?.description ?? '').trim();
  const phase = req.body?.phase ? String(req.body.phase).trim() : null;
  if (!code || !description) {
    res.status(400).json({ error: 'code and description are required' });
    return;
  }
  const cc = service.addCostCode(code, description, phase);
  res.status(201).json({ cost_code: cc, cost_codes: service.listCostCodes() });
});

// Workers
app.get('/api/workers', (_req, res) => {
  res.json({ workers: service.listWorkers() });
});

app.post('/api/workers', (req, res) => {
  const employee_id = String(req.body?.employee_id ?? '').trim();
  const name = String(req.body?.name ?? '').trim();
  const classification = req.body?.classification ? String(req.body.classification).trim() : null;
  const union = req.body?.union ? String(req.body.union).trim() : null;
  const default_rate =
    req.body?.default_rate !== undefined && req.body?.default_rate !== '' && req.body?.default_rate !== null
      ? Number(req.body.default_rate)
      : null;

  if (!employee_id || !name) {
    res.status(400).json({ error: 'employee_id and name are required' });
    return;
  }
  const worker = service.addWorker(employee_id, name, classification, union, default_rate);
  res.status(201).json({ worker, workers: service.listWorkers() });
});

// Daily Logs
app.get('/api/logs', (_req, res) => {
  const logs = service.listLogs().map((log) => ({
    ...log,
    validation_issues: service.validate(log.log_id),
  }));
  res.json({ logs });
});

app.get('/api/logs/:logId', (req, res) => {
  const log = service.getLog(req.params.logId);
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  res.json({ log, issues: service.validate(log.log_id) });
});

app.post('/api/logs', (req, res) => {
  const project_id = String(req.body?.project_id ?? '').trim();
  const project_name = String(req.body?.project_name ?? '').trim();
  if (!project_id || !project_name) {
    res.status(400).json({ error: 'project_id and project_name are required' });
    return;
  }
  const log = service.createLog({
    project_id,
    project_name,
    log_date: req.body?.log_date ? String(req.body.log_date) : undefined,
    superintendent: req.body?.superintendent ? String(req.body.superintendent) : '',
    weather: req.body?.weather ? String(req.body.weather) : '',
    temperature: req.body?.temperature ? String(req.body.temperature) : null,
    work_performed: req.body?.work_performed ? String(req.body.work_performed) : '',
    delays: req.body?.delays ? String(req.body.delays) : '',
    safety_notes: req.body?.safety_notes ? String(req.body.safety_notes) : '',
  });
  res.status(201).json({ log, issues: service.validate(log.log_id) });
});

app.post('/api/logs/ingest', (req, res) => {
  const raw_text = String(req.body?.raw_text ?? '').trim();
  if (!raw_text) {
    res.status(400).json({ error: 'raw_text is required' });
    return;
  }
  const project_id = String(req.body?.project_id || 'PRJ-2026-014').trim();
  const project_name = String(req.body?.project_name || 'Downtown Commercial Tower').trim();
  const log_date = req.body?.log_date ? String(req.body.log_date) : undefined;

  const log = service.ingestPaperText(raw_text, project_id, project_name, log_date);
  res.status(201).json({ log, issues: service.validate(log.log_id) });
});

app.patch('/api/logs/:logId', (req, res) => {
  const log = service.updateLogMeta(req.params.logId, {
    project_id: req.body?.project_id,
    project_name: req.body?.project_name,
    log_date: req.body?.log_date,
    weather: req.body?.weather,
    temperature: req.body?.temperature,
    superintendent: req.body?.superintendent,
    work_performed: req.body?.work_performed,
    delays: req.body?.delays,
    safety_notes: req.body?.safety_notes,
    site_conditions: req.body?.site_conditions,
    equipment: req.body?.equipment,
    materials_received: req.body?.materials_received,
    visitors: req.body?.visitors,
  });
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  res.json({ log, issues: service.validate(log.log_id) });
});

// Time Entries
app.post('/api/logs/:logId/entries', (req, res) => {
  const employee_id = String(req.body?.employee_id ?? '').trim();
  if (!employee_id) {
    res.status(400).json({ error: 'employee_id is required' });
    return;
  }
  const entry = service.addTimeEntry(req.params.logId, {
    employee_id,
    employee_name: req.body?.employee_name ? String(req.body.employee_name) : undefined,
    cost_code: String(req.body?.cost_code ?? '').trim(),
    hours_regular: Number(req.body?.hours_regular ?? 0),
    hours_ot: Number(req.body?.hours_ot ?? 0),
    hours_dt: Number(req.body?.hours_dt ?? 0),
    pay_type: (req.body?.pay_type || 'regular') as PayType,
    notes: String(req.body?.notes ?? ''),
    source: String(req.body?.source ?? 'manual'),
  });
  if (!entry) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  const log = service.getLog(req.params.logId)!;
  res.status(201).json({ entry, log, issues: service.validate(log.log_id) });
});

app.patch('/api/logs/:logId/entries/:entryId', (req, res) => {
  const entry = service.updateTimeEntry(req.params.logId, req.params.entryId, {
    employee_id: req.body?.employee_id,
    cost_code: req.body?.cost_code,
    hours_regular:
      req.body?.hours_regular !== undefined ? Number(req.body.hours_regular) : undefined,
    hours_ot: req.body?.hours_ot !== undefined ? Number(req.body.hours_ot) : undefined,
    hours_dt: req.body?.hours_dt !== undefined ? Number(req.body.hours_dt) : undefined,
    pay_type: req.body?.pay_type as PayType | undefined,
    notes: req.body?.notes,
  });
  if (!entry) {
    res.status(404).json({ error: 'Entry not found' });
    return;
  }
  const log = service.getLog(req.params.logId)!;
  res.json({ entry, log, issues: service.validate(log.log_id) });
});

app.delete('/api/logs/:logId/entries/:entryId', (req, res) => {
  const ok = service.deleteTimeEntry(req.params.logId, req.params.entryId);
  if (!ok) {
    res.status(404).json({ error: 'Entry not found' });
    return;
  }
  const log = service.getLog(req.params.logId)!;
  res.json({ ok: true, log, issues: service.validate(log.log_id) });
});

// Validation, Approval, Export
app.post('/api/logs/:logId/validate', (req, res) => {
  const log = service.getLog(req.params.logId);
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  const issues = service.validate(log.log_id);
  res.json({ valid: issues.length === 0, issues });
});

app.post('/api/logs/:logId/approve', (req, res) => {
  const approvedBy = String(req.body?.approved_by || 'Superintendent').trim();
  const log = service.approve(req.params.logId, approvedBy);
  if (!log) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  res.json({ log, issues: service.validate(log.log_id) });
});

app.get('/api/logs/:logId/export/preview', (req, res) => {
  const preview = service.previewExport(req.params.logId);
  if (!preview) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  res.json(preview);
});

app.post('/api/logs/:logId/export', (req, res) => {
  const exported = service.export(req.params.logId);
  if (!exported) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  res.json(exported);
});

app.get('/api/logs/:logId/export/:kind', (req, res) => {
  const preview = service.previewExport(req.params.logId);
  if (!preview) {
    res.status(404).json({ error: 'Daily log not found' });
    return;
  }
  const { bundle } = preview;
  const kind = req.params.kind;
  if (kind === 'payroll') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${bundle.filenames.payroll_csv}"`);
    res.send(bundle.payroll_csv);
    return;
  }
  if (kind === 'jobcost') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${bundle.filenames.jobcost_csv}"`);
    res.send(bundle.jobcost_csv);
    return;
  }
  if (kind === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${bundle.filenames.json}"`);
    res.send(bundle.json);
    return;
  }
  if (kind === 'summary') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${bundle.filenames.summary}"`);
    res.send(bundle.summary);
    return;
  }
  res.status(400).json({ error: 'Unknown export kind' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`SITELOG BRIDGE running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SITELOG BRIDGE server:', err);
  process.exit(1);
});
