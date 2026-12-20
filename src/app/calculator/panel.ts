import {
  Component,
  HostListener,
  Input,
  OnInit,
  OnDestroy,
  ElementRef,
  ViewChild,
  inject,
  effect,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { eligibleField, fillResult } from './result-field';
import { FormsModule } from '@angular/forms';
import { Capacitor } from '@capacitor/core';
import { UiPrefsService } from '../core/ui/ui-prefs.service';
import { BackService } from '../core/navigation/back.service';
import { MarketRateService } from '../core/market/market-rate.service';
import { CalcAccess } from './access';
import { Calculator, Tape, Entry, D, display, raw } from './engine';
import { groups, fields, defaults, estimate, factors } from './tools';

@Component({
  selector: 'ss-calc-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './panel.html',
  styleUrl: './panel.scss',
})
export class CalculatorPanel implements OnInit, OnDestroy {
  @Input({ required: true }) scope!: string;
  @Input() business?: string;
  @ViewChild('panel', { static: true }) panel!: ElementRef<HTMLDialogElement>;
  @ViewChild('editor') editor?: ElementRef<HTMLInputElement>;
  ui = inject(UiPrefsService);
  cd = inject(ChangeDetectorRef);
  pinned = false;
  @HostListener('document:pointerdown', ['$event'])
  onOutside(e: PointerEvent) {
    if (
      this.access.open() &&
      !this.pinned &&
      innerWidth > 720 &&
      e.target instanceof Node &&
      !this.panel.nativeElement.contains(e.target)
    )
      this.close();
  }
  access = inject(CalcAccess);
  back = inject(BackService);
  market = inject(MarketRateService);
  calc!: Calculator;
  tape!: Tape;
  unregister?: () => void;
  modes = ['Standard', 'Jewellery', 'Finance'];
  mode = 0;
  keys = [
    'C',
    '(',
    ')',
    '⌫',
    '√',
    'x²',
    '%',
    '/',
    '7',
    '8',
    '9',
    '*',
    '4',
    '5',
    '6',
    '-',
    '1',
    '2',
    '3',
    '+',
    '±',
    '0',
    '00',
    '.',
  ];
  symbols: Record<string, string> = { '*': '×', '/': '÷', '-': '−' };
  numeric = (k: string) => /^[0-9.]+$/.test(k);
  display = display;
  history = false;
  query = '';
  message = signal('');
  removed?: Entry;
  timeout?: ReturnType<typeof setTimeout>;
  tool = 'Metal value';
  fields = fields;
  groups = groups;
  units = Object.keys(factors);
  values = { ...defaults };
  option = 'Percentage';
  purity = '24K';
  source = '';
  options: Record<string, string[]> = {
    'Metal value': ['Percentage', 'Per gram'],
    'Girvi interest': ['Simple', 'Compound'],
    GST: ['Exclusive', 'Inclusive'],
  };
  from = 'g';
  to = 'mg';
  monthly = true;
  start = '';
  end = '';
  drag?: { x: number; y: number; left: number; top: number };
  constructor() {
    effect(() => {
      const visible = this.access.open(),
        el = this.panel?.nativeElement;
      if (!el) return;
      this.unregister?.();
      if (!visible) {
        el.close();
        return;
      }
      this.unregister = this.back.register({
        isOpen: () => this.access.open(),
        close: () => this.dismiss(),
      });
      if (matchMedia('(max-width:720px)').matches) {
        el.style.cssText = '';
        el.showModal();
      } else el.show();
      el.focus();
    });
  }
  ngOnInit() {
    this.tape = new Tape('ss.calc.v1:' + this.scope);
    this.calc = new Calculator(this.tape);
    this.rate();
  }
  ngOnDestroy() {
    this.unregister?.();
    clearTimeout(this.timeout);
    this.panel.nativeElement.close();
  }
  dismiss() {
    if (this.history) this.history = false;
    else this.access.open.set(false);
  }
  close() {
    this.access.open.set(false);
  }
  toast(text: string) {
    clearTimeout(this.timeout);
    this.message.set(text);
    this.timeout = setTimeout(() => this.message.set(''), 4500);
  }
  moveStart(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const { left, top } = this.panel.nativeElement.getBoundingClientRect();
    this.drag = { left, top, x: e.clientX, y: e.clientY };
  }
  move(e: PointerEvent) {
    if (!this.drag || innerWidth <= 720) return;
    const el = this.panel.nativeElement;
    el.style.left =
      Math.max(0, Math.min(innerWidth - el.offsetWidth, this.drag.left + e.clientX - this.drag.x)) +
      'px';
    el.style.top =
      Math.max(0, Math.min(innerHeight - el.offsetHeight, this.drag.top + e.clientY - this.drag.y)) +
      'px';
  }
  moveEnd(e: PointerEvent) {
    if (this.drag && innerWidth <= 720 && e.clientY - this.drag.y > 60) this.close();
    this.drag = undefined;
  }
  outside(e: MouseEvent) {
    const el = this.panel.nativeElement,
      r = el.getBoundingClientRect();
    if (
      e.target === el &&
      (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right || e.clientY > r.bottom)
    )
      this.close();
  }
  cursor(el: HTMLInputElement) {
    this.calc.cursor = el.selectionStart ?? el.value.length;
  }
  press(k: string) {
    this.calc.press(k);
    requestAnimationFrame(() => {
      const el = this.editor?.nativeElement;
      if (el) {
        el.setSelectionRange(this.calc.cursor, this.calc.cursor);
        if (this.calc.cursor === el.value.length) el.scrollLeft = el.scrollWidth;
      }
    });
  }
  keyboard(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.dismiss();
      return;
    }
    if (this.history || this.mode !== 0 || e.altKey) return;
    const k = e.key;
    if (e.ctrlKey || e.metaKey) {
      if (k.toLowerCase() === 'c') {
        e.preventDefault();
        void this.copy();
      }
      if (k.toLowerCase() === 'v') {
        e.preventDefault();
        void this.paste();
      }
      return;
    }
    if (k === 'Enter' && e.target instanceof HTMLButtonElement && !e.target.closest('.pad')) return;
    if (/^[\d.+*/%()=-]$/.test(k) || k === 'Enter' || k === 'Backspace') {
      e.preventDefault();
      this.press(k === 'Enter' ? '=' : k === 'Backspace' ? '⌫' : k);
    }
  }
  async copy() {
    try {
      if (this.result) {
        await navigator.clipboard.writeText(this.result);
        this.toast('Copied');
      }
    } catch {
      this.toast('Copy unavailable');
    }
  }
  async paste() {
    try {
      this.calc.paste(await navigator.clipboard.readText());
      this.cd.markForCheck();
    } catch {
      this.toast('Paste unavailable');
    }
  }
  switchMode(index: number) {
    this.history = false;
    if (index !== this.mode && index) this.choose(groups[index - 1][0]);
    this.mode = index;
  }
  choose(tool: string) {
    this.tool = tool;
    this.option = this.options[tool]?.[0] || '';
    this.values = { ...defaults };
    this.rate();
  }
  rate() {
    const quote = this.market.quote(
      this.business || 'public',
      this.purity === 'Silver' ? 'silver' : 'gold',
      this.purity,
    );
    this.source = quote?.label || '';
    this.values['Rate per 10 g'] = quote ? raw(new D(quote.value).mul(10)) : '';
  }
  get estimate() {
    if (!this.mode) return { lines: [], error: '' };
    try {
      return {
        lines: estimate(
          this.tool,
          this.values,
          this.option,
          this.from,
          this.to,
          this.start,
          this.end,
          this.monthly,
        ),
        error: '',
      };
    } catch (e) {
      return {
        lines: [],
        error: fields[this.tool].every((k) => this.values[k]) ? (e as Error).message : '',
      };
    }
  }
  get result() {
    return this.mode ? this.estimate.lines.at(-1)?.value || '' : this.calc.preview;
  }
  save() {
    if (!this.result) return;
    const parts = fields[this.tool].map((k) => k + ' ' + this.values[k]);
    if (this.fields[this.tool].includes('Rate per 10 g')) parts.unshift(this.purity);
    if (this.tool === 'Weight conversion') parts.push(this.from + ' → ' + this.to);
    if (this.tool === 'Girvi interest')
      parts.push(this.start + ' → ' + this.end, this.monthly ? 'Monthly' : 'Annual');
    if (this.option) parts.push(this.option);
    this.tape.record(parts.join(' · '), this.result, this.tool);
    this.toast('Saved');
  }
  get target() {
    const el = this.access.target;
    return eligibleField(el) ? el : null;
  }
  get label() {
    return (
      this.target?.labels?.[0]?.innerText.trim().slice(0, 55) || this.target?.name || 'Selected field'
    );
  }
  apply() {
    const el = this.target,
      value = this.result;
    if (!el || !value) return;
    if (el.maxLength > 0 && value.length > el.maxLength) {
      this.toast('Number out of range');
      return;
    }
    if (fillResult(el, value, this.label, (message) => window.confirm(message))) {
      this.close();
      this.access.target = undefined;
    }
  }
  get sections() {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    const today = +day;
    day.setDate(day.getDate() - 1);
    const sections = ['Pinned', 'Today', 'Yesterday', 'Older'].map((name) => ({
      name,
      items: [] as Entry[],
    }));
    const q = this.query.trim().toLowerCase().replaceAll(',', '');
    for (const e of this.tape.entries) {
      if (
        ![e.expression, e.result, e.note, e.tool].join(' ').toLowerCase().replaceAll(',', '').includes(q)
      )
        continue;
      sections[e.isPinned ? 0 : e.createdAt >= today ? 1 : e.createdAt >= +day ? 2 : 3].items.push(e);
    }
    return sections.filter((s) => s.items.length);
  }
  recall(e: Entry, formula = false) {
    if (formula && !e.tool) this.calc.set(e.expression);
    else this.calc.insert(e.result);
    this.switchMode(0);
  }
  remove(e: Entry) {
    this.removed = e;
    this.tape.entries = this.tape.entries.filter((x) => x !== e);
    this.tape.save();
    this.toast('Deleted');
  }
  undo() {
    if (this.removed) {
      this.tape.entries.push(this.removed);
      this.tape.entries.sort((a, b) => b.createdAt - a.createdAt);
      this.tape.save();
      this.removed = undefined;
      this.message.set('');
    }
  }
  clear() {
    if (
      confirm(
        this.ui.language === 'hi'
          ? 'पिन की गई गणनाओं सहित पूरा इतिहास मिटाएँ?'
          : this.ui.language === 'hinglish'
            ? 'Pinned calculations ke saath poori history hatayein?'
            : 'Delete all calculator history, including pinned entries?',
      )
    ) {
      this.tape.entries = [];
      this.removed = undefined;
      this.message.set('');
      this.tape.save();
    }
  }
  async export(format: 'csv' | 'json') {
    const entries = this.tape.entries;
    const cell = (s: string) => '"' + (/^\s*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
    const data =
      format === 'json'
        ? JSON.stringify(entries, null, 2)
        : 'Date,Tool,Expression,Result,Note,Pinned\r\n' +
          entries
            .map((e) =>
              [
                new Date(e.createdAt).toISOString(),
                e.tool || 'Standard',
                e.expression,
                e.result,
                e.note,
                String(e.isPinned),
              ]
                .map(cell)
                .join(','),
            )
            .join('\r\n');
    const path = 'calculations-' + Date.now() + '.' + format;
    try {
      if (Capacitor.isNativePlatform()) {
        const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
        const { Share } = await import('@capacitor/share');
        const file = await Filesystem.writeFile({
          path,
          data,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({ files: [file.uri] });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(
          new Blob([data], { type: format === 'csv' ? 'text/csv' : 'application/json' }),
        );
        a.download = path;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch {
      this.toast('Export cancelled');
    }
  }
}
