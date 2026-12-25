// Visual-effects bench (bundled by vfx-bench.mjs): the real arena runtime playing one hand-written
// battle per recipe, so any effect can be seen without hunting the monster that uses it.
import { defaultAppearance } from '@nanommo/shared';
import { createArenaRuntime, type ArenaActorVisual, type ArenaRuntimeHandle } from '../../../apps/frontend/src/app/features/play/arena/arena-runtime';
import { arenaScene } from '../../../apps/frontend/src/app/features/play/arena/arena-phase';
import type { ArenaActorDef, ArenaBattle, ArenaCharacterLook, ArenaEvent } from '../../../apps/frontend/src/app/features/play/arena/arena.types';
import { BASIC_ATTACK_VFX, ITEM_VFX, SKILL_VFX, STATUS_VFX } from '../../../apps/frontend/src/app/features/play/arena/vfx/vfx-recipes';
import { GameAudioService } from '../../../apps/frontend/src/app/shared/game-audio.service';
import { MOMENT_SOUNDS, SKILL_SOUNDS, STATUS_SOUNDS, type SoundLayer } from '../../../apps/frontend/src/app/shared/skill-sounds';
import monstersJson from '../../../monsters.json';
import skillTreesJson from '../../../skill_trees.json';

const look = (over: Partial<ArenaCharacterLook>): ArenaCharacterLook => ({ sex: 'male', heightCm: 182, appearance: { ...defaultAppearance(), hair: 1 }, dominantHand: 'right', equipment: {}, refinement: null, mainHandType: null, offHandType: null, ...over });
const body = { head: 'equip_head_phys_t2', body: 'equip_body_phys_t3', shoes: 'equip_shoes_holy_t4' };
const robe = { head: 'equip_head_magic_t2', body: 'equip_body_magic_t2' };
const LOOKS: Record<string, ArenaCharacterLook> = {
  sword: look({ equipment: { ...body, mainHand: 'equip_sword_t3', offHand: 'equip_shield_t2' }, mainHandType: 'sword', offHandType: 'shield' }),
  greatsword: look({ equipment: { ...body, mainHand: 'equip_greatsword_t3' }, mainHandType: 'greatsword' }),
  dagger: look({ equipment: { ...body, mainHand: 'equip_dagger_t2', offHand: 'equip_dagger_t2' }, mainHandType: 'dagger', offHandType: 'dagger' }),
  bow: look({ equipment: { ...body, mainHand: 'equip_bow_t2' }, mainHandType: 'bow' }),
  staff: look({ sex: 'female', heightCm: 168, equipment: { ...robe, mainHand: 'equip_staff_t2' }, mainHandType: 'staff' }),
  rod: look({ sex: 'female', heightCm: 168, equipment: { ...robe, mainHand: 'equip_rod_t2' }, mainHandType: 'rod' }),
};
const WEAPON: Record<string, string> = { heavy_swing: 'greatsword', whirlwind: 'greatsword', earthbreaker: 'greatsword', blood_rage: 'greatsword', last_stand: 'greatsword', reaper: 'greatsword', double_strike: 'dagger', blinkstrike: 'dagger', shadow_step: 'dagger', venom_blade: 'dagger', steal: 'dagger', throatchaser: 'dagger', sand_in_the_eyes: 'dagger', fearless_focus: 'bow', violent_shot: 'bow', concentration: 'bow', arrow_rain: 'bow', pinning_shot: 'bow', hunters_mark: 'bow', piercing_shot: 'bow', fire_ball: 'staff', fire_blast: 'staff', ice_bolt: 'staff', blink: 'staff', fire_wall: 'staff', frost_heart: 'staff', blizzard: 'staff', light_of_heaven: 'rod', wisp_flow: 'rod', dispel: 'rod', saviors_martyr: 'rod', life_blow: 'rod', madness: 'rod', necromastery: 'rod', necromancer: 'rod', arcane_dynamo: 'rod', magic_barrier: 'rod' };
const monsters = (monstersJson as any).monsters as any[];
const OWNERS: Record<string, string> = { monster_skill_prowess: 'mon_ruinsguardian', monster_skill_physical_reflection: 'mon_brokensentinel', monster_skill_silk_prey: 'mon_giantspider', monster_skill_sticky_mud: 'mon_mudcrawler', monster_skill_silk_snare: 'mon_giantspider', monster_skill_greater_poison: 'mon_venomviper', monster_skill_channel: 'mon_unicorn', monster_skill_flaming_pound: 'mon_flamingtreant', monster_skill_lifesteal: 'mon_giantmosquito', monster_skill_spines: 'mon_needlebackstalker' };
const ownerOf = (skill: string): string => OWNERS[skill] ?? monsters.find((m) => JSON.stringify(m).includes(`"${skill}"`))?.id ?? 'mon_direwolf';
const START = 1_800_000_000_000, TICK = 500;

interface Bench { battle: ArenaBattle; from: number; to: number; /** Who the camera looks at (default: the hero), and from where. */ focusId?: string; yawDeg?: number }
type Ev = Partial<ArenaEvent> & { tick: number; actorId: string; action: string };
/** Hero (team a) against foes; every event gets the state of everyone, with the statuses switched on by then. */
function make(id: string, actors: ArenaActorDef[], events: Ev[], states: Array<{ tick: number; actor: string; effects: any[] }> = []): ArenaBattle {
  const cells = Object.fromEntries(actors.map((a) => [a.id, { ...a.start }]));
  const fallen = new Set<string>();
  const on: Record<string, any[]> = {};
  const all = [...events, ...states.map((s) => ({ tick: s.tick, actorId: s.actor, action: 'bench_state', _s: s }))].sort((a, b) => a.tick - b.tick || (a.action === 'bench_state' ? -1 : 0) - (b.action === 'bench_state' ? -1 : 0));
  return {
    id: `bench-${id}`, startAtMs: START, endAtMs: START + 60_000, tickMs: TICK, flee: null, outcome: null, selfId: 'hero', mapId: 'map_green_grounds_0', actors,
    events: all.map((e: any) => {
      if (e._s) on[e._s.actor] = e._s.effects;
      if (e.action === 'ko') fallen.add(e.actorId);
      if (e.action === 'move') cells[['push', 'knockback'].includes(e.payload.reason) ? e.targetIds[0] : e.actorId] = e.payload.to;
      return { targetIds: [], payload: {}, ...e, actorStates: Object.fromEntries(actors.map((a) => [a.id, { hp: fallen.has(a.id) ? 0 : a.hp, sp: a.sp, position: { ...cells[a.id] }, statusEffects: on[a.id] ?? [] }])) };
    }),
  };
}
const actor = (id: string, team: 'a' | 'b', row: number, column: number, over: Partial<ArenaActorDef> = {}): ArenaActorDef => ({ id, team, kind: team === 'a' ? 'character' : 'monster', name: id, start: { row, column }, maxHp: 100, maxSp: 100, hp: 70, sp: 60, monsterId: team === 'b' ? 'mon_direwolf' : null, look: team === 'a' ? LOOKS['sword'] : null, attackStyle: 'melee', moveSpeed: 100, ...over });
const hero = (weapon: string, column: number) => actor('hero', 'a', 5, column, { look: LOOKS[weapon], attackStyle: weapon === 'bow' ? 'bow' : 'melee' });
const HIT = 6;

/** `landed: false`: the skill hits but its status does not (skills that roll for it). */
function skillBench(id: string, landed = true): Bench {
  const recipe = SKILL_VFX[id];
  const mine = !id.startsWith('monster_skill_');
  // An essence's passive plays as the monster's, from the hero.
  const twin = id.replace('essence_', 'monster_skill_');
  const pull = twin === 'monster_skill_silk_snare';
  // Worn by a sword: the blow is struck from the next cell.
  const far = !!recipe.travel && !['essence_lifesteal', 'essence_opening_spear'].includes(id) || pull || ['fire_blast', 'arrow_rain', 'hunters_mark', 'light_of_heaven', 'dispel', 'life_blow', 'necromastery', 'monster_skill_psychic_overload'].includes(id);
  const h = hero(mine ? WEAPON[id] ?? 'sword' : 'sword', far || id === 'blinkstrike' ? 3 : 4);
  const foe = actor('foe', 'b', 5, far || id === 'blinkstrike' ? 6 : 5, mine ? {} : { monsterId: ownerOf(id) });
  if (id === 'fearless_focus') h.passives = [id];
  const [me, other] = mine ? ['hero', 'foe'] : ['foe', 'hero'];
  const selfTarget = ['blood_rage', 'shadow_step', 'venom_blade', 'saviors_martyr', 'madness', 'necromancer', 'monster_skill_reveal', 'war_cry', 'magic_barrier', 'time_rune', 'monster_skill_self_heal', 'monster_skill_rage', 'monster_skill_sting', 'monster_skill_magic_reflection'].includes(mine && !id.startsWith('essence_') ? id : twin);
  const target = selfTarget ? me : other;
  const extra = recipe.area ? (['fire_blast', 'arrow_rain'].includes(id) ? [actor('near', 'b', 4, 7, { monsterId: 'mon_slime' }), actor('out', 'b', 7, 8, { monsterId: 'mon_slime' })] : [actor('ally', 'a', 4, 4, { look: LOOKS['staff'] })]) : id === 'heavy_swing' ? [actor('near', 'b', 6, 4, { monsterId: 'mon_slime' })] : [];
  const actors = [h, foe, ...extra];
  const p = { type: 'action', skillId: id, damage: selfTarget ? 0 : 42, hit: true };
  const events: Ev[] = [];
  if (pull) events.push({ tick: HIT, actorId: me, action: 'move', targetIds: [other], payload: { type: 'move', from: h.start, to: { row: 5, column: 5 }, reason: 'pull', sourceSkillId: id } });
  else if (twin === 'monster_skill_lifesteal') events.push({ tick: HIT, actorId: me, action: 'attack', targetIds: [other], payload: { type: 'action', damage: 200, hit: true } }, { tick: HIT, actorId: me, action: 'lifesteal', targetIds: [other], payload: { type: 'action', skillId: id, healAmount: 10 } });
  else if (twin === 'monster_skill_spines') events.push({ tick: HIT, actorId: other, action: 'attack', targetIds: [me], payload: { type: 'action', damage: 40, hit: true } }, { tick: HIT, actorId: me, action: 'reflect', targetIds: [other], payload: { type: 'action', skillId: id, damage: 9, damageType: 'pure', hit: true } });
  else if (id === 'essence_opening_spear') events.push({ tick: HIT, actorId: me, action: 'attack', targetIds: [other], payload: { type: 'action', damage: 300, hit: true, procSkillId: id } });
  else if (recipe.proc && !['monster_skill_moonhush', 'power_strike'].includes(id === 'power_strike' ? id : twin)) events.push({ tick: HIT, actorId: me, action: 'status_apply', targetIds: [['shield_bash', 'swordsmanship', 'monster_skill_silk_prey', 'monster_skill_sticky_mud', 'monster_skill_greater_poison', 'monster_skill_flaming_pound'].includes(twin) ? other : me], payload: { type: 'status', statusId: 'x', sourceSkillId: id } });
  else if (id === 'arcane_dynamo') events.push({ tick: HIT, actorId: me, action: 'sp_refund', targetIds: [me], payload: { type: 'action', spGain: 10 } });
  else if (id === 'double_strike') events.push({ tick: HIT, actorId: me, action: 'attack', targetIds: [other], payload: { type: 'action', damage: 40, hit: true, damageComponents: [20, 20] } });
  else if (id === 'fearless_focus') events.push({ tick: HIT, actorId: me, action: 'attack', targetIds: [other], payload: { type: 'action', damage: 40, hit: true } });
  else if (!recipe.none) {
    events.push({ tick: 1, actorId: me, action: 'cast_start', targetIds: [target], payload: { type: 'cast', skillId: id, resolvesAtTick: HIT } });
    if (id === 'blinkstrike') events.push({ tick: HIT, actorId: me, action: 'move', targetIds: [target], payload: { type: 'move', from: h.start, to: { row: 5, column: 5 }, reason: 'blinkstrike' } });
    if (id === 'violent_shot') events.push({ tick: HIT, actorId: me, action: 'move', targetIds: [target], payload: { type: 'move', from: foe.start, to: { row: 5, column: 8 }, reason: 'push' } });
    if (id === 'monster_skill_pickpocket') events.push({ tick: HIT, actorId: me, action: 'item_stolen', targetIds: [target], payload: { type: 'action', skillId: id, itemId: 'pot_hp_small' } });
    events.push({ tick: HIT, actorId: me, action: 'use_skill', targetIds: [target], payload: p });
    if (id === 'steal') events.push({ tick: HIT, actorId: me, action: 'steal', targetIds: [target], payload: { type: 'action', skillId: id, itemId: 'mat_herbs' } });
    if (recipe.proc && landed) events.push({ tick: HIT, actorId: me, action: 'status_apply', targetIds: [target], payload: { type: 'status', statusId: 'x', sourceSkillId: id } });
    for (const x of extra) if (x.id !== 'out') events.push({ tick: HIT, actorId: me, action: 'splash', targetIds: [x.id], payload: p });
  }
  // The hero vanishes: see-through for its own player (its foe goes too, and is simply gone).
  const states = id === 'rupture' ? [{ tick: 1, actor: 'foe', effects: Array.from({ length: 5 }, () => ({ type: 'bleed' })) }, { tick: HIT, actor: 'foe', effects: [] }]
    : id === 'sunder' ? [{ tick: HIT, actor: 'foe', effects: [{ type: 'sunder', expiresAtTick: 60 }] }]
    : id === 'shadow_step' ? ['hero', 'foe'].map((who) => ({ tick: HIT, actor: who, effects: [{ type: 'invisible', expiresAtTick: 60 }] })) : [];
  return { battle: make(id, actors, events, states), from: HIT * TICK - 900, to: HIT * TICK + 700 };
}
function attackBench(id: string): Bench {
  const bow = id === 'bow', ranged = !!BASIC_ATTACK_VFX[id].travel;
  const mon = id.startsWith('mon_') ? id : null;
  const h = hero(bow ? 'bow' : 'sword', ranged ? 3 : 4), foe = actor('foe', 'b', 5, ranged ? 6 : 5, mon ? { monsterId: mon, attackStyle: mon === 'mon_kwaiouaranger' ? 'bow' : 'melee' } : {});
  const [me, other] = mon ? ['foe', 'hero'] : ['hero', 'foe'];
  const hit = (tick: number, payload: object): Ev => ({ tick, actorId: me, action: 'attack', targetIds: [other], payload: { type: 'action', damage: 12, hit: true, ...payload } });
  return { battle: make(id, [h, foe], [hit(HIT, {}), hit(HIT + 2, { crit: true }), hit(HIT + 4, { hit: false, damage: 0 })]), from: HIT * TICK - 400, to: (HIT + 4) * TICK + 300 };
}
function itemBench(id: string, thrown: boolean): Bench {
  const actors = [hero('sword', 3), actor('ally', 'a', 5, 5, { look: LOOKS['staff'] }), actor('foe', 'b', 3, 7)];
  return { battle: make(`${id}${thrown}`, actors, [{ tick: HIT, actorId: 'hero', action: 'use_item', targetIds: [thrown ? 'ally' : 'hero'], payload: { type: 'action', itemId: id, healAmount: id.includes('sp') ? 0 : 70, spGain: id.includes('hp') ? 0 : 50 } }]), from: HIT * TICK - 450, to: HIT * TICK + 900 };
}
function statusBench(id: string): Bench {
  const stacks = { freeze: 3, bleed: 5, web_pack: 5, sticky_mud: 5, prowess: 5, magic_prowess: 5, necromastering: 2 }[id] ?? 1;
  const list = (n: number) => Array.from({ length: n }, () => ({ type: id, expiresAtTick: 60 }));
  const actors = [hero('sword', 4), actor('foe', 'b', 5, 6)];
  return { battle: make(id, actors, [{ tick: 14, actorId: 'foe', action: 'status_tick', targetIds: ['hero'], payload: { type: 'status', statusId: id, damage: 5 } }],
    [{ tick: 1, actor: 'hero', effects: list(1) }, { tick: 1, actor: 'foe', effects: list(stacks) }, { tick: 8, actor: 'hero', effects: list(Math.min(2, stacks)) }]), from: 2000, to: 7200 };
}
/** Fire Wall between the caster and three foes: one already at its side, one walking into it, one far off; it burns for 8 s. */
function wallBench(): Bench {
  const cells = [4, 5, 6].map((row) => ({ row, column: 4 }));
  const h = hero('staff', 3), actors = [h, actor('foe', 'b', 5, 4), actor('walker', 'b', 4, 7, { monsterId: 'mon_slime' }), actor('ally', 'a', 7, 2, { look: LOOKS['sword'] })];
  const thrown = (tick: number, id: string, row: number, from: number, to: number): Ev[] => [
    { tick, actorId: 'hero', action: 'splash', targetIds: [id], payload: { type: 'action', skillId: 'fire_wall', groundId: 0, damage: 42, hit: true } },
    { tick, actorId: 'hero', action: 'move', targetIds: [id], payload: { type: 'move', from: { row, column: from }, to: { row, column: to }, reason: 'knockback', sourceSkillId: 'fire_wall' } },
  ];
  const step = (tick: number, id: string, row: number, from: number): Ev => ({ tick, actorId: id, action: 'move', targetIds: ['hero'], payload: { type: 'move', from: { row, column: from }, to: { row, column: from - 1 }, reason: 'approach' } });
  return {
    battle: make('fire_wall', actors, [
      { tick: 1, actorId: 'hero', action: 'cast_start', targetIds: ['foe'], payload: { type: 'cast', skillId: 'fire_wall', resolvesAtTick: HIT } },
      { tick: HIT, actorId: 'hero', action: 'ground_start', payload: { type: 'ground', groundId: 0, skillId: 'fire_wall', cells, expiresAtTick: HIT + 16 } },
      { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'fire_wall', damage: 0, hit: true } },
      ...thrown(HIT, 'foe', 5, 4, 6), step(9, 'walker', 4, 7), step(11, 'walker', 4, 6), ...thrown(13, 'walker', 4, 5, 7),
      { tick: HIT + 16, actorId: 'hero', action: 'ground_end', payload: { type: 'ground', groundId: 0, skillId: 'fire_wall' } },
    ]), from: HIT * TICK - 900, to: (HIT + 16) * TICK + 300,
  };
}
/** Blizzard, held for ten seconds: a foe that stays, one that walks out of it, and one it never reaches. `cut`: the caster is stunned half-way. */
function stormBench(cut = false): Bench {
  const cells = [4, 5, 6].flatMap((row) => [5, 6, 7].map((column) => ({ row, column }))), ends = HIT + (cut ? 9 : 20);
  const h = hero('staff', 1), actors = [h, actor('foe', 'b', 5, 6, { monsterId: 'mon_rootboundbrute' }), actor('walker', 'b', 4, 7, { monsterId: 'mon_slime' }), actor('out', 'b', 7, 8, { monsterId: 'mon_slime' })];
  const events: Ev[] = [
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'blizzard', damage: 0, hit: true } },
    { tick: HIT, actorId: 'hero', action: 'ground_start', payload: { type: 'ground', groundId: 0, skillId: 'blizzard', cells, expiresAtTick: HIT + 20 } },
    { tick: HIT, actorId: 'hero', action: 'channel_start', targetIds: ['foe'], payload: { type: 'channel', skillId: 'blizzard', groundId: 0, center: { row: 5, column: 6 }, endsAtTick: HIT + 20 } },
  ];
  for (let tick = HIT + 2; tick <= ends; tick += 2) for (const id of ['foe', 'walker']) if (id === 'foe' || tick < HIT + 8) events.push({ tick, actorId: 'hero', action: 'splash', targetIds: [id], payload: { type: 'action', skillId: 'blizzard', groundId: 0, damage: 132, hit: true } });
  for (const [i, column] of [6, 5, 4].entries()) events.push({ tick: HIT + 3 + i * 3, actorId: 'walker', action: 'move', targetIds: ['hero'], payload: { type: 'move', from: { row: 4, column: column + 1 }, to: { row: 4, column }, reason: 'approach' } });
  events.push({ tick: ends, actorId: 'hero', action: 'channel_end', targetIds: ['hero'], payload: { type: 'channel', skillId: 'blizzard', groundId: 0, cause: cut ? 'stun' : 'done' } }, { tick: ends, actorId: 'hero', action: 'ground_end', payload: { type: 'ground', groundId: 0, skillId: 'blizzard' } });
  const inside = (tick: number, id: string, last: number) => [{ tick, actor: id, effects: [{ type: 'blizzard', expiresAtTick: HIT + 20 }] }, { tick: last, actor: id, effects: [] }];
  return { battle: make(`blizzard${cut}`, actors, events.sort((a, b) => a.tick - b.tick), [...inside(HIT, 'foe', ends + 1), ...inside(HIT, 'walker', HIT + 10), ...(cut ? [{ tick: ends, actor: 'hero', effects: [{ type: 'stun', expiresAtTick: ends + 6 }] }] : [])]), from: HIT * TICK - 200, to: ends * TICK + 700 };
}
/** Piercing Shot: the slow arrow, one cell a tick to the edge: through a foe beside the archer, one that steps out of its way in time, one that hides and one that walks into it. */
function arrowBench(): Bench {
  const cells = [2, 3, 4, 5, 6, 7, 8, 9].map((column) => ({ row: 5, column })), first = HIT + 1;
  const h = hero('bow', 1), slime = { monsterId: 'mon_slime' };
  const actors = [h, actor('near', 'b', 5, 3, slime), actor('gone', 'b', 5, 5, slime), actor('late', 'b', 4, 7), actor('foe', 'b', 5, 9)];
  const hit = (tick: number, id: string, damage: number): Ev => ({ tick, actorId: 'hero', action: 'splash', targetIds: [id], payload: { type: 'action', skillId: 'piercing_shot', projectileId: 0, damage, hit: true } });
  const step = (tick: number, id: string, from: { row: number; column: number }, to: { row: number; column: number }): Ev => ({ tick, actorId: id, action: 'move', targetIds: ['hero'], payload: { type: 'move', from, to, reason: 'approach' } });
  return { battle: make('piercing_shot', actors, [
    { tick: 0, actorId: 'hero', action: 'cast_start', targetIds: ['foe'], payload: { type: 'cast', skillId: 'piercing_shot', resolvesAtTick: HIT } },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'piercing_shot', damage: 0, hit: true } },
    { tick: HIT, actorId: 'hero', action: 'projectile_start', payload: { type: 'projectile', projectileId: 0, skillId: 'piercing_shot', from: h.start, cells, nextCellTick: first } },
    hit(first + 1, 'near', 62), step(first + 2, 'gone', { row: 5, column: 5 }, { row: 6, column: 5 }), step(first + 5, 'late', { row: 4, column: 7 }, { row: 5, column: 7 }), hit(first + 5, 'late', 84), hit(first + 7, 'foe', 95),
    { tick: first + 7, actorId: 'hero', action: 'projectile_end', payload: { type: 'projectile', projectileId: 0, skillId: 'piercing_shot' } },
  ]), from: HIT * TICK - 600, to: (first + 7) * TICK + 500 };
}
/** Riposte: the stance, a melee blow parried and given back, and one more that lands. */
function riposteBench(): Bench {
  const actors = [hero('sword', 4), actor('foe', 'b', 5, 5)], blow = (tick: number, payload: object): Ev => ({ tick, actorId: 'foe', action: 'attack', targetIds: ['hero'], payload: { type: 'action', ...payload } });
  return { battle: make('riposte', actors, [
    { tick: 3, actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'riposte', damage: 0, hit: true } },
    blow(HIT, { damage: 0, hit: false, parried: true }), { tick: HIT, actorId: 'hero', action: 'reflect', targetIds: ['foe'], payload: { type: 'action', skillId: 'riposte', damage: 48, damageType: 'physical', hit: true } }, blow(HIT + 3, { damage: 21, hit: true }),
  ], [{ tick: 3, actor: 'hero', effects: [{ type: 'riposte', expiresAtTick: 17 }] }, { tick: HIT, actor: 'hero', effects: [] }]), from: 3 * TICK - 100, to: (HIT + 3) * TICK + 300 };
}
/** Execute on a foe with too much HP left: the cut and nothing else. */
function wastedBench(): Bench {
  const actors = [hero('sword', 4), actor('foe', 'b', 5, 5)];
  return { battle: make('execute-wasted', actors, [
    { tick: 0, actorId: 'hero', action: 'cast_start', targetIds: ['foe'], payload: { type: 'cast', skillId: 'execute', resolvesAtTick: HIT } },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'execute', damage: 0, hit: false, reason: 'too_healthy' } },
  ]), from: HIT * TICK - 600, to: HIT * TICK + 900 };
}
/** Whirlwind: three turns, three blows on whoever is around; an arrow that does nothing half-way. `cut`: stunned before the third. */
function whirlwindBench(cut = false): Bench {
  const cells = [4, 5, 6].flatMap((row) => [3, 4, 5].map((column) => ({ row, column }))), ends = HIT + (cut ? 9 : 12);
  const actors = [hero('greatsword', 4), actor('foe', 'b', 5, 5), actor('near', 'b', 4, 3, { monsterId: 'mon_slime' }), actor('far', 'b', 5, 8, { kind: 'character', look: LOOKS['bow'], attackStyle: 'bow', monsterId: null })];
  const spin = { type: 'channel', skillId: 'whirlwind', groundId: 0 };
  return { battle: make(`whirlwind${cut}`, actors, [
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'whirlwind', damage: 0, hit: true } },
    { tick: HIT, actorId: 'hero', action: 'ground_start', payload: { type: 'ground', groundId: 0, skillId: 'whirlwind', cells, expiresAtTick: HIT + 12 } },
    { tick: HIT, actorId: 'hero', action: 'channel_start', targetIds: ['foe'], payload: { ...spin, center: { row: 5, column: 4 }, endsAtTick: HIT + 12 } as any },
    ...[4, 8, 12].filter((t) => HIT + t <= ends).flatMap((t) => ['foe', 'near'].map((id): Ev => ({ tick: HIT + t, actorId: 'hero', action: 'splash', targetIds: [id], payload: { type: 'action', skillId: 'whirlwind', groundId: 0, damage: 51, hit: true } }))),
    { tick: HIT + 6, actorId: 'far', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'violent_shot', damage: 0, hit: true, immune: true, reason: 'no_effect' } },
    { tick: ends, actorId: 'hero', action: 'channel_end', targetIds: ['hero'], payload: { ...spin, cause: cut ? 'stun' : 'done' } as any }, { tick: ends, actorId: 'hero', action: 'ground_end', payload: { type: 'ground', groundId: 0, skillId: 'whirlwind' } },
  ], [{ tick: HIT, actor: 'hero', effects: [{ type: 'whirlwind', expiresAtTick: HIT + 13 }] }, { tick: ends, actor: 'hero', effects: cut ? [{ type: 'stun', expiresAtTick: ends + 4 }] : [] }]), from: HIT * TICK - 200, to: ends * TICK + 1100 };
}
/** Earthbreaker: every foe around it, stunned. */
function earthbreakerBench(): Bench {
  const actors = [hero('greatsword', 4), actor('foe', 'b', 5, 5), actor('near', 'b', 6, 3, { monsterId: 'mon_slime' }), actor('out', 'b', 5, 7, { monsterId: 'mon_slime' })];
  return { battle: make('earthbreaker', actors, [
    { tick: HIT - 2, actorId: 'hero', action: 'cast_start', targetIds: ['foe'], payload: { type: 'cast', skillId: 'earthbreaker', resolvesAtTick: HIT } },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'earthbreaker', damage: 38, hit: true } },
    { tick: HIT, actorId: 'hero', action: 'splash', targetIds: ['near'], payload: { type: 'action', skillId: 'earthbreaker', damage: 37, hit: true } },
  ], ['foe', 'near'].map((who) => ({ tick: HIT, actor: who, effects: [{ type: 'stun', expiresAtTick: HIT + 6 }] }))), from: (HIT - 2) * TICK, to: HIT * TICK + 1300 };
}
/** Last Stand: the blow that should kill, two more that do nothing, and the end of it. */
function lastStandBench(): Bench {
  const blow = (tick: number): Ev => ({ tick, actorId: 'foe', action: 'attack', targetIds: ['hero'], payload: { type: 'action', damage: 90, hit: true } });
  return { battle: make('last_stand', [hero('greatsword', 4), actor('foe', 'b', 5, 5)], [
    { tick: HIT, actorId: 'hero', action: 'status_apply', targetIds: ['hero'], payload: { type: 'status', statusId: 'last_stand', sourceSkillId: 'last_stand' } }, blow(HIT), blow(HIT + 3), blow(HIT + 6),
    { tick: HIT + 10, actorId: 'hero', action: 'status_expire', targetIds: ['hero'], payload: { type: 'status', statusId: 'last_stand' } },
  ], [{ tick: HIT, actor: 'hero', effects: [{ type: 'last_stand', expiresAtTick: HIT + 10 }] }, { tick: HIT + 10, actor: 'hero', effects: [] }]), from: HIT * TICK - 200, to: (HIT + 10) * TICK + 600 };
}
/** Reaper: the kill, and the life it gives back. */
function reaperBench(): Bench {
  return { battle: make('reaper', [hero('greatsword', 4), actor('foe', 'b', 5, 5)], [
    { tick: HIT - 3, actorId: 'hero', action: 'cast_start', targetIds: ['foe'], payload: { type: 'cast', skillId: 'reaper', resolvesAtTick: HIT } },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'reaper', damage: 98, hit: true } }, { tick: HIT, actorId: 'foe', action: 'ko', targetIds: ['foe'], payload: { type: 'lifecycle', reason: 'damage' } },
    { tick: HIT, actorId: 'hero', action: 'lifesteal', targetIds: ['foe'], payload: { type: 'action', skillId: 'reaper', healAmount: 15 } },
  ]), from: (HIT - 3) * TICK + 300, to: HIT * TICK + 1500 };
}
/** Provoke: two foes around the shield turn on it, and one farther away goes on with its friend. */
function provokeBench(): Bench {
  const actors = [hero('sword', 4), actor('ally', 'a', 7, 2, { look: LOOKS['staff'] }), actor('foe', 'b', 5, 5), actor('near', 'b', 4, 3, { monsterId: 'mon_slime' }), actor('out', 'b', 7, 4, { monsterId: 'mon_slime' })];
  const aims = (tick: number, id: string, at: string): Ev => ({ tick, actorId: id, action: 'target', targetIds: [at], payload: { type: 'target' } });
  return { battle: make('provoke', actors, [
    ...['foe', 'near', 'out'].map((id) => aims(1, id, 'ally')), aims(HIT + 1, 'foe', 'hero'), aims(HIT + 1, 'near', 'hero'),
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'provoke', damage: 0, hit: true } },
  ], [{ tick: HIT, actor: 'hero', effects: [{ type: 'provoke', expiresAtTick: HIT + 16 }] }, ...['foe', 'near'].map((id) => ({ tick: HIT, actor: id, effects: [{ type: 'provoked', expiresAtTick: HIT + 16 }] }))]), from: HIT * TICK - 200, to: HIT * TICK + 1700 };
}
/** Guardian Link: cast on the ally in front, who then takes two blows; the guard takes its part of each. */
function guardianLinkBench(): Bench {
  const actors = [hero('sword', 3), actor('ally', 'a', 4, 5, { look: LOOKS['staff'] }), actor('foe', 'b', 4, 6)];
  const blow = (tick: number): Ev[] => [{ tick, actorId: 'foe', action: 'attack', targetIds: ['ally'], payload: { type: 'action', damage: 50, shared: 20, hit: true } }, { tick, actorId: 'ally', action: 'damage_shared', targetIds: ['hero'], payload: { type: 'action', skillId: 'guardian_link', damage: 20, damageType: 'pure', hit: true } }];
  return { battle: make('guardian_link', actors, [
    { tick: HIT - 2, actorId: 'hero', action: 'cast_start', targetIds: ['ally'], payload: { type: 'cast', skillId: 'guardian_link', resolvesAtTick: HIT } },
    { tick: HIT, actorId: 'hero', action: 'status_apply', targetIds: ['ally'], payload: { type: 'status', statusId: 'guarded', sourceSkillId: 'guardian_link' } },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['ally'], payload: { type: 'action', skillId: 'guardian_link', damage: 0, hit: true } }, ...blow(HIT + 3), ...blow(HIT + 6),
  ], [{ tick: HIT, actor: 'ally', effects: [{ type: 'guarded', expiresAtTick: HIT + 120 }] }]), from: (HIT - 2) * TICK, to: (HIT + 6) * TICK + 900 };
}
/** Bulwark: planted, and a push that does nothing. */
function bulwarkBench(): Bench {
  const actors = [hero('sword', 4), actor('foe', 'b', 5, 7, { kind: 'character', look: LOOKS['bow'], attackStyle: 'bow', monsterId: null })];
  return { battle: make('bulwark', actors, [
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'bulwark', damage: 0, hit: true } },
    { tick: HIT + 3, actorId: 'foe', action: 'immune', targetIds: ['hero'], payload: { type: 'immune', effect: 'push', sourceSkillId: 'violent_shot' } }, { tick: HIT + 3, actorId: 'foe', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'violent_shot', damage: 25, hit: true } },
  ], [{ tick: HIT, actor: 'hero', effects: [{ type: 'bulwark', expiresAtTick: HIT + 8 }] }, { tick: HIT + 8, actor: 'hero', effects: [] }]), from: HIT * TICK - 100, to: (HIT + 3) * TICK + 900 };
}
/** Shield Charge: six cells, slantwise. */
function chargeBench(): Bench {
  const from = { row: 7, column: 1 }, to = { row: 5, column: 7 };
  const actors = [actor('hero', 'a', from.row, from.column, { look: LOOKS['sword'], attackStyle: 'melee' }), actor('foe', 'b', 5, 8)];
  return { battle: make('shield_charge', actors, [
    { tick: 1, actorId: 'hero', action: 'target', targetIds: ['foe'], payload: { type: 'target' } },
    { tick: HIT, actorId: 'hero', action: 'move', targetIds: ['foe'], payload: { type: 'move', from, to, reason: 'charge', sourceSkillId: 'shield_charge' } },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'shield_charge', damage: 64, hit: true } },
  ]), from: HIT * TICK - 520, to: HIT * TICK + 600 };
}
/** Shield Throw: out, a stun that cuts a cast, and back; the hand is empty meanwhile. */
function shieldThrowBench(): Bench {
  const actors = [hero('sword', 2), actor('foe', 'b', 5, 7, { kind: 'character', look: LOOKS['staff'], monsterId: null })];
  return { battle: make('shield_throw', actors, [
    { tick: HIT - 2, actorId: 'hero', action: 'cast_start', targetIds: ['foe'], payload: { type: 'cast', skillId: 'shield_throw', resolvesAtTick: HIT } }, { tick: HIT - 3, actorId: 'foe', action: 'cast_start', targetIds: ['hero'], payload: { type: 'cast', skillId: 'fire_ball', resolvesAtTick: HIT + 4 } },
    { tick: HIT, actorId: 'foe', action: 'cast_interrupted', targetIds: ['foe'], payload: { type: 'cast_interrupted', skillId: 'fire_ball', cause: 'stun' } as any },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'shield_throw', damage: 58, hit: true } },
  ], [{ tick: HIT, actor: 'foe', effects: [{ type: 'stun', expiresAtTick: HIT + 1 }] }, { tick: HIT + 1, actor: 'foe', effects: [] }]), from: HIT * TICK - 600, to: HIT * TICK + 700 };
}
/** Null Rune on an ally: a Burn goes out, and a Fire Ball does nothing. */
function nullRuneBench(): Bench {
  const actors = [hero('sword', 2), actor('ally', 'a', 5, 4, { look: LOOKS['staff'] }), actor('foe', 'b', 5, 7, { kind: 'character', look: LOOKS['staff'], monsterId: null })];
  return { battle: make('null_rune', actors, [
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['ally'], payload: { type: 'action', skillId: 'null_rune', damage: 0, hit: true } },
    { tick: HIT + 1, actorId: 'foe', action: 'cast_start', targetIds: ['ally'], payload: { type: 'cast', skillId: 'fire_ball', resolvesAtTick: HIT + 3 } }, { tick: HIT + 3, actorId: 'foe', action: 'use_skill', targetIds: ['ally'], payload: { type: 'action', skillId: 'fire_ball', damage: 0, hit: true, immune: true } },
  ], [{ tick: 1, actor: 'ally', effects: [{ type: 'burn', expiresAtTick: 40 }] }, { tick: HIT, actor: 'ally', effects: [{ type: 'null_rune', expiresAtTick: HIT + 16 }] }]), from: HIT * TICK - 200, to: (HIT + 3) * TICK + 700 };
}
/** Elemental Infusion: the four elements one after the other, each with a blow. */
function infusionBench(): Bench {
  const actors = [hero('sword', 4), actor('foe', 'b', 5, 5)];
  const at = (i: number) => HIT + i * 3;
  return { battle: make('elemental_infusion', actors, ['fire', 'water', 'earth', 'wind'].flatMap((_, i): Ev[] => [
    { tick: at(i), actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'elemental_infusion', damage: 0, hit: true } }, { tick: at(i) + 2, actorId: 'hero', action: 'attack', targetIds: ['foe'], payload: { type: 'action', damage: 20, hit: true } },
  ]), ['fire', 'water', 'earth', 'wind'].map((element, i) => ({ tick: at(i), actor: 'hero', effects: [{ type: 'infused', element, expiresAtTick: 200 }] }))), from: HIT * TICK - 100, to: at(4) * TICK };
}
/** Overload, the Fire Ball it was for, and the heat after it. */
function overloadBench(): Bench {
  const actors = [actor('hero', 'a', 5, 3, { look: LOOKS['staff'] }), actor('foe', 'b', 5, 7)];
  return { battle: make('overload', actors, [
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'overload', damage: 0, hit: true } },
    { tick: HIT + 1, actorId: 'hero', action: 'cast_start', targetIds: ['foe'], payload: { type: 'cast', skillId: 'fire_ball', resolvesAtTick: HIT + 4 } }, { tick: HIT + 4, actorId: 'hero', action: 'use_skill', targetIds: ['foe'], payload: { type: 'action', skillId: 'fire_ball', damage: 90, hit: true } },
  ], [{ tick: HIT, actor: 'hero', effects: [{ type: 'overload', expiresAtTick: HIT + 20 }] }, { tick: HIT + 4, actor: 'hero', effects: [{ type: 'overheated', expiresAtTick: HIT + 12 }] }]), from: HIT * TICK - 100, to: (HIT + 8) * TICK };
}
/** Rally: a foe falls, and the party goes faster. */
function rallyBench(): Bench {
  const actors = [hero('sword', 4), actor('ally', 'a', 6, 3, { look: LOOKS['staff'] }), actor('friend', 'a', 3, 3, { look: LOOKS['rod'] }), actor('foe', 'b', 5, 5)], mine = ['hero', 'ally', 'friend'];
  return { battle: make('rally', actors, [
    { tick: HIT, actorId: 'hero', action: 'attack', targetIds: ['foe'], payload: { type: 'action', damage: 40, hit: true } }, { tick: HIT, actorId: 'foe', action: 'ko', targetIds: ['foe'], payload: { type: 'lifecycle', reason: 'damage' } },
    ...mine.map((who): Ev => ({ tick: HIT, actorId: 'hero', action: 'status_apply', targetIds: [who], payload: { type: 'status', statusId: 'rally', sourceSkillId: 'rally' } })),
  ], mine.map((who) => ({ tick: HIT, actor: who, effects: [{ type: 'rally', expiresAtTick: HIT + 30 }] }))), from: HIT * TICK - 200, to: HIT * TICK + 1500 };
}
/** Concentration: the whole party, and a foe that was hiding beside the archer. */
function concentrationBench(): Bench {
  const actors = [hero('bow', 4), actor('ally', 'a', 6, 3, { look: LOOKS['staff'] }), actor('friend', 'a', 3, 3, { look: LOOKS['sword'] }), actor('foe', 'b', 5, 7)];
  const mine = ['hero', 'ally', 'friend'];
  return { battle: make('concentration', actors, [
    { tick: 2, actorId: 'hero', action: 'cast_start', targetIds: ['hero'], payload: { type: 'cast', skillId: 'concentration', resolvesAtTick: HIT } },
    ...mine.map((who): Ev => ({ tick: HIT, actorId: 'hero', action: 'status_apply', targetIds: [who], payload: { type: 'status', statusId: 'concentrated', sourceSkillId: 'concentration' } })),
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'concentration', damage: 0, hit: true } },
  ], mine.map((who) => ({ tick: HIT, actor: who, effects: [{ type: 'concentrated', expiresAtTick: 600 }] }))), from: HIT * TICK - 900, to: HIT * TICK + 1500 };
}
/** Blink: from beside the foe to the far corner, at once. */
function blinkBench(): Bench {
  const h = hero('staff', 4);
  return { battle: make('blink', [h, actor('foe', 'b', 5, 5)], [
    { tick: HIT, actorId: 'hero', action: 'move', targetIds: ['hero'], payload: { type: 'move', from: h.start, to: { row: 7, column: 1 }, reason: 'blink' } },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'blink', damage: 0, hit: true } },
  ]), from: HIT * TICK - 200, to: HIT * TICK + 700 };
}
/** Frost Heart: shut in, hit twice for nothing, and out. */
function frostHeartBench(): Bench {
  const blow = (tick: number): Ev => ({ tick, actorId: 'foe', action: 'attack', targetIds: ['hero'], payload: { type: 'action', damage: 0, hit: true, immune: true } });
  return { battle: make('frost_heart', [hero('staff', 4), actor('foe', 'b', 5, 5)], [
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'frost_heart', damage: 0, hit: true } }, blow(9), blow(12),
    { tick: HIT + 8, actorId: 'hero', action: 'status_expire', targetIds: ['hero'], payload: { type: 'status', statusId: 'frost_heart' } },
  ], [{ tick: HIT, actor: 'hero', effects: [{ type: 'frost_heart', expiresAtTick: HIT + 8 }] }, { tick: HIT + 8, actor: 'hero', effects: [] }]), from: HIT * TICK - 200, to: (HIT + 8) * TICK + 500 };
}
/** Necromastery: a friend's blow takes the first foe down and the second falls to the keeper: two souls, then Dispel. */
function necromasteryBench(): Bench {
  const souls = (n: number) => Array.from({ length: n }, () => ({ type: 'necromastering' }));
  const kept = (tick: number, by: string, foe: string): Ev[] => [
    { tick, actorId: by, action: 'attack', targetIds: [foe], payload: { type: 'action', damage: 60, hit: true } }, { tick, actorId: foe, action: 'ko' },
    { tick, actorId: 'hero', action: 'use_skill', targetIds: [foe], payload: { type: 'action', skillId: 'necromastery', damage: 0, hit: true, reaction: true } },
  ];
  return { battle: make('necromastery', [hero('rod', 3), actor('ally', 'a', 4, 5, { look: LOOKS['sword'] }), actor('one', 'b', 4, 6, { monsterId: 'mon_slime' }), actor('two', 'b', 5, 4, { monsterId: 'mon_direwolf' })],
    [...kept(HIT, 'ally', 'one'), ...kept(HIT + 6, 'hero', 'two'), { tick: HIT + 14, actorId: 'hero', action: 'status_expire', targetIds: ['hero'], payload: { type: 'status', statusId: 'necromastering' } }],
    [{ tick: HIT, actor: 'hero', effects: souls(1) }, { tick: HIT + 6, actor: 'hero', effects: souls(2) }, { tick: HIT + 14, actor: 'hero', effects: [] }]), from: HIT * TICK - 300, to: (HIT + 14) * TICK + 700 };
}
/** The rod raises a servant from a soul; it fights, then falls. */
function servantBench(monsterId: string): Bench {
  const servant = actor('servant', 'a', 4, 3, { kind: 'monster', monsterId, look: null, servantOf: 'hero', joinsAtMs: START + HIT * TICK });
  const swing = (tick: number, who: string, at: string): Ev => ({ tick, actorId: who, action: 'attack', targetIds: [at], payload: { type: 'action', damage: 9, hit: true } });
  return { battle: make(`servant-${monsterId}`, [hero('rod', 3), actor('foe', 'b', 4, 4, { monsterId }), servant], [
    { tick: 0, actorId: 'hero', action: 'cast_start', targetIds: ['hero'], payload: { type: 'cast', skillId: 'necromancer', resolvesAtTick: HIT } },
    { tick: HIT, actorId: 'hero', action: 'use_skill', targetIds: ['hero'], payload: { type: 'action', skillId: 'necromancer', damage: 0, hit: true } },
    { tick: HIT, actorId: 'servant', action: 'servant_join', targetIds: ['hero'], payload: { type: 'servant', monsterId, name: monsterId, maxHp: 100, maxSp: 100, moveSpeed: 100 } },
    swing(HIT + 6, 'servant', 'foe'), swing(HIT + 9, 'foe', 'servant'), { tick: HIT + 10, actorId: 'servant', action: 'ko' },
  ], [{ tick: 0, actor: 'hero', effects: [{ type: 'necromastering' }, { type: 'necromastering' }] }, { tick: HIT, actor: 'hero', effects: [{ type: 'necromastering' }, { type: 'servant', monsterId }] }]), from: 1000, to: (HIT + 14) * TICK };
}
/** Each species twice: the servant in front, the wild one behind it (the eyes are placed by hand, servant-look.ts). */
function servantsBench(ids: string[]): Bench {
  const pair = (id: string, i: number) => [actor(`servant-${id}`, 'a', 6, i * 2 + 3, { kind: 'monster', monsterId: id, look: null, servantOf: 'hero' }), actor(id, 'b', 3, i * 2 + 3, { monsterId: id })];
  return { battle: make(`servants-${ids[0]}`, ids.flatMap(pair), []), from: 600, to: 2600, focusId: `servant-${ids[1] ?? ids[0]}`, yawDeg: 35 };
}
/** Five against ten, everyone busy: the crowd the limits were made for. */
function crowdBench(): Bench {
  const weapons = ['sword', 'greatsword', 'bow', 'staff', 'rod'];
  const kinds = ['mon_direwolf', 'mon_slime', 'mon_giantspider', 'mon_wraith', 'mon_rootboundbrute', 'mon_duneraider', 'mon_venomviper', 'mon_slime', 'mon_moonleafarcanist', 'mon_direwolf'];
  const actors = [...weapons.map((w, i) => actor(`c${i}`, 'a', 2 + i, i < 2 ? 4 : 2, { look: LOOKS[w], attackStyle: w === 'bow' ? 'bow' : 'melee' })), ...kinds.map((m, i) => actor(`m${i}`, 'b', i % 10, i % 3 === 0 ? 5 : 7, { monsterId: m }))];
  const events: Ev[] = [];
  const skills = ['execute', 'earthbreaker', 'arrow_rain', 'fire_blast', 'life_blow'];
  for (let tick = 1; tick < 40; tick++) actors.forEach((a, i) => {
    const foe = a.team === 'a' ? `m${(tick + i) % 10}` : `c${(tick + i) % 5}`;
    if ((tick + i) % 6 === 0) {
      const skillId = a.team === 'a' ? skills[i] : ['monster_skill_massive_damage', 'monster_skill_ice_bolt', 'monster_skill_poison_sting'][i % 3];
      events.push({ tick: Math.max(0, tick - 4), actorId: a.id, action: 'cast_start', targetIds: [foe], payload: { type: 'cast', skillId, resolvesAtTick: tick } }, { tick, actorId: a.id, action: 'use_skill', targetIds: [foe], payload: { type: 'action', skillId, damage: 30, hit: true } });
    } else if ((tick + i) % 3 === 0) events.push({ tick, actorId: a.id, action: 'attack', targetIds: [foe], payload: { type: 'action', damage: 9, hit: tick % 5 !== 0, crit: tick % 7 === 0 } });
  });
  const ids = ['bleed', 'burn', 'poison', 'web_pack', 'magic_barrier', 'prowess', 'haste_shot', 'disarm', 'freeze', 'rage'];
  return { battle: make('crowd', actors, events, actors.map((a, i) => ({ tick: 0, actor: a.id, effects: [0, 1, 2].map((k) => ({ type: ids[(i + k * 3) % ids.length] })) }))), from: 8000, to: 11000 };
}
/** Tournament sudden death: a bomb from the stands lands between two fighters, blinks for 3 s and blows up on both. */
function bombBench(): Bench {
  const cell = { row: 5, column: 5 };
  const actors = [hero('sword', 4), actor('foe', 'b', 4, 6), actor('out', 'b', 2, 8)];
  const blow = (who: string): Ev => ({ tick: 8, actorId: who, action: 'tournament_bomb_explode', targetIds: [who], payload: { type: 'action', bombId: 0, cell, damage: 350, damageType: 'pure' } });
  return {
    battle: make('bomb', actors, [{ tick: 2, actorId: 'stadium', action: 'tournament_bomb_land', targetIds: [], payload: { type: 'action', bombId: 0, cell, explodesAtTick: 8 } }, blow('hero'), blow('foe')]),
    from: 2 * TICK - 800, to: 8 * TICK + 900,
  };
}
const benches: Record<string, () => Bench> = { crowd: crowdBench, 'crowd-still': () => { const bench = crowdBench(); return { ...bench, battle: make('crowd-still', bench.battle.actors as any, []) }; }, 'event:tournament_bomb': bombBench };
for (const id of Object.keys(BASIC_ATTACK_VFX)) benches[`attack:${id}`] = () => attackBench(id);
for (const id of Object.keys(SKILL_VFX)) if (id !== 'brutality' && id !== 'stored_essence') benches[`skill:${id}`] = () => skillBench(id);
Object.assign(benches, { 'skill:fire_wall': wallBench, 'skill:necromastery': necromasteryBench, 'skill:necromancer': () => servantBench('mon_direwolf'), 'skill:blink': blinkBench, 'skill:piercing_shot': arrowBench, 'skill:concentration': concentrationBench, 'skill:riposte': riposteBench, 'skill:execute:wasted': wastedBench, 'skill:rally': rallyBench, 'skill:frost_heart': frostHeartBench, 'skill:blizzard': stormBench, 'skill:blizzard:cut': () => stormBench(true), 'skill:whirlwind': whirlwindBench, 'skill:whirlwind:cut': () => whirlwindBench(true), 'skill:earthbreaker': earthbreakerBench, 'skill:last_stand': lastStandBench, 'skill:reaper': reaperBench, 'skill:provoke': provokeBench, 'skill:guardian_link': guardianLinkBench, 'skill:bulwark': bulwarkBench, 'skill:shield_charge': chargeBench, 'skill:shield_throw': shieldThrowBench, 'skill:null_rune': nullRuneBench, 'skill:elemental_infusion': infusionBench, 'skill:overload': overloadBench });
benches['skill:monster_skill_moonhush:resisted'] = () => skillBench('monster_skill_moonhush', false);
for (const [id, r] of Object.entries(ITEM_VFX)) if (!r.none) { benches[`item:${id}`] = () => itemBench(id, false); benches[`throw:${id}`] = () => itemBench(id, true); }
for (const id of Object.keys(STATUS_VFX)) benches[`status:${id}`] = () => statusBench(id);

benches['status:servant'] = () => ({ ...servantBench('mon_slime'), from: (HIT + 9) * TICK, to: (HIT + 16) * TICK });
for (let i = 0; i < monsters.length; i += 3) benches[`servants:${monsters.slice(i, i + 3).map((m) => m.id.replace('mon_', '')).join('+')}`] = () => servantsBench(monsters.slice(i, i + 3).map((m) => m.id));

/** What only has a sound (an essence found, Dona Zefa): heard over a hero standing still. */
for (const id of Object.keys(MOMENT_SOUNDS)) benches[`moment:${id}`] = () => ({ battle: make(`moment-${id}`, [hero('sword', 4)], []), from: 0, to: 2200 });
/** The filters of the page: each weapon, monsters and essences by their skills, and the rest by kind. */
const trees = skillTreesJson as any;
const skillGroup = new Map<string, string>([...Object.entries(trees.trees), ['monsters', trees.monsterSkills], ['essences', trees.essenceSkills]].flatMap(([group, list]) => (list as any[]).map((skill): [string, string] => [skill.id, group as string])));
const groupOf = (name: string): string => { const [kind, id] = name.split(':'); return kind === 'skill' ? skillGroup.get(id) ?? 'other skills' : { status: 'statuses', moment: 'moments', item: 'items', throw: 'items', attack: 'basic attacks' }[kind] ?? 'other'; };
/** The sounds declared for an effect, as the page shows them. */
const layersOf = (name: string): SoundLayer[] => { const [kind, id] = name.split(':'); return (({ skill: SKILL_SOUNDS, status: STATUS_SOUNDS, moment: MOMENT_SOUNDS } as Record<string, Record<string, SoundLayer[]>>)[kind] ?? {})[id] ?? []; };

let runtime: ArenaRuntimeHandle | null = null;
let audio: GameAudioService | null = null;
let clock = START, current: Bench | null = null, loaded = '', zoom = 0;
async function show(name: string, region = 'green_grounds'): Promise<Bench> {
  const bench = benches[name]();
  runtime ??= await createArenaRuntime(document.getElementById('host')!, { assetBase: '/assets/character/', catalogUrl: '/data/appearance_catalog.json', onContextLost: () => undefined });
  // Same actor ids, other looks: drop the old views first.
  runtime.setSource((now) => ({ scene: { ...arenaScene({ nowMs: now, current: bench.battle, previous: null, next: null, nextStartAtMs: null, party: [], selfId: 'hero', gatherAtMs: null }), frame: { actors: [], feedback: [], vfx: [], wiped: false, ended: false } }, visuals: new Map(), region: region as any }));
  runtime.renderOnce(START);
  const visuals = new Map<string, ArenaActorVisual>(bench.battle.actors.map((a) => [a.id, { id: a.id, team: a.team, kind: a.kind, name: a.name, look: a.look, monsterId: a.monsterId, servantOf: a.servantOf }]));
  runtime.setSource((now) => ({ scene: arenaScene({ nowMs: now, current: bench.battle, previous: null, next: null, nextStartAtMs: null, party: [], selfId: 'hero', gatherAtMs: null }), visuals, region: region as any }));
  runtime.setView({ focusId: bench.focusId ?? bench.battle.actors[0].id, selfId: 'hero', zoom, yawDeg: bench.yawDeg ?? 0, pitchDeg: 12 });
  current = bench; loaded = name;
  return bench;
}
Object.assign(window as any, {
  benchNames: Object.keys(benches),
  benchShow: async (name: string, region?: string) => { const b = await show(name, region); for (let i = 0; i < 25 || (i < 300 && !runtime!.sceneryReady((region ?? 'green_grounds') as any)); i++) { runtime!.renderOnce(START + b.from); await new Promise((r) => setTimeout(r, 60)); } return { from: b.from, to: b.to }; },
  benchAt: (ms: number) => { clock = START + ms; runtime!.renderOnce(clock); return (runtime as any).vfx.count(); },
  benchTime: (frames: number) => { const b = current!; const t0 = performance.now(); let most = 0; for (let i = 0; i < frames; i++) { runtime!.renderOnce(START + b.from + ((b.to - b.from) * i) / frames); most = Math.max(most, (runtime as any).vfx.count()); } return { ms: (performance.now() - t0) / frames, most }; },
  benchZoom: (z: number) => { zoom = z; },
  benchVolume: (volume: number) => { audio ??= new GameAudioService(); audio.setVolume(volume); },
  benchInfo: (name: string) => ({ group: groupOf(name), sounds: layersOf(name).map((layer) => layer.sound) }),
  /**
   * Interactive page: loops the chosen effect. With `sound`, the game's own audio service hears the battle's events as they
   * happen (the tournament's way in, which needs no character), so what plays here is what plays in the game.
   */
  benchPlay: async (name: string, speed: () => number, sound: () => boolean = () => false) => {
    await show(name);
    const bench = current!, [kind] = name.split(':');
    audio ??= new GameAudioService();
    let at = bench.from, last = performance.now(), round = 0, heard = bench.from - 1;
    const restart = () => { audio!.setTournamentEffectsActive(false); audio!.setTournamentEffectsActive(true); round++; at = bench.from; heard = bench.from - 1; if (sound() && (kind === 'status' || kind === 'moment')) audio!.preview(layersOf(name)); };
    restart();
    const loop = () => {
      if (loaded !== name) return; // The next effect's restart has already silenced this one.
      const n = performance.now(); at += (n - last) * speed(); last = n;
      if (sound() && kind !== 'status') {
        const battle = { ...bench.battle, id: `${bench.battle.id}#${round}` };
        for (const event of bench.battle.events) if (event.tick * TICK > heard && event.tick * TICK <= at) audio!.playTournamentEvent(event as any, [bench.battle.actors.find((a) => a.id === event.actorId)?.look?.mainHandType ?? ''], battle.id);
        audio!.syncTournamentLoops(battle as any, START + at);
      }
      heard = at;
      // Only now: on a slow machine one frame may pass over the whole effect.
      if (at > bench.to + 900) restart();
      runtime!.renderOnce(START + at); requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },
});
(window as any).benchReady = true;
