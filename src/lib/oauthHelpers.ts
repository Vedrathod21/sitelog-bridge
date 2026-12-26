import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 2000;

export interface PendingOAuthState {
  providerId: string;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

export interface ProviderTokenRecord {
  accessToken: string;
  refreshToken?: string;
  realmId?: string;
  expiresAt?: number;
  connectedAt: string;
}

interface SessionBucket {
  tokens: Record<string, ProviderTokenRecord>;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __sitelogOAuthStates?: Map<string, PendingOAuthState>;
  __sitelogOAuthSessions?: Map<string, SessionBucket>;
};

const pendingStates = (globalStore.__sitelogOAuthStates ??= new Map());
const sessionBuckets = (globalStore.__sitelogOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://localhost:3000';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getAppUrl(): string {
  const raw =
    process.env['APP_URL'] && process.env['APP_URL'] !== 'MY_APP_URL'
      ? process.env['APP_URL']
      : process.env['VERCEL_PROJECT_PRODUCTION_URL'] ||
        process.env['VERCEL_URL'] ||
        'http://localhost:3000';
  return normalizeBaseUrl(raw);
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  const allowed = new Set<string>([getExpectedOrigin()]);
  for (const host of [process.env['VERCEL_PROJECT_PRODUCTION_URL'], process.env['VERCEL_URL']]) {
    if (host) {
      try {
        allowed.add(new URL(normalizeBaseUrl(host)).origin);
      } catch {
        // ignore invalid env value
      }
    }
  }
  return allowed.has(originHeader);
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(providerId: string): {
  state: string;
  nonce: string;
} {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    providerId,
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: true; providerId: string } | { valid: false } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { valid: false };
  }
  return { valid: true, providerId: entry.providerId };
}

export function saveProviderToken(
  sessionId: string,
  providerId: string,
  record: ProviderTokenRecord,
): void {
  const now = Date.now();
  for (const [k, b] of sessionBuckets.entries()) {
    if (b.expiresAt <= now) sessionBuckets.delete(k);
  }
  while (sessionBuckets.size >= MAX_SESSIONS) {
    const oldest = sessionBuckets.keys().next().value;
    if (!oldest) break;
    sessionBuckets.delete(oldest);
  }
  const existing = sessionBuckets.get(sessionId);
  const bucket: SessionBucket = existing || {
    tokens: {},
    expiresAt: now + SESSION_TTL_MS,
  };
  bucket.tokens[providerId] = record;
  bucket.expiresAt = now + SESSION_TTL_MS;
  sessionBuckets.set(sessionId, bucket);
}

export function getProviderToken(
  sessionId: string | undefined,
  providerId: string,
): ProviderTokenRecord | null {
  if (!sessionId) return null;
  const bucket = sessionBuckets.get(sessionId);
  if (!bucket) return null;
  if (bucket.expiresAt <= Date.now()) {
    sessionBuckets.delete(sessionId);
    return null;
  }
  const rec = bucket.tokens[providerId];
  if (!rec) return null;
  if (rec.expiresAt && rec.expiresAt <= Date.now()) {
    return null;
  }
  return rec;
}

export function deleteProviderToken(
  sessionId: string | undefined,
  providerId: string,
): void {
  if (!sessionId) return;
  const bucket = sessionBuckets.get(sessionId);
  if (!bucket) return;
  delete bucket.tokens[providerId];
}

export function renderOAuthCallbackHtml(
  success: boolean,
  providerId?: string,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', providerId: providerId || '' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        providerId: providerId || '',
        error: errorMessage || 'Authentication failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Connection successful. This window will close automatically.'
    : 'Connection failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>OAuth Callback</title></head>
  <body style="font-family:system-ui,sans-serif;padding:24px;background:#030509;color:#e2e8f0;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
