import * as THREE from 'three';
import { ARENA_CAMERA_FOV_DEG, ARENA_PLATE_PX, ArenaDamageHeat, headroomDistance, withHeadroom, ARENA_CAMERA_PITCH_DEG, ARENA_CELL_M, ARENA_FLYER_FALL_MS, ARENA_FOCUS_DISTANCE_M, ARENA_ORBIT_MAX_YAW_DEG, ARENA_ORBIT_PITCH_RANGE_DEG, clampOrbit, orbitCamera, arenaFocusOrder, arenaFocusSlot, arenaHoverM, cellToWorld, frameCells, monsterScale, zoomedFrame } from './arena-camera';

const all = Array.from({ length: 100 }, (_, i) => ({ row: Math.floor(i / 10), column: i % 10 }));

describe('arena camera', () => {
  it('maps the grid centre to the world origin, columns along +x, rows along +z', () => {
    expect(cellToWorld({ row: 4.5, column: 4.5 })).toEqual({ x: 0, z: 0 });
    expect(cellToWorld({ row: 5, column: 9 }).x).toBeCloseTo(4.5 * ARENA_CELL_M, 6);
    expect(cellToWorld({ row: 9, column: 0 }).z).toBeCloseTo(4.5 * ARENA_CELL_M, 6);
  });

  it('frames a 1v1 closer than a 5v10, and a 5v10 never farther than the full grid', () => {
    const duel = frameCells([{ row: 5, column: 0 }, { row: 5, column: 9 }], 16 / 9);
    const melee = frameCells([{ row: 5, column: 4 }, { row: 5, column: 5 }], 16 / 9);
    const crowd = frameCells([...[3, 4, 5, 6, 7].map((row) => ({ row, column: 0 })), ...Array.from({ length: 10 }, (_, row) => ({ row, column: 9 }))], 16 / 9);
    const full = frameCells(all, 16 / 9);
    expect(melee.distance).toBeLessThan(duel.distance);
    expect(duel.distance).toBeLessThanOrEqual(crowd.distance);
    expect(crowd.distance).toBeLessThanOrEqual(full.distance + 1e-9);
    expect(frameCells([...all, { row: 5, column: -6 }], 16 / 9).distance).toBeCloseTo(full.distance, 6);
  });

  it('centres the frame on the occupied cells', () => {
    const f = frameCells([{ row: 5, column: 4 }, { row: 5, column: 5 }], 16 / 9);
    expect(f.targetX).toBeCloseTo(0, 6);
  });

  it('a battle laid out further right (origin) frames the same way, moved by its offset', () => {
    const here = frameCells([{ row: 5, column: 0 }, { row: 5, column: 9 }, { row: 4, column: -3 }], 16 / 9);
    const there = frameCells([{ row: 5, column: 20 }, { row: 5, column: 29 }, { row: 4, column: 17 }], 16 / 9, 20);
    expect(there.targetX - here.targetX).toBeCloseTo(20 * ARENA_CELL_M, 6);
    expect(there.distance).toBeCloseTo(here.distance, 6);
  });

  it('keeps real size but clamps a giant to its cell width', () => {
    expect(monsterScale(6, 4)).toBeCloseTo((1.1 * ARENA_CELL_M) / 6, 6);
    expect(monsterScale(0.8, 0.6)).toBe(1);
  });

  it('flying monsters (bee, mosquito) hover at 1.2 m and fall to the ground when they die; walkers stay on it', () => {
    expect(arenaHoverM('mon_mutantbee', null, 5000)).toBeCloseTo(1.2, 6);
    expect(arenaHoverM('mon_giantmosquito', null, 5000)).toBeCloseTo(1.2, 6);
    expect(arenaHoverM('mon_fieldbat', null, 5000)).toBe(0);
    expect(arenaHoverM('mon_gravelhorn', null, 5000)).toBe(0);
    expect(arenaHoverM(null, null, 5000)).toBe(0);
    // Killed at 1000: still up at the blow, falling after, on the ground once the fall is over.
    expect(arenaHoverM('mon_mutantbee', 1000, 1000)).toBeCloseTo(1.2, 6);
    const mid = arenaHoverM('mon_mutantbee', 1000, 1000 + ARENA_FLYER_FALL_MS / 2);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1.2);
    expect(arenaHoverM('mon_mutantbee', 1000, 1000 + ARENA_FLYER_FALL_MS)).toBe(0);
  });

  it('zoom 0 keeps the automatic frame; zoom 1 is a close shot centred on the focused actor', () => {
    const want = { targetX: 0, targetZ: 0, distance: 30 };
    const focus = { x: 6, z: 2 };
    expect(zoomedFrame(want, focus, 0)).toEqual(want);
    expect(zoomedFrame(want, null, 1)).toEqual(want);
    expect(zoomedFrame(want, focus, 1)).toEqual({ targetX: 6, targetZ: 2, distance: ARENA_FOCUS_DISTANCE_M });
    const half = zoomedFrame(want, focus, 0.5);
    expect(half.targetX).toBeCloseTo(3, 6);
    expect(half.distance).toBeCloseTo((30 + ARENA_FOCUS_DISTANCE_M) / 2, 6);
    // Already closer than the close shot: zooming never pulls back.
    expect(zoomedFrame({ ...want, distance: 4 }, focus, 1).distance).toBe(4);
  });

  it('focus keys: 1–9, 0, -, =, [, ], \\ then numpad 1–5 are the 1st to 20th living fighter', () => {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '[', ']', '\\'];
    keys.forEach((key, i) => expect(arenaFocusSlot({ key, code: 'X' })).withContext(key).toBe(i));
    [1, 2, 3, 4, 5].forEach((n) => expect(arenaFocusSlot({ key: String(n), code: `Numpad${n}` })).toBe(14 + n));
    expect(arenaFocusSlot({ key: '6', code: 'Numpad6' })).toBeNull();
    expect(arenaFocusSlot({ key: 'a', code: 'KeyA' })).toBeNull();
  });

  it('focus order: living fighters, the party side first', () => {
    const a = (id: string, team: 'a' | 'b', dead = false) => ({ id, team, deadAtMs: dead ? 1 : null, fleeing: null });
    expect(arenaFocusOrder([a('m1', 'b'), a('me', 'a'), a('m2', 'b', true), a('ally', 'a'), a('m3', 'b')])).toEqual(['me', 'ally', 'm1', 'm3']);
  });

  it('orbit: yaw 0 at the default pitch is the broadcast camera; yaw turns it around the look point', () => {
    const at = { x: 2, z: 1, d: 10 };
    const pitch = (ARENA_CAMERA_PITCH_DEG * Math.PI) / 180;
    const front = orbitCamera(at, 0, ARENA_CAMERA_PITCH_DEG);
    expect(front.position.x).toBeCloseTo(2, 6);
    expect(front.position.y).toBeCloseTo(10 * Math.sin(pitch) + 0.9, 6);
    expect(front.position.z).toBeCloseTo(1 + 10 * Math.cos(pitch), 6);
    expect(front.lookAt).toEqual({ x: 2, y: 0.9, z: 1 });
    const side = orbitCamera(at, 90, ARENA_CAMERA_PITCH_DEG);
    expect(side.position.x).toBeCloseTo(2 + 10 * Math.cos(pitch), 6);
    expect(side.position.z).toBeCloseTo(1, 6);
    // Same distance whatever the angles.
    const any = orbitCamera(at, 37, 40);
    expect(Math.hypot(any.position.x - 2, any.position.y - 0.9, any.position.z - 1)).toBeCloseTo(10, 6);
  });

  it('orbit stays where the painted scenery covers the view', () => {
    expect(clampOrbit(500, 500)).toEqual({ yawDeg: ARENA_ORBIT_MAX_YAW_DEG, pitchDeg: ARENA_ORBIT_PITCH_RANGE_DEG[1] });
    expect(clampOrbit(-500, -500)).toEqual({ yawDeg: -ARENA_ORBIT_MAX_YAW_DEG, pitchDeg: ARENA_ORBIT_PITCH_RANGE_DEG[0] });
    expect(clampOrbit(10, 20)).toEqual({ yawDeg: 10, pitchDeg: 20 });
  });
});

describe('headroom for tall fighters', () => {
  /** Pixels between the top of the picture and a point, through the real camera. */
  const fromTop = (p: { x: number; y: number; z: number }, look: { x: number; z: number }, d: number, height: number, yaw: number, pitch: number, inset = 0) => {
    const camera = new THREE.PerspectiveCamera(ARENA_CAMERA_FOV_DEG, 1.3, 0.1, 500), { position, lookAt } = orbitCamera({ ...look, d }, yaw, pitch);
    camera.setViewOffset(1.3 * height, height, 0, inset / 2, 1.3 * height, height);
    camera.position.set(position.x, position.y, position.z); camera.lookAt(lookAt.x, lookAt.y, lookAt.z); camera.updateMatrixWorld();
    return (0.5 - new THREE.Vector3(p.x, p.y, p.z).project(camera).y / 2) * height;
  };

  it('a treant face to face keeps its name and bars in the picture, whatever the angle and the window', () => {
    const cells = [{ row: 5, column: 4 }, { row: 5, column: 5 }];
    for (const height of [420, 830, 1200]) for (const yaw of [-70, 0, 45, 70]) for (const pitch of [5, ARENA_CAMERA_PITCH_DEG, 35, 60]) for (const tall of [5.2, 9]) for (const inset of [0, 198]) {
      const frame = frameCells(cells, 1.3), head = { ...cellToWorld(cells[1]), y: tall }, look = { x: frame.targetX, z: frame.targetZ };
      const want = withHeadroom(frame, headroomDistance([{ ...cellToWorld(cells[0]), y: 2.2 }, head], look, height, inset, yaw, pitch), 0);
      expect(fromTop(head, look, want.distance, height, yaw, pitch, inset)).withContext(`chat ${inset}, ${height}px ${yaw}/${pitch} ${tall} m`).toBeGreaterThanOrEqual(ARENA_PLATE_PX - 0.01);
    }
    const plain = frameCells(cells, 1.3);
    expect(fromTop({ ...cellToWorld(cells[1]), y: 5.2 }, { x: plain.targetX, z: plain.targetZ }, plain.distance, 830, 0, ARENA_CAMERA_PITCH_DEG, 198)).withContext('what it was').toBeLessThan(0);
  });

  it('leaves the frame of ordinary fighters alone', () => {
    const frame = frameCells([{ row: 5, column: 4 }, { row: 5, column: 5 }], 16 / 9);
    expect(withHeadroom(frame, headroomDistance([{ x: 1.2, y: 2.2, z: 1.2 }], { x: 0, z: 1.2 }, 830, 198, 0, ARENA_CAMERA_PITCH_DEG), 0)).toBe(frame);
  });

  it('holds through the first notch, then lets the player come all the way in, always closer', () => {
    const at = (zoom: number) => withHeadroom({ distance: 7 }, 16, zoom).distance;
    expect([at(0), at(0.2)]).toEqual([16, 16]);
    expect(at(0.4)).toBeLessThan(at(0.2)); expect(at(0.6)).toBeLessThan(at(0.4));
    expect(at(1)).toBeCloseTo(ARENA_FOCUS_DISTANCE_M, 6);
  });
});

describe('automatic camera heat', () => {
  const hit = (key: string, targetId: string, atMs: number, text: string, style = 'normal') => ({ key, targetId, atMs, text, style });
  const actors = [{ id: 'a', row: 2, column: 1 }, { id: 'b', row: 2, column: 8 }, { id: 'c', row: 7, column: 8 }];

  it('has no hotspot without damage, so the whole fight is framed', () => {
    const heat = new ArenaDamageHeat();
    heat.update([], 0);
    expect(heat.hotspot(actors)).toBeNull();
    heat.update([hit('h', 'a', 0, '+50', 'heal'), hit('m', 'a', 0, 'Miss', 'miss')], 10);
    expect(heat.hotspot(actors)).toBeNull();
  });

  it('leans towards where most damage lands, counting each number once', () => {
    const heat = new ArenaDamageHeat();
    heat.update([hit('1', 'b', 0, '300'), hit('2', 'a', 0, '100')], 0);
    heat.update([hit('1', 'b', 0, '300'), hit('2', 'a', 0, '100')], 16);
    const spot = heat.hotspot(actors)!;
    expect(spot.column).toBeCloseTo((8 * 300 + 1 * 100) / 400, 1);
    expect(spot.row).toBeCloseTo(2, 5);
  });

  it('lets old damage fade so the camera follows the fight as it moves', () => {
    const heat = new ArenaDamageHeat();
    heat.update([hit('1', 'a', 0, '500')], 0);
    heat.update([hit('2', 'c', 6000, '200')], 6000);
    expect(heat.hotspot(actors)!.row).toBeGreaterThan(6.5);
    heat.update([], 60_000);
    expect(heat.hotspot(actors)).toBeNull();
  });

  it('ignores numbers that have not appeared yet and dead fighters', () => {
    const heat = new ArenaDamageHeat();
    heat.update([hit('later', 'a', 5000, '999')], 0);
    expect(heat.hotspot(actors)).toBeNull();
    heat.update([hit('x', 'gone', 0, '999')], 10);
    expect(heat.hotspot(actors)).toBeNull();
  });

  it('stands further back when only part of the height is free, and only if the height decides', () => {
    const tall = [{ row: 0, column: 4 }, { row: 9, column: 5 }], wide = [{ row: 5, column: 0 }, { row: 5, column: 9 }];
    expect(frameCells(tall, 4, 0, 1)).toEqual(frameCells(tall, 4));
    expect(frameCells(tall, 4, 0, 0.5).distance).toBeCloseTo(2 * frameCells(tall, 4).distance, 6);
    expect(frameCells(wide, 1, 0, 0.77)).toEqual(frameCells(wide, 1));
    expect(frameCells(wide, 1, 0, 0.1).distance).toBeGreaterThan(frameCells(wide, 1).distance);
  });
});
