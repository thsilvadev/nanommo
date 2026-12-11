import * as THREE from 'three';
import { EMBER_MAX_Y, EMBER_MIN_Y, TownEmbers, emberCountFor, emberPositions } from './town-embers';

describe('emberPositions', () => {
  const T = Date.UTC(2026, 11, 11, 3);

  it('is a pure function of the clock', () => {
    const a = emberPositions(T, 60, 4.8);
    const b = emberPositions(T, 60, 4.8);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(emberPositions(T + 100, 60, 4.8))).not.toEqual(Array.from(a));
  });

  it('keeps the count constant', () => {
    for (let t = 0; t < 10_000; t += 997) expect(emberPositions(T + t, 60, 4.8).length).toBe(60 * 3);
  });

  it('every ember stays within r horizontally and rises from ~0.5 to <= 6 before recycling', () => {
    const r = 4.8;
    const lowest: number[] = Array(60).fill(Infinity);
    const highest: number[] = Array(60).fill(-Infinity);
    for (let t = 0; t < 20_000; t += 16) {
      const p = emberPositions(T + t, 60, r);
      for (let i = 0; i < 60; i++) {
        const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
        expect(Math.hypot(x, z)).toBeLessThanOrEqual(r + 1e-6);
        expect(y).toBeGreaterThanOrEqual(EMBER_MIN_Y - 1e-6);
        expect(y).toBeLessThanOrEqual(EMBER_MAX_Y + 1e-6);
        lowest[i] = Math.min(lowest[i], y);
        highest[i] = Math.max(highest[i], y);
      }
    }
    expect(EMBER_MIN_Y).toBeCloseTo(0.5, 5);
    expect(EMBER_MAX_Y).toBeLessThanOrEqual(6);
    // Each ember travelled the whole climb (so it recycled at least once in 20 s).
    for (let i = 0; i < 60; i++) {
      expect(lowest[i]).toBeLessThan(EMBER_MIN_Y + 0.3);
      expect(highest[i]).toBeGreaterThan(EMBER_MIN_Y + 3);
    }
  });

  it('emberCountFor stays within 40..80', () => {
    expect(emberCountFor(3)).toBeGreaterThanOrEqual(40);
    expect(emberCountFor(4.8)).toBeGreaterThanOrEqual(40);
    expect(emberCountFor(4.8)).toBeLessThanOrEqual(80);
    expect(emberCountFor(20)).toBe(80);
  });
});

describe('TownEmbers', () => {
  it('one additive Points object whose positions follow the clock', () => {
    const embers = new TownEmbers(4.8);
    try {
      expect(embers.points.name).toBe('town-embers');
      const material = embers.points.material as THREE.PointsMaterial;
      expect(material.blending).toBe(THREE.AdditiveBlending);
      expect(material.depthWrite).toBeFalse();
      embers.update(1000);
      const pos = embers.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      expect(pos.count).toBe(emberCountFor(4.8));
      expect(Array.from(pos.array as Float32Array)).toEqual(Array.from(emberPositions(1000, pos.count, 4.8)));
      embers.update(1500);
      expect(Array.from(pos.array as Float32Array)).toEqual(Array.from(emberPositions(1500, pos.count, 4.8)));
    } finally { embers.dispose(); }
  });
});
