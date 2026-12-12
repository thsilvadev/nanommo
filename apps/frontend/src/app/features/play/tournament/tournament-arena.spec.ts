import { defaultAppearance } from '@nanommo/shared';
import { tournamentArena, tournamentFrame, type TournamentArenaMatch } from './tournament-arena';

describe('tournament arena', () => {
  const now = 10_000;
  const actor = (id: string, team: 'a' | 'b', damageType: string) => ({
    id, team, name: id.toUpperCase(), position: { row: 1, column: team === 'a' ? 1 : 4 },
    hp: 100, maxHp: 100, sp: 20, maxSp: 20, moveSpeed: 135, basicAttackDamageType: damageType,
  });
  const event = (tick: number, actorId: string, target: string, action: string, payload: Record<string, unknown>) => ({
    tick, actorId, targetIds: [target], action, payload,
  });
  const match: TournamentArenaMatch = {
    id: 'pvp', startedAt: new Date(now).toISOString(), deadline: new Date(now + 10_000).toISOString(), tickDurationMs: 500,
    actors: [actor('knight', 'a', 'melee'), actor('mage', 'a', 'magic'), actor('archer', 'b', 'ranged')],
    events: [],
  };
  const events = [
    event(1, 'mage', 'archer', 'cast_start', { skillId: 'fireball', resolvesAtTick: 5 }),
    event(4, 'archer', 'knight', 'attack', { damage: 21, crit: true }),
    event(4, 'knight', 'archer', 'attack', { hit: false }),
    event(5, 'mage', 'archer', 'use_skill', { damage: 100, skillId: 'fireball' }),
    { ...event(5, 'mage', 'archer', 'death', {}), actorStates: { archer: { hp: 0, sp: 20 } } },
    event(6, 'knight', 'knight', 'use_item', { healAmount: 14 }),
  ];
  const bow = {
    id: 'archer', gear: [{ slot: 'offHand', itemId: 'bow', instanceData: { refinementLevel: 4 } }],
    look: { sex: 'male' as const, heightCm: 178, appearance: defaultAppearance(), dominantHand: 'left' as const },
  };
  const build = () => tournamentArena(match, [bow], () => ({ weaponType: 'bow' }));

  it('draws a team B bow and caster from the authoritative timeline without a participant identity', () => {
    const arena = build();
    expect(arena.visuals.get('archer')?.look?.offHandType).toBe('bow');
    expect(arena.visuals.get('archer')?.look?.refinement?.offHand).toBe(4);
    expect(arena.battle.actors.find(a => a.id === 'archer')?.moveSpeed).toBe(135);
    const frame = tournamentFrame(arena, events, now + 1900).scene.frame;
    expect(frame.actors.find(a => a.id === 'archer')?.projectile?.toId).toBe('knight');
    expect(frame.actors.find(a => a.id === 'mage')?.cast?.skillId).toBe('fireball');
  });

  it('keeps targets, critical, miss, heal and death feedback in the PvP projection', () => {
    const frame = tournamentFrame(build(), events, now + 3000).scene.frame;
    expect(frame.feedback.map(f => [f.targetId, f.style, f.text])).toEqual([
      ['knight', 'critical', '21'], ['archer', 'miss', 'Miss'],
      ['archer', 'monster-damage', '100'], ['knight', 'heal', '+14'],
    ]);
    expect(frame.actors.find(a => a.id === 'archer')?.anim.oneShot?.clip).toBe('Dead');
    expect(frame.actors.find(a => a.id === 'knight')?.anim.oneShot?.clip).toBe('Attack');
  });
});
