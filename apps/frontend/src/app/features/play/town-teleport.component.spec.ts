import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { PartyStore } from '../../core/party.store';
import { TownTeleportComponent } from './town-teleport.component';

describe('TownTeleportComponent', () => {
  const npc: any = { id: 'teleporter', name: 'Teleporter', location: 'town', types: ['teleport'], teleport: { price: 2500, routes: [['caelum', 'sierra'], ['sierra', 'taba']] } };
  const make = (post: jasmine.Spy, extra: { gold?: number; party?: any; been?: string[] } = {}) => {
    const character = signal<any>({ id: 'c', currentMapId: 'sierra', gold: extra.gold ?? 3000, discoveredMapIds: extra.been ?? ['sierra', 'caelum', 'taba'] });
    const store = { character, applyPatch: jasmine.createSpy('applyPatch'), load: jasmine.createSpy('load').and.resolveTo() };
    TestBed.configureTestingModule({ imports: [TownTeleportComponent], providers: [
      { provide: ApiService, useValue: { post } },
      { provide: CatalogService, useValue: { maps: signal([{ id: 'caelum', name: 'Caelum' }, { id: 'taba', name: 'Taba' }, { id: 'sierra', name: 'Sierra' }]) } },
      { provide: CharacterStore, useValue: store },
      { provide: PartyStore, useValue: { party: signal(extra.party ?? null) } },
    ] });
    const f = TestBed.createComponent(TownTeleportComponent);
    f.componentRef.setInput('npc', npc);
    f.detectChanges();
    const buttons = () => [...f.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    return { f, store, character, buttons };
  };

  it('offers each town the stone reaches from here and travels on a click', async () => {
    const post = jasmine.createSpy('post').and.returnValue(of({ character: { currentMapId: 'caelum' } }));
    const { f, store, buttons } = make(post);
    expect(buttons().map(b => b.querySelector('strong')!.textContent)).toEqual(['Caelum', 'Taba']);
    buttons()[0].click();
    await f.whenStable();
    expect(post).toHaveBeenCalledOnceWith('/maps/town-teleport', { destinationMapId: 'caelum' });
    expect(store.applyPatch).toHaveBeenCalledOnceWith({ currentMapId: 'caelum' } as any);
  });

  it('is off without the gold, and warns whoever is in a party that they leave it', () => {
    const poor = make(jasmine.createSpy(), { gold: 100 });
    expect(poor.buttons().every(b => b.disabled)).toBeTrue();
    expect(poor.f.nativeElement.querySelector('.refusal')).not.toBeNull();
    TestBed.resetTestingModule();
    const together = make(jasmine.createSpy(), { party: { kind: 'manual' } });
    expect(together.buttons().every(b => !b.disabled)).toBeTrue();
    expect(together.f.nativeElement.querySelector('.warning')).not.toBeNull();
    TestBed.resetTestingModule();
    expect(make(jasmine.createSpy()).f.nativeElement.querySelector('.warning')).toBeNull();
  });

  it('keeps shut the towns not visited yet, and says why', () => {
    const { f, buttons } = make(jasmine.createSpy(), { been: ['sierra', 'caelum'] });
    expect(buttons().map(b => b.disabled)).toEqual([false, true]);
    expect(buttons()[1].textContent).toContain('🔒');
    expect(f.nativeElement.querySelector('.hint')).not.toBeNull();
    TestBed.resetTestingModule();
    const newcomer = make(jasmine.createSpy(), { been: ['sierra'], gold: 10, party: { kind: 'manual' } }).f.nativeElement;
    expect(newcomer.querySelector('.refusal, .warning')).withContext('nowhere to go: gold and party do not matter').toBeNull();
    TestBed.resetTestingModule();
    expect(make(jasmine.createSpy()).f.nativeElement.querySelector('.hint')).toBeNull();
  });

  it('after a lost answer reads where the character is before calling it a failure', async () => {
    const { f, store, character } = make(jasmine.createSpy().and.returnValue(throwError(() => ({ status: 0 }))));
    store.load.and.callFake(async () => { character.set({ id: 'c', currentMapId: 'caelum', gold: 500 }); });
    await f.componentInstance.go('caelum');
    expect(f.componentInstance.error()).toBe('');
  });
});
