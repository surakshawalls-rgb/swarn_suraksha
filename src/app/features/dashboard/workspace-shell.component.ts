import { workspaceTools } from '../../core/workspace-flags';
import { BusinessHeaderComponent } from './business-header.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { NetworkStatusService } from '../../core/network/network-status.service';
import { BackService } from '../../core/navigation/back.service';
import { AppLanguage, ThemeMode, UiPrefsService } from '../../core/ui/ui-prefs.service';
import { BusinessWorkspace, WorkspaceService } from './workspace.service';

@Component({
  standalone: true,
  imports: [BusinessHeaderComponent, CommonModule, FormsModule, IonicModule, RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <ng-template #preferences>
      <div class="prefs" data-no-translate>
        <div role="group" [attr.aria-label]="ui.text('theme')">
          <small>{{ui.text('theme')}}</small>
          <div class="choices">
            <button type="button" *ngFor="let mode of themeModes" [attr.aria-pressed]="ui.theme === mode" (click)="ui.setTheme(mode)">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                @switch (mode) {
                  @case ('auto') { <circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/> }
                  @case ('day') { <circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/> }
                  @case ('night') { <path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/> }
                }
              </svg>
              {{ui.text(mode)}}
            </button>
          </div>
        </div>
        <div role="group" [attr.aria-label]="ui.text('language')">
          <small>{{ui.text('language')}}</small>
          <div class="choices">
            <button type="button" *ngFor="let lang of languages" [attr.aria-pressed]="ui.language === lang"
              (click)="ui.setLanguage(lang)">{{languageLabel(lang)}}</button>
          </div>
        </div>
      </div>
    </ng-template>
    <div class="app-shell" [class.shell-hidden]="loading || !!errorMessage || !workspaces.length">
      <aside class="app-sidebar">
        <a class="app-brand" routerLink="/"><img src="/swarna-coin.svg" class="sw-coin" alt="" width="40" height="40"><span><b>SwarnaSuraksha</b><small>JEWELLERY BUSINESS</small></span></a>
        <div class="account-strip">
          @if (activeWorkspace) { <svg class="shop-mark" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
              <path d="M4 12v9h16v-9M2 9l3-6h14l3 6M2 9a3.33 3.33 0 0 0 6.67 0 3.33 3.33 0 0 0 6.66 0A3.33 3.33 0 0 0 22 9ZM9 21v-6h6v6"/>
            </svg> }
          <b class="workspace-identity" data-no-translate>{{(activeWorkspace?.name | titlecase) || userName}}</b>
          <button class="exit-button" type="button" aria-label="Sign out" title="Sign out" (click)="signOut()" [disabled]="busy">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
        <div class="sidebar-scroll">
        <label class="shell-workspace" *ngIf="workspaces.length > 1">Business workspace
          <select [ngModel]="activeWorkspace?.id ?? ''" (ngModelChange)="selectWorkspace($event)">
            <option value="" disabled>Select a workspace</option>
            <option *ngFor="let item of workspaces" [value]="item.id">{{item.name | titlecase}}</option>
          </select>
        </label>
        <nav aria-label="Main navigation">
          <a routerLink="/dashboard" routerLinkActive="selected" [routerLinkActiveOptions]="{ exact: true }"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg><span>Home</span></a>
          <a routerLink="/dashboard/sales" routerLinkActive="selected"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3h10v18l-2.5-1.6L12 21l-2.5-1.6L7 21V3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M10 8h4M10 12h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg><span>Billing</span></a>
          <a routerLink="/dashboard/customers" routerLinkActive="selected"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="9" cy="8" r="3" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 19v-1.5A4.5 4.5 0 0 1 8 13h2a4.5 4.5 0 0 1 4.5 4.5V19M16 5.5a3 3 0 0 1 0 5.8M17 13h.5a3 3 0 0 1 3 3V19" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg><span>Customers &amp; Khata</span></a>
          <a routerLink="/dashboard/girvi" routerLinkActive="selected"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="10" width="16" height="10" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="15" r="1.4" fill="currentColor"/></svg><span>Girvi</span></a>
          <a routerLink="/dashboard/stock" routerLinkActive="selected"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8.5 12 4l8 4.5-8 4.5-8-4.5ZM4 8.5V17l8 4 8-4V8.5M12 13v8M8 6.2l8 4.5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg><span>Stock</span></a>
        @for (tool of tools; track tool.path) {
          <a [routerLink]="tool.path" [queryParams]="{business:activeWorkspace?.id}" routerLinkActive="selected">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path [attr.d]="tool.icon"/></svg>
            <span>{{tool.label}}</span>
          </a>
        }
        <a class="manage-account" routerLink="/account">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <circle cx="12" cy="7.5" r="4"/><path d="M4 21v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1"/>
          </svg>
          <span data-no-translate>{{ui.text('manageAccount')}}</span>
          <svg class="account-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
        </a>
        </nav>
        <div class="sidebar-settings"><ng-container *ngTemplateOutlet="preferences" /></div>
        </div>
      </aside>
      <header class="mobile-top" [class.has-back]="showBack" *ngIf="activeWorkspace">
        <button type="button" class="mobile-back" *ngIf="showBack" (click)="goBack()" aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
        <a class="mobile-top-brand" routerLink="/"><img src="/swarna-coin.svg" class="sw-coin" alt="" width="32" height="32"><b>SwarnaSuraksha</b></a>
      </header>
      <div class="more-backdrop" *ngIf="moreOpen" (click)="moreOpen = false"></div>
      <section class="more-sheet" *ngIf="moreOpen" role="dialog" aria-label="More options" data-no-translate>
        <div class="more-user">@if (activeWorkspace) { <svg class="shop-mark" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
              <path d="M4 12v9h16v-9M2 9l3-6h14l3 6M2 9a3.33 3.33 0 0 0 6.67 0 3.33 3.33 0 0 0 6.66 0A3.33 3.33 0 0 0 22 9ZM9 21v-6h6v6"/>
            </svg> }
          <b class="workspace-identity" data-no-translate>{{(activeWorkspace?.name | titlecase) || userName}}</b><button class="exit-button" type="button" aria-label="Sign out" title="Sign out" (click)="moreOpen = false; signOut()" [disabled]="busy"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>
        <label class="more-workspace" *ngIf="workspaces.length > 1">Business workspace
          <select [ngModel]="activeWorkspace?.id ?? ''" (ngModelChange)="selectWorkspace($event)">
            <option value="" disabled>Select a workspace</option>
            <option *ngFor="let item of workspaces" [value]="item.id">{{item.name | titlecase}}</option>
          </select>
        </label>
        <a class="more-item" routerLink="/dashboard/stock" (click)="moreOpen = false"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8.5 12 4l8 4.5-8 4.5-8-4.5ZM4 8.5V17l8 4 8-4V8.5M12 13v8M8 6.2l8 4.5" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg><span>Stock</span></a>
        @for (tool of tools; track tool.path) {
          <a class="more-item" [routerLink]="tool.path" [queryParams]="{business:activeWorkspace?.id}" (click)="moreOpen = false">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path [attr.d]="tool.icon"/></svg>
            {{tool.label}}
          </a>
        }
        <a class="more-item manage-account" routerLink="/account" (click)="moreOpen = false">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <circle cx="12" cy="7.5" r="4"/><path d="M4 21v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1"/>
          </svg>
          <span data-no-translate>{{ui.text('manageAccount')}}</span>
          <svg class="account-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
        </a>
        <ng-container *ngTemplateOutlet="preferences" />
      </section>
      <nav class="bottom-nav" aria-label="Bottom navigation" *ngIf="activeWorkspace || workspaces.length">
        <a routerLink="/dashboard" routerLinkActive="selected" [routerLinkActiveOptions]="{ exact: true }" (click)="moreOpen = false"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span>Home</span></a>
        <a routerLink="/dashboard/sales" routerLinkActive="selected" (click)="moreOpen = false"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3h10v18l-2.5-1.6L12 21l-2.5-1.6L7 21V3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 8h4M10 12h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span>Bill</span></a>
        <a routerLink="/dashboard/customers" routerLinkActive="selected" (click)="moreOpen = false"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="9" cy="8" r="3" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 19v-1.5A4.5 4.5 0 0 1 8 13h2a4.5 4.5 0 0 1 4.5 4.5V19M16 5.5a3 3 0 0 1 0 5.8M17 13h.5a3 3 0 0 1 3 3V19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span>Khata</span></a>
        <a routerLink="/dashboard/girvi" routerLinkActive="selected" (click)="moreOpen = false"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="10" width="16" height="10" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="15" r="1.4" fill="currentColor"/></svg><span>Girvi</span></a>
        <button type="button" class="more-tab" [class.selected]="moreOpen" (click)="moreOpen = !moreOpen" aria-haspopup="dialog" [attr.aria-expanded]="moreOpen"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>More</span></button>
      </nav>
      <main class="app-main"><div class="config-banner error-banner" *ngIf="!(network.online$ | async)" role="alert"><span class="banner-icon">!</span><div><b>You are offline</b><p>Financial posting is disabled until the connection returns. An interrupted request may still have reached Supabase; retry it using the same idempotency-safe action.</p></div></div><div class="workspace-prompt" *ngIf="workspaces.length > 1 && !activeWorkspace" role="status"><b>Select a business workspace</b><span>Choose one above to load tenant-scoped records.</span></div>
        <app-business-header *ngIf="activeWorkspace" [workspace]="activeWorkspace" />
        <router-outlet /><div class="developer-credit"><span>Designed &amp; developed by</span><a href="https://www.surakshasoftware.in/" target="_blank" rel="noopener noreferrer">Suraksha Software</a></div></main>
    </div>

    <main class="setup-page" *ngIf="loading || errorMessage || workspaces.length === 0">
      <header class="setup-brand"><span class="brand-mark">S</span><b>SwarnaSuraksha</b><button type="button" (click)="signOut()" [disabled]="busy">Sign out</button></header>
      <section class="setup-content">
        <p class="eyebrow">SECURE WORKSPACE</p>
        <div class="status-card" *ngIf="loading"><span class="spinner"></span><div><b>Checking your workspace</b><p>Verifying your membership with Supabase…</p></div></div>
        <div class="status-card error" *ngIf="!loading && errorMessage"><span class="status-symbol">!</span><div><b>Workspace check needs attention</b><p>{{errorMessage}}</p><button class="inline-button" type="button" (click)="load()">Try again</button></div></div>
        <section class="onboarding-card" *ngIf="!loading && !errorMessage && workspaces.length === 0">
          <h1>No authorized workspace</h1><p>Apply for a business account or check your access status.</p><a routerLink="/account">Open account center</a>
        </section>
      </section>
    </main>
  `,
  styles: [`
    .shop-mark { flex: none; color: #e9c780; margin-right: 4px; }
    .workspace-identity { min-width: 0; flex: 1; font-size: 15px; color: white; overflow-wrap: anywhere; }
    .manage-account .account-arrow { margin-left: auto; flex: none; }
    .manage-account:focus-visible { outline: 2px solid #ffdc88; }
    .exit-button {
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      flex: 0 0 44px; width: 44px; height: 44px; padding: 0; border-radius: 12px;
      background: transparent; border: 0;
      color: #ffe6bc; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .exit-button:hover { color: #ffd3cd; background: #663b34; }
    .exit-button:disabled { opacity: .55; cursor: wait; }
    .exit-button svg { width: 20px; height: 20px; }
    .app-sidebar :is(button, a, select):focus-visible, .exit-button:focus-visible {
      outline: 2px solid #ffdc88; outline-offset: 2px;
    }
    @media (min-width: 901px) {
      .app-shell .app-sidebar {
        position: sticky; top: 0; align-self: start; display: flex; flex-direction: column;
        height: 100vh; height: 100dvh; min-height: 0; overflow: hidden;
        box-sizing: border-box; padding-top: env(safe-area-inset-top, 0px);
      }
      .app-shell .app-sidebar .app-brand { height: 74px; flex: none; padding: 0 16px; gap: 10px; }
      .app-shell .app-sidebar .app-brand b { font-size: 17px; }
      .app-shell .app-sidebar .app-brand small { font-size: 9px; letter-spacing: 1px; }
      .account-strip {
        flex: none; display: flex; align-items: center; gap: 6px; margin: 0 12px 12px;
        padding: 8px 0 12px 6px; border-bottom: 1px solid #ffffff1c;
      }
      .app-shell .app-sidebar nav a.manage-account {
        margin-top: 10px; border: 1px solid #eac57840; color: #f6dfaa;
      }
      .sidebar-scroll {
        display: flex; flex-direction: column; min-height: 0; flex: 1; overflow-y: auto;
        overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #826e47 transparent;
        padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
      }
      .sidebar-scroll > * { flex: none; }
      .app-shell .app-sidebar .sidebar-scroll nav { display: grid; gap: 4px; padding: 4px 12px 16px; overflow: visible; }
      .app-shell .app-sidebar .sidebar-scroll nav a { min-height: 44px; font-size: 14px; }
      .sidebar-settings { margin: auto 12px 0; padding: 10px 2px 0; border-top: 1px solid #ffffff21; }
    }
    @media (min-width: 901px) and (max-height: 680px) {
      .app-shell .app-sidebar .app-brand { height: 56px; }
      .account-strip { padding: 4px 0 4px 6px; margin-bottom: 8px; }
    }
    @media (min-width: 901px) and (max-height: 340px) {
      .app-shell .app-sidebar .app-brand { display: none; }
    }

    .mobile-top, .bottom-nav, .more-sheet, .more-backdrop { display: none; }
    @media (max-width: 900px) {
      .app-sidebar { display: none !important; }
      .app-shell { display: block; }
      .app-main { padding-bottom: calc(76px + env(safe-area-inset-bottom, 0px)); }
      .mobile-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; position: sticky; top: 0; z-index: 40; min-height: 52px; padding: 8px 14px; background: #17251f; color: #f7f4ec; border-bottom: 1px solid rgba(236,209,131,.2); }
      .mobile-top-brand { display: flex; align-items: center; gap: 10px; color: inherit; text-decoration: none; flex: 0 1 auto; min-width: 0; }
      .mobile-top-brand .brand-mark { width: 30px; height: 30px; font-size: 17px; }
      .mobile-top-brand b { font: 700 clamp(14px, 4.2vw, 16px) 'Playfair Display', serif; white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .mobile-back { flex: none; display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 1px solid rgba(236, 209, 131, .55); border-radius: 11px; background: rgba(236, 209, 131, .1); color: #ecd183; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      .mobile-back svg { width: 20px; height: 20px; }
      .mobile-back:active { background: rgba(236, 209, 131, .24); }
      .mobile-top.has-back .mobile-top-brand .brand-mark { display: none; }
      .bottom-nav { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 60; justify-content: space-around; align-items: stretch; padding: 6px 4px calc(6px + env(safe-area-inset-bottom, 0px)); background: #17251f; border-top: 1px solid rgba(236,209,131,.25); box-shadow: 0 -8px 24px -12px rgba(0,0,0,.5); }
      .bottom-nav a, .bottom-nav .more-tab { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 52px; padding: 4px 2px; margin: 0; border: 0; background: none; color: #aab8ae; font: 600 11px 'DM Sans', sans-serif; text-decoration: none; cursor: pointer; border-radius: 12px; -webkit-tap-highlight-color: transparent; }
      .bottom-nav a.selected, .bottom-nav .more-tab.selected { color: #ecd183; }
      .bottom-nav a.selected svg { stroke-width: 2.2; filter: drop-shadow(0 0 6px rgba(236,209,131,.5)); }
      .more-backdrop { display: block; position: fixed; inset: 0; z-index: 70; background: rgba(0,0,0,.45); }
      .more-sheet { display: grid; grid-template-columns: minmax(0, 1fr); box-sizing: border-box; gap: 3px; position: fixed; left: 8px; right: 8px; bottom: calc(72px + env(safe-area-inset-bottom, 0px)); z-index: 80; max-height: min(75dvh, calc(100dvh - 90px - env(safe-area-inset-bottom, 0px))); overflow-y: auto; overflow-x: hidden; padding: 10px 12px 12px; border: 1px solid rgba(236,209,131,.35); border-radius: 20px; background: #1b2c23; color: #f4efe0; box-shadow: 0 -16px 40px -12px rgba(0,0,0,.7); animation: more-up .18s ease-out; }
      @keyframes more-up { from { transform: translateY(14px); opacity: 0; } to { transform: none; opacity: 1; } }
      .more-sheet > * { min-width: 0; }
      .more-sheet .prefs { border-top: 1px solid #ffffff1a; padding-top: 10px; gap: 8px; }
      .more-user { display: flex; align-items: center; gap: 12px; padding: 6px 4px 10px; border-bottom: 1px solid rgba(255,255,255,.1); }
      .more-user b, .more-user small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .more-user b { font-size: 14px; color: #fff; }
      .more-workspace { display: grid; gap: 6px; padding: 6px 4px; font-size: 11px; color: #9fb0a4; }
      .more-workspace select { width: 100%; padding: 10px; border: 1px solid #435148; border-radius: 10px; color: #fff; background: #23332a; font-size: 14px; }
      .more-item { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 48px; padding: 0 12px; margin: 0; border: 0; border-radius: 12px; background: transparent; color: #f4efe0; font: 600 15px 'DM Sans', sans-serif; text-align: left; text-decoration: none; cursor: pointer; }
      .more-item:active, .more-item:hover { background: rgba(255,255,255,.08); }
      .more-item svg { color: #ecd183; flex: none; }
    }
    .prefs { display:grid; gap:12px; padding:4px 0; }
    .prefs small { display:block; margin:0 4px 5px; font-size:11px; font-weight:600; color:#d3cbbb; }
    .choices { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); padding:3px; gap:2px; background:#ffffff0d; border:1px solid #ffffff1a; border-radius:12px; }
    .choices button {
      display:flex; align-items:center; justify-content:center; gap:4px; min-width:0; min-height:44px;
      padding:4px 0; margin:0; border:none; border-radius:9px; cursor:pointer;
      font:600 12px/1.25 'DM Sans','Noto Sans Devanagari',sans-serif; color:#eee9df; background:transparent;
    }
    .choices button:hover { background:#ffffff12; }
    .choices button[aria-pressed=true] { color:#302008; background:linear-gradient(#f8e5af,#e6be70); }
    .choices button:focus-visible { outline:2px solid #ffe5a9; outline-offset:1px; }
    .choices svg { flex:none; }
    @media (min-width:901px) {
      .choices button { min-height:38px; }
    }

  `]
})
export class WorkspaceShellComponent implements OnInit, OnDestroy {
  readonly tools = workspaceTools;
  loading = true;
  busy = false;
  errorMessage = '';
  onboardingError = '';
  workspaces: BusinessWorkspace[] = [];
  activeWorkspace: BusinessWorkspace | null = null;
  businessName = '';
  contactName = '';
  city = '';
  state = '';
  private sessionSubscription: Subscription | null = null;

  constructor(private readonly auth: AuthService, private readonly workspace: WorkspaceService, private readonly router: Router, readonly network: NetworkStatusService, private readonly cdr: ChangeDetectorRef, readonly ui: UiPrefsService, private readonly back: BackService) {}

  moreOpen = false;
  readonly themeModes: ThemeMode[] = ['auto', 'day', 'night'];
  readonly languages: AppLanguage[] = ['en', 'hinglish', 'hi'];

  languageLabel(language: AppLanguage): string { return language === 'en' ? 'English' : language === 'hinglish' ? 'Hinglish' : 'हिन्दी'; }
  @HostListener('document:keydown.escape') closeMore(): void { this.moreOpen = false; }

  get userName(): string { return this.auth.user?.email ?? this.auth.user?.phone ?? 'Signed in'; }
  get showBack(): boolean { return this.back.canGoBack(); }
  goBack(): void { this.back.goBack(); }

  async ngOnInit(): Promise<void> {
    try {
      await this.auth.initialize();
      if (!this.auth.session) throw new Error('Your sign-in session is missing or expired. Sign in again to continue.');
      const metadata = this.auth.user?.user_metadata ?? {};
      this.contactName = String(metadata['full_name'] ?? metadata['name'] ?? '');
      this.sessionSubscription = this.auth.session$.subscribe(session => {
        if (!session && !this.auth.signingOut) void this.router.navigateByUrl('/login');
      });
      await this.load();
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'Could not restore your Supabase session.';
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  ngOnDestroy(): void { this.sessionSubscription?.unsubscribe(); }

  async load(): Promise<void> {
    this.loading = true;
    this.errorMessage = '';
    try {
      if (!this.auth.session) throw new Error('Your session has expired. Sign in again to continue.');
      this.workspaces = await this.workspace.loadMemberships();
      const saved = localStorage.getItem('swarn-suraksha.active-business');
      this.activeWorkspace = this.workspaces.find(item => item.id === saved) ?? (this.workspaces.length === 1 ? this.workspaces[0] : null);
      if (this.activeWorkspace) this.workspace.setActiveWorkspace(this.activeWorkspace);
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'Could not verify your workspace with Supabase.';
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  selectWorkspace(id: string): void {
    const workspace = this.workspaces.find(item => item.id === id);
    if (!workspace) return;
    this.activeWorkspace = workspace;
    this.workspace.setActiveWorkspace(workspace);
  }

  async signOut(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try { await this.auth.signOut(); }
    catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'Could not sign out.';
      this.cdr.markForCheck();
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }
}
