import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import type { SiteIntelligenceReport, SignalSeverity } from '../lib/intelligenceEngine.ts';
import { formatCurrency } from '../lib/models.ts';

interface IntelligenceViewProps {
  report: SiteIntelligenceReport | null;
  currency: string;
  onRefresh: () => Promise<void>;
  onNavigate: (view: string) => void;
}

function escapeCsvCell(val: string): string {
  const safe = /^[=+\-@\t\r]/.test(val) && !/^-?\d+(\.\d+)?$/.test(val) ? `'${val}` : val;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function IntelligenceView({
  report,
  currency,
  onRefresh,
  onNavigate,
}: IntelligenceViewProps) {
  const [severityFilter, setSeverityFilter] = useState<'all' | SignalSeverity>('all');
  const [refreshing, setRefreshing] = useState(false);

  const filteredSignals = useMemo(() => {
    if (!report) return [];
    if (severityFilter === 'all') return report.signals;
    return report.signals.filter((s) => s.severity === severityFilter);
  }, [report, severityFilter]);

  if (!report) {
    return (
      <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-sm text-[var(--cd-text-muted)]">
        Computing site intelligence from live workspace records...
      </div>
    );
  }

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportVarianceCsv = () => {
    const header =
      'ProjectID,CostCode,Budget,PlannedHours,ActualHours,LaborCost,Expenses,ActualTotal,Variance,UtilizationPct';
    const lines = report.cost_code_variance.map((row) =>
      [
        row.project_id,
        row.cost_code,
        (row.budget_cents / 100).toFixed(2),
        row.planned_hours.toFixed(2),
        row.actual_hours.toFixed(2),
        row.labor_cost_cents !== null ? (row.labor_cost_cents / 100).toFixed(2) : '',
        (row.expense_cents / 100).toFixed(2),
        (row.actual_cost_cents / 100).toFixed(2),
        (row.variance_cents / 100).toFixed(2),
        row.utilization_pct !== null ? String(row.utilization_pct) : '',
      ]
        .map((c) => escapeCsvCell(String(c)))
        .join(','),
    );
    const csv = [header, ...lines].join('\r\n') + '\r\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sitelog_cost_variance_${report.reference_date}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const categoryTarget = (cat: string) => {
    switch (cat) {
      case 'schedule':
        return 'projects';
      case 'budget':
        return 'costs';
      case 'labor':
      case 'governance':
        return 'logs';
      case 'safety':
      case 'materials':
      case 'equipment':
        return 'operations';
      default:
        return 'dashboard';
    }
  };

  return (
    <div className="cd-reveal space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--cd-border)] pb-4">
        <div>
          <p className="font-label text-[10px] tracking-[0.2em] text-[var(--cd-accent)]">
            DETERMINISTIC RISK &amp; VARIANCE ENGINE
          </p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-[0.01em] text-[var(--cd-text)]">
            Site <span className="font-display font-normal italic text-[var(--cd-text-secondary)]">Intelligence</span>
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-[var(--cd-text-muted)]">
            {report.methodology_note}
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3.5 py-2 text-xs font-medium text-[var(--cd-text-secondary)] hover:border-[var(--cd-accent)] hover:text-[var(--cd-text)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Recompute
        </button>
      </div>

      {/* Portfolio Totals */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <p className="text-xs text-[var(--cd-text-muted)]">Healthy Projects</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-500">
            {report.totals.healthy_projects}
          </p>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            Score 80–100 · no blocking risk
          </p>
        </div>
        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <p className="text-xs text-[var(--cd-text-muted)]">Watch / At Risk</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-500">
            {report.totals.watch_projects} / {report.totals.at_risk_projects}
          </p>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            Derived strictly from live records
          </p>
        </div>
        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <p className="text-xs text-[var(--cd-text-muted)]">Overdue Milestones</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--cd-text)]">
            {report.totals.overdue_milestones}
          </p>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            Due before {report.reference_date}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <p className="text-xs text-[var(--cd-text-muted)]">Active Risk Signals</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--cd-text)]">
            {report.totals.critical_signals}
            <span className="ml-1.5 text-sm font-normal text-[var(--cd-text-muted)]">
              crit · {report.totals.warning_signals} warn
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            Human review required
          </p>
        </div>
      </div>

      {/* Project Health Scorecards */}
      <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--cd-border)] px-5 py-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
            <TrendingUp className="h-4 w-4 text-[var(--cd-accent)]" />
            Project Health Assessment
          </h2>
          <span className="font-mono text-[11px] text-[var(--cd-text-muted)]">
            {report.project_health.length} project{report.project_health.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="divide-y divide-[var(--cd-border)]">
          {report.project_health.map((p) => {
            const statusColor =
              p.health === 'healthy'
                ? 'text-emerald-500'
                : p.health === 'watch'
                  ? 'text-amber-500'
                  : 'text-red-400';
            const barColor =
              p.health === 'healthy'
                ? 'bg-emerald-500'
                : p.health === 'watch'
                  ? 'bg-amber-500'
                  : 'bg-red-500';
            return (
              <div key={p.project_id} className="space-y-2.5 px-5 py-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-medium text-[var(--cd-text)]">{p.project_name}</span>
                    <span className="ml-2 font-mono text-[11px] text-[var(--cd-text-muted)]">
                      {p.project_id} · {p.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span className={`font-semibold uppercase ${statusColor}`}>
                      {p.health.replace('_', ' ')}
                    </span>
                    <span className="text-[var(--cd-text)]">{p.health_score}/100</span>
                  </div>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--cd-surface-subtle)]">
                  <div className={`h-full transition-all ${barColor}`} style={{ width: `${p.health_score}%` }} />
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums text-[var(--cd-text-muted)]">
                  <span>{p.total_hours.toFixed(1)}h logged</span>
                  <span>OT/DT: {p.ot_share_pct !== null ? `${p.ot_share_pct}%` : '—'}</span>
                  <span>
                    Actual Spend:{' '}
                    {p.actual_cost_cents !== null ? formatCurrency(p.actual_cost_cents, currency) : 'Not configured'}
                  </span>
                  <span>
                    Budget:{' '}
                    {p.budget_cents !== null ? formatCurrency(p.budget_cents, currency) : 'Not set'}
                    {p.budget_utilization_pct !== null ? ` (${p.budget_utilization_pct}%)` : ''}
                  </span>
                  <span>{p.overdue_milestones} overdue</span>
                  <span>{p.open_safety_items} open safety</span>
                </div>

                <p className="text-[11px] text-[var(--cd-text-secondary)]">
                  Factors: {p.factors.join(' · ')}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Combined Labor + Expense Cost-Code Variance */}
      <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--cd-text)]">
              Combined Budget vs. Actual by Cost Code
            </h2>
            <p className="text-xs text-[var(--cd-text-muted)]">
              Includes non-labor expenses plus integer-cent labor costs for workers with configured rates
            </p>
          </div>
          {report.cost_code_variance.length > 0 && (
            <button
              type="button"
              onClick={handleExportVarianceCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text-secondary)] hover:border-[var(--cd-accent)] hover:text-[var(--cd-text)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          )}
        </div>
        {report.cost_code_variance.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[var(--cd-text-muted)]">
            No cost-code budgets configured yet. Add budgets in Costs &amp; Policy to track variance.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[11px] text-[var(--cd-text-muted)]">
                <tr>
                  <th className="px-5 py-2.5">Project · Code</th>
                  <th className="px-3 py-2.5 text-right">Hours (Act / Plan)</th>
                  <th className="px-3 py-2.5 text-right">Budget</th>
                  <th className="px-3 py-2.5 text-right">Labor</th>
                  <th className="px-3 py-2.5 text-right">Expenses</th>
                  <th className="px-5 py-2.5 text-right">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cd-border)] font-mono tabular-nums">
                {report.cost_code_variance.map((row) => (
                  <tr key={`${row.project_id}|${row.cost_code}`}>
                    <td className="px-5 py-3 text-[var(--cd-text)]">
                      {row.project_id} · <span className="text-[var(--cd-accent)]">{row.cost_code}</span>
                    </td>
                    <td className="px-3 py-3 text-right text-[var(--cd-text-secondary)]">
                      {row.actual_hours.toFixed(1)}h / {row.planned_hours.toFixed(1)}h
                    </td>
                    <td className="px-3 py-3 text-right text-[var(--cd-text-secondary)]">
                      {formatCurrency(row.budget_cents, currency)}
                    </td>
                    <td className="px-3 py-3 text-right text-[var(--cd-text-secondary)]">
                      {row.labor_cost_cents !== null
                        ? formatCurrency(row.labor_cost_cents, currency)
                        : '—'}
                    </td>
                    <td className="px-3 py-3 text-right text-[var(--cd-text-secondary)]">
                      {formatCurrency(row.expense_cents, currency)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-semibold ${
                        row.variance_cents < 0 ? 'text-red-400' : 'text-emerald-500'
                      }`}
                    >
                      {row.variance_cents < 0 ? '-' : ''}
                      {formatCurrency(Math.abs(row.variance_cents), currency)}
                      {row.utilization_pct !== null ? ` (${row.utilization_pct}%)` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Actionable Signals */}
      <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] px-5 py-4">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">
            Verified Facts &amp; Calculated Alerts ({filteredSignals.length})
          </h2>
          <div className="flex items-center gap-1 rounded-lg bg-[var(--cd-surface-subtle)] p-1">
            {(['all', 'critical', 'warning', 'info'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setSeverityFilter(level)}
                className={`rounded-md px-3 py-1 text-[11px] font-medium capitalize transition ${
                  severityFilter === level
                    ? 'bg-[var(--cd-surface)] text-[var(--cd-text)] shadow-sm'
                    : 'text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>
        <div className="divide-y divide-[var(--cd-border)]">
          {filteredSignals.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center text-xs text-[var(--cd-text-muted)]">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              <p>No signals match the current filter.</p>
            </div>
          ) : (
            filteredSignals.map((sig) => (
              <button
                key={sig.id}
                type="button"
                onClick={() => onNavigate(categoryTarget(sig.category))}
                className="flex w-full items-start gap-3 px-5 py-3.5 text-left transition hover:bg-[var(--cd-surface-subtle)]"
              >
                {sig.severity === 'critical' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                ) : sig.severity === 'warning' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cd-accent)]" />
                )}
                <div className="min-w-0 flex-1 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[var(--cd-text)]">{sig.title}</span>
                    <span className="font-label text-[10px] text-[var(--cd-text-muted)]">
                      {sig.basis === 'verified_fact' ? 'Verified fact' : 'Calculated estimate'} · {sig.category}
                    </span>
                  </div>
                  <p className="text-[var(--cd-text-secondary)]">{sig.detail}</p>
                  <p className="text-[11px] text-[var(--cd-text-muted)]">
                    Recommended review: {sig.recommendation}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
