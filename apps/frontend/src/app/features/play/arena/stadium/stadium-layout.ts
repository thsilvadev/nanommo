/**
 * The tournament stadium's measures (metres). The ring's top is y = 0, where the fighters stand; the lawn
 * lies lower. x runs along the ring (team a on the left), z towards the camera. Pure (no three.js).
 */
import { ARENA_CELL_M } from '../arena-camera';

/** Slabs per side: the 10 × 10 battle grid plus one slab of border, so every joint is a cell's edge. */
export const RING_SLABS = 12;
export const RING_HALF_M = (RING_SLABS * ARENA_CELL_M) / 2;
export const LAWN_Y = -1.2;
/** Inner face of the low walls in front of the stands (x = ±). */
export const STAND_X = 20.5;
export const STAND_FROM_Z = -27, STAND_TO_Z = 34;
/** The wall behind the lawn, with the gate in its middle. */
export const BACK_WALL_Z = -27;

/** Seeded random numbers (mulberry32): the stadium looks the same for everyone, every time. */
export function stadiumRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
