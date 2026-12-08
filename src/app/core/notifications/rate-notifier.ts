import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

/** Look of the premium rate card. Must match ALERT_STYLES in supabase/functions/_shared/rate-alert.ts. */
export type RateCardStyle = 'premium' | 'royal' | 'ivory';

export interface RateNotifierShowOptions {
  style: RateCardStyle;
  title: string;
  body: string;
  /** INR per gram, GST included. */
  gold24k: number;
  gold22k?: number;
  silver: number;
  /** Silver per 10 grams (what the card shows). Worked out from `silver` when left out. */
  silver10?: number;
  /** Change since the previous alert in rupees (0 = nothing drawn). */
  d24?: number;
  d22?: number;
  dsi?: number;
  /** Silver change per 10 grams. */
  dsi10?: number;
  updatedAtMs?: number;
  url?: string;
  /** Marks the alert as a test so all three looks can be shown side by side. */
  test?: boolean;
}

export interface RateNotifierPlugin {
  show(options: RateNotifierShowOptions): Promise<{ shown: boolean }>;
  consumePendingOpen(): Promise<{ url?: string }>;
  addListener(eventName: 'rateNotificationOpened', listener: (event: { url: string }) => void): Promise<PluginListenerHandle>;
}

/** Native Android plugin (RateNotifierPlugin.java). Only call it on Android; the web build has no implementation. */
export const RateNotifier = registerPlugin<RateNotifierPlugin>('RateNotifier');