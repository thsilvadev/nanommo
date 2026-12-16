import * as THREE from 'three';
import { GREATSWORD_HOLDS, greatswordKeys, groundBlade, itemFrame, offHandShare } from './greatsword-pose';

const BODY = { hipY: 0.95, chestY: 1.3, headY: 1.62, hipX: 0.1 };

describe('greatswordKeys', () => {
  it('drags the sword at rest: the hand beside the dominant hip, the blade back, down and out, tip grounded', () => {
    const right = greatswordKeys('right', null, BODY);
    // The character's right is −X in body space.
    expect(right.hand.x).toBeLessThan(-BODY.hipX);
    expect(right.hand.z).toBeLessThanOrEqual(0);
    expect(right.blade.y).toBeLessThan(-0.3);
    expect(right.blade.z).toBeLessThan(-0.5);
    expect(right.blade.x).toBeLessThan(0);
    expect(right.grounded).toBe(1);
    const left = greatswordKeys('left', null, BODY);
    expect(left.hand.x).toBeCloseTo(-right.hand.x, 5);
    expect(left.blade.x).toBeCloseTo(-right.blade.x, 5);
    expect(left.knuckles.x).toBeCloseTo(-right.knuckles.x, 5);
  });

  it('turns the back of the dragging hand out, never its palm (the wrist roll is set, not left to chance)', () => {
    expect(greatswordKeys('right', null, BODY).knuckles.x).toBeLessThan(-0.5);
  });

  it('frees the off hand while dragging and puts it on the hilt for the swing', () => {
    expect(offHandShare(null)).toBe(0);
    expect(offHandShare(0)).toBe(0);
    expect(offHandShare(1)).toBe(0);
    expect(offHandShare(0.18)).toBe(1);
    expect(offHandShare(0.45)).toBe(1);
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

describe('the slash', () => {
  // The sword may only slow down at the start, at the top (the held follow-through) and at the end.
  it('holds still only in GREATSWORD_HOLDS', () => {
    expect(GREATSWORD_HOLDS).toEqual([[0, 0.02], [0.32, 0.55], [0.97, 1]]);
  });

  for (const side of ['right', 'left'] as const) {
    it(`never stops mid-swing (${side}-handed): the hand keeps at least 25% of the stretch's mean speed`, () => {
      for (const [from, to] of [[0.03, 0.31], [0.56, 0.96]]) {
        const dp = 0.005;
        const speeds: number[] = [];
        for (let p = from; p < to - 1e-9; p += dp) {
          speeds.push(greatswordKeys(side, p + dp, BODY).hand.distanceTo(greatswordKeys(side, p, BODY).hand) / dp);
        }
        const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
        const slowest = Math.min(...speeds);
        expect(slowest).withContext(`${from}..${to}: slowest ${slowest.toFixed(3)} vs mean ${mean.toFixed(3)} m/slash`).toBeGreaterThanOrEqual(0.25 * mean);
      }
    });
  }

  it('turns the torso only a little at rest, towards the dragged blade', () => {
    const right = greatswordKeys('right', null, BODY);
    expect(right.twist).toBeLessThan(0);
    expect(right.twist).toBeGreaterThan(-0.25);
    expect(greatswordKeys('left', null, BODY).twist).toBeCloseTo(-right.twist, 6);
  });
});

describe('itemFrame', () => {
  it('puts the item +Y on the blade and its −Z (the back of the hand) towards the knuckles, squared', () => {
    const blade = new THREE.Vector3(0.3, -0.5, 0.8).normalize();
    const q = itemFrame(blade, new THREE.Vector3(-0.3, 0.8, 0.5));
    const y = new THREE.Vector3(0, 1, 0).applyQuaternion(q), back = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    expect(y.distanceTo(blade)).toBeLessThan(1e-6);
    expect(back.dot(blade)).toBeCloseTo(0, 6);
    expect(back.y).toBeGreaterThan(0.5);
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
