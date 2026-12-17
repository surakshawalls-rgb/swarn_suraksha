import { DeveloperCreditComponent } from './developer-credit.component';
import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { RatesComponent } from '../rates/rates.component';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  standalone: true,
  imports: [DeveloperCreditComponent, CommonModule, IonicModule, RouterLink, RatesComponent],
  styles: [`
    ion-content {
      --background: var(--sw-gold-canvas);
      --padding-top: calc(var(--ion-safe-area-top, 0px) + 12px);
      --padding-bottom: calc(var(--ion-safe-area-bottom, 0px) + 24px);
    }
    app-rates { width: min(860px, calc(100% - 32px)); margin: auto; }
    a {
      background: var(--sw-gold-action);
      color: white;
      display: inline-flex; align-items: center; min-height: 44px; padding: 0 16px;
      border-radius: 10px;
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
    }
  `],
  template: `
    <ion-content>
      <app-rates [personal]="true" [embedded]="true">
        <a *ngIf="auth.session$ | async; else guest" routerLink="/account" aria-label="Register a business">Register</a>
        <ng-template #guest><a routerLink="/login">Sign in</a></ng-template>
      </app-rates>
      <app-developer-credit />
    </ion-content>
  `
})
export class PersonalComponent {
  constructor(public auth: AuthService) {
    void auth.initialize().catch(() => {});
  }
}
