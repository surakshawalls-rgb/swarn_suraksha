// Builds the customer-facing "rates updated" notification from freshly saved market rates.
// Pure functions only (no Deno / Supabase APIs) so they can be unit-tested with Node.

export interface RateRow {
  metal_code: string;
  purity_code: string;
  base_price_per_gram: number;
  final_price_per_gram: number | null;
}

/** Prices in INR per gram, GST included (same as the rates screen). The notification shows 24K gold per gram and silver per 10 grams. */
export interface AlertRates {
  gold24k: number;
  gold22k: number;
  silver: number;
}

export interface RateAlert {
  rates: AlertRates;
  title: string;
  body: string;
  /** FCM data values must all be strings. */
  data: Record<string, string>;
}

/**
 * Look of the rate card drawn on the phone (see RateNotificationRenderer.java):
 *  - premium: black & gold
 *  - royal:   deep maroon & gold (festive)
 *  - ivory:   cream & gold (light)
 */
export const ALERT_STYLES = ['premium', 'royal', 'ivory'] as const;
export type AlertStyle = (typeof ALERT_STYLES)[number];
/** Style used for every real alert unless the caller passes another one. */
export const DEFAULT_ALERT_STYLE: AlertStyle = 'premium';

export function parseAlertStyle(value: unknown): AlertStyle {
  return (ALERT_STYLES as readonly string[]).includes(value as string) ? (value as AlertStyle) : DEFAULT_ALERT_STYLE;
}

/** Where tapping the notification opens inside the app (public rates page, no sign-in needed). */
export const ALERT_URL = '/personal';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * The price the rates screen shows: provider final price (incl. GST) when present,
 * otherwise base price + 3% GST, rounded exactly like RatesComponent does.
 */
export function displayPricePerGram(row: RateRow): number {
  const final = Number(row.final_price_per_gram);
  if (Number.isFinite(final) && final > 0) return round2(final);
  return Math.round(Number(row.base_price_per_gram) * 103) / 100;
}

export function extractAlertRates(rows: RateRow[]): AlertRates {
  const gold = (purity: string) => rows.find((r) => r.metal_code === 'gold' && r.purity_code === purity);
  const silver = rows.find((r) => r.metal_code === 'silver');
  const g24 = gold('24K');
  const g22 = gold('22K');
  if (!g24 || !g22 || !silver) throw new Error('RATES_INCOMPLETE');

  const rates: AlertRates = {
    gold24k: displayPricePerGram(g24),
    gold22k: displayPricePerGram(g22),
    silver: displayPricePerGram(silver),
  };
  for (const value of Object.values(rates)) {
    if (!Number.isFinite(value) || value <= 0) throw new Error('RATES_INVALID');
  }
  return rates;
}

/** Compares at paise precision so floating point noise never counts as a change. */
export function ratesEqual(a: AlertRates, b: AlertRates): boolean {
  return (
    Math.round(a.gold24k * 100) === Math.round(b.gold24k * 100) &&
    Math.round(a.gold22k * 100) === Math.round(b.gold22k * 100) &&
    Math.round(a.silver * 100) === Math.round(b.silver * 100)
  );
}

/** Silver is shown per 10 grams in the notification. */
export function silverPer10g(perGram: number): number {
  return Math.round(perGram * 1000) / 100;
}

export function formatInr(value: number): string {
  return '\u20B9' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

/** Signed paise difference as a rupee string, e.g. "45.00" or "-0.50". Empty when nothing changed. */
function signedDelta(now: number, before: number | undefined): string {
  if (before === undefined) return '';
  const diff = Math.round(now * 100) - Math.round(before * 100);
  return diff === 0 ? '' : (diff / 100).toFixed(2);
}

function arrow(diffRupees: string): string {
  if (diffRupees === '') return '';
  return diffRupees.startsWith('-') ? ` \u25BC${formatInr(Math.abs(Number(diffRupees)))}` : ` \u25B2${formatInr(Number(diffRupees))}`;
}

export function buildRateAlert(
  rates: AlertRates,
  previous: AlertRates | null,
  updatedAt: Date,
  options: { titlePrefix?: string; style?: AlertStyle } = {},
): RateAlert {
  const silver10 = silverPer10g(rates.silver);
  const d24 = signedDelta(rates.gold24k, previous?.gold24k);
  const d22 = signedDelta(rates.gold22k, previous?.gold22k);
  // Per gram (kept for app versions that still show silver per gram) and per 10 grams (what is shown now).
  const dsi = signedDelta(rates.silver, previous?.silver);
  const dsi10 = signedDelta(silver10, previous ? silverPer10g(previous.silver) : undefined);

  // Collapsed notification (what customers see first): the headline price + how it moved.
  const title = `${options.titlePrefix ?? ''}24K Gold ${formatInr(rates.gold24k)}/g${arrow(d24)}`;
  // Second line / expanded text: silver per 10 grams.
  const body = [
    `Silver ${formatInr(silver10)}/10g${arrow(dsi10)}`,
    'Tap to see all of today\u2019s rates',
  ].join('\n');

  return {
    rates,
    title,
    body,
    data: {
      type: 'rate_update',
      url: ALERT_URL,
      gold24k: rates.gold24k.toFixed(2),
      gold22k: rates.gold22k.toFixed(2),
      silver: rates.silver.toFixed(2),
      silver10: silver10.toFixed(2),
      updated_at: updatedAt.toISOString(),
      // Used by the Android app to draw the rich rate card (ignored by older app versions).
      v: '3',
      style: options.style ?? DEFAULT_ALERT_STYLE,
      updated_ms: String(updatedAt.getTime()),
      d24,
      d22,
      dsi,
      dsi10,
      title,
      body,
      test: options.titlePrefix ? '1' : '0',
    },
  };
}