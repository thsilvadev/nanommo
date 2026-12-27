import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ALPHA_FORM_URL } from '../../core/alpha-access';
import { AuthStore } from '../../core/auth.store';
import { HumanCheckService } from '../../core/human-check.service';
import { LoginMusicControlComponent } from '../../shared/login-music-control.component';
import { LoginMusicService } from '../../shared/login-music.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LoginMusicControlComponent],
  template: `
    <div class="auth-screen auth-login-screen"><app-login-music-control /><div class="auth-login-fade" aria-hidden="true"></div>
      <!-- Sits inside the stone arch of the background, in the picture's own coordinates (styles.css .auth-cave). -->
      <div class="auth-panel auth-cave">
        @if (error() || returnUrlReason() === 'session_expired') {
          <div class="auth-cave-notice" role="alert">
            {{ error() || 'Sua sessão expirou. Faça login novamente.' }} @if (needsAccess()) { <a class="auth-link" [href]="formUrl" target="_blank" rel="noopener">Pedir acesso</a> }
          </div>
        }

        <form (ngSubmit)="onSubmit()" #loginForm="ngForm" class="auth-cave-form">
          <div class="auth-cave-field">
            <label for="identifier">E-mail ou nome do personagem</label>
            <input type="text" id="identifier" name="identifier" [(ngModel)]="form.identifier" required
              #identifierInput="ngModel" class="auth-input" autocomplete="username"
              placeholder="Seu e-mail ou nome do personagem" />
            @if (identifierInput.invalid && (identifierInput.dirty || identifierInput.touched)) {
              <p class="auth-cave-error">E-mail ou nome do personagem é obrigatório</p>
            }
          </div>

          <div class="auth-cave-field">
            <label for="password">Senha</label>
            <input type="password" id="password" name="password" [(ngModel)]="form.password" required
              #passwordInput="ngModel" class="auth-input" autocomplete="current-password" placeholder="Sua senha" />
            @if (passwordInput.invalid && (passwordInput.dirty || passwordInput.touched)) {
              <p class="auth-cave-error">Senha é obrigatória</p>
            }
          </div>

          <div #humanCheck class="auth-human-check"></div>
          <button type="submit" [disabled]="checking() || isLoading() || loginForm.invalid" class="auth-button">
            @if (checking() || isLoading()) {
              <span class="auth-cave-loading">
                <svg class="animate-spin auth-spinner" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" fill="none"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                </svg>
                Entrando...
              </span>
            } @else {
              Entrar
            }
          </button>
        </form>

        <div class="auth-cave-or" aria-hidden="true"><span>ou</span></div>

        <div class="auth-cave-side">
          <button type="button" class="google-auth-button" (click)="loginWithGoogle()" aria-label="Continuar com Google">
            <svg class="google-logo" viewBox="0 0 18 18" aria-hidden="true">
              <path fill="#EA4335" d="M17.64 9.205c0-.638-.057-1.252-.164-1.841H9v3.482h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615Z"/>
              <path fill="#4285F4" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.258c-.806.54-1.836.86-3.048.86-2.344 0-4.328-1.584-5.036-3.714H.958v2.331A9 9 0 0 0 9 18Z"/>
              <path fill="#FBBC05" d="M3.964 10.708A5.41 5.41 0 0 1 3.68 9c0-.593.102-1.17.284-1.708V4.961H.958A9 9 0 0 0 0 9c0 1.452.348 2.826.958 4.039l3.006-2.331Z"/>
              <path fill="#34A853" d="M9 3.578c1.321 0 2.507.454 3.441 1.346l2.582-2.582C13.463.892 11.427 0 9 0A9 9 0 0 0 .958 4.961l3.006 2.331C4.672 5.162 6.656 3.578 9 3.578Z"/>
            </svg>
            <span>Continuar com Google</span>
          </button>
          <a routerLink="/forgot-password" class="auth-link">Esqueci minha senha</a>
          <p class="auth-cave-switch">Não tem conta?<br><a routerLink="/register" class="auth-link">Criar conta</a></p>
        </div>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private readonly authStore = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly music = inject(LoginMusicService);

  form = {
    identifier: '',
    password: '',
  };

  isLoading = this.authStore.isLoading;
  error = this.authStore.error;
  needsAccess = this.authStore.needsAccess;
  readonly formUrl = ALPHA_FORM_URL;

  returnUrlReason = signal<string | null>(null);

  constructor() {
    this.human.prepare();
    const urlParams = new URLSearchParams(window.location.search);
    this.returnUrlReason.set(urlParams.get('reason'));
  }

  loginWithGoogle(): void { this.authStore.loginWithGoogle(); }

  /** Where the anti-bot check shows itself, when it has something to ask. */
  private readonly humanHost = viewChild<ElementRef<HTMLElement>>('humanCheck');
  private readonly human = inject(HumanCheckService);
  readonly checking = signal(false);

  async onSubmit(): Promise<void> {
    if (this.checking() || this.isLoading()) return;
    const { identifier, password } = this.form;
    this.checking.set(true);
    const host = this.humanHost()?.nativeElement;
    const humanToken = await (host ? this.human.token(host, 'login') : Promise.resolve(undefined)).finally(() => this.checking.set(false));
    this.authStore.login(identifier, password, humanToken).subscribe({
      next: async () => {
        await this.music.fadeOut(2000);
        const destination = this.authStore.routeAfterLogin();
        await this.router.navigate([destination]);
      },
      error: () => { },
    });
  }
}