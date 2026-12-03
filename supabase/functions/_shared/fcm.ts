// Minimal Firebase Cloud Messaging (HTTP v1) client.
// Uses only web-standard APIs (fetch, crypto.subtle, btoa) so it runs on Supabase Edge (Deno) and in Node tests.

import type { RateAlert } from './rate-alert.ts';

/** Must match MainActivity.RATE_CHANNEL_ID. Channel sound/vibration are frozen once created: bump the suffix to change them. */
export const RATE_CHANNEL_ID = 'rate_alerts_v1';
/** android/app/src/main/res/raw/rate_chime.ogg (no extension here). Used on Android < 8, where the channel does not exist. */
export const RATE_SOUND = 'rate_chime';
/** Same pattern as the channel in MainActivity: wait, buzz, pause, buzz, pause, long buzz. */
export const VIBRATE_TIMINGS = ['0s', '0.35s', '0.15s', '0.35s', '0.15s', '0.6s'];

const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export function parseServiceAccount(raw: string | undefined | null): ServiceAccount {
  if (!raw) throw new Error('FCM_NOT_CONFIGURED');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('FCM_CONFIG_INVALID');
  }
  const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const projectId = obj['project_id'];
  const clientEmail = obj['client_email'];
  const rawKey = obj['private_key'];
  if (typeof projectId !== 'string' || typeof clientEmail !== 'string' || typeof rawKey !== 'string') {
    throw new Error('FCM_CONFIG_INVALID');
  }
  // Keys pasted through some shells keep literal "\n" sequences.
  const privateKey = rawKey.includes('\n') ? rawKey : rawKey.replace(/\\n/g, '\n');
  if (!privateKey.includes('BEGIN PRIVATE KEY')) throw new Error('FCM_CONFIG_INVALID');
  return { project_id: projectId, client_email: clientEmail, private_key: privateKey };
}

function base64url(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const binary = atob(body);
  const buffer = new ArrayBuffer(binary.length);
  const der = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) der[i] = binary.charCodeAt(i);
  return buffer;
}

export async function createJwtAssertion(sa: ServiceAccount, nowSec: number): Promise<string> {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({ iss: sa.client_email, scope: FCM_SCOPE, aud: TOKEN_URI, iat: nowSec, exp: nowSec + 3600 }),
  );
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`)),
  );
  return `${header}.${claims}.${base64url(signature)}`;
}

export async function fetchAccessToken(
  sa: ServiceAccount,
  fetchFn: typeof fetch = fetch,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const assertion = await createJwtAssertion(sa, nowSec);
  const response = await fetchFn(TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('FCM_AUTH_FAILED');
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const token = json?.['access_token'];
  if (typeof token !== 'string' || !token) throw new Error('FCM_AUTH_FAILED');
  return token;
}

/** The message body for one device. Sound + vibration + high priority are what make the phone ring and buzz. */
export function buildFcmMessage(deviceToken: string, alert: RateAlert) {
  return {
    message: {
      token: deviceToken,
      notification: { title: alert.title, body: alert.body },
      data: alert.data,
      android: {
        priority: 'HIGH',
        ttl: '21600s', // a rate alert is stale after ~6 hours
        collapse_key: 'rate_update',
        notification: {
          channel_id: RATE_CHANNEL_ID, // Android 8+: channel carries the chime + vibration
          sound: RATE_SOUND, // Android 7: per-notification sound
          vibrate_timings: VIBRATE_TIMINGS, // Android 7: per-notification vibration
          default_sound: false,
          default_vibrate_timings: false,
          icon: 'ic_stat_rate',
          color: '#C9A227',
          tag: 'rate_update', // a newer alert replaces the previous one instead of stacking
          notification_priority: 'PRIORITY_HIGH',
          visibility: 'PUBLIC',
        },
      },
    },
  };
}

export interface SendResult {
  delivered: string[];
  /** Token no longer valid (app uninstalled / token rotated): safe to delete. */
  gone: string[];
  /** Rejected for this token specifically (counts a strike, never deleted immediately). */
  failed: string[];
  /** Could not be delivered because of a temporary problem: no penalty. */
  transient: string[];
  /** Never attempted because the run was aborted. */
  skipped: number;
  aborted: null | 'auth' | 'deadline';
}

export interface SendOptions {
  projectId: string;
  accessToken: string;
  fetchFn?: typeof fetch;
  concurrency?: number;
  /** Epoch ms. No new sends are started after this moment. */
  deadlineAt?: number;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

type Outcome = 'delivered' | 'gone' | 'failed' | 'transient' | 'abort-auth';

async function errorInfo(response: Response): Promise<{ status: string; code: string }> {
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const error = (json?.['error'] ?? {}) as Record<string, unknown>;
  const details = Array.isArray(error['details']) ? (error['details'] as Record<string, unknown>[]) : [];
  const code = details.map((d) => d?.['errorCode']).find((c) => typeof c === 'string');
  return { status: String(error['status'] ?? ''), code: typeof code === 'string' ? code : '' };
}

export async function sendToDevices(tokens: string[], alert: RateAlert, options: SendOptions): Promise<SendResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxRetries = options.maxRetries ?? 2;
  const url = `https://fcm.googleapis.com/v1/projects/${options.projectId}/messages:send`;

  const result: SendResult = { delivered: [], gone: [], failed: [], transient: [], skipped: 0, aborted: null };

  async function sendOne(token: string): Promise<Outcome> {
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await fetchFn(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${options.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(buildFcmMessage(token, alert)),
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        if (attempt >= maxRetries) return 'transient';
        await sleep(500 * 2 ** attempt);
        continue;
      }

      if (response.ok) return 'delivered';

      const info = await errorInfo(response);
      if (info.code === 'UNREGISTERED' || response.status === 404) return 'gone';
      if (info.code === 'SENDER_ID_MISMATCH' || response.status === 400) return 'failed';
      // Authentication / permission problems affect every device: stop instead of hammering FCM.
      if (response.status === 401 || response.status === 403) return 'abort-auth';

      // 429 / 5xx: retry with backoff, then give up without penalising the device.
      if (attempt >= maxRetries) return 'transient';
      const retryAfter = Number(response.headers.get('retry-after'));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : 500 * 2 ** attempt);
    }
  }

  let next = 0;
  async function worker(): Promise<void> {
    while (result.aborted === null) {
      if (options.deadlineAt !== undefined && Date.now() >= options.deadlineAt) {
        result.aborted = 'deadline';
        return;
      }
      const index = next++;
      if (index >= tokens.length) return;
      const token = tokens[index];
      const outcome = await sendOne(token);
      if (outcome === 'abort-auth') {
        result.aborted = 'auth';
        return;
      }
      if (outcome === 'delivered') result.delivered.push(token);
      else if (outcome === 'gone') result.gone.push(token);
      else if (outcome === 'failed') result.failed.push(token);
      else result.transient.push(token);
    }
  }

  const poolSize = Math.max(1, Math.min(options.concurrency ?? 20, tokens.length || 1));
  await Promise.all(Array.from({ length: poolSize }, () => worker()));

  const handled = result.delivered.length + result.gone.length + result.failed.length + result.transient.length;
  result.skipped = tokens.length - handled;
  return result;
}