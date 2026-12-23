import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../../core/catalog.service';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';
import { UiClockService } from '../../core/ui-clock.service';
import { CombatTimersService } from './combat-timers.service';
import { LessonTipComponent } from './lesson-tip.component';
import { LessonId, LessonTips, nextLesson } from './lesson-tips';

const IDS: LessonId[] = ['poison', 'aggressive', 'hungry', 'potions'];
const clear = (...characters: string[]) => characters.forEach(c => IDS.forEach(id => localStorage.removeItem(`nanommo:lesson:${c}:${id}`)));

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
  const start = Date.parse('2026-12-23T12:00:00Z');
  const settled = { id: 'a', status: 'town', hungry: false, lastGrindStance: 'hunting', discoveredMapIds: ['map_town'] };
  const gathering = { ...settled, status: 'grinding', lastGrindStance: 'gathering' };
  const fight = (id: string, monsterId = 'angry') => ({ id, monsterId, startAt: new Date(start).toISOString(), endAt: new Date(start + 5000).toISOString() });
  const catalog = {
    items: () => [{ id: 'pot' }],
    item: (id: string) => ({ pot: { effect: { type: 'heal_hp' } }, elixir: { effect: { type: 'heal_hp_sp' } }, mana: { effect: { type: 'heal_sp' } } } as any)[id],
    maps: () => [{ id: 'map_town', type: 'town' }, { id: 'map_outpost', type: 'town' }, { id: 'map_green_grounds_0', type: 'grind' }],
    monster: (id: string) => ({ isAggressive: id === 'angry' }),
  };

  beforeEach(() => {
    clear('a');
    character.set(null); inventoryState.set('idle'); items.set([]); entry.set(null); shared.set(null); timers.set([]); now.set(start + 1000);
    TestBed.configureTestingModule({
      imports: [LessonTipComponent],
      providers: [
        { provide: CharacterStore, useValue: { character } },
        { provide: InventoryStore, useValue: { state: inventoryState, items } },
        { provide: BattleStore, useValue: { active: entry } },
        { provide: PartyStore, useValue: { battle: shared, party: () => null } },
        { provide: CombatTimersService, useValue: { own: timers } },
        { provide: CatalogService, useValue: catalog },
        { provide: UiClockService, useValue: { now } },
      ],
    });
  });
  afterEach(() => clear('a'));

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

  it('counts every potion that restores HP and ignores the SP ones', () => {
    const { text } = render();
    loaded(settled, [{ itemId: 'pot', quantity: 4 }, { itemId: 'elixir', quantity: 6 }, { itemId: 'mana', quantity: 99 }]);
    expect(text()).toBe('');
    items.set([{ itemId: 'pot', quantity: 4 }, { itemId: 'elixir', quantity: 5 }, { itemId: 'mana', quantity: 99 }]);
    expect(text()).toContain('Your potions are running out.');
  });

  it('speaks of hunger only to someone who already left town and is back without food', () => {
    const { text } = render();
    loaded({ ...settled, hungry: true, discoveredMapIds: ['map_town', 'map_outpost'] });
    expect(text()).toBe('');
    loaded({ ...settled, hungry: true, discoveredMapIds: ['map_town', 'map_green_grounds_0'] });
    expect(text()).toContain('You got hungry and stopped hunting.');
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
