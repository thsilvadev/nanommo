import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';
import { UiClockService } from '../../core/ui-clock.service';
import { CombatTimersService } from './combat-timers.service';
import { LessonTipComponent } from './lesson-tip.component';
import { LessonId, LessonTips, nextLesson } from './lesson-tips';

const IDS: LessonId[] = ['poison', 'aggressive', 'hungry', 'potions'];
const clear = (...characters: string[]) => {
  characters.forEach(c => [...[...IDS, 'inspect'].map(id => `nanommo:lesson:${c}:${id}`), `nanommo:hunt:${c}`].forEach(key => localStorage.removeItem(key)));
  sessionStorage.removeItem('nanommo:lesson:elsewhere');
};

describe('lesson tips', () => {
  const all = { hungry: true, hpPotions: 0, caughtWhileGathering: true, poisoned: true };
  const calm = { hungry: false, hpPotions: 50, caughtWhileGathering: false, poisoned: false };

  it('shows one at a time: poison, then aggressive, then hungry, then potions', () => {
    const seen = new Set<LessonId>();
    for (const id of IDS) {
      expect(nextLesson(all, seen)).toBe(id);
      seen.add(id);
    }
    expect(nextLesson(all, seen)).toBeNull();
    expect(nextLesson(calm, new Set())).toBeNull();
  });

  it('sends the player to Cecilia once nothing more urgent waits, and only once', () => {
    expect(nextLesson({ ...calm, ceciliaWaits: true }, new Set())).toBe('cecilia');
    expect(nextLesson({ ...calm, poisoned: true, ceciliaWaits: true }, new Set())).toBe('poison');
    expect(nextLesson({ ...calm, ceciliaWaits: true }, new Set<LessonId>(['cecilia']))).toBeNull();
  });

  it('explains the monster portrait from the first fight on, once', () => {
    expect(nextLesson({ ...calm, fought: true }, new Set())).toBe('inspect');
    expect(nextLesson({ ...calm, poisoned: true, fought: true }, new Set())).toBe('poison');
    expect(nextLesson({ ...calm, fought: true }, new Set<LessonId>(['inspect']))).toBeNull();
  });

  it('warns about potions below ten, not at ten', () => {
    expect(nextLesson({ ...calm, hpPotions: 10 }, new Set())).toBeNull();
    expect(nextLesson({ ...calm, hpPotions: 9 }, new Set())).toBe('potions');
  });
});

describe('lesson tips memory', () => {
  beforeEach(() => clear('a', 'b'));
  afterEach(() => clear('a', 'b'));

  it('remembers each character on its own, across reloads', () => {
    new LessonTips().dismiss('a', 'poison');
    expect(localStorage.getItem('nanommo:lesson:a:poison')).not.toBeNull();
    expect(new LessonTips().seen('a').has('poison')).toBeTrue();
    expect(new LessonTips().seen('b').size).toBe(0);
  });

  it('still hides a dismissed tip for the session when storage is blocked', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked');
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');
    const tips = new LessonTips();
    expect(tips.seen('a').size).toBe(0);
    tips.dismiss('a', 'hungry');
    expect(tips.seen('a').has('hungry')).toBeTrue();
    expect(tips.seen('b').size).toBe(0);
  });
});

describe('lesson tip card', () => {
  const character = signal<any>(null), inventoryState = signal('idle'), items = signal<any[]>([]);
  const entry = signal<any>(null), shared = signal<any>(null), timers = signal<any[]>([]), now = signal(0);
  const party = signal<any>(null);
  let history: any[] | 'offline' = [];
  const start = Date.parse('2026-12-23T12:00:00Z');
  const settled = { id: 'a', status: 'town', hungry: false, lastGrindStance: 'hunting' };
  const hunting = { ...settled, status: 'grinding' };
  const starving = { ...settled, hungry: true };
  const gathering = { ...settled, status: 'grinding', lastGrindStance: 'gathering' };
  const fight = (id: string, monsterId = 'angry') => ({ id, monsterId, startAt: new Date(start).toISOString(), endAt: new Date(start + 5000).toISOString() });
  const catalog = {
    items: () => [{ id: 'pot' }],
    item: (id: string) => ({ pot: { effect: { type: 'heal_hp' } }, elixir: { effect: { type: 'heal_hp_sp' } }, mana: { effect: { type: 'heal_sp' } } } as any)[id],
    monster: (id: string) => ({ isAggressive: id === 'angry' }),
  };

  beforeEach(() => {
    clear('a');
    party.set(null); history = [];
    configure();
  });

  function configure() {
    // The portrait tip shows in any first fight: these stories come after it.
    localStorage.setItem('nanommo:lesson:a:inspect', 'done');
    character.set(null); inventoryState.set('idle'); items.set([]); entry.set(null); shared.set(null); timers.set([]); now.set(start + 1000);
    TestBed.configureTestingModule({
      imports: [LessonTipComponent],
      providers: [
        { provide: CharacterStore, useValue: { character } },
        { provide: InventoryStore, useValue: { state: inventoryState, items } },
        { provide: BattleStore, useValue: { active: entry } },
        { provide: PartyStore, useValue: { battle: shared, party } },
        { provide: ApiService, useValue: { get: () => history === 'offline' ? throwError(() => new Error('offline')) : of(history) } },
        { provide: CombatTimersService, useValue: { own: timers } },
        { provide: CatalogService, useValue: catalog },
        { provide: UiClockService, useValue: { now } },
      ],
    });
  }
  afterEach(() => clear('a'));
  /** The page is closed and opened again: the services start over, the browser storage stays. */
  const reload = () => { TestBed.resetTestingModule(); configure(); return render(); };
  const settle = () => new Promise(resolve => setTimeout(resolve));

  function render() {
    const fixture = TestBed.createComponent(LessonTipComponent);
    const text = () => { fixture.detectChanges(); TestBed.flushEffects(); fixture.detectChanges(); return (fixture.nativeElement as HTMLElement).textContent!.trim(); };
    const close = () => { (fixture.nativeElement as HTMLElement).querySelector('button')!.click(); };
    return { fixture, text, close };
  }
  const loaded = (value: any, bag: any[] = [{ itemId: 'pot', quantity: 50 }]) => { character.set(value); items.set(bag); inventoryState.set('loaded'); };

  it('says nothing until both the character and the bag were read', () => {
    const { text } = render();
    expect(text()).toBe('');
    character.set(settled);
    expect(text()).toBe('');
    inventoryState.set('loaded');
    expect(text()).toContain('Your potions are running out.');
    inventoryState.set('loading');
    expect(text()).toContain('Your potions are running out.');
  });

  it('explains the monster portrait in the first fight, until it is closed', () => {
    localStorage.removeItem('nanommo:lesson:a:inspect');
    const { text, close } = render();
    loaded(hunting);
    expect(text()).toBe('');
    entry.set(fight('1', 'calm'));
    expect(text()).toContain("Point at a monster's portrait");
    entry.set(null);
    expect(text()).toContain("Point at a monster's portrait");
    close();
    entry.set(fight('2', 'calm'));
    expect(text()).toBe('');
  });

  it('counts every potion that restores HP and ignores the SP ones', () => {
    const { text } = render();
    loaded(settled, [{ itemId: 'pot', quantity: 4 }, { itemId: 'elixir', quantity: 6 }, { itemId: 'mana', quantity: 99 }]);
    expect(text()).toBe('');
    items.set([{ itemId: 'pot', quantity: 4 }, { itemId: 'elixir', quantity: 5 }, { itemId: 'mana', quantity: 99 }]);
    expect(text()).toContain('Your potions are running out.');
  });

  /** One read of the character, as the server sends it, with the defeat check answered. */
  async function read(card: ReturnType<typeof render>, value: any) {
    loaded(value);
    card.text();
    await settle();
    return card.text();
  }
  const HUNGRY = 'You got hungry and stopped hunting.';

  it('says nothing to someone already in town and hungry, as on the first load after release', async () => {
    const card = render();
    expect(await read(card, starving)).toBe('');
  });

  it('warns when hunger brings a hunter to town, until the character eats', async () => {
    const card = render();
    expect(await read(card, hunting)).toBe('');
    expect(await read(card, { ...hunting, hungry: true })).toBe('');
    expect(await read(card, starving)).toContain(HUNGRY);
    expect(await read(card, settled)).toBe('');
  });

  it('warns a gatherer whose hunt ended while the page was closed, and keeps the tip over reloads', async () => {
    await read(render(), gathering);
    history = [{ outcome: 'win' }];
    expect(await read(reload(), starving)).toContain(HUNGRY);
    const card = reload();
    expect(await read(card, starving)).toContain(HUNGRY);
    card.close();
    expect(await read(reload(), starving)).toBe('');
  });

  it('asks again on the next read when the history cannot be read', async () => {
    const card = render();
    await read(card, hunting);
    history = 'offline';
    expect(await read(card, starving)).toBe('');
    history = [];
    expect(await read(card, { ...starving })).toContain(HUNGRY);
  });

  it('stays silent after walking home and digesting there', async () => {
    const card = render();
    await read(card, hunting);
    await read(card, { ...hunting, travelIntent: { destinationMapId: 'map_town' } });
    expect(await read(card, starving)).toBe('');
    await read(card, hunting);
    await read(card, settled);
    expect(await read(card, starving)).toBe('');
  });

  it('stays silent when a defeat ended the hunt', async () => {
    const card = render();
    await read(card, hunting);
    history = [{ outcome: 'loss' }, { outcome: 'win' }];
    expect(await read(card, starving)).toBe('');
    await read(card, hunting);
    expect(await read(reload(), starving)).toBe('');
  });

  it('keeps the aggressive tip after the gathering fight ends, until it is closed', () => {
    const { text, close } = render();
    loaded(gathering);
    entry.set(fight('1', 'calm'));
    expect(text()).toBe('');
    entry.set(fight('2'));
    expect(text()).toContain('This monster is aggressive');
    entry.set(null);
    expect(text()).toContain('This monster is aggressive');
    close();
    expect(text()).toBe('');
    entry.set(fight('3'));
    expect(text()).toBe('');
  });

  it('does not blame gathering for a fight that began while hunting or before it starts', () => {
    const { text } = render();
    loaded({ ...gathering, lastGrindStance: 'hunting' });
    entry.set(fight('1'));
    expect(text()).toBe('');
    character.set(gathering);
    expect(text()).toBe('');
    now.set(start - 1000);
    entry.set(fight('2'));
    expect(text()).toBe('');
  });

  it('does not blame gathering for a fight met on the road', () => {
    const { text } = render();
    loaded({ ...gathering, travelIntent: { destinationMapId: 'map_town' } });
    entry.set(fight('1'));
    expect(text()).toBe('');
    party.set({ routeActivity: { kind: 'route' } });
    character.set(gathering);
    entry.set(fight('2'));
    expect(text()).toBe('');
    party.set(null);
    expect(text()).toBe('');
  });

  it('remembers a hunting fight after the page is left or reloaded', () => {
    const card = render();
    loaded({ ...gathering, lastGrindStance: 'hunting' });
    entry.set(fight('1'));
    card.text();
    const again = reload();
    loaded(gathering);
    entry.set(fight('1'));
    expect(again.text()).toBe('');
  });

  it('notices an aggressive raider beside a calm monster', () => {
    const { text } = render();
    loaded(gathering);
    entry.set({ ...fight('1', 'calm'), log: { header: { raidMonsterId: 'angry' } } });
    expect(text()).toContain('This monster is aggressive');
  });

  it('sees an aggressive enemy in a shared gathering battle', () => {
    const { text } = render();
    loaded(gathering);
    shared.set({ id: 's', state: 'started', startAt: new Date(start).toISOString(), endAt: new Date(start + 5000).toISOString(),
      snapshot: { actors: [{ kind: 'monster', definitionId: 'angry' }] } });
    expect(text()).toContain('This monster is aggressive');
  });

  it('reads poison from the current combat status', () => {
    const { text } = render();
    loaded(settled);
    timers.set([{ kind: 'status', id: 'poison' }]);
    expect(text()).toContain('You are poisoned.');
  });

  it('speaks Portuguese', () => {
    const { text } = render();
    TestBed.inject(LocaleService).locale.set('pt-BR');
    loaded(settled, []);
    expect(text()).toContain('Suas poções estão acabando.');
  });
});
