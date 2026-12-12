import * as THREE from 'three';
import { ARENA_CAMERA_FOV_DEG, cellToWorld, orbitCamera } from '../arena-camera';
import { STADIUM_LENS_SHIFT, STADIUM_PITCH_DEG, insideStadium, stadiumFrame } from './stadium-camera';
import { STAND_X } from './stadium-layout';

function project(cell: { row: number; column: number }, y: number, size: { width: number; height: number }, cells = [cell]) {
  const frame = stadiumFrame(cells, size);
  const camera = new THREE.PerspectiveCamera(ARENA_CAMERA_FOV_DEG, size.width / size.height, 0.5, 400);
  const { position, lookAt } = orbitCamera({ x: frame.targetX, z: frame.targetZ, d: frame.distance }, 0, STADIUM_PITCH_DEG);
  camera.position.set(position.x, position.y, position.z);
  camera.lookAt(lookAt.x, lookAt.y, lookAt.z);
  camera.updateMatrixWorld();
  const at = cellToWorld(cell);
  const p = new THREE.Vector3(at.x, y, at.z).project(camera);
  return { x: p.x, y: p.y - STADIUM_LENS_SHIFT };
}

describe('stadium camera', () => {
  for (const size of [{ width: 1850, height: 845 }, { width: 1280, height: 620 }, { width: 900, height: 900 }, { width: 390, height: 700 }]) {
    it(`keeps fighters clear of the edges and of the chat at ${size.width}×${size.height}`, () => {
      const chatTop = -1 + 2 * Math.min(0.24, 176 / size.height);
      for (const cell of [{ row: 0, column: 0 }, { row: 7, column: 9 }, { row: 9, column: 5 }, { row: 9, column: 0 }]) {
        const feet = project(cell, 0, size), head = project(cell, 2.6, size);
        expect(feet.y).withContext(JSON.stringify(cell)).toBeGreaterThanOrEqual(chatTop - 1e-6);
        expect(head.y).toBeLessThan(1);
        expect(Math.abs(feet.x) * size.width / 2 + 40).toBeLessThan(size.width / 2);
      }
    });
  }

  it('is the same centred shot wherever the teams fight', () => {
    const size = { width: 1850, height: 845 };
    const start = stadiumFrame([{ row: 3, column: 0 }, { row: 7, column: 9 }], size);
    expect(stadiumFrame([{ row: 5, column: 8 }, { row: 5, column: 9 }], size)).toEqual(start);
    expect(start.targetX).toBe(0);
  });

  it('never turns into the stands', () => {
    const { position, lookAt } = orbitCamera({ x: 10.8, z: 0, d: 20 }, 70, 12);
    expect(position.x).toBeGreaterThan(STAND_X);
    const kept = insideStadium(position, lookAt);
    expect(kept.x).toBeLessThan(STAND_X);
    expect(kept.x).toBeGreaterThan(lookAt.x);
    const inside = orbitCamera({ x: 0, z: 0, d: 12 }, -30, 20);
    expect(insideStadium(inside.position, inside.lookAt)).toEqual(inside.position);
  });
});
