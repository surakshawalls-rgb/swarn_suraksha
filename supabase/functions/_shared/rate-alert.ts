// Builds the customer-facing "rates updated" notification from freshly saved market rates.
// Pure functions only (no Deno / Supabase APIs) so they can be unit-tested with Node.

export interface RateRow {
  metal_code: string;
  purity_code: string;
  base_price_per_gram: number;
  final_price_per_gram: number | null;
}

/** The three prices customers care about, in INR per gram, GST included (same as the rates screen). */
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

export function formatInr(value: number): string {
  return '\u20B9' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function delta(label: string, now: number, before: number): string | null {
  const diff = Math.round(now * 100) - Math.round(before * 100);
  if (diff === 0) return null;
  return `${label} ${diff > 0 ? '\u25B2' : '\u25BC'}${formatInr(Math.abs(diff) / 100)}`;
}

export function buildRateAlert(
  rates: AlertRates,
  previous: AlertRates | null,
  updatedAt: Date,
  options: { titlePrefix?: string } = {},
): RateAlert {
  const lines = [
    `24K ${formatInr(rates.gold24k)}/g \u00B7 22K ${formatInr(rates.gold22k)}/g \u00B7 Silver ${formatInr(rates.silver)}/g`,
  ];

  if (previous && !ratesEqual(rates, previous)) {
    const changes = [
      delta('24K', rates.gold24k, previous.gold24k),
      delta('22K', rates.gold22k, previous.gold22k),
      delta('Silver', rates.silver, previous.silver),
    ].filter((c): c is string => c !== null);
    if (changes.length > 0) lines.push(`Change: ${changes.join(' \u00B7 ')}`);
  }

  return {
    rates,
    title: `${options.titlePrefix ?? ''}\u2728 Gold & Silver rates updated`,
    body: lines.join('\n'),
    data: {
      type: 'rate_update',
      url: ALERT_URL,
      gold24k: rates.gold24k.toFixed(2),
      gold22k: rates.gold22k.toFixed(2),
      silver: rates.silver.toFixed(2),
      updated_at: updatedAt.toISOString(),
    },
  };
}