import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { apiInterceptor } from './api.service';
import { AuthStore } from './auth.store';

const token = `x.${btoa(JSON.stringify({ userId: 'u1', characterId: null, emailVerified: true, sessionId: 's', type: 'access' }))}.x`;
const tokens = { accessToken: token, refreshToken: 'r', expiresIn: 60 };

describe('AuthStore: leaving an account', () => {
  let store: AuthStore, backend: HttpTestingController, loadPage: jasmine.Spy, router: jasmine.SpyObj<Router>;
  beforeEach(() => {
    localStorage.removeItem('accessToken'); localStorage.removeItem('refreshToken');
    router = jasmine.createSpyObj<Router>('Router', ['navigate']); router.navigate.and.resolveTo(true);
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([apiInterceptor])), provideHttpClientTesting(), { provide: Router, useValue: router }] });
    store = TestBed.inject(AuthStore); backend = TestBed.inject(HttpTestingController);
    loadPage = spyOn(store as unknown as { loadPage: (url: string) => void }, 'loadPage');
  });
  afterEach(() => store.clearTokens());
  const logoutCall = () => backend.expectOne((r) => r.url.endsWith('/auth/logout'));

  it('signing out forgets the tokens at once, tells the server, and only then loads the login page anew', () => {
    store.setTokens(tokens); store.logout(); store.logout();
    expect(localStorage.getItem('accessToken')).toBeNull();
    const call = logoutCall();
    expect(call.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(loadPage).not.toHaveBeenCalled();
    call.flush({});
    expect(loadPage.calls.allArgs()).toEqual([['/login']]);
  });

  it('does not hang on a server that does not answer, nor on one that refuses', fakeAsync(() => {
    store.setTokens(tokens); store.logout(); logoutCall(); tick(1500);
    expect(loadPage.calls.allArgs()).toEqual([['/login']]);
  }));

  it('a refused request while leaving does not turn it into an expired session', () => {
    store.setTokens(tokens); store.logout();
    logoutCall().flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    expect(loadPage.calls.allArgs()).toEqual([['/login']]);
  });

  it('an ended session also loads the page anew; a wrong password does not', () => {
    const http = TestBed.inject(HttpClient);
    http.post('/auth/login', {}).subscribe({ error: () => undefined });
    backend.expectOne('/auth/login').flush({ message: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });
    expect(loadPage).not.toHaveBeenCalled(); expect(router.navigate).toHaveBeenCalled();
    store.setTokens(tokens);
    http.get('/characters').subscribe({ error: () => undefined });
    backend.expectOne('/characters').flush({ code: 'SESSION_INVALIDATED' }, { status: 401, statusText: 'Unauthorized' });
    expect(loadPage.calls.allArgs()).toEqual([['/login?reason=session_expired']]);
  });
});
