import * as THREE from 'three';
import { TOWN_SCREEN_ALIGNED_ROT, townScreenToWorld } from '@nanommo/shared';
import { buildPaths, buildSquare, herringboneTexture } from './town-paving';

const TONES: [string, string, string] = ['#efe3c8', '#e6d6b4', '#d9c7a1'];

function hashTexture(texture: THREE.CanvasTexture): number {
  const canvas = texture.image as HTMLCanvasElement;
  const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) h = Math.imul(h ^ data[i], 16777619);
  return h >>> 0;
}

describe('town-paving', () => {
  it('herringboneTexture: same seed, same pixels; another seed, other pixels', () => {
    const a = herringboneTexture(TONES, 'sierra');
    const b = herringboneTexture(TONES, 'sierra');
    const c = herringboneTexture(TONES, 'other');
    try {
      expect((a.image as HTMLCanvasElement).width).toBe(512);
      expect(hashTexture(a)).toBe(hashTexture(b));
      expect(hashTexture(a)).not.toBe(hashTexture(c));
    } finally { a.dispose(); b.dispose(); c.dispose(); }
  });

  it('herringboneTexture tiles and keeps mipmaps', () => {
    const t = herringboneTexture(TONES, 'sierra');
    try {
      expect(t.wrapS).toBe(THREE.RepeatWrapping);
      expect(t.wrapT).toBe(THREE.RepeatWrapping);
      expect(t.generateMipmaps).toBeTrue();
      expect(t.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    } finally { t.dispose(); }
  });

  it('buildSquare: a screen-aligned square whose corners sit at the screen corners', () => {
    const size = { w: 72, h: 72 };
    const side = 26;
    const square = buildSquare({ cx: 36, cz: 36, side, rot: TOWN_SCREEN_ALIGNED_ROT, pattern: 'herringbone', tones: TONES });
    try {
      square.updateMatrixWorld(true);
      const position = square.geometry.getAttribute('position');
      const corners: THREE.Vector3[] = [];
      for (let i = 0; i < position.count; i++) corners.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(square.matrixWorld));
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const want = townScreenToWorld({ size }, (sx * side) / 2, (sy * side) / 2);
        const hit = corners.some(c => Math.hypot(c.x - want.x, c.z - want.z) < 1e-3);
        expect(hit).withContext(`corner ${sx},${sy}`).toBeTrue();
      }
      for (const c of corners) expect(c.y).toBeCloseTo(0.02, 5);
      expect(square.receiveShadow).toBeTrue();
      const map = (square.material as THREE.MeshStandardMaterial).map!;
      // One block ≈ 0.4 m: 32 cells of 0.2 m per texture tile.
      expect(map.repeat.x).toBeCloseTo(side / 6.4, 5);
    } finally { square.geometry.dispose(); (square.material as THREE.MeshStandardMaterial).map?.dispose(); (square.material as THREE.Material).dispose(); }
  });

  it('buildPaths: one ribbon mesh over every path, just under the square', () => {
    const mesh = buildPaths([
      { points: [[36, 50], [36, 72]], width: 2.4, color: '#b08a5a' },
      { points: [[50, 36], [60, 40], [72, 40]], width: 2, color: '#a07a4a' },
    ]);
    try {
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      expect(box.min.y).toBeCloseTo(0.015, 5);
      expect(box.max.z).toBeCloseTo(72, 1);
      expect(box.max.x).toBeGreaterThan(71);
      expect((mesh.geometry.index?.count ?? 0)).toBeGreaterThan(0);
    } finally { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }
  });
});
