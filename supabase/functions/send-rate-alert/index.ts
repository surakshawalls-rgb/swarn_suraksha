// Operator tool for the rate-alert pipeline. Protected by the same secret as nebula-rate-sync.
//
//   POST { "mode": "test", "token": "<FCM token>" }       -> one test notification to one phone (no log, no DB writes)
//   POST { "mode": "broadcast", "force": true|false }      -> send the latest stored rates to every opted-in device
//
// Header: x-sync-secret: <NEBULA_SYNC_SECRET>

import { createClient } from 'npm:@supabase/supabase-js@2';

import { asObject, jsonResponse, secretsMatch } from '../_shared/market-rates.ts';
import { fetchAccessToken, parseServiceAccount, sendToDevices } from '../_shared/fcm.ts';
import { buildRateAlert, extractAlertRates } from '../_shared/rate-alert.ts';
import {
  loadLatestRates,
  notifyRatesUpdated,
  SupabaseRateAlertStore,
  type DbClient,
} from '../_shared/rate-push.ts';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const expected = Deno.env.get('NEBULA_SYNC_SECRET');
  const supplied = req.headers.get('x-sync-secret') ?? '';
  if (!expected || !supplied || !(await secretsMatch(supplied, expected))) {
    return jsonResponse({ error: 'UNAUTHORIZED' }, 401);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const city = Deno.env.get('NEBULA_DEFAULT_CITY');
  if (!url || !key || !city) return jsonResponse({ error: 'CONFIGURATION_ERROR' }, 503);

  let serviceAccount;
  try {
    serviceAccount = parseServiceAccount(Deno.env.get('FIREBASE_SERVICE_ACCOUNT'));
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : 'FCM_CONFIG_INVALID' }, 503);
  }

  const body = asObject(await req.json().catch(() => null));
  const mode = body['mode'];

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as DbClient;

  try {
    const { rows, fetchedAt } = await loadLatestRates(db, city);

    if (mode === 'test') {
      const token = body['token'];
      if (typeof token !== 'string' || token.length < 100) return jsonResponse({ error: 'TOKEN_REQUIRED' }, 400);
      const alert = buildRateAlert(extractAlertRates(rows), null, fetchedAt, { titlePrefix: 'TEST \u00B7 ' });
      const accessToken = await fetchAccessToken(serviceAccount);
      const result = await sendToDevices([token], alert, { projectId: serviceAccount.project_id, accessToken });
      return jsonResponse({
        outcome: result.delivered.length === 1 ? 'delivered' : 'not_delivered',
        token_unregistered: result.gone.length === 1,
        rejected: result.failed.length === 1,
        aborted: result.aborted,
      });
    }

    if (mode === 'broadcast') {
      const outcome = await notifyRatesUpdated(
        { store: new SupabaseRateAlertStore(db), serviceAccount },
        { rows, syncRunId: null, trigger: 'manual', force: body['force'] === true, updatedAt: fetchedAt },
      );
      return jsonResponse(outcome);
    }

    return jsonResponse({ error: 'MODE_NOT_SUPPORTED' }, 400);
  } catch (error) {
    console.error('send-rate-alert failed', error instanceof Error ? error.message : 'UNKNOWN');
    return jsonResponse({ error: error instanceof Error ? error.message : 'UNKNOWN_ERROR' }, 502);
  }
});