// Sends the "gold & silver rates updated" push to every opted-in device.
// The orchestration depends on a small store interface so it can be unit-tested without Supabase.

import {
  buildRateAlert,
  extractAlertRates,
  ratesEqual,
  type AlertRates,
  type AlertStyle,
  type RateAlert,
  type RateRow,
} from './rate-alert.ts';
import { fetchAccessToken, isRichClient, sendToDevices, type SendResult, type ServiceAccount } from './fcm.ts';

export interface ActiveDevice {
  token: string;
  /** App versionName reported at registration (null for very old installs). */
  appVersion: string | null;
}

export type RunStatus = 'sending' | 'sent' | 'partial' | 'failed' | 'skipped_unchanged' | 'no_devices';
export type Trigger = 'scheduled_sync' | 'manual';

export interface RateAlertStore {
  /** Inserts the log row. Returns 'duplicate' when this sync run was already handled (unique sync_run_id). */
  claimRun(input: { syncRunId: number | null; trigger: Trigger; status: RunStatus; alert: RateAlert }): Promise<{ id: number } | 'duplicate'>;
  lastSentRates(): Promise<AlertRates | null>;
  listActiveDevices(): Promise<ActiveDevice[]>;
  recordResults(results: { ok: string[]; failed: string[]; gone: string[] }): Promise<void>;
  finishRun(id: number, summary: { status: RunStatus; recipients: number; delivered: number; failed: number; pruned: number }): Promise<void>;
}

export interface NotifyInput {
  rows: RateRow[];
  syncRunId: number | null;
  trigger: Trigger;
  /** Send even when prices are identical to the last alert. */
  force?: boolean;
  updatedAt?: Date;
}

export interface NotifyDeps {
  store: RateAlertStore;
  serviceAccount: ServiceAccount;
  fetchFn?: typeof fetch;
  /** Look of the rich notification card. Defaults to DEFAULT_ALERT_STYLE. */
  style?: AlertStyle;
  /** Wall-clock budget for sending (ms). Edge functions are time limited. */
  budgetMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export type NotifyOutcome =
  | { outcome: 'duplicate' }
  | { outcome: 'skipped_unchanged' }
  | { outcome: 'no_devices' }
  | { outcome: 'sent' | 'partial' | 'failed'; recipients: number; delivered: number; failed: number; pruned: number; aborted: SendResult['aborted'] };

export async function notifyRatesUpdated(deps: NotifyDeps, input: NotifyInput): Promise<NotifyOutcome> {
  const { store, serviceAccount } = deps;
  const rates = extractAlertRates(input.rows);
  const previous = await store.lastSentRates();
  const unchanged = previous !== null && ratesEqual(rates, previous);
  const skip = unchanged && input.force !== true;
  const alert = buildRateAlert(rates, previous, input.updatedAt ?? new Date(), { style: deps.style });

  const claim = await store.claimRun({
    syncRunId: input.syncRunId,
    trigger: input.trigger,
    status: skip ? 'skipped_unchanged' : 'sending',
    alert,
  });
  if (claim === 'duplicate') return { outcome: 'duplicate' };
  if (skip) return { outcome: 'skipped_unchanged' };

  const fail = async (recipients: number) => {
    await store.finishRun(claim.id, { status: 'failed', recipients, delivered: 0, failed: 0, pruned: 0 }).catch(() => {});
  };

  try {
    const devices = await store.listActiveDevices();
    const tokens = devices.map((d) => d.token);
    const richTokens = new Set(devices.filter((d) => isRichClient(d.appVersion)).map((d) => d.token));
    if (tokens.length === 0) {
      await store.finishRun(claim.id, { status: 'no_devices', recipients: 0, delivered: 0, failed: 0, pruned: 0 });
      return { outcome: 'no_devices' };
    }

    const accessToken = await fetchAccessToken(serviceAccount, deps.fetchFn);
    const result = await sendToDevices(tokens, alert, {
      projectId: serviceAccount.project_id,
      accessToken,
      richTokens,
      fetchFn: deps.fetchFn,
      sleep: deps.sleep,
      deadlineAt: Date.now() + (deps.budgetMs ?? 100_000),
    });

    // Strikes are only recorded when at least one device succeeded. If nothing was delivered the problem is
    // almost certainly systemic (payload / credentials), and must not slowly disable every customer's device.
    const strikes = result.delivered.length > 0 ? result.failed : [];
    await store.recordResults({ ok: result.delivered, failed: strikes, gone: result.gone });

    const delivered = result.delivered.length;
    const status: RunStatus =
      delivered === 0 ? 'failed' : delivered === tokens.length ? 'sent' : 'partial';
    const summary = {
      status,
      recipients: tokens.length,
      delivered,
      failed: tokens.length - delivered - result.gone.length,
      pruned: result.gone.length,
    };
    await store.finishRun(claim.id, summary);
    return { outcome: status, recipients: summary.recipients, delivered, failed: summary.failed, pruned: summary.pruned, aborted: result.aborted };
  } catch (error) {
    await fail(0);
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------
// Supabase-backed store (service-role client). Kept structural so this file has no import of supabase-js.
// ---------------------------------------------------------------------------------------------

// deno-lint-ignore no-explicit-any
export type DbClient = { from(table: string): any; rpc(fn: string, args?: Record<string, unknown>): any };

export class SupabaseRateAlertStore implements RateAlertStore {
  constructor(private readonly db: DbClient) {}

  async claimRun(input: { syncRunId: number | null; trigger: Trigger; status: RunStatus; alert: RateAlert }) {
    const { data, error } = await this.db
      .from('ss_rate_notifications')
      .insert({
        sync_run_id: input.syncRunId,
        trigger_source: input.trigger,
        status: input.status,
        rates: input.alert.rates,
        title: input.alert.title,
        body: input.alert.body,
        completed_at: input.status === 'sending' ? null : new Date().toISOString(),
      })
      .select('id')
      .single();
    if (error) {
      if (error.code === '23505') return 'duplicate' as const;
      throw new Error('NOTIFICATION_LOG_FAILED');
    }
    return { id: Number(data.id) };
  }

  async lastSentRates(): Promise<AlertRates | null> {
    const { data, error } = await this.db
      .from('ss_rate_notifications')
      .select('rates')
      .in('status', ['sent', 'partial'])
      .order('id', { ascending: false })
      .limit(1);
    if (error) throw new Error('NOTIFICATION_LOG_FAILED');
    const r = data?.[0]?.rates;
    if (!r) return null;
    const rates = { gold24k: Number(r.gold24k), gold22k: Number(r.gold22k), silver: Number(r.silver) };
    return Object.values(rates).every((v) => Number.isFinite(v) && v > 0) ? rates : null;
  }

  async listActiveDevices(): Promise<ActiveDevice[]> {
    const devices: ActiveDevice[] = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await this.db
        .from('ss_push_devices')
        .select('fcm_token,app_version')
        .eq('is_active', true)
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw new Error('DEVICE_READ_FAILED');
      for (const row of data ?? []) {
        devices.push({ token: String(row.fcm_token), appVersion: row.app_version == null ? null : String(row.app_version) });
      }
      if (!data || data.length < pageSize) return devices;
    }
  }

  async recordResults(results: { ok: string[]; failed: string[]; gone: string[] }): Promise<void> {
    const { error } = await this.db.rpc('ss_push_record_results', {
      p_ok: results.ok,
      p_failed: results.failed,
      p_gone: results.gone,
    });
    if (error) console.error('Could not record push results', error.code ?? 'unknown');
  }

  async finishRun(id: number, s: { status: RunStatus; recipients: number; delivered: number; failed: number; pruned: number }) {
    const { error } = await this.db
      .from('ss_rate_notifications')
      .update({ status: s.status, recipients: s.recipients, delivered: s.delivered, failed: s.failed, pruned: s.pruned, completed_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error('NOTIFICATION_LOG_FAILED');
  }
}

/** Latest validated Nebula snapshot straight from the cache table (used by the manual broadcast / test function). */
export async function loadLatestRates(db: DbClient, goldCity: string): Promise<{ rows: RateRow[]; fetchedAt: Date }> {
  const { data, error } = await db
    .from('ss_market_rate_cache')
    .select('metal_code,purity_code,base_price_per_gram,final_price_per_gram,market_city,fetched_at')
    .eq('provider_code', 'nebula')
    .eq('currency_code', 'INR')
    .eq('unit_code', 'gram')
    .eq('validation_passed', true)
    .order('fetched_at', { ascending: false })
    .limit(60);
  if (error || !data?.length) throw new Error('RATES_UNAVAILABLE');

  // Only the newest snapshot, restricted to the shop's gold city and national silver (same rule as ss_get_business_market_rates).
  const newest = String(data[0].fetched_at);
  const rows: RateRow[] = data
    .filter((r: Record<string, unknown>) => String(r['fetched_at']) === newest)
    .filter((r: Record<string, unknown>) => (r['metal_code'] === 'gold' ? r['market_city'] === goldCity : r['market_city'] === 'India'))
    .map((r: Record<string, unknown>) => ({
      metal_code: String(r['metal_code']),
      purity_code: String(r['purity_code']),
      base_price_per_gram: Number(r['base_price_per_gram']),
      final_price_per_gram: r['final_price_per_gram'] === null ? null : Number(r['final_price_per_gram']),
    }));
  return { rows, fetchedAt: new Date(newest) };
}