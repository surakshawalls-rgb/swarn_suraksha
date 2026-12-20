import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { BehaviorSubject } from 'rxjs';
import { SupabaseService } from '../supabase/supabase.service';
import { RateNotifier } from './rate-notifier';
import type { AccountAccess } from '../auth/account-access.service';

export type RatePushState = 'unsupported' | 'off' | 'on' | 'denied' | 'busy' | 'error';
export interface RatePushStatus { state: RatePushState; message: string; }

/** Same id as MainActivity.RATE_CHANNEL_ID. The channel (chime + vibration) is created natively at app start. */
const CHANNEL_ID = 'rate_alerts_v1';
/** Fixed id: a new local alert replaces the previous one instead of stacking. */
const LOCAL_ID = 7001;
const KEY_ENABLED = 'ss_rate_alerts_enabled';
const KEY_TOKEN = 'ss_rate_alerts_token';
/** Set once the Android permission dialog has been shown after sign-in, so customers are never nagged. */
const KEY_ASKED = 'ss_rate_alerts_asked';
const REGISTRATION_TIMEOUT_MS = 20000;

@Injectable({ providedIn: 'root' })
export class RatePushService {
  private readonly router = inject(Router);
  private readonly supabase = inject(SupabaseService);

  /** Alerts only exist in the Android app; the web build shows an explanatory note instead. */
  readonly supported = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  readonly status$ = new BehaviorSubject<RatePushStatus>({ state: this.supported ? 'off' : 'unsupported', message: '' });

  private started = false;
  private checkedReminder = '';
  eligibleForReminder(a: AccountAccess) {
    return this.supported && !a.platform_admin_access && !a.business_access &&
      a.can_apply_for_business && !a.businesses.length &&
      !a.applications.some(row => ['approved','pending'].includes(row.status));
  }
  remindersEnabled(id:string){return this.store('business-reminders:'+id)==='on';}
  setReminders(id:string,on:boolean){this.save('business-reminders:'+id,on?'on':null);}

  // Decide on an authenticated visit so a future reminder cannot outlive eligibility.
  async maybeRemind(a:AccountAccess){
    const id=a.user_id,key='business-reminder-last:'+id;
    if (!this.eligibleForReminder(a) || !this.remindersEnabled(id) || this.checkedReminder===id) return;
    this.checkedReminder=id;
    if(Date.now()-Number(this.store(key))<7*86400000 || Math.random()>=0.25)return;
    try{
      if((await LocalNotifications.checkPermissions()).display!=='granted')return;
      const session=await this.supabase.client?.auth.getSession();
      if(session?.data.session?.user.id!==id || !this.remindersEnabled(id))return;
      await LocalNotifications.schedule({notifications:[{
        id:732401, title:'Run your shop with SwarnaSuraksha',
        body:'Register your business to manage billing, stock, Khata and Girvi.',
        smallIcon:'ic_stat_rate',extra:{url:'/account?register=1'}
      }]});
      this.save(key,String(Date.now()));
    }catch{ /* Optional reminders must never interrupt account access. */ }
  }
  private promptRunning = false;
  private pending: { resolve: (token: string) => void; reject: (e: Error) => void } | null = null;

  private set(state: RatePushState, message = ''): void { this.status$.next({ state, message }); }
  private store(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
  private save(key: string, value: string | null): void {
    try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* storage unavailable */ }
  }

  /** Call once at app start. Registers listeners and, if the user already opted in, refreshes the device token. */
  async start(): Promise<void> {
    if (!this.supported || this.started) return;
    this.started = true;
    try {
      await PushNotifications.addListener('registration', (t) => void this.onToken(t.value));
      await PushNotifications.addListener('registrationError', (e) => this.pending?.reject(new Error(e.error || 'Registration failed')));
      // App is open: Android does not draw FCM notifications itself, so raise one on the same channel (same chime + vibration).
      await PushNotifications.addListener('pushNotificationReceived', (n) => void this.showLocal(n.title ?? '', n.body ?? '', n.data));
      await PushNotifications.addListener('pushNotificationActionPerformed', (a) => this.open(a.notification.data));
      await LocalNotifications.addListener('localNotificationActionPerformed', (a) => this.open(a.notification.extra));
    } catch { return; }

    // Tapping the premium rate notification opens the rates page (older native builds have no such plugin: ignore).
    try {
      await RateNotifier.addListener('rateNotificationOpened', (e) => this.open({ url: e.url }));
      const pending = await RateNotifier.consumePendingOpen();
      if (pending?.url) setTimeout(() => this.open({ url: pending.url }), 300);
    } catch { /* no native card renderer in this build */ }

    if (this.store(KEY_ENABLED) !== '1') return;
    try {
      const permission = await PushNotifications.checkPermissions();
      if (permission.receive !== 'granted') { this.save(KEY_ENABLED, null); this.set('denied', this.blockedMessage); return; }
      this.set('on');
      await PushNotifications.register(); // tokens rotate: re-send the current one
    } catch { /* stay silent: the next app start retries */ }
  }

  /**
   * Called once the user is signed in. Asks for notification permission (Android shows its own dialog) and registers
   * this phone for rate alerts, without the user having to find a button. Asks at most once; the "Turn on alerts"
   * button on the rates card stays available for anyone who said no.
   */
  async promptAfterLogin(): Promise<void> {
    if (!this.supported || this.promptRunning) return;
    this.promptRunning = true;
    try {
      await this.start();
      if (this.store(KEY_ENABLED) === '1') return; // already on: start() refreshed the token
      const permission = await PushNotifications.checkPermissions();
      if (permission.receive === 'granted') { await this.enable(); return; } // no dialog needed, just register this phone
      if (permission.receive === 'denied') { this.set('denied', this.blockedMessage); return; }
      if (this.store(KEY_ASKED) === '1') return; // already asked once
      this.save(KEY_ASKED, '1');
      await this.enable(); // shows the Android permission dialog
    } catch { /* silent: the next sign-in or app start tries again */ } finally {
      this.promptRunning = false;
    }
  }

  async enable(): Promise<void> {
    if (!this.supported) return;
    this.set('busy');
    try {
      const permission = await PushNotifications.requestPermissions();
      if (permission.receive !== 'granted') { this.set('denied', this.blockedMessage); return; }
      const registered = new Promise<string>((resolve, reject) => {
        this.pending = { resolve, reject };
        setTimeout(() => reject(new Error('Timed out. Check your internet connection and try again.')), REGISTRATION_TIMEOUT_MS);
      });
      await PushNotifications.register();
      await registered;
      this.save(KEY_ENABLED, '1');
      this.set('on');
    } catch (e) {
      this.pending = null;
      this.set('error', e instanceof Error ? e.message : 'Could not turn on rate alerts.');
    }
  }

  async disable(): Promise<void> {
    if (!this.supported) return;
    this.set('busy');
    try {
      const token = this.store(KEY_TOKEN);
      if (token) await (this.supabase.client as any)?.rpc('ss_unregister_push_device', { p_token: token });
      await PushNotifications.unregister();
    } catch { /* best effort: server prunes dead tokens on its next send */ }
    this.save(KEY_ENABLED, null);
    this.save(KEY_TOKEN, null);
    this.set('off');
  }

  /**
   * "Quick check on this phone": draws the premium rate card on this phone with sample prices, without the server.
   * Shows whether Android permission, the notification channel and the card renderer work.
   */
  async testOnThisPhone(): Promise<string> {
    if (!this.supported) return 'Rate alerts work only in the Android app. Open the Android app to test.';
    try {
      let permission = await PushNotifications.checkPermissions();
      if (permission.receive !== 'granted') permission = await PushNotifications.requestPermissions();
      if (permission.receive !== 'granted') return this.blockedMessage;
      const title = 'TEST - Latest rates per 10 g';
      const body = 'Gold \u20b972,100.00 \u00b7 Silver \u20b91,030.00 per 10 g';
      try {
        const result = await RateNotifier.show({
          style: 'premium', title, body, gold24k: 7210, silver: 103, silver10: 1030,
          d24: 45, dsi: -0.5, dsi10: -5, updatedAtMs: Date.now(), url: '/personal', test: true,
        });
        return result.shown
          ? 'Test notification shown. Pull down the notification bar to see it. This checks this phone only, not the server.'
          : 'Android did not show the notification. Open Android Settings \u203A Apps \u203A SwarnaSuraksha \u203A Notifications and turn on "Gold & Silver rate alerts".';
      } catch {
        await this.showLocal(title, body, { url: '/personal' }); // older native build without the card renderer
        return 'Test notification sent (classic style). Pull down the notification bar to see it.';
      }
    } catch (e) {
      return e instanceof Error ? e.message : 'Test could not run. Please try again.';
    }
  }

  /**
   * "Test rate notification": registers this phone if needed, then asks the server to send a real push through
   * Firebase to this phone only (using the latest saved gold and silver rates). Scheduled alerts use the same delivery service.
   */
  async testFromServer(): Promise<string> {
    if (!this.supported) return 'Rate alerts work only in the Android app. Open the Android app to test.';
    try {
      if (this.store(KEY_ENABLED) !== '1' || !this.store(KEY_TOKEN)) {
        await this.enable();
        const state = this.status$.value;
        if (state.state !== 'on') return state.message || 'Could not turn on rate alerts on this phone.';
      }
      const token = this.store(KEY_TOKEN);
      const client = this.supabase.client as any;
      if (!token || !client) return 'This phone is not registered yet. Tap the test again.';

      const { data, error } = await client.functions.invoke('send-test-alert', { body: { token } });
      let code = '';
      if (error) {
        try { code = String((await error.context?.json?.())?.error ?? ''); } catch { /* no body */ }
        if (!code) return 'Could not reach the server. Check your internet connection and try again.';
      } else if (data?.outcome === 'delivered') {
        return 'Test sent. A rate notification should appear on this phone within a few seconds.';
      } else if (data?.outcome === 'not_delivered') {
        return `Firebase did not deliver the test${data?.rejected ? ' (message rejected)' : ''}. Tell your developer.`;
      }

      switch (code) {
        case 'TOKEN_NOT_REGISTERED':
        case 'TOKEN_GONE':
          this.save(KEY_ENABLED, null); this.save(KEY_TOKEN, null);
          return 'The server does not know this phone yet. Tap the test again to register it.';
        case 'RATE_LIMITED': return 'Please wait 30 seconds before testing again.';
        case 'RATES_UNAVAILABLE': return 'The server has no saved gold and silver rates yet, so there is nothing to send.';
        case 'FCM_NOT_CONFIGURED':
        case 'FCM_CONFIG_INVALID':
        case 'FCM_AUTH_FAILED': return `The server could not sign in to Firebase (${code}). Check the FIREBASE_SERVICE_ACCOUNT secret.`;
        default: return `Test failed${code ? ` (${code})` : ''}. Tell your developer.`;
      }
    } catch (e) {
      return e instanceof Error ? e.message : 'Test could not run. Please try again.';
    }
  }

  private get blockedMessage(): string {
    return 'Notifications are blocked. Open Android Settings \u203A Apps \u203A SwarnaSuraksha \u203A Notifications and allow them.';
  }

  private async onToken(token: string): Promise<void> {
    try {
      const client = this.supabase.client as any;
      if (!client) throw new Error('App is not configured.');
      let version: string | null = null;
      try { version = (await App.getInfo()).version; } catch { /* optional */ }
      const { error } = await client.rpc('ss_register_push_device', { p_token: token, p_platform: 'android', p_app_version: version });
      if (error) throw new Error(error.message);
      this.save(KEY_TOKEN, token);
      this.pending?.resolve(token);
    } catch (e) {
      this.pending?.reject(e instanceof Error ? e : new Error('Could not register this phone.'));
    } finally { this.pending = null; }
  }

  private async showLocal(title: string, body: string, extra: unknown): Promise<void> {
    try {
      const permission = await LocalNotifications.checkPermissions();
      if (permission.display !== 'granted') {
        const asked = await LocalNotifications.requestPermissions();
        if (asked.display !== 'granted') return;
      }
      await LocalNotifications.schedule({
        notifications: [{ id: LOCAL_ID, title, body, channelId: CHANNEL_ID, smallIcon: 'ic_stat_rate', iconColor: '#C9A227', extra }],
      });
    } catch { /* never let a notification error break the app */ }
  }

  /** Tapping an alert opens the public rates page. Only known in-app paths are accepted from the payload. */
  private open(data: unknown): void {
    const url = (data as { url?: unknown } | null)?.url;
    if (url === '/account?register=1') { void this.router.navigateByUrl(url); return; }
    const target = typeof url === 'string' && /^\/(personal|dashboard)(\/|$)/.test(url) ? url : '/personal';
    void this.router.navigateByUrl(target);
  }
}
