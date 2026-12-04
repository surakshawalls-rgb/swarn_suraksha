// Operator tool for the rate-alert pipeline. Protected by the same secret as nebula-rate-sync.
//
//   POST { "mode": "test", "token": "<FCM token>" }       -> one test notification to one phone (no log, no DB writes)
//        optional: "style": "premium" | "royal" | "ivory" | "all"   (all = three test notifications, one per look)
//                  "trend": "up" | "down" | "none"                  (shows green / red / no price-change arrows; default up)
//                  "client": "rich" | "legacy"                      (rich = new premium card, legacy = classic system notification)
//   POST { "mode": "broadcast", "force": true|false }      -> send the latest stored rates to every opted-in device
//        optional: "style": "premium" | "royal" | "ivory"   (default: RATE_ALERT_STYLE secret, else premium)
//
// Header: x-sync-secret: <NEBULA_SYNC_SECRET>

import { createClient } from 'npm:@supabase/supabase-js@2';

import { asObject, jsonResponse, secretsMatch } from '../_shared/market-rates.ts';
import { fetchAccessToken, parseServiceAccount, sendToDevices } from '../_shared/fcm.ts';
import { ALERT_STYLES, buildRateAlert, extractAlertRates, parseAlertStyle, type AlertRates } from '../_shared/rate-alert.ts';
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
      const rates = extractAlertRates(rows);
      // Pretend the price moved so the test shows the up / down arrows exactly like a real update.
      const trend = body['trend'] === 'down' ? 'down' : body['trend'] === 'none' ? 'none' : 'up';
      const shift = trend === 'up' ? -1 : 1;
      const previous: AlertRates | null =
        trend === 'none'
          ? null
          : { gold24k: rates.gold24k + shift * 45, gold22k: rates.gold22k + shift * 41.25, silver: rates.silver + shift * 0.5 };
      const styles = body['style'] === 'all' ? [...ALERT_STYLES] : [parseAlertStyle(body['style'])];
      const richTokens = new Set<string>(body['client'] === 'legacy' ? [] : [token]);
      const accessToken = await fetchAccessToken(serviceAccount);

      const results = [];
      for (const style of styles) {
        const alert = buildRateAlert(rates, previous, fetchedAt, { titlePrefix: 'TEST \u00B7 ', style });
        const result = await sendToDevices([token], alert, { projectId: serviceAccount.project_id, accessToken, richTokens });
        results.push({
          style,
          outcome: result.delivered.length === 1 ? 'delivered' : 'not_delivered',
          token_unregistered: result.gone.length === 1,
          rejected: result.failed.length === 1,
          aborted: result.aborted,
        });
      }
      return jsonResponse({ client: body['client'] === 'legacy' ? 'legacy' : 'rich', trend, results });
    }

    if (mode === 'broadcast') {
      const outcome = await notifyRatesUpdated(
        { store: new SupabaseRateAlertStore(db), serviceAccount, style: parseAlertStyle(body['style'] ?? Deno.env.get('RATE_ALERT_STYLE')) },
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