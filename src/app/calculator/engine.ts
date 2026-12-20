import Decimal from 'decimal.js';

export const D = Decimal.clone({ precision: 64, rounding: Decimal.ROUND_HALF_UP });
export function raw(v: Decimal) {
  if (!v.isFinite() || Math.abs(v.e) > 200) throw Error('Number out of range');
  return v.toFixed();
}
export function display(value: string) {
  if (!value) return '0';
  const d = new D(value);
  if (d.e >= 18 || d.e < -10) return d.toExponential(15);
  const [whole, part] = d.toSignificantDigits(18).toFixed().split('.');
  return (whole === '-0' ? '-0' : BigInt(whole).toLocaleString('en-IN')) + (part ? '.' + part : '');
}

// A percentage on the right of + or - is relative to the accumulated subtotal.
export function evaluate(input: string, complete = false) {
  if (!input || input.length > 512) throw Error('Check the expression');
  let i = 0;
  const peek = () => input[i] || '';
  function factor(): Decimal {
    if (peek() === '-') {
      i++;
      return factor().neg();
    }
    let value: Decimal;
    if (peek() === '(' || peek() === '√') {
      const root = peek() === '√';
      if (root) i++;
      if (peek() !== '(') throw Error('Check the expression');
      i++;
      value = sum();
      if (peek() === ')') i++;
      else if (!complete || peek()) throw Error('Close the brackets');
      if (root) {
        if (value.isNegative()) throw Error('Cannot take a negative square root');
        value = value.sqrt();
      }
    } else {
      const token = /^(?:\d+\.?\d*|\.\d+)/.exec(input.slice(i))?.[0];
      if (!token) throw Error('Check the expression');
      i += token.length;
      value = new D(token);
    }
    return value;
  }
  function product(): { v: Decimal; relative: boolean } {
    let v = factor(),
      relative = peek() === '%';
    if (relative) {
      i++;
      v = v.div(100);
    }
    while (peek() === '*' || peek() === '/') {
      const op = input[i++];
      let rhs = factor();
      if (peek() === '%') {
        i++;
        rhs = rhs.div(100);
      }
      if (op === '/' && rhs.isZero()) throw Error('Cannot divide by zero');
      v = op === '*' ? v.mul(rhs) : v.div(rhs);
      relative = false;
    }
    return { v, relative };
  }
  function sum(): Decimal {
    let value = product().v;
    while (peek() === '+' || peek() === '-') {
      const op = input[i++],
        term = product();
      const amount = term.relative ? value.mul(term.v) : term.v;
      value = op === '+' ? value.add(amount) : value.sub(amount);
    }
    return value;
  }
  const result = sum();
  if (peek()) throw Error('Check the expression');
  return raw(result);
}

export interface Entry {
  id: string;
  expression: string;
  result: string;
  note: string;
  createdAt: number;
  isPinned: boolean;
  tool?: string;
}
function entryId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Local HTTP previews may lack randomUUID even when getRandomValues is available.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (b, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0'),
  ).join('');
}
export class Tape {
  entries: Entry[] = [];
  memory = '0';
  failed = false;
  constructor(private key: string) {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '{}');
      this.memory = raw(new D(data.memory || 0));
      if (Array.isArray(data.entries)) this.entries = data.entries;
    } catch {
      this.failed = true;
    }
  }
  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify({ entries: this.entries, memory: this.memory }));
      this.failed = false;
    } catch {
      this.failed = true;
    }
  }
  record(expression: string, result: string, tool?: string) {
    this.entries.unshift({
      id: entryId(),
      expression,
      result,
      ...(tool ? { tool } : {}),
      createdAt: Date.now(),
      note: '',
      isPinned: false,
    });
    this.save();
    return this.entries[0].id;
  }
}

export class Calculator {
  expression = '';
  lastFormula = '';
  lastEntryId = '';
  get saved() {
    return this.done && this.tape.entries.some(entry => entry.id === this.lastEntryId);
  }
  saveResult() {
    if (!this.done) this.press('=');
    else if (!this.saved) this.lastEntryId = this.tape.record(this.lastFormula, this.expression);
    else if (this.tape.failed) this.tape.save();
  }
  cursor = 0;
  done = false;
  error = '';
  constructor(public tape: Tape) {}
  get preview() {
    try {
      return evaluate(this.expression, true);
    } catch {
      return '';
    }
  }
  set(text: string, pos = text.length) {
    if (text.length > 512) {
      this.error = 'Number out of range';
      return;
    }
    this.expression = text;
    this.cursor = pos;
    this.done = false;
    this.error = '';
  }
  insert(value: string) {
    const a = this.done ? '' : this.expression.slice(0, this.cursor);
    const b = this.done ? '' : this.expression.slice(this.cursor);
    const token = value.startsWith('-') ? '(' + value + ')' : value;
    const left = a + (/[\d)%]$/.test(a) ? '*' : '') + token;
    this.set(left + (/^[\d(]/.test(b) ? '*' : '') + b, left.length);
  }
  paste(text: string) {
    const token = text.trim().replace(/^[₹]\s*/, '');
    if (!/^-?(?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})?(?:\.\d+)?$/.test(token) || !/\d/.test(token)) {
      this.error = 'Paste a number only';
      return;
    }
    this.insert(token.replaceAll(',', ''));
  }
  press(k: string) {
    this.error = '';
    try {
      if (k === 'MC') {
        this.tape.memory = '0';
        this.tape.save();
        return;
      }
      if (k === 'MR') {
        this.insert(this.tape.memory);
        return;
      }
      if (k === 'M+' || k === 'M-') {
        const n = new D(evaluate(this.expression, true));
        this.tape.memory = raw(new D(this.tape.memory).add(k === 'M+' ? n : n.neg()));
        this.tape.save();
        return;
      }
      if (k === 'C' || k === 'AC') {
        this.set('');
        return;
      }
      if (k === '=') {
        if (this.done || !this.expression) return;
        const result = evaluate(this.expression, true);
        const missing = this.expression.split('(').length - this.expression.split(')').length;
        this.lastFormula = this.expression + ')'.repeat(Math.max(0, missing));
        this.lastEntryId = this.tape.record(this.lastFormula, result);
        this.set(result);
        this.done = true;
        return;
      }
      if (['±', 'x²', '√'].includes(k)) {
        const x = this.expression || '0';
        this.set(k === '±' ? '-(' + x + ')' : k === '√' ? '√(' + x + ')' : '(' + x + ')*(' + x + ')');
        return;
      }
      if (this.done && /^[\d.(]/.test(k)) this.set('');
      let a = this.expression.slice(0, this.cursor);
      const b = this.expression.slice(this.cursor);
      if (k === '⌫') {
        a = a.slice(0, -1);
        if (a.endsWith('√')) a = a.slice(0, -1);
      } else {
        if (!/^(?:00|[\d.+*/%()-])$/.test(k)) return;
        if (k === '.') {
          const n = a.match(/[\d.]*$/)![0] + b.match(/^[\d.]*/)![0];
          if (n.includes('.')) return;
          if (!/\d$/.test(a)) k = '0.';
        }
        if (/^[+*/-]$/.test(k) && /[+*/-]$/.test(a)) a = a.slice(0, -1);
        if ((k === '(' && /[\d)%]$/.test(a)) || (/^\d/.test(k) && /[)%]$/.test(a))) a += '*';
        a += k;
      }
      this.set(a + b, a.length);
    } catch (e) {
      this.error = (e as Error).message;
    }
  }
}
