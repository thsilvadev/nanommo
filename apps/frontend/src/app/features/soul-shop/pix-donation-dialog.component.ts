import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PixPackage, PixPackageId, PixPaymentView } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { LocaleService } from '../../core/locale.service';

const POLL_INTERVAL_MS = 4000;
const ART_IDS = new Set(['brl_5', 'brl_10', 'brl_25', 'brl_50', 'brl_100', 'brl_500']);
/** R$ 1 = 1000 ST before the bonus. */
const BASE_ST_PER_CENT = 10;

@Component({
  selector: 'app-pix-donation-dialog', standalone: true,
  templateUrl: './pix-donation-dialog.component.html', styleUrls: ['./arcane.css', './pix-donation-dialog.component.css', './pix-pay.css'],
})
export class PixDonationDialogComponent {
  readonly packages = input.required<readonly PixPackage[]>();
  readonly closed = output<void>();
  readonly locale = inject(LocaleService);
  private readonly api = inject(ApiService);
  readonly selected = signal<PixPackageId | null>(null);
  readonly payment = signal<PixPaymentView | null>(null);
  readonly busy = signal(false); readonly error = signal(''); readonly copied = signal(false);
  private readonly now = signal(Date.now());
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private polling = false;
  /** Set on close or destroy: a create still in flight must not start timers afterwards. */
  private done = false;

  readonly remaining = computed(() => {
    const p = this.payment(); if (!p) return '';
    const secs = Math.max(0, Math.floor((new Date(p.expiresAt).getTime() - this.now()) / 1000));
    return `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  });

  constructor() { inject(DestroyRef).onDestroy(() => { this.done = true; this.stopTimers(); }); }

  money(cents: number) { return this.locale.formatMoneyBRL(cents); }
  number(n: number) { return this.locale.formatNumber(n); }
  art(id: string) { return `/assets/ui/soul-shop/pack-${ART_IDS.has(id) ? id : 'brl_25'}.webp`; }
  /** One more sparkle per pack, from 1 on the smallest to 6 on the treasure. */
  sparkles(index: number) { return Array.from({ length: Math.min(6, index + 1) }, (_, i) => i); }
  baseLine(p: PixPackage) {
    const base = p.amountCents * BASE_ST_PER_CENT;
    return this.locale.t('{base} + {bonus} bonus').replace('{base}', this.number(base)).replace('{bonus}', this.number(p.soulTokens - base));
  }
  readonly ctaLabel = computed(() => {
    const p = this.packages().find((x) => x.id === this.selected());
    return p ? this.locale.t('Generate PIX · {price}').replace('{price}', this.money(p.amountCents)) : this.locale.t('Generate PIX');
  });
  credited(p: PixPaymentView) { return this.locale.t('Thank you! +{n} ST added.').replace('{n}', this.number(p.soulTokens)); }

  async generate() {
    const packageId = this.selected(); if (!packageId || this.busy()) return;
    this.busy.set(true); this.error.set('');
    try {
      const created = await firstValueFrom(this.api.post<PixPaymentView>('/payments/pix', { packageId }));
      if (this.done) return;
      this.payment.set(created);
      this.startTimers();
    } catch (e: any) {
      const msg = e?.error?.message;
      this.error.set(this.locale.t(typeof msg === 'string' ? msg : 'Could not create the PIX charge. Please try again in a moment.'));
    } finally { this.busy.set(false); }
  }

  async copy() {
    const code = this.payment()?.qrCode; if (!code) return;
    try { await navigator.clipboard.writeText(code); } catch { return; }
    this.copied.set(true);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(false), 2000);
  }

  close() { this.done = true; this.stopTimers(); this.closed.emit(); }

  private startTimers() {
    this.stopTimers();
    if (this.done || this.payment()?.status !== 'pending') return;
    this.now.set(Date.now());
    this.clockTimer = setInterval(() => this.now.set(Date.now()), 1000);
    this.pollTimer = setInterval(() => void this.poll(), POLL_INTERVAL_MS);
  }

  private stopTimers() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.pollTimer = this.clockTimer = this.copiedTimer = null;
  }

  private async poll() {
    const current = this.payment(); if (!current || this.polling) return;
    this.polling = true;
    try {
      const next = await firstValueFrom(this.api.get<PixPaymentView>(`/payments/pix/${current.id}`));
      if (!this.pollTimer) return; // closed while the request was in flight
      this.payment.set(next);
      if (next.status !== 'pending' || Date.now() >= new Date(next.expiresAt).getTime()) this.stopTimers();
    } catch { /* transient; the next tick retries */ }
    finally { this.polling = false; }
  }
}
