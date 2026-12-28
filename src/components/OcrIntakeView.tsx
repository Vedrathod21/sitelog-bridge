import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Database, FileUp, RefreshCw, ScanText, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { OcrDocumentRecord, Project, Worker } from '../lib/models.ts';
import { simulateOcrFromPaperText } from '../lib/ocrBridge.ts';
import {
  blobToBase64,
  enqueueOfflineMedia,
  formatBytes,
  listOfflineMedia,
  removeOfflineMedia,
  updateOfflineMediaError,
} from '../lib/offlineMediaQueue.ts';
import type { OfflineMediaUpload } from '../lib/offlineMediaQueue.ts';

interface OcrIntakeViewProps {
  projects: Project[];
  workers: Worker[];
  aiConfigured: boolean;
  onLogCreated: (logId: string, msg: string) => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

export function OcrIntakeView({
  projects,
  workers,
  aiConfigured,
  onLogCreated,
  onNotify,
}: OcrIntakeViewProps) {
  const [mode, setMode] = useState<'document' | 'text'>(aiConfigured ? 'document' : 'text');
  const [projectId, setProjectId] = useState(projects[0]?.project_id || 'PRJ-2026-014');
  const [projectName, setProjectName] = useState(projects[0]?.project_name || 'Downtown Commercial Tower');
  const [fallbackDate, setFallbackDate] = useState('2026-12-26');

  // Document AI OCR state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<OcrDocumentRecord[]>([]);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [queuedMedia, setQueuedMedia] = useState<OfflineMediaUpload[]>([]);
  const [syncingMedia, setSyncingMedia] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Heuristic raw text state
  const [rawText, setRawText] = useState('');
  const [ingesting, setIngesting] = useState(false);

  const reloadMediaQueue = useCallback(async () => {
    setQueuedMedia(await listOfflineMedia());
  }, []);

  useEffect(() => {
    api.getSamplePaper().then((r) => setRawText(r.raw_text)).catch(() => {});
    api.listOcrDocuments().then((r) => setDocuments(r.documents)).catch(() => {});
    reloadMediaQueue();
  }, [reloadMediaQueue]);

  const livePreview = useMemo(() => {
    if (!rawText.trim()) return null;
    return simulateOcrFromPaperText(rawText, workers);
  }, [rawText, workers]);

  const handleProjectPick = (id: string) => {
    setProjectId(id);
    const p = projects.find((x) => x.project_id === id);
    if (p) setProjectName(p.project_name);
  };

  const handleQueueOffline = async (fileToQueue: File, reason?: string) => {
    try {
      await enqueueOfflineMedia({
        file: fileToQueue,
        project_id: projectId.trim() || 'PRJ-001',
        project_name: projectName.trim() || 'Site Project',
        log_date: fallbackDate,
        last_error: reason ?? null,
      });
      await reloadMediaQueue();
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify('success', `Saved "${fileToQueue.name}" binary file in IndexedDB offline queue.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not store file in IndexedDB.';
      setOcrError(msg);
      onNotify('error', msg);
    }
  };

  const handleSyncMediaQueue = useCallback(async () => {
    const items = await listOfflineMedia();
    if (items.length === 0 || syncingMedia) return;
    setSyncingMedia(true);
    let uploaded = 0;
    for (const item of items) {
      try {
        const base64Data = await blobToBase64(item.blob);
        const res = await api.extractOcrDocument({
          base64_data: base64Data,
          mime_type: item.mime_type,
          filename: item.filename,
          project_id: item.project_id,
          project_name: item.project_name,
          log_date: item.log_date,
          allow_duplicate: item.allow_duplicate,
        });
        await removeOfflineMedia(item.id);
        setDocuments((prev) => [res.document, ...prev]);
        uploaded += 1;
        onLogCreated(
          res.log.log_id,
          `Synced offline upload "${item.filename}" (${res.log.entries.length} entries extracted).`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed';
        await updateOfflineMediaError(item.id, msg);
      }
    }
    await reloadMediaQueue();
    setSyncingMedia(false);
    if (uploaded === 0) {
      onNotify('error', 'Offline binary uploads remain safely queued — retry when connection/API key is ready.');
    }
  }, [onLogCreated, onNotify, reloadMediaQueue, syncingMedia]);

  useEffect(() => {
    const onOnline = () => {
      handleSyncMediaQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handleSyncMediaQueue]);

  const handleAiExtract = async (allowDuplicate = false) => {
    if (!selectedFile) return;
    setOcrError(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await handleQueueOffline(selectedFile, 'Queued while browser offline');
      return;
    }
    setExtracting(true);
    try {
      const base64Data = await blobToBase64(selectedFile);
      const res = await api.extractOcrDocument({
        base64_data: base64Data,
        mime_type: selectedFile.type || 'application/octet-stream',
        filename: selectedFile.name,
        project_id: projectId.trim() || 'PRJ-001',
        project_name: projectName.trim() || 'Site Project',
        log_date: fallbackDate,
        allow_duplicate: allowDuplicate,
      });

      setDocuments((prev) => [res.document, ...prev]);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onLogCreated(
        res.log.log_id,
        `Extracted ${res.log.entries.length} entries (${Math.round((res.document.overall_confidence ?? 0) * 100)}% confidence). Review flagged fields before approval.`,
      );
    } catch (err) {
      if (err instanceof TypeError) {
        await handleQueueOffline(selectedFile, 'Network error — saved binary file in IndexedDB');
        return;
      }
      const msg = err instanceof Error ? err.message : 'AI OCR extraction failed.';
      setOcrError(msg);
      onNotify('error', msg);
    } finally {
      setExtracting(false);
    }
  };

  const handleTextIngest = async (allowDuplicate = false) => {
    if (!rawText.trim()) return;
    setIngesting(true);
    setOcrError(null);
    try {
      const res = await api.ingestPaper({
        raw_text: rawText,
        project_id: projectId.trim() || 'PRJ-001',
        project_name: projectName.trim() || 'Site Project',
        log_date: fallbackDate,
        allow_duplicate: allowDuplicate,
      });
      onLogCreated(res.log.log_id, `Ingested ${res.log.entries.length} crew entries via heuristic parser.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to ingest text.';
      setOcrError(msg);
      onNotify('error', msg);
    } finally {
      setIngesting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mode Switch + Target Project */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => { setMode('document'); setOcrError(null); }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition ${
              mode === 'document'
                ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] text-[var(--cd-text)]'
                : 'border-[var(--cd-border)] text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
            }`}
          >
            <FileUp className="h-3.5 w-3.5" />
            AI Document OCR (Photo / PDF)
          </button>
          <button
            type="button"
            onClick={() => { setMode('text'); setOcrError(null); }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition ${
              mode === 'text'
                ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] text-[var(--cd-text)]'
                : 'border-[var(--cd-border)] text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
            }`}
          >
            <ScanText className="h-3.5 w-3.5" />
            Heuristic Text Parser
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={projectId}
            onChange={(e) => handleProjectPick(e.target.value)}
            className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--cd-text)]"
          >
            {projects.map((p) => (
              <option key={p.project_id} value={p.project_id}>
                {p.project_id} — {p.project_name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={fallbackDate}
            onChange={(e) => setFallbackDate(e.target.value)}
            className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2.5 py-1.5 text-xs text-[var(--cd-text)]"
          />
        </div>
      </div>

      {ocrError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            {ocrError}
          </span>
          {ocrError.toLowerCase().includes('duplicate document') && (
            <button
              type="button"
              onClick={() => (mode === 'document' ? handleAiExtract(true) : handleTextIngest(true))}
              className="rounded-lg border border-amber-500/60 px-3 py-1 font-medium hover:bg-amber-500/20"
            >
              Ingest Anyway
            </button>
          )}
        </div>
      )}

      {mode === 'document' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 lg:col-span-7">
            <div>
              <h2 className="text-base font-semibold text-[var(--cd-text)]">
                Upload Site Log Photo or PDF
              </h2>
              <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                Extracts printed and handwritten entries with confidence scoring and flags unreadable fields for human review. Never invents missing values.
              </p>
            </div>

            {!aiConfigured && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>
                  Attach a Gemini API key in Settings &gt; Secrets to run server-side photo/PDF extraction. The Heuristic Text Parser tab remains available offline.
                </span>
              </div>
            )}

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] px-6 py-12 text-center transition hover:border-[var(--cd-accent)]">
              <Upload className="h-7 w-7 text-[var(--cd-accent)]" />
              <span className="mt-3 text-sm font-medium text-[var(--cd-text)]">
                {selectedFile ? selectedFile.name : 'Choose a JPG, PNG, WEBP, or PDF timesheet'}
              </span>
              <span className="mt-1 text-xs text-[var(--cd-text-muted)]">
                {selectedFile
                  ? `${(selectedFile.size / 1024).toFixed(1)} KB · ${selectedFile.type}`
                  : 'Maximum file size: 10 MB · Mobile camera capture supported'}
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setSelectedFile(f);
                  setOcrError(null);
                }}
              />
            </label>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={!selectedFile || extracting}
                onClick={() => handleAiExtract(false)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#c8a96b] px-4 py-2.5 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85] disabled:opacity-50"
              >
                <FileUp className="h-4 w-4" />
                {extracting ? 'Processing Document with AI OCR...' : 'Extract & Create Draft Log'}
              </button>
              <button
                type="button"
                disabled={!selectedFile || extracting}
                onClick={() => selectedFile && handleQueueOffline(selectedFile)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-4 py-2.5 text-xs font-medium text-[var(--cd-text-secondary)] transition hover:border-[var(--cd-accent)] hover:text-[var(--cd-text)] disabled:opacity-50"
              >
                <Database className="h-3.5 w-3.5" />
                Queue Offline (IndexedDB)
              </button>
            </div>

            {queuedMedia.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-sky-500/30 bg-sky-500/5">
                <div className="flex items-center justify-between gap-2 border-b border-sky-500/20 px-4 py-2.5 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[var(--cd-text)]">
                    <Database className="h-3.5 w-3.5 text-sky-400" />
                    IndexedDB Offline Binary Queue ({queuedMedia.length})
                  </span>
                  <button
                    type="button"
                    disabled={syncingMedia}
                    onClick={handleSyncMediaQueue}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-600 hover:bg-sky-500/25 disabled:opacity-50 dark:text-sky-300"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingMedia ? 'animate-spin' : ''}`} />
                    {syncingMedia ? 'Syncing...' : 'Sync Now'}
                  </button>
                </div>
                <div className="divide-y divide-[var(--cd-border)] text-xs">
                  {queuedMedia.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[var(--cd-text)]">{item.filename}</p>
                        <p className="font-mono text-[11px] text-[var(--cd-text-muted)]">
                          {formatBytes(item.size_bytes)} · {item.mime_type} · {item.project_id} ({item.log_date})
                        </p>
                        {item.last_error && (
                          <p className="mt-0.5 text-[11px] text-amber-500">
                            Attempt {item.attempts}: {item.last_error}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await removeOfflineMedia(item.id);
                            await reloadMediaQueue();
                          } catch (err) {
                            onNotify(
                              'error',
                              err instanceof Error ? err.message : 'Failed to discard queued upload.',
                            );
                          }
                        }}
                        className="rounded p-1 text-[var(--cd-text-muted)] hover:text-red-400"
                        aria-label={`Discard queued upload ${item.filename}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] lg:col-span-5">
            <div className="border-b border-[var(--cd-border)] px-5 py-4">
              <h3 className="text-sm font-semibold text-[var(--cd-text)]">
                Immutable OCR Evidence Archive ({documents.length})
              </h3>
              <p className="text-xs text-[var(--cd-text-muted)]">
                SHA-256 hash protects against duplicate ingestion
              </p>
            </div>
            <div className="divide-y divide-[var(--cd-border)]">
              {documents.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-[var(--cd-text-muted)]">
                  No documents ingested yet.
                </div>
              ) : (
                documents.slice(0, 12).map((doc) => {
                  const isExpanded = expandedDocId === doc.doc_id;
                  return (
                    <div key={doc.doc_id} className="px-5 py-3 text-xs">
                      <button
                        type="button"
                        onClick={() => setExpandedDocId(isExpanded ? null : doc.doc_id)}
                        className="w-full text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-[var(--cd-text)]">{doc.filename}</span>
                          <span className="font-mono text-[11px] text-[var(--cd-accent)]">
                            {isExpanded ? 'Hide' : 'Inspect'} · {doc.provider}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--cd-text-muted)]">
                          #{doc.doc_id} · sha:{doc.sha256_hash.slice(0, 10)} ·{' '}
                          {doc.overall_confidence !== null
                            ? `${Math.round(doc.overall_confidence * 100)}% conf`
                            : 'heuristic'}
                        </p>
                        {doc.corrections.length > 0 && (
                          <p className="mt-1 text-[11px] text-[var(--cd-accent)]">
                            {doc.corrections.length} human correction(s) logged
                          </p>
                        )}
                      </button>

                      {isExpanded && (
                        <div className="mt-2.5 space-y-2 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] p-3 text-[11px]">
                          <p className="break-all font-mono text-[10px] text-[var(--cd-text-muted)]">
                            SHA-256: {doc.sha256_hash}
                          </p>
                          {doc.flagged_fields.length > 0 && (
                            <p className="text-amber-500">
                              Flagged fields: {doc.flagged_fields.join(', ')}
                            </p>
                          )}
                          <div>
                            <p className="mb-1 font-medium text-[var(--cd-text-secondary)]">
                              Preserved Raw Transcription (immutable)
                            </p>
                            <pre className="max-h-40 overflow-auto rounded border border-[var(--cd-border)] bg-[var(--cd-surface)] p-2 font-mono text-[10px] leading-relaxed text-[var(--cd-text-secondary)]">
                              {doc.raw_text || '(empty)'}
                            </pre>
                          </div>
                          {doc.corrections.length > 0 && (
                            <div>
                              <p className="mb-1 font-medium text-[var(--cd-text-secondary)]">
                                Correction History
                              </p>
                              <ul className="space-y-1 font-mono text-[10px] text-[var(--cd-text-muted)]">
                                {doc.corrections.map((c, idx) => (
                                  <li key={idx}>
                                    {c.timestamp.slice(0, 16).replace('T', ' ')} · {c.actor} ·{' '}
                                    {c.field}: &quot;{c.previous_value}&quot; → &quot;{c.new_value}&quot;
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[var(--cd-text)]">
                  Paste Raw Paper / OCR Text
                </h2>
                <p className="text-xs text-[var(--cd-text-muted)]">
                  Deterministic offline regex parser (original SITELOG BRIDGE engine)
                </p>
              </div>
              <button
                type="button"
                onClick={() => api.getSamplePaper().then((r) => setRawText(r.raw_text))}
                className="rounded-lg border border-[var(--cd-border)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-text)]"
              >
                Load Sample
              </button>
            </div>
            <textarea
              rows={13}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] p-3.5 font-mono text-xs leading-relaxed text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={!rawText.trim() || ingesting}
              onClick={() => handleTextIngest(false)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#c8a96b] px-4 py-2.5 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85] disabled:opacity-50"
            >
              <ScanText className="h-4 w-4" />
              {ingesting ? 'Parsing & Creating Log...' : 'Ingest Text & Validate'}
            </button>
          </div>

          <div className="space-y-4 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--cd-text)]">Live Extraction Preview</h2>
            {!livePreview ? (
              <p className="text-xs text-[var(--cd-text-muted)]">Paste text on the left to inspect parsed fields.</p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-3.5">
                  <div><span className="text-[var(--cd-text-muted)]">Date:</span> <span className="font-mono text-[var(--cd-text)]">{livePreview.date || '—'}</span></div>
                  <div><span className="text-[var(--cd-text-muted)]">Weather:</span> <span className="text-[var(--cd-text)]">{livePreview.weather || '—'} {livePreview.temperature || ''}</span></div>
                  <div><span className="text-[var(--cd-text-muted)]">Super:</span> <span className="text-[var(--cd-text)]">{livePreview.superintendent || '—'}</span></div>
                  <div><span className="text-[var(--cd-text-muted)]">Project:</span> <span className="text-[var(--cd-text)]">{livePreview.project || '—'}</span></div>
                </div>
                <div className="space-y-1.5 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-3.5 text-[var(--cd-text-secondary)]">
                  <p><strong className="text-[var(--cd-text)]">Work:</strong> {livePreview.work_performed || '—'}</p>
                  <p><strong className="text-[var(--cd-text)]">Delays:</strong> {livePreview.delays || '—'}</p>
                  <p><strong className="text-[var(--cd-text)]">Safety:</strong> {livePreview.safety_notes || '—'}</p>
                </div>
                <div className="overflow-hidden rounded-lg border border-[var(--cd-border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--cd-surface-subtle)] text-[11px] text-[var(--cd-text-muted)]">
                      <tr>
                        <th className="px-3 py-2">Worker</th>
                        <th className="px-3 py-2">Code</th>
                        <th className="px-3 py-2 text-right">Reg</th>
                        <th className="px-3 py-2 text-right">OT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cd-border)]">
                      {livePreview.entries.map((ent, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 text-[var(--cd-text)]">{ent.name}</td>
                          <td className="px-3 py-2 font-mono text-[var(--cd-accent)]">{ent.cost_code || 'missing'}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{ent.hours_regular.toFixed(1)}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{ent.hours_ot.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
