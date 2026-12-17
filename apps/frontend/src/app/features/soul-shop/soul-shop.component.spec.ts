import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { SoulShopComponent } from './soul-shop.component';
import { ApiService } from '../../core/api.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';

describe('SoulShopComponent', () => {
  it('shows account capacities and applies a confirmed purchase snapshot', async () => {
    const current = signal<any>({ id:'c', name:'Hero', soulTokens:5000, inventoryCapacity:50, warehouseCapacity:15, gambitPageCapacity:3, appearance:{hair:0,hairColor:0} });
    const apply = jasmine.createSpy('apply');
    const post = jasmine.createSpy('post').and.returnValue(of({ ...current(), soulTokens:0, inventoryCapacity:55, stateVersion:2 }));
    TestBed.configureTestingModule({imports:[SoulShopComponent],providers:[{provide:CharacterStore,useValue:{character:current,applyRealtimeSnapshot:apply}},{provide:ApiService,useValue:{post,get:()=>of({enabled:false,packages:[]})}}]});
    const fixture=TestBed.createComponent(SoulShopComponent);fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('50 / 75');
    await fixture.componentInstance.open('inventory');fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('50 → 55 / 75');
    await fixture.componentInstance.confirm();
    expect(post).toHaveBeenCalledWith('/characters/shop/expansions',jasmine.objectContaining({kind:'inventory',requestId:jasmine.any(String)}));
    expect(apply).toHaveBeenCalledWith(jasmine.objectContaining({inventoryCapacity:55}),2);
  });
  it('does not charge a name that is unchanged', async () => {
    const current=signal<any>({name:'Hero',soulTokens:25000,inventoryCapacity:50,warehouseCapacity:15,gambitPageCapacity:3});
    const post=jasmine.createSpy('post');
    TestBed.configureTestingModule({imports:[SoulShopComponent],providers:[{provide:CharacterStore,useValue:{character:current}},{provide:ApiService,useValue:{post,get:()=>of({enabled:false,packages:[]})}}]});
    const component=TestBed.createComponent(SoulShopComponent).componentInstance;
    await component.open('rename');await component.confirm();expect(post).not.toHaveBeenCalled();
  });
  for (const enabled of [true, false]) {
    it(`${enabled ? 'shows' : 'hides'} the donation card when donations are ${enabled ? 'enabled' : 'disabled'}`, () => {
      const current=signal<any>({name:'Hero',soulTokens:0,inventoryCapacity:50,warehouseCapacity:15,gambitPageCapacity:3});
      TestBed.configureTestingModule({imports:[SoulShopComponent],providers:[{provide:CharacterStore,useValue:{character:current}},{provide:ApiService,useValue:{post:jasmine.createSpy('post'),get:()=>of({enabled,packages:[]})}}]});
      const fixture=TestBed.createComponent(SoulShopComponent);fixture.detectChanges();
      expect(fixture.nativeElement.textContent.includes('Donate and redeem ST')).toBe(enabled);
      expect(fixture.nativeElement.textContent).not.toContain('STs');
    });
  }

  function mount(extra: any = {}, lang: 'pt-BR' | 'en-US' = 'en-US') {
    const current=signal<any>({name:'Hero',soulTokens:7000,inventoryCapacity:75,warehouseCapacity:15,gambitPageCapacity:3,...extra});
    TestBed.configureTestingModule({imports:[SoulShopComponent],providers:[{provide:CharacterStore,useValue:{character:current}},{provide:ApiService,useValue:{post:jasmine.createSpy('post'),get:()=>of({enabled:true,packages:[]})}}]});
    TestBed.inject(LocaleService).locale.set(lang);
    const fixture=TestBed.createComponent(SoulShopComponent);fixture.detectChanges();return fixture;
  }
  it('drops the redundant SOUL TOKENS label and in-page balance pill', () => {
    const el:HTMLElement=mount().nativeElement;
    expect(el.textContent).not.toContain('SOUL TOKENS');
    expect(el.querySelector('.balance')).toBeNull();
  });
  it('prices in locale format on one line, with the painted art', () => {
    const fixture=mount({}, 'pt-BR');fixture.detectChanges();const el:HTMLElement=fixture.nativeElement;
    const prices=Array.from(el.querySelectorAll('.price')).map((p)=>p.textContent!.trim());
    expect(prices).toContain('5.000 ST');expect(prices).toContain('25.000 ST');
    const arts=Array.from(el.querySelectorAll<HTMLImageElement>('.product-art img')).map((i)=>i.getAttribute('src'));
    expect(arts).toEqual(['inventory','warehouse','gambit','rename','stylist'].map((n)=>`/assets/ui/soul-shop/product-${n}.webp`));
    expect(el.querySelector('.donate-art img')?.getAttribute('src')).toBe('/assets/ui/soul-shop/banner-hoard.webp');
    expect(el.textContent).toContain('Melhorias da conta');
    TestBed.inject(LocaleService).locale.set('en-US');
  });
  it('shows Maximum reached instead of a price at the cap', () => {
    const el:HTMLElement=mount().nativeElement;
    expect(el.querySelector('[data-product="inventory"] button')?.textContent).toContain('Maximum reached');
    expect((el.querySelector('[data-product="inventory"] button') as HTMLButtonElement).disabled).toBeTrue();
  });
  for (const width of [390, 768, 1024, 1440]) {
    it(`does not overflow cards or price pills at ${width}px`, () => {
      const fixture=mount({inventoryCapacity:50}, 'pt-BR');const host:HTMLElement=fixture.nativeElement;
      host.style.display='block';host.style.width=`${width}px`;document.body.appendChild(host);fixture.detectChanges();
      for (const el of Array.from(host.querySelectorAll<HTMLElement>('.product, .product .price, .donate'))) expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth + 1, el.className);
      for (const el of Array.from(host.querySelectorAll<HTMLElement>('.price'))) expect(el.getClientRects().length).toBe(1);
      for (const el of Array.from(host.querySelectorAll<HTMLElement>('.price'))) expect(el.offsetHeight).toBeLessThan(44);
      host.remove();TestBed.inject(LocaleService).locale.set('en-US');
    });
  }
  it('really animates the art and the sigil (keyframes resolve across stylesheets)', () => {
    const fixture=mount({inventoryCapacity:50});const host:HTMLElement=fixture.nativeElement;document.body.appendChild(host);fixture.detectChanges();
    const names=(el:Element|null)=>(el as HTMLElement).getAnimations().length;
    expect(names(host.querySelector('.product-art img'))).toBeGreaterThan(0);
    expect(names(host.querySelector('.sigil'))).toBeGreaterThan(0);
    expect(names(host.querySelector('.donate-art img'))).toBeGreaterThan(0);
    host.remove();
  });
});
