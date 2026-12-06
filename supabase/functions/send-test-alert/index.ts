// "Test rate notification" button in the app (More menu).
//
//   POST { "token": "<this phone's FCM token>" }  ->  one TEST notification with the latest saved rates, to that phone only.
//
// No secret is needed, so the app can call it, but it is deliberately narrow:
//   - it only sends to a token that is already registered (and active) in ss_push_devices,
//   - it sends to exactly that one token (never a broadcast),
//   - it is throttled to one test per token every 30 seconds,
//   - it writes nothing to the notification log, so it never affects the real 9 AM / 1 PM alerts.
//
// Deploy with:  supabase functions deploy send-test-alert --no-verify-jwt

import { createClient } from 'npm:@supabase/supabase-js@2';

import { fetchAccessToken, isRichClient, parseServiceAccount, sendToDevices } from '../_shared/fcm.ts';
import { buildRateAlert, extractAlertRates, parseAlertStyle } from '../_shared/rate-alert.ts';
import { loadLatestRates, SupabaseRateAlertStore, type DbClient } from '../_shared/rate-push.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const THROTTLE_MS = 30_000;
const lastTest = new Map<string, number>();

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = body?.token;
  if (typeof token !== 'string' || token.length < 100 || token.length > 4096 || !/^[A-Za-z0-9_:.-]+$/.test(token)) {
    return reply({ error: 'TOKEN_REQUIRED' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const city = Deno.env.get('NEBULA_DEFAULT_CITY');
  if (!url || !key || !city) return reply({ error: 'CONFIGURATION_ERROR' }, 503);

  let serviceAccount;
  try {
    serviceAccount = parseServiceAccount(Deno.env.get('FIREBASE_SERVICE_ACCOUNT'));
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : 'FCM_CONFIG_INVALID' }, 503);
  }

  const now = Date.now();
  const previousTest = lastTest.get(token);
  if (previousTest !== undefined && now - previousTest < THROTTLE_MS) return reply({ error: 'RATE_LIMITED' }, 429);
  lastTest.set(token, now);
  if (lastTest.size > 500) for (const [k, t] of lastTest) if (now - t > THROTTLE_MS) lastTest.delete(k);

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as DbClient;

  try {
    const { data: device, error: deviceError } = await db
      .from('ss_push_devices')
      .select('app_version,is_active')
      .eq('fcm_token', token)
      .maybeSingle();
    if (deviceError) return reply({ error: 'DEVICE_READ_FAILED' }, 502);
    if (!device || device.is_active !== true) return reply({ error: 'TOKEN_NOT_REGISTERED' }, 404);

    const { rows, fetchedAt } = await loadLatestRates(db, city);
    const rates = extractAlertRates(rows);
    const previous = await new SupabaseRateAlertStore(db).lastSentRates().catch(() => null);
    const alert = buildRateAlert(rates, previous, fetchedAt, {
      titlePrefix: 'TEST \u00B7 ',
      style: parseAlertStyle(Deno.env.get('RATE_ALERT_STYLE')),
    });

    const accessToken = await fetchAccessToken(serviceAccount);
    const richTokens = new Set<string>(isRichClient(device.app_version == null ? null : String(device.app_version)) ? [token] : []);
    const result = await sendToDevices([token], alert, { projectId: serviceAccount.project_id, accessToken, richTokens });

    if (result.delivered.length === 1) return reply({ outcome: 'delivered' });
    if (result.gone.length === 1) {
      await db.rpc('ss_push_record_results', { p_ok: [], p_failed: [], p_gone: [token] });
      return reply({ error: 'TOKEN_GONE' }, 410);
    }
    return reply({ outcome: 'not_delivered', rejected: result.failed.length === 1, aborted: result.aborted });
  } catch (error) {
    console.error('send-test-alert failed', error instanceof Error ? error.message : 'UNKNOWN');
    return reply({ error: error instanceof Error ? error.message : 'UNKNOWN_ERROR' }, 502);
  }
});