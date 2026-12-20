// Firebase Cloud Messaging (HTTP v1) sender for the "gold & silver rates updated" push.
// No Deno-only APIs are used (WebCrypto + fetch only) so the unit tests can run this file under Node.
//
// Must stay in sync with the Android app:
//   - RATE_CHANNEL_ID  = MainActivity.RATE_CHANNEL_ID
//   - VIBRATE_TIMINGS  = MainActivity.RATE_VIBRATION
//   - rich payload     = RateMessagingService / RateNotificationRenderer (data-only message, the app draws the card)

import type { RateAlert } from './rate-alert.ts';

/** Same id as MainActivity.RATE_CHANNEL_ID. Change both together (Android freezes a channel's sound once created). */
export const RATE_CHANNEL_ID = 'rate_alerts_v1';
/** res/raw/rate_chime.* (name without extension). Used by the classic notification on older app versions. */
export const RATE_SOUND = 'rate_chime';
/** wait, buzz, pause, buzz, pause, long buzz. Same pattern as MainActivity.RATE_VIBRATION (ms). */
export const VIBRATE_TIMINGS = ['0s', '0.35s', '0.15s', '0.35s', '0.15s', '0.6s'];
/** A rate alert older than this is worthless (a newer one replaces it), so FCM may drop it instead of delivering it late. */
const ALERT_TTL = '21600s';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export type FcmClient = 'legacy' | 'rich';
export type FetchFn = typeof fetch;

export interface FcmMessage {
  message: {
    token: string;
    notification?: { title: string; body: string };
    data: Record<string, string>;
    android: {
      priority: 'HIGH';
      ttl: string;
      notification?: {
        channel_id: string;
        sound: string;
        default_sound: boolean;
        default_vibrate_timings: boolean;
        vibrate_timings: string[];
        notification_priority: 'PRIORITY_HIGH';
        visibility: 'PUBLIC';
      };
    };
  };
}

export interface SendOptions {
  projectId: string;
  accessToken: string;
  fetchFn?: FetchFn;
  sleep?: (ms: number) => Promise<void>;
  /** Tokens whose app version can draw the rich card (data-only message). Everyone else gets the classic notification. */
  richTokens?: ReadonlySet<string>;
  /** Parallel requests. Default 20. */
  concurrency?: number;
  /** Epoch ms. No new request starts after this moment. */
  deadlineAt?: number;
}

export interface SendResult {
  delivered: string[];
  /** FCM says the token is dead (app uninstalled / token expired): safe to delete. */
  gone: string[];
  /** FCM rejected this token's message (counts as a strike for that device). */
  failed: string[];
  /** FCM was unavailable for this token even after retries (not the device's fault: no strike). */
  transient: string[];
  /** Tokens that were never classified because the run was aborted. */
  skipped: number;
  aborted: 'auth' | 'deadline' | null;
}

// ---------------------------------------------------------------------------------------------
// Service account
// ---------------------------------------------------------------------------------------------

export function parseServiceAccount(raw: string | undefined | null): ServiceAccount {
  if (!raw || !raw.trim()) throw new Error('FCM_NOT_CONFIGURED');
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('FCM_CONFIG_INVALID');
  }
  const projectId = parsed?.['project_id'];
  const clientEmail = parsed?.['client_email'];
  const privateKey = parsed?.['private_key'];
  if (typeof projectId !== 'string' || typeof clientEmail !== 'string' || typeof privateKey !== 'string') {
    throw new Error('FCM_CONFIG_INVALID');
  }
  // Secrets pasted through a shell often arrive with literal "\n" instead of real newlines.
  const key = privateKey.includes('\\n') ? privateKey.replace(/\\n/g, '\n') : privateKey;
  if (!key.includes('BEGIN PRIVATE KEY')) throw new Error('FCM_CONFIG_INVALID');
  return { project_id: projectId, client_email: clientEmail, private_key: key };
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function pemToDer(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/g, '').replace(/-----END PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const binary = atob(body);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** Signed RS256 JWT that Google exchanges for a short-lived OAuth access token. */
export async function createJwtAssertion(account: ServiceAccount, nowSeconds: number = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = base64Url(utf8(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = base64Url(
    utf8(JSON.stringify({ iss: account.client_email, scope: FCM_SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600 })),
  );
  const signingInput = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(account.private_key) as unknown as ArrayBuffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, utf8(signingInput) as unknown as ArrayBuffer));
  return `${signingInput}.${base64Url(signature)}`;
}

export async function fetchAccessToken(account: ServiceAccount, fetchFn: FetchFn = fetch): Promise<string> {
  const assertion = await createJwtAssertion(account);
  const response = await fetchFn(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
  });
  if (!response.ok) throw new Error('FCM_AUTH_FAILED');
  const json = (await response.json().catch(() => null)) as { access_token?: unknown } | null;
  if (!json || typeof json.access_token !== 'string' || !json.access_token) throw new Error('FCM_AUTH_FAILED');
  return json.access_token;
}

// ---------------------------------------------------------------------------------------------
// Message
// ---------------------------------------------------------------------------------------------

/** Earlier renderers print prices and purity directly onto the bitmap. Use a text preview until 1.5. */
export function isRichClient(appVersion: string | null | undefined): boolean {
  if (typeof appVersion !== 'string') return false;
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(appVersion.trim());
  if (!match) return false;
  const major = Number(match[1]);
  const minor = Number(match[2] ?? 0);
  return major > 1 || (major === 1 && minor >= 5);
}

/**
 * rich:   data-only, HIGH priority. The app's RateMessagingService draws the premium card (works with the app closed).
 * legacy: classic system notification (title/body + channel + chime + vibration) for app versions without the renderer.
 * Both are HIGH priority so Android delivers them immediately even in Doze (phone idle / screen off).
 */
export function buildFcmMessage(token: string, alert: RateAlert, client: FcmClient = 'legacy'): FcmMessage {
  if (client === 'rich') {
    return { message: { token, data: { ...alert.data }, android: { priority: 'HIGH', ttl: ALERT_TTL } } };
  }
  return {
    message: {
      token,
      notification: { title: alert.title, body: alert.body },
      data: { type: "rate_preview", url: alert.data.url, test: alert.data.test },
      android: {
        priority: 'HIGH',
        ttl: ALERT_TTL,
        notification: {
          channel_id: RATE_CHANNEL_ID,
          sound: RATE_SOUND,
          default_sound: false,
          default_vibrate_timings: false,
          vibrate_timings: [...VIBRATE_TIMINGS],
          notification_priority: 'PRIORITY_HIGH',
          visibility: 'PUBLIC',
        },
      },
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------------------------

type Outcome = 'delivered' | 'gone' | 'failed' | 'transient' | 'auth';

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const MAX_ATTEMPTS = 3;

function isUnregistered(status: number, body: unknown): boolean {
  const error = (body as { error?: { status?: string; details?: Array<{ errorCode?: string }> } } | null)?.error;
  if (error?.details?.some((d) => d?.errorCode === 'UNREGISTERED')) return true;
  return status === 404 || error?.status === 'NOT_FOUND' || error?.status === 'UNREGISTERED';
}

async function sendOne(
  token: string,
  alert: RateAlert,
  client: FcmClient,
  opts: SendOptions,
  fetchFn: FetchFn,
  sleep: (ms: number) => Promise<void>,
): Promise<Outcome> {
  const url = `https://fcm.googleapis.com/v1/projects/${opts.projectId}/messages:send`;
  const body = JSON.stringify(buildFcmMessage(token, alert, client));

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let response: Response | null = null;
    try {
      response = await fetchFn(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.accessToken}`, 'Content-Type': 'application/json' },
        body,
      });
    } catch {
      response = null; // network error: retry
    }

    if (response) {
      if (response.ok) return 'delivered';
      const json = await response.json().catch(() => null);
      if (response.status === 401) return 'auth';
      if (isUnregistered(response.status, json)) return 'gone';
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable) return 'failed';
    }

    if (attempt < MAX_ATTEMPTS - 1) await sleep(400 * 2 ** attempt);
  }
  return 'transient';
}

export async function sendToDevices(tokens: string[], alert: RateAlert, opts: SendOptions): Promise<SendResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  const result: SendResult = { delivered: [], gone: [], failed: [], transient: [], skipped: 0, aborted: null };

  let next = 0;
  const worker = async () => {
    while (result.aborted === null) {
      if (opts.deadlineAt !== undefined && Date.now() >= opts.deadlineAt) {
        result.aborted ??= 'deadline';
        return;
      }
      const index = next++;
      if (index >= tokens.length) return;
      const token = tokens[index];
      const client: FcmClient = opts.richTokens?.has(token) ? 'rich' : 'legacy';
      const outcome = await sendOne(token, alert, client, opts, fetchFn, sleep);
      if (outcome === 'auth') {
        result.aborted = 'auth';
        return;
      }
      if (outcome === 'delivered') result.delivered.push(token);
      else if (outcome === 'gone') result.gone.push(token);
      else if (outcome === 'failed') result.failed.push(token);
      else result.transient.push(token);
    }
  };

  const workers = Math.max(1, Math.min(opts.concurrency ?? 20, tokens.length || 1));
  await Promise.all(Array.from({ length: workers }, () => worker()));

  result.skipped = tokens.length - result.delivered.length - result.gone.length - result.failed.length - result.transient.length;
  return result;
}