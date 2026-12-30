import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { LocaleService } from './locale.service';
import { environment } from '../../environments/environment';

/** The switches of the settings menu; one switch may cover more than one kind the server sends. */
export const PUSH_SWITCHES = [
  { label: 'Town events', kinds: ['town_event'] },
  { label: 'Tournament', kinds: ['tournament'] },
  { label: 'Group invitation', kinds: ['party_invite'] },
  { label: 'Friend request', kinds: ['friend_request'] },
  { label: 'Market sale', kinds: ['market_sale'] },
  { label: 'Level up', kinds: ['level_up'] },
  { label: 'Full bag and rare stone lost', kinds: ['inventory_full', 'rare_drop_discarded'] },
] as const;
export type PushSwitch = typeof PUSH_SWITCHES[number];

interface PushBootstrap { acknowledged: string[]; muted?: string[]; push: { enabled: boolean; publicKey: string | null }; }
@Injectable({ providedIn: 'root' })
export class BrowserNotificationsService {
  private readonly api = inject(ApiService);
  private readonly locale = inject(LocaleService);
  readonly enabled = signal(false);
  readonly acknowledged = signal<string[]>([]);
  readonly supported = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  /** 'idle': off (not subscribed on this browser); 'failed': the last switch on/off threw. */
  readonly status = signal<'idle' | 'enabled' | 'denied' | 'unsupported' | 'unavailable' | 'failed'>('idle');
  /** Kinds the player switched off, as the server keeps them. */
  readonly muted = signal<readonly string[]>([]);
  /** The last change of one kind did not reach the server. */
  readonly kindFailed = signal(false);
  /** A switch on/off is in flight. */
  readonly busy = signal(false);

  /**
   * Reads what this browser really has (permission + push subscription), without asking for anything: the settings
   * switch shows it when the menu opens.
   */
  async refresh(): Promise<void> {
    if (!this.supported) { this.status.set('unsupported'); return; }
    if (Notification.permission === 'denied') { this.status.set('denied'); return; }
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = Notification.permission === 'granted' ? await registration?.pushManager.getSubscription() : null;
      this.enabled.set(!!subscription);
      this.status.set(subscription ? 'enabled' : 'idle');
    } catch { /* Keep the last known state. */ }
  }

  isOn(row: PushSwitch): boolean { return !row.kinds.some(kind => this.muted().includes(kind)); }

  async toggleKind(row: PushSwitch): Promise<void> {
    if (this.busy()) return;
    const before = this.muted(), off = this.isOn(row), kinds: readonly string[] = row.kinds;
    const muted = off ? [...before, ...kinds] : before.filter(kind => !kinds.includes(kind));
    this.muted.set(muted);
    this.kindFailed.set(false);
    this.busy.set(true);
    try { this.muted.set((await firstValueFrom(this.api.put<{ muted: string[] }>('/notifications/preferences', { muted }))).muted); }
    catch { this.muted.set(before); this.kindFailed.set(true); }
    finally { this.busy.set(false); }
  }

  /** The settings switch. */
  async toggle(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try { await (this.status() === 'enabled' ? this.disable() : this.enable()); } finally { this.busy.set(false); }
  }

  /** Unsubscribes this browser and tells the server to forget its endpoint. */
  async disable(): Promise<void> {
    if (!this.supported) { this.status.set('unsupported'); return; }
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await this.api.post('/notifications/push/unsubscribe', { endpoint }).toPromise();
      }
      this.enabled.set(false); this.status.set('idle');
    } catch (error) {
      console.error('Unable to disable browser notifications', error);
      this.status.set('failed');
    }
  }

  async syncExistingSubscription(): Promise<void> {
    try {
      const bootstrap = await this.api.get<PushBootstrap>('/notifications').toPromise();
      this.acknowledged.set(bootstrap?.acknowledged ?? []);
      this.muted.set(bootstrap?.muted ?? []);
      if (!this.supported || Notification.permission !== 'granted' || !bootstrap?.push.enabled || !bootstrap.push.publicKey) return;
      const registration = await navigator.serviceWorker.register('/sw.js?api=' + encodeURIComponent(environment.apiBaseUrl), { scope: '/' });
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) return;
      await this.api.post('/notifications/push/subscribe', { subscription: subscription.toJSON(), locale: this.locale.locale() }).toPromise();
      this.enabled.set(true); this.status.set('enabled');
    } catch { /* Push is optional and must never block gameplay startup. */ }
  }
  async enable(): Promise<void> {
    if (!this.supported) { this.status.set('unsupported'); return; }
    if (Notification.permission === 'denied') { this.status.set('denied'); return; }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { this.status.set(permission === 'denied' ? 'denied' : 'idle'); return; }
      const bootstrap = await this.api.get<PushBootstrap>('/notifications').toPromise();
      this.acknowledged.set(bootstrap?.acknowledged ?? []);
      this.muted.set(bootstrap?.muted ?? []);
      if (!bootstrap?.push.enabled || !bootstrap.push.publicKey) { this.status.set('unavailable'); return; }
      const registration = await navigator.serviceWorker.register('/sw.js?api=' + encodeURIComponent(environment.apiBaseUrl), { scope: '/' });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: this.urlBase64ToUint8Array(bootstrap.push.publicKey) as BufferSource });
      await this.api.post('/notifications/push/subscribe', { subscription: subscription.toJSON(), locale: this.locale.locale() }).toPromise();
      this.enabled.set(true); this.status.set('enabled');
    } catch (error) {
      console.error('Unable to enable browser notifications', error);
      this.status.set('failed');
    }
  }

  hasAcknowledged(key: string): boolean { return this.acknowledged().includes(key); }
  async acknowledge(key: string): Promise<void> {
    if (!key || this.hasAcknowledged(key)) return;
    const next = [...this.acknowledged(), key];
    this.acknowledged.set(next);
    try {
      await this.api.post('/notifications/acknowledge', { keys: [key] }).toPromise();
    } catch {
      this.acknowledged.set(this.acknowledged().filter(value => value !== key));
    }
  }
  private urlBase64ToUint8Array(value: string): Uint8Array {
    const padding = '='.repeat((4 - value.length % 4) % 4);
    const raw = atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...raw].map(char => char.charCodeAt(0)));
  }
}
