import { useEffect, useState } from 'react';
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
import type { ExportBundle } from '../lib/exportEngine.ts';
import type { ExportTemplateId, ExportTemplateSpec } from '../lib/models.ts';
import { api } from '../lib/api.ts';

type BundleTab = 'payroll' | 'jobcost' | 'json' | 'summary';

interface ExportPanelProps {
  logId: string;
  bundle: ExportBundle;
  issues: string[];
  templates: ExportTemplateSpec[];
  onClose: () => void;
  onMarkExported: (templateId: ExportTemplateId) => Promise<void>;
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

  useEffect(() => {
    let cancelled = false;
    api
      .previewExport(logId, templateId)
      .then((res) => {
        if (!cancelled) setTemplatePreview(res.template_csv);
      })
      .catch(() => {});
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
            <a
              href={`/api/logs/${encodeURIComponent(logId)}/export/${activeTab}?template=${encodeURIComponent(templateId)}`}
              download={filename}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text)]"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-[var(--cd-bg)] p-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--cd-text-muted)]">
            <span className="font-mono">{filename}</span>
            <span>File export template · No live external API connection claimed</span>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 font-mono text-xs leading-relaxed text-[var(--cd-text-secondary)]">
            {content}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <a
              href={`/api/logs/${encodeURIComponent(logId)}/export/xlsx?template=${encodeURIComponent(templateId)}`}
              download={`${bundle.prefix}.xlsx`}
              className="inline-flex items-center gap-1 font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-accent)]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel (.xlsx)
            </a>
            <a
              href={`/api/logs/${encodeURIComponent(logId)}/export/report`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-accent)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Printable PDF Report
            </a>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--cd-border)] px-4 py-2 text-xs font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-text)]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => onMarkExported(templateId)}
              disabled={exporting || exported}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#c8a96b] px-4 py-2 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85] disabled:opacity-60"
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
