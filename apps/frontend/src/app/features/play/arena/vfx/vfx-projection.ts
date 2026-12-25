/**
 * Battle log → the visual effects alive at `now`. Pure, like the rest of the arena projection:
 * every cue (what, from whom, to whom, from when to when) is worked out once per battle, so
 * opening the arena mid-fight shows the right thing. The log is known ahead, so what flies is
 * launched early and lands exactly on the event that deals the damage.
 */
import type { ArenaBattle, ArenaCell, ArenaEvent } from '../arena.types';
import { ARENA_CELL_M } from '../arena-camera';
import { chargeRunAt } from '../arena-positions';
import { STAND_X } from '../stadium/stadium-layout';
import {
  ABSORB_VFX, BOTTLE_BREAK, BOTTLE_DRINK, BOTTLE_TRAVEL, FIZZLE_VFX, LIGHTNING_VFX, PARRY_VFX, REFLECT_VFX, RIPOSTE_VFX, SKILL_VFX, STATUS_VFX, STOLEN_TRAVEL,
  TOURNAMENT_BOMB_BLAST, TOURNAMENT_BOMB_FUSE, TOURNAMENT_BOMB_LAND, TOURNAMENT_BOMB_THROW,
  VFX_DRINK_MS, VFX_IMPACT_MS, VFX_TRAVEL_MS, VFX_WARN_MS, basicAttackVfx, itemVfx, skillVfx, statusVfx,
  type VfxColor, type VfxPiece, type VfxRecipe, type VfxSocket, type VfxTravel,
} from './vfx-recipes';

/** Where an effect starts or ends: an actor (followed as it moves), or a fixed cell of the engine's grid. */
export interface VfxAnchor { actorId: string | null; cell: ArenaCell | null }
interface CueBase {
  key: string; startMs: number; endMs: number; from: VfxAnchor; to: VfxAnchor; seed: number; color: VfxColor;
}
export type VfxCue = CueBase & (
  | { type: 'piece'; piece: VfxPiece; socket: VfxSocket; casting: boolean }
  /** `power` 0..1: white point on the arrow tip (Fearless Focus). `miss`: flies past the target. */
  | { type: 'travel'; travel: VfxTravel; hitMs: number; miss: boolean; power: number; /** Who threw it, on its way back too. */ by: string | null }
  /** Cells about to be hit. */
  | { type: 'warn'; cells: ArenaCell[] }
);

/** A held skill someone else ended. The caster's death and its last second are not interruptions. */
export const channelInterrupted = (e: { action: string; payload?: ArenaEvent['payload'] }): boolean => e.action === 'channel_end' && ['stun', 'silence', 'displaced'].includes(String(e.payload?.['cause']));

const GRID = 10;
const BUCKET_MS = 500;
interface VfxIndex { startAtMs: number; buckets: Map<number, VfxCue[]> }
const indices = new WeakMap<ArenaBattle, VfxIndex>();

/** Every effect on screen at `now`, in log order. */
export function vfxAt(battle: ArenaBattle, nowMs: number): VfxCue[] {
  const index = indexOf(battle);
  const bucket = index.buckets.get(Math.floor((nowMs - index.startAtMs) / BUCKET_MS));
  return bucket ? bucket.filter((c) => c.startMs <= nowMs && nowMs < c.endMs) : [];
}

/** How long before its hit this actor's basic attack leaves the hand (0: melee). */
export function basicAttackLeadMs(actor: { attackStyle: 'melee' | 'bow'; monsterId: string | null }): number {
  const travel = basicAttackVfx(actor).travel;
  return travel ? travel.ms ?? VFX_TRAVEL_MS : 0;
}

/** The cells of the engine's grid within `radius` of `center` (an area skill's reach). */
export function areaCells(center: ArenaCell, radius: number): ArenaCell[] {
  const out: ArenaCell[] = [];
  for (let row = center.row - radius; row <= center.row + radius; row++) for (let column = center.column - radius; column <= center.column + radius; column++) {
    if (row >= 0 && row < GRID && column >= 0 && column < GRID) out.push({ row, column });
  }
  return out;
}

/** A stable number for a text: the only source of variety (never Math.random). */
export function vfxSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** A bomb is thrown from a few rows up the stand nearest its cell, level with it (in grid columns, beyond the grid). */
const THROWER_X_M = STAND_X + 2.5;
/** Deliberately off the grid and fractional: cell anchors are only turned into metres (cellToWorld is linear). */
function standCell(cell: ArenaCell): ArenaCell {
  const side = cell.column < GRID / 2 ? -1 : 1;
  return { row: cell.row, column: (GRID - 1) / 2 + (side * THROWER_X_M) / ARENA_CELL_M };
}

/** A bomb's light blinks from 2 Hz this long before it blows to 12 Hz when it does. */
const BLINK_MS = 3000, BLINK_FROM_HZ = 2, BLINK_TO_HZ = 12;
/**
 * How lit a bomb's red light is (0..1) `msLeft` before it blows: blinking faster and faster, from
 * 2 Hz three seconds before (and earlier) to 12 Hz at the end, lit at both ends. Pure.
 */
export function bombBlink(msLeft: number): number {
  const s = Math.min(BLINK_MS, BLINK_MS - msLeft) / 1000;
  // The phase is the frequency's integral: it rises linearly over the last BLINK_MS.
  const phase = s <= 0 ? BLINK_FROM_HZ * s : BLINK_FROM_HZ * s + ((BLINK_TO_HZ - BLINK_FROM_HZ) * s * s * 1000) / (2 * BLINK_MS);
  return ((1 + Math.cos(2 * Math.PI * phase)) / 2) ** 3;
}

/** A bomb from the stands: where and when it lands, until when it is on screen, and whether (and when) it blows up. */
export interface TournamentBomb { bombId: number; cell: ArenaCell; landTick: number; explodesAtTick: number; untilTick: number; blasts: boolean }
const bombIndex = new WeakMap<ArenaBattle, TournamentBomb[]>();
/**
 * The bombs of a battle (tournament rules v2), from `tournament_bomb_land`. Every bomb blows up at its
 * `explodesAtTick`, hitting someone or not (the engine only logs `tournament_bomb_explode` per fighter hit),
 * unless the match is over first. The engine resolves a tick's bombs (in id order) before the fighters act and stops
 * at the first wiped team: a bomb timed for the wipe's tick still blows unless an earlier bomb of that tick did the
 * wiping. A bomb timed after the end never blows, and leaves the screen at the end. Pure, memoised per battle.
 */
export function tournamentBombs(battle: ArenaBattle): TournamentBomb[] {
  let bombs = bombIndex.get(battle);
  if (bombs) return bombs;
  bombs = [];
  const team = new Map(battle.actors.map((a) => [a.id, a.team]));
  const hp = new Map(battle.actors.map((a) => [a.id, a.hp]));
  const wiped = () => (['a', 'b'] as const).some((side) => battle.actors.some((a) => a.team === side) && battle.actors.every((a) => a.team !== side || (hp.get(a.id) ?? 0) <= 0));
  const hit = new Set<number>();
  let endTick = Infinity, wiper: number | null = null, tick = -1;
  for (const e of battle.events) {
    if (e.tick !== tick) { if (tick >= 0 && wiped()) { endTick = tick; break; } tick = e.tick; wiper = null; }
    if (e.actorStates) for (const [id, state] of Object.entries(e.actorStates)) if (team.has(id)) hp.set(id, state.hp);
    const p = e.payload ?? {};
    if (e.action === 'tournament_bomb_land' && p['cell'] && Number.isFinite(Number(p['explodesAtTick']))) {
      bombs.push({ bombId: Number(p['bombId']), cell: { ...p['cell'] }, landTick: e.tick, explodesAtTick: Number(p['explodesAtTick']), untilTick: Number(p['explodesAtTick']), blasts: true });
    }
    if (e.action === 'tournament_bomb_explode') { hit.add(Number(p['bombId'])); if (wiper === null && wiped()) wiper = Number(p['bombId']); }
  }
  if (endTick === Infinity && tick >= 0 && wiped()) endTick = tick;
  for (const bomb of bombs) {
    bomb.blasts = hit.has(bomb.bombId) || bomb.explodesAtTick < endTick || (bomb.explodesAtTick === endTick && (wiper === null || bomb.bombId < wiper));
    if (!bomb.blasts) bomb.untilTick = Math.min(bomb.explodesAtTick, endTick);
  }
  bombIndex.set(battle, bombs);
  return bombs;
}

const SOCKET: Partial<Record<VfxPiece['kind'], VfxSocket>> = { gather: 'hand', sweep: 'body', ground: 'feet', beam: 'feet', icon: 'head' };
const DURATION: Partial<Record<VfxPiece['kind'], number>> = { flash: 250, slash: 260, bolt: 260, sweep: 420 };

interface OpenCast { startMs: number; skillId: string; targetId: string | null; resolvesAtMs: number | null }

function indexOf(battle: ArenaBattle): VfxIndex {
  let index = indices.get(battle);
  if (!index) { index = build(battle); indices.set(battle, index); }
  return index;
}

function build(battle: ArenaBattle): VfxIndex {
  const timeOf = (tick: number) => battle.startAtMs + tick * battle.tickMs;
  const cues: VfxCue[] = [];
  const actors = new Map(battle.actors.map((a) => [a.id, a]));
  const cells = new Map<string, ArenaCell>(battle.actors.map((a) => [a.id, { ...a.start }]));
  const absorb = new Map<string, number>();
  const open = new Map<string, OpenCast>();
  const lastAct = new Map<string, number>();
  const bombs = new Map(tournamentBombs(battle).map((b) => [b.bombId, b]));
  /** When what lies on the ground was taken off it (by its id): on time, or before. */
  const groundEnds = new Map(battle.events.filter((e) => e.action === 'ground_end').map((e) => [Number(e.payload['groundId']), timeOf(e.tick)]));
  /** When what is in the air was gone (by its id): at the end of its line, or with the fight. */
  const flightEnds = new Map(battle.events.filter((e) => e.action === 'projectile_end').map((e) => [Number(e.payload['projectileId']), timeOf(e.tick)]));
  /** Passive moments already drawn: one blow may leave two statuses (Flaming Pound: Burn and Heavy Slow). */
  const procs = new Set<string>();
  /** Where someone pushed, thrown back or blinking on this tick was standing before. */
  let pushedTick = -1; const pushedFrom = new Map<string, ArenaCell>();
  const fleeMs = battle.flee?.atMs ?? Infinity;

  const anchor = (id: string | null, cell: ArenaCell | null = null): VfxAnchor => ({ actorId: id, cell });
  const add = (cue: VfxCue) => { if (cue.endMs > cue.startMs && cue.startMs < fleeMs) cues.push(cue); };
  const pieces = (list: readonly VfxPiece[] | undefined, color: VfxColor, key: string, atMs: number, to: VfxAnchor, from: VfxAnchor, window?: { endMs: number }) => {
    list?.forEach((piece, i) => {
      const startMs = atMs + (window ? 0 : piece.delay ?? 0);
      add({
        type: 'piece', key: `${key}:${i}`, piece, socket: piece.at ?? SOCKET[piece.kind] ?? 'body', color: piece.color ?? color, casting: !!window,
        startMs, endMs: window ? window.endMs : startMs + (piece.ms ?? DURATION[piece.kind] ?? VFX_IMPACT_MS), from, to, seed: vfxSeed(`${battle.id}:${key}:${i}`),
      });
    });
  };
  const travel = (spec: VfxTravel, color: VfxColor, key: string, hitMs: number, notBefore: number, from: VfxAnchor, to: VfxAnchor, opts: { miss?: boolean; power?: number } = {}): number => {
    const startMs = Math.max(hitMs - (spec.ms ?? VFX_TRAVEL_MS), Math.min(notBefore, hitMs));
    // A miss flies on past the target for as long as it took to cross one more cell or so.
    add({ type: 'travel', key, travel: spec, color: spec.color ?? color, startMs, hitMs, endMs: hitMs + (opts.miss ? 180 : 0), from, to, seed: vfxSeed(`${battle.id}:${key}`), miss: !!opts.miss, power: opts.power ?? 0, by: from.actorId });
    return startMs;
  };
  const warn = (recipe: VfxRecipe, key: string, castStartMs: number, hitMs: number, center: ArenaCell) => {
    if (recipe.area) add({ type: 'warn', key, cells: areaCells(center, recipe.area.radius), color: recipe.color, startMs: Math.max(castStartMs, hitMs - VFX_WARN_MS), endMs: hitMs, from: anchor(null, center), to: anchor(null, center), seed: vfxSeed(key) });
  };

  battle.events.forEach((e: ArenaEvent, n) => {
    const t = timeOf(e.tick), id = e.actorId, p = e.payload ?? {};
    const targetId = e.targetIds[0] ?? null;
    const skillId = String(p['skillId'] ?? '');
    if (pushedTick !== e.tick) { pushedTick = e.tick; pushedFrom.clear(); }
    if (e.action === 'move' && (p['reason'] === 'push' || p['reason'] === 'knockback') && targetId && p['from']) pushedFrom.set(targetId, p['from']);
    if (e.action === 'move' && (p['reason'] === 'blinkstrike' || p['reason'] === 'blink') && p['from']) pushedFrom.set(id, p['from']);
    // The log states where everyone is after the event; a pushed target was hit where it stood before.
    if (e.actorStates) for (const [who, s] of Object.entries(e.actorStates)) if (s.position) cells.set(who, s.position);
    const hitAt = (who: string | null): VfxAnchor => anchor(who, who ? pushedFrom.get(who) ?? null : null);
    const cellOf = (who: string | null): ArenaCell => (who ? pushedFrom.get(who) ?? cells.get(who) : null) ?? { row: 5, column: 5 };
    const self = anchor(id), to = hitAt(targetId ?? id);
    const key = `${n}`;
    const before = lastAct.get(id) ?? battle.startAtMs;

    switch (e.action) {
      case 'cast_start': {
        // A cast left open by a death is closed by `ko`; the resolve tick is announced.
        const resolves = Number(p['resolvesAtTick']);
        open.set(id, { startMs: t, skillId, targetId, resolvesAtMs: Number.isFinite(resolves) ? timeOf(resolves) : null });
        break;
      }
      case 'cast_fizzle':
      case 'cast_interrupted': {
        const cast = open.get(id); open.delete(id);
        if (cast) pieces(skillVfx(cast.skillId).cast, skillVfx(cast.skillId).color, `${key}c`, cast.startMs, self, self, { endMs: t });
        pieces(FIZZLE_VFX, 'smoke', `${key}f`, t, self, self);
        lastAct.set(id, t);
        break;
      }
      // Raised during the battle: it comes up out of the ground where it stands.
      case 'servant_join': if (e.tick > 0) pieces(SKILL_VFX['necromancer'].splash, SKILL_VFX['necromancer'].color, `${key}j`, t, self, to); break;
      case 'ko': {
        const cast = open.get(id); open.delete(id);
        if (actors.get(id)?.servantOf) pieces(STATUS_VFX['servant'].end, STATUS_VFX['servant'].color, `${key}e`, t, self, self);
        if (cast) pieces(skillVfx(cast.skillId).cast, skillVfx(cast.skillId).color, `${key}c`, cast.startMs, self, self, { endMs: t });
        break;
      }
      case 'use_skill': {
        const recipe = skillVfx(skillId);
        const cast = p['reaction'] ? undefined : open.get(id);
        if (cast) open.delete(id);
        const castStart = cast && cast.skillId === skillId && cast.startMs < t ? cast.startMs : null;
        let released = t;
        // An answer throws nothing: what it takes comes back.
        if (recipe.travel && targetId && targetId !== id && !p['reaction']) released = travel(recipe.travel, recipe.color, `${key}t`, t, castStart ?? before, self, to);
        if (castStart !== null) pieces(recipe.cast, recipe.color, `${key}c`, castStart, self, self, { endMs: released });
        if (recipe.area) {
          const center = cellOf(recipe.area.center === 'target' ? targetId : id);
          warn(recipe, `${key}w`, castStart ?? t, t, center);
          areaCells(center, recipe.area.radius).forEach((cell, i) => {
            const on = anchor(null, cell);
            if (recipe.area!.fall) travel(recipe.area!.fall, recipe.color, `${key}d${i}`, t, castStart ?? before, on, on);
            pieces(recipe.area!.pieces, recipe.color, `${key}a${i}`, t, on, self);
          });
        }
        pieces(recipe.self, recipe.color, `${key}s`, t, hitAt(id), self);
        // On oneself: where the caster now stands (Blink arrives there).
        const wasted = p['reason'] === 'too_healthy';
        pieces(wasted ? recipe.impact?.filter((x) => x.kind === 'slash') : recipe.impact, wasted ? 'smoke' : recipe.color, `${key}i`, t, targetId && targetId !== id ? to : self, self);
        if (recipe.travel?.returns && targetId) goBack(recipe.travel, recipe.color, `${key}r`, t, targetId, id);
        lastAct.set(id, t);
        break;
      }
      case 'splash': {
        const recipe = skillVfx(skillId);
        pieces(recipe.splash ?? recipe.impact, recipe.color, `${key}i`, t, to, self);
        break;
      }
      // Held: the caster's hands stay busy until it ends (its area on the ground ends with it).
      case 'channel_start': {
        const recipe = skillVfx(skillId);
        pieces(recipe.cast, recipe.color, `${key}h`, t, self, self, { endMs: Math.min(groundEnds.get(Number(p['groundId'])) ?? timeOf(Number(p['endsAtTick'])), battle.endAtMs) });
        break;
      }
      case 'channel_end': if (channelInterrupted(e)) pieces(FIZZLE_VFX, 'smoke', `${key}f`, t, self, self); break;
      // Left on the ground: on its cells, whoever stands there, until it is taken off (or its time is up, when the log does not say yet).
      case 'ground_start': {
        const recipe = skillVfx(skillId);
        const endMs = Math.min(groundEnds.get(Number(p['groundId'])) ?? timeOf(Number(p['expiresAtTick'])), battle.endAtMs);
        ((p['cells'] ?? []) as ArenaCell[]).forEach((cell, i) => pieces(recipe.ground, recipe.color, `${key}g${i}`, t, anchor(null, cell), anchor(null, cell), { endMs }));
        break;
      }
      // In the air: one step a tick, over each cell at the moment the engine puts it there, until it is gone.
      case 'projectile_start': {
        const recipe = skillVfx(skillId);
        const goneMs = Math.min(flightEnds.get(Number(p['projectileId'])) ?? Infinity, battle.endAtMs);
        const line = (p['cells'] ?? []) as ArenaCell[], first = Number(p['nextCellTick']);
        if (recipe.flight) line.forEach((cell, i) => {
          const hitMs = timeOf(first + i), startMs = hitMs - battle.tickMs;
          add({ type: 'travel', key: `${key}v${i}`, travel: recipe.flight!, color: recipe.flight!.color ?? recipe.color, startMs, hitMs, endMs: Math.min(hitMs, goneMs), from: i ? anchor(null, line[i - 1]) : anchor(id, p['from'] ?? null), to: anchor(null, cell), seed: vfxSeed(`${battle.id}:${key}`), miss: false, power: 0, by: id });
        });
        break;
      }
      case 'attack': {
        const actor = actors.get(id);
        if (!actor) break;
        const recipe = basicAttackVfx(actor);
        const miss = p['hit'] === false;
        if (recipe.travel && targetId) {
          const from = cellOf(id), target = cellOf(targetId);
          const gap = Math.max(Math.abs(from.row - target.row), Math.abs(from.column - target.column)) - 1;
          travel(recipe.travel, recipe.color, `${key}t`, t, before, self, to, { miss, power: actor.passives?.includes('fearless_focus') ? Math.min(1, 0.35 + gap * 0.08) : 0 });
        }
        const crit = p['crit'] === true;
        const double = Array.isArray(p['damageComponents']) && p['damageComponents'].length > 1;
        if (p['parried']) pieces(PARRY_VFX, recipe.color, `${key}i`, t, to, self);
        else if (!miss) pieces(double ? SKILL_VFX['double_strike'].impact : recipe.impact, crit ? 'crit' : recipe.color, `${key}i`, t, to, self);
        else if (!recipe.travel) pieces(recipe.impact?.filter((x) => x.kind === 'slash'), recipe.color, `${key}i`, t, to, self);
        // A passive made this blow special (Opening Spear).
        const opening = miss ? undefined : SKILL_VFX[String(p['procSkillId'] ?? '')];
        if (opening) pieces(opening.impact, opening.color, `${key}o`, t, to, self);
        if (crit && !miss) pieces([{ kind: 'flash', size: 2.2, ms: 180 }, { kind: 'burst', tile: 'spark', n: 8, size: 0.4, spread: 1.4 }], 'crit', `${key}x`, t, to, self);
        lastAct.set(id, t);
        break;
      }
      case 'use_item': {
        const recipe = itemVfx(String(p['itemId'] ?? ''));
        const thrown = !!targetId && targetId !== id;
        if (recipe.none) break;
        if (thrown) { travel(BOTTLE_TRAVEL, recipe.color, `${key}t`, t, before, self, to); pieces([BOTTLE_BREAK], recipe.color, `${key}b`, t, to, self); }
        else pieces([BOTTLE_DRINK], recipe.color, `${key}b`, Math.max(battle.startAtMs, t - VFX_DRINK_MS), self, self, { endMs: t });
        pieces(recipe.impact, recipe.color, `${key}i`, t, to, self);
        break;
      }
      case 'move': {
        // A charge: what it raises on the way, cell by cell as it runs over them.
        const run = p['reason'] === 'charge' ? chargeRunAt(battle, id, t) : null, raised = run && skillVfx(String(p['sourceSkillId'] ?? '')).run;
        if (run && raised) {
          const cells = Math.max(Math.abs(run.to.row - run.from.row), Math.abs(run.to.column - run.from.column));
          for (let i = 0; i < cells; i++) {
            const at = anchor(null, { row: run.from.row + ((run.to.row - run.from.row) * i) / cells, column: run.from.column + ((run.to.column - run.from.column) * i) / cells });
            pieces(raised, skillVfx(String(p['sourceSkillId'])).color, `${key}u${i}`, run.startMs + ((run.endMs - run.startMs) * i) / cells, at, at);
          }
        }
        // A pull applies no status: the move itself is the passive's moment (the silk from the spider to the one it drags).
        if (p['reason'] !== 'pull' || !targetId) break;
        const recipe = SKILL_VFX[String(p['sourceSkillId'] ?? '')];
        if (recipe?.proc) pieces(recipe.proc, recipe.color, `${key}p`, t, to, self);
        break;
      }
      case 'status_apply': {
        // Passives have no event of their own: the status they apply is their moment.
        const recipe = SKILL_VFX[String(p['sourceSkillId'] ?? '')];
        const moment = `${e.tick}:${id}:${targetId}:${String(p['sourceSkillId'] ?? '')}`;
        if (recipe?.proc && !procs.has(moment)) { procs.add(moment); pieces(recipe.proc, recipe.color, `${key}p`, t, to, self); }
        break;
      }
      case 'status_tick': case 'status_damage': {
        const status = statusVfx(String(p['statusId'] ?? ''));
        if (status && Number(p['damage'] ?? 0) > 0) pieces(status.tick, status.color, `${key}d`, t, to, to);
        break;
      }
      case 'status_expire': {
        const status = p['statusId'] === 'servant' || p['replaced'] ? null : statusVfx(String(p['statusId'] ?? '')); // the servant's own fall shows it; a soul that gives way to another is no loss
        if (status) pieces(status.end, status.color, `${key}e`, t, to, to);
        break;
      }
      // Guardian Link: along the line between the two, from whoever was hit to the guard.
      case 'damage_shared': {
        const recipe = skillVfx(skillId);
        pieces(recipe.proc, recipe.color, `${key}g`, t, to, self);
        break;
      }
      case 'lifesteal': {
        const recipe = skillVfx(skillId);
        // A blow that heals on a kill (Reaper) throws nothing of its own: only the life flies.
        const life = recipe.travel ?? (recipe.proc ? SKILL_VFX['monster_skill_lifesteal'].travel : undefined);
        if (life && targetId) goBack(life, recipe.travel ? recipe.color : 'blood', `${key}r`, t, targetId, id);
        pieces(recipe.proc ?? recipe.self, recipe.color, `${key}s`, t, self, self);
        break;
      }
      case 'reflect': {
        if (skillId === 'riposte') { pieces(RIPOSTE_VFX, SKILL_VFX[skillId].color, `${key}r`, t, to, self); break; }
        // Spines: it has its own look, and no mirror.
        const spines = SKILL_VFX[skillId];
        if (spines?.proc) { pieces(spines.proc, spines.color, `${key}r`, t, to, self); break; }
        const color = ['magic', 'magical'].includes(String(p['damageType'])) ? REFLECT_VFX.magic : REFLECT_VFX.physical;
        pieces([{ kind: 'bolt' }, { kind: 'burst', tile: 'spark', n: 6, size: 0.3, spread: 0.9 }], color, `${key}r`, t, to, self);
        break;
      }
      // A monster's Pickpocket and the player's Steal: the pouch flies back to the thief.
      case 'item_stolen': case 'steal': if (targetId) goBack(STOLEN_TRAVEL, 'earth', `${key}l`, t, targetId, id); break;
      case 'sp_refund': pieces(SKILL_VFX['arcane_dynamo'].self, SKILL_VFX['arcane_dynamo'].color, `${key}s`, t, self, self); break;
      case 'tournament_lightning': pieces(LIGHTNING_VFX, 'moon', `${key}z`, t, to, to); break;
      // A bomb from the stands (the actor is the stadium, no fighter): thrown onto its cell, then blinking there, its 3x3 marked, until it blows.
      case 'tournament_bomb_land': {
        const bomb = bombs.get(Number(p['bombId']));
        if (!bomb || bomb.landTick !== e.tick) break;
        const at = anchor(null, bomb.cell), endMs = timeOf(bomb.untilTick);
        travel(TOURNAMENT_BOMB_THROW, 'bomb', `${key}t`, t, battle.startAtMs, anchor(null, standCell(bomb.cell)), at);
        pieces(TOURNAMENT_BOMB_LAND, 'smoke', `${key}l`, t, at, at);
        add({ type: 'piece', key: `${key}b`, piece: TOURNAMENT_BOMB_FUSE, socket: 'feet', color: 'bomb', casting: false, startMs: t, endMs, from: at, to: at, seed: vfxSeed(`${battle.id}:${key}b`) });
        add({ type: 'warn', key: `${key}w`, cells: areaCells(bomb.cell, TOURNAMENT_BOMB_BLAST.area!.radius), color: 'bomb', startMs: t, endMs, from: at, to: at, seed: vfxSeed(`${battle.id}:${key}w`) });
        // The blast at its time, once, whoever it hits (tournament_bomb_explode only carries the per-fighter damage).
        if (bomb.blasts) {
          const blast = TOURNAMENT_BOMB_BLAST, blowsMs = timeOf(bomb.explodesAtTick);
          pieces(blast.impact, blast.color, `${key}i`, blowsMs, at, at);
          areaCells(bomb.cell, blast.area!.radius).forEach((c, i) => pieces(blast.area!.pieces, blast.color, `${key}a${i}`, blowsMs, anchor(null, c), at));
        }
        break;
      }
    }

    // The barrier soaking up a hit (its remaining absorption went down).
    if (e.actorStates) for (const [who, s] of Object.entries(e.actorStates)) {
      const barrier = s.statusEffects?.find((x) => (x.type ?? x.id) === 'magic_barrier') as { absorbRemaining?: number } | undefined;
      const left = barrier ? Number(barrier.absorbRemaining ?? 0) : null;
      const had = absorb.get(who);
      if (left !== null && had !== undefined && left < had) pieces(ABSORB_VFX, 'sp', `${key}b${who}`, t, anchor(who), anchor(who));
      if (left === null) absorb.delete(who); else absorb.set(who, left);
    }
  });

  // Still casting at the end of what is known (the tournament hides the future): the preparation only.
  for (const [id, cast] of open) {
    if (cast.resolvesAtMs === null) continue;
    const recipe = skillVfx(cast.skillId);
    const released = Math.max(cast.startMs, cast.resolvesAtMs - (recipe.travel && cast.targetId !== id ? recipe.travel.ms ?? VFX_TRAVEL_MS : 0));
    pieces(recipe.cast, recipe.color, `open${id}`, cast.startMs, anchor(id), anchor(id), { endMs: released });
    if (recipe.area) warn(recipe, `openw${id}`, cast.startMs, cast.resolvesAtMs, cells.get((recipe.area.center === 'target' ? cast.targetId : id) ?? id) ?? { row: 5, column: 5 });
  }

  const buckets = new Map<number, VfxCue[]>();
  for (const cue of cues) {
    const last = Math.floor((cue.endMs - 1 - battle.startAtMs) / BUCKET_MS);
    for (let b = Math.floor((cue.startMs - battle.startAtMs) / BUCKET_MS); b <= last; b++) {
      const bucket = buckets.get(b);
      if (bucket) bucket.push(cue); else buckets.set(b, [cue]);
    }
  }
  return { startAtMs: battle.startAtMs, buckets };

  /** Something flying from the target back to the caster, after the hit. */
  function goBack(spec: VfxTravel, color: VfxColor, key: string, atMs: number, fromId: string, toId: string): void {
    const ms = spec.ms ?? VFX_TRAVEL_MS;
    add({ type: 'travel', key, travel: spec, color: spec.color ?? color, startMs: atMs, hitMs: atMs + ms, endMs: atMs + ms, from: anchor(fromId), to: anchor(toId), seed: vfxSeed(key), miss: false, power: 0, by: toId });
  }
}
