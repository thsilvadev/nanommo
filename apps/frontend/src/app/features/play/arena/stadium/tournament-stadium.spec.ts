import * as THREE from 'three';
import { ARENA_CELL_M, cellToWorld } from '../arena-camera';
import { RING_HALF_M } from './stadium-layout';
import { TournamentStadium } from './tournament-stadium';

describe('TournamentStadium', () => {
  let stadium: TournamentStadium;
  const mesh = (name: string) => stadium.group.getObjectByName(`arena:stadium:${name}`) as THREE.Mesh;
  beforeEach(() => { stadium = new TournamentStadium(1); });
  afterEach(() => stadium.dispose());

  it('puts the ring under the whole battle grid, its floor where the fighters stand', () => {
    const floor = new THREE.Box3().setFromObject(mesh('ring'));
    expect(floor.min.y).toBeCloseTo(0); expect(floor.max.y).toBeCloseTo(0);
    const corner = cellToWorld({ row: 9, column: 9 });
    expect(floor.max.x).toBeCloseTo(corner.x + ARENA_CELL_M * 1.5);
    expect(floor.max.z).toBeCloseTo(corner.z + ARENA_CELL_M * 1.5);
  });

  it('keeps everything that stands up off the ring', () => {
    const p = new THREE.Vector3();
    stadium.group.updateMatrixWorld(true);
    stadium.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.name === 'arena:dome') return;
      const position = m.geometry.getAttribute('position');
      if ((m as THREE.InstancedMesh).isInstancedMesh) return;
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld);
        if (Math.abs(p.x) < RING_HALF_M - 0.2 && Math.abs(p.z) < RING_HALF_M - 0.2 && p.y > 0.001) fail(`${m.name} stands on the ring at ${p.toArray()}`);
      }
    });
    expect(mesh('lawn')).toBeTruthy();
  });

  it('stays within the budget of an arena scene', () => {
    let triangles = 0, draws = 0;
    stadium.group.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isMesh) return;
      draws++;
      triangles += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3 * (m.isInstancedMesh ? m.count : 1);
    });
    expect(triangles).toBeLessThan(300_000);
    expect(draws).toBeLessThan(15);
  });

  it('releases its geometries, materials and textures', () => {
    const released: string[] = [];
    stadium.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.addEventListener('dispose', () => released.push(`${m.name}:geometry`));
      const material = m.material as THREE.MeshLambertMaterial;
      material.addEventListener('dispose', () => released.push(`${m.name}:material`));
      material.map?.addEventListener('dispose', () => released.push(`${m.name}:map`));
    });
    const meshes = ['ring', 'lawn', 'stone', 'brick', 'thatch', 'sign', 'emblem'].flatMap((name) => ['geometry', 'material', 'map'].map((part) => `arena:stadium:${name}:${part}`));
    stadium.dispose();
    for (const expected of meshes) expect(released).toContain(expected);
  });
});
