import { Injectable, NgZone } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

/**
 * A screen inside a page (for example an opened customer khata or Girvi details panel)
 * that "Back" should close before it leaves the page.
 */
export interface BackSubView {
  isOpen: () => boolean;
  close: () => void;
}

/** Pages where there is nothing to go back to (Back is hidden; the phone's Back button exits the app). */
const ROOT_PATHS = ['/', '/dashboard', '/login'];
/** Redirect-only pages that must never be a "back" target. */
const SKIP_PATHS = ['/', '/auth/callback'];

/**
 * One place that decides what "Back" means, for both the on-screen Back button and the Android back button:
 *   1. close an open sub-view (khata, Girvi details, agreement preview) and stay on the page,
 *   2. otherwise return to the page the person was on before,
 *   3. at Home / sign-in there is nothing left, so goBack() returns false (the caller may exit the app).
 * It only records where the person has been; it never changes what any page does.
 */
@Injectable({ providedIn: 'root' })
export class BackService {
  private trail: string[] = [];
  private subViews: BackSubView[] = [];
  private pendingBack = false;

  constructor(private readonly router: Router, private readonly zone: NgZone) {
    this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) this.record(event.urlAfterRedirects);
    });
  }

  /** Pages and panels register here; call the returned function to unregister (ngOnDestroy). */
  register(view: BackSubView): () => void {
    this.subViews.push(view);
    return () => {
      const index = this.subViews.indexOf(view);
      if (index >= 0) this.subViews.splice(index, 1);
    };
  }

  /** True when Back would do something: an open sub-view, or any page other than Home / sign-in. */
  canGoBack(): boolean {
    return !this.isRoot() || this.hasOpenSubView();
  }

  /** Runs Back. Returns false when there was nothing to go back to. */
  goBack(): boolean {
    return this.zone.run(() => {
      for (let i = this.subViews.length - 1; i >= 0; i--) {
        const view = this.subViews[i];
        if (view.isOpen()) { view.close(); return true; }
      }
      if (this.isRoot()) return false;

      const here = this.current();
      const staysInside = this.isInner(here);
      let index = -1;
      for (let i = this.trail.length - 2; i >= 0; i--) {
        const candidate = this.path(this.trail[i]);
        if (candidate === here) continue;
        if (staysInside && !this.isInner(candidate)) continue;
        index = i;
        break;
      }
      const target = index >= 0 ? this.trail[index] : (staysInside ? '/dashboard' : '/login');
      this.trail.length = index >= 0 ? index + 1 : 0;
      this.pendingBack = true;
      void this.router.navigateByUrl(target);
      return true;
    });
  }

  private record(url: string): void {
    if (SKIP_PATHS.includes(this.path(url))) return;
    const last = this.trail[this.trail.length - 1];
    if (this.pendingBack) {
      this.pendingBack = false;
      if (last !== url) this.trail.push(url);
      return;
    }
    if (last === url) return;
    this.trail.push(url);
    if (this.trail.length > 60) this.trail.shift();
  }

  private hasOpenSubView(): boolean { return this.subViews.some(view => view.isOpen()); }
  private isRoot(): boolean { return ROOT_PATHS.includes(this.current()); }
  private current(): string { return this.path(this.router.url); }
  private path(url: string): string { return url.split(/[?#]/)[0].replace(/\/+$/, '') || '/'; }
  private isInner(path: string): boolean {
    return path === '/dashboard' || path.startsWith('/dashboard/') || path === '/account' || path.startsWith('/account/') || path === '/personal';
  }
}