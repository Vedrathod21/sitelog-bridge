import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  X,
} from 'lucide-react';
import type { ExportBundle } from '../lib/exportEngine.ts';

type BundleTab = 'payroll' | 'jobcost' | 'json' | 'summary';

interface ExportPanelProps {
  logId: string;
  bundle: ExportBundle;
  issues: string[];
  onClose: () => void;
  onMarkExported: () => Promise<void>;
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
  payroll: {
    label: 'Payroll CSV',
    filenameKey: 'payroll_csv',
    contentKey: 'payroll_csv',
    icon: FileSpreadsheet,
  },
  jobcost: {
    label: 'Job-Cost CSV',
    filenameKey: 'jobcost_csv',
    contentKey: 'jobcost_csv',
    icon: FileSpreadsheet,
  },
  json: {
    label: 'Daily Log JSON',
    filenameKey: 'json',
    contentKey: 'json',
    icon: FileJson,
  },
  summary: {
    label: 'Summary TXT',
    filenameKey: 'summary',
    contentKey: 'summary',
    icon: FileText,
  },
};

export function ExportPanel({
  logId,
  bundle,
  issues,
  onClose,
  onMarkExported,
  exporting,
  exported,
}: ExportPanelProps) {
  const [activeTab, setActiveTab] = useState<BundleTab>('payroll');
  const [copied, setCopied] = useState(false);

  const meta = TAB_META[activeTab];
  const content = bundle[meta.contentKey];
  const filename = bundle.filenames[meta.filenameKey];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030509]/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#252f3d] bg-[#080f1d] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#252f3d] px-6 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#c8a96b]">
              Same-Day Export Bundle
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-[#f4f3ef]">
              {bundle.prefix}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#252f3d] p-2 text-[#aab7c8] transition hover:border-[#c8a96b]/50 hover:text-[#f4f3ef]"
            aria-label="Close export preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {issues.length > 0 && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-6 py-3 text-sm text-amber-200">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                {issues.length} validation warning{issues.length > 1 ? 's' : ''} detected before payroll import
              </span>
            </div>
            <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-xs text-amber-100/85">
              {issues.map((issue, idx) => (
                <li key={idx}>{issue}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252f3d] bg-[#0d1526]/60 px-6 py-3">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(TAB_META) as BundleTab[]).map((tab) => {
              const Icon = TAB_META[tab].icon;
              const isActive = tab === activeTab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? 'border-[#c8a96b] bg-[#c8a96b]/15 text-[#f4f3ef]'
                      : 'border-[#252f3d] bg-[#080f1d] text-[#aab7c8] hover:border-[#3a4759] hover:text-[#f4f3ef]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 text-[#c8a96b]" />
                  {TAB_META[tab].label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#252f3d] bg-[#080f1d] px-3 py-1.5 text-xs font-medium text-[#d9e0e8] transition hover:border-[#c8a96b]/50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </button>
            <a
              href={`/api/logs/${encodeURIComponent(logId)}/export/${activeTab}`}
              download={filename}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#c8a96b]/60 bg-[#c8a96b]/15 px-3 py-1.5 text-xs font-medium text-[#f4f3ef] transition hover:bg-[#c8a96b]/25"
            >
              <Download className="h-3.5 w-3.5 text-[#c8a96b]" />
              Download {filename.split('_').pop()}
            </a>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-[#030509] p-5">
          <div className="mb-2 flex items-center justify-between text-[11px] text-[#929cab]">
            <span className="font-mono">{filename}</span>
            <span>Ready for ADP, Paychex, QuickBooks, Sage &amp; Procore</span>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-[#252f3d] bg-[#080f1d] p-4 font-mono text-xs leading-relaxed text-[#d9e0e8]">
            {content}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#252f3d] bg-[#0d1526]/60 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#929cab]">
            {(['payroll', 'jobcost', 'json', 'summary'] as BundleTab[]).map((k) => (
              <a
                key={k}
                href={`/api/logs/${encodeURIComponent(logId)}/export/${k}`}
                download={bundle.filenames[TAB_META[k].filenameKey]}
                className="underline decoration-[#252f3d] underline-offset-4 transition hover:text-[#c8a96b] hover:decoration-[#c8a96b]"
              >
                {TAB_META[k].label}
              </a>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#252f3d] px-4 py-2 text-xs font-medium text-[#aab7c8] transition hover:text-[#f4f3ef]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={onMarkExported}
              disabled={exporting || exported}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#c8a96b] px-4 py-2 text-xs font-semibold text-[#030509] transition hover:bg-[#d9be85] disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" />
              {exported ? 'Marked Exported' : exporting ? 'Finalizing...' : 'Mark Log Exported'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
