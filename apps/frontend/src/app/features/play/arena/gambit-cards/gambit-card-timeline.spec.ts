import {
  ACTION_TAIL_MS, MIN_FLASH_MS, SWEEP_MAX_MS, SWEEP_MS_PER_CARD,
  gambitDecisions, projectGambitCards, type GambitCardFrame, type GambitDecision
} from './gambit-card-timeline';
import type { GambitCard } from './gambit-card-model';
import type { ArenaActorDef, ArenaBattle, ArenaEvent } from '../arena.types';

const ME = 'me';
const card = (id: string, action: GambitCard['action'], extra: Partial<GambitCard> = {}): GambitCard => ({
  id, index: 0, group: action === 'attack' ? 'attack' : 'cast', tone: 'foe', action,
  icon: null, enabled: true, warning: '', line: {} as any, ...extra
});
const indexed = (cards: GambitCard[]) => cards.map((c, index) => ({ ...c, index }));
const actor = (id: string, extra: Partial<ArenaActorDef> = {}): ArenaActorDef => ({
  id, team: 'a', kind: 'character', name: id, start: { row: 0, column: 0 }, maxHp: 100, maxSp: 10, hp: 100, sp: 10,
  monsterId: null, look: null, attackStyle: 'melee', moveSpeed: null, ...extra
});
const ev = (tick: number, action: string, payload: Record<string, any> = {}, actorId = ME): ArenaEvent =>
  ({ tick, actorId, targetIds: ['foe'], action, payload });
const battle = (events: ArenaEvent[], me: Partial<ArenaActorDef> = {}): ArenaBattle => ({
  id: 'b', startAtMs: 0, endAtMs: 100_000, tickMs: 500, events, flee: null, outcome: null, selfId: ME, mapId: 'm',
  actors: [actor(ME, me), actor('foe', { team: 'b', kind: 'monster', monsterId: 'slime' })]
});
const frame = (frames: GambitCardFrame[], id: string) => frames.find(f => f.id === id)!;

describe('gambitDecisions', () => {
  it('a soul kept in the middle of a cast flashes its own card and ends no cast', () => {
    const cards = indexed([card('spell', 'use_skill', { skillId: 'ball' }), card('soul', 'use_skill', { skillId: 'necromastery' })]);
    const ds = gambitDecisions(battle([
      ev(4, 'cast_start', { skillId: 'ball', resolvesAtTick: 10, gambitLineId: 'spell' }),
      ev(6, 'use_skill', { skillId: 'necromastery', gambitLineId: 'soul', reaction: true }),
      ev(10, 'use_skill', { skillId: 'ball', gambitLineId: 'spell' }),
    ]), ME, cards);
    expect(ds.map((d) => [d.lineId, d.actionStartMs, d.endMs])).toEqual([['spell', 2000, 5000 + ACTION_TAIL_MS], ['soul', 3000, 3000 + MIN_FLASH_MS]]);
  });

  it('attack with id after reorder', () => {
    const cards = indexed([card('a1', 'attack'), card('b2', 'attack')]);
    const ds = gambitDecisions(battle([ev(10, 'attack', { gambitLineId: 'b2' })]), ME, cards);
    expect(ds.length).toBe(1);
    expect(ds[0].lineId).toBe('b2');
    expect(ds[0].group).toBe('attack');
    const frames = projectGambitCards(cards, ds, ds[0].actionStartMs + 1);
    expect(frame(frames, 'b2')).toEqual(jasmine.objectContaining({ lift: 'up', flashing: true }));
    expect(frame(frames, 'a1').lift).toBe('rest');
    expect(frame(frames, 'a1').flashing).toBeFalse();
  });

  it('melee attack: the action visibly starts on its hit and ends a tail after it', () => {
    const cards = indexed([card('a1', 'attack')]);
    const [d] = gambitDecisions(battle([ev(10, 'attack', { gambitLineId: 'a1' })]), ME, cards);
    expect(d.actionStartMs).toBe(5000);
    expect(d.endMs).toBe(5000 + Math.max(ACTION_TAIL_MS, MIN_FLASH_MS));
    expect(d.sweepStartMs).toBe(5000 - SWEEP_MS_PER_CARD);
  });

  it('bow attack: the action visibly starts when the draw starts, before the hit', () => {
    const cards = indexed([card('a1', 'attack')]);
    const [d] = gambitDecisions(battle([ev(10, 'attack', { gambitLineId: 'a1' })], { attackStyle: 'bow' }), ME, cards);
    expect(d.actionStartMs).toBeLessThan(5000);
    expect(d.endMs - d.actionStartMs).toBeGreaterThanOrEqual(MIN_FLASH_MS);
  });

  it('ignores other actors and non-decision events', () => {
    const cards = indexed([card('a1', 'attack')]);
    const ds = gambitDecisions(battle([
      ev(2, 'attack', { gambitLineId: 'a1' }, 'foe'), ev(3, 'status_tick', {}), ev(4, 'move', { reason: 'retreat' })
    ]), ME, cards);
    expect(ds).toEqual([]);
  });

  it('fallback with duplicates stops nowhere', () => {
    const cards = indexed([card('a1', 'attack'), card('b2', 'attack')]);
    const ds = gambitDecisions(battle([ev(10, 'attack')]), ME, cards);
    expect(ds.length).toBe(1);
    expect(ds[0].lineId).toBeNull();
  });

  it('fallback unique match', () => {
    const cards = indexed([card('a1', 'attack'), card('p1', 'use_item', { itemId: 'potion' })]);
    const ds = gambitDecisions(battle([ev(10, 'use_item', { itemId: 'potion' })]), ME, cards);
    expect(ds[0].lineId).toBe('p1');
  });

  it('fallback ignores disabled cards and other items', () => {
    const cards = indexed([
      card('p1', 'use_item', { itemId: 'potion', enabled: false }), card('p2', 'use_item', { itemId: 'potion' }),
      card('e1', 'use_item', { itemId: 'ether' })
    ]);
    expect(gambitDecisions(battle([ev(10, 'use_item', { itemId: 'potion' })]), ME, cards)[0].lineId).toBe('p2');
  });

  it('a card that won but is disabled now still flashes, off; the sweep stops on it', () => {
    const cards = indexed([card('a0', 'attack'), card('a1', 'attack', { enabled: false }), card('a2', 'attack')]);
    const ds = gambitDecisions(battle([ev(10, 'attack', { gambitLineId: 'a1' })]), ME, cards);
    expect(ds[0].lineId).toBe('a1');
    // the light crosses a0, then stops on the disabled winner: two steps
    expect(ds[0].actionStartMs - ds[0].sweepStartMs).toBe(2 * SWEEP_MS_PER_CARD);
    expect(projectGambitCards(cards, ds, ds[0].sweepStartMs).map(f => f.lit)).toEqual([true, false, false]);
    expect(projectGambitCards(cards, ds, ds[0].actionStartMs - 1).map(f => f.lit)).toEqual([false, true, false]);
    const frames = projectGambitCards(cards, ds, ds[0].actionStartMs + 1);
    expect(frame(frames, 'a1')).toEqual({ id: 'a1', lift: 'down', flashing: true, lit: false, faded: false });
    expect(frame(frames, 'a0').flashing).toBeFalse();
    expect(frame(frames, 'a2').flashing).toBeFalse();
  });

  it('approach is one decision', () => {
    const cards = indexed([card('a1', 'attack')]);
    const ds = gambitDecisions(battle([
      ev(2, 'move', { reason: 'approach', gambitLineId: 'a1' }), ev(3, 'move', { reason: 'approach', gambitLineId: 'a1' }),
      ev(4, 'move', { reason: 'approach', gambitLineId: 'a1' }), ev(5, 'attack', { gambitLineId: 'a1' }),
      ev(9, 'attack', { gambitLineId: 'a1' })
    ]), ME, cards);
    expect(ds.length).toBe(2);
    expect(ds[0].actionStartMs).toBe(1000);
    expect(ds[0].endMs).toBe(2500 + ACTION_TAIL_MS);
    expect(ds[1].actionStartMs).toBe(4500);
  });

  it('id-less approach, then an action resolved by fallback', () => {
    const cards = indexed([card('a1', 'attack')]);
    const ds = gambitDecisions(battle([
      ev(2, 'move', { reason: 'approach' }), ev(3, 'move', { reason: 'approach' }), ev(5, 'attack')
    ]), ME, cards);
    expect(ds.length).toBe(2);
    // the walk stops nowhere (its light fades out) ...
    expect(ds[0]).toEqual(jasmine.objectContaining({ lineId: null, actionStartMs: 1000, endMs: 1500 + ACTION_TAIL_MS }));
    // ... and the attack, matched by the only enabled attack card, is its own decision
    expect(ds[1]).toEqual(jasmine.objectContaining({ lineId: 'a1', actionStartMs: 2500 }));
  });

  it('an item used while walking does not break the approach', () => {
    const cards = indexed([card('a1', 'attack'), card('p1', 'use_item', { itemId: 'potion' })]);
    const ds = gambitDecisions(battle([
      ev(2, 'move', { reason: 'approach', gambitLineId: 'a1' }), ev(3, 'use_item', { itemId: 'potion', gambitLineId: 'p1' }),
      ev(4, 'move', { reason: 'approach', gambitLineId: 'a1' }), ev(5, 'attack', { gambitLineId: 'a1' })
    ]), ME, cards);
    expect(ds.map(d => d.lineId)).toEqual(['a1', 'p1']);
    expect(ds[0].endMs).toBe(2500 + ACTION_TAIL_MS);
  });

  it('an approach for another line starts a new decision', () => {
    const cards = indexed([card('a1', 'attack'), card('s1', 'use_skill', { skillId: 'bolt' })]);
    const ds = gambitDecisions(battle([
      ev(2, 'move', { reason: 'approach', gambitLineId: 'a1' }), ev(3, 'move', { reason: 'approach', gambitLineId: 's1' }),
      ev(4, 'cast_start', { skillId: 'bolt', resolvesAtTick: 8, gambitLineId: 's1' }),
      ev(8, 'use_skill', { skillId: 'bolt', gambitLineId: 's1' })
    ]), ME, cards);
    expect(ds.map(d => d.lineId)).toEqual(['a1', 's1']);
    expect(ds[1].actionStartMs).toBe(1500);
    expect(ds[1].endMs).toBe(4000 + ACTION_TAIL_MS);
  });

  it('a cast runs from cast_start to its use_skill plus a tail; an instant skill is its own decision', () => {
    const cards = indexed([card('s1', 'use_skill', { skillId: 'bolt' }), card('s2', 'use_skill', { skillId: 'jab' })]);
    const ds = gambitDecisions(battle([
      ev(4, 'cast_start', { skillId: 'bolt', resolvesAtTick: 8, gambitLineId: 's1' }),
      ev(8, 'use_skill', { skillId: 'bolt', gambitLineId: 's1' }),
      ev(12, 'use_skill', { skillId: 'jab', gambitLineId: 's2' })
    ]), ME, cards);
    expect(ds.length).toBe(2);
    expect(ds[0]).toEqual(jasmine.objectContaining({ lineId: 's1', group: 'cast', actionStartMs: 2000, endMs: 4000 + ACTION_TAIL_MS }));
    expect(ds[1]).toEqual(jasmine.objectContaining({ lineId: 's2', actionStartMs: 6000, endMs: 6000 + MIN_FLASH_MS }));
  });

  it('a held skill keeps its card up until it ends', () => {
    const cards = indexed([card('s1', 'use_skill', { skillId: 'storm' }), card('i1', 'use_item', { itemId: 'potion' })]);
    const start = [ev(4, 'use_skill', { skillId: 'storm', gambitLineId: 's1' }), ev(4, 'channel_start', { skillId: 'storm', endsAtTick: 24, gambitLineId: 's1' })];
    const cut = gambitDecisions(battle([...start, ev(10, 'channel_end', { cause: 'silence' }), ev(10, 'use_item', { itemId: 'potion', gambitLineId: 'i1' })]), ME, cards);
    expect(cut.map(d => [d.lineId, d.actionStartMs])).toEqual([['s1', 2000], ['i1', 5000]]);
    expect(cut[0].endMs).toBe(5000 + ACTION_TAIL_MS);
    expect(gambitDecisions(battle(start), ME, cards)[0].endMs).withContext('an end the log does not know yet').toBe(12000);
  });

  it('a fizzled or interrupted cast ends at that event, still flashing at least 600 ms', () => {
    const cards = indexed([card('s1', 'use_skill', { skillId: 'bolt' })]);
    const ds = gambitDecisions(battle([
      ev(4, 'cast_start', { skillId: 'bolt', resolvesAtTick: 8, gambitLineId: 's1' }), ev(6, 'cast_interrupted', {}),
      ev(10, 'cast_start', { skillId: 'bolt', resolvesAtTick: 14, gambitLineId: 's1' }), ev(10, 'cast_fizzle', {})
    ]), ME, cards);
    expect(ds.length).toBe(2);
    expect(ds[0].endMs).toBe(3000 + ACTION_TAIL_MS);
    expect(ds[1].endMs).toBe(5000 + MIN_FLASH_MS);
  });

  it('the actor\'s own ko closes an open cast and approach, still flashing at least 600 ms', () => {
    const cards = indexed([card('a1', 'attack'), card('s1', 'use_skill', { skillId: 'bolt' })]);
    const ds = gambitDecisions(battle([
      ev(4, 'cast_start', { skillId: 'bolt', resolvesAtTick: 12, gambitLineId: 's1' }), ev(6, 'ko', {}),
      ev(20, 'move', { reason: 'approach', gambitLineId: 'a1' }), ev(21, 'move', { reason: 'approach', gambitLineId: 'a1' }), ev(21, 'ko', {}),
      ev(30, 'attack', { gambitLineId: 'a1' }),
      ev(40, 'cast_start', { skillId: 'bolt', resolvesAtTick: 48, gambitLineId: 's1' }), ev(40, 'ko', {})
    ]), ME, cards);
    expect(ds.map(d => d.lineId)).toEqual(['s1', 'a1', 'a1', 's1']);
    expect(ds[0].endMs).toBe(3000 + ACTION_TAIL_MS);
    expect(ds[1].endMs).withContext('the walk is not stretched to the ko').toBe(10_500 + ACTION_TAIL_MS);
    expect(ds[2].actionStartMs).withContext('the attack after the ko is not merged into the old walk').toBe(15_000);
    expect(ds[3].endMs).toBe(20_000 + MIN_FLASH_MS);
  });

  it('another actor\'s ko leaves the cast open; tournament_restart (from any actor) closes it and the approach', () => {
    const cards = indexed([card('a1', 'attack'), card('s1', 'use_skill', { skillId: 'bolt' })]);
    const ds = gambitDecisions(battle([
      ev(4, 'cast_start', { skillId: 'bolt', resolvesAtTick: 12, gambitLineId: 's1' }), ev(6, 'ko', {}, 'foe'),
      ev(14, 'cast_start', { skillId: 'bolt', resolvesAtTick: 22, gambitLineId: 's1' }), ev(16, 'tournament_restart', {}, 'foe'),
      ev(24, 'move', { reason: 'approach', gambitLineId: 'a1' }), ev(26, 'tournament_restart', {}, 'foe'),
      ev(28, 'attack', { gambitLineId: 'a1' })
    ]), ME, cards);
    expect(ds.map(d => d.lineId)).toEqual(['s1', 's1', 'a1', 'a1']);
    expect(ds[0].endMs).toBe(6000 + ACTION_TAIL_MS);
    expect(ds[1].endMs).toBe(8000 + ACTION_TAIL_MS);
    expect(ds[3].actionStartMs).toBe(14_000);
  });

  it('instant item flashes at least 600 ms', () => {
    const cards = indexed([card('p1', 'use_item', { itemId: 'potion' })]);
    const ds = gambitDecisions(battle([ev(10, 'use_item', { itemId: 'potion', gambitLineId: 'p1' })]), ME, cards);
    expect(ds[0].endMs - ds[0].actionStartMs).toBe(MIN_FLASH_MS);
    expect(frame(projectGambitCards(cards, ds, 5000 + MIN_FLASH_MS - 1), 'p1').flashing).toBeTrue();
    expect(frame(projectGambitCards(cards, ds, 5000 + MIN_FLASH_MS), 'p1').flashing).toBeFalse();
  });

  it('sweep cap', () => {
    const cards = indexed([...Array.from({ length: 15 }, (_, i) => card('x' + i, 'attack')), card('w', 'attack')]);
    const [d] = gambitDecisions(battle([ev(20, 'attack', { gambitLineId: 'w' })]), ME, cards);
    expect(d.actionStartMs - d.sweepStartMs).toBe(SWEEP_MAX_MS);
  });

  it('a sweep without a winner crosses every enabled card', () => {
    const cards = indexed([card('a1', 'attack'), card('a2', 'attack'), card('a3', 'attack', { enabled: false })]);
    const [d] = gambitDecisions(battle([ev(20, 'attack')]), ME, cards);
    expect(d.actionStartMs - d.sweepStartMs).toBe(2 * SWEEP_MS_PER_CARD);
  });

  it('overlapping sweeps are compressed or skipped', () => {
    const cards = indexed([...Array.from({ length: 12 }, (_, i) => card('x' + i, 'attack')), card('p', 'use_item', { itemId: 'potion' })]);
    const at = (tickMs: number, itemTick: number, attackTick: number) => gambitDecisions({
      ...battle([ev(itemTick, 'use_item', { itemId: 'potion', gambitLineId: 'p' }), ev(attackTick, 'attack', { gambitLineId: 'x11' })]), tickMs
    }, ME, cards);
    // Compressed: the attack (5200) wants 5200 - 400 = 4800, but the item's sweep ends at 5000.
    const [item, attack] = at(200, 25, 26);
    expect(item.sweepStartMs).toBe(5000 - SWEEP_MAX_MS);
    expect(attack.actionStartMs).toBe(5200);
    expect(attack.sweepStartMs).toBe(5000);
    // Skipped: only 50 ms left (< 80 ms).
    const tight = at(50, 100, 101);
    expect(tight[1].actionStartMs).toBe(5050);
    expect(tight[1].sweepStartMs).toBe(5050);
    // Skipped: both at the same instant.
    const same = at(500, 10, 10);
    expect(same[1].sweepStartMs).toBe(same[1].actionStartMs);
    // No overlap: untouched.
    const apart = at(500, 10, 12);
    expect(apart[1].sweepStartMs).toBe(6000 - SWEEP_MAX_MS);
  });

  it('is memoized per battle and card list', () => {
    const cards = indexed([card('a1', 'attack')]);
    const b = battle([ev(10, 'attack', { gambitLineId: 'a1' })]);
    expect(gambitDecisions(b, ME, cards)).toBe(gambitDecisions(b, ME, cards.map(c => ({ ...c }))));
    expect(gambitDecisions(b, ME, cards)).not.toBe(gambitDecisions(b, ME, [{ ...cards[0], enabled: false }]));
  });
});

describe('projectGambitCards', () => {
  const decision = (lineId: string | null, group: 'attack' | 'cast', sweepStartMs: number, actionStartMs: number, endMs: number): GambitDecision =>
    ({ lineId, group, sweepStartMs, actionStartMs, endMs });

  it('only the winner\'s group dips', () => {
    const cards = indexed([card('s1', 'use_skill', { skillId: 'bolt' }), card('a1', 'attack'), card('p1', 'use_item', { itemId: 'potion' })]);
    const ds = gambitDecisions(battle([ev(10, 'use_item', { itemId: 'potion', gambitLineId: 'p1' })]), ME, cards);
    const d = ds[0];
    expect(d.actionStartMs - d.sweepStartMs).toBe(3 * SWEEP_MS_PER_CARD);
    let s1Dipped = false;
    for (let t = d.sweepStartMs; t < d.actionStartMs; t += 5) {
      const frames = projectGambitCards(cards, ds, t);
      if (frame(frames, 's1').lift === 'dip') s1Dipped = true;
      expect(frame(frames, 'a1').faded).toBeTrue();
      expect(frame(frames, 'a1').lift).not.toBe('dip');
      expect(frame(frames, 'p1').faded).toBeFalse();
    }
    expect(s1Dipped).toBeTrue();
  });

  it('the light walks the enabled cards and stops on the winner', () => {
    const cards = indexed([card('a1', 'attack'), card('a2', 'attack'), card('a3', 'attack')]);
    const ds = [decision('a3', 'attack', 1000, 1120, 2000)];
    expect(projectGambitCards(cards, ds, 1000).map(f => f.lit)).toEqual([true, false, false]);
    expect(projectGambitCards(cards, ds, 1050).map(f => f.lit)).toEqual([false, true, false]);
    expect(projectGambitCards(cards, ds, 1050)[0].lift).toBe('dip');
    expect(projectGambitCards(cards, ds, 1119).map(f => f.lit)).toEqual([false, false, true]);
    expect(projectGambitCards(cards, ds, 1121)[2]).toEqual({ id: 'a3', lift: 'up', flashing: true, lit: false, faded: false });
    // a passed card dips 120 ms, cut short when the sweep ends on the winner
    expect(projectGambitCards(cards, ds, 1119)[0].lift).toBe('dip');
    expect(projectGambitCards(cards, ds, 1120)[0].lift).toBe('rest');
    const long = [decision('a3', 'attack', 1000, 1400, 2000)];
    expect(projectGambitCards(cards, long, 1133 + 119)[0].lift).toBe('dip');
    expect(projectGambitCards(cards, long, 1134 + 120)[0].lift).toBe('rest');
    expect(projectGambitCards(cards, ds, 2000).every(f => f.lift === 'rest' && !f.lit && !f.flashing)).toBeTrue();
  });

  it('disabled card is never lit', () => {
    const cards = indexed([card('a1', 'attack'), card('a2', 'attack', { enabled: false }), card('a3', 'attack')]);
    const ds = [decision(null, 'attack', 1000, 1080, 1700)];
    for (let t = 900; t < 1800; t += 5) {
      const f = projectGambitCards(cards, ds, t)[1];
      expect(f).toEqual({ id: 'a2', lift: 'down', flashing: false, lit: false, faded: false });
    }
    // two enabled cards: 40 ms each
    expect(projectGambitCards(cards, ds, 1045)[2].lit).toBeTrue();
  });

  it('a sweep without a winner never raises a card', () => {
    const cards = indexed([card('a1', 'attack'), card('a2', 'attack')]);
    const ds = [decision(null, 'attack', 1000, 1080, 1700)];
    expect(projectGambitCards(cards, ds, 1200).some(f => f.flashing || f.lift === 'up')).toBeFalse();
  });

  it('overlapping decisions may light two winners', () => {
    const cards = indexed([card('a1', 'attack'), card('p1', 'use_item', { itemId: 'potion' })]);
    const ds = [decision('a1', 'attack', 960, 1000, 2000), decision('p1', 'cast', 1100, 1180, 1800)];
    const frames = projectGambitCards(cards, ds, 1200);
    expect(frames.map(f => f.flashing)).toEqual([true, true]);
  });
});
