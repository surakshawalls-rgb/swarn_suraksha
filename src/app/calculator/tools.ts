import { D, raw } from './engine';

export const groups = [
  ['Metal value', 'Old gold exchange', 'Purity conversion', 'Weight conversion'],
  ['GST', 'Profit & margin', 'Girvi interest', 'Loan eligibility'],
];
export const factors: Record<string, string> = {
  g: '1',
  mg: '0.001',
  kg: '1000',
  Bhar: '11.6638',
  Tola: '11.6638',
};
export const fields: Record<string, string[]> = {
  'Metal value': ['Weight (g)', 'Rate per 10 g', 'Making charge', 'Wastage (%)', 'GST (%)'],
  'Old gold exchange': ['Weight (g)', 'Rate per 10 g', 'Deduction (%)'],
  'Purity conversion': ['Weight (g)', 'From karat', 'To karat'],
  'Weight conversion': ['Weight'],
  GST: ['Amount', 'GST (%)'],
  'Profit & margin': ['Cost', 'Selling price'],
  'Girvi interest': ['Principal', 'Interest (%)', 'Payment at end'],
  'Loan eligibility': ['Weight (g)', 'Rate per 10 g', 'Loan to value (%)'],
};
export const defaults: Record<string, string> = {
  'Making charge': '0',
  'Wastage (%)': '0',
  'GST (%)': '3',
  'Deduction (%)': '0',
  'Payment at end': '0',
  'From karat': '22',
  'To karat': '24',
};
export function estimate(
  tool: string,
  values: Record<string, string>,
  option: string,
  from: string,
  to: string,
  start: string,
  end: string,
  monthly: boolean,
) {
  const inputs = fields[tool].map((label) => {
    const value = values[label] ?? '';
    if (!/^(?:\d{1,24}(?:\.\d{0,12})?|\.\d{1,12})$/.test(value)) throw Error('Enter a valid amount');
    const n = new D(value);
    if (label.includes('%') && n.gt(100)) throw Error('Percentage exceeds 100');
    return n;
  });
  const [a, b, c, d, e] = inputs;
  const lines: { label: string; value: string }[] = [];
  const line = (label: string, x: InstanceType<typeof D>, places = 2) =>
    lines.push({ label, value: raw(x.toDecimalPlaces(places)) });
  const base = () => a.mul(b).div(10);
  switch (tool) {
    case 'Metal value': {
      const metal = base(),
        waste = metal.mul(d).div(100);
      const making = option === 'Per gram' ? a.mul(c) : metal.mul(c).div(100);
      const subtotal = metal.add(waste).add(making),
        tax = subtotal.mul(e).div(100);
      line('Metal', metal);
      line('Wastage', waste);
      line('Making charge', making);
      line('GST', tax);
      line('Total', subtotal.add(tax));
      break;
    }
    case 'Old gold exchange':
      line('Metal', base());
      line('Exchange value', base().mul(new D(100).minus(c)).div(100));
      break;
    case 'Loan eligibility':
      line('Metal', base());
      line('Eligible amount', base().mul(c).div(100));
      break;
    case 'Purity conversion':
      if (b.isZero() || c.isZero() || b.gt(24) || c.gt(24))
        throw Error('Karat must be above 0 and at most 24');
      line('Fine gold (g)', a.mul(b).div(24), 6);
      line('Equivalent weight (g)', a.mul(b).div(c), 6);
      break;
    case 'Weight conversion':
      line(to, a.mul(factors[from]).div(factors[to]), 9);
      break;
    case 'GST': {
      const net = option === 'Inclusive' ? a.mul(100).div(b.add(100)) : a;
      const tax = net.mul(b).div(100);
      line('GST', tax);
      if (option === 'Inclusive') line('Before tax', net);
      else line('Total', net.add(tax));
      break;
    }
    case 'Profit & margin': {
      const profit = b.minus(a);
      if (!b.isZero()) line('Margin (%)', profit.div(b).mul(100));
      if (!a.isZero()) line('Markup (%)', profit.div(a).mul(100));
      line('Profit', profit);
      break;
    }
    case 'Girvi interest': {
      const days = (Date.parse(end) - Date.parse(start)) / 86400000;
      if (!Number.isInteger(days) || days < 0 || days > 36500) throw Error('Check the loan dates');
      const rate = b.div(100),
        periods = new D(days).div(monthly ? 30 : 365);
      const interest =
        option === 'Compound' ? a.mul(rate.add(1).pow(periods).minus(1)) : a.mul(rate).mul(periods);
      line('Days', new D(days));
      line('Interest', interest);
      const remaining = a.add(interest).minus(c);
      if (remaining.lt(0)) line('Excess payment', remaining.neg());
      line('Balance', D.max(0, remaining));
      break;
    }
  }
  return lines;
}
