import * as THREE from 'three';
import { ARENA_CELL_M, cellToWorld } from '../arena-camera';
import { RING_HALF_M, RING_MARGIN_M, TORCH_SPOTS } from './stadium-layout';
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
    expect(RING_HALF_M).toBeCloseTo(corner.x + ARENA_CELL_M / 2);
    expect(floor.max.x - floor.min.x).toBeCloseTo(2 * (RING_HALF_M + RING_MARGIN_M));
    expect(floor.max.z - floor.min.z).toBeCloseTo(2 * (RING_HALF_M + RING_MARGIN_M));
    expect(floor.max.z).toBeCloseTo(corner.z + ARENA_CELL_M / 2 + RING_MARGIN_M);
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

  it('has a torch per spot and four torch lights, dark until just before nightfall (145 s), burning at night, out again at dawn', () => {
    const flames = stadium.group.getObjectByName('arena:stadium:torch-flames') as THREE.InstancedMesh;
    const lights: THREE.PointLight[] = [];
    stadium.group.traverse((o) => { if ((o as THREE.PointLight).isPointLight) lights.push(o as THREE.PointLight); });
    expect(flames.count).toBe(TORCH_SPOTS.length);
    expect(lights.length).toBe(4);
    stadium.update(1_000_000, 10_000);
    expect(flames.visible).toBeFalse();
    expect(lights.every((l) => l.intensity === 0)).toBeTrue();
    stadium.update(1_000_000, 140_000);
    expect(flames.visible).toBeFalse();
    stadium.update(1_000_000, 180_000);
    expect(flames.visible).toBeTrue();
    expect(lights.every((l) => l.intensity > 0)).toBeTrue();
    stadium.update(1_000_000, 245_000);
    expect(flames.visible).toBeFalse();
    expect(lights.every((l) => l.intensity === 0)).toBeTrue();
  });

  it('follows the battle clock from noon to night', () => {
    stadium.update(1_000_000, 0);
    const noonSun = stadium.sun.intensity, noonSky = stadium.background;
    stadium.update(1_000_000, 125_000);
    expect(stadium.sun.intensity).toBeLessThan(noonSun);
    expect(stadium.background).not.toBe(noonSky);
    stadium.update(1_000_000, null);
    expect(stadium.sun.intensity).toBe(noonSun);
  });

  it('shows the moon in the sky behind the gate at night and lights the ring from it', () => {
    const u = (stadium as any).sky.material.uniforms;
    stadium.update(1_000_000, 0);
    expect(u['uMoon'].value).toBe(0);
    const noonDir = stadium.sun.position.clone().normalize();
    stadium.update(1_000_000, 180_000);
    expect(u['uMoon'].value).toBe(1);
    const moon: THREE.Vector3 = u['uMoonDir'].value;
    expect(moon.z).toBeLessThan(0);
    expect(Math.abs(moon.x)).toBeLessThan(0.3);
    expect(moon.y).toBeGreaterThan(0);
    // The moonlight comes from behind the gate near the moon's bearing (within 10°), higher up (the hall's shadow stays off the ring).
    const light = stadium.sun.position.clone().sub(stadium.sun.target.position).normalize();
    expect(light.z).toBeLessThan(0);
    expect(new THREE.Vector2(light.x, light.z).normalize().dot(new THREE.Vector2(moon.x, moon.z).normalize())).toBeGreaterThan(Math.cos((10 * Math.PI) / 180));
    expect(light.y).toBeGreaterThan(moon.y);
    expect(stadium.sun.color.getHexString()).toBe(new THREE.Color('#9fb4ff').getHexString());
    stadium.update(1_000_000, 300_000);
    expect(u['uMoon'].value).toBe(0);
    expect(stadium.sun.position.clone().normalize().distanceTo(noonDir)).toBeLessThan(1e-3);
  });

  it('turns the light towards the moon smoothly, without steps', () => {
    const seen = new Set<string>();
    for (let ms = 90_000; ms <= 150_000; ms += 500) { stadium.update(1_000_000 + ms, ms); seen.add(stadium.sun.position.toArray().map((v) => v.toFixed(2)).join()); }
    // Turning in 8 steps gave at most 9 positions; a smooth turn moves on almost every frame sampled.
    expect(seen.size).toBeGreaterThan(30);
  });

  it('dresses the fans of each side in their team colour and lifts them on their cheer, only during a match', () => {
    const fans = (stadium as any).fans;
    stadium.update(1000, 5000, { teams: ['#c16859', '#79a8ca'], swellA: 1, swellB: 0 });
    expect(fans.on.value).toBe(1);
    expect(fans.teamA.value.getHexString()).toBe(new THREE.Color('#c16859').getHexString());
    expect(fans.teamB.value.getHexString()).toBe(new THREE.Color('#79a8ca').getHexString());
    expect(fans.swellA.value).toBe(1); expect(fans.swellB.value).toBe(0);
    stadium.update(2000, null);
    expect(fans.on.value).toBe(0);
    expect(fans.swellA.value).toBe(0);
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
