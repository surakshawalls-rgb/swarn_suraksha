import { Injectable, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { BehaviorSubject } from 'rxjs';
import { Session, User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import { environment } from '../../../environments/environment';
import { NATIVE_OAUTH_REDIRECT, parseNativeAuthUrl } from './native-auth-url';

@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  private readonly sessionState = new BehaviorSubject<Session | null>(null);
  private readonly readyState = new BehaviorSubject(false);
  private authUnsubscribe: (() => void) | null = null;
  private initializeTask: Promise<void> | null = null;
  private oauthInProgress = false;
  // Android app only: Google sign-in runs in the phone's browser and returns through a deep link.
  private nativeSignIn: { resolve: () => void; reject: (error: Error) => void } | null = null;
  private nativeCallbackReceived = false;
  readonly session$ = this.sessionState.asObservable();
  readonly ready$ = this.readyState.asObservable();

  constructor(private readonly supabase: SupabaseService, private readonly router: Router) {
    if (this.supabase.client) {
      const { data } = this.supabase.client.auth.onAuthStateChange((_event, session) => {
        this.sessionState.next(session);
      });
      this.authUnsubscribe = () => data.subscription.unsubscribe();
    }
    if (Capacitor.isNativePlatform()) void this.listenForNativeSignIn();
  }

  get user(): User | null { return this.sessionState.value?.user ?? null; }
  get session(): Session | null { return this.sessionState.value; }

  initialize(): Promise<void> {
    if (!this.initializeTask) {
      this.initializeTask = this.restoreSession().catch(error => {
        // A failed restoration must be retryable instead of leaving a rejected
        // promise cached for the lifetime of the app.
        this.initializeTask = null;
        this.readyState.next(true);
        throw error;
      });
    }
    return this.initializeTask;
  }

  private async restoreSession(): Promise<void> {
    const client = this.supabase.client;
    if (!client) { this.readyState.next(true); return; }
    // The saved session lives in local storage. On a cold start the network can be slow or not ready yet
    // (the access token may need a refresh), so retry a few times instead of treating one slow attempt as
    // "signed out". The stored session is never discarded here; only an explicit sign-out removes it.
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const { data, error } = await this.withTimeout(client.auth.getSession(), 'Restoring your Supabase session', attempt === 0 ? 12000 : 8000);
        if (error) throw error;
        this.sessionState.next(data.session);
        this.readyState.next(true);
        return;
      } catch (error) {
        lastError = error;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1200 * (attempt + 1)));
      }
    }
    throw lastError;
  }

  private async withTimeout<T>(request: PromiseLike<T>, action: string, timeoutMs = 12000): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve(request),
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`${action} timed out. Check your connection and retry.`)), timeoutMs);
        })
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async signInWithGoogle(): Promise<void> {
    const client = this.requireClient();
    if (this.oauthInProgress) return;
    this.oauthInProgress = true;
    if (Capacitor.isNativePlatform()) { await this.signInWithGoogleNative(client); return; }
    const redirectTo = environment.oauthRedirectTo || new URL('/auth/callback', window.location.origin).toString();
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo }
    });
    if (error) {
      this.oauthInProgress = false;
      throw error;
    }
  }

  /** Opens Google sign-in in the phone's browser and waits until the deep link brings the user back (or they cancel). */
  private async signInWithGoogleNative(client: NonNullable<SupabaseService['client']>): Promise<void> {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: NATIVE_OAUTH_REDIRECT, skipBrowserRedirect: true }
    });
    if (error || !data.url) {
      this.oauthInProgress = false;
      throw error ?? new Error('Could not start Google sign-in. Please try again.');
    }

    this.nativeCallbackReceived = false;
    const finished = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.nativeSignIn = null;
        this.oauthInProgress = false;
        reject(new Error('Google sign-in took too long. Please try again.'));
      }, 180000);
      this.nativeSignIn = {
        resolve: () => { clearTimeout(timer); resolve(); },
        reject: (e: Error) => { clearTimeout(timer); reject(e); }
      };
    });

    try {
      await Browser.open({ url: data.url });
    } catch (openError) {
      const pending = this.nativeSignIn as { resolve: () => void } | null;
      this.nativeSignIn = null;
      this.oauthInProgress = false;
      pending?.resolve(); // stops the timeout
      throw openError;
    }
    return finished;
  }

  private async listenForNativeSignIn(): Promise<void> {
    try {
      await App.addListener('appUrlOpen', ({ url }) => void this.completeNativeSignIn(url));
      await Browser.addListener('browserFinished', () => this.onNativeBrowserClosed());
      const launch = await App.getLaunchUrl(); // app was closed while signing in and is being reopened by the link
      if (launch?.url) void this.completeNativeSignIn(launch.url);
    } catch {
      // Deep links unavailable: email/password sign-in and the website still work.
    }
  }

  private async completeNativeSignIn(url: string): Promise<void> {
    const result = parseNativeAuthUrl(url);
    if (!result) return;
    this.nativeCallbackReceived = true;
    const pending = this.nativeSignIn;
    this.nativeSignIn = null;

    try {
      if (result.error) {
        throw new Error(result.error === 'access_denied'
          ? 'Google sign-in was canceled. You can try again.'
          : `Authentication did not complete: ${result.error}`);
      }
      const client = this.supabase.client;
      if (!client || !result.code) throw new Error('The sign-in link is invalid. Request a new link and try again.');
      const { data, error } = await client.auth.exchangeCodeForSession(result.code);
      if (error) throw error;
      this.sessionState.next(data.session);
      pending?.resolve();
      try { await Browser.close(); } catch { /* the browser tab cannot always be closed from here; it is harmless */ }
      await this.router.navigateByUrl('/auth/callback', { replaceUrl: true });
    } catch (error) {
      this.oauthInProgress = false;
      const failure = error instanceof Error ? error : new Error('Google sign-in could not be completed.');
      if (pending) pending.reject(failure);
      else await this.router.navigate(['/login'], { queryParams: { error_description: failure.message }, replaceUrl: true });
    }
  }

  /** The browser tab was closed. If no sign-in link arrived shortly after, the user backed out. */
  private onNativeBrowserClosed(): void {
    if (!this.nativeSignIn) return;
    setTimeout(() => {
      const pending = this.nativeSignIn;
      if (!pending || this.nativeCallbackReceived) return;
      this.nativeSignIn = null;
      this.oauthInProgress = false;
      pending.reject(new Error('Google sign-in was canceled. You can try again.'));
    }, 2000);
  }

  async signInWithPassword(email: string, password: string): Promise<void> {
    const { data, error } = await this.requireClient().auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.sessionState.next(data.session);
  }

  get verificationRedirect(): string {
    return Capacitor.isNativePlatform() ? NATIVE_OAUTH_REDIRECT
      : new URL('/auth/callback', window.location.origin).toString();
  }

  async signUpWithPassword(email: string, password: string, fullName: string, mobile = ''): Promise<{ user: User; session: Session | null }> {
    const { data, error } = await this.requireClient().auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, ...(mobile ? { profile_mobile: mobile } : {}) },
        emailRedirectTo: this.verificationRedirect
      }
    });
    if (error) throw error;
    if (!data.user) throw new Error('Account creation did not return a user.');
    this.sessionState.next(data.session);
    return { user: data.user, session: data.session };
  }

  async endLocalSession(): Promise<void> {
    const { error } = await this.requireClient().auth.signOut({ scope: 'local' });
    if (error) throw error;
    this.sessionState.next(null);
  }

  signingOut = false;

  async signOut(): Promise<void> {
    if (this.signingOut) return;
    this.signingOut = true;
    try {
      const { error } = await this.requireClient().auth.signOut();
      if (error) throw error;
      this.sessionState.next(null);
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } finally {
      this.signingOut = false;
    }
  }

  cancelOAuthAttempt(): void { this.oauthInProgress = false; }

  private requireClient() {
    if (!this.supabase.client) throw new Error('Supabase is not configured. Add its project URL and publishable key to the environment configuration.');
    return this.supabase.client;
  }

  ngOnDestroy(): void { this.authUnsubscribe?.(); }
}