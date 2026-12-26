import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  FilePlus2,
  HardHat,
  Layers,
  Plus,
  ScanText,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from './lib/api.ts';
import type { DailyLogWithIssues } from './lib/api.ts';
import type { CostCode, DailyLog, PayType, Worker } from './lib/models.ts';
import { simulateOcrFromPaperText } from './lib/ocrBridge.ts';
import type { ExportBundle } from './lib/exportEngine.ts';
import { ExportPanel } from './components/ExportPanel.tsx';

type NavView = 'logs' | 'ingest' | 'codes' | 'workers';

const STATUS_STYLE: Record<string, string> = {
  draft: 'border-[#3a4759] bg-[#162033] text-[#aab7c8]',
  submitted: 'border-[#315d91]/60 bg-[#315d91]/20 text-[#b7d3f2]',
  approved: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  exported: 'border-[#c8a96b]/60 bg-[#c8a96b]/15 text-[#e6cf99]',
};

export default function App() {
  const [view, setView] = useState<NavView>('logs');
  const [logs, setLogs] = useState<DailyLogWithIssues[]>([]);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<DailyLog | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [costCodes, setCostCodes] = useState<CostCode[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Add Time Entry state
  const [newEmpId, setNewEmpId] = useState('E001');
  const [newCostCode, setNewCostCode] = useState('03-100');
  const [newReg, setNewReg] = useState('8');
  const [newOt, setNewOt] = useState('0');
  const [newDt, setNewDt] = useState('0');
  const [newPayType, setNewPayType] = useState<PayType>('regular');
  const [newNotes, setNewNotes] = useState('');

  // Approval input
  const [approverName, setApproverName] = useState('James Rivera');

  // New blank log modal
  const [showNewLogModal, setShowNewLogModal] = useState(false);
  const [blankProjectId, setBlankProjectId] = useState('PRJ-2026-015');
  const [blankProjectName, setBlankProjectName] = useState('');
  const [blankDate, setBlankDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [blankSuper, setBlankSuper] = useState('James Rivera');
  const [blankWeather, setBlankWeather] = useState('Clear');

  // Paper ingest view state
  const [rawPaperText, setRawPaperText] = useState('');
  const [ingestProjectId, setIngestProjectId] = useState('PRJ-2026-014');
  const [ingestProjectName, setIngestProjectName] = useState('Downtown Commercial Tower');
  const [ingestDate, setIngestDate] = useState('2026-12-26');
  const [ingesting, setIngesting] = useState(false);

  // Export modal state
  const [exportBundle, setExportBundle] = useState<ExportBundle | null>(null);
  const [exportIssues, setExportIssues] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);

  // Cost codes add form
  const [ccCode, setCcCode] = useState('');
  const [ccDesc, setCcDesc] = useState('');
  const [ccPhase, setCcPhase] = useState('');

  // Worker add form
  const [wkId, setWkId] = useState('');
  const [wkName, setWkName] = useState('');
  const [wkClass, setWkClass] = useState('');

  const notify = useCallback((kind: 'success' | 'error', text: string) => {
    setBanner({ kind, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const loadAll = useCallback(async (preferredLogId?: string) => {
    try {
      const [logsRes, ccRes, wkRes] = await Promise.all([
        api.listLogs(),
        api.listCostCodes(),
        api.listWorkers(),
      ]);
      setLogs(logsRes.logs);
      setCostCodes(ccRes.cost_codes);
      setWorkers(wkRes.workers);

      const targetId =
        preferredLogId && logsRes.logs.some((l) => l.log_id === preferredLogId)
          ? preferredLogId
          : logsRes.logs[0]?.log_id ?? null;

      setSelectedLogId(targetId);
      if (targetId) {
        const detail = await api.getLog(targetId);
        setSelectedLog(detail.log);
        setIssues(detail.issues);
        if (detail.log.superintendent) {
          setApproverName(detail.log.superintendent);
        }
      } else {
        setSelectedLog(null);
        setIssues([]);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
    api.getSamplePaper()
      .then((res) => setRawPaperText(res.raw_text))
      .catch(() => {});
  }, [loadAll]);

  const handleSelectLog = async (logId: string) => {
    setSelectedLogId(logId);
    try {
      const detail = await api.getLog(logId);
      setSelectedLog(detail.log);
      setIssues(detail.issues);
      if (detail.log.superintendent) setApproverName(detail.log.superintendent);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load log');
    }
  };

  const syncLogState = (log: DailyLog, nextIssues: string[]) => {
    setSelectedLog(log);
    setIssues(nextIssues);
    setLogs((prev) =>
      prev.map((l) =>
        l.log_id === log.log_id ? { ...log, validation_issues: nextIssues } : l,
      ),
    );
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLog) return;
    try {
      const res = await api.addEntry(selectedLog.log_id, {
        employee_id: newEmpId,
        cost_code: newCostCode,
        hours_regular: Number(newReg || 0),
        hours_ot: Number(newOt || 0),
        hours_dt: Number(newDt || 0),
        pay_type: newPayType,
        notes: newNotes.trim(),
      });
      syncLogState(res.log, res.issues);
      setNewNotes('');
      notify('success', `Added entry for ${res.entry.employee_name}`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not add entry');
    }
  };

  const handleUpdateEntry = async (
    entryId: string,
    patch: Parameters<typeof api.updateEntry>[2],
  ) => {
    if (!selectedLog) return;
    try {
      const res = await api.updateEntry(selectedLog.log_id, entryId, patch);
      syncLogState(res.log, res.issues);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update entry');
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!selectedLog) return;
    try {
      const res = await api.deleteEntry(selectedLog.log_id, entryId);
      syncLogState(res.log, res.issues);
      notify('success', 'Entry removed');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not remove entry');
    }
  };

  const handleMetaBlur = async (
    field: 'work_performed' | 'delays' | 'safety_notes' | 'weather' | 'temperature' | 'superintendent',
    value: string,
  ) => {
    if (!selectedLog) return;
    try {
      const res = await api.updateLog(selectedLog.log_id, { [field]: value });
      syncLogState(res.log, res.issues);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update log');
    }
  };

  const handleValidate = async () => {
    if (!selectedLog) return;
    try {
      const res = await api.validateLog(selectedLog.log_id);
      setIssues(res.issues);
      if (res.valid) {
        notify('success', 'All entries valid for payroll export.');
      } else {
        notify('error', `Found ${res.issues.length} validation issue(s).`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Validation failed');
    }
  };

  const handleApprove = async () => {
    if (!selectedLog) return;
    try {
      const res = await api.approveLog(selectedLog.log_id, approverName.trim() || 'Superintendent');
      syncLogState(res.log, res.issues);
      notify('success', `Approved as ${approverName.trim() || 'Superintendent'}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Approval failed');
    }
  };

  const handleOpenExport = async () => {
    if (!selectedLog) return;
    try {
      const res = await api.previewExport(selectedLog.log_id);
      setExportBundle(res.bundle);
      setExportIssues(res.issues);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not generate export preview');
    }
  };

  const handleMarkExported = async () => {
    if (!selectedLog) return;
    setExporting(true);
    try {
      const res = await api.exportLog(selectedLog.log_id);
      syncLogState(res.log, res.issues);
      setExportBundle(res.bundle);
      setExportIssues(res.issues);
      notify('success', 'Daily log finalized and marked exported.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleCreateBlankLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blankProjectId.trim() || !blankProjectName.trim()) {
      notify('error', 'Project ID and Project Name are required.');
      return;
    }
    try {
      const res = await api.createLog({
        project_id: blankProjectId.trim(),
        project_name: blankProjectName.trim(),
        log_date: blankDate,
        superintendent: blankSuper.trim(),
        weather: blankWeather.trim(),
      });
      setShowNewLogModal(false);
      setBlankProjectName('');
      await loadAll(res.log.log_id);
      notify('success', `Created daily log ${res.log.log_id}`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create log');
    }
  };

  const liveOcrPreview = useMemo(() => {
    if (!rawPaperText.trim()) return null;
    return simulateOcrFromPaperText(rawPaperText, workers);
  }, [rawPaperText, workers]);

  const handleIngestPaper = async () => {
    if (!rawPaperText.trim()) {
      notify('error', 'Paste OCR / paper log text first.');
      return;
    }
    setIngesting(true);
    try {
      const res = await api.ingestPaper({
        raw_text: rawPaperText,
        project_id: ingestProjectId.trim() || 'PRJ-001',
        project_name: ingestProjectName.trim() || 'Demo Commercial Tower',
        log_date: ingestDate,
      });
      await loadAll(res.log.log_id);
      setView('logs');
      notify('success', `Ingested ${res.log.entries.length} crew entries from paper text.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to ingest paper log');
    } finally {
      setIngesting(false);
    }
  };

  const handleAddCostCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ccCode.trim() || !ccDesc.trim()) return;
    try {
      const res = await api.addCostCode({
        code: ccCode.trim(),
        description: ccDesc.trim(),
        phase: ccPhase.trim() || undefined,
      });
      setCostCodes(res.cost_codes);
      setCcCode('');
      setCcDesc('');
      setCcPhase('');
      notify('success', `Cost code ${res.cost_code.code} added.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add cost code');
    }
  };

  const handleAddWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wkId.trim() || !wkName.trim()) return;
    try {
      const res = await api.addWorker({
        employee_id: wkId.trim(),
        name: wkName.trim(),
        classification: wkClass.trim() || undefined,
      });
      setWorkers(res.workers);
      setWkId('');
      setWkName('');
      setWkClass('');
      notify('success', `Added worker ${res.worker.name}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add worker');
    }
  };

  const totalReg = selectedLog
    ? selectedLog.entries.reduce((s, e) => s + e.hours_regular, 0)
    : 0;
  const totalOt = selectedLog
    ? selectedLog.entries.reduce((s, e) => s + e.hours_ot, 0)
    : 0;

  return (
    <div className="min-h-screen bg-[#030509] text-[#f4f3ef]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#252f3d] bg-[#080f1d]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c8a96b]/50 bg-[#0d1526] text-[#c8a96b]">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-baseline gap-2.5">
                <h1 className="font-display text-lg font-semibold tracking-[0.12em] text-[#f4f3ef]">
                  SITELOG BRIDGE
                </h1>
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#c8a96b]">
                  Cloud Dynasty
                </span>
              </div>
              <p className="text-[11px] text-[#929cab]">
                Paper-to-Digital Same-Day Field Reporting · Beyond Boundaries. Beyond Time.
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'logs', label: 'Daily Logs', icon: ClipboardList },
                { id: 'ingest', label: 'Ingest Paper', icon: ScanText },
                { id: 'codes', label: 'Cost Codes', icon: Layers },
                { id: 'workers', label: 'Crew', icon: HardHat },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-[#c8a96b] bg-[#c8a96b]/15 text-[#f4f3ef]'
                      : 'border-transparent text-[#aab7c8] hover:border-[#252f3d] hover:bg-[#0d1526] hover:text-[#f4f3ef]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#c8a96b]' : ''}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Inline notification */}
      {banner && (
        <div className="mx-auto max-w-[1440px] px-5 pt-4">
          <div
            className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs font-medium ${
              banner.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {banner.kind === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-400" />
              )}
              {banner.text}
            </span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-[#aab7c8] hover:text-[#f4f3ef]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="mx-auto max-w-[1440px] px-5 py-6">
        {loading ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-[#252f3d] bg-[#080f1d] text-sm text-[#929cab]">
            Loading SITELOG BRIDGE workspace...
          </div>
        ) : view === 'logs' ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Sidebar: Logs list */}
            <aside className="space-y-3 lg:col-span-3">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#aab7c8]">
                  Field Logs ({logs.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setShowNewLogModal(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#c8a96b]/60 bg-[#c8a96b]/10 px-2.5 py-1 text-xs font-medium text-[#e6cf99] transition hover:bg-[#c8a96b]/20"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Log
                </button>
              </div>

              <div className="space-y-2">
                {logs.map((log) => {
                  const active = log.log_id === selectedLogId;
                  const issueCount = log.validation_issues?.length ?? 0;
                  return (
                    <button
                      key={log.log_id}
                      type="button"
                      onClick={() => handleSelectLog(log.log_id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition ${
                        active
                          ? 'border-[#c8a96b] bg-[#0d1526] shadow-lg shadow-black/30'
                          : 'border-[#252f3d] bg-[#080f1d] hover:border-[#3a4759]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#c8a96b]">
                          {log.project_id}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                            STATUS_STYLE[log.status] || STATUS_STYLE.draft
                          }`}
                        >
                          {log.status}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-[#f4f3ef]">
                        {log.project_name}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-[#929cab]">
                        <span>{log.log_date}</span>
                        <span className="font-mono text-[#d9e0e8]">
                          {log.total_crew_hours.toFixed(1)}h · {log.entries.length} crew
                        </span>
                      </div>
                      {issueCount > 0 && (
                        <div className="mt-2 flex items-center gap-1 text-[11px] text-amber-300">
                          <AlertTriangle className="h-3 w-3" />
                          {issueCount} validation issue{issueCount > 1 ? 's' : ''}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setView('ingest')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#315d91]/70 bg-[#080f1d] px-4 py-3 text-xs font-medium text-[#b7d3f2] transition hover:border-[#c8a96b]/60 hover:text-[#f4f3ef]"
              >
                <ScanText className="h-4 w-4 text-[#c8a96b]" />
                Ingest Paper / OCR Text
              </button>
            </aside>

            {/* Active Log Workspace */}
            <section className="space-y-5 lg:col-span-9">
              {!selectedLog ? (
                <div className="rounded-xl border border-[#252f3d] bg-[#080f1d] p-10 text-center">
                  <p className="text-sm text-[#aab7c8]">Select or create a daily log to begin.</p>
                </div>
              ) : (
                <>
                  {/* Header Card */}
                  <div className="rounded-xl border border-[#252f3d] bg-[#080f1d] p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#252f3d] pb-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-xs text-[#c8a96b]">
                            {selectedLog.project_id}
                          </span>
                          <span className="text-[#252f3d]">·</span>
                          <span className="font-mono text-xs text-[#929cab]">
                            Log #{selectedLog.log_id}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${
                              STATUS_STYLE[selectedLog.status] || STATUS_STYLE.draft
                            }`}
                          >
                            {selectedLog.status}
                          </span>
                          <span className="rounded border border-[#252f3d] bg-[#0d1526] px-2 py-0.5 font-mono text-[10px] text-[#929cab]">
                            source: {selectedLog.source}
                          </span>
                        </div>
                        <h2 className="mt-1.5 text-xl font-semibold text-[#f4f3ef]">
                          {selectedLog.project_name}
                        </h2>
                      </div>

                      <div className="grid grid-cols-3 gap-4 rounded-lg border border-[#252f3d] bg-[#030509]/70 px-4 py-2.5 text-right">
                        <div>
                          <p className="font-mono text-[10px] uppercase text-[#929cab]">Regular</p>
                          <p className="font-mono text-base font-semibold text-[#f4f3ef]">
                            {totalReg.toFixed(1)}h
                          </p>
                        </div>
                        <div>
                          <p className="font-mono text-[10px] uppercase text-[#929cab]">OT</p>
                          <p className="font-mono text-base font-semibold text-[#c8a96b]">
                            {totalOt.toFixed(1)}h
                          </p>
                        </div>
                        <div>
                          <p className="font-mono text-[10px] uppercase text-[#929cab]">Total</p>
                          <p className="font-mono text-base font-semibold text-[#d9e0e8]">
                            {selectedLog.total_crew_hours.toFixed(1)}h
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Metadata Grid */}
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#929cab]">
                          Log Date
                        </label>
                        <input
                          type="date"
                          value={selectedLog.log_date}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSelectedLog({ ...selectedLog, log_date: val });
                          }}
                          onBlur={(e) =>
                            api
                              .updateLog(selectedLog.log_id, { log_date: e.target.value })
                              .then((res) => syncLogState(res.log, res.issues))
                          }
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#929cab]">
                          Superintendent
                        </label>
                        <input
                          type="text"
                          value={selectedLog.superintendent}
                          onChange={(e) =>
                            setSelectedLog({ ...selectedLog, superintendent: e.target.value })
                          }
                          onBlur={(e) => handleMetaBlur('superintendent', e.target.value)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#929cab]">
                          Weather
                        </label>
                        <input
                          type="text"
                          value={selectedLog.weather}
                          onChange={(e) =>
                            setSelectedLog({ ...selectedLog, weather: e.target.value })
                          }
                          onBlur={(e) => handleMetaBlur('weather', e.target.value)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#929cab]">
                          Temp
                        </label>
                        <input
                          type="text"
                          value={selectedLog.temperature ?? ''}
                          placeholder="e.g. 62F"
                          onChange={(e) =>
                            setSelectedLog({ ...selectedLog, temperature: e.target.value })
                          }
                          onBlur={(e) => handleMetaBlur('temperature', e.target.value)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Site Notes */}
                    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#929cab]">
                          Work Performed
                        </label>
                        <textarea
                          rows={2}
                          value={selectedLog.work_performed}
                          onChange={(e) =>
                            setSelectedLog({ ...selectedLog, work_performed: e.target.value })
                          }
                          onBlur={(e) => handleMetaBlur('work_performed', e.target.value)}
                          className="w-full resize-none rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-2 text-xs text-[#d9e0e8] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#929cab]">
                          Delays / Issues
                        </label>
                        <textarea
                          rows={2}
                          value={selectedLog.delays}
                          onChange={(e) =>
                            setSelectedLog({ ...selectedLog, delays: e.target.value })
                          }
                          onBlur={(e) => handleMetaBlur('delays', e.target.value)}
                          className="w-full resize-none rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-2 text-xs text-[#d9e0e8] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#929cab]">
                          Safety Notes
                        </label>
                        <textarea
                          rows={2}
                          value={selectedLog.safety_notes}
                          onChange={(e) =>
                            setSelectedLog({ ...selectedLog, safety_notes: e.target.value })
                          }
                          onBlur={(e) => handleMetaBlur('safety_notes', e.target.value)}
                          className="w-full resize-none rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-2 text-xs text-[#d9e0e8] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Validation Banner */}
                  {issues.length > 0 ? (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-100">
                      <div className="flex items-center gap-2 font-semibold text-amber-300">
                        <AlertTriangle className="h-4 w-4" />
                        Validation Warnings ({issues.length}) — Cost codes mandatory before payroll export
                      </div>
                      <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-amber-100/85">
                        {issues.map((issue, idx) => (
                          <li key={idx}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
                      <span className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        All {selectedLog.entries.length} time entries pass payroll &amp; cost-code validation.
                      </span>
                      <span className="font-mono text-[11px] text-emerald-300/80">
                        Ready for same-day export
                      </span>
                    </div>
                  )}

                  {/* Time Entries Table */}
                  <div className="overflow-hidden rounded-xl border border-[#252f3d] bg-[#080f1d]">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252f3d] px-5 py-3.5">
                      <h3 className="text-sm font-semibold text-[#f4f3ef]">
                        Crew Time Entries ({selectedLog.entries.length})
                      </h3>
                      <span className="text-[11px] text-[#929cab]">
                        Edit cost codes or hours inline to resolve validation warnings
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#252f3d] bg-[#0d1526]/70 font-mono text-[10px] uppercase tracking-wider text-[#aab7c8]">
                            <th className="px-4 py-2.5">Worker</th>
                            <th className="px-4 py-2.5">Role</th>
                            <th className="px-4 py-2.5">Cost Code</th>
                            <th className="px-3 py-2.5 text-right">Reg</th>
                            <th className="px-3 py-2.5 text-right">OT</th>
                            <th className="px-3 py-2.5 text-right">DT</th>
                            <th className="px-3 py-2.5 text-right">Total</th>
                            <th className="px-4 py-2.5">Approved By</th>
                            <th className="px-3 py-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#252f3d]/70">
                          {selectedLog.entries.length === 0 ? (
                            <tr>
                              <td
                                colSpan={9}
                                className="px-4 py-8 text-center text-xs text-[#929cab]"
                              >
                                No time entries yet. Add a crew member below.
                              </td>
                            </tr>
                          ) : (
                            selectedLog.entries.map((entry) => (
                              <tr
                                key={entry.entry_id}
                                className="transition hover:bg-[#0d1526]/50"
                              >
                                <td className="px-4 py-2.5">
                                  <div className="font-medium text-[#f4f3ef]">
                                    {entry.employee_name}
                                  </div>
                                  <div className="font-mono text-[10px] text-[#929cab]">
                                    {entry.employee_id}
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-[#aab7c8]">
                                  {entry.classification || '—'}
                                </td>
                                <td className="px-4 py-2.5">
                                  <select
                                    value={entry.cost_code}
                                    onChange={(e) =>
                                      handleUpdateEntry(entry.entry_id, {
                                        cost_code: e.target.value,
                                      })
                                    }
                                    className={`rounded-md border bg-[#030509] px-2 py-1 font-mono text-[11px] focus:border-[#c8a96b] focus:outline-none ${
                                      entry.cost_code
                                        ? 'border-[#252f3d] text-[#d9e0e8]'
                                        : 'border-amber-500/70 text-amber-300'
                                    }`}
                                  >
                                    <option value="">-- Select --</option>
                                    {costCodes.map((cc) => (
                                      <option key={cc.code} value={cc.code}>
                                        {cc.code} — {cc.description}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    max="24"
                                    value={entry.hours_regular}
                                    onChange={(e) =>
                                      handleUpdateEntry(entry.entry_id, {
                                        hours_regular: Number(e.target.value),
                                      })
                                    }
                                    className="w-16 rounded-md border border-[#252f3d] bg-[#030509] px-2 py-1 text-right font-mono text-[11px] text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                                  />
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    max="16"
                                    value={entry.hours_ot}
                                    onChange={(e) =>
                                      handleUpdateEntry(entry.entry_id, {
                                        hours_ot: Number(e.target.value),
                                      })
                                    }
                                    className="w-16 rounded-md border border-[#252f3d] bg-[#030509] px-2 py-1 text-right font-mono text-[11px] text-[#c8a96b] focus:border-[#c8a96b] focus:outline-none"
                                  />
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    max="16"
                                    value={entry.hours_dt}
                                    onChange={(e) =>
                                      handleUpdateEntry(entry.entry_id, {
                                        hours_dt: Number(e.target.value),
                                      })
                                    }
                                    className="w-16 rounded-md border border-[#252f3d] bg-[#030509] px-2 py-1 text-right font-mono text-[11px] text-[#d9e0e8] focus:border-[#c8a96b] focus:outline-none"
                                  />
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#f4f3ef]">
                                  {entry.total_hours.toFixed(1)}h
                                </td>
                                <td className="px-4 py-2.5 text-[#aab7c8]">
                                  {entry.approved_by || '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEntry(entry.entry_id)}
                                    className="rounded p-1 text-[#929cab] transition hover:bg-red-500/15 hover:text-red-300"
                                    aria-label={`Remove ${entry.employee_name}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Add Time Entry Form */}
                    <form
                      onSubmit={handleAddEntry}
                      className="grid grid-cols-1 gap-2.5 border-t border-[#252f3d] bg-[#0d1526]/40 p-4 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="sm:col-span-3">
                        <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                          Worker
                        </label>
                        <select
                          value={newEmpId}
                          onChange={(e) => setNewEmpId(e.target.value)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-2.5 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        >
                          {workers.map((w) => (
                            <option key={w.employee_id} value={w.employee_id}>
                              {w.employee_id} · {w.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                          Cost Code
                        </label>
                        <select
                          value={newCostCode}
                          onChange={(e) => setNewCostCode(e.target.value)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-2.5 py-1.5 font-mono text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        >
                          {costCodes.map((cc) => (
                            <option key={cc.code} value={cc.code}>
                              {cc.code} — {cc.description}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-1">
                        <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                          Reg
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={newReg}
                          onChange={(e) => setNewReg(e.target.value)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-2 py-1.5 font-mono text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                          OT
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={newOt}
                          onChange={(e) => setNewOt(e.target.value)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-2 py-1.5 font-mono text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                          DT
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={newDt}
                          onChange={(e) => setNewDt(e.target.value)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-2 py-1.5 font-mono text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                          Pay
                        </label>
                        <select
                          value={newPayType}
                          onChange={(e) => setNewPayType(e.target.value as PayType)}
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-1.5 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                        >
                          <option value="regular">reg</option>
                          <option value="overtime">ot</option>
                          <option value="doubletime">dt</option>
                          <option value="prevailing">prev</option>
                          <option value="travel">trv</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="submit"
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#c8a96b]/60 bg-[#c8a96b]/15 px-3 py-1.5 text-xs font-semibold text-[#f4f3ef] transition hover:bg-[#c8a96b]/25"
                        >
                          <Plus className="h-3.5 w-3.5 text-[#c8a96b]" />
                          Add Entry
                        </button>
                      </div>
                      <div className="sm:col-span-12">
                        <input
                          type="text"
                          value={newNotes}
                          onChange={(e) => setNewNotes(e.target.value)}
                          placeholder="Optional entry note (area, task, or equipment)"
                          className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#d9e0e8] placeholder:text-[#929cab]/60 focus:border-[#c8a96b] focus:outline-none"
                        />
                      </div>
                    </form>
                  </div>

                  {/* Workflow Actions Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#252f3d] bg-[#080f1d] p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="font-mono text-[10px] uppercase tracking-wider text-[#929cab]">
                        Approve as:
                      </label>
                      <input
                        type="text"
                        value={approverName}
                        onChange={(e) => setApproverName(e.target.value)}
                        className="w-44 rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleValidate}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#252f3d] bg-[#0d1526] px-3.5 py-2 text-xs font-medium text-[#d9e0e8] transition hover:border-[#315d91]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#315d91]" />
                        Validate
                      </button>
                      <button
                        type="button"
                        onClick={handleApprove}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                        Approve Log
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenExport}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#c8a96b] px-4 py-2 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export Same-Day Bundle
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        ) : view === 'ingest' ? (
          /* Paper / OCR Ingest View */
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-4 rounded-xl border border-[#252f3d] bg-[#080f1d] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#c8a96b]">
                    Paper → Digital Bridge
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-[#f4f3ef]">
                    Paste OCR / Paper Daily Log Text
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.getSamplePaper();
                    setRawPaperText(res.raw_text);
                    setIngestProjectId('PRJ-2026-014');
                    setIngestProjectName('Downtown Commercial Tower');
                    setIngestDate('2026-12-26');
                  }}
                  className="rounded-lg border border-[#252f3d] bg-[#0d1526] px-3 py-1.5 text-xs text-[#d9e0e8] transition hover:border-[#c8a96b]/60"
                >
                  Load Sample Log
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Project ID
                  </label>
                  <input
                    type="text"
                    value={ingestProjectId}
                    onChange={(e) => setIngestProjectId(e.target.value)}
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 font-mono text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Project Name
                  </label>
                  <input
                    type="text"
                    value={ingestProjectName}
                    onChange={(e) => setIngestProjectName(e.target.value)}
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                  Fallback Date (if not detected in text)
                </label>
                <input
                  type="date"
                  value={ingestDate}
                  onChange={(e) => setIngestDate(e.target.value)}
                  className="rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                  Raw Paper / OCR Text
                </label>
                <textarea
                  rows={14}
                  value={rawPaperText}
                  onChange={(e) => setRawPaperText(e.target.value)}
                  placeholder="Paste handwritten/printed daily site log text..."
                  className="w-full rounded-lg border border-[#252f3d] bg-[#030509] p-3.5 font-mono text-xs leading-relaxed text-[#d9e0e8] focus:border-[#c8a96b] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleIngestPaper}
                disabled={ingesting || !rawPaperText.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#c8a96b] px-4 py-2.5 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85] disabled:opacity-60"
              >
                <ScanText className="h-4 w-4" />
                {ingesting ? 'Extracting & Creating Log...' : 'Ingest Paper Log & Validate'}
              </button>
            </div>

            {/* Live Structured Extraction Preview */}
            <div className="space-y-4 rounded-xl border border-[#252f3d] bg-[#080f1d] p-5">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#aab7c8]">
                  Live Heuristic Parser Preview
                </p>
                <h2 className="mt-0.5 text-lg font-semibold text-[#f4f3ef]">
                  Extracted Fields
                </h2>
              </div>

              {!liveOcrPreview ? (
                <p className="text-xs text-[#929cab]">
                  Paste daily log text on the left to inspect parsed fields and crew rows.
                </p>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#252f3d] bg-[#030509] p-3.5">
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#929cab]">
                        Detected Date
                      </span>
                      <span className="text-[#f4f3ef]">{liveOcrPreview.date || '—'}</span>
                    </div>
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#929cab]">
                        Weather / Temp
                      </span>
                      <span className="text-[#f4f3ef]">
                        {liveOcrPreview.weather || '—'} {liveOcrPreview.temperature || ''}
                      </span>
                    </div>
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#929cab]">
                        Superintendent
                      </span>
                      <span className="text-[#f4f3ef]">{liveOcrPreview.superintendent || '—'}</span>
                    </div>
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#929cab]">
                        Detected Project
                      </span>
                      <span className="text-[#f4f3ef]">{liveOcrPreview.project || '—'}</span>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-lg border border-[#252f3d] bg-[#030509] p-3.5">
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#929cab]">
                        Work Performed
                      </span>
                      <p className="mt-0.5 text-[#d9e0e8]">
                        {liveOcrPreview.work_performed || '(none detected)'}
                      </p>
                    </div>
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#929cab]">
                        Delays
                      </span>
                      <p className="mt-0.5 text-[#d9e0e8]">
                        {liveOcrPreview.delays || '(none detected)'}
                      </p>
                    </div>
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#929cab]">
                        Safety Notes
                      </span>
                      <p className="mt-0.5 text-[#d9e0e8]">
                        {liveOcrPreview.safety_notes || '(none detected)'}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[#aab7c8]">
                      Matched Crew Hours ({liveOcrPreview.entries.length})
                    </p>
                    <div className="overflow-hidden rounded-lg border border-[#252f3d]">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#0d1526] font-mono text-[10px] uppercase text-[#aab7c8]">
                          <tr>
                            <th className="px-3 py-2">Worker</th>
                            <th className="px-3 py-2">Cost Code</th>
                            <th className="px-3 py-2 text-right">Reg</th>
                            <th className="px-3 py-2 text-right">OT</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#252f3d]/70 bg-[#030509]">
                          {liveOcrPreview.entries.map((ent, idx) => (
                            <tr key={idx}>
                              <td className="px-3 py-2 text-[#f4f3ef]">{ent.name}</td>
                              <td className="px-3 py-2 font-mono text-[#c8a96b]">
                                {ent.cost_code || <span className="text-amber-400">missing</span>}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-[#d9e0e8]">
                                {ent.hours_regular.toFixed(1)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-[#c8a96b]">
                                {ent.hours_ot.toFixed(1)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : view === 'codes' ? (
          /* Cost Codes View */
          <div className="space-y-5">
            <div className="rounded-xl border border-[#252f3d] bg-[#080f1d] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#c8a96b]">
                    CSI-Inspired Reference Set
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-[#f4f3ef]">
                    Cost Codes ({costCodes.length})
                  </h2>
                </div>
              </div>

              <form
                onSubmit={handleAddCostCode}
                className="mt-4 grid grid-cols-1 gap-3 border-t border-[#252f3d] pt-4 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Code
                  </label>
                  <input
                    type="text"
                    value={ccCode}
                    onChange={(e) => setCcCode(e.target.value)}
                    placeholder="e.g. 09-600"
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 font-mono text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Description
                  </label>
                  <input
                    type="text"
                    value={ccDesc}
                    onChange={(e) => setCcDesc(e.target.value)}
                    placeholder="e.g. Flooring"
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Phase (optional)
                  </label>
                  <input
                    type="text"
                    value={ccPhase}
                    onChange={(e) => setCcPhase(e.target.value)}
                    placeholder="e.g. Finishes"
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Code
                  </button>
                </div>
              </form>
            </div>

            <div className="overflow-hidden rounded-xl border border-[#252f3d] bg-[#080f1d]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#252f3d] bg-[#0d1526] font-mono text-[10px] uppercase tracking-wider text-[#aab7c8]">
                  <tr>
                    <th className="px-5 py-3">Cost Code</th>
                    <th className="px-5 py-3">Description</th>
                    <th className="px-5 py-3">Phase</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252f3d]/70">
                  {costCodes.map((cc) => (
                    <tr key={cc.code} className="hover:bg-[#0d1526]/40">
                      <td className="px-5 py-2.5 font-mono font-semibold text-[#c8a96b]">
                        {cc.code}
                      </td>
                      <td className="px-5 py-2.5 text-[#f4f3ef]">{cc.description}</td>
                      <td className="px-5 py-2.5 text-[#929cab]">{cc.phase || '—'}</td>
                      <td className="px-5 py-2.5">
                        <span className="font-mono text-[10px] uppercase text-emerald-300">
                          {cc.active ? 'active' : 'inactive'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* Workers View */
          <div className="space-y-5">
            <div className="rounded-xl border border-[#252f3d] bg-[#080f1d] p-5">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#c8a96b]">
                  Known Field Roster
                </p>
                <h2 className="mt-0.5 text-lg font-semibold text-[#f4f3ef]">
                  Crew Workers ({workers.length})
                </h2>
              </div>

              <form
                onSubmit={handleAddWorker}
                className="mt-4 grid grid-cols-1 gap-3 border-t border-[#252f3d] pt-4 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Employee ID
                  </label>
                  <input
                    type="text"
                    value={wkId}
                    onChange={(e) => setWkId(e.target.value)}
                    placeholder="E006"
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 font-mono text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={wkName}
                    onChange={(e) => setWkName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Classification
                  </label>
                  <input
                    type="text"
                    value={wkClass}
                    onChange={(e) => setWkClass(e.target.value)}
                    placeholder="Ironworker"
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-1.5 text-xs text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Worker
                  </button>
                </div>
              </form>
            </div>

            <div className="overflow-hidden rounded-xl border border-[#252f3d] bg-[#080f1d]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#252f3d] bg-[#0d1526] font-mono text-[10px] uppercase tracking-wider text-[#aab7c8]">
                  <tr>
                    <th className="px-5 py-3">Employee ID</th>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Classification</th>
                    <th className="px-5 py-3">Union</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252f3d]/70">
                  {workers.map((w) => (
                    <tr key={w.employee_id} className="hover:bg-[#0d1526]/40">
                      <td className="px-5 py-2.5 font-mono font-semibold text-[#c8a96b]">
                        {w.employee_id}
                      </td>
                      <td className="px-5 py-2.5 text-[#f4f3ef]">{w.name}</td>
                      <td className="px-5 py-2.5 text-[#d9e0e8]">{w.classification || '—'}</td>
                      <td className="px-5 py-2.5 text-[#929cab]">{w.union || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* New Blank Log Modal */}
      {showNewLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030509]/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateBlankLog}
            className="w-full max-w-md space-y-4 rounded-xl border border-[#252f3d] bg-[#080f1d] p-6 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-[#c8a96b]">
              <FilePlus2 className="h-4 w-4" />
              <h2 className="text-base font-semibold text-[#f4f3ef]">Create Daily Site Log</h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                  Project ID
                </label>
                <input
                  type="text"
                  required
                  value={blankProjectId}
                  onChange={(e) => setBlankProjectId(e.target.value)}
                  className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-2 font-mono text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                  Project Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Westside Clinic Expansion"
                  value={blankProjectName}
                  onChange={(e) => setBlankProjectName(e.target.value)}
                  className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-2 text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Date
                  </label>
                  <input
                    type="date"
                    value={blankDate}
                    onChange={(e) => setBlankDate(e.target.value)}
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-2 text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                    Weather
                  </label>
                  <input
                    type="text"
                    value={blankWeather}
                    onChange={(e) => setBlankWeather(e.target.value)}
                    className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-2 text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-[#929cab]">
                  Superintendent
                </label>
                <input
                  type="text"
                  value={blankSuper}
                  onChange={(e) => setBlankSuper(e.target.value)}
                  className="w-full rounded-lg border border-[#252f3d] bg-[#030509] px-3 py-2 text-[#f4f3ef] focus:border-[#c8a96b] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewLogModal(false)}
                className="rounded-lg border border-[#252f3d] px-4 py-2 text-xs text-[#aab7c8] hover:text-[#f4f3ef]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#c8a96b] px-4 py-2 text-xs font-semibold text-[#030509] hover:bg-[#d9be85]"
              >
                Create Log
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Export Bundle Modal */}
      {exportBundle && selectedLog && (
        <ExportPanel
          logId={selectedLog.log_id}
          bundle={exportBundle}
          issues={exportIssues}
          onClose={() => setExportBundle(null)}
          onMarkExported={handleMarkExported}
          exporting={exporting}
          exported={selectedLog.status === 'exported'}
        />
      )}
    </div>
  );
}
