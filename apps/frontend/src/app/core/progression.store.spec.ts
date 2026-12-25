import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { ApiService } from './api.service';
import { BrowserNotificationsService } from './browser-notifications.service';
import { CatalogService } from './catalog.service';
import { GameWindowsStore } from './game-windows.store';
import { BattleStore, CharacterStore } from './game.store';
import { ProgressionStore } from './progression.store';

// Mastery Level 7 starts at 3,837 XP: seven points.
const LEVEL_7 = { weaponType: 'sword', level: 7, xp: 3_957, spentSkillPoints: 6, skillRanks: { heavy_swing: 5 } };

describe('ProgressionStore', () => {
  let character: ReturnType<typeof signal<any>>, resolved: ReturnType<typeof signal<any>>, open: ReturnType<typeof signal<boolean>>;
  let get: jasmine.Spy, store: ProgressionStore, acknowledged: string[];
  const settle = async () => { TestBed.flushEffects(); await Promise.resolve(); await Promise.resolve(); };

  beforeEach(() => {
    character = signal<any>({ id: 'hero', unspentAttributePoints: 0 }); resolved = signal<any>(null); open = signal(false); acknowledged = [];
    get = jasmine.createSpy('get').and.callFake(() => of([LEVEL_7]));
    TestBed.configureTestingModule({ providers: [
      { provide: CharacterStore, useValue: { character } }, { provide: BattleStore, useValue: { lastResolved: resolved } },
      { provide: GameWindowsStore, useValue: { isOpen: () => open() } }, { provide: ApiService, useValue: { get } },
      { provide: CatalogService, useValue: { items: signal([{ id: 'potion', type: 'consumable' }, { id: 'food_pie', type: 'consumable' }]), skills: signal([{ id: 'heavy_swing', kind: 'active', category: 'sword' }]) } },
      { provide: BrowserNotificationsService, useValue: { hasAcknowledged: (key: string) => acknowledged.includes(key) } },
    ] });
    store = TestBed.inject(ProgressionStore);
  });
  afterEach(() => jasmine.clock().uninstall());

  it('marks the windows with points to spend', async () => {
    expect(store.notices()).toEqual({ character: false, mastery: false });
    character.set({ id: 'hero', unspentAttributePoints: 2 });
    await store.loadMastery();
    expect(store.masteryPoints('sword')).toBe(1);
    expect(store.masteryPoints('bow')).toBe(0);
    expect(store.notices()).toEqual({ character: true, mastery: true });
    store.applyMasteryRow({ ...LEVEL_7, spentSkillPoints: 7 });
    expect(store.notices().mastery).toBeFalse();
  });

  it('knows about skills and potions not yet seen in the Gambits', async () => {
    expect(store.hasGambitDiscoveries()).toBeFalse();
    await store.loadMastery();
    expect(store.hasGambitDiscoveries()).toBeTrue();
    acknowledged = ['gambit:skill:heavy_swing'];
    character.set({ id: 'hero', knownItemIds: ['food_pie'] });
    expect(store.hasGambitDiscoveries()).toBeFalse();
    character.set({ id: 'hero', knownItemIds: ['potion'] });
    expect(store.hasGambitDiscoveries()).toBeTrue();
  });

  it('keeps the drafts for the same character and drops them, and the ranks, for another', async () => {
    await store.loadMastery(); TestBed.flushEffects();
    store.attributeDraft.set({ str: 2 }); store.masteryDraft.set({ sword: { heavy_swing: 6 } });
    character.set({ id: 'hero', unspentAttributePoints: 5 }); await settle();
    expect(store.attributeDraft()).toEqual({ str: 2 });
    character.set({ id: 'other' }); TestBed.flushEffects();
    expect(store.attributeDraft()).toEqual({});
    expect(store.masteryDraft()).toEqual({});
    expect(store.masteryRows()).toEqual({});
  });

  it('never lets a draft lower a rank saved meanwhile', async () => {
    store.masteryDraft.set({ sword: { heavy_swing: 3, parry: 1 } });
    expect(store.ranks('sword')).toEqual({ heavy_swing: 3, parry: 1 });
    await store.loadMastery();
    expect(store.ranks('sword')).toEqual({ heavy_swing: 5, parry: 1 });
  });

  it('ignores an answer older than the last one, and keeps the ranks when a read fails', async () => {
    const first = new Subject<any>(), second = new Subject<any>();
    get.and.returnValues(first, second, throwError(() => new Error('offline')));
    const a = store.loadMastery(), b = store.loadMastery();
    second.next([LEVEL_7]); second.complete(); await b;
    first.next([]); first.complete(); await a;
    expect(store.masteryRows()['sword'].level).toBe(7);
    await store.loadMastery();
    expect(store.masteryRows()['sword'].level).toBe(7);
  });

  it('does not show the ranks of the character that was left', async () => {
    const answer = new Subject<any>(); get.and.returnValue(answer);
    TestBed.flushEffects();
    const read = store.loadMastery();
    get.and.returnValue(of([]));
    character.set({ id: 'other' }); TestBed.flushEffects();
    answer.next([LEVEL_7]); answer.complete(); await read;
    expect(store.masteryRows()).toEqual({});
  });

  it('reads again after each battle with the window open, and at most once a minute with it closed', async () => {
    jasmine.clock().install().mockDate(new Date(2026, 0, 1));
    await store.loadMastery(); await settle(); get.calls.reset();
    resolved.set({ entryId: 1 }); await settle();
    expect(get).not.toHaveBeenCalled();
    open.set(true); await settle();
    expect(get).withContext('opening alone is the window\'s own read').not.toHaveBeenCalled();
    resolved.set({ entryId: 2 }); await settle();
    expect(get).toHaveBeenCalledTimes(1);
    open.set(false); jasmine.clock().mockDate(new Date(2026, 0, 1, 0, 1, 1));
    resolved.set({ entryId: 3 }); await settle();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
