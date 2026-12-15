import { RING_HALF_M, RING_MARGIN_M, RING_SLABS, TORCH_SPOTS } from './stadium-layout';
import { RING_WEAR, ringSlabArea } from './stadium-textures';

describe('stadium layout', () => {
  it('makes the ring exactly the 10 × 10 battle grid, with a plain margin before the curb', () => {
    expect(RING_SLABS).toBe(10);
    expect(RING_HALF_M).toBe(12);
    expect(RING_MARGIN_M).toBe(0.25);
  });

  it('keeps every torch off the ring and off its front edge', () => {
    const edge = RING_HALF_M + RING_MARGIN_M;
    for (const { x, z } of TORCH_SPOTS) {
      expect(Math.abs(x) > edge || Math.abs(z) > edge).withContext(`torch at ${x}, ${z}`).toBeTrue();
      expect(z > RING_HALF_M && Math.abs(x) < RING_HALF_M).withContext(`torch at ${x}, ${z} on the front edge`).toBeFalse();
    }
  });

  it('puts torches at the corners (with light) and by the middle of the back, left and right edges', () => {
    const at = RING_HALF_M + RING_MARGIN_M + 1.2;
    const lit = TORCH_SPOTS.filter((s) => s.light).map(({ x, z }) => [x, z]);
    expect(lit).toEqual([[-at, at], [at, at], [-at, -at], [at, -at]]);
    expect(TORCH_SPOTS.some(({ x, z }) => x === -at && z === 0)).toBeTrue();
    expect(TORCH_SPOTS.some(({ x, z }) => x === at && z === 0)).toBeTrue();
    expect(TORCH_SPOTS.filter(({ x, z }) => z === -at && Math.abs(x) < 4).length).toBeGreaterThan(0);
  });
});

describe('ring texture', () => {
  const size = 2048, edge = RING_HALF_M + RING_MARGIN_M;

  it('lays RING_SLABS + 1 joints per axis inside the slabs, none on the plain margin', () => {
    const { from, to, joints } = ringSlabArea(size);
    expect(from).toBeCloseTo((size * RING_MARGIN_M) / (2 * edge), 5);
    expect(to).toBeCloseTo(size - from, 5);
    expect(joints.length).toBe(RING_SLABS + 1);
    expect(joints[0]).toBeCloseTo(from, 5);
    expect(joints[RING_SLABS]).toBeCloseTo(to, 5);
    for (const at of joints) { expect(at).toBeGreaterThanOrEqual(from - 1e-6); expect(at).toBeLessThanOrEqual(to + 1e-6); }
  });

  it('keeps the same wear as before: 46 cracks, 42 chips, 70 worn patches, 120 grime blotches', () => {
    expect(RING_WEAR).toEqual({ cracks: 46, chips: 42, worn: 70, grime: 120 });
  });
});
