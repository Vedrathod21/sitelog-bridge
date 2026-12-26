export interface OfflineLogDraft {
  client_request_id: string;
  queued_at: string;
  payload: {
    project_id: string;
    project_name: string;
    log_date?: string;
    superintendent?: string;
    weather?: string;
    temperature?: string;
    work_performed?: string;
    delays?: string;
    safety_notes?: string;
  };
  attempts: number;
  last_error: string | null;
}

const STORAGE_KEY = 'sitelog_bridge_offline_queue_v1';

export function makeClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cli-${crypto.randomUUID()}`;
  }
  return `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadOfflineQueue(): OfflineLogDraft[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineLogDraft[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: OfflineLogDraft[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineLog(
  payload: OfflineLogDraft['payload'],
  errorMsg: string | null = null,
): OfflineLogDraft[] {
  const existing = loadOfflineQueue();
  const draft: OfflineLogDraft = {
    client_request_id: makeClientRequestId(),
    queued_at: new Date().toISOString(),
    payload,
    attempts: 1,
    last_error: errorMsg,
  };
  const next = [draft, ...existing].slice(0, 50);
  saveOfflineQueue(next);
  return next;
}

export function removeOfflineDraft(clientRequestId: string): OfflineLogDraft[] {
  const next = loadOfflineQueue().filter((d) => d.client_request_id !== clientRequestId);
  saveOfflineQueue(next);
  return next;
}

export function updateOfflineDraftError(
  clientRequestId: string,
  errorMsg: string,
): OfflineLogDraft[] {
  const next = loadOfflineQueue().map((d) =>
    d.client_request_id === clientRequestId
      ? { ...d, attempts: d.attempts + 1, last_error: errorMsg }
      : d,
  );
  saveOfflineQueue(next);
  return next;
}
