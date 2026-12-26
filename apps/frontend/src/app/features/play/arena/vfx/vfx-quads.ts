/**
 * Cues and status auras → a flat list of textured quads for this instant (metres, world space).
 * Pure and deterministic: same input, same quads. vfx-layer.ts only draws them.
 * Particles move in 12 steps a second (the old-school look); what flies moves smoothly.
 */
import type { ArenaActorFrame } from '../arena-actions';
import type { ArenaEffect } from '../arena-positions';
import type { ArenaCell } from '../arena.types';
import { bombBlink, type VfxAnchor, type VfxCue } from './vfx-projection';
import { VFX_PALETTE, statusVfx, type StatusVfx, type VfxColor, type VfxPiece, type VfxSocket, type VfxTile } from './vfx-recipes';

export interface VfxQuad {
  x: number; y: number; z: number; w: number; h: number; tile: VfxTile; color: string; alpha: number;
  /** 0: covers what is behind, 1: adds its light to it. */
  add: number;
  /** Turn in the picture plane, radians. */
  rot: number;
  /** Lies on the ground. */
  flat?: boolean;
  /** Points along this direction (width along it). */
  axis?: { x: number; y: number; z: number };
  /** Shift in the picture plane, metres (right, up). */
  ox?: number; oy?: number;
  /** Metres towards the camera (so the body it is on does not hide it). */
  pull: number;
}
export interface VfxArrow { from: V3; at: V3; ahead: V3; scale: number }
export interface VfxFrame { quads: VfxQuad[]; arrows: VfxArrow[] }
/** A drawn actor: where it stands and how tall it is (flyers: `feet` is up in the air). `hands`: a person, who casts from them. */
export interface VfxBody { hands: boolean; x: number; z: number; facing: 1 | -1; headingRad?: number; feet: number; head: number; aim: number }
/** Whoever carries auras: a fighter, or a walker in town. */
export type VfxActor = Pick<ArenaActorFrame, 'id' | 'effects' | 'deadAtMs' | 'moving'>;
export interface VfxWorld { body(id: string): VfxBody | null; cell(cell: ArenaCell): { x: number; z: number } }
interface V3 { x: number; y: number; z: number }

export const VFX_MAX_QUADS = 480;
export const VFX_MAX_AURAS = 2;
/** The arrow mesh is life-size (0.72 m); from the broadcast camera it needs to read. */
export const ARROW_SCALE = 2.2;
/** From the nock (the mesh's origin) to the point, metres, before scaling. */
export const ARROW_TIP = 0.76;
const STEP_MS = 1000 / 12;
const LOOP_MS = 1100;
const CELL_M = 2.4;
/** A standing fire (`blaze`): how fast it grows and dies down, how often it flickers, and its tongues ([across the cell, height]). */
const BLAZE_RISE_MS = 300, BLAZE_DIE_MS = 400, BLAZE_BEAT_MS = 125;
const BLAZE_TONGUES: ReadonlyArray<readonly [number, number]> = [[-1, 0.42], [0, 1], [1, 0.5]];
/** A storm on its cell (`flurry`): how it comes and goes, how long one blast shows, and the ice it raises ([across, depth, height]). */
const FLURRY_RISE_MS = 300, FLURRY_DIE_MS = 350, FLURRY_BLAST_MS = 420;
const FLURRY_SPIKES: ReadonlyArray<readonly [number, number, number]> = [[-0.32, 0.1, 0.8], [0.05, -0.25, 1.15], [0.34, 0.2, 0.7]];
const GROUP_ORDER: Record<StatusVfx['group'], number> = { free: 0, control: 1, dot: 2, buff: 3 };
/** Tiles that are light rather than matter. */
const LIGHT: Partial<Record<VfxTile, number>> = { glow: 0.35, spark: 0.5, ember: 0.5, flame: 0.35, wisp: 0.45, ring: 0.45, beam: 0.6, bolt: 0.5, rune: 0.4, fairy: 0.2, star: 0.2, shell: 0.35, slash: 0.3, cell: 0.35 };
/** Tiles that fall. */
const HEAVY = new Set<VfxTile>(['drop', 'rock', 'shard', 'ember', 'plate']);
/** Where a bomb leaves the thrower's hand, a few rows up the stand (metres). */
const LOB_FROM_Y = 4;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const frac = (v: number) => v - Math.floor(v);
const lerp = (a: V3, b: V3, f: number): V3 => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f });
/** Deterministic 0..1 for the i-th particle. */
function rand(seed: number, i: number): number {
  let h = Math.imul(seed ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Fades in fast and out over the last part. */
const fade = (t: number, out = 0.4) => clamp(t / 0.08 + 0.4) * clamp((1 - t) / out);

/** The auras drawn on one body: everything that never counts, then the first two by control > damage over time > buff. */
export function shownEffects(effects: readonly ArenaEffect[]): ArenaEffect[] {
  const known = effects.filter((e) => statusVfx(e.id)?.aura?.length);
  const order = (e: ArenaEffect) => GROUP_ORDER[statusVfx(e.id)!.group];
  const free = known.filter((e) => order(e) === 0);
  return [...free, ...known.filter((e) => order(e) > 0).sort((a, b) => order(a) - order(b) || a.sinceMs - b.sinceMs).slice(0, VFX_MAX_AURAS)];
}

/** How long each root takes to climb. */
const ROOTS_CLIMB_MS = 450;

/** What a piece is played with: how far along it is, and whether it repeats. */
interface Play { now: number; t: number; loop: boolean; seed: number; stacks: number; color: VfxColor; socket: VfxSocket; icon: number; moving: boolean; /** ms since the cue started, and until it ends. */ since: number; left: number }

export function emitVfx(input: { cues: readonly VfxCue[]; actors: readonly VfxActor[]; world: VfxWorld; nowMs: number; maxQuads?: number }): VfxFrame {
  const { cues, actors, world, nowMs, maxQuads = VFX_MAX_QUADS } = input;
  const quads: VfxQuad[] = [], arrows: VfxArrow[] = [];
  let front = 0.7;
  const push = (q: Partial<VfxQuad> & Pick<VfxQuad, 'x' | 'y' | 'z' | 'w' | 'tile' | 'color'>) => {
    if (quads.length >= maxQuads || (q.alpha ?? 1) <= 0.01 || q.w <= 0) return;
    quads.push({ h: q.w, alpha: 1, add: LIGHT[q.tile] ?? 0, rot: 0, pull: front, ...q });
  };
  /** The body an effect sits on: an actor, or a bare cell (area skills). A cell with an actor: that actor's size, there. */
  const bodyOf = (a: VfxAnchor): VfxBody | null => {
    const body = a.actorId ? world.body(a.actorId) : null;
    if (a.cell) { const c = world.cell(a.cell); return { ...(body ?? { hands: false, facing: 1, feet: 0, head: 1.6, aim: 0.9 }), x: c.x, z: c.z }; }
    return body;
  };

  for (const cue of cues) {
    front = 0.7;
    const to = bodyOf(cue.to), from = bodyOf(cue.from);
    if (cue.type === 'warn') {
      const t = clamp((nowMs - cue.startMs) / Math.max(1, cue.endMs - cue.startMs));
      const [light, main] = VFX_PALETTE[cue.color];
      for (const [i, cell] of cue.cells.entries()) {
        const c = world.cell(cell);
        push({ x: c.x, y: 0.05, z: c.z, w: CELL_M * 0.96, tile: 'cell', color: main, alpha: 0.25 + 0.5 * t, flat: true, pull: 0 });
        for (let k = 0; k < 2; k++) {
          const p = frac(nowMs / 700 + rand(cue.seed, i * 2 + k));
          push({ x: c.x + (rand(cue.seed, i * 7 + k) - 0.5) * 2, y: 0.1 + p * (0.4 + t), z: c.z + (rand(cue.seed, i * 11 + k) - 0.5) * 2, w: 0.16, tile: 'ember', color: light, alpha: t * (1 - p), pull: 0 });
        }
      }
      continue;
    }
    if (!to) continue;
    if (cue.type === 'travel') { if (from) fly(cue, from, to); continue; }
    const t = clamp((nowMs - cue.startMs) / Math.max(1, cue.endMs - cue.startMs));
    const age = (Math.floor((nowMs - cue.startMs) / STEP_MS) * STEP_MS) / Math.max(1, cue.endMs - cue.startMs);
    play(cue.piece, to, from ?? to, { now: nowMs, t: cue.casting ? t : clamp(age), loop: cue.casting, seed: cue.seed, stacks: 1, color: cue.color, socket: cue.socket, icon: 0, moving: false, since: nowMs - cue.startMs, left: cue.endMs - nowMs });
  }

  for (const actor of actors) {
    if (!actor.effects?.length || actor.deadAtMs !== null) continue;
    const body = world.body(actor.id);
    if (!body) continue;
    let icon = 0;
    for (const effect of shownEffects(actor.effects)) {
      const vfx = statusVfx(effect.id)!;
      for (const [i, piece] of vfx.aura!.entries()) {
        play(piece, body, body, { now: nowMs, t: 0.5, loop: true, seed: i * 31 + effect.id.length * 7, stacks: effect.stacks, color: (vfx.inElement && effect.element !== undefined && Object.hasOwn(VFX_PALETTE, effect.element) ? effect.element as VfxColor : undefined) ?? piece.color ?? vfx.color, socket: piece.at ?? (piece.kind === 'sprite' ? 'hand' : 'body'), icon, moving: actor.moving !== null, since: Math.max(0, nowMs - effect.sinceMs), left: Infinity });
        if (piece.kind === 'icon') icon++;
      }
    }
  }
  return { quads, arrows };

  function socketAt(b: VfxBody, socket: VfxSocket): V3 {
    if (socket === 'hand') {
      const yaw = b.headingRad ?? b.facing * Math.PI / 2;
      const reach = b.hands ? 0.5 : 0.6;
      return {
        x: b.x + Math.sin(yaw) * reach,
        y: b.hands ? Math.min(b.feet + (b.head - b.feet) * 0.68, b.aim + 0.35) : b.aim,
        z: b.z + Math.cos(yaw) * reach + 0.15,
      };
    }
    return { x: b.x, y: socket === 'head' ? b.head - 0.25 : socket === 'feet' ? b.feet + 0.12 : b.aim, z: b.z };
  }

  function fly(cue: Extract<VfxCue, { type: 'travel' }>, from: VfxBody, to: VfxBody): void {
    const { travel } = cue;
    const a = socketAt(from, 'hand'), b: V3 = { x: to.x, y: to.aim, z: to.z };
    if (cue.miss) { b.y += 0.45; b.z += 0.5; }
    if (travel.path === 'meteor') { const side = Math.sign(to.x - from.x) || from.facing; a.x = to.x - side * 4.5; a.y = to.aim + 9; a.z = to.z - 2; b.y = 0.5; }
    if (travel.path === 'lob') { a.x = from.x; a.y = LOB_FROM_Y; a.z = from.z; b.y = to.feet + travel.size * 0.45; }
    // Level from one cell to the next; only the first step leaves the archer's hand.
    const glide = travel.path === 'glide';
    if (glide && !cue.from.actorId) { a.x = from.x; a.y = from.aim; a.z = from.z; }
    // The further, the higher.
    const lift = travel.path === 'arc' ? Math.min(travel.tile === 'arrow' ? 1 : 1.6, Math.hypot(b.x - a.x, b.z - a.z) * (travel.tile === 'arrow' ? 0.07 : 0.18))
      : travel.path === 'lob' ? 3 + Math.hypot(b.x - a.x, b.z - a.z) * 0.15 : 0;
    const at = (f: number): V3 => {
      const p = lerp(a, b, f);
      const arc = clamp(f);
      p.y += Math.sin(arc * Math.PI) * lift;
      if (travel.path === 'zigzag') { const sway = Math.sin(f * Math.PI * 3) * (1 - arc * arc); p.y += sway * 0.55; p.z += sway * 0.4; }
      return p;
    };
    const f = (nowMs - cue.startMs) / Math.max(1, cue.hitMs - cue.startMs);
    const [light, main, dark] = VFX_PALETTE[cue.color];
    const n = travel.n ?? 1;
    for (let k = 0; k < n; k++) {
      const fk = n > 1 ? f * (1 + (n - 1) * 0.3) - k * 0.3 : f;
      if (fk < 0 || (fk > 1 && !cue.miss)) continue;
      const p = at(fk), ahead = at(fk + 0.03);
      const dir = { x: ahead.x - p.x, y: ahead.y - p.y, z: ahead.z - p.z };
      if (travel.trail) {
        for (let j = 5; j >= 1; j--) {
          const back = at(glide ? fk - j * 0.13 : Math.max(0, fk - j * 0.055)), shrink = 1 - j / 7;
          const wob = (rand(cue.seed, j + Math.floor(nowMs / STEP_MS)) - 0.5) * travel.size * 0.35;
          push({ x: back.x, y: back.y + wob, z: back.z, w: travel.size * shrink * (travel.trail === 'flame' ? 0.9 : 0.5), tile: travel.trail, color: j < 2 ? light : j < 4 ? main : dark, alpha: shrink });
        }
      }
      if (travel.rings) for (let j = 0; j < 3; j++) {
        const back = at(glide ? fk - 0.08 - j * 0.14 : Math.max(0, fk - 0.08 - j * 0.14));
        push({ x: back.x, y: back.y, z: back.z, w: 0.25, h: 0.6 + j * 0.35, tile: 'ring', color: main, alpha: 0.75 - j * 0.2, axis: dir });
      }
      if (travel.tile === 'arrow') {
        // Its point, not its nock, is on the cell the engine says.
        const back = glide ? (ARROW_SCALE * travel.size * ARROW_TIP) / (Math.hypot(dir.x, dir.y, dir.z) || 1) : 0;
        const nock = { x: p.x - dir.x * back, y: p.y - dir.y * back, z: p.z - dir.z * back };
        arrows.push({ from: a, at: nock, ahead: glide ? p : ahead, scale: travel.size });
        if (cue.power > 0) {
          const reach = (ARROW_SCALE * travel.size * ARROW_TIP) / (Math.hypot(dir.x, dir.y, dir.z) || 1);
          push({ x: p.x + dir.x * reach, y: p.y + dir.y * reach, z: p.z + dir.z * reach, w: 0.16 + cue.power * 0.1, tile: 'glow', color: '#ffffff', alpha: 0.45 + cue.power * 0.3, pull: 0.05 });
        }
        continue;
      }
      if (LIGHT[travel.tile] || travel.trail === 'flame') push({ ...p, w: travel.size * 2, tile: 'glow', color: main, alpha: 0.55 });
      if (travel.tile === 'bomb') push({ ...p, w: travel.size * 1.7, tile: 'glow', color: main, alpha: 0.4 });
      const spin = travel.spin ? { rot: -nowMs / 70 } : { axis: dir };
      const round = travel.tile === 'wisp';
      push({ ...p, w: travel.size * (round ? 0.94 + 0.06 * Math.sin(nowMs / 40) : 1), tile: travel.tile, color: travel.tile === 'rock' || travel.tile === 'bomb' ? dark : main, ...(round ? {} : spin) });
      if (round) push({ ...p, w: travel.size * 0.55, tile: 'wisp', color: light, pull: 0.75 });
    }
  }

  function play(piece: VfxPiece, b: VfxBody, from: VfxBody, o: Play): void {
    const [light, main, dark] = VFX_PALETTE[o.color];
    const shade = (i: number) => (i % 3 === 0 ? light : i % 3 === 1 ? main : dark);
    const s = socketAt(b, o.socket);
    const tall = b.head - b.feet;
    const r = Math.max(0.5, Math.min(1.8, tall * 0.32));
    front = Math.max(0.7, r); // out of the belly of the big ones
    const step = Math.floor(o.now / STEP_MS) * STEP_MS;
    switch (piece.kind) {
      case 'flash':
        if (o.loop) push({ ...s, w: piece.size * (0.8 + 0.2 * Math.sin(o.now / 90)), tile: 'glow', color: main, alpha: 0.4 + 0.4 * o.t });
        else { push({ ...s, w: piece.size * (0.7 + 0.5 * o.t), tile: 'glow', color: main, alpha: 1 - o.t }); push({ ...s, w: piece.size * 0.5, tile: 'glow', color: light, alpha: 1 - o.t }); }
        break;
      case 'burst': {
        const d = 0.3 + 0.7 * easeOut(o.t);
        for (let i = 0; i < piece.n; i++) {
          const a = ((i + rand(o.seed, i)) / piece.n) * Math.PI * 2, up = rand(o.seed, i + 50) * 1.2 - 0.35, reach = piece.spread * (0.5 + 0.5 * rand(o.seed, i + 99)) * d;
          const fall = HEAVY.has(piece.tile) ? 1.6 * o.t * o.t : 0;
          const y = s.y + up * reach + (piece.rise ?? 0) * easeOut(o.t) * (0.5 + 0.5 * rand(o.seed, i + 150)) - fall;
          const hot = piece.tile === 'flame';
          push({
            x: s.x + Math.cos(a) * reach, y: Math.max(0.08, y), z: s.z + Math.sin(a) * reach * 0.7, w: piece.size * (hot ? 1.1 - 0.7 * o.t : 1 - 0.45 * o.t) * (0.75 + 0.5 * rand(o.seed, i + 200)), tile: piece.tile,
            color: hot ? (o.t < 0.12 ? light : o.t < 0.6 ? main : dark) : shade(i), alpha: fade(o.t), rot: hot || piece.tile === 'drop' ? 0 : rand(o.seed, i) * 6.28 + o.t * (HEAVY.has(piece.tile) ? 5 : 1),
          });
        }
        break;
      }
      case 'ring': {
        const turns = piece.repeat ?? 1;
        const p = o.loop ? frac(o.now / 600) : frac(Math.min(0.999, o.t) * turns);
        const size = 2 * (piece.from + (piece.to - piece.from) * easeOut(p));
        push({ ...s, ...(piece.flat ? { y: 0.07, flat: true, pull: 0 } : {}), w: size, tile: 'ring', color: main, alpha: fade(p, 0.6) * (o.loop ? 0.7 : 1) });
        break;
      }
      case 'slash': {
        const open = clamp(o.t / 0.45);
        for (const deg of piece.angles) {
          const rot = (deg * Math.PI) / 180;
          push({ ...s, w: piece.size * (0.5 + 0.5 * open), h: piece.size * (piece.tile === 'claw' ? 0.9 : 0.62), tile: piece.tile ?? 'slash', color: o.t < 0.35 ? light : main, alpha: clamp((1 - o.t) / 0.55), rot: b.facing > 0 ? rot : Math.PI - rot, pull: 0.9 });
        }
        break;
      }
      case 'sweep': {
        const head = o.t * Math.PI * 2.3;
        for (let j = 0; j < 12; j++) {
          const a = head - j * 0.17;
          if (a < 0) break;
          push({ x: b.x + Math.cos(a) * piece.radius, y: b.aim + 0.1, z: b.z + Math.sin(a) * piece.radius, w: 1.1, h: 0.75 * (1 - j / 14), tile: 'slash', color: j < 3 ? light : main, alpha: (1 - j / 12) * clamp((1 - o.t) / 0.25), axis: { x: -Math.sin(a), y: 0, z: Math.cos(a) }, pull: 0 });
        }
        break;
      }
      // Behind the blade: it points where its owner faces, and the body turns towards +yaw.
      case 'whirl': {
        const yaw = b.headingRad ?? b.facing * Math.PI / 2, shown = clamp(o.since / 300) * clamp(o.left / 200);
        for (const [reach, high, wide] of [[piece.radius, 0.1, 1], [piece.radius * 0.66, 0.35, 0.8]] as const) for (let j = 0; j < 13; j++) {
          const a = yaw - 0.12 - j * 0.19, thin = 1 - j / 13;
          push({ x: b.x + Math.sin(a) * reach, y: b.aim - 0.25 + high, z: b.z + Math.cos(a) * reach, w: reach * 0.3, h: 0.75 * wide * (0.35 + 0.65 * thin), tile: 'slash', color: j < 3 ? light : main, alpha: shown * thin * 0.9, axis: { x: Math.cos(a), y: 0, z: -Math.sin(a) }, pull: 0 });
        }
        // Dust dragged along the ground, and thrown outwards as a blow lands.
        const blown = o.since < piece.everyMs ? 1 : clamp((o.since % piece.everyMs) / 500), out = blown < 1 ? easeOut(blown) : 0;
        for (let i = 0; i < 9; i++) {
          const a = yaw - (i / 9) * Math.PI * 1.6, reach = piece.radius * (0.35 + 0.35 * rand(o.seed, i) + 0.4 * out);
          push({ x: b.x + Math.sin(a) * reach, y: 0.2 + 0.25 * rand(o.seed, i + 20), z: b.z + Math.cos(a) * reach, w: 0.45 + 0.4 * out, tile: 'puff', color: VFX_PALETTE.smoke[i % 2], alpha: shown * 0.55 * (1 - i / 11), rot: i });
        }
        if (blown < 1) push({ x: b.x, y: 0.07, z: b.z, w: 2 * piece.radius * (0.25 + 0.8 * out), tile: 'ring', color: main, alpha: 1 - blown, flat: true, pull: 0 });
        break;
      }
      case 'beam': {
        const alpha = clamp(o.t / 0.12) * clamp((1 - o.t) / 0.45), up = { x: 0, y: 1, z: 0 };
        push({ x: s.x, y: 6.5, z: s.z, w: 13, h: piece.width * (1.2 - 0.3 * o.t), tile: 'beam', color: main, alpha: alpha * 0.8, axis: up, pull: 0.3 });
        push({ x: s.x, y: 6.5, z: s.z, w: 13, h: piece.width * 0.45, tile: 'beam', color: light, alpha, axis: up, pull: 0.4 });
        break;
      }
      case 'rise': case 'drip': {
        const n = piece.n * (piece.perStack ? o.stacks : 1) + (piece.kind === 'drip' ? 1 : 0);
        const top = o.socket === 'head', height = top ? 0.75 : tall * 0.95, base = top ? b.head - 0.25 : b.feet + 0.1;
        for (let i = 0; i < n; i++) {
          const p = o.loop ? frac(step / LOOP_MS + i / n + rand(o.seed, i) * 0.2) : o.t * 1.35 - (i / n) * 0.35;
          if (p <= 0 || p >= 1) continue;
          const a = rand(o.seed, i + 7) * Math.PI * 2, radius = r * (top ? 0.4 : 0.6 + 0.5 * rand(o.seed, i + 17));
          const y = piece.kind === 'rise' ? base + p * height : b.aim - p * p * (b.aim - b.feet - 0.05);
          push({ x: s.x + Math.cos(a) * radius + Math.sin(p * 6 + i) * 0.06, y, z: s.z + Math.sin(a) * radius, w: piece.size * (piece.tile === 'flame' ? 1.1 - 0.6 * p : piece.tile === 'puff' ? 0.6 + 0.7 * p : 1), tile: piece.tile, color: piece.tile === 'flame' ? (p < 0.35 ? light : p < 0.7 ? main : dark) : shade(i), alpha: fade(p) });
        }
        break;
      }
      case 'spiral':
        for (let i = 0; i < piece.n; i++) {
          const p = piece.n === 1 ? o.t : o.t * 1.5 - (i / piece.n) * 0.5;
          if (p <= 0 || p >= 1) continue;
          const a = p * Math.PI * 4 + (piece.color2 && i % 2 ? Math.PI : 0);
          const pal = piece.color2 && i % 2 ? VFX_PALETTE[piece.color2] : VFX_PALETTE[o.color];
          push({ x: s.x + Math.cos(a) * r * 1.15, y: b.feet + 0.1 + p * tall * 1.05, z: b.z + Math.sin(a) * r * 1.15, w: piece.size, tile: piece.tile, color: piece.n === 1 ? pal[0] : pal[i % 4 < 2 ? 1 : 0], alpha: fade(p, 0.25), pull: 0.2 });
        }
        break;
      case 'orbit': {
        const n = piece.n * (piece.perStack ? o.stacks : 1);
        for (let i = 0; i < n; i++) {
          const a = o.now / 420 + (i / n) * Math.PI * 2;
          push({ x: b.x + Math.cos(a) * (r + 0.35), y: (piece.height === 'head' ? b.head : b.aim) + Math.sin(a * 2 + i) * 0.08, z: b.z + Math.sin(a) * (r + 0.35), w: piece.size, tile: piece.tile, color: piece.tile === 'plate' ? main : light, alpha: o.loop ? 0.95 : fade(o.t), pull: 0 });
          if (piece.tile === 'wisp') push({ x: b.x + Math.cos(a - 0.3) * (r + 0.35), y: b.aim, z: b.z + Math.sin(a - 0.3) * (r + 0.35), w: piece.size * 0.6, tile: 'glow', color: main, alpha: 0.6, pull: 0 });
        }
        break;
      }
      case 'shell': {
        const grown = piece.grow ? easeOut(clamp(o.t / 0.6)) : 1;
        const alpha = (piece.alpha ?? 0.8) * (o.loop ? 0.85 + 0.15 * Math.sin(o.now / 500) : clamp((1 - o.t) / 0.4));
        push({ x: b.x, y: b.feet + (tall * 1.18 * grown) / 2, z: b.z, w: Math.max(1.3, r * 3), h: tall * 1.25 * grown, tile: 'shell', color: main, alpha, pull: 1 });
        break;
      }
      case 'gather': {
        push({ ...s, w: piece.size * (0.7 + 0.8 * o.t), tile: 'glow', color: main, alpha: 0.35 + 0.45 * o.t });
        push({ ...s, w: piece.size * (0.3 + 0.6 * o.t) * (0.92 + 0.08 * Math.sin(step / 37)), tile: piece.tile, color: piece.tile === 'flame' || piece.tile === 'wisp' ? main : light, alpha: 0.95, rot: piece.tile === 'spark' ? step / 400 : 0 });
        for (let i = 0; i < 5; i++) {
          const p = frac(step / 620 + i / 5), a = rand(o.seed, i + Math.floor(step / 620 + i / 5) * 5) * Math.PI * 2, d = (1 - p) * piece.size * 1.1;
          push({ x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d, z: s.z, w: 0.14, tile: 'ember', color: main, alpha: p });
        }
        break;
      }
      case 'sprite': {
        const alpha = o.loop ? 0.95 : clamp((1 - o.t) / 0.35), grow = o.loop ? 1 : easeOut(clamp(o.t / 0.25));
        if (piece.tile === 'crack') push({ x: s.x, y: 0.06, z: s.z, w: piece.size * grow, tile: 'crack', color: dark, alpha, flat: true, pull: 0 });
        else if (piece.tile === 'spear') push({ ...s, w: piece.size, tile: 'spear', color: light, alpha: 0.5 + 0.5 * o.t, axis: { x: b.facing, y: 0.15, z: 0 } });
        else if (piece.tile === 'bottle') push({ x: s.x + b.facing * 0.3, y: s.y - 0.12, z: s.z + 0.1, w: piece.size, tile: 'bottle', color: main, alpha: 1, rot: b.facing * (0.4 + 1.7 * o.t), pull: 0.9 });
        else if (o.socket === 'feet') push({ x: s.x, y: b.feet + (piece.size * grow) / 2, z: s.z, w: piece.size, h: piece.size * grow, tile: piece.tile, color: main, alpha });
        else push({ ...s, w: piece.size * (piece.tile === 'glow' ? 0.85 + 0.15 * Math.sin(o.now / 160) : 1), tile: piece.tile, color: main, alpha, rot: piece.spin ? o.now / 120 : 0 });
        break;
      }
      case 'icon':
        push({ x: b.x, y: b.head, z: b.z, w: 0.62, tile: piece.tile, color: '#ffffff', alpha: 1, ox: -0.72 - o.icon * 0.6, oy: -0.2 + 0.04 * Math.sin(o.now / 400), pull: 1 });
        break;
      case 'ground':
        // Roots stand up around the feet, one after the other, and stay.
        if (piece.tile === 'vine') {
          for (let i = 0; i < piece.n; i++) {
            const a = (i / piece.n) * Math.PI * 2 + 0.5, up = o.loop ? easeOut(clamp((o.since - i * 60) / ROOTS_CLIMB_MS)) : 1;
            const h = Math.max(piece.size, tall * 0.28) * (0.8 + 0.3 * rand(o.seed, i)) * up;
            if (h > 0) push({ x: b.x + Math.cos(a) * r * 0.75, y: b.feet + h / 2, z: b.z + Math.sin(a) * r * 0.55 + 0.1, w: Math.max(piece.size, r * 1.1), h, tile: 'vine', color: '#ffffff', alpha: 1, rot: 0.05 * Math.sin(o.now / 500 + i * 2), pull: Math.sin(a) > 0 ? 0.7 : 0.1 });
          }
          break;
        }
        for (let i = 0; i < piece.n; i++) {
          const a = (i / piece.n) * Math.PI * 2 + rand(o.seed, i), puff = piece.tile === 'puff', p = frac(step / 800 + i / piece.n);
          const drift = puff || piece.tile === 'rock' ? p : 0;
          const back = o.moving && puff ? -b.facing * p * 0.9 : 0;
          push({ x: b.x + Math.cos(a) * r * 0.8 + back, y: b.feet + 0.14 + drift * (piece.tile === 'rock' ? 0.5 * Math.sin(p * Math.PI) : 0.25), z: b.z + Math.sin(a) * r * 0.6 + 0.15, w: piece.size * (puff ? 0.6 + 0.6 * p : 1), h: piece.size * (piece.tile === 'mud' ? 0.45 : puff ? 0.5 + 0.5 * p : 1), tile: piece.tile, color: piece.tile === 'mud' ? (i % 2 ? dark : main) : shade(i), alpha: puff ? fade(p) * 0.8 : 1, pull: 0.4 });
        }
        break;
      case 'threads':
        for (let i = 0; i < o.stacks; i++) push({ x: b.x, y: b.feet + tall * (0.25 + 0.14 * ((i * 2) % 5)), z: b.z, w: r * 1.7, h: r * 1.1, tile: 'web', color: i % 2 ? main : light, alpha: 0.65, rot: i * 1.3, pull: 0.8 });
        break;
      case 'bolt': {
        const a = socketAt(from, 'hand'), c: V3 = { x: b.x, y: b.aim, z: b.z };
        const joints = [a];
        for (let i = 1; i < 6; i++) { const p = lerp(a, c, i / 6), j = piece.tile === 'web' ? 0.12 : 0.45; p.y += (rand(o.seed + Math.floor(step / STEP_MS), i) - 0.5) * j; p.z += (rand(o.seed + Math.floor(step / STEP_MS), i + 9) - 0.5) * j; joints.push(p); }
        joints.push(c);
        for (let i = 1; i < joints.length; i++) {
          const p = joints[i - 1], q = joints[i], dir = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z };
          push({ ...lerp(p, q, 0.5), w: Math.hypot(dir.x, dir.y, dir.z) * 1.15, h: piece.tile === 'web' ? 0.22 : 0.34, tile: 'bolt', color: i % 2 ? light : main, alpha: clamp((1 - o.t) / 0.5), axis: dir });
        }
        break;
      }
      case 'blaze': {
        // Tongues of fire standing side by side on the cell, each flickering at its own pace; the ground glows under them.
        const lit = clamp(o.since / BLAZE_RISE_MS) * clamp(o.left / BLAZE_DIE_MS), beat = Math.floor(o.now / BLAZE_BEAT_MS);
        // The camera looks along the columns: one row to the left, the next to the right, so that a wall seen end-on is still three fires.
        const x = b.x + (Math.floor(b.z / CELL_M) % 2 ? 0.2 : -0.2) * CELL_M;
        push({ x: b.x, y: 0.05, z: b.z, w: CELL_M * 1.25, tile: 'glow', color: main, alpha: 0.6 * lit, flat: true, pull: 0 });
        for (const [i, [across, tall_]] of BLAZE_TONGUES.entries()) {
          const flicker = 0.82 + 0.3 * rand(o.seed + beat, i), h = piece.size * tall_ * flicker * lit, w = piece.size * (0.3 + 0.4 * tall_), sway = (rand(o.seed + beat, i + 20) - 0.5) * 0.16;
          const at = { x: x + across * CELL_M * 0.26 + sway, z: b.z + (i % 2 ? 0.35 : 0) };
          push({ ...at, y: h / 2, w, h, tile: 'flame', color: dark, alpha: 0.9, pull: 0.1 });
          push({ ...at, y: h * 0.4, w: w * 0.78, h: h * 0.78, tile: 'flame', color: main, alpha: 0.95, pull: 0.2 });
          push({ ...at, y: h * 0.27, w: w * 0.45, h: h * 0.48, tile: 'flame', color: light, pull: 0.3 });
        }
        for (let i = 0; i < 4; i++) {
          const p = frac(step / 1300 + i / 4 + rand(o.seed, i) * 0.2);
          push({ x: b.x + (rand(o.seed, i + 5) - 0.5) * CELL_M * 0.9 + Math.sin(p * 7 + i) * 0.12, y: 0.4 + p * piece.size * 1.15, z: b.z + 0.2, w: 0.17, tile: 'ember', color: i % 2 ? light : main, alpha: fade(p) * lit, pull: 0.4 });
        }
        break;
      }
      case 'flurry': {
        const lit = clamp(o.since / FLURRY_RISE_MS) * clamp(o.left / FLURRY_DIE_MS);
        push({ x: b.x, y: 0.05, z: b.z, w: CELL_M * 1.3, tile: 'glow', color: main, alpha: 0.5 * lit, flat: true, pull: 0 });
        push({ x: b.x, y: 0.06, z: b.z, w: CELL_M * 0.98, tile: 'cell', color: light, alpha: 0.35 * lit, flat: true, add: 0, pull: 0 });
        // One wind over the whole storm: every flake drives the same way as it falls.
        for (let i = 0; i < 8; i++) {
          const p = frac(step / 800 + i / 8 + rand(o.seed, i) * 0.15);
          push({ x: b.x + (rand(o.seed, i + 5) - 0.5) * CELL_M + (p - 0.5) * 1.5, y: 0.1 + (1 - p) * 2.6, z: b.z + (rand(o.seed, i + 25) - 0.5) * CELL_M, w: 0.2 + 0.14 * rand(o.seed, i + 60), tile: 'spark', color: '#ffffff', alpha: fade(p) * lit, pull: 0.1 });
        }
        // The cloud it falls from, over the heads.
        for (let i = 0; i < 2; i++) push({ x: b.x + (i - 0.5) * 1.2 + Math.sin(step / 900 + o.seed + i) * 0.12, y: 3.1 + 0.25 * rand(o.seed, i + 70), z: b.z + (rand(o.seed, i + 80) - 0.5) * 1.2, w: 1.7, h: 1.1, tile: 'puff', color: i ? '#dfeaf5' : light, alpha: 0.8 * lit, pull: 0 });
        const blast = (o.since % piece.everyMs) / FLURRY_BLAST_MS;
        if (o.since < piece.everyMs || blast >= 1) break;
        for (const [i, [across, depth, tall_]] of FLURRY_SPIKES.entries()) {
          const h = tall_ * (0.8 + 0.4 * rand(o.seed, i + 40)) * Math.min(1, blast * 5) * clamp((1 - blast) / 0.4);
          push({ x: b.x + across * CELL_M, y: h / 2, z: b.z + depth * CELL_M, w: h, h: 0.42, tile: 'shard', color: i % 2 ? main : light, alpha: 0.95, axis: { x: 0, y: 1, z: 0 }, pull: 0.2 });
        }
        break;
      }
      case 'bomb': {
        // The dark ball on the ground; its red light (and the fuse's spark) blinks faster and faster until it blows.
        const lit = bombBlink(o.left), y = b.feet + piece.size * 0.45;
        push({ x: b.x, y: 0.04, z: b.z, w: piece.size * 1.2, h: piece.size * 0.7, tile: 'glow', color: '#000000', alpha: 0.45, flat: true, add: 0, pull: 0 });
        push({ x: b.x, y, z: b.z, w: piece.size, tile: 'bomb', color: dark, pull: 0.2 });
        push({ x: b.x, y: 0.05, z: b.z, w: piece.size * 3.2, tile: 'glow', color: main, alpha: 0.55 * lit, flat: true, pull: 0 });
        push({ x: b.x, y, z: b.z, w: piece.size * (1.3 + 1.6 * lit), tile: 'glow', color: main, alpha: 0.05 + 0.85 * lit, pull: 0.3 });
        push({ x: b.x, y, z: b.z, w: piece.size * 0.55, tile: 'glow', color: light, alpha: 0.9 * lit, pull: 0.35 });
        push({ x: b.x + piece.size * 0.2, y: y + piece.size * 0.62, z: b.z, w: 0.18 + 0.14 * lit, tile: 'spark', color: VFX_PALETTE.crit[0], alpha: 0.7 + 0.3 * lit, rot: step / 90, pull: 0.35 });
        break;
      }
      case 'streaks':
        for (let i = 0; i < piece.n; i++) {
          const p = o.loop ? frac(step / 700 + i / piece.n) : frac(o.t * 2 + i / piece.n), side = i % 2 ? 1 : -1;
          const rune = piece.tile === 'rune';
          push({ x: b.x + b.facing * (rune ? side * r : (0.5 - p) * r * 2), y: b.feet + tall * (0.42 + 0.3 * rand(o.seed, i)) + (rune ? p * 0.35 : 0), z: b.z + side * 0.35, w: piece.size, h: piece.size * (rune ? 1 : 0.3), tile: piece.tile, color: i % 2 ? main : light, alpha: fade(p) * 0.9 });
        }
        break;
    }
  }
}
