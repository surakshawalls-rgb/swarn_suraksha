import { CommonModule } from '@angular/common';
import { Component, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { StockComponent } from './stock.component';
import { SuppliersComponent } from '../suppliers/suppliers.component';

@Component({
  standalone: true,
  imports: [CommonModule, StockComponent, SuppliersComponent],
  template: `
    <ng-template #switcher>
      <section class="inventory-switch" aria-label="Stock workspace">
      <div class="inventory-tabs" role="group" aria-label="Choose stock view">
        <button type="button" [class.active]="view==='stock'" [attr.aria-pressed]="view==='stock'" [disabled]="blocked" (click)="selectView('stock')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 4.3l9 5"/></svg>
          Stock items
        </button>
        <button type="button" [class.active]="view==='suppliers'" [attr.aria-pressed]="view==='suppliers'" [disabled]="blocked" (click)="selectView('suppliers')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 17V5h12v12H8M14 9h5l3 5v3h-1M14 17h2"/><circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18.5" cy="17.5" r="2.5"/></svg>
          Suppliers
        </button>
      </div>
      <p *ngIf="blocked" role="status">Close the current form to switch tabs.</p>
      </section>
    </ng-template>
    <ss-stock-register *ngIf="view==='stock'" [openCreateOnEntry]="openCreateOnEntry">
      <ng-container *ngTemplateOutlet="switcher" />
    </ss-stock-register>
    <ss-supplier-directory *ngIf="view==='suppliers'" [openCreateOnEntry]="openCreateOnEntry">
      <ng-container *ngTemplateOutlet="switcher" />
    </ss-supplier-directory>
  `,
  styles: [`
    .inventory-switch { margin-bottom: 16px; }
    .inventory-tabs { display: flex; gap: 20px; border-bottom: 1px solid var(--work-line); }
    .inventory-tabs button {
      position: relative; display: inline-flex; align-items: center; justify-content: center;
      gap: 8px; min-height: 46px; padding: 8px 12px; color: var(--work-secondary);
      font: 600 15px/1.3 'DM Sans', sans-serif; border: 0; background: transparent;
      cursor: pointer;
    }
    .inventory-tabs svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; }
    .inventory-tabs button.active { color: var(--work-link); font-weight: 700; }
    .inventory-tabs button.active::after {
      content: ''; position: absolute; inset: auto 0 -1px; height: 3px;
      background: currentColor; border-radius: 4px 4px 0 0;
    }
    .inventory-tabs button:hover:not(:disabled) { background: var(--work-soft); }
    .inventory-tabs button:disabled { cursor: default; }
    .inventory-tabs button:disabled:not(.active) { opacity: .6; }
    .inventory-switch p { margin: 8px 0 0; font-size: 13px; color: var(--work-secondary); }
    @media (max-width: 600px) {
      .inventory-tabs { gap: 6px; }
      .inventory-tabs button { flex: 1; padding-inline: 4px; font-size: 14px; }
    }
  `]
})
export class StockWorkspaceComponent {
  @ViewChild(StockComponent) stock?: StockComponent;
  @ViewChild(SuppliersComponent) suppliers?: SuppliersComponent;
  view: 'stock' | 'suppliers';
  openCreateOnEntry: boolean;

  constructor(route: ActivatedRoute) {
    this.view = route.snapshot.data['suppliers'] ? 'suppliers' : 'stock';
    this.openCreateOnEntry = route.snapshot.queryParamMap.get('action') === 'add';
  }

  selectView(view: 'stock' | 'suppliers'): void {
    if (this.blocked || this.view === view) return;
    this.openCreateOnEntry = false;
    this.view = view;
  }
  get blocked(): boolean {
    return !!(this.stock?.saving || this.stock?.pending || this.stock?.intakeOpen || this.stock?.paymentIntake || this.stock?.actionItem || this.suppliers?.saving || this.suppliers?.editing);
  }
}
