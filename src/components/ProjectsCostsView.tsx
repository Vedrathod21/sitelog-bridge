import { useEffect, useMemo, useState } from 'react';
import { Calendar, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.ts';
import type {
  CostCode,
  CostCodeBudget,
  PayrollPolicy,
  Project,
  ProjectExpense,
  ProjectMilestone,
} from '../lib/models.ts';
import { formatCurrency } from '../lib/models.ts';
import type { CostCodeVarianceRow } from '../lib/intelligenceEngine.ts';

interface ProjectsViewProps {
  projects: Project[];
  milestones: ProjectMilestone[];
  currency: string;
  onRefresh: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

export function ProjectsView({
  projects,
  milestones,
  currency,
  onRefresh,
  onNotify,
}: ProjectsViewProps) {
  const [pId, setPId] = useState('');
  const [pName, setPName] = useState('');
  const [pLocation, setPLocation] = useState('');
  const [pSuper, setPSuper] = useState('');
  const [pBudget, setPBudget] = useState('');
  const [pProgress, setPProgress] = useState('0');

  const [mProject, setMProject] = useState(projects[0]?.project_id || '');
  const [mTitle, setMTitle] = useState('');
  const [mOwner, setMOwner] = useState('');
  const [mStart, setMStart] = useState('');
  const [mDue, setMDue] = useState('');
  const [mDep, setMDep] = useState('');
  const [confirmDeleteMilestoneId, setConfirmDeleteMilestoneId] = useState<string | null>(null);

  useEffect(() => {
    if (projects.length === 0) return;
    if (!projects.some((p) => p.project_id === mProject)) {
      setMProject(projects[0].project_id);
    }
  }, [projects, mProject]);

  const ganttBounds = useMemo(() => {
    const dated = milestones.filter((m) => m.due_date || m.start_date);
    if (dated.length === 0) return null;
    const msTimes: number[] = [];
    for (const m of dated) {
      const s = m.start_date || m.due_date;
      const e = m.due_date || m.start_date || s;
      const st = Date.parse(s);
      const et = Date.parse(e);
      if (Number.isFinite(st)) msTimes.push(st);
      if (Number.isFinite(et)) msTimes.push(et);
    }
    if (msTimes.length === 0) return null;
    const minTs = Math.min(...msTimes);
    const maxTs = Math.max(...msTimes);
    const span = Math.max(maxTs - minTs, 7 * 24 * 60 * 60 * 1000);
    return { minTs, span, dated };
  }, [milestones]);

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pId.trim() || !pName.trim()) return;
    try {
      await api.upsertProject({
        project_id: pId.trim(),
        project_name: pName.trim(),
        location: pLocation.trim(),
        superintendent: pSuper.trim(),
        budget_dollars: pBudget !== '' ? Number(pBudget) : null,
        progress_pct: Number(pProgress || 0),
        status: 'active',
      });
      setPId('');
      setPName('');
      setPLocation('');
      setPSuper('');
      setPBudget('');
      setPProgress('0');
      await onRefresh();
      onNotify('success', 'Project saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save project.');
    }
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mProject || !mTitle.trim()) return;
    try {
      await api.addMilestone({
        project_id: mProject,
        title: mTitle.trim(),
        owner: mOwner.trim(),
        start_date: mStart || undefined,
        due_date: mDue,
        depends_on: mDep ? [mDep] : undefined,
        status: 'in_progress',
        progress_pct: 0,
      });
      setMTitle('');
      setMOwner('');
      setMStart('');
      setMDue('');
      setMDep('');
      await onRefresh();
      onNotify('success', 'Milestone added.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to add milestone.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Add/Update Project */}
      <form
        onSubmit={handleSaveProject}
        className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-12">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">Create or Update Project</h2>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Project ID</label>
          <input value={pId} onChange={(e) => setPId(e.target.value)} placeholder="PRJ-2026-015" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
        </div>
        <div className="sm:col-span-3">
          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Project Name</label>
          <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Harborview Medical Wing" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Location</label>
          <input value={pLocation} onChange={(e) => setPLocation(e.target.value)} placeholder="City / Site" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Budget ({currency})</label>
          <input type="number" min="0" step="100" value={pBudget} onChange={(e) => setPBudget(e.target.value)} placeholder="Optional" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
        </div>
        <div className="sm:col-span-1">
          <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Prog %</label>
          <input type="number" min="0" max="100" value={pProgress} onChange={(e) => setPProgress(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509] hover:bg-[#d9be85]">
            <Plus className="h-3.5 w-3.5" /> Save Project
          </button>
        </div>
      </form>

      {/* Projects Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[11px] text-[var(--cd-text-muted)]">
              <tr>
                <th className="px-5 py-3">Project ID</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Superintendent</th>
                <th className="px-4 py-3 text-right">Progress</th>
                <th className="px-5 py-3 text-right">Budget</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cd-border)]">
              {projects.map((p) => (
                <tr key={p.project_id} className="hover:bg-[var(--cd-surface-subtle)]">
                  <td className="px-5 py-3 font-mono font-semibold text-[var(--cd-accent)]">{p.project_id}</td>
                  <td className="px-4 py-3 font-medium text-[var(--cd-text)]">{p.project_name}</td>
                  <td className="px-4 py-3 text-[var(--cd-text-secondary)]">{p.location || '—'}</td>
                  <td className="px-4 py-3 text-[var(--cd-text-secondary)]">{p.superintendent || '—'}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{p.progress_pct}%</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">
                    {p.budget_cents !== null ? formatCurrency(p.budget_cents, currency) : 'Not set'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Milestones */}
      <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="border-b border-[var(--cd-border)] px-5 py-4">
          <h3 className="text-sm font-semibold text-[var(--cd-text)]">
            Project Milestones ({milestones.length})
          </h3>
        </div>
        <form onSubmit={handleAddMilestone} className="grid grid-cols-1 gap-3 border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Project</label>
            <select value={mProject} onChange={(e) => setMProject(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--cd-text)]">
              {projects.map((p) => (
                <option key={p.project_id} value={p.project_id}>{p.project_id}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Milestone Title</label>
            <input value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="e.g. Level 3 Deck Pour" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Owner</label>
            <input value={mOwner} onChange={(e) => setMOwner(e.target.value)} placeholder="Owner" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Start Date</label>
            <input type="date" value={mStart} onChange={(e) => setMStart(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 text-xs text-[var(--cd-text)]" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Due Date</label>
            <input type="date" value={mDue} onChange={(e) => setMDue(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 text-xs text-[var(--cd-text)]" />
          </div>
          <div className="sm:col-span-1">
            <button type="submit" className="w-full rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509]">Add</button>
          </div>
          {milestones.length > 0 && (
            <div className="sm:col-span-4">
              <label className="mb-1 block text-[10px] text-[var(--cd-text-muted)]">Depends On (Optional)</label>
              <select value={mDep} onChange={(e) => setMDep(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 py-1.5 text-xs text-[var(--cd-text)]">
                <option value="">None</option>
                {milestones.map((ms) => (
                  <option key={ms.milestone_id} value={ms.milestone_id}>
                    {ms.project_id} · {ms.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </form>
        {ganttBounds && (
          <div className="border-b border-[var(--cd-border)] px-5 py-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-[var(--cd-text)]">
              <Calendar className="h-3.5 w-3.5 text-[var(--cd-accent)]" />
              Schedule Timeline (Gantt)
            </div>
            <div className="space-y-2.5">
              {ganttBounds.dated.map((m) => {
                const startTs = Date.parse(m.start_date || m.due_date);
                const endTs = Date.parse(m.due_date || m.start_date || '');
                const safeStart = Number.isFinite(startTs) ? startTs : ganttBounds.minTs;
                const safeEnd = Number.isFinite(endTs) && endTs >= safeStart ? endTs : safeStart + 24 * 60 * 60 * 1000;
                const leftPct = Math.max(0, Math.min(96, ((safeStart - ganttBounds.minTs) / ganttBounds.span) * 100));
                const widthPct = Math.max(4, Math.min(100 - leftPct, ((safeEnd - safeStart) / ganttBounds.span) * 100));
                const barCls =
                  m.status === 'completed'
                    ? 'bg-emerald-500/80'
                    : m.status === 'delayed'
                      ? 'bg-red-500/80'
                      : m.status === 'in_progress'
                        ? 'bg-[#c8a96b]'
                        : 'bg-[#315d91]/80';
                return (
                  <div key={`gantt-${m.milestone_id}`} className="grid grid-cols-12 items-center gap-3 text-[11px]">
                    <div className="col-span-4 truncate text-[var(--cd-text-secondary)] sm:col-span-3">
                      <span className="font-medium text-[var(--cd-text)]">{m.title}</span>
                    </div>
                    <div className="relative col-span-8 h-5 rounded bg-[var(--cd-surface-subtle)] sm:col-span-9">
                      <div
                        className={`absolute top-1 h-3 rounded ${barCls}`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        title={`${m.start_date || m.due_date} → ${m.due_date || m.start_date} (${m.status})`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div className="divide-y divide-[var(--cd-border)]">
          {milestones.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--cd-text-muted)]">No milestones scheduled yet.</div>
          ) : (
            milestones.map((m) => (
              <div key={m.milestone_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
                <div>
                  <span className="font-medium text-[var(--cd-text)]">{m.title}</span>
                  <span className="ml-2 font-mono text-[11px] text-[var(--cd-text-muted)]">
                    {m.project_id} · {m.owner || 'Unassigned'}
                    {m.start_date ? ` · start ${m.start_date}` : ''} · due {m.due_date || '—'}
                    {m.depends_on && m.depends_on.length > 0 ? ` · deps:${m.depends_on.length}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={m.status}
                    onChange={async (e) => {
                      const nextStatus = e.target.value as ProjectMilestone['status'];
                      try {
                        await api.updateMilestone(m.milestone_id, { status: nextStatus });
                        await onRefresh();
                        onNotify('success', 'Milestone status updated.');
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Failed to update milestone.');
                      }
                    }}
                    className="rounded border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2 py-1 text-[11px] text-[var(--cd-text)]"
                  >
                    <option value="pending">pending</option>
                    <option value="in_progress">in progress</option>
                    <option value="completed">completed</option>
                    <option value="delayed">delayed</option>
                  </select>
                  {confirmDeleteMilestoneId === m.milestone_id ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.deleteMilestone(m.milestone_id);
                            setConfirmDeleteMilestoneId(null);
                            await onRefresh();
                            onNotify('success', 'Milestone removed.');
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'Failed to remove milestone.');
                          }
                        }}
                        className="rounded border border-red-500/60 bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-400"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMilestoneId(null)}
                        className="rounded border border-[var(--cd-border)] px-2 py-0.5 text-[10px] text-[var(--cd-text-muted)]"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMilestoneId(m.milestone_id)}
                      className="p-1 text-[var(--cd-text-muted)] hover:text-red-500"
                      aria-label={`Delete ${m.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface CostsViewProps {
  projects: Project[];
  costCodes: CostCode[];
  budgets: CostCodeBudget[];
  expenses: ProjectExpense[];
  varianceRows?: CostCodeVarianceRow[];
  policy: PayrollPolicy;
  onRefresh: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

export function CostsView({
  projects,
  costCodes,
  budgets,
  expenses,
  varianceRows,
  policy,
  onRefresh,
  onNotify,
}: CostsViewProps) {
  const [otMult, setOtMult] = useState(String(policy.ot_multiplier));
  const [dtMult, setDtMult] = useState(String(policy.dt_multiplier));
  const [warnHrs, setWarnHrs] = useState(String(policy.warning_daily_hours));
  const [hardHrs, setHardHrs] = useState(String(policy.hard_daily_limit));

  const [bProject, setBProject] = useState(projects[0]?.project_id || '');
  const [bCode, setBCode] = useState(costCodes[0]?.code || '03-100');
  const [bAmount, setBAmount] = useState('');
  const [bHours, setBHours] = useState('');

  const [exProject, setExProject] = useState(projects[0]?.project_id || '');
  const [exCode, setExCode] = useState(costCodes[0]?.code || '03-300');
  const [exCat, setExCat] = useState<ProjectExpense['category']>('material');
  const [exVendor, setExVendor] = useState('');
  const [exDesc, setExDesc] = useState('');
  const [exAmount, setExAmount] = useState('');
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);

  useEffect(() => {
    setOtMult(String(policy.ot_multiplier));
    setDtMult(String(policy.dt_multiplier));
    setWarnHrs(String(policy.warning_daily_hours));
    setHardHrs(String(policy.hard_daily_limit));
  }, [policy.ot_multiplier, policy.dt_multiplier, policy.warning_daily_hours, policy.hard_daily_limit]);

  useEffect(() => {
    if (projects.length === 0) return;
    const valid = new Set(projects.map((p) => p.project_id));
    if (!valid.has(bProject)) setBProject(projects[0].project_id);
    if (!valid.has(exProject)) setExProject(projects[0].project_id);
  }, [projects, bProject, exProject]);

  useEffect(() => {
    if (costCodes.length === 0) return;
    const validCodes = new Set(costCodes.map((c) => c.code));
    if (!validCodes.has(bCode)) setBCode(costCodes[0].code);
    if (!validCodes.has(exCode)) setExCode(costCodes[0].code);
  }, [costCodes, bCode, exCode]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.updatePolicy({
        ot_multiplier: Number(otMult),
        dt_multiplier: Number(dtMult),
        warning_daily_hours: Number(warnHrs),
        hard_daily_limit: Number(hardHrs),
      });
      await onRefresh();
      onNotify('success', 'Payroll policy updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update policy.');
    }
  };

  const handleAddBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bProject || !bAmount) return;
    try {
      await api.upsertBudget({
        project_id: bProject,
        cost_code: bCode,
        budget_dollars: Number(bAmount),
        planned_hours: Number(bHours || 0),
      });
      setBAmount('');
      setBHours('');
      await onRefresh();
      onNotify('success', 'Cost-code budget saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save budget.');
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exProject || !exVendor.trim() || !exAmount) return;
    try {
      await api.addExpense({
        project_id: exProject,
        cost_code: exCode,
        category: exCat,
        vendor: exVendor.trim(),
        description: exDesc.trim() || exCat,
        amount_dollars: Number(exAmount),
      });
      setExVendor('');
      setExDesc('');
      setExAmount('');
      await onRefresh();
      onNotify('success', 'Project expense recorded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to add expense.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Configurable Payroll Policy */}
      <form onSubmit={handleSavePolicy} className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">Configurable Payroll Policy</h2>
          <p className="text-xs text-[var(--cd-text-muted)]">
            All labour cost calculations use exact integer-cent arithmetic with these multipliers. Configure worker hourly rates in Workforce.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 sm:items-end">
          <div>
            <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">OT Multiplier</label>
            <input type="number" step="0.1" min="1" value={otMult} onChange={(e) => setOtMult(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">DT Multiplier</label>
            <input type="number" step="0.1" min="1" value={dtMult} onChange={(e) => setDtMult(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Warn Hours/Day</label>
            <input type="number" step="0.5" min="4" max="24" value={warnHrs} onChange={(e) => setWarnHrs(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--cd-text-muted)]">Hard Cap/Day</label>
            <input type="number" step="0.5" min="8" max="24" value={hardHrs} onChange={(e) => setHardHrs(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
          </div>
          <button type="submit" className="rounded-lg bg-[#c8a96b] px-4 py-1.5 text-xs font-semibold text-[#030509] hover:bg-[#d9be85]">
            Save Policy
          </button>
        </div>
      </form>

      {/* Cost Code Budgets */}
      <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="border-b border-[var(--cd-border)] px-5 py-4">
          <h3 className="text-sm font-semibold text-[var(--cd-text)]">Cost-Code Budgets ({budgets.length})</h3>
        </div>
        <form onSubmit={handleAddBudget} className="grid grid-cols-1 gap-3 border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-3">
            <select value={bProject} onChange={(e) => setBProject(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--cd-text)]">
              {projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_id}</option>)}
            </select>
          </div>
          <div className="sm:col-span-3">
            <select value={bCode} onChange={(e) => setBCode(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--cd-text)]">
              {costCodes.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.description}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <input type="number" min="0" step="10" value={bAmount} onChange={(e) => setBAmount(e.target.value)} placeholder={`Budget (${policy.currency})`} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
          </div>
          <div className="sm:col-span-2">
            <input type="number" min="0" step="1" value={bHours} onChange={(e) => setBHours(e.target.value)} placeholder="Planned hrs" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="w-full rounded-lg border border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--cd-text)]">Set Budget</button>
          </div>
        </form>
        <div className="divide-y divide-[var(--cd-border)] text-xs">
          {budgets.length === 0 ? (
            <div className="px-5 py-8 text-center text-[var(--cd-text-muted)]">No cost-code budgets configured yet.</div>
          ) : (
            budgets.map((b) => {
              const vRow = varianceRows?.find(
                (v) => v.project_id === b.project_id && v.cost_code === b.cost_code,
              );
              const expenseCents =
                vRow?.expense_cents ??
                expenses
                  .filter((x) => x.project_id === b.project_id && x.cost_code === b.cost_code)
                  .reduce((acc, x) => acc + x.amount_cents, 0);
              const laborCents = vRow?.labor_cost_cents ?? null;
              const spentCents = expenseCents + (laborCents ?? 0);
              const varianceCents = b.budget_cents - spentCents;
              const utilPct =
                b.budget_cents > 0 ? Math.round((spentCents / b.budget_cents) * 100) : null;
              return (
                <div key={`${b.project_id}|${b.cost_code}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <div>
                    <span className="font-mono font-semibold text-[var(--cd-text)]">
                      {b.project_id} · {b.cost_code}
                    </span>
                    <span className="ml-2 text-[11px] text-[var(--cd-text-muted)]">
                      {b.planned_hours}h planned
                    </span>
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-[var(--cd-text-secondary)]">
                    Budget {formatCurrency(b.budget_cents, policy.currency)} · Exp{' '}
                    {formatCurrency(expenseCents, policy.currency)}
                    {laborCents !== null ? ` · Labor ${formatCurrency(laborCents, policy.currency)}` : ''} ·{' '}
                    <span className={varianceCents < 0 ? 'text-red-400' : 'text-emerald-500'}>
                      {varianceCents < 0 ? 'Over ' : 'Rem '}
                      {formatCurrency(Math.abs(varianceCents), policy.currency)}
                    </span>
                    {utilPct !== null ? ` (${utilPct}%)` : ''}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Project Expenses */}
      <div className="rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="border-b border-[var(--cd-border)] px-5 py-4">
          <h3 className="text-sm font-semibold text-[var(--cd-text)]">Project Expenses ({expenses.length})</h3>
        </div>
        <form onSubmit={handleAddExpense} className="grid grid-cols-1 gap-3 border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-2">
            <select value={exProject} onChange={(e) => setExProject(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]">
              {projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_id}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <select value={exCode} onChange={(e) => setExCode(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]">
              {costCodes.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <select value={exCat} onChange={(e) => setExCat(e.target.value as ProjectExpense['category'])} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 text-xs text-[var(--cd-text)]">
              <option value="material">material</option>
              <option value="equipment">equipment</option>
              <option value="subcontractor">subcontractor</option>
              <option value="overhead">overhead</option>
              <option value="other">other</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <input value={exVendor} onChange={(e) => setExVendor(e.target.value)} placeholder="Vendor" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 py-1.5 text-xs text-[var(--cd-text)]" />
          </div>
          <div className="sm:col-span-2">
            <input type="number" step="0.01" min="0.01" value={exAmount} onChange={(e) => setExAmount(e.target.value)} placeholder="Amount" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="w-full rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509]">Record</button>
          </div>
          <div className="sm:col-span-12">
            <input value={exDesc} onChange={(e) => setExDesc(e.target.value)} placeholder="Expense description / invoice reference" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
          </div>
        </form>
        <div className="divide-y divide-[var(--cd-border)] text-xs">
          {expenses.length === 0 ? (
            <div className="px-5 py-8 text-center text-[var(--cd-text-muted)]">No non-labour expenses recorded yet.</div>
          ) : (
            expenses.map((ex) => (
              <div key={ex.expense_id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div>
                  <span className="font-medium text-[var(--cd-text)]">{ex.vendor}</span>
                  <span className="ml-2 text-[var(--cd-text-muted)]">
                    {ex.description} · {ex.project_id} · {ex.cost_code} · {ex.expense_date}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold tabular-nums text-[var(--cd-text)]">
                    {formatCurrency(ex.amount_cents, policy.currency)}
                  </span>
                  {confirmDeleteExpenseId === ex.expense_id ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.deleteExpense(ex.expense_id);
                            setConfirmDeleteExpenseId(null);
                            await onRefresh();
                            onNotify('success', 'Expense deleted.');
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'Failed to delete expense.');
                          }
                        }}
                        className="rounded border border-red-500/60 bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-400"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteExpenseId(null)}
                        className="rounded border border-[var(--cd-border)] px-2 py-0.5 text-[10px] text-[var(--cd-text-muted)]"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteExpenseId(ex.expense_id)}
                      className="p-1 text-[var(--cd-text-muted)] hover:text-red-500"
                      aria-label={`Delete expense ${ex.vendor}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
