import { DeveloperCreditComponent } from './developer-credit.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { AuthService } from '../../core/auth/auth.service';
import { AccountAccessService } from '../../core/auth/account-access.service';
import { WorkspaceService } from '../dashboard/workspace.service';

@Component({
  standalone: true,
  imports: [DeveloperCreditComponent, CommonModule, IonicModule],
  template: `<main class="callback-page"><div class="callback-card"><span class="spinner" *ngIf="busy"></span><img *ngIf="!busy" style="margin:auto" class="sw-coin" src="/swarna-coin.svg" width="50" height="50" alt=""><h1>{{message}}</h1><p *ngIf="errorMessage" class="form-error">{{errorMessage}}</p><div class="callback-actions" *ngIf="profileSetupFailed"><button class="create-button" (click)="retryProfile()" [disabled]="busy">{{busy ? 'Retrying…' : 'Retry profile setup'}}</button><button class="inline-button" (click)="continueToWorkspace()" [disabled]="busy">Continue to workspace</button></div><div class="callback-actions" *ngIf="busy && slow"><button class="create-button" (click)="goToLogin()">Return to sign-in</button></div><div class="callback-actions" *ngIf="!busy && errorMessage && !profileSetupFailed"><button class="create-button" (click)="goToLogin()">Return to sign-in</button></div><app-developer-credit /></div></main>`
})
export class AuthCallbackComponent implements OnInit {
  message = 'Completing secure sign-in…';
  errorMessage = '';
  busy = true;
  slow = false;
  profileSetupFailed = false;

  constructor(
    private readonly auth: AuthService,
    private readonly access: AccountAccessService,
    private readonly workspace: WorkspaceService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly changeDetector: ChangeDetectorRef
  ) {}

  async ngOnInit(): Promise<void> {
    // If sign-in takes unusually long, offer a way back to the login page instead of an endless spinner.
    setTimeout(() => { if (this.busy) { this.slow = true; this.changeDetector.markForCheck(); } }, 8000);
    const providerError = this.route.snapshot.queryParamMap.get('error_description')
      ?? this.route.snapshot.queryParamMap.get('error');
    if (providerError) {
      this.busy = false;
      this.auth.cancelOAuthAttempt();
      this.errorMessage = providerError === 'access_denied'
        ? 'Google sign-in was canceled. You can try again.'
        : `Authentication did not complete: ${providerError}`;
      this.message = 'Sign-in was not completed';
      await this.router.navigate(['/login'], { queryParams: { error_description: this.errorMessage }, replaceUrl: true });
      return;
    }
    const isPasswordRecovery = this.route.snapshot.queryParamMap.get('flow') === 'recovery'
      || this.route.snapshot.queryParamMap.get('type') === 'recovery';
    try {
      await this.auth.initialize();
      if (isPasswordRecovery) {
        await this.router.navigateByUrl('/reset-password', { replaceUrl: true });
      } else if (this.auth.user) {
        try {
          await this.workspace.ensureProfile();
          await this.router.navigateByUrl(await this.access.landingPath(this.auth.user.id), { replaceUrl: true });
        } catch (error) {
          this.busy = false;
          this.profileSetupFailed = true;
          this.message = 'Sign-in succeeded, but profile setup needs attention.';
          this.errorMessage = error instanceof Error ? error.message : 'Could not save your user profile.';
          this.changeDetector.markForCheck();
        }
      }
      else {
        this.busy = false;
        this.auth.cancelOAuthAttempt();
        await this.router.navigate(['/login'], { queryParams: { reason: 'session' }, replaceUrl: true });
      }
    } catch (error) {
      this.busy = false;
      this.message = 'Could not finish secure sign-in.';
      this.errorMessage = error instanceof Error ? error.message : 'Session restoration failed. Return to sign-in and try again.';
      this.changeDetector.markForCheck();
    }
  }

  async retryProfile(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.errorMessage = '';
    try {
      await this.workspace.ensureProfile();
      this.profileSetupFailed = false;
      const user = this.auth.user;
      if (!user) throw new Error('Your sign-in session is missing or expired. Sign in again.');
      await this.router.navigateByUrl(await this.access.landingPath(user.id), { replaceUrl: true });
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'Could not save your user profile.';
    } finally {
      this.busy = false;
      this.changeDetector.markForCheck();
    }
  }

  async continueToWorkspace(): Promise<void> {
    await this.router.navigateByUrl('/account', { replaceUrl: true });
  }

  async goToLogin(): Promise<void> {
    this.auth.cancelOAuthAttempt();
    await this.router.navigate(['/login'], { queryParams: { error_description: this.errorMessage }, replaceUrl: true });
  }
}