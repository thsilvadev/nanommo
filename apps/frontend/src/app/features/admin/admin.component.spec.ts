import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, UrlSegment, convertToParamMap } from '@angular/router';
import { fourWords } from '../../app.routes';
import { of, throwError } from 'rxjs';
import type { AdminOverview } from '@nanommo/shared';
import { AdminComponent } from './admin.component';
import { ApiService } from '../../core/api.service';
import { LocaleService } from '../../core/locale.service';

const total = (count: number, cents: number) => ({ count, amountCents: cents, soulTokens: cents });
const overview = (): AdminOverview => ({
  generatedAt: '2026-12-18T12:00:00.000Z',
  donations: { ok: true, data: {
    totals: { today: total(1, 1000), last30Days: total(2, 3500), allTime: total(3, 8500) },
    byStatus: { credited: 3, credit_failed: 1 }, openPending: 1,
    alerts: [{ id: 'a1', createdAt: '2026-12-18T11:00:00.000Z', creditedAt: null, status: 'credit_failed', packageId: 'brl_10', amountCents: 1000, soulTokens: 11000, characterName: 'Ana', email: 'ana@x.test', providerPaymentId: '77', lastProviderStatus: 'approved' }],
    recent: [],
  } },
  online: { ok: true, data: { count: 2, unknownIds: 0, players: [
    { characterId: 'c1', name: 'Ana', level: 12, mapId: 'map_town', email: 'ana@x.test', lastSeenAt: null },
    { characterId: 'c2', name: 'Bob', level: 3, mapId: 'map_green', email: 'bob@x.test', lastSeenAt: null },
  ] } },
  health: { ok: false, error: 'redis down' },
});

describe('AdminComponent', () => {
  let get: jasmine.Spy; let navigate: jasmine.Spy;
  function setup() {
    navigate = jasmine.createSpy('navigateByUrl').and.returnValue(Promise.resolve(true));
    TestBed.configureTestingModule({ imports: [AdminComponent], providers: [{ provide: ApiService, useValue: { get } }, { provide: Router, useValue: { navigateByUrl: navigate } }, { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ panel: 'one-two-three-four' }) } } }] });
    TestBed.inject(LocaleService).locale.set('en-US');
    const f = TestBed.createComponent(AdminComponent);
    return f;
  }

  it('shows who is online, the donation alerts and a failed section without breaking the page', async () => {
    get = jasmine.createSpy('get').and.callFake((url: string) => of(url === '/one-two-three-four/allowlist' ? { enabled: true, entries: [] } : overview()));
    const f = setup(); await f.componentInstance.refresh(); f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect(get).toHaveBeenCalledWith('/one-two-three-four/overview');
    const names = Array.from(el.querySelectorAll('.admin-online tbody tr')).map((r) => r.textContent!);
    expect(names.length).toBe(2);
    expect(names[0]).toContain('Ana'); expect(names[0]).toContain('ana@x.test');
    expect(el.querySelector('.admin-alerts')!.textContent).toContain('credit_failed');
    expect(el.querySelector('.admin-health')!.textContent).toContain('redis down');
  });

  it('leaves for /play when the API says 404 (not a GM)', async () => {
    get = jasmine.createSpy('get').and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const f = setup(); await f.componentInstance.refresh();
    expect(navigate).toHaveBeenCalledWith('/play');
    expect(f.componentInstance.overview()).toBeNull();
  });

  it('answers only to four words', () => {
    const match = (...paths: string[]) => fourWords(paths.map((p) => new UrlSegment(p, {})));
    expect(match('one-two-three-four')?.posParams?.['panel'].path).toBe('one-two-three-four');
    for (const other of [['admin'], ['forgot-password'], ['one-two-three-four', 'x'], ['One-two-three-four']]) expect(match(...other)).toBeNull();
  });
});
