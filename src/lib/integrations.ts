import crypto from 'node:crypto';
import type { DailyLog, ExportTemplateId } from './models.ts';
import type { ProviderTokenRecord } from './oauthHelpers.ts';
import { getRedirectUri } from './oauthHelpers.ts';

export type ConnectorId =
  | 'adp_workforce'
  | 'paychex_flex'
  | 'quickbooks_time'
  | 'sage_300_cre'
  | 'procore_timecard';

export interface ConnectorSpec {
  id: ConnectorId;
  system: string;
  name: string;
  auth_flow: 'oauth_auth_code' | 'client_credentials';
  authorize_url: string;
  token_url: string;
  token_auth: 'basic' | 'body';
  scope: string;
  env_client_id: string;
  env_client_secret: string;
  extra_env_vars: string[];
  developer_portal: string;
  description: string;
}

export const CONNECTOR_SPECS: ConnectorSpec[] = [
  {
    id: 'adp_workforce',
    system: 'ADP',
    name: 'ADP Workforce Now API',
    auth_flow: 'client_credentials',
    authorize_url: 'https://accounts.adp.com/auth/oauth/v2/authorize',
    token_url: 'https://accounts.adp.com/auth/oauth/v2/token',
    token_auth: 'basic',
    scope: 'api',
    env_client_id: 'ADP_CLIENT_ID',
    env_client_secret: 'ADP_CLIENT_SECRET',
    extra_env_vars: ['ADP_API_BASE_URL'],
    developer_portal: 'https://developers.adp.com',
    description: 'Submits daily crew timecard batches via ADP Time v2 REST API (OAuth 2.0 client credentials).',
  },
  {
    id: 'paychex_flex',
    system: 'Paychex',
    name: 'Paychex Flex API',
    auth_flow: 'client_credentials',
    authorize_url: 'https://api.paychex.com/auth/oauth/v2/authorize',
    token_url: 'https://api.paychex.com/auth/oauth/v2/token',
    token_auth: 'body',
    scope: 'api',
    env_client_id: 'PAYCHEX_CLIENT_ID',
    env_client_secret: 'PAYCHEX_CLIENT_SECRET',
    extra_env_vars: ['PAYCHEX_COMPANY_ID'],
    developer_portal: 'https://developer.paychex.com',
    description: 'Pushes verified payroll hours and pay components to Paychex Flex using company-scoped OAuth 2.0.',
  },
  {
    id: 'quickbooks_time',
    system: 'QuickBooks',
    name: 'QuickBooks Online API',
    auth_flow: 'oauth_auth_code',
    authorize_url: 'https://appcenter.intuit.com/connect/oauth2',
    token_url: 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer',
    token_auth: 'basic',
    scope: 'com.intuit.quickbooks.accounting',
    env_client_id: 'QUICKBOOKS_CLIENT_ID',
    env_client_secret: 'QUICKBOOKS_CLIENT_SECRET',
    extra_env_vars: ['QUICKBOOKS_ENVIRONMENT'],
    developer_portal: 'https://developer.intuit.com',
    description: 'Creates TimeActivity records directly in QuickBooks Online via Intuit OAuth 2.0 popup consent.',
  },
  {
    id: 'sage_300_cre',
    system: 'Sage',
    name: 'Sage Accounting / Job Cost API',
    auth_flow: 'oauth_auth_code',
    authorize_url: 'https://www.sageone.com/oauth2/auth/central?filter=apiv3.1',
    token_url: 'https://oauth.accounting.sage.com/token',
    token_auth: 'body',
    scope: 'full_access',
    env_client_id: 'SAGE_CLIENT_ID',
    env_client_secret: 'SAGE_CLIENT_SECRET',
    extra_env_vars: ['SAGE_API_BASE_URL'],
    developer_portal: 'https://developer.sage.com',
    description: 'Synchronizes job-costed labor summaries with Sage via OAuth 2.0 Authorization Code flow.',
  },
  {
    id: 'procore_timecard',
    system: 'Procore',
    name: 'Procore REST API',
    auth_flow: 'oauth_auth_code',
    authorize_url: 'https://login.procore.com/oauth/authorize',
    token_url: 'https://login.procore.com/oauth/token',
    token_auth: 'body',
    scope: '',
    env_client_id: 'PROCORE_CLIENT_ID',
    env_client_secret: 'PROCORE_CLIENT_SECRET',
    extra_env_vars: ['PROCORE_COMPANY_ID'],
    developer_portal: 'https://developers.procore.com',
    description: 'Posts daily timecard entries directly to Procore projects via OAuth 2.0 popup authorization.',
  },
];

export const CONNECTOR_MAP = new Map<string, ConnectorSpec>(
  CONNECTOR_SPECS.map((s) => [s.id, s]),
);

const ALLOWED_OUTBOUND_HOSTS = new Set([
  'accounts.adp.com',
  'api.adp.com',
  'api.paychex.com',
  'appcenter.intuit.com',
  'oauth.platform.intuit.com',
  'quickbooks.api.intuit.com',
  'sandbox-quickbooks.api.intuit.com',
  'www.sageone.com',
  'oauth.accounting.sage.com',
  'api.accounting.sage.com',
  'login.procore.com',
  'api.procore.com',
  'sandbox.procore.com',
]);

function assertSafeProviderUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Connector endpoints must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_OUTBOUND_HOSTS.has(host)) {
    throw new Error(`Outbound host "${host}" is not on the approved integration allowlist.`);
  }
  return parsed.toString();
}

export function isConnectorConfigured(spec: ConnectorSpec): boolean {
  const id = process.env[spec.env_client_id]?.trim();
  const secret = process.env[spec.env_client_secret]?.trim();
  return Boolean(id && secret);
}

export function buildConnectorStatusList(
  getSessionToken: (providerId: string) => ProviderTokenRecord | null,
) {
  return CONNECTOR_SPECS.map((spec) => {
    const configured = isConnectorConfigured(spec);
    const token = getSessionToken(spec.id);
    const missingEnv: string[] = [];
    if (!process.env[spec.env_client_id]?.trim()) missingEnv.push(spec.env_client_id);
    if (!process.env[spec.env_client_secret]?.trim()) missingEnv.push(spec.env_client_secret);

    return {
      id: spec.id,
      system: spec.system,
      name: spec.name,
      auth_flow: spec.auth_flow,
      configured,
      connected: Boolean(token) || (configured && spec.auth_flow === 'client_credentials'),
      oauth_session_active: Boolean(token),
      realm_id: token?.realmId || null,
      connected_at: token?.connectedAt || null,
      missing_env: missingEnv,
      extra_env_vars: spec.extra_env_vars,
      developer_portal: spec.developer_portal,
      description: spec.description,
    };
  });
}

export function buildAuthorizeUrl(spec: ConnectorSpec, state: string): string {
  const clientId = process.env[spec.env_client_id]?.trim();
  if (!clientId) {
    throw new Error(`${spec.env_client_id} is not configured in Settings > Secrets.`);
  }
  const url = new URL(spec.authorize_url);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', getRedirectUri('/auth/callback'));
  url.searchParams.set('response_type', 'code');
  if (spec.scope) url.searchParams.set('scope', spec.scope);
  url.searchParams.set('state', state);
  return url.toString();
}

export async function exchangeAuthorizationCode(
  spec: ConnectorSpec,
  code: string,
): Promise<{ accessToken: string; refreshToken?: string; expiresAt?: number }> {
  const clientId = process.env[spec.env_client_id]?.trim() || '';
  const clientSecret = process.env[spec.env_client_secret]?.trim() || '';
  if (!clientId || !clientSecret) {
    throw new Error(`Missing ${spec.env_client_id} or ${spec.env_client_secret}.`);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  const bodyParams = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: getRedirectUri('/auth/callback'),
  });

  if (spec.token_auth === 'basic') {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    headers['Authorization'] = `Basic ${basic}`;
  } else {
    bodyParams.set('client_id', clientId);
    bodyParams.set('client_secret', clientSecret);
  }

  const resp = await fetch(assertSafeProviderUrl(spec.token_url), {
    method: 'POST',
    headers,
    body: bodyParams,
    signal: AbortSignal.timeout(12000),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Token exchange failed (${resp.status})`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : undefined,
  };
}

async function fetchClientCredentialsToken(spec: ConnectorSpec): Promise<string> {
  const clientId = process.env[spec.env_client_id]?.trim() || '';
  const clientSecret = process.env[spec.env_client_secret]?.trim() || '';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  const bodyParams = new URLSearchParams({ grant_type: 'client_credentials' });
  if (spec.scope) bodyParams.set('scope', spec.scope);
  if (spec.token_auth === 'basic') {
    headers['Authorization'] = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
  } else {
    bodyParams.set('client_id', clientId);
    bodyParams.set('client_secret', clientSecret);
  }
  const resp = await fetch(assertSafeProviderUrl(spec.token_url), {
    method: 'POST',
    headers,
    body: bodyParams,
    signal: AbortSignal.timeout(12000),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `OAuth client_credentials failed (${resp.status})`);
  }
  return data.access_token;
}

export function buildProviderPayload(connectorId: ConnectorId, log: DailyLog): unknown {
  switch (connectorId) {
    case 'adp_workforce':
      return {
        events: [
          {
            serviceCategoryCode: { codeValue: 'time' },
            eventNameCode: { codeValue: 'timeCard.add' },
            data: {
              transform: {
                effectiveDateTime: `${log.log_date}T00:00:00Z`,
                timeCards: log.entries.map((e) => ({
                  associateOID: e.employee_id,
                  projectCode: log.project_id,
                  laborAllocations: [{ allocationCode: e.cost_code }],
                  dailyEntries: [
                    { date: log.log_date, payCode: 'REG', hours: e.hours_regular },
                    ...(e.hours_ot > 0 ? [{ date: log.log_date, payCode: 'OT', hours: e.hours_ot }] : []),
                    ...(e.hours_dt > 0 ? [{ date: log.log_date, payCode: 'DT', hours: e.hours_dt }] : []),
                  ],
                })),
              },
            },
          },
        ],
      };
    case 'paychex_flex':
      return {
        externalId: `sitelog-${log.log_id}`,
        periodDate: log.log_date,
        projectId: log.project_id,
        earnings: log.entries.map((e) => ({
          workerId: e.employee_id,
          workerName: e.employee_name,
          costCenter: e.cost_code,
          regularHours: e.hours_regular,
          overtimeHours: e.hours_ot,
          doubleTimeHours: e.hours_dt,
          notes: e.notes,
        })),
      };
    case 'quickbooks_time':
      return {
        BatchItemRequest: log.entries.map((e, idx) => ({
          bId: `${log.log_id}-${idx + 1}`,
          operation: 'create',
          TimeActivity: {
            TxnDate: log.log_date,
            NameOf: 'Employee',
            EmployeeRef: { value: e.employee_id, name: e.employee_name },
            Hours: Math.floor(e.total_hours),
            Minutes: Math.round((e.total_hours % 1) * 60),
            Description: `[${log.project_id} · ${e.cost_code}] Reg ${e.hours_regular}h / OT ${e.hours_ot}h / DT ${e.hours_dt}h`,
          },
        })),
      };
    case 'sage_300_cre':
      return {
        reference: `SITELOG-${log.project_id}-${log.log_date}`,
        transaction_date: log.log_date,
        project_id: log.project_id,
        description: `Daily labor allocation (${log.project_name})`,
        lines: log.entries.map((e) => ({
          employee_id: e.employee_id,
          cost_code: e.cost_code,
          regular_hours: e.hours_regular,
          overtime_hours: e.hours_ot,
          double_time_hours: e.hours_dt,
          total_hours: e.total_hours,
        })),
      };
    case 'procore_timecard':
      return {
        timecard_entries: log.entries.map((e) => ({
          date: log.log_date,
          hours: e.total_hours,
          billable: true,
          description: `${log.project_id} ${e.cost_code} — ${e.notes || 'Daily site log'}`,
          employee_id: e.employee_id,
          cost_code_ref: e.cost_code,
          time_type: e.hours_dt > 0 ? 'Double Time' : e.hours_ot > 0 ? 'Overtime' : 'Regular Time',
        })),
      };
  }
}

export function computeSyncIdempotencyKey(connectorId: ConnectorId, log: DailyLog): string {
  return crypto
    .createHash('sha256')
    .update(`${connectorId}|${log.log_id}|${log.log_date}|${log.entries.length}|${log.total_crew_hours}`)
    .digest('hex')
    .slice(0, 20);
}

export function resolveSyncEndpoint(
  spec: ConnectorSpec,
  log: DailyLog,
  token: ProviderTokenRecord | null,
): string {
  switch (spec.id) {
    case 'adp_workforce': {
      const base = (process.env['ADP_API_BASE_URL'] || 'https://api.adp.com').replace(/\/+$/, '');
      return assertSafeProviderUrl(`${base}/events/time/v2/worker-time-cards/add`);
    }
    case 'paychex_flex': {
      const companyId = process.env['PAYCHEX_COMPANY_ID']?.trim();
      if (!companyId) {
        throw new Error('PAYCHEX_COMPANY_ID is not configured in Settings > Secrets.');
      }
      return assertSafeProviderUrl(
        `https://api.paychex.com/companies/${encodeURIComponent(companyId)}/checks`,
      );
    }
    case 'quickbooks_time': {
      const realmId = token?.realmId?.trim();
      if (!realmId) {
        throw new Error('QuickBooks company realmId missing. Reconnect via OAuth popup.');
      }
      const env = (process.env['QUICKBOOKS_ENVIRONMENT'] || 'sandbox').toLowerCase();
      const base =
        env === 'production'
          ? 'https://quickbooks.api.intuit.com'
          : 'https://sandbox-quickbooks.api.intuit.com';
      return assertSafeProviderUrl(
        `${base}/v3/company/${encodeURIComponent(realmId)}/batch`,
      );
    }
    case 'sage_300_cre': {
      const base = (process.env['SAGE_API_BASE_URL'] || 'https://api.accounting.sage.com').replace(/\/+$/, '');
      return assertSafeProviderUrl(`${base}/v3.1/journals`);
    }
    case 'procore_timecard': {
      return assertSafeProviderUrl(
        `https://api.procore.com/rest/v1.0/projects/${encodeURIComponent(log.project_id)}/timecard_entries`,
      );
    }
  }
}

export async function dispatchLiveSync(params: {
  connectorId: ConnectorId;
  log: DailyLog;
  token: ProviderTokenRecord | null;
}): Promise<{
  httpStatus: number;
  endpoint: string;
  idempotencyKey: string;
  externalRef: string | null;
  responseExcerpt: string;
}> {
  const { connectorId, log, token } = params;
  const spec = CONNECTOR_MAP.get(connectorId);
  if (!spec) {
    const err = new Error(`Unknown connector "${connectorId}".`) as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  if (!isConnectorConfigured(spec)) {
    const err = new Error(
      `${spec.name} is not configured. Add ${spec.env_client_id} and ${spec.env_client_secret} in Settings > Secrets to enable live API sync. CSV import templates remain available.`,
    ) as Error & { status?: number; code?: string };
    err.status = 503;
    err.code = 'CONNECTOR_NOT_CONFIGURED';
    throw err;
  }

  let accessToken = token?.accessToken || '';
  if (!accessToken) {
    if (spec.auth_flow === 'client_credentials') {
      accessToken = await fetchClientCredentialsToken(spec);
    } else {
      const err = new Error(
        `${spec.name} requires an active OAuth connection. Click "Connect" in Governance > Live API Connectors first.`,
      ) as Error & { status?: number; code?: string };
      err.status = 401;
      err.code = 'OAUTH_NOT_CONNECTED';
      throw err;
    }
  }

  const endpoint = resolveSyncEndpoint(spec, log, token);
  const idempotencyKey = computeSyncIdempotencyKey(connectorId, log);
  const payload = buildProviderPayload(connectorId, log);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'Idempotency-Key': idempotencyKey,
  };
  const procoreCompanyId = process.env['PROCORE_COMPANY_ID']?.trim();
  if (connectorId === 'procore_timecard' && procoreCompanyId) {
    headers['Procore-Company-Id'] = procoreCompanyId;
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  const text = await resp.text().catch(() => '');
  let externalRef: string | null = null;
  try {
    const parsed = JSON.parse(text) as { id?: string | number; eventId?: string; batchId?: string };
    if (parsed.id !== undefined) externalRef = String(parsed.id);
    else if (parsed.eventId) externalRef = String(parsed.eventId);
    else if (parsed.batchId) externalRef = String(parsed.batchId);
  } catch {
    // Non-JSON response kept safely truncated
  }

  return {
    httpStatus: resp.status,
    endpoint,
    idempotencyKey,
    externalRef,
    responseExcerpt: text.slice(0, 400),
  };
}

export function templateIdToConnectorId(templateId: ExportTemplateId): ConnectorId | null {
  if (CONNECTOR_MAP.has(templateId)) return templateId as ConnectorId;
  return null;
}
