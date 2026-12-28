import assert from 'node:assert/strict';
import test from 'node:test';
import { readTargetBody, readTargetSkeleton } from '../lib/skeleton.mjs';
import { knightArmour } from '../lib/knight.mjs';

for (const sex of ['male', 'female']) {
  const target = await readTargetSkeleton(sex), body = await readTargetBody(sex), armour = await knightArmour(target);
  const points = (piece) => Array.from({ length: piece.position.length / 3 }, (_, i) => piece.position.subarray(i * 3, i * 3 + 3));
  const named = (name) => armour.plates.filter((p) => p.material.name === `knight:${name}`);
  const mean = (list, k) => list.reduce((a, p) => a + p[k], 0) / list.length;

  test(`${sex}: the neck is free: no steel on it, only the suit's low collar`, () => {
    const [, neck, z] = target.pos('neck_01');
    for (const piece of armour.plates) for (const p of points(piece)) if (Math.abs(p[0]) < 0.08) assert.ok(p[1] < neck, `${piece.material.name} at ${p[1] - neck}`);
    for (const p of points(armour.suit)) if (Math.abs(p[0]) < 0.08) assert.ok(p[1] < neck + (p[2] > z + 0.03 ? 0.05 : 0.06), `collar at ${p[1] - neck}`);
  });

  test(`${sex}: the pauldrons sit over the shoulders, not in front of them`, () => {
    const caps = named('pauldron');
    assert.equal(caps.length, 2);
    for (const cap of caps) {
      const ps = points(cap), shoulder = target.pos(mean(ps, 0) > 0 ? 'upperarm_l' : 'upperarm_r');
      assert.ok(Math.abs(mean(ps, 2) - shoulder[2]) < 0.025, `z ${mean(ps, 2) - shoulder[2]}`);
      assert.ok(Math.abs(mean(ps, 0) - shoulder[0]) < 0.05);
      assert.ok(mean(ps, 1) > shoulder[1]);
    }
  });

  test(`${sex}: the suit follows our own body, a few millimetres off the skin`, () => {
    const cells = new Map(), key = (p) => [0, 1, 2].map((k) => Math.round(p[k] / 0.03)).join();
    for (let i = 0; i < body.count; i++) { const p = body.positions.subarray(i * 3, i * 3 + 3); const k = key(p); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
    for (const p of points(armour.suit)) {
      let best = Infinity;
      for (const dx of [-0.03, 0, 0.03]) for (const dy of [-0.03, 0, 0.03]) for (const dz of [-0.03, 0, 0.03]) for (const q of cells.get(key([p[0] + dx, p[1] + dy, p[2] + dz])) ?? []) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      assert.ok(best < 0.025, `${best} at ${[...p]}`);
    }
  });

  test(`${sex}: left and right mirror each other, and every weight sums to one`, () => {
    const all = armour.plates.flatMap(points);
    assert.ok(Math.abs(Math.max(...all.map((p) => p[0])) + Math.min(...all.map((p) => p[0]))) < 0.01);
    for (const piece of [armour.suit, armour.hands, ...armour.plates]) for (let i = 0; i < piece.weights.length; i += 4) {
      const sum = piece.weights[i] + piece.weights[i + 1] + piece.weights[i + 2] + piece.weights[i + 3];
      assert.ok(Math.abs(sum - 1) < 0.02, `${piece.material.name} ${sum}`);
    }
  });
}
