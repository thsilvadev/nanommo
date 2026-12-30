import * as THREE from 'three';
import { LEVEL_UP_MS, LEVEL_UP_WAIT_MS, LevelUpLayer, levelUpFrame } from './level-up-layer';

describe('The light of a level up', () => {
  const camera = new THREE.PerspectiveCamera(30, 1); camera.position.set(0, 5, 20);
  const body = { x: 2, y: 0, z: 1, head: 1.8 };

  it('starts and ends dark, and shows its rings one after another', () => {
    for (const t of [0, LEVEL_UP_MS]) { const f = levelUpFrame(t); expect([f.pillar, f.text, ...f.rings.map((r) => r.alpha)].every((v) => v === 0)).withContext(String(t)).toBeTrue(); }
    expect(levelUpFrame(500).pillar).toBeGreaterThan(0.7);
    expect(levelUpFrame(300).rings.map((r) => r.alpha > 0)).toEqual([true, false, false]);
    expect(levelUpFrame(900, true).rings).toEqual([]);
  });

  it('waits for the body, follows it, and goes by itself', () => {
    const layer = new LevelUpLayer();
    layer.play('me', 'Nível 8', 0);
    layer.update(1000, camera, 600, () => null);
    expect(layer.group.children[0].visible).toBeFalse();
    layer.update(1100, camera, 600, () => body);
    layer.update(1500, camera, 600, () => ({ ...body, x: 5 }));
    expect(layer.group.children[0].visible).toBeTrue();
    expect(layer.group.children[0].position.x).toBe(5);
    layer.play('me', 'Nível 9', 1600);
    expect(layer.count()).toBe(1);
    layer.update(1700, camera, 600, () => body);
    layer.update(1700 + LEVEL_UP_MS, camera, 600, () => body);
    expect(layer.count()).toBe(0);
    layer.play('ghost', 'x', 0);
    layer.update(LEVEL_UP_WAIT_MS + 1, camera, 600, () => null);
    expect(layer.count()).toBe(0);
    layer.dispose();
  });
});
