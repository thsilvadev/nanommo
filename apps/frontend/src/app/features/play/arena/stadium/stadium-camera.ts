/**
 * The tournament's broadcast camera: fixed on the middle of the ring, high enough to tell the rows apart,
 * with the picture shifted down so the hall stands above the fight. Pure (no three.js).
 */
import { ARENA_CAMERA_FOV_DEG, cellToWorld } from '../arena-camera';
import type { ArenaCell } from '../arena.types';
import { STAND_X } from './stadium-layout';

export const STADIUM_PITCH_DEG = 20;
/** How far below the middle of the picture the look point sits (fraction of half its height). */
export const STADIUM_LENS_SHIFT = 0.23;
/** Never closer than this: the ring, the stands and the hall stay in the picture. */
const MIN_DISTANCE_M = 27, MAX_DISTANCE_M = 90;
/** Rows a team may start on, always in frame (cells outside them open the frame up). */
const FRAMED_ROWS: readonly number[] = [2, 7];
/** The name and the bars over a fighter's head: half their width and the height kept free (CSS px, metres). */
const LABEL_HALF_PX = 46, HEAD_M = 2.6;
/** The chat covers about this much of the bottom (CSS px), at most this fraction of a short screen. */
const CHAT_PX = 176, CHAT_MAX = 0.24;
const LOOK_Y = 0.9;

/** Distance from the middle of the ring at which every given cell is clear of the edges and of the chat. */
export function stadiumFrame(cells: ArenaCell[], size: { width: number; height: number }): { targetX: number; targetZ: number; distance: number } {
  const half = Math.tan((ARENA_CAMERA_FOV_DEG * Math.PI) / 360);
  const aspect = size.width / size.height;
  const pitch = (STADIUM_PITCH_DEG * Math.PI) / 180;
  const sin = Math.sin(pitch), cos = Math.cos(pitch);
  const right = Math.max(0.3, 1 - (2 * LABEL_HALF_PX) / size.width);
  const bottom = -1 + 2 * Math.min(CHAT_MAX, CHAT_PX / size.height);
  const points = [...FRAMED_ROWS.flatMap((row) => [{ row, column: 0 }, { row, column: 9 }]), ...cells].map(cellToWorld);
  let distance = MIN_DISTANCE_M;
  for (const { x, z } of points) {
    // Along the view axis a point at (y, z) is `distance - near` away and `up` above the axis.
    const at = (y: number) => ({ near: (y - LOOK_Y) * sin + z * cos, up: (y - LOOK_Y) * cos - z * sin });
    const feet = at(0), head = at(HEAD_M);
    distance = Math.max(distance,
      feet.near + Math.abs(x) / (half * aspect * right),
      feet.near + feet.up / (half * (bottom + STADIUM_LENS_SHIFT)),
      head.near + head.up / (half * (1 + STADIUM_LENS_SHIFT)));
  }
  return { targetX: 0, targetZ: 0, distance: Math.min(MAX_DISTANCE_M, distance) };
}

/** Keeps an orbiting camera out of the stands: it comes closer to its look point instead. */
export function insideStadium<P extends { x: number; y: number; z: number }>(position: P, lookAt: P): { x: number; y: number; z: number } {
  const limit = STAND_X - 1.5;
  const dx = position.x - lookAt.x;
  const room = dx > 0 ? limit - lookAt.x : -limit - lookAt.x;
  const k = Math.abs(dx) > Math.abs(room) ? room / dx : 1;
  return { x: lookAt.x + dx * k, y: lookAt.y + (position.y - lookAt.y) * k, z: lookAt.z + (position.z - lookAt.z) * k };
}
