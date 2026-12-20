import { FormsModule, NgForm } from '@angular/forms';
import { DeveloperCreditComponent } from './developer-credit.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AccountAccessService } from '../../core/auth/account-access.service';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  standalone: true,
  imports: [DeveloperCreditComponent, CommonModule, FormsModule, RouterLink],
  styleUrls: ['./login-premium.scss', './signup.scss'],
  templateUrl: './create-account.component.html'
})
export class CreateAccountComponent implements OnInit {
  busy = '';
  submitted = false;
  fullName = '';
  mobile = '';
  email = typeof history.state?.email === 'string' ? history.state.email : '';
  password = '';
  repeat = '';
  show = false;
  error = '';

  constructor(
    private readonly cdr: ChangeDetectorRef,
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


  async submit(form: NgForm) {
    if (this.busy) return;
    this.error = '';
    const name = this.fullName.trim().replace(/\s+/g, ' ');
    const mobile = this.mobile.replace(/[\s()-]/g, '').replace(/^\+91/, '');
    if (!name) this.error = 'Enter your full name.';
    else if (!this.email.trim() || form.controls['email']?.invalid) this.error = 'Enter a valid email address.';
    else if (this.mobile.trim() && !/^[6-9][0-9]{9}$/.test(mobile)) this.error = 'Enter a valid 10-digit Indian mobile number or leave it blank.';
    else if (this.password.length < 8 || !/[A-Z]/.test(this.password) || !/[a-z]/.test(this.password) ||
             !/[0-9]/.test(this.password) || !/[^A-Za-z0-9\s]/.test(this.password)) this.error = 'Your password must meet all the requirements above.';
    else if (this.password !== this.repeat) this.error = 'The passwords do not match.';
    if (this.error) return;

    this.busy = 'email';
    this.email = this.email.trim();
    try {
      const result = await this.auth.signUpWithPassword(this.email, this.password, name, mobile);
      this.password = this.repeat = '';
      this.show = false;
      if (result.session) await this.router.navigateByUrl('/auth/callback', { replaceUrl: true });
      else this.submitted = true;
    } catch (error) {
      this.error = this.message(error);
    } finally {
      this.busy = '';
      this.cdr.markForCheck();
    }
  }

  async createWithGoogle() {
    if (this.busy) return;
    this.busy = 'google';
    this.error = '';
    try {
      await this.auth.signInWithGoogle();
    } catch (error) {
      this.error = this.message(error);
    } finally {
      this.busy = '';
      this.cdr.markForCheck();
    }
  }

  private message(error: unknown): string {
    const e = error as { code?: string; status?: number };
    if (e?.status === 429) return 'Too many attempts. Please wait a few minutes before trying again.';
    if (e?.code === 'weak_password') return 'Choose a stronger password and try again.';
    if (e?.code === 'user_already_exists' || e?.code === 'email_exists') return 'Try signing in or resetting your password.';
    if (this.busy === 'google') return 'Google sign-in did not finish. Try again or sign up with email.';
    return 'We could not complete signup. Check your details and connection, then try again.';
  }
}
