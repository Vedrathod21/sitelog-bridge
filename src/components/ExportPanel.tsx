import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  X,
} from 'lucide-react';
import { buildPrintableReportHtml, type ExportBundle } from '../lib/exportEngine.ts';
import type { ExportTemplateId, ExportTemplateSpec } from '../lib/models.ts';
import { api, getRememberedLog } from '../lib/api.ts';

type BundleTab = 'payroll' | 'jobcost' | 'json' | 'summary';

interface ExportPanelProps {
  logId: string;
  logStatus: string;
  bundle: ExportBundle;
  issues: string[];
  templates: ExportTemplateSpec[];
  onClose: () => void;
  onMarkExported: (templateId: ExportTemplateId, overrideUnapproved?: boolean) => Promise<void>;
  exporting: boolean;
  exported: boolean;
}

const TAB_META: Record<
  BundleTab,
  {
    label: string;
    filenameKey: keyof ExportBundle['filenames'];
    contentKey: 'payroll_csv' | 'jobcost_csv' | 'json' | 'summary';
    icon: typeof FileSpreadsheet;
  }
> = {
  payroll: { label: 'Payroll CSV', filenameKey: 'payroll_csv', contentKey: 'payroll_csv', icon: FileSpreadsheet },
  jobcost: { label: 'Job-Cost CSV', filenameKey: 'jobcost_csv', contentKey: 'jobcost_csv', icon: FileSpreadsheet },
  json: { label: 'Daily Log JSON', filenameKey: 'json', contentKey: 'json', icon: FileJson },
  summary: { label: 'Summary TXT', filenameKey: 'summary', contentKey: 'summary', icon: FileText },
};

export function ExportPanel({
  logId,
  logStatus,
  bundle,
  issues,
  templates,
  onClose,
  onMarkExported,
  exporting,
  exported,
}: ExportPanelProps) {
  const [activeTab, setActiveTab] = useState<BundleTab>('payroll');
  const [templateId, setTemplateId] = useState<ExportTemplateId>('standard_payroll');
  const [templatePreview, setTemplatePreview] = useState<{ filename: string; csv: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmOverride, setConfirmOverride] = useState(false);
  const [syncingApi, setSyncingApi] = useState(false);
  const [downloadingKind, setDownloadingKind] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const downloadLockRef = useRef(false);

  const needsOverride = !exported && (logStatus !== 'approved' || issues.length > 0);
  const isExternalConnector = templateId !== 'standard_payroll';

  const triggerBlobAction = (blob: Blob, filename: string, openInTab: boolean) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    if (openInTab) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    } else {
      link.download = filename;
    }
    document.body.appendChild(link);
    link.click();
    link.remove();
    const revokeDelayMs = openInTab ? 15000 : 1500;
    if (typeof window !== 'undefined') {
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), revokeDelayMs);
    } else {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const buildOfflineFallback = (
    kind: 'payroll' | 'jobcost' | 'json' | 'summary' | 'xlsx' | 'docx' | 'pdf' | 'report',
    fallbackFilename: string,
  ): { blob: Blob; filename: string } | null => {
    if (kind === 'payroll') {
      const text = templatePreview?.csv ?? bundle.payroll_csv;
      const name = templatePreview?.filename ?? bundle.filenames.payroll_csv;
      return { blob: new Blob([text], { type: 'text/csv;charset=utf-8' }), filename: name };
    }
    if (kind === 'jobcost') {
      return {
        blob: new Blob([bundle.jobcost_csv], { type: 'text/csv;charset=utf-8' }),
        filename: bundle.filenames.jobcost_csv,
      };
    }
    if (kind === 'json') {
      return {
        blob: new Blob([bundle.json], { type: 'application/json;charset=utf-8' }),
        filename: bundle.filenames.json,
      };
    }
    if (kind === 'summary') {
      return {
        blob: new Blob([bundle.summary], { type: 'text/plain;charset=utf-8' }),
        filename: bundle.filenames.summary,
      };
    }
    if (kind === 'report') {
      const cached = getRememberedLog(logId);
      if (cached) {
        return {
          blob: new Blob([buildPrintableReportHtml(cached)], { type: 'text/html;charset=utf-8' }),
          filename: fallbackFilename,
        };
      }
    }
    return null;
  };

  const handleDownloadExport = async (
    kind: 'payroll' | 'jobcost' | 'json' | 'summary' | 'xlsx' | 'docx' | 'pdf' | 'report',
    fallbackFilename: string,
    openInTab = false,
  ) => {
    if (downloadLockRef.current) return;
    downloadLockRef.current = true;
    setDownloadingKind(kind);
    setSyncFeedback(null);
    try {
      const { blob, filename: resolvedName } = await api.downloadLogExport(
        logId,
        kind,
        templateId,
        fallbackFilename,
      );
      triggerBlobAction(blob, resolvedName, openInTab);
    } catch (err) {
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOffline) {
        const offlineResult = buildOfflineFallback(kind, fallbackFilename);
        if (offlineResult) {
          triggerBlobAction(offlineResult.blob, offlineResult.filename, openInTab);
          setSyncFeedback({
            ok: true,
            text: `Offline mode: generated ${offlineResult.filename} from local log data.`,
          });
          return;
        }
        setSyncFeedback({
          ok: false,
          text: `Offline: ${kind.toUpperCase()} generation requires an active server connection.`,
        });
        return;
      }
      setSyncFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Download failed.',
      });
    } finally {
      downloadLockRef.current = false;
      setDownloadingKind(null);
    }
  };

  const handleLiveApiSync = async () => {
    if (!isExternalConnector || syncingApi) return;
    setSyncingApi(true);
    setSyncFeedback(null);
    try {
      const res = await api.syncLogToConnector(
        templateId,
        logId,
        needsOverride ? confirmOverride : false,
      );
      setSyncFeedback({
        ok: true,
        text: res.deduplicated
          ? `Already synced to ${res.sync_log.system} (idempotency key ${res.sync_log.idempotency_key}).`
          : `Synced to ${res.sync_log.system} (HTTP ${res.sync_log.http_status}).`,
      });
    } catch (err) {
      setSyncFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Live API sync failed.',
      });
    } finally {
      setSyncingApi(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setTemplatePreview(null);
    setSyncFeedback(null);
    api
      .previewExport(logId, templateId)
      .then((res) => {
        if (!cancelled) setTemplatePreview(res.template_csv);
      })
      .catch((err) => {
        if (!cancelled && err instanceof Error && err.message && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          setSyncFeedback({ ok: false, text: err.message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [logId, templateId]);

  const meta = TAB_META[activeTab];
  const content =
    activeTab === 'payroll' && templatePreview
      ? templatePreview.csv
      : bundle[meta.contentKey];
  const filename =
    activeTab === 'payroll' && templatePreview
      ? templatePreview.filename
      : bundle.filenames[meta.filenameKey];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--cd-border)] px-6 py-4">
          <div>
            <p className="text-xs font-medium text-[var(--cd-accent)]">Same-Day Export Package</p>
            <h2 className="mt-0.5 text-base font-semibold text-[var(--cd-text)]">{bundle.prefix}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--cd-border)] p-2 text-[var(--cd-text-muted)] transition hover:text-[var(--cd-text)]"
            aria-label="Close export preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {issues.length > 0 && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-6 py-3 text-xs text-amber-700 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
              <span>{issues.length} validation warning(s) detected before payroll import</span>
            </div>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              {issues.map((issue, idx) => (
                <li key={idx}>{issue}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Format tabs + template selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] px-6 py-3">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(TAB_META) as BundleTab[]).map((tab) => {
              const Icon = TAB_META[tab].icon;
              const isActive = tab === activeTab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                    isActive
                      ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] text-[var(--cd-text)]'
                      : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {TAB_META[tab].label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'payroll' && (
              <select
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value as ExportTemplateId)}
                className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 py-1.5 text-xs text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
                aria-label="Export CSV template"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.system} — {t.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-text)]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => handleDownloadExport(activeTab, filename)}
              disabled={downloadingKind !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text)] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingKind === activeTab ? 'Preparing...' : 'Download'}
            </button>
            {activeTab === 'payroll' && isExternalConnector && (
              <button
                type="button"
                onClick={handleLiveApiSync}
                disabled={syncingApi || (needsOverride && !confirmOverride)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/50 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-600 transition hover:bg-sky-500/20 disabled:opacity-50 dark:text-sky-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {syncingApi ? 'Syncing...' : 'Sync Live API'}
              </button>
            )}
          </div>
        </div>

        {syncFeedback && (
          <div
            role={syncFeedback.ok ? 'status' : 'alert'}
            className={`border-b px-6 py-2.5 text-xs ${
              syncFeedback.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
            }`}
          >
            {syncFeedback.text}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto bg-[var(--cd-bg)] p-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--cd-text-muted)]">
            <span className="font-mono">{filename}</span>
            <span>
              {isExternalConnector
                ? 'CSV template always ready · Live API sync requires provider secrets in Governance'
                : 'Standard 18-column SITELOG payroll contract'}
            </span>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 font-mono text-xs leading-relaxed text-[var(--cd-text-secondary)]">
            {content}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => handleDownloadExport('xlsx', `${bundle.prefix}.xlsx`)}
              disabled={downloadingKind !== null}
              className="inline-flex items-center gap-1 font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-accent)] disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {downloadingKind === 'xlsx' ? 'Generating .xlsx...' : 'Excel (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={() => handleDownloadExport('docx', `${bundle.prefix}_dossier.docx`)}
              disabled={downloadingKind !== null}
              className="inline-flex items-center gap-1 font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-accent)] disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" />
              {downloadingKind === 'docx' ? 'Generating .docx...' : 'Word Dossier (.docx)'}
            </button>
            <button
              type="button"
              onClick={() => handleDownloadExport('pdf', `${bundle.prefix}_dossier.pdf`)}
              disabled={downloadingKind !== null}
              className="inline-flex items-center gap-1 font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-accent)] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingKind === 'pdf' ? 'Generating .pdf...' : 'Standalone PDF (.pdf)'}
            </button>
            <button
              type="button"
              onClick={() => handleDownloadExport('report', `${bundle.prefix}_report.html`, true)}
              disabled={downloadingKind !== null}
              className="inline-flex items-center gap-1 font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-accent)] disabled:opacity-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {downloadingKind === 'report' ? 'Opening...' : 'Printable HTML'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {needsOverride && (
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-300">
                <input
                  type="checkbox"
                  checked={confirmOverride}
                  onChange={(e) => setConfirmOverride(e.target.checked)}
                  className="rounded border-amber-500/50"
                />
                <span>
                  Override {logStatus !== 'approved' ? `"${logStatus}" status` : 'warnings'} (logged to audit)
                </span>
              </label>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--cd-border)] px-4 py-2 text-xs font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-text)]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => onMarkExported(templateId, needsOverride ? confirmOverride : false)}
              disabled={exporting || exported || (needsOverride && !confirmOverride)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#c8a96b] px-4 py-2 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {exported ? 'Exported' : exporting ? 'Finalizing...' : 'Mark Log Exported'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
