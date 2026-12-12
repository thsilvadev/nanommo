import * as THREE from 'three';
import { TOWN_DECOR_KINDS } from '@nanommo/shared';
import { ARENA_TRUNK_HEIGHT_M } from '../../features/play/arena/arena-prop-layout';
import { sceneryGeometry } from './scenery-geometry';

describe('sceneryGeometry: sapopema (giant trunk under a canopy)', () => {
  it('is a town decor kind', () => {
    expect(TOWN_DECOR_KINDS).toContain('sapopema');
  });

  it('is the trunk height tall, its top is canopy (green), never a bare trunk top', () => {
    const g = sceneryGeometry('sapopema');
    g.computeBoundingBox();
    const box = g.boundingBox!;
    expect(box.max.y).toBeGreaterThan(ARENA_TRUNK_HEIGHT_M * 0.97);
    expect(box.max.y).toBeLessThan(ARENA_TRUNK_HEIGHT_M * 1.08);
    const pos = g.getAttribute('position');
    const col = g.getAttribute('color');
    expect(col).toBeDefined();
    // Every vertex within 2 m of the top is leaf-coloured (green above red and blue).
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < box.max.y - 2) continue;
      expect(col.getY(i)).withContext(`vertex ${i}`).toBeGreaterThan(col.getX(i));
      expect(col.getY(i)).toBeGreaterThan(col.getZ(i));
    }
    // The canopy sits around the trunk top: the trunk's highest point is inside the crown's span.
    expect(box.max.x - box.min.x).toBeGreaterThan(10);
  });
});
