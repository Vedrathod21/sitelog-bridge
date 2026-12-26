import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowUpRight, CheckCircle2, Clock } from 'lucide-react';
import type { DashboardMetrics } from '../lib/service.ts';
import type { PayrollPolicy } from '../lib/models.ts';
import { formatCurrency } from '../lib/models.ts';

interface DashboardViewProps {
  metrics: DashboardMetrics | null;
  policy: PayrollPolicy;
  isDark: boolean;
  dateFrom: string;
  dateTo: string;
  onDateRangeChange: (from: string, to: string) => void;
  onOpenLog: (logId: string) => void;
  onNavigate: (view: string) => void;
}

const CHART_PALETTE = ['#c8a96b', '#315d91', '#6550a0', '#4f86c6', '#8b9bb4', '#9e7f43'];

export function DashboardView({
  metrics,
  policy,
  isDark,
  dateFrom,
  dateTo,
  onDateRangeChange,
  onOpenLog,
  onNavigate,
}: DashboardViewProps) {
  if (!metrics) {
    return (
      <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-10 text-center text-sm text-[var(--cd-text-muted)]">
        Loading analytics from workspace records...
      </div>
    );
  }

  const costCodeDist = Array.isArray(metrics.cost_code_distribution)
    ? metrics.cost_code_distribution
    : [];
  const dailyTrend = Array.isArray(metrics.daily_hours_trend) ? metrics.daily_hours_trend : [];
  const projectBreakdown = Array.isArray(metrics.project_breakdown)
    ? metrics.project_breakdown
    : [];
  const anomalies = Array.isArray(metrics.anomalies) ? metrics.anomalies : [];

  const gridStroke = isDark ? '#1e2838' : '#e2e6ee';
  const axisTick = isDark ? '#8b96a7' : '#64748b';
  const tooltipBg = isDark ? '#0d1526' : '#ffffff';
  const tooltipBorder = isDark ? '#252f3d' : '#cbd5e1';
  const tooltipText = isDark ? '#f4f3ef' : '#0f172a';

  return (
    <div className="cd-reveal space-y-6">
      {/* Subtle Cloud Dynasty Editorial Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--cd-border)] pb-4">
        <div>
          <p className="font-label text-[10px] tracking-[0.2em] text-[var(--cd-accent)]">
            CLOUD DYNASTY · SITELOG BRIDGE
          </p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-[0.01em] text-[var(--cd-text)]">
            Field Operations <span className="font-display font-normal italic text-[var(--cd-text-secondary)]">Overview</span>
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('brand')}
          className="inline-flex items-center gap-1 font-nav text-xs font-medium text-[var(--cd-text-muted)] transition hover:text-[var(--cd-accent)]"
        >
          Beyond Boundaries. Beyond Time.
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Live Date-Range Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 py-3 text-xs">
        <span className="font-medium text-[var(--cd-text-secondary)]">
          Analytics Window (live from stored logs)
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[var(--cd-text-muted)]">
            From
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => onDateRangeChange(e.target.value, dateTo)}
              className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2 py-1 font-mono text-xs text-[var(--cd-text)]"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[var(--cd-text-muted)]">
            To
            <input
              type="date"
              value={dateTo}
              onChange={(e) => onDateRangeChange(dateFrom, e.target.value)}
              className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2 py-1 font-mono text-xs text-[var(--cd-text)]"
            />
          </label>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => onDateRangeChange('', '')}
              className="rounded-lg border border-[var(--cd-border)] px-2.5 py-1 text-[11px] text-[var(--cd-text-secondary)] hover:border-[var(--cd-accent)] hover:text-[var(--cd-text)]"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* KPI Grid (Single-Elevation, Zero-Pill, Tabular Numerals) */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <p className="text-xs font-medium text-[var(--cd-text-muted)]">Active Projects</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--cd-text)]">
            {metrics.active_projects}
          </p>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            {metrics.total_logs} daily log{metrics.total_logs === 1 ? '' : 's'} recorded
          </p>
        </div>

        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <p className="text-xs font-medium text-[var(--cd-text-muted)]">Total Crew Hours</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--cd-text)]">
            {metrics.total_hours.toFixed(1)}h
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-[var(--cd-text-muted)]">
            {metrics.regular_hours.toFixed(1)} reg · {metrics.ot_hours.toFixed(1)} OT · {metrics.dt_hours.toFixed(1)} DT
          </p>
        </div>

        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <p className="text-xs font-medium text-[var(--cd-text-muted)]">Recorded Labour Cost</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--cd-text)]">
            {metrics.total_labor_cost_cents !== null
              ? formatCurrency(metrics.total_labor_cost_cents, policy.currency)
              : 'Not configured'}
          </p>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            {metrics.configured_rate_workers}/{metrics.total_workers} workers have hourly rates
          </p>
        </div>

        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <p className="text-xs font-medium text-[var(--cd-text-muted)]">Pending Review</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--cd-text)]">
            {metrics.pending_approvals}
          </p>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            {metrics.open_safety_items} open safety · {metrics.validation_issue_count} critical issues
          </p>
        </div>
      </div>

      {/* Secondary operational summary row */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('workforce')}
          className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] px-5 py-4 text-left transition hover:border-[var(--cd-accent)]"
        >
          <p className="text-xs text-[var(--cd-text-muted)]">Workforce Roster</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--cd-text)]">
            {metrics.total_workers} workers
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('costs')}
          className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] px-5 py-4 text-left transition hover:border-[var(--cd-accent)]"
        >
          <p className="text-xs text-[var(--cd-text-muted)]">Non-Labour Expenses</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--cd-text)]">
            {formatCurrency(metrics.total_expenses_cents, policy.currency)}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('operations')}
          className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] px-5 py-4 text-left transition hover:border-[var(--cd-accent)]"
        >
          <p className="text-xs text-[var(--cd-text-muted)]">Equipment &amp; Materials</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--cd-text)]">
            {metrics.active_equipment} active · {metrics.low_stock_materials} low
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('governance')}
          className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] px-5 py-4 text-left transition hover:border-[var(--cd-accent)]"
        >
          <p className="text-xs text-[var(--cd-text-muted)]">Completed Exports</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--cd-text)]">
            {metrics.exports_completed} bundles
          </p>
        </button>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                Labour Hours by Cost Code
              </h2>
              <p className="text-xs text-[var(--cd-text-muted)]">
                Computed directly from recorded time entries
              </p>
            </div>
          </div>
          {costCodeDist.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-[var(--cd-text-muted)]">
              No time entries recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={costCodeDist}
                  margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="code"
                    tick={{ fill: axisTick, fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisTick, fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: 8,
                      color: tooltipText,
                      fontSize: 12,
                    }}
                    formatter={(value) => {
                      const num = typeof value === 'number' ? value : Number(value ?? 0);
                      return [`${Number.isFinite(num) ? num.toFixed(2) : '0.00'} hrs`, 'Hours'];
                    }}
                  />
                  <Bar dataKey="hours" radius={[4, 4, 0, 0]} maxBarSize={48}>
                    {costCodeDist.map((entry, idx) => (
                      <Cell key={entry.code} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                Daily Hours Breakdown
              </h2>
              <p className="text-xs text-[var(--cd-text-muted)]">
                Regular, overtime, and double-time totals per site date
              </p>
            </div>
          </div>
          {dailyTrend.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-[var(--cd-text-muted)]">
              Add daily logs to plot workforce trends.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dailyTrend}
                  margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: axisTick, fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisTick, fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: 8,
                      color: tooltipText,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="regular" name="Regular" stackId="a" fill="#315d91" maxBarSize={56} />
                  <Bar dataKey="ot" name="Overtime" stackId="a" fill="#c8a96b" maxBarSize={56} />
                  <Bar dataKey="dt" name="Double-Time" stackId="a" fill="#6550a0" radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Portfolio + Anomalies */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[var(--cd-border)] px-5 py-4">
            <h2 className="text-sm font-semibold text-[var(--cd-text)]">Project Portfolio</h2>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--cd-accent)] hover:underline"
            >
              Manage projects
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[11px] font-medium text-[var(--cd-text-muted)]">
                <tr>
                  <th className="px-5 py-2.5">Project</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Hours</th>
                  <th className="px-3 py-2.5 text-right">Progress</th>
                  <th className="px-5 py-2.5 text-right">Budget</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cd-border)]">
                {projectBreakdown.map((p) => (
                  <tr key={p.project_id} className="hover:bg-[var(--cd-surface-subtle)]">
                    <td className="px-5 py-3">
                      <div className="font-medium text-[var(--cd-text)]">{p.project_name}</div>
                      <div className="font-mono text-[11px] text-[var(--cd-text-muted)]">
                        {p.project_id} · {p.log_count} log{p.log_count === 1 ? '' : 's'}
                      </div>
                    </td>
                    <td className="px-3 py-3 capitalize text-[var(--cd-text-secondary)]">
                      {p.status.replace('_', ' ')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--cd-text)]">
                      {p.hours.toFixed(1)}h
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--cd-text-secondary)]">
                      {p.progress_pct}%
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-[var(--cd-text-secondary)]">
                      {p.budget_cents !== null
                        ? formatCurrency(p.budget_cents, policy.currency)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[var(--cd-border)] px-5 py-4">
            <h2 className="text-sm font-semibold text-[var(--cd-text)]">
              Automated Anomaly Checks
            </h2>
            <span className="font-mono text-xs tabular-nums text-[var(--cd-text-muted)]">
              {anomalies.length} found
            </span>
          </div>
          <div className="divide-y divide-[var(--cd-border)]">
            {anomalies.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center text-xs text-[var(--cd-text-muted)]">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                <p>No anomalies, missing cost codes, or duplicate entries detected.</p>
              </div>
            ) : (
              anomalies.slice(0, 8).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onOpenLog(a.log_id)}
                  className="flex w-full items-start gap-3 px-5 py-3 text-left transition hover:bg-[var(--cd-surface-subtle)]"
                >
                  {a.severity === 'critical' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  ) : (
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cd-text-muted)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-[var(--cd-text)]">{a.message}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-[var(--cd-text-muted)]">
                      {a.project_id} · {a.severity} · {a.category.replace(/_/g, ' ')}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
