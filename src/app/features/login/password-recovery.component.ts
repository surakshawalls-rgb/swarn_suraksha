import { DeveloperCreditComponent } from './developer-credit.component';
import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountAccessService } from '../../core/auth/account-access.service';
import { AuthService } from '../../core/auth/auth.service';
import { SupabaseService } from '../../core/supabase/supabase.service';

@Component({
  standalone: true,
  imports: [DeveloperCreditComponent, CommonModule, FormsModule, RouterLink],
  styleUrls: ['./login-premium.scss'],
  template: `
    <main class="ss-login-page" data-no-translate>
      <div class="ss-login-container">
        <header class="ss-login-header">
          <img class="sw-coin" src="/swarna-coin.svg" width="50" height="50" alt="">
          <div class="ss-brand">SwarnaSuraksha</div>
          <div class="ss-eyebrow">ACCOUNT SECURITY</div>
        </header>

        <section class="ss-card" [attr.aria-labelledby]="mode === 'request' ? 'forgot-title' : mode === 'update' ? 'reset-title' : 'change-title'">
          <h1 id="forgot-title" *ngIf="mode === 'request'">Forgot password?</h1>
          <h1 id="reset-title" *ngIf="mode === 'update'">Set a new password</h1>
          <h1 id="change-title" *ngIf="mode === 'change'">Change password</h1>
          <p class="ss-subtitle" *ngIf="mode === 'request'">Enter your account email and we’ll send a secure reset link.</p>
          <p class="ss-subtitle" *ngIf="mode === 'update'">Choose a new password for this same account. Your Google sign-in remains linked.</p>
          <p class="ss-subtitle" *ngIf="mode === 'change'">Update the password for this account. Your Google sign-in remains available.</p>

          <div class="ss-alert error" role="alert" *ngIf="error">{{error}}</div>
          <div class="ss-alert success" role="status" *ngIf="notice">{{notice}}</div>

          <form *ngIf="mode === 'request'" (ngSubmit)="sendResetLink()" class="ss-form">
            <label for="reset-email">Email address</label>
            <input id="reset-email" type="email" name="email" [(ngModel)]="email"
                   placeholder="you@example.com" required autocomplete="email">
            <button type="submit" class="ss-primary" [disabled]="busy || !email.trim()">
              {{busy ? 'Please wait…' : 'Send reset link'}}
            </button>
          </form>

          <form *ngIf="mode !== 'request'" (ngSubmit)="updatePassword()" class="ss-form">
            <label for="new-password">New password</label>
            <input id="new-password" type="password" name="newPassword" [(ngModel)]="password"
                   placeholder="Create a new password" required autocomplete="new-password">
            <label for="confirm-password">Confirm new password</label>
            <input id="confirm-password" type="password" name="confirmPassword" [(ngModel)]="confirmation"
                   placeholder="Enter the new password again" required autocomplete="new-password">
            <p class="ss-hint">Use at least 8 characters with uppercase, lowercase, a number, and a symbol.</p>
            <button type="submit" class="ss-primary" [disabled]="busy || !password || !confirmation">
              {{busy ? 'Please wait…' : 'Update password'}}
            </button>
          </form>

          <a class="ss-link strong ss-guest-rates" [routerLink]="mode === 'change' ? '/account' : '/login'">
            {{mode === 'change' ? 'Back to Account Center' : 'Back to sign in'}}
          </a>
        </section>
        <app-developer-credit />
      </div>
    </main>
  `
})
export class PasswordRecoveryComponent implements OnInit {
  mode: 'request' | 'update' | 'change' = 'request';
  email = '';
  password = '';
  confirmation = '';
  busy = false;
  error = '';
  notice = '';

  constructor(
    private readonly auth: AuthService,
    private readonly supabase: SupabaseService,
    private readonly access: AccountAccessService,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {}

  async ngOnInit(): Promise<void> {
    const routeMode = this.route.snapshot.data['mode'];
    this.mode = routeMode === 'update' || routeMode === 'change' ? routeMode : 'request';
    this.email = this.route.snapshot.queryParamMap.get('email') ?? '';
    if (this.mode === 'request') return;

    try {
      await this.auth.initialize();
      if (!this.auth.user) this.error = this.mode === 'change'
        ? 'Sign in to manage your password.'
        : 'This reset link is invalid or expired. Request a new password reset link.';
    } catch (error) {
      this.error = this.message(error);
    }
  }

  async sendResetLink(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.notice = '';
    try {
      const client = this.supabase.client;
      if (!client) throw new Error('Supabase is not configured.');
      const { error } = await client.auth.resetPasswordForEmail(this.email.trim(), {
        redirectTo: new URL('/auth/callback?flow=recovery', location.origin).toString()
      });
      if (error) throw error;
      this.notice = 'If an account exists for this email, a password reset link has been sent.';
    } catch (error) {
      this.error = this.message(error);
    } finally {
      this.busy = false;
    }
  }

  async updatePassword(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.notice = '';
    try {
      if (this.password !== this.confirmation) throw new Error('Passwords do not match.');
      if (this.password.length < 8 || !/[A-Z]/.test(this.password) || !/[a-z]/.test(this.password) ||
          !/[0-9]/.test(this.password) || !/[^A-Za-z0-9]/.test(this.password)) {
        throw new Error('Use at least 8 characters with uppercase, lowercase, a number, and a symbol.');
      }

      await this.auth.initialize();
      const user = this.auth.user;
      if (!user) throw new Error(this.mode === 'change'
        ? 'Sign in to manage your password.'
        : 'This reset link is invalid or expired. Request a new password reset link.');
      const client = this.supabase.client;
      if (!client) throw new Error('Supabase is not configured.');
      const { data, error } = await client.auth.updateUser({ password: this.password });
      if (error) throw error;
      if (data.user?.id !== user.id) throw new Error('Password update returned an unexpected account.');

      this.notice = 'Password updated. Your Google sign-in and account remain unchanged.';
      await this.router.navigateByUrl(await this.access.landingPath(user.id), { replaceUrl: true });
    } catch (error) {
      this.error = this.message(error);
    } finally {
      this.password = '';
      this.confirmation = '';
      this.busy = false;
    }
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'Password request failed.';
  }
}
