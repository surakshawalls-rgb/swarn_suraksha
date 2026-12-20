import { Injectable, signal } from '@angular/core';
@Injectable({ providedIn: 'root' })
export class CalcAccess {
  open = signal(false);
  loaded = signal(false);
  hidden = signal(false);
  target?: HTMLInputElement;
  constructor() {
    try {
      this.hidden.set(localStorage.getItem('ss.hideCalculator') === '1');
    } catch {}
  }
  toggleHandle() {
    this.hidden.update((x) => !x);
    try {
      localStorage.setItem('ss.hideCalculator', this.hidden() ? '1' : '0');
    } catch {}
  }
  show() {
    this.loaded.set(true);
    this.open.set(true);
  }
}
