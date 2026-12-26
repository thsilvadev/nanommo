import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, type ParamMap } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { GameAudioService } from '../../shared/game-audio.service';
import { MarketComponent } from './market.component';

describe('Market shop title and seller filter', () => {
  let params: BehaviorSubject<ParamMap>;
  let api: { get: jasmine.Spy; put: jasmine.Spy; post: jasmine.Spy; delete: jasmine.Spy };
  let navigate: jasmine.Spy;
  let locale: LocaleService;

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({}));
    api = {
      get: jasmine.createSpy('get').and.callFake((url: string) => url === '/market/shop-title' ? of({ shopTitle: 'Antigo' }) : of({ items: [], total: 0 })),
      put: jasmine.createSpy('put').and.callFake((_url: string, body: { title: string }) => of({ shopTitle: body.title.trim() || null })),
      post: jasmine.createSpy('post').and.returnValue(of({})),
      delete: jasmine.createSpy('delete').and.returnValue(of({})),
    };
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [MarketComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        { provide: Router, useValue: { navigate } },
        { provide: CatalogService, useValue: { load: async () => undefined, item: () => null, itemIcon: () => '', itemName: () => '', itemTooltipLines: () => [], craftItemName: () => '', itemTypeLabel: () => '', itemTitleClass: () => '' } },
        { provide: CharacterStore, useValue: { character: signal({ id: 'me', gold: 100 }), load: async () => undefined } },
        { provide: InventoryStore, useValue: { items: signal([]), load: async () => undefined } },
        { provide: GameAudioService, useValue: { play: () => undefined } },
      ],
    });
    TestBed.overrideComponent(MarketComponent, { set: { imports: [CommonModule], schemas: [NO_ERRORS_SCHEMA] } });
    locale = TestBed.inject(LocaleService);
    locale.locale.set('pt-BR');
  });

  async function create() {
    const fixture = TestBed.createComponent(MarketComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
    return fixture;
  }

  const listingUrls = () => api.get.calls.allArgs().map(([url]) => String(url)).filter((url) => url.startsWith('/market/listings'));

  it('filters the listings by ?seller and shows a removable chip with the name', async () => {
    params.next(convertToParamMap({ seller: 'abc', sellerName: 'Zé' }));
    const fixture = await create();
    expect(listingUrls().at(-1)).toContain('sellerCharacterId=abc');
    const chip: HTMLElement = fixture.nativeElement.querySelector('.market-seller-chip');
    expect(chip.textContent).toContain('Loja de Zé');
    chip.querySelector('button')!.click();
    expect(navigate).toHaveBeenCalled();
    const [, extras] = navigate.calls.mostRecent().args;
    expect(extras.queryParams).toEqual({ seller: null, sellerName: null });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.market-seller-chip')).toBeNull();
    expect(listingUrls().at(-1)).not.toContain('sellerCharacterId');
  });

  it('no seller filter without the query param', async () => {
    await create();
    expect(listingUrls().length).toBeGreaterThan(0);
    expect(listingUrls().every((url) => !url.includes('sellerCharacterId'))).toBeTrue();
  });

  it('loads the saved title, counts n/40, and OK sends the trimmed text', async () => {
    const fixture = await create();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.market-shop-title input');
    expect(input.value).toBe('Antigo');
    input.value = '  Poções do Zé  ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.market-shop-title-count').textContent.trim()).toBe('12/40');
    expect(fixture.nativeElement.querySelector('.market-shop-plate').textContent).toContain('Poções do Zé');
    (fixture.nativeElement.querySelector('.market-shop-title button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(api.put).toHaveBeenCalledWith('/market/shop-title', { title: 'Poções do Zé' });
  });

  it('shows a friendly localized message when the server refuses the title', async () => {
    api.put.and.returnValue(throwError(() => ({ error: { message: 'PROHIBITED_SHOP_TITLE' } })));
    const fixture = await create();
    fixture.componentInstance.shopTitle.set('feio');
    await fixture.componentInstance.saveShopTitle();
    fixture.detectChanges();
    expect(fixture.componentInstance.shopTitleMessage()).toBe(locale.t('That shop title uses prohibited language.'));
    expect(fixture.componentInstance.shopTitleMessage()).not.toContain('PROHIBITED');
  });
});
