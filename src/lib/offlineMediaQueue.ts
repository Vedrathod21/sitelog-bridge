export interface OfflineMediaUpload {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  blob: Blob;
  project_id: string;
  project_name: string;
  log_date: string;
  allow_duplicate: boolean;
  queued_at: string;
  attempts: number;
  last_error: string | null;
}

const DB_NAME = 'sitelog_bridge_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'ocr_uploads';

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser context.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });
}

function makeMediaId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `media-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export async function enqueueOfflineMedia(params: {
  file: File;
  project_id: string;
  project_name: string;
  log_date: string;
  allow_duplicate?: boolean;
  last_error?: string | null;
}): Promise<OfflineMediaUpload> {
  const db = await openMediaDb();
  const entry: OfflineMediaUpload = {
    id: makeMediaId(),
    filename: params.file.name,
    mime_type: params.file.type || 'application/octet-stream',
    size_bytes: params.file.size,
    blob: params.file.slice(0, params.file.size, params.file.type || 'application/octet-stream'),
    project_id: params.project_id,
    project_name: params.project_name,
    log_date: params.log_date,
    allow_duplicate: Boolean(params.allow_duplicate),
    queued_at: new Date().toISOString(),
    attempts: params.last_error ? 1 : 0,
    last_error: params.last_error ?? null,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store file offline.'));
  });
  db.close();
  return entry;
}

export async function listOfflineMedia(): Promise<OfflineMediaUpload[]> {
  try {
    const db = await openMediaDb();
    const items = await new Promise<OfflineMediaUpload[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineMediaUpload[]) || []);
      req.onerror = () => reject(req.error || new Error('Failed to read offline uploads.'));
    });
    db.close();
    return items.sort((a, b) => b.queued_at.localeCompare(a.queued_at));
  } catch {
    return [];
  }
}

export async function removeOfflineMedia(id: string): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete offline upload.'));
  });
  db.close();
}

export async function updateOfflineMediaError(id: string, errorMessage: string): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result as OfflineMediaUpload | undefined;
      if (!existing) return;
      store.put({
        ...existing,
        attempts: (existing.attempts || 0) + 1,
        last_error: errorMessage,
      });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to update offline upload status.'));
  });
  db.close();
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read binary upload from IndexedDB.'));
    reader.readAsDataURL(blob);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
