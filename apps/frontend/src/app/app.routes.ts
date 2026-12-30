import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { characterLinkGuard } from './features/character/character-link.guard';
import { authGuard, guestGuard, characterGuard, createCharacterGuard } from './core/auth.guard';

export function fourWords(segments: UrlSegment[]): UrlMatchResult | null {
  const [first] = segments;
  if (segments.length !== 1 || !/^[a-z0-9]+(?:-[a-z0-9]+){3}$/.test(first.path)) return null;
  return { consumed: segments, posParams: { panel: first } };
}

export const routes: Routes = [
  { path: '', redirectTo: '/login', pathMatch: 'full' },
  { path: 'login', loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent), canActivate: [guestGuard] },
  { path: 'register', loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent), canActivate: [guestGuard] },
  { path: 'auth/google/callback', loadComponent: () => import('./features/auth/google-callback.component').then((m) => m.GoogleCallbackComponent) },
  { path: 'create-character', loadComponent: () => import('./features/auth/create-character.component').then((m) => m.CreateCharacterComponent), canActivate: [createCharacterGuard] },
  { path: 'verify-email', loadComponent: () => import('./features/auth/verify-email.component').then((m) => m.VerifyEmailComponent) },
  { path: 'verify-email-pending', loadComponent: () => import('./features/auth/email-verification-pending.component').then((m) => m.EmailVerificationPendingComponent) },
  { path: 'forgot-password', loadComponent: () => import('./features/auth/forgot-password.component').then((m) => m.ForgotPasswordComponent), canActivate: [guestGuard] },
  { path: 'reset-password', loadComponent: () => import('./features/auth/reset-password.component').then((m) => m.ResetPasswordComponent) },
  { path: 'error', loadComponent: () => import('./features/error/error-page.component').then((m) => m.ErrorPageComponent) },
  { path: 'tournament', loadComponent: () => import('./features/play/tournament/tournament.component').then(m => m.TournamentComponent), canActivate: [characterGuard] },
  { path: 'bestiary', redirectTo: '/play/bestiary', pathMatch: 'full' },
  {
    path: 'play', loadComponent: () => import('./features/play/play.component').then((m) => m.PlayComponent), canActivate: [characterGuard],
    children: [
      { path: '', redirectTo: 'grind', pathMatch: 'full' },
      { path: 'guide', loadComponent: () => import('./features/guide/guide.component').then(m => m.GuideComponent) },
      { path: 'grind', loadComponent: () => import('./features/play/grind.component').then((m) => m.GrindComponent) },
      { path: 'tournament', redirectTo: '/tournament', pathMatch: 'full' },
      { path: 'soul-shop', loadComponent: () => import('./features/soul-shop/soul-shop.component').then((m) => m.SoulShopComponent) },
      { path: 'cash-shop', redirectTo: 'soul-shop', pathMatch: 'full' },
      { path: 'market', loadComponent: () => import('./features/play/market.component').then((m) => m.MarketComponent) },
      // The old Character page: its tabs are windows now.
      { path: 'character', canActivate: [characterLinkGuard], children: [] },
      { path: 'gambits', loadComponent: () => import('./features/gambit/gambits-page.component').then((m) => m.GambitsPageComponent) },
      { path: 'battle-logs', loadComponent: () => import('./features/play/battle-logs.component').then((m) => m.BattleLogsComponent) },
      { path: 'bestiary', loadComponent: () => import('./features/bestiary/bestiary.component').then((m) => m.BestiaryComponent) },
      { path: 'patch-notes', loadComponent: () => import('./features/play/patch-notes.component').then((m) => m.PatchNotesComponent) },
    ],
  },
  // GM panel. Its address is only in the API's .env (ADMIN_PATH), never here: this bundle is public. Any four words
  // open the page, the API answers 404 to a wrong address or to anyone but a GM, and the page then leaves for /play.
  { matcher: fourWords, loadComponent: () => import('./features/admin/admin.component').then((m) => m.AdminComponent), canActivate: [authGuard] },
  { path: '**', redirectTo: '/login' },
];
