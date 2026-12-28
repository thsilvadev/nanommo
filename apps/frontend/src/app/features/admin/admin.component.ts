import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { AdminOverview } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { LocaleService } from '../../core/locale.service';
import { AdminAllowlistComponent } from './admin-allowlist.component';

const REFRESH_MS = 30_000;

/**
 * GM admin panel. The server decides access (its API answers 404 to anyone but a GM); this page holds no
 * secret and only leaves for /play on 404.
 */
@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [DatePipe, AdminAllowlistComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.css',
})
export class AdminComponent {
  readonly locale = inject(LocaleService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  /** The page and its API routes share the same secret address. */
  readonly base = `/${inject(ActivatedRoute).snapshot.paramMap.get('panel')}`;

  readonly overview = signal<AdminOverview | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly autoRefresh = signal(true);
  private timer: ReturnType<typeof setInterval> | null = null;
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.gone = true; this.stop(); });
    void this.refresh().then(() => { if (this.overview()) this.start(); });
  }

  async refresh(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    try {
      const next = await firstValueFrom(this.api.get<AdminOverview>(`${this.base}/overview`));
      if (this.gone) return;
      this.overview.set(next);
      this.error.set(null);
    } catch (err) {
      if (err instanceof HttpErrorResponse && (err.status === 404 || err.status === 401)) {
        this.stop();
        this.overview.set(null);
        await this.router.navigateByUrl('/play');
        return;
      }
      this.error.set(err instanceof HttpErrorResponse ? `${err.status} ${err.statusText}` : String(err));
    } finally {
      this.loading.set(false);
    }
  }

  toggleAuto(): void {
    this.autoRefresh.update((v) => !v);
    if (this.autoRefresh()) this.start(); else this.stop();
  }

  ms(v: number | null): string { return v === null ? '—' : `${v.toFixed(1)} ms`; }
  money(cents: number): string { return this.locale.formatMoneyBRL(cents); }
  num(n: number | null | undefined): string { return n === null || n === undefined ? '—' : this.locale.formatNumber(n); }
  statuses(byStatus: Record<string, number>): Array<[string, number]> { return Object.entries(byStatus).sort((a, b) => b[1] - a[1]); }
  uptime(seconds: number): string {
    const d = Math.floor(seconds / 86400); const h = Math.floor((seconds % 86400) / 3600); const m = Math.floor((seconds % 3600) / 60);
    return `${d ? d + 'd ' : ''}${h}h ${m}m`;
  }

  private start(): void {
    this.stop();
    if (!this.autoRefresh()) return;
    this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
