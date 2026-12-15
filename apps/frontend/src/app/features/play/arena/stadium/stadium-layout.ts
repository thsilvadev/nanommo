/**
 * The tournament stadium's measures (metres). The ring's top is y = 0, where the fighters stand; the lawn
 * lies lower. x runs along the ring (team a on the left), z towards the camera. Pure (no three.js).
 */
import { ARENA_CELL_M } from '../arena-camera';

/** Slabs per side: exactly the 10 × 10 battle grid, so every joint is a cell's edge and the last one is the grid's. */
export const RING_SLABS = 10;
export const RING_HALF_M = (RING_SLABS * ARENA_CELL_M) / 2;
/** The plain strip of floor (no joints) between the grid's last joint and the curb. */
export const RING_MARGIN_M = 0.25;
/** Where the ring's floor ends and its stone curb begins (x or z = ±). */
export const RING_EDGE_M = RING_HALF_M + RING_MARGIN_M;
export const LAWN_Y = -1.2;
/** Inner face of the low walls in front of the stands (x = ±). */
export const STAND_X = 20.5;
export const STAND_FROM_Z = -27, STAND_TO_Z = 34;
/** The wall behind the lawn, with the gate in its middle. */
export const BACK_WALL_Z = -27;

/** Torches stand this far out from the ring's edge. */
const TORCH_OUT_M = RING_EDGE_M + 1.2;
/**
 * Torches: the ring's four corners (with a warm point light), the middle of its left and right edges, the back edge
 * either side of the gate's steps (one in the very middle would stand on them), and the gate. The front edge stays
 * clear so no torch hides a fighter from the camera.
 */
export const TORCH_SPOTS: ReadonlyArray<{ x: number; z: number; light: boolean }> = [
  { x: -TORCH_OUT_M, z: TORCH_OUT_M, light: true }, { x: TORCH_OUT_M, z: TORCH_OUT_M, light: true },
  { x: -TORCH_OUT_M, z: -TORCH_OUT_M, light: true }, { x: TORCH_OUT_M, z: -TORCH_OUT_M, light: true },
  { x: -TORCH_OUT_M, z: 0, light: false }, { x: TORCH_OUT_M, z: 0, light: false },
  { x: -3.4, z: -TORCH_OUT_M, light: false }, { x: 3.4, z: -TORCH_OUT_M, light: false },
  { x: -5.2, z: BACK_WALL_Z + 1.4, light: false }, { x: 5.2, z: BACK_WALL_Z + 1.4, light: false },
];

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
