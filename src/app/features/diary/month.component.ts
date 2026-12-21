import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  OnDestroy,
  ViewChild,
  ElementRef,
  ChangeDetectorRef,
  inject,
  NgZone,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { indiaDay, monthDays, occurs } from './calendar';
import type { Entry } from './diary-store';
import type { Almanac } from './panchang';
import { cities, sources } from './observances';

const prefix = 'ss-calendar:v1:';
function read(key: string) {
  try {
    return localStorage.getItem(prefix + key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(prefix + key, value);
  } catch {
    /* storage is optional */
  }
}
const fullDate = new Intl.DateTimeFormat('hi-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' });
const monthLabel = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});
@Component({
  selector: 'ss-month',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './month.html',
  styleUrl: './month.scss',
})
export class MonthComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) day!: string;
  @Input() entries: Entry[] = [];
  @Input() ready = false;
  @Input() scope = 'Personal';
  @Output() dayChange = new EventEmitter<string>();
  @Output() createEvent = new EventEmitter<void>();
  @ViewChild('detail') dialog!: ElementRef<HTMLDialogElement>;
  private cd = inject(ChangeDetectorRef);
  private zone = inject(NgZone);
  private revision = 0;
  private loaded = '';
  cityNames = Object.keys(cities);
  city = this.cityNames.find((c) => c === read('city')) ?? 'New Delhi';
  extra = read('extra') === '1';
  dates: string[] = [];
  offset = 1;
  events: Record<string, Entry[]> = {};
  data: Record<string, Almanac> = {};
  today = indiaDay();
  label = '';
  loading = false;
  error = false;
  get source() {
    return sources[this.day.slice(0, 4)];
  }
  get longDate() {
    return fullDate.format(new Date(this.day));
  }
  ngOnChanges() {
    const dates = monthDays(this.day);
    this.dates = dates;
    this.offset = new Date(dates[0]).getUTCDay() + 1;
    this.label = monthLabel.format(new Date(this.day));
    const scheduled = this.entries.filter(
      (e) => e.note.content.folder === 'notes' && e.note.content.schedule,
    );
    this.events = Object.fromEntries(
      dates.map((day) => [
        day,
        scheduled
          .filter((e) => occurs(e.note.content.schedule!, day))
          .sort((a, b) => a.note.content.schedule!.time.localeCompare(b.note.content.schedule!.time)),
      ]),
    );
    this.load();
  }
  ngOnDestroy() {
    this.revision++;
    this.dialog?.nativeElement.close();
  }
  go(day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '1900-01-01' || day > '2100-12-31') return;
    this.dayChange.emit(day);
  }
  move(delta: number) {
    this.go(monthDays(this.day, delta)[0]);
  }
  open(day: string) {
    this.go(day);
    this.dialog.nativeElement.showModal();
  }
  add() {
    this.dialog.nativeElement.close();
    this.createEvent.emit();
  }
  preferences() {
    write('extra', this.extra ? '1' : '0');
    write('city', this.city);
    this.load();
  }
  load() {
    const key = this.extra ? '5.4.0:' + this.city + ':' + this.day.slice(0, 7) : '';
    if (this.loaded === key) return;
    this.loaded = key;
    const request = ++this.revision;
    this.loading = false;
    this.error = false;
    this.data = {};
    if (!key) return;
    try {
      const cache = JSON.parse(read(key) ?? 'null');
      if (
        cache &&
        this.dates.every((d) => Array.isArray(cache[d]?.rows) && Array.isArray(cache[d]?.festivals))
      ) {
        this.data = cache;
        return;
      }
    } catch {
      /* rebuild a damaged cache */
    }
    this.loading = true;
    const days = [this.day, ...this.dates.filter((d) => d !== this.day)],
      city = this.city;
    this.zone.runOutsideAngular(async () => {
      try {
        const { almanac } = await import('./panchang');
        const result: Record<string, Almanac> = {};
        for (let i = 0; i < days.length; i++) {
          if (this.revision !== request) return;
          result[days[i]] = almanac(days[i], city);
          if (i % 5 === 0) {
            if (i === 0)
              this.zone.run(() => {
                this.data = { ...result };
                this.cd.markForCheck();
              });
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
          }
        }
        if (this.revision !== request) return;
        this.zone.run(() => {
          this.data = result;
          this.loading = false;
          this.cd.markForCheck();
        });
        try {
          const keys: string[] = JSON.parse(read('months') ?? '[]');
          const recent = [key, ...keys.filter((k) => k !== key)];
          for (const expired of recent.slice(12)) localStorage.removeItem(prefix + expired);
          write('months', JSON.stringify(recent.slice(0, 12)));
          write(key, JSON.stringify(result));
        } catch {
          /* keep the in-memory month */
        }
      } catch {
        if (this.revision === request)
          this.zone.run(() => {
            this.error = true;
            this.loaded = '';
            this.loading = false;
            this.cd.markForCheck();
          });
      }
    });
  }
}
