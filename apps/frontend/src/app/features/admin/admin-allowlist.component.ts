import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ALLOWLIST_BATCH, type AdminAllowlist, type AdminAllowlistAdded } from '@nanommo/shared';
import { findEmails } from '../../core/alpha-access';
import { ApiService } from '../../core/api.service';
import { LocaleService } from '../../core/locale.service';

/** Admin section: paste or upload the form's answers, tick who gets in, and manage the access list. */
@Component({
  selector: 'app-admin-allowlist',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-allowlist.component.html',
  styleUrls: ['./admin.component.css', './admin-allowlist.component.css'],
})
export class AdminAllowlistComponent implements OnInit {
  /** Address of the GM panel's API routes. */
  readonly base = input.required<string>();
  readonly locale = inject(LocaleService);
  private readonly api = inject(ApiService);

  readonly list = signal<AdminAllowlist | null>(null);
  readonly text = signal('');
  readonly checked = signal<ReadonlySet<string>>(new Set());
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly result = signal<AdminAllowlistAdded | null>(null);

  private readonly listed = computed(() => new Set(this.list()?.entries.map((e) => e.email)));
  readonly found = computed(() => findEmails(this.text()).map((f) => ({ ...f, listed: this.listed().has(f.email) })));
  readonly fresh = computed(() => this.found().filter((f) => !f.listed));
  readonly selected = computed(() => this.fresh().filter((f) => this.checked().has(f.email)).map((f) => f.email));
  readonly allSelected = computed(() => this.fresh().length > 0 && this.selected().length === this.fresh().length);

  ngOnInit(): void { void this.run(() => this.load()); }

  setText(text: string): void {
    this.text.set(text);
    this.checked.set(new Set());
    this.result.set(null);
  }

  async readFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (file) this.setText(await file.text());
    input.value = ''; // the same file can be chosen again
  }

  toggle(email: string): void {
    this.checked.update((old) => {
      const next = new Set(old);
      if (!next.delete(email)) next.add(email);
      return next;
    });
  }

  toggleAll(): void {
    this.checked.set(this.allSelected() ? new Set() : new Set(this.fresh().map((f) => f.email)));
  }

  add(): Promise<void> {
    const emails = this.selected();
    return this.run(async () => {
      const total: AdminAllowlistAdded = { added: 0, alreadyListed: 0 };
      try {
        for (let i = 0; i < emails.length; i += ALLOWLIST_BATCH) {
          const part = await firstValueFrom(this.api.post<AdminAllowlistAdded>(`${this.base()}/allowlist`, { emails: emails.slice(i, i + ALLOWLIST_BATCH) }));
          total.added += part.added;
          total.alreadyListed += part.alreadyListed;
        }
        this.checked.set(new Set());
        this.result.set(total);
      } finally {
        await this.load();
      }
    });
  }

  remove(email: string): Promise<void> {
    if (!confirm(`${this.locale.t('Remove from the access list?')}\n${email}`)) return Promise.resolve();
    return this.run(async () => {
      await firstValueFrom(this.api.post(`${this.base()}/allowlist/remove`, { email }));
      await this.load();
    });
  }

  private async load(): Promise<void> {
    this.list.set(await firstValueFrom(this.api.get<AdminAllowlist>(`${this.base()}/allowlist`)));
  }

  private async run(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.result.set(null);
    try {
      await work();
    } catch (err) {
      const message = err instanceof HttpErrorResponse ? err.error?.message ?? `${err.status} ${err.statusText}` : err;
      this.error.set(this.locale.t(String(message)));
    } finally {
      this.busy.set(false);
    }
  }
}
