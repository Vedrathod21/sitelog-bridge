import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileUp, ScanText, ShieldAlert, Upload } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { OcrDocumentRecord, Project, Worker } from '../lib/models.ts';
import { simulateOcrFromPaperText } from '../lib/ocrBridge.ts';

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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Heuristic raw text state
  const [rawText, setRawText] = useState('');
  const [ingesting, setIngesting] = useState(false);

  useEffect(() => {
    api.getSamplePaper().then((r) => setRawText(r.raw_text)).catch(() => {});
    api.listOcrDocuments().then((r) => setDocuments(r.documents)).catch(() => {});
  }, []);

  const livePreview = useMemo(() => {
    if (!rawText.trim()) return null;
    return simulateOcrFromPaperText(rawText, workers);
  }, [rawText, workers]);

  const handleProjectPick = (id: string) => {
    setProjectId(id);
    const p = projects.find((x) => x.project_id === id);
    if (p) setProjectName(p.project_name);
  };

  const handleAiExtract = async (allowDuplicate = false) => {
    if (!selectedFile) return;
    setOcrError(null);
    setExtracting(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(selectedFile);
      });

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

            <button
              type="button"
              disabled={!selectedFile || extracting}
              onClick={() => handleAiExtract(false)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#c8a96b] px-4 py-2.5 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85] disabled:opacity-50"
            >
              <FileUp className="h-4 w-4" />
              {extracting ? 'Processing Document with AI OCR...' : 'Extract & Create Draft Log'}
            </button>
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
                documents.slice(0, 12).map((doc) => (
                  <div key={doc.doc_id} className="px-5 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-[var(--cd-text)]">{doc.filename}</span>
                      <span className="font-mono text-[11px] text-[var(--cd-text-muted)]">
                        {doc.provider}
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
                  </div>
                ))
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
