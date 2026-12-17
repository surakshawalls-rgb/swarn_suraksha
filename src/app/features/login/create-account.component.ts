import { DeveloperCreditComponent } from './developer-credit.component';
import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AccountAccessService } from '../../core/auth/account-access.service';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  standalone: true,
  imports: [DeveloperCreditComponent, CommonModule, RouterLink],
  styleUrls: ['./login-premium.scss'],
  template: `
    <main class="ss-login-page" data-no-translate>
      <div class="ss-login-container">
        <header class="ss-login-header">
          <img class="sw-coin" src="/swarna-coin.svg" width="50" height="50" alt="">
          <div class="ss-brand">SwarnaSuraksha</div>
          <div class="ss-eyebrow">ACCOUNT SETUP</div>
        </header>

        <section class="ss-card" aria-labelledby="choice-title">
          <h1 id="choice-title">Create your account</h1>
          <p class="ss-subtitle">Continue with Google to create your SwarnaSuraksha account. You can apply for business access later.</p>

          <div class="ss-alert error" role="alert" *ngIf="error">{{error}}</div>

          <button type="button" class="ss-google" (click)="createWithGoogle()" [disabled]="busy">
            <span class="ss-google-letter" aria-hidden="true">G</span>
            <span>{{busy ? 'Please wait…' : 'Continue with Google'}}</span>
          </button>
          <p class="ss-hint">Use an existing Google account or create one through Google.</p>

          <a class="ss-link strong ss-guest-rates" routerLink="/login">Already have an account? Sign in</a>
        </section>
        <app-developer-credit />
      </div>
    </main>
  `
})
export class CreateAccountComponent implements OnInit {
  busy = false;
  error = '';

  constructor(
    private readonly auth: AuthService,
    private readonly access: AccountAccessService,
    private readonly router: Router
  ) {}

  async ngOnInit(): Promise<void> {
    try {
      await this.auth.initialize();
      const user = this.auth.user;
      if (user) await this.router.navigateByUrl(await this.access.landingPath(user.id), { replaceUrl: true });
    } catch (error) {
      this.error = this.message(error);
    }
  }

  async createWithGoogle(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      await this.auth.signInWithGoogle();
    } catch (error) {
      this.error = this.message(error);
      this.busy = false;
    }
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'Account creation failed.';
  }
}
