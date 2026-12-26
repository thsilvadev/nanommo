import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of } from 'rxjs';
import { TOWN_MAP_ID } from '@nanommo/shared';
import { ApiService } from '../../../../core/api.service';
import { CatalogService } from '../../../../core/catalog.service';
import { BattleStore, CharacterStore, InventoryStore } from '../../../../core/game.store';
import { LocaleService } from '../../../../core/locale.service';
import type { GambitLine } from '../../../../core/game.models';
import type { ArenaActorDef, ArenaBattle, ArenaEvent } from '../arena.types';
import { GambitCardBarComponent } from './gambit-card-bar.component';
import { GambitCardsStore, type GambitCardsMode } from './gambit-cards.store';

const ME = 'char-self';
const line = (id: string, priority: number, extra: Partial<GambitLine> = {}): GambitLine =>
  ({ id, priority, enabled: true, conditions: [{ id: 'foe_hp', params: { comparator: 'lt', unit: 'percent', value: 30 } }], action: { id: 'attack', params: {} }, ...extra } as any);
const actor = (id: string, extra: Partial<ArenaActorDef> = {}): ArenaActorDef => ({
  id, team: 'a', kind: 'character', name: id, start: { row: 0, column: 0 }, maxHp: 100, maxSp: 10, hp: 100, sp: 10,
  monsterId: null, look: null, attackStyle: 'melee', moveSpeed: null, ...extra,
});
const battle = (events: ArenaEvent[], extra: Partial<ArenaBattle> = {}): ArenaBattle => ({
  id: 'b1', startAtMs: 10_000, endAtMs: 60_000, tickMs: 500, events, flee: null, outcome: null, selfId: ME, mapId: 'map_green_grounds_2',
  actors: [actor(ME), actor('foe', { team: 'b', kind: 'monster', monsterId: 'mon_slime' })], ...extra,
});

describe('GambitCardBarComponent', () => {
  let mode: ReturnType<typeof signal<GambitCardsMode>>;
  let lines: ReturnType<typeof signal<GambitLine[]>>;
  let readOnly: ReturnType<typeof signal<boolean>>;
  let store: any;
  let masteryGet: () => Observable<unknown>;
  beforeEach(() => { masteryGet = () => of([]); });

  function mount(opts: { mapId?: string | null; spectating?: boolean; lines?: GambitLine[]; localized?: (record: any, field: string, fallback?: string) => string } = {}) {
    mode = signal<GambitCardsMode>('grind');
    lines = signal<GambitLine[]>(opts.lines ?? [line('L1', 1), line('L2', 2, { enabled: false }), line('L3', 3)]);
    readOnly = signal(false);
    store = {
      mode, lines, readOnly, saving: signal(false), lastError: signal<string | null>(null), canUndo: signal(false),
      setGrindActive: jasmine.createSpy('setGrindActive'), toggle: jasmine.createSpy('toggle').and.resolveTo('saved'),
      move: jasmine.createSpy('move').and.returnValue(true), undoMove: jasmine.createSpy('undoMove'),
      isPending: () => false, displayedFor: () => lines(),
    };
    TestBed.configureTestingModule({
      imports: [GambitCardBarComponent],
      providers: [
        { provide: GambitCardsStore, useValue: store },
        { provide: CatalogService, useValue: {
          gambits: signal({ meta: {}, conditions: [{ id: 'foe_hp', scope: 'Foe', label: 'Foe: HP' }, { id: 'self_hp', scope: 'Self', label: 'Self: HP' }], actions: [] }),
          skills: signal([{ id: 'fire_bolt', name: 'Fire Bolt', kind: 'active', category: 'staff', target: 'foe' }]), items: signal([{ id: 'big', name: 'Big', levelReq: 30 }]), statusEffect: () => undefined, item: (id: string) => (id === 'potion' ? { id: 'potion', name: 'Potion' } : undefined), itemIcon: (id: string) => `/icons/${id}.png`,
        } },
        { provide: InventoryStore, useValue: { equipment: signal([]), items: signal([{ itemId: 'big', quantity: 3 }]) } },
        { provide: ApiService, useValue: { get: () => masteryGet() } },
        { provide: BattleStore, useValue: { lastResolved: signal(null) } },
        { provide: CharacterStore, useValue: { character: signal({ level: 12 }) } },
        { provide: LocaleService, useValue: { t: (s: string) => s, localized: opts.localized ?? ((_r: unknown, _f: string, fallback?: string) => fallback ?? ''), locale: signal('en-US') } },
      ],
    });
    const fixture = TestBed.createComponent(GambitCardBarComponent);
    fixture.componentRef.setInput('active', true);
    fixture.componentRef.setInput('mapId', opts.mapId === undefined ? 'map_green_grounds_2' : opts.mapId);
    fixture.componentRef.setInput('spectating', !!opts.spectating);
    fixture.detectChanges();
    return fixture;
  }

  const cardEls = (host: HTMLElement) => Array.from(host.querySelectorAll<HTMLElement>('.gambit-card'));
  const pointer = (target: HTMLElement, type: string, x: number, y: number) =>
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: x, clientY: y }));
  const centre = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  it('⚠️ on a card with a potion above the character level', () => {
    const fixture = mount({ lines: [line('L1', 1, { action: { id: 'use_item', params: { itemId: 'big' } } } as any)] });
    fixture.componentInstance.paint(battle([]), 11_000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.gambit-card__warning')).not.toBeNull();
  });

  it('renders one card per line, in page order, and marks a disabled one', () => {
    const fixture = mount();
    fixture.componentInstance.paint(battle([]), 11_000);
    fixture.detectChanges();
    const cards = cardEls(fixture.nativeElement);
    expect(cards.map((c) => c.dataset['cardId'])).toEqual(['L1', 'L2', 'L3']);
    expect(cards[1].classList).toContain('is-disabled');
    expect(cards[0].classList).not.toContain('is-disabled');
  });

  it('paint lifts and flashes the line that fired while its action plays', () => {
    const fixture = mount();
    const b = battle([{ tick: 4, actorId: ME, targetIds: ['foe'], action: 'attack', payload: { gambitLineId: 'L3' } }]);
    fixture.componentInstance.paint(b, 10_000 + 4 * 500 + 50);
    fixture.detectChanges();
    fixture.componentInstance.paint(b, 10_000 + 4 * 500 + 50);
    const [l1, , l3] = cardEls(fixture.nativeElement);
    expect(l3.classList).toContain('is-up');
    expect(l3.classList).toContain('is-flashing');
    expect(l1.classList).not.toContain('is-flashing');
  });

  it('a click turns the line on/off', () => {
    const fixture = mount();
    fixture.componentInstance.paint(battle([]), 11_000);
    fixture.detectChanges();
    cardEls(fixture.nativeElement)[0].click();
    expect(store.toggle).toHaveBeenCalledWith('L1');
  });

  it('a 3 px drag does nothing; an 8 px drag dropped on the first place moves the line there', () => {
    const fixture = mount();
    fixture.componentInstance.paint(battle([]), 11_000);
    fixture.detectChanges();
    const cards = cardEls(fixture.nativeElement);
    const from = centre(cards[2]);
    pointer(cards[2], 'pointerdown', from.x, from.y);
    pointer(cards[2], 'pointermove', from.x + 3, from.y);
    pointer(cards[2], 'pointerup', from.x + 3, from.y);
    cards[2].click();
    expect(store.move).not.toHaveBeenCalled();
    expect(store.toggle).not.toHaveBeenCalled();

    const first = cards[0].getBoundingClientRect();
    pointer(cards[2], 'pointerdown', from.x, from.y);
    pointer(cards[2], 'pointermove', from.x - 8, from.y);
    pointer(cards[2], 'pointermove', first.left + 2, from.y);
    pointer(cards[2], 'pointerup', first.left + 2, from.y);
    cards[2].click();
    expect(store.move).toHaveBeenCalledOnceWith('L3', 0);
    expect(store.toggle).not.toHaveBeenCalled();
  });

  it('a drop shows "Applies from the next battle" only when the move changed something', () => {
    const fixture = mount();
    fixture.componentInstance.paint(battle([]), 11_000);
    fixture.detectChanges();
    const cards = cardEls(fixture.nativeElement);
    const dragToFirst = () => {
      const from = centre(cards[2]), first = cards[0].getBoundingClientRect();
      pointer(cards[2], 'pointerdown', from.x, from.y);
      pointer(cards[2], 'pointermove', from.x - 8, from.y);
      pointer(cards[2], 'pointermove', first.left + 2, from.y);
      pointer(cards[2], 'pointerup', first.left + 2, from.y);
      fixture.detectChanges();
    };
    store.move.and.returnValue(false);
    dragToFirst();
    expect(store.move).toHaveBeenCalledOnceWith('L3', 0);
    expect(fixture.nativeElement.querySelector('.gambit-toast--notice')).toBeNull();
    store.move.and.returnValue(true);
    dragToFirst();
    expect(fixture.nativeElement.querySelector('.gambit-toast--notice')).not.toBeNull();
  });

  it('names skills and items in the sentence through the localized catalogue name', () => {
    const fixture = mount({
      lines: [line('S1', 1, { action: { id: 'use_skill', params: { skillId: 'fire_bolt' } } } as any), line('I1', 2, { action: { id: 'use_item', params: { itemId: 'potion' } } } as any)],
      localized: (record: any, _field: string, fallback?: string) => record?.id === 'fire_bolt' ? 'Bola de Fogo' : record?.id === 'potion' ? 'Poção' : fallback ?? '',
    });
    fixture.componentInstance.paint(battle([]), 11_000);
    fixture.detectChanges();
    const [skill, item] = cardEls(fixture.nativeElement);
    expect(skill.getAttribute('aria-label')).toContain('Bola de Fogo');
    expect(item.getAttribute('aria-label')).toContain('Poção');
  });

  it('a drop outside the row cancels the drag', () => {
    const fixture = mount();
    fixture.componentInstance.paint(battle([]), 11_000);
    fixture.detectChanges();
    const cards = cardEls(fixture.nativeElement);
    const from = centre(cards[2]);
    pointer(cards[2], 'pointerdown', from.x, from.y);
    pointer(cards[2], 'pointermove', from.x - 10, from.y);
    pointer(cards[2], 'pointerup', from.x - 10, from.y - 400);
    cards[2].click();
    expect(store.move).not.toHaveBeenCalled();
    expect(store.toggle).not.toHaveBeenCalled();
  });

  it('read-only (tournament): clicks and drags change nothing', () => {
    const fixture = mount();
    mode.set('tournament');
    readOnly.set(true);
    fixture.componentInstance.paint(battle([], { tournament: true }), 11_000);
    fixture.detectChanges();
    const cards = cardEls(fixture.nativeElement);
    cards[0].click();
    const from = centre(cards[2]);
    pointer(cards[2], 'pointerdown', from.x, from.y);
    pointer(cards[2], 'pointermove', from.x - 40, from.y);
    pointer(cards[2], 'pointerup', cards[0].getBoundingClientRect().left + 2, from.y);
    expect(store.toggle).not.toHaveBeenCalled();
    expect(store.move).not.toHaveBeenCalled();
  });

  it('shows for the own character in grind', () => {
    const fixture = mount();
    fixture.componentInstance.paint(battle([]), 11_000);
    expect((fixture.nativeElement as HTMLElement).hidden).toBeFalse();
  });

  it('is hidden when the viewing character is not an actor of the battle', () => {
    const fixture = mount();
    fixture.componentInstance.paint(battle([], { selfId: 'someone-else' }), 11_000);
    expect((fixture.nativeElement as HTMLElement).hidden).toBeTrue();
  });

  it('is hidden in town', () => {
    const fixture = mount({ mapId: TOWN_MAP_ID });
    fixture.componentInstance.paint(battle([]), 11_000);
    expect((fixture.nativeElement as HTMLElement).hidden).toBeTrue();
  });

  it('stays in grind between battles (no battle on screen), at rest: nothing lifted, flashing or pending', () => {
    const fixture = mount();
    fixture.componentInstance.paint(null, 11_000);
    fixture.detectChanges();
    fixture.componentInstance.paint(null, 11_000);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.hidden).toBeFalse();
    expect(cardEls(host).map((c) => c.dataset['cardId'])).toEqual(['L1', 'L2', 'L3']);
    expect(host.querySelectorAll('.is-up, .is-flashing, .is-pending, .is-faded').length).toBe(0);
  });

  it('is hidden between battles in town', () => {
    const fixture = mount({ mapId: TOWN_MAP_ID });
    fixture.componentInstance.paint(null, 11_000);
    expect((fixture.nativeElement as HTMLElement).hidden).toBeTrue();
  });

  it('a battle ending mid-drag does not cancel the drag', () => {
    const fixture = mount();
    fixture.componentInstance.paint(battle([]), 11_000);
    fixture.detectChanges();
    const cards = cardEls(fixture.nativeElement);
    const from = centre(cards[2]);
    pointer(cards[2], 'pointerdown', from.x, from.y);
    pointer(cards[2], 'pointermove', from.x - 10, from.y);
    fixture.componentInstance.paint(null, 70_000);
    fixture.detectChanges();
    pointer(cards[2], 'pointerup', cards[0].getBoundingClientRect().left + 2, from.y);
    expect(store.move).toHaveBeenCalledOnceWith('L3', 0);
  });

  it('no ⚠️ on a skill card before the skill ranks are known; ⚠️ once they say the skill is not learned', () => {
    const ranks = new Subject<unknown>();
    masteryGet = () => ranks;
    const fixture = mount({ lines: [line('S1', 1, { action: { id: 'use_skill', params: { skillId: 'fire_bolt', skillRank: 1 } } } as any)] });
    TestBed.flushEffects();
    fixture.componentInstance.paint(null, 11_000);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.gambit-card__warning')).toBeNull();
    ranks.next([{ weaponType: 'staff', skillRanks: {} }]);
    ranks.complete();
    return fixture.whenStable().then(() => {
      fixture.detectChanges();
      expect(host.querySelector('.gambit-card__warning')).not.toBeNull();
    });
  });

  it('is hidden in a tournament match without the viewer\'s own lines, and shown with them', () => {
    const fixture = mount({ mapId: null, spectating: true });
    mode.set('off');
    fixture.componentInstance.paint(battle([], { tournament: true, selfId: '' }), 11_000);
    expect((fixture.nativeElement as HTMLElement).hidden).toBeTrue();
    mode.set('tournament');
    fixture.componentInstance.paint(battle([], { tournament: true }), 11_000);
    expect((fixture.nativeElement as HTMLElement).hidden).toBeFalse();
  });

  it('marks grind active only for the player\'s own arena (not a spectator one)', () => {
    mount();
    TestBed.flushEffects();
    expect(store.setGrindActive).toHaveBeenCalledWith(true);
  });

  it('a spectator arena never touches the grind cards', () => {
    mount({ spectating: true });
    TestBed.flushEffects();
    expect(store.setGrindActive).not.toHaveBeenCalled();
  });
});
