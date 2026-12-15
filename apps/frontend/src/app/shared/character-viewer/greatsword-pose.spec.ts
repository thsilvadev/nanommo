import * as THREE from 'three';
import { greatswordKeys, groundBlade } from './greatsword-pose';

const BODY = { hipY: 0.95, chestY: 1.3, headY: 1.62, hipX: 0.1 };

describe('greatswordKeys', () => {
  it('holds the sword at the hip opposite the dominant hand, blade down and back', () => {
    const right = greatswordKeys('right', null, BODY);
    // The character's left is +X in body space: a right-hander holds on the left hip.
    expect(right.hand.x).toBeGreaterThan(0.05);
    expect(right.hand.z).toBeGreaterThan(0);
    expect(right.blade.y).toBeLessThan(-0.3);
    expect(right.blade.z).toBeLessThan(0);
    expect(right.blade.x).toBeGreaterThan(0); // trailing on that same side
    expect(right.grounded).toBe(1);
    const left = greatswordKeys('left', null, BODY);
    expect(left.hand.x).toBeCloseTo(-right.hand.x, 5);
    expect(left.blade.x).toBeCloseTo(-right.blade.x, 5);
  });

  it('rises across the body: in front early (the hit), high on the dominant side at the top', () => {
    const front = greatswordKeys('right', 0.18, BODY);
    expect(front.blade.z).toBeGreaterThan(0.5);
    expect(front.grounded).toBe(0);
    const top = greatswordKeys('right', 0.32, BODY);
    expect(top.blade.y).toBeGreaterThan(0.5);
    expect(top.hand.x).toBeLessThan(0); // right-hander ends on the right (−X)
    expect(top.hand.y).toBeGreaterThan(BODY.chestY);
    expect(top.twist).toBeLessThan(0);
    expect(greatswordKeys('left', 0.32, BODY).hand.x).toBeGreaterThan(0);
  });

  it('comes back to the hold at the end of the swing, and every blade is a unit vector', () => {
    const hold = greatswordKeys('right', null, BODY);
    const end = greatswordKeys('right', 1, BODY);
    expect(end.hand.distanceTo(hold.hand)).toBeLessThan(1e-6);
    expect(end.blade.distanceTo(hold.blade)).toBeLessThan(1e-6);
    for (let p = 0; p <= 1; p += 0.05) expect(greatswordKeys('right', p, BODY).blade.length()).toBeCloseTo(1, 5);
  });
});

describe('groundBlade', () => {
  it('pitches the blade so its tip rests on the ground, keeping its heading', () => {
    const hand = new THREE.Vector3(0.1, 0.95, 0.15);
    const blade = groundBlade(hand, new THREE.Vector3(0.3, -0.5, -0.8).normalize(), 1.3);
    expect(hand.y + blade.y * 1.3).toBeCloseTo(0.02, 4);
    expect(blade.length()).toBeCloseTo(1, 5);
    expect(Math.atan2(blade.x, blade.z)).toBeCloseTo(Math.atan2(0.3, -0.8), 5);
  });

  it('never points the blade up or straight down, even out of reach of the ground', () => {
    expect(groundBlade(new THREE.Vector3(0, 3, 0), new THREE.Vector3(0, -1, -1).normalize(), 1).y).toBeGreaterThanOrEqual(-0.98);
    expect(groundBlade(new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, -1, -1).normalize(), 2).y).toBeLessThan(0);
  });
});
