import * as THREE from 'three';
import { TOWN_SCREEN_ALIGNED_ROT, townScreenToWorld } from '@nanommo/shared';
import { buildPaths, buildPaved, buildSquare, buildSquareCurb, cobbleTexture, herringboneTexture } from './town-paving';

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

  it('buildSquareCurb: a low border flush with the square, open where the paths come in; none without a curb', () => {
    const size = { w: 72, h: 72 };
    const side = 26;
    const base = { cx: 36, cz: 36, side, rot: TOWN_SCREEN_ALIGNED_ROT, pattern: 'herringbone' as const, tones: TONES };
    expect(buildSquareCurb(base)).toBeNull();
    const curb = buildSquareCurb({ ...base, curb: { width: 0.35, height: 0.14, color: '#8a857c', gap: 3 } })!;
    try {
      curb.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(curb);
      expect(box.max.y).toBeCloseTo(0.14, 4);
      expect(box.min.y).toBeCloseTo(0, 4);
      const ray = new THREE.Raycaster();
      const down = new THREE.Vector3(0, -1, 0);
      const hits = (sx: number, sy: number) => {
        const p = townScreenToWorld({ size }, sx, sy);
        ray.set(new THREE.Vector3(p.x, 1, p.z), down);
        return ray.intersectObject(curb).length > 0;
      };
      const edge = side / 2 - 0.35 / 2;
      // On the border near the corners and between corner and gap; open at each edge's midpoint; nothing inside.
      for (const [sx, sy] of [[-edge, -edge], [edge, edge], [-6, -edge], [edge, 6], [6, edge], [-edge, -6]]) expect(hits(sx, sy)).withContext(`${sx},${sy}`).toBeTrue();
      for (const [sx, sy] of [[0, -edge], [edge, 0], [0, edge], [-edge, 0], [0, 0], [5, 5]]) expect(hits(sx, sy)).withContext(`${sx},${sy}`).toBeFalse();
    } finally { curb.geometry.dispose(); (curb.material as THREE.Material).dispose(); }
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

describe('town-paving: polygons', () => {
  const area = (g: THREE.BufferGeometry) => {
    const pos = g.getAttribute('position'), idx = g.index;
    const n = idx ? idx.count : pos.count;
    const at = (k: number) => new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(k) : k);
    let sum = 0;
    for (let k = 0; k < n; k += 3) {
      const a = at(k), b = at(k + 1), c = at(k + 2);
      sum += Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2;
    }
    return sum;
  };

  it('cobbleTexture is deterministic per seed and tiles', () => {
    const a = cobbleTexture(TONES, 'caelum'), b = cobbleTexture(TONES, 'caelum'), c = cobbleTexture(TONES, 'other');
    try {
      expect(hashTexture(a)).toBe(hashTexture(b));
      expect(hashTexture(a)).not.toBe(hashTexture(c));
      expect(a.wrapS).toBe(THREE.RepeatWrapping);
      expect(a.generateMipmaps).toBeTrue();
    } finally { a.dispose(); b.dispose(); c.dispose(); }
  });

  it('buildPaved covers a diagonal band polygon (bbox and triangle area) with world-space UVs', () => {
    // A 10 m wide band along the world diagonal from (0,0) to (72,72), clipped by the square.
    const k = 5 * Math.SQRT2;
    const band: [number, number][] = [[k, 0], [72, 72 - k], [72 - k, 72], [0, k]];
    const shoelace = Math.abs(band.reduce((s, [x0, z0], i) => { const [x1, z1] = band[(i + 1) % band.length]; return s + x0 * z1 - x1 * z0; }, 0)) / 2;
    const built = buildPaved([{ poly: band, pattern: 'cobble', tones: TONES }]);
    try {
      const meshes = built.group.children as THREE.Mesh[];
      expect(meshes.length).toBe(1);
      const g = meshes[0].geometry;
      g.computeBoundingBox();
      expect(g.boundingBox!.min.x).toBeCloseTo(0, 3);
      expect(g.boundingBox!.max.x).toBeCloseTo(72, 3);
      expect(g.boundingBox!.min.z).toBeCloseTo(0, 3);
      expect(g.boundingBox!.max.z).toBeCloseTo(72, 3);
      expect(area(g)).toBeCloseTo(shoelace, 1);
      expect(shoelace).toBeGreaterThan(9.5 * 72 * Math.SQRT2 * 0.9);
      // World-space UVs: the same scale on u (x) and v (z) at every vertex.
      const uv = g.getAttribute('uv'), pos = g.getAttribute('position');
      const ratio = uv.getX(0) / pos.getX(0);
      for (let i = 1; i < pos.count; i++) if (Math.abs(pos.getX(i)) > 1) expect(uv.getX(i) / pos.getX(i)).toBeCloseTo(ratio, 5);
      expect(built.textures.length).toBe(1);
    } finally { built.dispose(); }
  });

  it('a pattern shares one material across polygons; herringbone and cobble differ', () => {
    const square: [number, number][] = [[30, 30], [42, 30], [42, 42], [30, 42]];
    const built = buildPaved([
      { poly: square, pattern: 'cobble', tones: TONES },
      { poly: square.map(([x, z]) => [x + 20, z] as [number, number]), pattern: 'cobble', tones: TONES },
      { poly: square.map(([x, z]) => [x, z + 20] as [number, number]), pattern: 'herringbone', tones: TONES },
    ]);
    try {
      expect(built.group.children.length).toBe(2);
      expect(built.textures.length).toBe(2);
    } finally { built.dispose(); }
  });
});
