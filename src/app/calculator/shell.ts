import { Component, HostListener, inject, signal, computed } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';
import { WorkspaceService } from '../features/dashboard/workspace.service';
import { CalcAccess } from './access';
import { CalculatorPanel } from './panel';

@Component({
  selector: 'ss-calculator',
  standalone: true,
  imports: [CalculatorPanel],
  template: ` @if (!home() && !access.hidden() && !access.open() && !typing()) {
      <button
        type="button"
        aria-label="Calculator"
        title="Calculator"
        [class.fold]="fold()"
        [style.top.px]="top()"
        (pointerdown)="start($event)"
        (pointermove)="move($event)"
        (click)="activate($event)"
        (focus)="reveal()"
      >
        <svg
          viewBox="0 0 24 24"
          width="23"
          height="23"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <rect x="4" y="2" width="16" height="20" rx="3" />
          <path d="M7 7h10M8 11h1m2 0h2m2 0h1M8 15h1m2 0h2m3 0v4M8 19h1m2 0h2" />
        </svg>
      </button>
    }
    @defer (when access.loaded()) {
      @for (id of [scope()]; track id) {
        <ss-calc-panel [scope]="id" [business]="shop()" />
      }
    }`,
  styles: [
    `
      button {
        position: fixed;
        right: 0;
        top: 56%;
        z-index: 9000;
        width: 44px;
        height: 50px;
        display: grid;
        place-items: center;
        background: linear-gradient(140deg, #ffe7a4, #d9a344);
        color: #412904;
        border: 1px solid #c7973f;
        border-radius: 15px 0 0 15px;
        box-shadow: 0 3px 14px #38260c33;
        touch-action: none;
        transition: transform 0.28s;
        cursor: pointer;
      }
      button.fold:not(:hover):not(:focus-visible) {
        transform: translateX(30px);
      }
      button.fold::before {
        content: '';
        position: absolute;
        left: 5px;
        width: 3px;
        height: 20px;
        background: #775318;
        border-radius: 2px;
      }
      button.fold::after {
        content: '';
        position: absolute;
        inset: 0 0 0 -9px;
      }
      @media print {
        button {
          display: none;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        button {
          transition: none;
        }
      }
    `,
  ],
})
export class CalculatorShell {
  access = inject(CalcAccess);
  router = inject(Router);
  user = toSignal(inject(AuthService).session$.pipe(map((s) => s?.user.id)));
  workspace = toSignal(inject(WorkspaceService).activeWorkspace$);
  path = signal(this.router.url);
  home = computed(() => this.path().split(/[?#]/)[0] === '/');
  shop = computed(() =>
    this.user() && this.path().startsWith('/dashboard') ? this.workspace()?.id : undefined,
  );
  scope = computed(() => [this.user() || 'guest', this.shop() || 'personal'].join(':'));
  fold = signal(false);
  typing = signal(false);
  top = signal<number | null>(null);
  timer?: ReturnType<typeof setTimeout>;
  origin = 0;
  drag = false;
  constructor() {
    this.reveal();
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.access.open.set(false);
        this.access.target = undefined;
        this.path.set(event.urlAfterRedirects);
        this.typing.set(false);
        this.reveal();
      }
    });
  }
  reveal() {
    clearTimeout(this.timer);
    this.fold.set(false);
    this.timer = setTimeout(() => this.fold.set(true), 5000);
  }
  start(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.origin = e.clientY;
    this.drag = false;
    this.reveal();
  }
  move(e: PointerEvent) {
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    if (Math.abs(e.clientY - this.origin) > 6) this.drag = true;
    if (this.drag) this.top.set(Math.max(55, Math.min(innerHeight - 135, e.clientY - 25)));
  }
  activate(e: MouseEvent) {
    if (!this.drag || !e.detail) this.access.show();
    this.drag = false;
  }
  @HostListener('window:resize') resize() {
    if (this.top() !== null) this.top.set(Math.max(55, Math.min(innerHeight - 135, this.top()!)));
  }
  @HostListener('document:focusin', ['$event']) focus(e: FocusEvent) {
    const el = e.target;
    if (!(el instanceof HTMLElement) || el.closest('ss-calculator')) return;
    if (el.matches('input,textarea,[contenteditable=true]')) {
      this.access.target =
        el instanceof HTMLInputElement &&
        this.shop() &&
        el.inputMode === 'decimal' &&
        !el.readOnly &&
        !el.disabled
          ? el
          : undefined;
      this.typing.set(matchMedia('(pointer:coarse)').matches);
    }
  }
  @HostListener('document:focusout') blur() {
    this.typing.set(false);
  }
  @HostListener('window:keydown', ['$event']) key(e: KeyboardEvent) {
    if (e.altKey && e.code === 'KeyC') {
      e.preventDefault();
      this.access.show();
    }
  }
}
