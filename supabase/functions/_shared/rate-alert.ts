// Builds the customer-facing "rates updated" notification from freshly saved market rates.
// Pure functions only (no Deno / Supabase APIs) so they can be unit-tested with Node.

export interface RateRow {
  metal_code: string;
  purity_code: string;
  base_price_per_gram: number;
  final_price_per_gram: number | null;
}

/** GST-inclusive INR per gram, converted to 10 grams for the alert. */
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

  // Compare both gold quotes so a change in only one purity isn't presented
  // as a move across the entire gold market.
  const gold = Math.sign(Number(d24));
  const otherGold = Math.sign(Number(d22));
  const silver = Math.sign(Number(dsi10));
  let headline = 'Latest rates per 10 g';
  const money = (amount: number) => formatInr(Math.abs(amount)).replace(/\.00$/, '');
  const change = Number(d24) * 10;
  const silverChange = Number(dsi10);
  const row = (metal: string, price: number, delta: number) => {
    const movement = delta ? (delta > 0 ? '▲ ' : '▼ ') + money(delta) : 'Unchanged';
    return metal + '  ' + money(price) + (previous ? '  ' + movement : '');
  };
  const lead = change ? 'Gold' : 'Silver';
  const delta = change || silverChange;
  const summary = delta
    ? lead + (delta > 0 ? ' gains ' : ' falls by ') + money(delta) + ' since the last update.'
    : 'Gold ' + money(rates.gold24k * 10) + ' · Silver ' + money(silver10) + ' per 10 g';
  const body = [summary, row('GOLD', rates.gold24k * 10, change),
    row('SILVER', silver10, silverChange), 'Per 10 g · GST included'].join('\n');
  if (previous) {
    // Reserve the surge headline for a substantial rise in the displayed gold quote.
    if (gold > 0 && otherGold > 0 && silver > 0 && previous.gold24k > 0 &&
        Number(d24) / previous.gold24k >= 0.009) {
      headline = '🔴 BREAKING | Gold surges, silver follows';
    } else if (gold !== otherGold) {
      headline = 'Gold rates have shifted';
    } else if (!gold && !silver) {
      headline = 'Gold and silver hold steady';
    } else if (gold && silver && gold !== silver) {
      headline = 'Gold and silver diverged';
    } else if (gold && silver) {
      headline = gold > 0 ? 'Gold and silver moved higher' : 'Gold and silver moved lower';
    } else {
      headline = 'One metal moved, one held steady';
    }
  }
  if (previous && !headline.startsWith('🔴')) headline = 'Market update | ' + headline;
  const title = (options.titlePrefix ?? '') + headline;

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
      hasPrevious: previous ? '1' : '0',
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
