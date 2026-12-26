import { CloudOff, RefreshCw, Trash2, Wifi } from 'lucide-react';
import type { OfflineLogDraft } from '../lib/offlineQueue.ts';

interface OfflineSyncBarProps {
  isOnline: boolean;
  queue: OfflineLogDraft[];
  syncing: boolean;
  onSyncNow: () => void;
  onDiscard: (id: string) => void;
}

export function OfflineSyncBar({
  isOnline,
  queue,
  syncing,
  onSyncNow,
  onDiscard,
}: OfflineSyncBarProps) {
  if (isOnline && queue.length === 0) return null;

  return (
    <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          {isOnline ? (
            <Wifi className="h-4 w-4 text-emerald-500" />
          ) : (
            <CloudOff className="h-4 w-4 text-amber-500" />
          )}
          <span>
            {isOnline
              ? `${queue.length} offline draft(s) ready to sync`
              : `Offline mode — ${queue.length} draft(s) saved locally with duplicate protection`}
          </span>
        </div>
        {isOnline && queue.length > 0 && (
          <button
            type="button"
            disabled={syncing}
            onClick={onSyncNow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/60 bg-amber-500/20 px-3 py-1 font-medium hover:bg-amber-500/30 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        )}
      </div>

      {queue.length > 0 && (
        <div className="mt-2 divide-y divide-amber-500/20">
          {queue.slice(0, 5).map((item) => (
            <div key={item.client_request_id} className="flex items-center justify-between gap-2 py-1.5 text-[11px]">
              <span className="truncate font-mono">
                {item.payload.project_id} · {item.payload.log_date || 'today'} · attempts:{item.attempts}
                {item.last_error ? ` · ${item.last_error}` : ''}
              </span>
              <button
                type="button"
                onClick={() => onDiscard(item.client_request_id)}
                className="p-0.5 hover:text-red-400"
                title="Discard queued draft"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
