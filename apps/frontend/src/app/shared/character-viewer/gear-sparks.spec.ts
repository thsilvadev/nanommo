import * as THREE from 'three';
import { shimmerOf } from './gear-glint';
import { buildSparks, starsOf } from './gear-sparks';

describe('gear sparks', () => {
  const box = () => new THREE.BoxGeometry(0.4, 0.8, 0.2, 4, 8, 2);
  const shine = (tier: number, level: number, essence?: string[]) => shimmerOf(`equip_sword_t${tier}`, 'sword-golden', level, essence);
  const quads = (g: THREE.BufferGeometry) => {
    const shape = g.getAttribute('sparkShape'), beat = g.getAttribute('sparkBeat'), p = g.getAttribute('position');
    return Array.from({ length: shape.count / 4 }, (_, q) => ({ star: shape.getZ(q * 4) === 1, offset: beat.getX(q * 4), cycle: beat.getY(q * 4), life: beat.getZ(q * 4), at: [p.getX(q * 4), p.getY(q * 4), p.getZ(q * 4)].map((v) => v.toFixed(3)).join() }));
  };
  const alive = (q: { offset: number; cycle: number; life: number }, t: number) => (t + q.offset) % q.cycle < q.life;

  it('every piece has a star at +12, tier 3 and up two and a rare one at +11; +10 and essences have none', () => {
    expect([1, 2, 3, 4].map((tier) => starsOf(shine(tier, 12)).stars)).toEqual([1, 1, 2, 2]);
    expect([1, 2, 3, 4].map((tier) => starsOf(shine(tier, 11)).stars)).toEqual([0, 0, 1, 1]);
    expect(starsOf(shine(3, 11)).rest).toBeGreaterThan(starsOf(shine(3, 12)).rest);
    for (const plain of ['', shine(4, 10), shine(4, 0, ['#ff2fc0'])]) expect(buildSparks(box(), [{ start: 0, count: box().getIndex()!.count, shimmer: plain }])).toBeNull();
  });

  it('a star shines each time in another place of its own piece, one place at a time', () => {
    const g = box(), stars = quads(buildSparks(g, [{ start: 0, count: g.getIndex()!.count, shimmer: shine(1, 12) }])!).filter((q) => q.star);
    expect(new Set(stars.map((q) => q.at)).size).toBe(stars.length);
    const seen = new Set<string>();
    for (let t = 0; t < stars[0].cycle; t += 0.1) { const lit = stars.filter((q) => alive(q, t)); expect(lit.length).toBeLessThanOrEqual(1); lit.forEach((q) => seen.add(q.at)); }
    expect(seen.size).toBe(stars.length);
  });

  it('only +12 throws sparks, and each piece keeps its own', () => {
    const g = box(), half = Math.floor(g.getIndex()!.count / 6) * 3;
    const only = (shimmer: string) => quads(buildSparks(g, [{ start: 0, count: half, shimmer }])!);
    expect(only(shine(3, 11)).some((q) => !q.star)).toBeFalse();
    expect(only(shine(3, 12)).some((q) => !q.star)).toBeTrue();
    const inside = new Set(Array.from({ length: half }, (_, i) => new THREE.Vector3().fromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute, g.getIndex()!.getX(i)).toArray().map((v) => v.toFixed(3)).join()));
    for (const q of only(shine(3, 12))) expect(inside.has(q.at)).withContext(q.at).toBeTrue();
  });
});
