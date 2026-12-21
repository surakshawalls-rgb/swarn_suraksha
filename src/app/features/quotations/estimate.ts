import {
  parseFixed,
  formatFixed,
  percentageAmountMinor,
  percentageCharge,
  purchaseLineTotal,
} from '../../core/financial/decimal';

export const defaultGst = '3';
export function line() {
  return { description: '', metal: 'gold', purity: '24K', grams: '', rate: '', making: '0' };
}
export function draft() {
  return { customer: '', valid: '', gst: defaultGst, lines: [line()], terms: '' };
}
// Keep the original 4-decimal base for RPCs. Only the editor displays a tax-inclusive unit price.
export function inclusiveRate(base: string, gst: string) {
  if (!base) return '';
  const units = parseFixed(base, 4);
  return formatFixed((units * (100n + BigInt(gst)) + 5000n) / 10000n, 2);
}
export function baseRate(inclusive: string, gst: string) {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(inclusive.trim())) return '';
  const divisor = 100n + BigInt(gst);
  return formatFixed((parseFixed(inclusive, 2) * 10000n + divisor / 2n) / divisor, 4);
}
export type Estimate = ReturnType<typeof draft>;
export function calculate(q: Estimate) {
  if (!/^(?:[1-9]|10)$/.test(q.gst) || !q.lines.length || q.lines.length > 100)
    throw Error('Check GST and item count');
  const lines = q.lines.map((l) => {
    if (
      !['gold', 'silver'].includes(l.metal) ||
      !l.description.trim() ||
      !l.purity.trim() ||
      parseFixed(l.rate, 4) <= 0n
    )
      throw Error('Complete the item details');
    if (l.metal === 'silver' && parseFixed(l.making, 2) !== 0n)
      throw Error('Silver making charge must be zero');
    const making = percentageCharge(l.grams, l.rate, l.making);
    return purchaseLineTotal(l.grams, l.rate, making);
  });
  const net = lines.reduce((a, b) => a + b, 0n);
  const tax = percentageAmountMinor(net, q.gst);
  return {
    lines: lines.map((x) => formatFixed(x, 2)),
    net: formatFixed(net, 2),
    tax: formatFixed(tax, 2),
    total: formatFixed(net + tax, 2),
  };
}
