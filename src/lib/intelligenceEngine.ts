import { computeEntryLaborCostCents, todayIso } from './models.ts';
import type {
  AnomalyItem,
  CostCodeBudget,
  DailyLog,
  EquipmentItem,
  MaterialRecord,
  PayrollPolicy,
  Project,
  ProjectExpense,
  ProjectMilestone,
  SafetyRecord,
  Worker,
} from './models.ts';

export type SignalBasis = 'verified_fact' | 'calculated_estimate';
export type SignalSeverity = 'info' | 'warning' | 'critical';
export type HealthStatus = 'healthy' | 'watch' | 'at_risk';

export interface IntelligenceSignal {
  id: string;
  basis: SignalBasis;
  severity: SignalSeverity;
  category: 'schedule' | 'budget' | 'labor' | 'safety' | 'materials' | 'equipment' | 'governance';
  project_id: string | null;
  title: string;
  detail: string;
  recommendation: string;
}

export interface ProjectHealthSummary {
  project_id: string;
  project_name: string;
  status: Project['status'];
  health: HealthStatus;
  health_score: number;
  factors: string[];
  total_hours: number;
  ot_share_pct: number | null;
  labor_cost_cents: number | null;
  expense_cents: number;
  actual_cost_cents: number | null;
  budget_cents: number | null;
  budget_utilization_pct: number | null;
  overdue_milestones: number;
  delayed_milestones: number;
  open_safety_items: number;
  high_safety_items: number;
  delayed_logs: number;
  pending_approvals: number;
  critical_anomalies: number;
}

export interface CostCodeVarianceRow {
  project_id: string;
  cost_code: string;
  budget_cents: number;
  planned_hours: number;
  actual_hours: number;
  labor_cost_cents: number | null;
  expense_cents: number;
  actual_cost_cents: number;
  variance_cents: number;
  utilization_pct: number | null;
}

export interface SiteIntelligenceReport {
  generated_at: string;
  reference_date: string;
  project_health: ProjectHealthSummary[];
  cost_code_variance: CostCodeVarianceRow[];
  signals: IntelligenceSignal[];
  totals: {
    healthy_projects: number;
    watch_projects: number;
    at_risk_projects: number;
    overdue_milestones: number;
    critical_signals: number;
    warning_signals: number;
  };
  methodology_note: string;
}

export function buildSiteIntelligence(input: {
  projects: Project[];
  milestones: ProjectMilestone[];
  logs: DailyLog[];
  workers: Worker[];
  budgets: CostCodeBudget[];
  expenses: ProjectExpense[];
  safetyRecords: SafetyRecord[];
  equipment: EquipmentItem[];
  materials: MaterialRecord[];
  anomalies: AnomalyItem[];
  policy: PayrollPolicy;
  referenceDate?: string;
}): SiteIntelligenceReport {
  const refDate = input.referenceDate || todayIso();
  const workerMap = new Map(input.workers.map((w) => [w.employee_id, w]));
  const signals: IntelligenceSignal[] = [];

  // Pre-aggregate labor hours and integer-cent labor costs by project & project|cost_code
  const projHours = new Map<string, { regH: number; otH: number; dtH: number }>();
  const projLabor = new Map<string, { hasRate: boolean; cents: number }>();
  const ccAgg = new Map<string, { hoursH: number; hasRate: boolean; laborCents: number }>();

  for (const log of input.logs) {
    const ph = projHours.get(log.project_id) ?? { regH: 0, otH: 0, dtH: 0 };
    const pl = projLabor.get(log.project_id) ?? { hasRate: false, cents: 0 };

    for (const e of log.entries) {
      const r = Math.round(e.hours_regular * 100);
      const ot = Math.round(e.hours_ot * 100);
      const dt = Math.round(e.hours_dt * 100);
      ph.regH += r;
      ph.otH += ot;
      ph.dtH += dt;

      const lc = computeEntryLaborCostCents(e, workerMap.get(e.employee_id), input.policy);
      if (lc !== null) {
        pl.hasRate = true;
        pl.cents += lc;
      }

      const ccKey = `${log.project_id}|${e.cost_code}`;
      const ca = ccAgg.get(ccKey) ?? { hoursH: 0, hasRate: false, laborCents: 0 };
      ca.hoursH += r + ot + dt;
      if (lc !== null) {
        ca.hasRate = true;
        ca.laborCents += lc;
      }
      ccAgg.set(ccKey, ca);
    }

    projHours.set(log.project_id, ph);
    projLabor.set(log.project_id, pl);
  }

  // Cost-code variance combining real non-labor expenses + real configured labor costs
  const costCodeVariance: CostCodeVarianceRow[] = input.budgets.map((b) => {
    const expenseCents = input.expenses
      .filter((ex) => ex.project_id === b.project_id && ex.cost_code === b.cost_code)
      .reduce((acc, ex) => acc + ex.amount_cents, 0);
    const ca = ccAgg.get(`${b.project_id}|${b.cost_code}`);
    const laborCents = ca?.hasRate ? ca.laborCents : null;
    const actualCostCents = expenseCents + (laborCents ?? 0);
    const varianceCents = b.budget_cents - actualCostCents;
    const utilPct =
      b.budget_cents > 0 ? Math.round((actualCostCents / b.budget_cents) * 100) : null;

    if (b.budget_cents > 0 && varianceCents < 0) {
      signals.push({
        id: `cc-over-${b.project_id}-${b.cost_code}`,
        basis: 'verified_fact',
        severity: 'critical',
        category: 'budget',
        project_id: b.project_id,
        title: `Cost code ${b.cost_code} over budget`,
        detail: `${b.project_id} spent ${((actualCostCents / b.budget_cents) * 100).toFixed(0)}% of budgeted ${b.cost_code} allocation (over by $${(Math.abs(varianceCents) / 100).toFixed(2)}).`,
        recommendation: 'Review recorded expenses and labor allocations with the project manager before approving further charges.',
      });
    } else if (utilPct !== null && utilPct >= 85) {
      signals.push({
        id: `cc-warn-${b.project_id}-${b.cost_code}`,
        basis: 'calculated_estimate',
        severity: 'warning',
        category: 'budget',
        project_id: b.project_id,
        title: `Cost code ${b.cost_code} approaching budget limit`,
        detail: `${utilPct}% of the ${b.cost_code} budget is already consumed on ${b.project_id}.`,
        recommendation: 'Forecast remaining work hours and material deliveries to prevent overrun.',
      });
    }

    return {
      project_id: b.project_id,
      cost_code: b.cost_code,
      budget_cents: b.budget_cents,
      planned_hours: b.planned_hours,
      actual_hours: (ca?.hoursH ?? 0) / 100,
      labor_cost_cents: laborCents,
      expense_cents: expenseCents,
      actual_cost_cents: actualCostCents,
      variance_cents: varianceCents,
      utilization_pct: utilPct,
    };
  });

  // Per-project health evaluation (deterministic, transparent scoring)
  const projectHealth: ProjectHealthSummary[] = input.projects.map((p) => {
    const pLogs = input.logs.filter((l) => l.project_id === p.project_id);
    const pMs = input.milestones.filter((m) => m.project_id === p.project_id);
    const pSafety = input.safetyRecords.filter((s) => s.project_id === p.project_id);
    const pAnoms = input.anomalies.filter((a) => a.project_id === p.project_id);
    const ph = projHours.get(p.project_id) ?? { regH: 0, otH: 0, dtH: 0 };
    const pl = projLabor.get(p.project_id) ?? { hasRate: false, cents: 0 };
    const totalH = ph.regH + ph.otH + ph.dtH;
    const otSharePct =
      totalH > 0 ? Math.round(((ph.otH + ph.dtH) / totalH) * 1000) / 10 : null;

    const expenseCents = input.expenses
      .filter((x) => x.project_id === p.project_id)
      .reduce((acc, x) => acc + x.amount_cents, 0);
    const laborCostCents = pl.hasRate ? pl.cents : null;
    const actualCostCents =
      laborCostCents !== null || expenseCents > 0
        ? (laborCostCents ?? 0) + expenseCents
        : null;
    const budgetUtilPct =
      p.budget_cents !== null && p.budget_cents > 0 && actualCostCents !== null
        ? Math.round((actualCostCents / p.budget_cents) * 100)
        : null;

    const overdueMilestones = pMs.filter(
      (m) => m.status !== 'completed' && m.due_date && m.due_date < refDate,
    ).length;
    const delayedMilestones = pMs.filter((m) => m.status === 'delayed').length;
    const openSafety = pSafety.filter((s) => s.status !== 'resolved').length;
    const highSafety = pSafety.filter(
      (s) => s.status !== 'resolved' && (s.severity === 'high' || s.severity === 'critical'),
    ).length;
    const delayedLogs = pLogs.filter((l) => l.delays.trim().length > 0).length;
    const pendingApprovals = pLogs.filter(
      (l) => l.status === 'draft' || l.status === 'submitted',
    ).length;
    const criticalAnomalies = pAnoms.filter((a) => a.severity === 'critical').length;

    let score = 100;
    const factors: string[] = [];

    if (overdueMilestones > 0) {
      score -= Math.min(35, overdueMilestones * 15);
      factors.push(`${overdueMilestones} overdue milestone${overdueMilestones === 1 ? '' : 's'}`);
      signals.push({
        id: `ms-overdue-${p.project_id}`,
        basis: 'verified_fact',
        severity: 'critical',
        category: 'schedule',
        project_id: p.project_id,
        title: `${overdueMilestones} overdue milestone${overdueMilestones === 1 ? '' : 's'} on ${p.project_id}`,
        detail: `${p.project_name} has incomplete milestone(s) with due dates prior to ${refDate}.`,
        recommendation: 'Re-baseline milestone dates or reallocate crew capacity to recover schedule.',
      });
    }
    if (delayedMilestones > 0) {
      score -= Math.min(20, delayedMilestones * 10);
      factors.push(`${delayedMilestones} milestone${delayedMilestones === 1 ? '' : 's'} marked delayed`);
    }
    if (highSafety > 0) {
      score -= Math.min(40, highSafety * 20);
      factors.push(`${highSafety} open high/critical safety item${highSafety === 1 ? '' : 's'}`);
      signals.push({
        id: `safety-hi-${p.project_id}`,
        basis: 'verified_fact',
        severity: 'critical',
        category: 'safety',
        project_id: p.project_id,
        title: `${highSafety} open high/critical safety item${highSafety === 1 ? '' : 's'}`,
        detail: `${p.project_name} has unresolved high or critical safety records requiring human review.`,
        recommendation: 'Assign corrective actions and verify closure with the safety officer.',
      });
    }
    if (criticalAnomalies > 0) {
      score -= Math.min(30, criticalAnomalies * 10);
      factors.push(`${criticalAnomalies} critical log anomaly${criticalAnomalies === 1 ? '' : 'ies'}`);
    }
    if (budgetUtilPct !== null && budgetUtilPct > 100) {
      score -= 30;
      factors.push(`actual recorded spend at ${budgetUtilPct}% of project budget`);
    } else if (budgetUtilPct !== null && budgetUtilPct >= 85) {
      score -= 10;
      factors.push(`actual recorded spend at ${budgetUtilPct}% of project budget`);
    }
    if (otSharePct !== null && otSharePct >= 20) {
      score -= 10;
      factors.push(`OT/DT share at ${otSharePct}% of total hours`);
      signals.push({
        id: `ot-spike-${p.project_id}`,
        basis: 'calculated_estimate',
        severity: 'warning',
        category: 'labor',
        project_id: p.project_id,
        title: `Elevated overtime share (${otSharePct}%) on ${p.project_id}`,
        detail: `Overtime and double-time represent ${otSharePct}% of recorded hours (${((ph.otH + ph.dtH) / 100).toFixed(1)}h of ${(totalH / 100).toFixed(1)}h).`,
        recommendation: 'Verify shift staffing and task sequencing to limit avoidable overtime premiums.',
      });
    }
    if (pendingApprovals > 0) {
      score -= Math.min(15, pendingApprovals * 5);
      factors.push(`${pendingApprovals} unapproved daily log${pendingApprovals === 1 ? '' : 's'}`);
      signals.push({
        id: `pending-appr-${p.project_id}`,
        basis: 'verified_fact',
        severity: 'info',
        category: 'governance',
        project_id: p.project_id,
        title: `${pendingApprovals} daily log${pendingApprovals === 1 ? '' : 's'} awaiting approval`,
        detail: `Payroll exports remain gated until authorized personnel approve these records.`,
        recommendation: 'Review flagged entries and sign off in Daily Logs before payroll export.',
      });
    }
    if (delayedLogs > 0) {
      factors.push(`${delayedLogs} log${delayedLogs === 1 ? '' : 's'} noting field delays`);
      signals.push({
        id: `delay-log-${p.project_id}`,
        basis: 'verified_fact',
        severity: 'warning',
        category: 'schedule',
        project_id: p.project_id,
        title: `Field delays recorded on ${p.project_id}`,
        detail: `${delayedLogs} daily log${delayedLogs === 1 ? '' : 's'} on ${p.project_name} contain recorded delay notes.`,
        recommendation: 'Review delay root causes and update impacted milestones.',
      });
    }

    const healthScore = Math.max(0, Math.min(100, score));
    const health: HealthStatus =
      healthScore >= 80 ? 'healthy' : healthScore >= 55 ? 'watch' : 'at_risk';

    return {
      project_id: p.project_id,
      project_name: p.project_name,
      status: p.status,
      health,
      health_score: healthScore,
      factors: factors.length > 0 ? factors : ['No active risk indicators in recorded data'],
      total_hours: totalH / 100,
      ot_share_pct: otSharePct,
      labor_cost_cents: laborCostCents,
      expense_cents: expenseCents,
      actual_cost_cents: actualCostCents,
      budget_cents: p.budget_cents,
      budget_utilization_pct: budgetUtilPct,
      overdue_milestones: overdueMilestones,
      delayed_milestones: delayedMilestones,
      open_safety_items: openSafety,
      high_safety_items: highSafety,
      delayed_logs: delayedLogs,
      pending_approvals: pendingApprovals,
      critical_anomalies: criticalAnomalies,
    };
  });

  // Materials low-stock / depleted alerts
  for (const m of input.materials) {
    const remaining = Math.round((m.quantity_received - m.quantity_used) * 100) / 100;
    if (m.status === 'low_stock' || m.status === 'depleted' || remaining < 0) {
      signals.push({
        id: `mat-${m.material_id}`,
        basis: 'verified_fact',
        severity: m.status === 'depleted' || remaining < 0 ? 'critical' : 'warning',
        category: 'materials',
        project_id: m.project_id,
        title: `${m.item_name} (${m.status.replace('_', ' ')})`,
        detail: `${m.project_id}: ${remaining} ${m.unit} remaining (${m.quantity_received} received, ${m.quantity_used} used).`,
        recommendation: 'Verify physical stock count and issue a restock order if needed.',
      });
    }
  }

  // Equipment maintenance & downtime alerts
  for (const eq of input.equipment) {
    const total = eq.operating_hours + eq.downtime_hours;
    const downtimePct = total > 0 ? Math.round((eq.downtime_hours / total) * 100) : 0;
    if (eq.status === 'maintenance' || (total >= 8 && downtimePct >= 25)) {
      signals.push({
        id: `eq-${eq.equipment_id}`,
        basis: total >= 8 && downtimePct >= 25 ? 'calculated_estimate' : 'verified_fact',
        severity: eq.status === 'maintenance' ? 'warning' : 'info',
        category: 'equipment',
        project_id: eq.project_id,
        title: `${eq.equipment_id} ${eq.name} (${eq.status})`,
        detail: `${eq.operating_hours}h operating, ${eq.downtime_hours}h downtime${total > 0 ? ` (${downtimePct}% downtime)` : ''}.`,
        recommendation: 'Confirm maintenance turnaround and backup equipment availability.',
      });
    }
  }

  const sevRank: Record<SignalSeverity, number> = { critical: 0, warning: 1, info: 2 };
  signals.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  return {
    generated_at: new Date().toISOString(),
    reference_date: refDate,
    project_health: projectHealth,
    cost_code_variance: costCodeVariance,
    signals,
    totals: {
      healthy_projects: projectHealth.filter((p) => p.health === 'healthy').length,
      watch_projects: projectHealth.filter((p) => p.health === 'watch').length,
      at_risk_projects: projectHealth.filter((p) => p.health === 'at_risk').length,
      overdue_milestones: projectHealth.reduce((s, p) => s + p.overdue_milestones, 0),
      critical_signals: signals.filter((s) => s.severity === 'critical').length,
      warning_signals: signals.filter((s) => s.severity === 'warning').length,
    },
    methodology_note:
      'All scores and alerts are computed deterministically from stored workspace records. Labor costs include only workers with configured hourly rates; unconfigured rates are excluded rather than estimated.',
  };
}
