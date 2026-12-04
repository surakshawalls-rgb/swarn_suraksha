import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { BehaviorSubject } from 'rxjs';
import { SupabaseService } from '../supabase/supabase.service';
import { RateNotifier } from './rate-notifier';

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
    const target = typeof url === 'string' && /^\/(personal|dashboard)(\/|$)/.test(url) ? url : '/personal';
    void this.router.navigateByUrl(target);
  }
}