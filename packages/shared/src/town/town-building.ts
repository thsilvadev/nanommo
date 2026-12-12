import type { TownObstacle, TownSceneDef } from './town-scene.types';

/** Default wall thickness of a `building`, in metres. */
export const TOWN_BUILDING_WALL_THICKNESS = 0.5;

/** Local-frame point of the building's rotation (same maths as town-nav). */
function toLocal(o: TownObstacle, px: number, pz: number): [number, number] {
  const q = (((o.rot ?? 0) % 360) + 360) % 360;
  let cos: number;
  let sin: number;
  if (q === 0) { cos = 1; sin = 0; } else if (q === 90) { cos = 0; sin = 1; } else if (q === 180) { cos = -1; sin = 0; } else if (q === 270) { cos = 0; sin = -1; } else {
    const a = (q * Math.PI) / 180;
    cos = Math.cos(a); sin = Math.sin(a);
  }
  const dx = px - o.x;
  const dz = pz - o.z;
  return [dx * cos - dz * sin, dx * sin + dz * cos];
}

const isRound = (o: TownObstacle): boolean => o.shape === 'round';
const thickness = (o: TownObstacle): number => o.wallThickness ?? TOWN_BUILDING_WALL_THICKNESS;

/** Unit outward normal of the door in world xz (0 deg = +z, 90 deg = +x). */
function doorNormal(o: TownObstacle): [number, number] {
  const a = ((o.door?.angleDeg ?? 0) * Math.PI) / 180;
  return [Math.sin(a), Math.cos(a)];
}

/** Whether (px, pz) is inside the outer footprint grown by `grow` (negative shrinks). */
function insideFootprint(o: TownObstacle, px: number, pz: number, grow: number): boolean {
  if (isRound(o)) {
    const rr = (o.r ?? 1) + grow;
    if (rr < 0) return false;
    const dx = px - o.x;
    const dz = pz - o.z;
    return dx * dx + dz * dz <= rr * rr;
  }
  const [lx, lz] = toLocal(o, px, pz);
  return Math.abs(lx) <= (o.w ?? 0) / 2 + grow && Math.abs(lz) <= (o.d ?? 0) / 2 + grow;
}

/** Point where the door's axis meets the outer wall. */
export function buildingDoorCenter(o: TownObstacle): { x: number; z: number } {
  const [nx, nz] = doorNormal(o);
  if (isRound(o)) {
    const r = o.r ?? 1;
    return { x: o.x + nx * r, z: o.z + nz * r };
  }
  // Direction in the rotated local frame: toLocal of the offset (o + n) minus the origin.
  const [lx, lz] = toLocal(o, o.x + nx, o.z + nz);
  const tx = Math.abs(lx) > 1e-9 ? (o.w ?? 0) / 2 / Math.abs(lx) : Infinity;
  const tz = Math.abs(lz) > 1e-9 ? (o.d ?? 0) / 2 / Math.abs(lz) : Infinity;
  const t = Math.min(tx, tz);
  return { x: o.x + nx * t, z: o.z + nz * t };
}

/** True when (px, pz) is inside the interior (the outer footprint minus the wall thickness). */
export function buildingContains(o: TownObstacle, px: number, pz: number): boolean {
  if (o.kind !== 'building') return false;
  return insideFootprint(o, px, pz, -thickness(o));
}

/** The door's outward normal points within 45 degrees of screen-south (n . (1,1)/sqrt2 >= 0.707). */
export function buildingDoorFacesCamera(o: TownObstacle): boolean {
  const [nx, nz] = doorNormal(o);
  return (nx + nz) / Math.SQRT2 >= 0.707;
}

export function buildingOf(def: TownSceneDef, id: string): TownObstacle | undefined {
  return def.obstacles.find(o => o.kind === 'building' && o.id === id);
}

/**
 * Walk-grid blocking of a building: the wall band (outer footprint + clearance
 * down to the inner footprint - clearance), except the door gap. The interior is free.
 */
export function buildingCovers(o: TownObstacle, px: number, pz: number, clearance: number): boolean {
  if (!insideFootprint(o, px, pz, clearance)) return false;
  if (insideFootprint(o, px, pz, -thickness(o) - clearance)) return false;
  if (o.door) {
    const [nx, nz] = doorNormal(o);
    const dx = px - o.x;
    const dz = pz - o.z;
    const along = dx * nx + dz * nz;
    const across = dx * -nz + dz * nx;
    if (along > 0 && Math.abs(across) <= o.door.width / 2) return false;
  }
  return true;
}
