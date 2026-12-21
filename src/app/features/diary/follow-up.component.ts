import { Component, Input, OnChanges, inject, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SupabaseService } from '../../core/supabase/supabase.service';

@Component({
  selector: 'ss-follow-up',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: ` @if (customer) {
      <label>Collection follow-up <input type="date" [(ngModel)]="date" /></label>
      <button class="text-btn" [disabled]="!date || busy" (click)="save(date)">Schedule / reschedule</button>
      <button class="text-btn" [disabled]="busy" (click)="save(null)">Cancel follow-up</button>
    } @else {
      <div class="collection-head"><h3>Collections</h3>
      <button [disabled]="busy" (click)="refresh()">Refresh</button></div>
      <p class="through">Khata outstanding through {{ through }}</p>
      @for (row of rows; track row.customer_id) {
        <p>
          <a
            routerLink="/dashboard/customers"
            [queryParams]="{ business: business, record: row.customer_id }"
            >{{ row.customer_name }}</a
          >
          · {{ row.due }} · ₹{{ row.balance }}
        </p>
      }
    }
    <span role="status">{{ message }}</span>`,
  styles:[`
    .collection-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .collection-head h3{margin:0;font:700 17px 'DM Sans',sans-serif;color:inherit}
    .collection-head button{border:1px solid var(--edge);border-radius:10px;background:var(--wash);color:inherit;min-height:40px;padding:0 12px;font-size:13px}
    .through,.through~span{color:var(--sub);font-size:13px}
    .through{margin:6px 0 10px}
  `],
})
export class FollowUpComponent implements OnChanges {
  @Input({ required: true }) business!: string;
  @Input() customer = '';
  @Input() through = '';
  private client = inject(SupabaseService).client!;
  private cd = inject(ChangeDetectorRef);
  private generation = 0;
  date = '';
  busy = false;
  message = '';
  rows: { customer_id: string; customer_name: string; due: string; balance: string }[] = [];
  ngOnChanges() {
    this.generation++;
    this.rows = [];
    this.date = this.message = '';
    this.busy = false;
    if (!this.customer && this.through) void this.refresh();
  }
  async save(due: string | null) {
    const generation = this.generation;
    this.busy = true;
    const { error } = await this.client.rpc('ss_follow_up', {
      p_business: this.business,
      p_customer: this.customer,
      p_due: due,
    });
    if (generation !== this.generation) return;
    this.message = error
      ? 'Could not update. Check access, connection and outstanding balance.'
      : due
        ? 'Scheduled for ' + due
        : 'Follow-up cancelled';
    this.busy = false;
    this.cd.markForCheck();
  }
  async refresh() {
    const generation = ++this.generation;
    this.rows = [];
    this.busy = true;
    this.message = 'Checking balance…';
    const { data, error } = await this.client.rpc('ss_follow_up_agenda', {
      p_business: this.business,
      p_through: this.through,
    });
    if (generation !== this.generation) return;
    this.rows = data ?? [];
    this.busy = false;
    this.message = error
      ? 'Balance unavailable. Reconnect and refresh.'
      : this.rows.length
        ? ''
        : 'No outstanding follow-ups.';
    this.cd.markForCheck();
  }
}
