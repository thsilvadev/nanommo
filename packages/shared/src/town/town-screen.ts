import type { TownSceneDef } from './town-scene.types';

/** Camera yaw (deg): screen north is world (-x,-z), east (+x,-z), south (+x,+z), west (-x,+z). */
export const TOWN_SCREEN_YAW_DEG = 45;
/**
 * Catalogue `rot` (deg) that aligns a rectangle's local x with screen-right
 * (world (+1,-1)/sqrt2). TownNav's local x axis in world is (cos rot, -sin rot).
 */
export const TOWN_SCREEN_ALIGNED_ROT = 45;

const R = Math.SQRT1_2;

/** Screen offset (right = +sx, down = +sy, world units) from the town centre -> world (x, z). */
export function townScreenToWorld(def: Pick<TownSceneDef, 'size'>, sx: number, sy: number): { x: number; z: number } {
  return { x: def.size.w / 2 + (sx + sy) * R, z: def.size.h / 2 + (sy - sx) * R };
}

/** Inverse of {@link townScreenToWorld}. */
export function townWorldToScreen(def: Pick<TownSceneDef, 'size'>, x: number, z: number): { sx: number; sy: number } {
  const dx = x - def.size.w / 2;
  const dz = z - def.size.h / 2;
  return { sx: (dx - dz) * R, sy: (dx + dz) * R };
}
