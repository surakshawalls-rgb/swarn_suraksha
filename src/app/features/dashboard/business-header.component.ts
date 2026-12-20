import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import type { BusinessWorkspace } from './workspace.service';
import { PaymentProfileComponent } from './payment-profile.component';

@Component({
  selector: 'app-business-header',
  standalone: true,
  imports: [CommonModule, PaymentProfileComponent],
  template: `
      @if (workspace; as shop) {
        <header class="shop-header">
          <div class="shop-identity">
            <svg class="shop-mark" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
              <path d="M4 12v9h16v-9M2 9l3-6h14l3 6M2 9a3.33 3.33 0 0 0 6.67 0 3.33 3.33 0 0 0 6.66 0A3.33 3.33 0 0 0 22 9ZM9 21v-6h6v6"/>
            </svg>
            <div>
              <small>Business workspace</small>
              <div class="shop-name" data-no-translate>{{shop.name | titlecase}}</div>
            </div>
          </div>
          <app-payment-profile [shop]="shop" />
          @if (shop.ownerDetails?.length) {
            <button type="button" class="profile-button" aria-controls="owner-profile"
                    [attr.aria-expanded]="profileOpen" (click)="profileOpen = !profileOpen">
              {{profileOpen ? 'Hide profile' : 'View profile'}}
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
            </button>
          }
        </header>
        @if (shop.ownerDetails?.length) {
          <section id="owner-profile" aria-label="Business profile" [hidden]="!profileOpen">
            @for (section of shop.ownerDetails; track section.heading) {
              <div>
                <h2>{{section.heading}}</h2>
                <dl>
                  @for (row of section.rows; track row.label) {
                    <dt>{{row.label}}</dt>
                    <dd data-no-translate>{{row.label === 'Trading name' || row.label === 'Legal name' ? (row.value | titlecase) : row.value}}</dd>
                  }
                </dl>
              </div>
            }
          </section>
        }
      }

  `,
  styles: [`
    :host {
      display: block; max-width: 1360px; margin: 0 auto; box-sizing: border-box;
      padding: 22px var(--work-gutter, 16px) 0;
    }
    @media (max-width: 760px) { :host { padding-top: 14px; } }
    @media print { :host { display: none; } }
    .shop-header {
      flex-wrap: wrap;
      display: flex; align-items: center; gap: 12px; margin-bottom: 0;
      padding: 16px 20px; border: 1px solid #dec79a; border-radius: 16px;
      background: linear-gradient(110deg, #fff7e2, #fffefa 72%); color: #3a290e;
    }
    .shop-identity { display: flex; align-items: center; gap: 14px; min-width: 0; flex: 1 1 210px; }
    .shop-identity > div { min-width: 0; }
    .shop-mark { flex: none; width: 46px; height: 46px; padding: 10px; border-radius: 12px; background: #f6e2ae; color: #774d0b; }
    .shop-identity small { display: block; color: #795412; font: 700 11px/1.4 'DM Sans', sans-serif; letter-spacing: .1em; text-transform: uppercase; }
    .shop-header .shop-name { margin: 3px 0 0; font: 700 clamp(22px, 2.4vw, 28px)/1.18 Georgia, serif; overflow-wrap: anywhere; }
    .profile-button[aria-expanded=true] svg { transform: rotate(180deg); }
    .profile-button:focus-visible { outline: 2px solid #aa781e; outline-offset: 3px; }
    :host-context(html[data-ss-theme='dark']) .shop-header { background: #2c281f; color: #fff4d3; border-color: #715c34; }
    :host-context(html[data-ss-theme='dark']) .shop-identity small { color: #ead094; }
    @media (max-width: 540px) {
      .shop-header { padding: 12px; gap: 8px; }
      .shop-identity { gap: 9px; }
      .shop-mark { width: 36px; height: 36px; padding: 7px; border-radius: 9px; }
      .shop-identity small { font-size: 9px; letter-spacing: .05em; }
      .shop-header .shop-name { font-size: 19px; }
      .shop-header .profile-button { padding: 0 8px; font-size: 13px; gap: 4px; }
    }
    @media (max-width: 365px) {
      .shop-header { flex-wrap: wrap; }
      .shop-identity { flex-basis: 100%; }
      .shop-header .profile-button { width: 100%; justify-content: center; }
    }
    .profile-button { display: flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 44px; background: #fff8e6; border: 1px solid #ddc18b; color: #694309; font-size: 14px; font-weight: 600; border-radius: 12px; cursor: pointer; }
    .profile-button[aria-expanded=true] { background: var(--sw-gold-action); color: white; }
    #owner-profile:not([hidden]) { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,235px),1fr)); gap: 20px; margin-top: 12px; padding: 18px; border: 1px solid #dcbc795e; border-radius: 16px; background: #dcbc790e; }
    #owner-profile h2 { margin: 0 0 12px; font-size: 16px; }
    #owner-profile dl { margin: 0; font-size: 14px; line-height: 1.4; }
    #owner-profile dt { font-size: 12px; opacity: .8; }
    #owner-profile dd { margin: 1px 0 9px; font-weight: 600; overflow-wrap: anywhere; }
  `]
})
export class BusinessHeaderComponent implements OnChanges {
  @Input({required: true}) workspace!: BusinessWorkspace;
  profileOpen = false;

  ngOnChanges(): void {
    this.profileOpen = false;
  }
}
