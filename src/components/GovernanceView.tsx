import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Link2, RefreshCw, Search, Shield, Unplug } from 'lucide-react';
import { api, getClientActor } from '../lib/api.ts';
import type { ConnectorStatus, RoleMeta } from '../lib/api.ts';
import type {
  AuditEvent,
  ExportHistoryRecord,
  ExportTemplateSpec,
  IntegrationSyncLog,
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

function escapeCsvCell(val: string): string {
  const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function GovernanceView({
  events,
  exportHistory,
  templates,
  roles,
  activeRole,
  onChangeRole,
}: GovernanceViewProps) {
  const [auditQuery, setAuditQuery] = useState('');
  const [backupError, setBackupError] = useState<string | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  const [connectors, setConnectors] = useState<ConnectorStatus[]>([]);
  const [syncLogs, setSyncLogs] = useState<IntegrationSyncLog[]>([]);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connectorFeedback, setConnectorFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadConnectors = useCallback(async () => {
    try {
      const res = await api.listConnectors();
      setConnectors(res.connectors);
      setSyncLogs(res.sync_logs);
      setCallbackUrl(res.callback_url);
    } catch {
      // ignore on read-only errors
    }
  }, []);

  useEffect(() => {
    loadConnectors();
  }, [loadConnectors]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnectingId(null);
        setConnectorFeedback({ kind: 'ok', text: 'OAuth connection established.' });
        loadConnectors();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingId(null);
        setConnectorFeedback({
          kind: 'err',
          text: event.data.error || 'OAuth authorization failed.',
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [loadConnectors, stopPolling]);

  const handleConnect = async (c: ConnectorStatus) => {
    setConnectorFeedback(null);
    setConnectingId(c.id);
    try {
      const { url } = await api.getConnectorAuthUrl(c.id);
      const popup = window.open(url, 'oauth_popup', 'width=620,height=720');
      if (!popup) {
        setConnectingId(null);
        setConnectorFeedback({
          kind: 'err',
          text: 'Please allow popups for this site to authorize the connector.',
        });
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingId(null);
        loadConnectors();
      }, 500);
    } catch (err) {
      setConnectingId(null);
      setConnectorFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not initiate OAuth connection.',
      });
    }
  };

  const handleDisconnect = async (c: ConnectorStatus) => {
    try {
      await api.disconnectConnector(c.id);
      setConnectorFeedback({ kind: 'ok', text: `Disconnected ${c.system} session.` });
      await loadConnectors();
    } catch (err) {
      setConnectorFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Disconnect failed.',
      });
    }
  };

  const filteredEvents = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter((ev) =>
      `${ev.actor_name} ${ev.actor_role} ${ev.action} ${ev.summary} ${ev.project_id || ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [events, auditQuery]);

  const handleDownloadBackup = async () => {
    setBackupError(null);
    setDownloadingBackup(true);
    try {
      const actor = getClientActor();
      const res = await fetch('/api/system/backup', {
        headers: {
          'x-sitelog-role': actor.role,
          'x-sitelog-actor': actor.name,
        },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || `Backup denied (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sitelog_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Backup download failed.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleExportAuditCsv = () => {
    const header = 'Timestamp,Actor,Role,Action,EntityType,EntityID,ProjectID,Summary';
    const lines = filteredEvents.map((ev) =>
      [
        ev.timestamp,
        ev.actor_name,
        ev.actor_role,
        ev.action,
        ev.entity_type,
        ev.entity_id,
        ev.project_id || '',
        ev.summary,
      ]
        .map((c) => escapeCsvCell(String(c)))
        .join(','),
    );
    const csv = [header, ...lines].join('\r\n') + '\r\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sitelog_audit_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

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
              Every API mutation checks role permissions on the server. Switch active preview role below to test access boundaries before wiring SSO/Auth (see ROADMAP.md).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
            <button
              type="button"
              onClick={handleDownloadBackup}
              disabled={downloadingBackup}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text-secondary)] hover:border-[var(--cd-accent)] hover:text-[var(--cd-text)] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingBackup ? 'Preparing...' : 'Workspace Backup JSON'}
            </button>
          </div>
        </div>
        {backupError && (
          <div className="border-b border-red-500/30 bg-red-500/10 px-5 py-2 text-xs text-red-400">
            {backupError}
          </div>
        )}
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

      {/* Live Payroll & ERP API Connectors */}
      <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] px-5 py-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
              <Link2 className="h-4 w-4 text-[var(--cd-accent)]" />
              Live Payroll & ERP API Connectors (ADP · Paychex · QuickBooks · Sage · Procore)
            </h3>
            <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
              Server-side OAuth 2.0 + REST dispatchers. Callback URI:{' '}
              <span className="font-mono text-[var(--cd-text-secondary)]">
                {typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : callbackUrl}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={loadConnectors}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-text)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Status
          </button>
        </div>
        {connectorFeedback && (
          <div
            className={`border-b px-5 py-2.5 text-xs ${
              connectorFeedback.kind === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
            }`}
          >
            {connectorFeedback.text}
          </div>
        )}
        <div className="divide-y divide-[var(--cd-border)] text-xs">
          {connectors.map((c) => (
            <div key={c.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[var(--cd-text)]">{c.name}</span>
                  <span className="font-mono text-[10px] text-[var(--cd-accent)]">{c.system}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      c.connected ? 'text-emerald-500' : c.configured ? 'text-sky-400' : 'text-amber-500'
                    }`}
                  >
                    {c.connected
                      ? c.auth_flow === 'client_credentials'
                        ? 'Credentials Ready'
                        : 'Connected'
                      : c.configured
                        ? 'Ready to Connect'
                        : 'Secrets Required'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--cd-text-muted)]">{c.description}</p>
                {!c.configured && c.missing_env.length > 0 && (
                  <p className="mt-1 font-mono text-[10px] text-amber-500">
                    Add in Settings &gt; Secrets: {c.missing_env.join(', ')}
                    {c.extra_env_vars.length > 0 ? ` (optional/required: ${c.extra_env_vars.join(', ')})` : ''}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {c.auth_flow === 'oauth_auth_code' ? (
                  c.oauth_session_active ? (
                    <button
                      type="button"
                      onClick={() => handleDisconnect(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--cd-border)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text-secondary)] hover:border-red-500/40 hover:text-red-400"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                      Disconnect
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!c.configured || connectingId === c.id}
                      onClick={() => handleConnect(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--cd-accent)] bg-[var(--cd-accent-bg)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text)] disabled:opacity-45"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {connectingId === c.id ? 'Authorizing...' : 'Connect OAuth'}
                    </button>
                  )
                ) : (
                  <span className="font-mono text-[10px] text-[var(--cd-text-muted)]">
                    Server-side OAuth2
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
        {syncLogs.length > 0 && (
          <div className="border-t border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] px-5 py-3">
            <p className="mb-2 text-[11px] font-semibold text-[var(--cd-text-secondary)]">
              Recent API Sync Attempts ({syncLogs.length})
            </p>
            <div className="space-y-1 font-mono text-[10px] text-[var(--cd-text-muted)]">
              {syncLogs.slice(0, 8).map((s) => (
                <div key={s.sync_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {s.synced_at.replace('T', ' ').slice(0, 19)} · {s.system} · log #{s.log_id} · key:{s.idempotency_key}
                  </span>
                  <span className={s.status === 'synced' ? 'text-emerald-500' : 'text-amber-500'}>
                    {s.status} {s.http_status ? `(HTTP ${s.http_status})` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Export Templates & History */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)]">
          <div className="border-b border-[var(--cd-border)] px-5 py-4">
            <h3 className="text-sm font-semibold text-[var(--cd-text)]">
              Integration Export Templates
            </h3>
            <p className="text-xs text-[var(--cd-text-muted)]">
              Downloadable CSV import templates paired with the live API connectors above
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] px-5 py-4">
          <h3 className="text-sm font-semibold text-[var(--cd-text)]">
            Immutable Audit Log ({filteredEvents.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--cd-text-muted)]" />
              <input
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Filter audit trail..."
                className="w-48 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] py-1.5 pl-8 pr-3 text-xs text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleExportAuditCsv}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-bg)] px-3 py-1.5 text-xs font-medium text-[var(--cd-text-secondary)] hover:text-[var(--cd-text)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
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
              {filteredEvents.slice(0, 40).map((ev) => (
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
