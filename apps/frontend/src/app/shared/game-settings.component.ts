import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { AuthStore } from '../core/auth.store';
import { BrowserNotificationsService, PUSH_SWITCHES } from '../core/browser-notifications.service';
import { LocaleService } from '../core/locale.service';
import { PasserPreference } from '../features/play/arena/passers/passer-preference.service';
import { LoginMusicControlComponent } from './login-music-control.component';

@Component({
  selector: 'app-game-settings',
  standalone: true,
  imports: [CommonModule, LoginMusicControlComponent],
  templateUrl: './game-settings.component.html',
  styleUrl: './game-settings.component.css',
})
export class GameSettingsComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly auth = inject(AuthStore);
  protected readonly localeService = inject(LocaleService);
  protected logout(): void { this.settingsOpen.set(false); this.auth.logout(); }
  protected readonly browserNotifications = inject(BrowserNotificationsService);
  protected readonly passers = inject(PasserPreference);
  protected readonly pushSwitches = PUSH_SWITCHES;
  protected readonly settingsOpen = signal(false);
  protected readonly deleteAccountOpen = signal(false);
  protected readonly deleteConfirm = signal('');
  protected readonly deleteAccountError = signal<string | null>(null);
  protected readonly deleting = signal(false);

  protected changeLocale(locale: 'pt-BR' | 'en-US'): void {
    this.localeService.setLocale(locale);
    void this.browserNotifications.syncExistingSubscription();
  }

  protected toggleSettings(): void {
    const open = !this.settingsOpen();
    this.settingsOpen.set(open);
    if (open) void this.browserNotifications.refresh();
  }

  protected toggleBrowserNotifications(): void {
    void this.browserNotifications.toggle();
  }

  @HostListener('document:click', ['$event'])
  protected onOutsideClick(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.settingsOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.settingsOpen.set(false);
    this.cancelDeleteAccount();
  }

  protected openDeleteAccount(): void {
    this.settingsOpen.set(false);
    this.deleteConfirm.set('');
    this.deleteAccountError.set(null);
    this.deleteAccountOpen.set(true);
  }

  protected cancelDeleteAccount(): void {
    if (!this.deleting()) this.deleteAccountOpen.set(false);
  }

  protected confirmDeleteAccount(): void {
    if (this.deleteConfirm() !== 'DELETE' || this.deleting()) return;
    this.deleteAccountError.set(null);
    this.deleting.set(true);
    this.auth.deleteAccount().pipe(finalize(() => this.deleting.set(false))).subscribe({
      next: () => { this.deleteAccountOpen.set(false); this.auth.logout(); },
      error: err => this.deleteAccountError.set(err.error?.message || this.localeService.t('Unable to delete account')),
    });
  }
}
