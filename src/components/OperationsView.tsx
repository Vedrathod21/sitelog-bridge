import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { EquipmentItem, MaterialRecord, Project, SafetyRecord } from '../lib/models.ts';

interface OperationsViewProps {
  projects: Project[];
  safetyRecords: SafetyRecord[];
  equipment: EquipmentItem[];
  materials: MaterialRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

export function OperationsView({
  projects,
  safetyRecords,
  equipment,
  materials,
  onRefresh,
  onNotify,
}: OperationsViewProps) {
  const [tab, setTab] = useState<'safety' | 'equipment' | 'materials'>('safety');
  const [search, setSearch] = useState('');
  const defaultProj = projects[0]?.project_id || 'PRJ-2026-014';

  // Safety form
  const [sProj, setSProj] = useState(defaultProj);
  const [sType, setSType] = useState<SafetyRecord['type']>('observation');
  const [sSeverity, setSSeverity] = useState<SafetyRecord['severity']>('low');
  const [sTitle, setSTitle] = useState('');
  const [sAssigned, setSAssigned] = useState('');

  // Equipment form
  const [eId, setEId] = useState('');
  const [eName, setEName] = useState('');
  const [eProj, setEProj] = useState(defaultProj);
  const [eStatus, setEStatus] = useState<EquipmentItem['status']>('active');
  const [eHours, setEHours] = useState('0');
  const [eDowntime, setEDowntime] = useState('0');

  // Materials form
  const [mProj, setMProj] = useState(defaultProj);
  const [mName, setMName] = useState('');
  const [mSupplier, setMSupplier] = useState('');
  const [mUnit, setMUnit] = useState('cy');
  const [mQty, setMQty] = useState('');

  useEffect(() => {
    if (projects.length === 0) return;
    const valid = new Set(projects.map((p) => p.project_id));
    if (!valid.has(sProj)) setSProj(projects[0].project_id);
    if (!valid.has(eProj)) setEProj(projects[0].project_id);
    if (!valid.has(mProj)) setMProj(projects[0].project_id);
  }, [projects, sProj, eProj, mProj]);

  const q = search.trim().toLowerCase();

  const filteredSafety = useMemo(
    () =>
      !q
        ? safetyRecords
        : safetyRecords.filter((r) =>
            `${r.title} ${r.project_id} ${r.type} ${r.severity} ${r.assigned_to} ${r.status}`
              .toLowerCase()
              .includes(q),
          ),
    [safetyRecords, q],
  );

  const filteredEquipment = useMemo(
    () =>
      !q
        ? equipment
        : equipment.filter((eq) =>
            `${eq.equipment_id} ${eq.name} ${eq.project_id} ${eq.status}`.toLowerCase().includes(q),
          ),
    [equipment, q],
  );

  const filteredMaterials = useMemo(
    () =>
      !q
        ? materials
        : materials.filter((m) =>
            `${m.item_name} ${m.project_id} ${m.supplier} ${m.status}`.toLowerCase().includes(q),
          ),
    [materials, q],
  );

  const addSafety = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sTitle.trim()) return;
    try {
      await api.addSafety({
        project_id: sProj,
        record_date: new Date().toISOString().slice(0, 10),
        type: sType,
        severity: sSeverity,
        title: sTitle.trim(),
        description: '',
        assigned_to: sAssigned.trim(),
        corrective_action: '',
        status: 'open',
      });
      setSTitle('');
      setSAssigned('');
      await onRefresh();
      onNotify('success', 'Safety record logged.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to log safety record.');
    }
  };

  const addEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eId.trim() || !eName.trim()) return;
    try {
      await api.addEquipment({
        equipment_id: eId.trim(),
        name: eName.trim(),
        category: 'Site Equipment',
        project_id: eProj,
        status: eStatus,
        operating_hours: Number(eHours || 0),
        downtime_hours: Number(eDowntime || 0),
        last_maintenance_date: '',
        next_inspection_date: '',
        notes: '',
      });
      setEId('');
      setEName('');
      setEHours('0');
      setEDowntime('0');
      await onRefresh();
      onNotify('success', 'Equipment saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save equipment.');
    }
  };

  const addMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mName.trim() || !mQty) return;
    try {
      await api.addMaterial({
        project_id: mProj,
        record_date: new Date().toISOString().slice(0, 10),
        item_name: mName.trim(),
        supplier: mSupplier.trim(),
        unit: mUnit.trim() || 'units',
        quantity_received: Number(mQty),
        quantity_used: 0,
        status: 'in_stock',
        notes: '',
      });
      setMName('');
      setMSupplier('');
      setMQty('');
      await onRefresh();
      onNotify('success', 'Material delivery recorded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record material.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['safety', 'equipment', 'materials'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg border px-4 py-2 text-xs font-medium capitalize transition ${
                tab === t
                  ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] text-[var(--cd-text)]'
                  : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
              }`}
            >
              {t === 'safety'
                ? `Safety & Compliance (${safetyRecords.length})`
                : t === 'equipment'
                  ? `Equipment (${equipment.length})`
                  : `Materials (${materials.length})`}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--cd-text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${tab}...`}
            className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
          />
        </div>
      </div>

      {tab === 'safety' && (
        <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
          <form onSubmit={addSafety} className="grid grid-cols-1 gap-3 border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-4 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-2">
              <select value={sProj} onChange={(e) => setSProj(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]">
                {projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_id}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <select value={sType} onChange={(e) => setSType(e.target.value as SafetyRecord['type'])} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 text-xs text-[var(--cd-text)]">
                <option value="observation">observation</option>
                <option value="incident">incident</option>
                <option value="near_miss">near miss</option>
                <option value="toolbox_talk">toolbox talk</option>
                <option value="inspection">inspection</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <select value={sSeverity} onChange={(e) => setSSeverity(e.target.value as SafetyRecord['severity'])} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 text-xs text-[var(--cd-text)]">
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
                <option value="critical">critical</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <input value={sTitle} onChange={(e) => setSTitle(e.target.value)} placeholder="Observation / incident title" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-2">
              <input value={sAssigned} onChange={(e) => setSAssigned(e.target.value)} placeholder="Assigned to" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-1">
              <button type="submit" className="w-full rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509]">Log</button>
            </div>
          </form>
          <div className="divide-y divide-[var(--cd-border)] text-xs">
            {filteredSafety.length === 0 ? (
              <div className="px-5 py-10 text-center text-[var(--cd-text-muted)]">
                {safetyRecords.length === 0
                  ? 'No safety observations or incidents logged yet.'
                  : 'No safety records match your filter.'}
              </div>
            ) : (
              filteredSafety.map((r) => (
                <div key={r.record_id} className="space-y-2 px-5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-medium text-[var(--cd-text)]">{r.title}</span>
                      <span className="ml-2 font-mono text-[11px] text-[var(--cd-text-muted)]">
                        {r.project_id} · {r.type.replace('_', ' ')} · {r.severity} · {r.record_date}
                        {r.assigned_to ? ` · ${r.assigned_to}` : ''}
                      </span>
                    </div>
                    <select
                      value={r.status}
                      onChange={async (e) => {
                        const nextStatus = e.target.value as SafetyRecord['status'];
                        try {
                          await api.updateSafety(r.record_id, nextStatus, r.corrective_action);
                          await onRefresh();
                          onNotify('success', `Safety record marked ${nextStatus.replace('_', ' ')}.`);
                        } catch (err) {
                          onNotify('error', err instanceof Error ? err.message : 'Failed to update safety status.');
                        }
                      }}
                      className="rounded border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2 py-1 text-[11px] text-[var(--cd-text)]"
                    >
                      <option value="open">open</option>
                      <option value="in_review">in review</option>
                      <option value="resolved">resolved</option>
                    </select>
                  </div>
                  <input
                    defaultValue={r.corrective_action}
                    placeholder="Corrective action / follow-up notes (saves on blur)"
                    onBlur={async (e) => {
                      const nextAction = e.target.value.trim();
                      if (nextAction === r.corrective_action) return;
                      try {
                        await api.updateSafety(r.record_id, r.status, nextAction);
                        await onRefresh();
                        onNotify('success', 'Corrective action saved.');
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Failed to save corrective action.');
                      }
                    }}
                    className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-[11px] text-[var(--cd-text-secondary)] focus:border-[var(--cd-accent)] focus:outline-none"
                  />
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'equipment' && (
        <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
          <form onSubmit={addEquipment} className="grid grid-cols-1 gap-3 border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-4 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-2">
              <input value={eId} onChange={(e) => setEId(e.target.value)} placeholder="EQ-001" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-3">
              <input value={eName} onChange={(e) => setEName(e.target.value)} placeholder="Tower Crane / Excavator" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-2">
              <select value={eProj} onChange={(e) => setEProj(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]">
                {projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_id}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <select value={eStatus} onChange={(e) => setEStatus(e.target.value as EquipmentItem['status'])} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 text-xs text-[var(--cd-text)]">
                <option value="active">active</option>
                <option value="idle">idle</option>
                <option value="maintenance">maintenance</option>
                <option value="retired">retired</option>
              </select>
            </div>
            <div className="sm:col-span-1">
              <input type="number" min="0" value={eHours} onChange={(e) => setEHours(e.target.value)} placeholder="Op h" title="Operating hours" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-1">
              <input type="number" min="0" value={eDowntime} onChange={(e) => setEDowntime(e.target.value)} placeholder="Down h" title="Downtime hours" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-1">
              <button type="submit" className="w-full rounded-lg bg-[#c8a96b] px-2 py-1.5 text-xs font-semibold text-[#030509]">Save</button>
            </div>
          </form>
          <div className="divide-y divide-[var(--cd-border)] text-xs">
            {filteredEquipment.length === 0 ? (
              <div className="px-5 py-10 text-center text-[var(--cd-text-muted)]">
                {equipment.length === 0 ? 'No equipment registered yet.' : 'No equipment matches your filter.'}
              </div>
            ) : (
              filteredEquipment.map((eq) => {
                const totalHrs = eq.operating_hours + eq.downtime_hours;
                const utilPct = totalHrs > 0 ? Math.round((eq.operating_hours / totalHrs) * 100) : null;
                return (
                  <div key={eq.equipment_id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <div>
                      <span className="font-mono font-semibold text-[var(--cd-accent)]">{eq.equipment_id}</span>
                      <span className="ml-2 font-medium text-[var(--cd-text)]">{eq.name}</span>
                      <span className="ml-2 text-[var(--cd-text-muted)]">{eq.project_id} · {eq.status}</span>
                    </div>
                    <span className="font-mono tabular-nums text-[var(--cd-text-secondary)]">
                      {eq.operating_hours}h op · {eq.downtime_hours}h down
                      {utilPct !== null ? ` · ${utilPct}% util` : ''}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'materials' && (
        <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
          <form onSubmit={addMaterial} className="grid grid-cols-1 gap-3 border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] p-4 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-2">
              <select value={mProj} onChange={(e) => setMProj(e.target.value)} className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]">
                {projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.project_id}</option>)}
              </select>
            </div>
            <div className="sm:col-span-3">
              <input value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Ready-mix concrete / #5 rebar" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-3">
              <input value={mSupplier} onChange={(e) => setMSupplier(e.target.value)} placeholder="Supplier" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-1.5 text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-1">
              <input type="number" min="0" value={mQty} onChange={(e) => setMQty(e.target.value)} placeholder="Qty" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 font-mono text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-1">
              <input value={mUnit} onChange={(e) => setMUnit(e.target.value)} placeholder="Unit" className="w-full rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 py-1.5 text-xs text-[var(--cd-text)]" />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="w-full rounded-lg bg-[#c8a96b] px-3 py-1.5 text-xs font-semibold text-[#030509]">Receive</button>
            </div>
          </form>
          <div className="divide-y divide-[var(--cd-border)] text-xs">
            {filteredMaterials.length === 0 ? (
              <div className="px-5 py-10 text-center text-[var(--cd-text-muted)]">
                {materials.length === 0 ? 'No material deliveries recorded yet.' : 'No materials match your filter.'}
              </div>
            ) : (
              filteredMaterials.map((m) => {
                const remaining = Math.round((m.quantity_received - m.quantity_used) * 100) / 100;
                return (
                  <div key={m.material_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <span className="font-medium text-[var(--cd-text)]">{m.item_name}</span>
                      <span className="ml-2 text-[var(--cd-text-muted)]">
                        {m.project_id} · {m.supplier || 'Unknown supplier'} · {m.quantity_received} {m.unit} recv ·{' '}
                        <span className={remaining < 0 ? 'text-red-400' : 'text-[var(--cd-text-secondary)]'}>
                          {remaining} {m.unit} left
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1 text-[11px] text-[var(--cd-text-muted)]">
                        Used
                        <input
                          type="number"
                          min="0"
                          step="any"
                          defaultValue={m.quantity_used}
                          onBlur={async (e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val) || val < 0 || val === m.quantity_used) return;
                            try {
                              await api.updateMaterial(m.material_id, { quantity_used: val });
                              await onRefresh();
                              onNotify('success', 'Material usage updated.');
                            } catch (err) {
                              onNotify('error', err instanceof Error ? err.message : 'Failed to update material usage.');
                            }
                          }}
                          className="w-16 rounded border border-[var(--cd-border)] bg-[var(--cd-bg)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--cd-text)]"
                        />
                      </label>
                      <select
                        value={m.status}
                        onChange={async (e) => {
                          const nextStatus = e.target.value as MaterialRecord['status'];
                          try {
                            await api.updateMaterial(m.material_id, { status: nextStatus });
                            await onRefresh();
                            onNotify('success', 'Material status updated.');
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'Failed to update material status.');
                          }
                        }}
                        className="rounded border border-[var(--cd-border)] bg-[var(--cd-bg)] px-2 py-1 text-[11px] text-[var(--cd-text)]"
                      >
                        <option value="received">received</option>
                        <option value="in_stock">in stock</option>
                        <option value="low_stock">low stock</option>
                        <option value="depleted">depleted</option>
                      </select>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
