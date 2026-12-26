import { Check, Shield } from 'lucide-react';
import type { RoleMeta } from '../lib/api.ts';
import type {
  AuditEvent,
  ExportHistoryRecord,
  ExportTemplateSpec,
  UserRole,
} from '../lib/models.ts';

interface GovernanceViewProps {
  events: AuditEvent[];
  exportHistory: ExportHistoryRecord[];
  templates: ExportTemplateSpec[];
  roles: RoleMeta[];
  activeRole: UserRole;
  onChangeRole: (role: UserRole) => void;
}

export function GovernanceView({
  events,
  exportHistory,
  templates,
  roles,
  activeRole,
  onChangeRole,
}: GovernanceViewProps) {
  return (
    <div className="space-y-6">
      {/* Role Policy Matrix + Preview Role Switcher */}
      <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
              <Shield className="h-4 w-4 text-[var(--cd-accent)]" />
              Backend RBAC Permission Matrix
            </h2>
            <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
              Every API mutation checks role permissions on the server. Switch active preview role below to test access boundaries before wiring SSO/Auth.
            </p>
          </div>
          <select
            value={activeRole}
            onChange={(e) => onChangeRole(e.target.value as UserRole)}
            className="rounded-lg border border-[var(--cd-accent)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text)]"
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                Active role: {r.label}
              </option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[11px] text-[var(--cd-text-muted)]">
              <tr>
                <th className="px-5 py-2.5">Role</th>
                <th className="px-3 py-2.5 text-center">Write Logs</th>
                <th className="px-3 py-2.5 text-center">Approve</th>
                <th className="px-3 py-2.5 text-center">Export</th>
                <th className="px-3 py-2.5 text-center">Projects</th>
                <th className="px-3 py-2.5 text-center">Costs</th>
                <th className="px-3 py-2.5 text-center">Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cd-border)]">
              {roles.map((r) => {
                const has = (p: string) => r.permissions.includes(p as never);
                return (
                  <tr key={r.id} className={r.id === activeRole ? 'bg-[var(--cd-accent-bg)]' : ''}>
                    <td className="px-5 py-2.5 font-medium text-[var(--cd-text)]">{r.label}</td>
                    {(['logs:write', 'logs:approve', 'exports:run', 'projects:write', 'costs:write', 'settings:write'] as const).map((perm) => (
                      <td key={perm} className="px-3 py-2.5 text-center">
                        {has(perm) ? (
                          <Check className="mx-auto h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <span className="text-[var(--cd-text-muted)]">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Export Templates & History */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
          <div className="border-b border-[var(--cd-border)] px-5 py-4">
            <h3 className="text-sm font-semibold text-[var(--cd-text)]">
              Integration Export Templates
            </h3>
            <p className="text-xs text-[var(--cd-text-muted)]">
              Schema-mapped CSV file templates (no live external API connectors claimed)
            </p>
          </div>
          <div className="divide-y divide-[var(--cd-border)] text-xs">
            {templates.map((t) => (
              <div key={t.id} className="px-5 py-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--cd-text)]">{t.name}</span>
                  <span className="font-mono text-[10px] text-[var(--cd-accent)]">{t.system}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--cd-text-muted)]">{t.description}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
          <div className="border-b border-[var(--cd-border)] px-5 py-4">
            <h3 className="text-sm font-semibold text-[var(--cd-text)]">
              Export History ({exportHistory.length})
            </h3>
            <p className="text-xs text-[var(--cd-text-muted)]">
              Tracks idempotency keys and completed bundle downloads
            </p>
          </div>
          <div className="divide-y divide-[var(--cd-border)] text-xs">
            {exportHistory.length === 0 ? (
              <div className="px-5 py-10 text-center text-[var(--cd-text-muted)]">No exports run yet.</div>
            ) : (
              exportHistory.slice(0, 12).map((h) => (
                <div key={h.export_id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[var(--cd-text)]">{h.filename}</span>
                    <span className="font-mono text-[10px] text-emerald-500">{h.status}</span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--cd-text-muted)]">
                    {h.project_id} · {h.template_id} · {h.record_count} rows · key:{h.idempotency_key}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Immutable Audit Trail */}
      <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="border-b border-[var(--cd-border)] px-5 py-4">
          <h3 className="text-sm font-semibold text-[var(--cd-text)]">
            Immutable Audit Log ({events.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[11px] text-[var(--cd-text-muted)]">
              <tr>
                <th className="px-5 py-2.5">Timestamp</th>
                <th className="px-3 py-2.5">Actor</th>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-5 py-2.5">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cd-border)]">
              {events.slice(0, 30).map((ev) => (
                <tr key={ev.audit_id}>
                  <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11px] tabular-nums text-[var(--cd-text-muted)]">
                    {ev.timestamp.replace('T', ' ').slice(0, 19)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[var(--cd-text)]">
                    {ev.actor_name} <span className="text-[var(--cd-text-muted)]">({ev.actor_role})</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[var(--cd-accent)]">
                    {ev.action}
                  </td>
                  <td className="px-5 py-2.5 text-[var(--cd-text-secondary)]">{ev.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
