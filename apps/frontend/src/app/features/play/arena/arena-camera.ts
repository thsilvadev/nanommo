/**
 * Grid ↔ world and the arena camera framing. Pure (no three.js).
 *
 * The 10×10 grid is centred on the origin: columns run along +x (team a on
 * the left), rows along +z (row 9 nearest the camera). The camera looks at the
 * frame target from the front (+z), raised and pitched down — a broadcast
 * (FIFA-like) angle, never top-down.
 */
import type { ArenaCell } from './arena.types';

/** Cells are big: a medium monster uses well under half of one, so giants can grow tall without crowding. */
export const ARENA_CELL_M = 2.4;
export const ARENA_CAMERA_PITCH_DEG = 12;
export const ARENA_CAMERA_FOV_DEG = 40;
const GRID = 10;
/** Height the camera looks at. */
export const ARENA_LOOK_Y_M = 0.9;
/** Frame at least this many cells (columns × rows): a 1v1 never zooms in too close. */
const MIN_COLS = 4, MIN_ROWS = 3;
/** One cell of air around the occupied box. */
const MARGIN = 1;
/** Height kept in frame above the far row (heads, HUD bars). */
const HEADROOM_M = 3.2;

export function cellToWorld(cell: { row: number; column: number }): { x: number; z: number } {
  return { x: (cell.column - (GRID - 1) / 2) * ARENA_CELL_M, z: (cell.row - (GRID - 1) / 2) * ARENA_CELL_M };
}

/**
 * Where the camera looks and how far it stands back so every given cell (clamped into the grid) is in view.
 * Columns are absolute: the grid's 10 columns start at `origin` (a battle's column offset).
 * `freeFraction`: how much of the view's height is free (the chat covers the rest).
 */
export function frameCells(cells: ArenaCell[], aspect: number, origin = 0, freeFraction = 1): { targetX: number; targetZ: number; distance: number } {
  const clampTo = (lo: number) => (v: number) => Math.max(lo, Math.min(lo + GRID - 1, v));
  const cols = cells.length ? cells.map((c) => clampTo(origin)(c.column)) : [origin, origin + GRID - 1];
  const rows = cells.length ? cells.map((c) => clampTo(0)(c.row)) : [0, GRID - 1];
  const span = (values: number[], min: number, base: number) => {
    let lo = Math.min(...values) - MARGIN, hi = Math.max(...values) + MARGIN;
    const grow = Math.max(0, min - 1 - (hi - lo)) / 2;
    lo -= grow; hi += grow;
    // Never more than the whole grid (plus its margin).
    lo = Math.max(lo, base - MARGIN); hi = Math.min(hi, base + GRID - 1 + MARGIN);
    return { lo, hi };
  };
  const c = span(cols, MIN_COLS, origin), r = span(rows, MIN_ROWS, 0);
  const width = (c.hi - c.lo + 1) * ARENA_CELL_M;
  const depth = (r.hi - r.lo + 1) * ARENA_CELL_M;
  const centre = cellToWorld({ column: (c.lo + c.hi) / 2, row: (r.lo + r.hi) / 2 });
  const vfov = (ARENA_CAMERA_FOV_DEG * Math.PI) / 180;
  const pitch = (ARENA_CAMERA_PITCH_DEG * Math.PI) / 180;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  const byWidth = width / 2 / Math.tan(hfov / 2);
  const byDepth = (depth * Math.sin(pitch) + HEADROOM_M * Math.cos(pitch)) / 2 / Math.tan(vfov / 2) / freeFraction;
  return { targetX: centre.x, targetZ: centre.z, distance: Math.max(byWidth, byDepth) };
}

/** Screen height the name and bars take above a fighter's head, with some air over them. */
export const ARENA_PLATE_PX = 42;
/** The wheel's first notch: up to here the camera still promises every head and its bars in the picture. */
export const ARENA_ZOOM_STEP = 0.2;

/**
 * How far the camera must stand from the look point for every head (`y`: metres above the ground, the bars' anchor) to
 * stay in the picture with its name and bars above it. A tall monster face to face needs more than its cells do.
 * `insetPx`: what the chat covers at the bottom; the picture slides up by half of it, so the top comes that much nearer.
 */
export function headroomDistance(heads: ReadonlyArray<{ x: number; y: number; z: number }>, look: { x: number; z: number }, viewHeightPx: number, insetPx: number, yawDeg: number, pitchDeg: number): number {
  const yaw = (yawDeg * Math.PI) / 180, pitch = (pitchDeg * Math.PI) / 180;
  const top = Math.tan((ARENA_CAMERA_FOV_DEG * Math.PI) / 360) * Math.max(0.2, 1 - (insetPx + 2 * ARENA_PLATE_PX) / Math.max(1, viewHeightPx));
  let distance = 0;
  for (const head of heads) {
    const up = head.y - ARENA_LOOK_Y_M, near = (head.x - look.x) * Math.sin(yaw) + (head.z - look.z) * Math.cos(yaw);
    distance = Math.max(distance, (up * Math.cos(pitch) - near * Math.sin(pitch)) / top + up * Math.sin(pitch) + near * Math.cos(pitch));
  }
  return distance;
}

/** The player's zoom gives the headroom up little by little, from its first notch to the close shot. */
export function withHeadroom<T extends { distance: number }>(want: T, needed: number, playerZoom: number): T {
  const t = Math.max(0, Math.min(1, (playerZoom - ARENA_ZOOM_STEP) / (1 - ARENA_ZOOM_STEP)));
  const floor = needed + (Math.min(needed, ARENA_FOCUS_DISTANCE_M) - needed) * t;
  return floor > want.distance ? { ...want, distance: floor } : want;
}

/** The player's orbit (click and drag): at most this far round from the front, the painted scenery behind the grid still fills the view. */
export const ARENA_ORBIT_MAX_YAW_DEG = 70;
/** Pitch the player may drag to: from almost level to well above. */
export const ARENA_ORBIT_PITCH_RANGE_DEG: readonly [number, number] = [5, 60];

export function clampOrbit(yawDeg: number, pitchDeg: number): { yawDeg: number; pitchDeg: number } {
  return {
    yawDeg: Math.max(-ARENA_ORBIT_MAX_YAW_DEG, Math.min(ARENA_ORBIT_MAX_YAW_DEG, yawDeg)),
    pitchDeg: Math.max(ARENA_ORBIT_PITCH_RANGE_DEG[0], Math.min(ARENA_ORBIT_PITCH_RANGE_DEG[1], pitchDeg)),
  };
}

/**
 * The camera `d` metres from the look point (x, ARENA_LOOK_Y_M, z), turned `yawDeg` round it (0: from the front,
 * +z; positive: towards +x) and raised `pitchDeg` above it.
 */
export function orbitCamera(at: { x: number; z: number; d: number }, yawDeg: number, pitchDeg: number): { position: { x: number; y: number; z: number }; lookAt: { x: number; y: number; z: number } } {
  const yaw = (yawDeg * Math.PI) / 180, pitch = (pitchDeg * Math.PI) / 180;
  const flat = at.d * Math.cos(pitch);
  return {
    position: { x: at.x + flat * Math.sin(yaw), y: at.d * Math.sin(pitch) + ARENA_LOOK_Y_M, z: at.z + flat * Math.cos(yaw) },
    lookAt: { x: at.x, y: ARENA_LOOK_Y_M, z: at.z },
  };
}

/** Camera distance of the closest zoom (zoom 1): a close shot of one fighter. */
export const ARENA_FOCUS_DISTANCE_M = 7;

/**
 * The player's zoom (0: the automatic frame; 1: a close shot) towards the focused fighter's world position.
 * Zooming never pulls the camera back.
 */
export function zoomedFrame(want: { targetX: number; targetZ: number; distance: number }, focus: { x: number; z: number } | null, zoom: number): { targetX: number; targetZ: number; distance: number } {
  const z = Math.max(0, Math.min(1, zoom));
  if (!focus || z === 0) return want;
  const lerp = (a: number, b: number) => a + (b - a) * z;
  return { targetX: lerp(want.targetX, focus.x), targetZ: lerp(want.targetZ, focus.z), distance: lerp(want.distance, Math.min(want.distance, ARENA_FOCUS_DISTANCE_M)) };
}

/** Focus keys by the character they type (works on any layout); the numpad by its code (its digits type like the row's). */
const FOCUS_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '[', ']', '\\'];

/** Which living fighter a key focuses (0-based: 1…9, 0, -, =, [, ], \\ then Numpad1…5 = 0…19), null when none. */
export function arenaFocusSlot(event: { key: string; code: string }): number | null {
  const pad = /^Numpad([1-5])$/.exec(event.code);
  if (pad) return 14 + Number(pad[1]);
  if (event.code.startsWith('Numpad')) return null;
  const i = FOCUS_KEYS.indexOf(event.key);
  return i < 0 ? null : i;
}

/** The fighters the focus keys go through: the living ones, the party side first, each side in frame order. */
export function arenaFocusOrder(actors: ReadonlyArray<{ id: string; team: 'a' | 'b'; deadAtMs: number | null; fleeing: unknown }>): string[] {
  const living = actors.filter((a) => a.deadAtMs === null && !a.fleeing);
  return [...living.filter((a) => a.team === 'a'), ...living.filter((a) => a.team === 'b')].map((a) => a.id);
}

/** Real size, except a model wider than ~one cell shrinks to fit (height follows: giants still stand tall). */
export function monsterScale(nativeWidthM: number, _nativeHeightM: number): number {
  const max = 1.1 * ARENA_CELL_M;
  return nativeWidthM > max ? max / nativeWidthM : 1;
}

/**
 * Monsters whose walk and idle are flight (bee, mosquito: their clips hover) fly at this height in
 * the arena; the blob shadow stays on the ground. The wraith floats by its own build lift; the
 * field bat's model has no flight clips, so it walks.
 */
const FLYERS_M: Record<string, number> = { mutantbee: 1.2, giantmosquito: 1.2 };
/** A killed flyer drops to the ground over this long (accelerating, like a fall). */
export const ARENA_FLYER_FALL_MS = 600;

export function arenaHoverM(monsterId: string | null, deadAtMs: number | null, nowMs: number): number {
  const height = monsterId ? FLYERS_M[monsterId.replace(/^mon_/, '')] ?? 0 : 0;
  if (!height || deadAtMs === null || nowMs <= deadAtMs) return height;
  const f = Math.min(1, (nowMs - deadAtMs) / ARENA_FLYER_FALL_MS);
  return height * (1 - f * f);
}

/** Automatic camera: how long damage keeps pulling the camera (decay time constant) and how close it frames the action. */
export const ARENA_AUTO_HEAT_MS = 1800;
export const ARENA_AUTO_ZOOM = 0.45;
/** Below this much recent damage the automatic camera shows the whole fight. */
const AUTO_MIN_HEAT = 1;
const DAMAGE_STYLES = new Set(['heal', 'sp', 'miss']);

/**
 * Where the fight is hottest: every floating damage number adds heat to the fighter it lands on, and heat decays,
 * so the camera drifts towards where most damage is being dealt now instead of jumping from hit to hit.
 */
export class ArenaDamageHeat {
  private readonly heat = new Map<string, number>();
  private readonly seen = new Set<string>();
  private lastMs: number | null = null;

  /** Feed the frame's floating numbers (each counted once, by key). */
  update(feedback: ReadonlyArray<{ key: string; targetId: string; atMs: number; text: string; style: string }>, nowMs: number): void {
    const dt = this.lastMs === null ? 0 : Math.max(0, nowMs - this.lastMs);
    this.lastMs = nowMs;
    const decay = Math.exp(-dt / ARENA_AUTO_HEAT_MS);
    for (const [id, value] of this.heat) {
      const next = value * decay;
      if (next < 0.01) this.heat.delete(id); else this.heat.set(id, next);
    }
    for (const entry of feedback) {
      if (this.seen.has(entry.key) || entry.atMs > nowMs || DAMAGE_STYLES.has(entry.style)) continue;
      this.seen.add(entry.key);
      const amount = Number(String(entry.text).replace(/[^0-9.]/g, ''));
      if (!Number.isFinite(amount) || amount <= 0) continue;
      this.heat.set(entry.targetId, (this.heat.get(entry.targetId) ?? 0) + amount);
    }
    if (this.seen.size > 4000) this.seen.clear();
  }

  /** The heat-weighted centre of the living fighters (grid cells), or null when nothing is happening. */
  hotspot(actors: ReadonlyArray<{ id: string; row: number; column: number }>): { row: number; column: number } | null {
    let total = 0, row = 0, column = 0;
    for (const actor of actors) {
      const value = this.heat.get(actor.id) ?? 0;
      if (!value) continue;
      total += value; row += actor.row * value; column += actor.column * value;
    }
    return total < AUTO_MIN_HEAT ? null : { row: row / total, column: column / total };
  }

  reset(): void { this.heat.clear(); this.seen.clear(); this.lastMs = null; }
}
