/**
 * The tournament's broadcast camera: fixed on the middle of the ring, high enough to tell the rows apart,
 * with the picture shifted down so the hall stands above the fight. Pure (no three.js).
 */
import { ARENA_CAMERA_FOV_DEG, cellToWorld } from '../arena-camera';
import type { ArenaCell } from '../arena.types';
import { STAND_X } from './stadium-layout';

export const STADIUM_PITCH_DEG = 17;
/** Never closer than this: the ring, the stands and the hall stay in the picture. */
const MIN_DISTANCE_M = 27, MAX_DISTANCE_M = 90;
/**
 * How far the picture slides down (fraction of half its height), as much as the chat allows: less crops the
 * hall's board, more leaves only sky over it.
 */
const MIN_LENS = 0.04, MAX_LENS = 0.3;
/** Rows a team may start on, always in frame (cells outside them open the frame up). */
const FRAMED_ROWS: readonly number[] = [2, 7];
/** Half the width of the name and the bars over a fighter's head (CSS px). */
const LABEL_HALF_PX = 46;
/** The bottom of the picture that the chat covers (`--chat-height` in tournament.component.css, less the little that feet may dip behind it). */
export function stadiumChatCover(height: number): number { return Math.min(0.36, 190 / height); }
const LOOK_Y = 0.9;

export interface StadiumFrame { targetX: number; targetZ: number; distance: number; /** Slide of the picture, see MIN_LENS. */ lens: number }

/** The shot of the whole ring in which every given cell is clear of the side edges and of the chat. */
export function stadiumFrame(cells: ArenaCell[], size: { width: number; height: number }): StadiumFrame {
  const half = Math.tan((ARENA_CAMERA_FOV_DEG * Math.PI) / 360);
  const aspect = size.width / size.height;
  const pitch = (STADIUM_PITCH_DEG * Math.PI) / 180;
  const sin = Math.sin(pitch), cos = Math.cos(pitch);
  const right = Math.max(0.3, 1 - (2 * LABEL_HALF_PX) / size.width);
  const bottom = -1 + 2 * stadiumChatCover(size.height);
  // A fighter's feet are `distance - near` metres away along the view axis and `up` metres above it.
  const feet = [...FRAMED_ROWS.flatMap((row) => [{ row, column: 0 }, { row, column: 9 }]), ...cells].map(cellToWorld)
    .map(({ x, z }) => ({ x, near: -LOOK_Y * sin + z * cos, up: -LOOK_Y * cos - z * sin }));
  let distance = MIN_DISTANCE_M;
  for (const { x, near, up } of feet) {
    distance = Math.max(distance, near + Math.abs(x) / (half * aspect * right), near + up / (half * (bottom + MIN_LENS)));
  }
  distance = Math.min(MAX_DISTANCE_M, distance);
  const lens = Math.min(MAX_LENS, ...feet.map(({ near, up }) => up / (half * (distance - near)) - bottom));
  return { targetX: 0, targetZ: 0, distance, lens: Math.max(0, lens) };
}

/** Keeps an orbiting camera out of the stands: it comes closer to its look point instead. */
export function insideStadium<P extends { x: number; y: number; z: number }>(position: P, lookAt: P): { x: number; y: number; z: number } {
  const limit = STAND_X - 1.5;
  const dx = position.x - lookAt.x;
  const room = dx > 0 ? limit - lookAt.x : -limit - lookAt.x;
  const k = Math.abs(dx) > Math.abs(room) ? room / dx : 1;
  return { x: lookAt.x + dx * k, y: lookAt.y + (position.y - lookAt.y) * k, z: lookAt.z + (position.z - lookAt.z) * k };
}
