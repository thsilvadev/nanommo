import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GAME_WINDOWS, GameWindowDef, GameWindowId, GameWindowsStore } from './game-windows.store';

const KEY = 'nanommo.windows.v1';
const BAG = 'inventory' as GameWindowId, OTHER = 'other' as GameWindowId;
const def = (id: GameWindowId, over: Partial<GameWindowDef> = {}): GameWindowDef => ({
  id, title: id, key: 'b', icon: '', width: 260, openByDefault: false, keepMounted: false,
  availableOn: () => true, defaultPosition: () => ({ x: 0, y: 0 }), load: () => Promise.resolve(class {} as Type<unknown>), ...over,
});

describe('GameWindowsStore', () => {
  /** A new page load: same browser storage, new store. */
  const reload = (defs = [def(BAG, { openByDefault: true, availableOn: (path) => path === '/play/grind' }), def(OTHER)]) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: GAME_WINDOWS, useValue: defs }] });
    return TestBed.inject(GameWindowsStore);
  };
  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => localStorage.removeItem(KEY));

  it('opens by default only while nothing was remembered', () => {
    const store = reload();
    expect(store.isOpen(BAG)).toBeTrue();
    expect(store.isOpen(OTHER)).toBeFalse();
    store.toggle(BAG);
    expect(reload().isOpen(BAG)).toBeFalse();
  });

  it('remembers where a window was moved to', () => {
    const store = reload();
    expect(store.position(BAG)).toBeNull();
    store.move(BAG, { x: 12, y: 34 });
    expect(reload().position(BAG)).toEqual({ x: 12, y: 34 });
  });

  it('puts the window opened or brought forward last in front', () => {
    const store = reload();
    store.open(OTHER);
    expect(store.order(OTHER)).toBeGreaterThan(store.order(BAG));
    store.bringToFront(BAG);
    expect(store.order(BAG)).toBeGreaterThan(store.order(OTHER));
  });

  it('offers a window only on its pages, whatever the query', () => {
    const store = reload();
    store.setPath('/play/grind?x=1#top');
    expect(store.path()).toBe('/play/grind');
    expect(store.available().map((d) => d.id)).toEqual([BAG, OTHER]);
    store.setPath('/play/market');
    expect(store.available().map((d) => d.id)).toEqual([OTHER]);
    expect(store.isOpen(BAG)).withContext('remembered while away').toBeTrue();
  });

  it('falls back to the defaults on unreadable memory', () => {
    for (const bad of ['not json', 'null', '[]', '{"inventory":{"open":"yes","x":"a","y":3}}', '{"inventory":null}']) {
      localStorage.setItem(KEY, bad);
      const store = reload();
      expect(store.isOpen(BAG)).withContext(bad).toBeTrue();
      expect(store.position(BAG)).withContext(bad).toBeNull();
    }
  });

  it('works without browser storage', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked');
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');
    const store = reload();
    store.close(BAG);
    store.move(BAG, { x: 1, y: 2 });
    expect(store.isOpen(BAG)).toBeFalse();
    expect(store.position(BAG)).toEqual({ x: 1, y: 2 });
  });
});
