import { Injectable, NgZone, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';

export type HumanAction = 'register' | 'login' | 'forgot-password';
interface Turnstile {
  render(host: HTMLElement, options: Record<string, unknown>): string | undefined;
  execute(id: string): void;
  remove(id: string): void;
}
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/** A person who has to click the box gets this long; then the form is sent without an answer and the server refuses it. */
const ANSWER_MS = 60_000;
const WIDGET_PX = 300;

/** The anti-bot check of the auth forms (Cloudflare Turnstile), as the server asks for it; nothing at all when it is off. */
@Injectable({ providedIn: 'root' })
export class HumanCheckService {
  private readonly api = inject(ApiService);
  private readonly zone = inject(NgZone);
  private siteKey: Promise<string | null> | null = null;
  private script: Promise<Turnstile> | null = null;

  /** Ahead of the submit, so the click does not wait for two downloads. */
  prepare(): void { void this.key().then((key) => (key ? this.load() : null)).catch(() => undefined); }

  /** A fresh single-use answer, or undefined: check off, script blocked or never answered. The server has the last word. */
  async token(host: HTMLElement, action: HumanAction): Promise<string | undefined> {
    const key = await this.key();
    if (!key) return undefined;
    const turnstile = await this.load().catch(() => null);
    if (!turnstile) return undefined;
    return this.zone.runOutsideAngular(() => new Promise<string | undefined>((resolve) => {
      const box = host.appendChild(document.createElement('div'));
      // The widget is never narrower than 300 px: in a narrower form it is drawn smaller.
      if (host.clientWidth > 0 && host.clientWidth < WIDGET_PX) { box.style.width = `${WIDGET_PX}px`; box.style.setProperty('zoom', String(host.clientWidth / WIDGET_PX)); }
      let id: string | undefined, settled = false;
      const done = (token?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        // After the callback returns: Turnstile is still using its widget here.
        setTimeout(() => { if (id !== undefined) turnstile.remove(id); box.remove(); });
        this.zone.run(() => resolve(token));
      };
      const timer = setTimeout(() => done(), ANSWER_MS);
      id = turnstile.render(box, {
        sitekey: key, action, theme: 'dark', size: 'flexible', appearance: 'interaction-only', execution: 'execute',
        callback: (token: string) => done(token), 'error-callback': () => { done(); return true; }, 'unsupported-callback': () => done(),
      });
      if (id === undefined) done(); else turnstile.execute(id);
    }));
  }

  private key(): Promise<string | null> {
    this.siteKey ??= firstValueFrom(this.api.get<{ siteKey: string | null }>('/auth/human-check')).then((c) => c?.siteKey ?? null)
      .catch(() => { this.siteKey = null; return null; });
    return this.siteKey;
  }

  private load(): Promise<Turnstile> {
    this.script ??= new Promise<Turnstile>((resolve, reject) => {
      const el = document.createElement('script');
      el.src = SCRIPT; el.async = true;
      el.onload = () => { const t = (window as unknown as { turnstile?: Turnstile }).turnstile; if (t) resolve(t); else reject(new Error('no turnstile')); };
      el.onerror = () => { el.remove(); this.script = null; reject(new Error('turnstile blocked')); };
      document.head.appendChild(el);
    });
    return this.script;
  }
}
