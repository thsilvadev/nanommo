import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { LocaleService } from '../../core/locale.service';
import { CharacterPageComponent } from './character-page.component';

describe('Mastery weapon memory', () => {
  const key = (id: string) => `nanommo.mastery.weapon.${id}`;
  const clear = () => ['hero', 'other'].forEach((id) => localStorage.removeItem(key(id)));
  const current = signal<any>(null);

  beforeEach(() => {
    clear();
    current.set({ id: 'hero' });
    const nothing = { load: () => Promise.resolve() };
    TestBed.configureTestingModule({ imports: [CharacterPageComponent], providers: [
      { provide: CharacterStore, useValue: { character: current } }, { provide: InventoryStore, useValue: nothing }, { provide: CatalogService, useValue: nothing },
      { provide: BattleStore, useValue: { lastResolved: signal(null) } }, { provide: ApiService, useValue: { get: () => of([]) } },
      { provide: BrowserNotificationsService, useValue: {} }, { provide: LocaleService, useValue: {} }, { provide: CombatActionsStore, useValue: {} }, { provide: Router, useValue: {} },
      { provide: ActivatedRoute, useValue: { queryParamMap: of(new Map()), snapshot: { data: { defaultTab: 'mastery' } } } },
    ] });
    TestBed.overrideComponent(CharacterPageComponent, { set: { template: '', imports: [] } });
  });
  afterEach(clear);

  const open = () => { const fixture = TestBed.createComponent(CharacterPageComponent); fixture.detectChanges(); return fixture.componentInstance; };

  it('opens on the weapon chosen last, for each character', () => {
    expect(open().selectedWeapon()).toBe('sword');
    open().selectWeapon('bow');
    expect(open().selectedWeapon()).toBe('bow');
    current.set({ id: 'other' });
    expect(open().selectedWeapon()).toBe('sword');
  });

  it('opens on the first weapon when the memory is unknown or cannot be read', () => {
    localStorage.setItem(key('hero'), 'chainsaw');
    expect(open().selectedWeapon()).toBe('sword');
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked');
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');
    const page = open();
    expect(page.selectedWeapon()).toBe('sword');
    page.selectWeapon('staff');
    expect(page.selectedWeapon()).toBe('staff');
  });

  it('waits for the character, but never overrides a choice already made', () => {
    localStorage.setItem(key('hero'), 'rod');
    current.set(null);
    const chosen = open();
    chosen.selectWeapon('bow');
    current.set({ id: 'hero', gold: 1 }); TestBed.flushEffects();
    expect(chosen.selectedWeapon()).toBe('bow');
    current.set({ id: 'hero', gold: 2 }); TestBed.flushEffects();
    expect(chosen.selectedWeapon()).toBe('bow');
    expect(localStorage.getItem(key('hero'))).toBe('bow');
  });

  it('restores the saved weapon when the character arrives late', () => {
    localStorage.setItem(key('hero'), 'rod');
    current.set(null);
    const page = open();
    expect(page.selectedWeapon()).toBe('sword');
    current.set({ id: 'hero' }); TestBed.flushEffects();
    expect(page.selectedWeapon()).toBe('rod');
  });
});
