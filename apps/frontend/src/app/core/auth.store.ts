import { ACCESS_REQUIRED, type AppearanceInput } from '@nanommo/shared';
import { ALPHA_ACCESS_TEXT } from './alpha-access';
import { Injectable, signal, computed, inject } from '@angular/core';
import { EMPTY, Observable, defer, shareReplay, tap, catchError, finalize, throwError, timeout } from 'rxjs';
import { ApiService } from './api.service';
import { SKIP_AUTH_REFRESH } from './api.service';
import { HttpContext, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { CharacterStore } from './game.store';
import { Character } from './game.models';

/** What the auth pages say (they are in Portuguese) for the server's answers. */
const AUTH_ERRORS: Record<string, string> = {
  HUMAN_CHECK_FAILED: 'Não deu pra confirmar que você não é um robô. Tente de novo; se continuar, desative bloqueadores de anúncio nesta página.',
  [ACCESS_REQUIRED]: ALPHA_ACCESS_TEXT,
  'Invalid credentials': 'E-mail, nome ou senha incorretos.',
  'Account temporarily locked': 'Muitas tentativas seguidas. Espere 15 minutos e tente de novo.',
  'Email already registered': 'Já existe uma conta com este e-mail.',
  'Invalid email format': 'E-mail inválido.',
  'Password must be at least 8 characters': 'A senha precisa ter pelo menos 8 caracteres.',
  'Password must be at most 128 characters': 'A senha pode ter no máximo 128 caracteres.',
  'Reset token has expired': 'Este link expirou. Peça um novo.',
  'Invalid or expired reset token': 'Este link não vale mais. Peça um novo.',
};
export function authErrorText(err: { status?: number; error?: { message?: string | string[] } }, fallback: string): string {
  if (err?.status === 429 && err.error?.message !== 'Account temporarily locked') return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
  const message = err?.error?.message;
  // Body validation answers with a list.
  const first = Array.isArray(message) ? message[0] : message;
  return first ? AUTH_ERRORS[first] ?? first : fallback;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface UserPayload {
  userId: string;
  characterId: string | null;
  emailVerified: boolean;
  sessionId: string;
  type: 'access' | 'refresh';
}

/** How long signing out waits for the server. */
const LOGOUT_WAIT_MS = 1500;

@Injectable({
  providedIn: 'root',
})
export class AuthStore {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly characterStore = inject(CharacterStore);

  private readonly _accessToken = signal<string | null>(null);
  private readonly _refreshToken = signal<string | null>(null);
  private readonly _userPayload = signal<UserPayload | null>(null);
  private readonly _isLoading = signal<boolean>(false);
  private readonly _error = signal<string | null>(null);
  private refreshInFlight$: Observable<AuthTokens> | null = null;
  /** Somebody was signed in on this page, so its stores hold their data. */
  private hadSession = false;
  private leaving = false;

  readonly accessToken = this._accessToken.asReadonly();
  readonly refreshToken = this._refreshToken.asReadonly();
  readonly userPayload = this._userPayload.asReadonly();
  readonly isLoading = this._isLoading.asReadonly();
  readonly error = this._error.asReadonly();
  /** The last refusal was for being outside the access list: the page shows where to ask for access. */
  readonly needsAccess = computed(() => this._error() === ALPHA_ACCESS_TEXT);

  readonly isAuthenticated = computed(() => !!this._accessToken() && !!this._userPayload());

  constructor() {
    this.bootstrap();
  }

  private bootstrap(): void {
    const storedAccessToken = localStorage.getItem('accessToken');
    const storedRefreshToken = localStorage.getItem('refreshToken');
    if (storedAccessToken && storedRefreshToken) {
      this._accessToken.set(storedAccessToken);
      this._refreshToken.set(storedRefreshToken);
      const payload = this.parseJwt(storedAccessToken);
      if (payload) {
        this._userPayload.set(payload);
        this.hadSession = true;
      }
    } else if (storedRefreshToken) {
      this._refreshToken.set(storedRefreshToken);
      this.refreshAccessToken().subscribe({
        next: () => {},
        error: () => {
          this.clearTokens();
        },
      });
    }
  }

  setTokens(tokens: AuthTokens): void {
    this._accessToken.set(tokens.accessToken);
    this._refreshToken.set(tokens.refreshToken);
    localStorage.setItem('accessToken', tokens.accessToken);
    localStorage.setItem('refreshToken', tokens.refreshToken);

    const payload = this.parseJwt(tokens.accessToken);
    if (payload) {
      this._userPayload.set(payload);
      this.hadSession = true;
    }
    window.dispatchEvent(new CustomEvent('nanommo:auth-refreshed'));
  }

  clearTokens(): void {
    this._accessToken.set(null);
    this._refreshToken.set(null);
    this._userPayload.set(null);
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
  }

  private parseJwt(token: string): UserPayload | null {
    try {
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      return JSON.parse(jsonPayload);
    } catch {
      return null;
    }
  }

  register(email: string, password: string, humanToken?: string): Observable<AuthTokens> {
    this._isLoading.set(true);
    this._error.set(null);

    return new Observable<AuthTokens>((observer) => {
      this.api.post<AuthTokens>('/auth/register', { email, password, humanToken }).subscribe({
        next: (tokens) => {
          this._isLoading.set(false);
          observer.next(tokens);
          observer.complete();
        },
        error: (err) => {
          this._isLoading.set(false);
          const message = authErrorText(err, 'Registration failed');
          this._error.set(message);
          observer.error(err);
        },
      });
    });
  }

  loginWithGoogle(): void {
    window.location.href = environment.apiBaseUrl + '/auth/google';
  }

  redeemGoogleHandoff(code: string): Observable<AuthTokens> {
    this._isLoading.set(true);
    this._error.set(null);
    return this.api.post<AuthTokens>('/auth/google/redeem?code=' + encodeURIComponent(code), {}, { context: new HttpContext().set(SKIP_AUTH_REFRESH, true) }).pipe(
      tap(tokens => this.setTokens(tokens)),
      finalize(() => this._isLoading.set(false)),
      catchError(err => {
        const message = authErrorText(err, 'Google login failed');
        this._error.set(message);
        return throwError(() => err);
      }),
    );
  }

  login(identifier: string, password: string, humanToken?: string): Observable<AuthTokens> {
    this._isLoading.set(true);
    this._error.set(null);

    return new Observable<AuthTokens>((observer) => {
      this.api.post<AuthTokens>('/auth/login', { identifier, password, humanToken }).subscribe({
        next: (tokens) => {
          this.setTokens(tokens);
          this._isLoading.set(false);
          observer.next(tokens);
          observer.complete();
        },
        error: (err) => {
          this._isLoading.set(false);
          const message = authErrorText(err, 'Login failed');
          this._error.set(message);
          observer.error(err);
        },
      });
    });
  }

  createCharacter(name: string, dominantHand: 'right' | 'left', appearance: AppearanceInput): Observable<Character> {
    this._isLoading.set(true);
    this._error.set(null);

    return new Observable<Character>((observer) => {
      this.api.post<Character>('/characters', { name, dominantHand, ...appearance }).subscribe({
        next: (character) => {
          this._isLoading.set(false);
          this.characterStore.applyRealtimeSnapshot(character, character.stateVersion);
          observer.next(character);
          observer.complete();
        },
        error: (err) => {
          this._isLoading.set(false);
          const message = err.error?.message || 'Failed to create character';
          this._error.set(message);
          observer.error(err);
        },
      });
    });
  }

  routeAfterLogin(): string {
    const payload = this._userPayload();
    if (payload && payload.emailVerified === false) {
      return '/verify-email-pending';
    }
    if (this.characterStore.character()) {
      return '/play';
    }
    return '/create-character';
  }

  deleteAccount(): Observable<{ success: boolean }> {
    return this.api.delete<{ success: boolean }>('/auth/account', { body: { confirmation: 'DELETE' } });
  }

  logout(): void {
    if (this.leaving) return;
    const signedIn = !!this._accessToken();
    this.leaving = signedIn;
    const leave = () => { this.leaving = false; this.leave(); };
    // The server ends the session too, so a copied token stops working. The page waits a moment for it: loading another would cancel the request.
    if (signedIn) this.api.post('/auth/logout', {}, { headers: new HttpHeaders({ Authorization: `Bearer ${this._accessToken()}` }), context: new HttpContext().set(SKIP_AUTH_REFRESH, true) }).pipe(timeout(LOGOUT_WAIT_MS), catchError(() => EMPTY), finalize(leave)).subscribe();
    this.clearTokens();
    if (!signedIn) leave();
  }

  /**
   * To the login page. After a session it is a full page load: nothing of that account (character, bag, chat, socket) is left for the next one.
   * With nobody signed in (a wrong password also answers 401) the page stays, with what it says.
   */
  leave(reason?: 'session_expired'): void {
    if (this.leaving) return;
    this.clearTokens();
    if (!this.hadSession) { void this.router.navigate(['/login'], { queryParams: reason ? { reason } : {} }); return; }
    this.leaving = true;
    this.loadPage(reason ? `/login?reason=${reason}` : '/login');
  }

  protected loadPage(url: string): void { window.location.assign(url); }

  refreshAccessToken(): Observable<AuthTokens> {
    if (this.refreshInFlight$) return this.refreshInFlight$;
    const refreshToken = this._refreshToken();
    if (!refreshToken) return throwError(() => new Error('No refresh token'));
    this.refreshInFlight$ = defer(() => this.api.post<AuthTokens>('/auth/refresh', { refreshToken }, { context: new HttpContext().set(SKIP_AUTH_REFRESH, true) })).pipe(
      tap(tokens => this.setTokens(tokens)),
      catchError(err => { this.clearTokens(); return throwError(() => err); }),
      finalize(() => { this.refreshInFlight$ = null; }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.refreshInFlight$;
  }

  verifyEmail(token: string): Observable<{ success: boolean; message: string }> {
    return new Observable<{ success: boolean; message: string }>((observer) => {
      this.api.get<{ success: boolean; message: string }>(`/auth/verify-email?token=${token}`).subscribe({
        next: (response) => {
          observer.next(response);
          observer.complete();
        },
        error: (err) => {
          observer.error(err);
        },
      });
    });
  }

  resendVerificationEmail(): Observable<{ success: boolean; message: string }> {
    return new Observable<{ success: boolean; message: string }>((observer) => {
      this.api.post<{ success: boolean; message: string }>('/auth/resend-verification', {}).subscribe({
        next: (response) => {
          observer.next(response);
          observer.complete();
        },
        error: (err) => {
          observer.error(err);
        },
      });
    });
  }

  forgotPassword(email: string, humanToken?: string): Observable<{ success: boolean; message: string }> {
    this._isLoading.set(true);
    this._error.set(null);

    return new Observable<{ success: boolean; message: string }>((observer) => {
      this.api.post<{ success: boolean; message: string }>('/auth/forgot-password', { email, humanToken }).subscribe({
        next: (response) => {
          this._isLoading.set(false);
          observer.next(response);
          observer.complete();
        },
        error: (err) => {
          this._isLoading.set(false);
          const message = authErrorText(err, 'Failed to send reset email');
          this._error.set(message);
          observer.error(err);
        },
      });
    });
  }

  resetPassword(token: string, newPassword: string): Observable<{ success: boolean; message: string }> {
    this._isLoading.set(true);
    this._error.set(null);

    return new Observable<{ success: boolean; message: string }>((observer) => {
      this.api.post<{ success: boolean; message: string }>('/auth/reset-password', { token, newPassword }).subscribe({
        next: (response) => {
          this._isLoading.set(false);
          observer.next(response);
          observer.complete();
        },
        error: (err) => {
          this._isLoading.set(false);
          const message = authErrorText(err, 'Failed to reset password');
          this._error.set(message);
          observer.error(err);
        },
      });
    });
  }
}
