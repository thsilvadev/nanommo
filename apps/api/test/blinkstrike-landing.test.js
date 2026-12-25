// Blink Strike (skillRulesVersion 1): lands behind the target, else left, right, front, then a free diagonal
// (back-left, back-right, front-left, front-right); with none free it fails like a Miss (SP and cooldown spent, no jump).
// Inputs without the flag replay exactly as before.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/blinkstrike-landing.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const shared = require(path.resolve(__dirname, '../../../packages/shared/dist'));
const { blinkScenario, strip } = require('./support/skill-rules-scenarios');
const legacy = require('./fixtures/skill-rules-legacy.json');
const P = (row, column) => ({ row, column });

// Pure order: caster west of the target (same row) → front = west, behind = east.
assert.deepEqual(shared.blinkLandingOrder(P(5, 2), P(5, 5)), [P(5, 6), P(4, 5), P(6, 5), P(5, 4), P(4, 6), P(6, 6), P(4, 4), P(6, 4)]);
// Target on the east edge: off-grid cells are dropped, never "free".
assert.ok(shared.blinkLandingOrder(P(5, 2), P(5, 9)).every(p => p.column <= 9));
assert.equal(shared.blinkLandingOrder(P(5, 2), P(5, 9)).length, 5);
// Diagonal approach: caster south-west → front = SW, behind = NE.
assert.deepEqual(shared.blinkLandingOrder(P(8, 2), P(5, 5))[0], P(4, 6));

const run = (blocked, flag = 1) => shared.simulateBattleV2(blinkScenario(blocked, { skillRulesVersion: flag }));
const landing = result => result.events.find(e => e.action === 'move' && e.payload.reason === 'blinkstrike')?.payload.to;
const strike = result => result.events.find(e => e.action === 'use_skill' && e.payload.skillId === 'blinkstrike');

assert.deepEqual(landing(run([])), P(5, 6), 'behind when free');
assert.deepEqual(landing(run([[5, 6]])), P(4, 5), 'left when behind is taken');
assert.deepEqual(landing(run([[5, 6], [4, 5]])), P(6, 5), 'right next');
assert.deepEqual(landing(run([[5, 6], [4, 5], [6, 5]])), P(5, 4), 'front next');
assert.deepEqual(landing(run([[5, 6], [4, 5], [6, 5], [5, 4]])), P(4, 6), 'back-left diagonal');
assert.deepEqual(landing(run([[5, 6], [4, 5], [6, 5], [5, 4], [4, 6], [6, 6], [4, 4]])), P(6, 4), 'last free diagonal');
assert.equal(strike(run([])).payload.hit, true);

// Everything taken → a Miss: no move, no damage, SP and cooldown still spent.
const all = [[5, 6], [4, 5], [6, 5], [5, 4], [4, 6], [6, 6], [4, 4], [6, 4]];
const failed = run(all);
assert.equal(landing(failed), undefined);
const miss = strike(failed);
assert.equal(miss.payload.hit, false);
assert.equal(miss.payload.damage, 0);
assert.equal(miss.payload.reason, 'blink_blocked');
assert.ok(miss.payload.cooldown?.durationTicks > 0, 'cooldown spent');
assert.equal(miss.actorStates.target.hp, 5000, 'no damage');
assert.deepEqual(miss.actorStates.blinker.position, P(5, 2), 'no jump');

// Blink Strike has no cast time: it strikes on the tick it is chosen, with only its cooldown to wait.
const instant = run([]);
assert.equal(instant.events.some(e => e.action === 'cast_start' && e.payload.skillId === 'blinkstrike'), false, 'no cast bar');
assert.equal(strike(instant).tick, 0, 'strikes on the tick it is chosen');

// No flag → byte-identical legacy timelines.
// Same wall lists (and order) as the captured fixture, and the cast (4 ticks) and cooldown (200) Blink Strike had then.
const blinkCases = { open: [], behind: [[5, 6]], sides: [[5, 6], [6, 5], [4, 5]], all: [[5, 6], [6, 5], [4, 5], [5, 4], [6, 6], [4, 6], [6, 4], [4, 4]] };
for (const [name, blocked] of Object.entries(blinkCases)) {
  assert.deepEqual(strip(shared.simulateBattleV2(blinkScenario(blocked, { blinkOverrides: { baseCastTicks: 4, cooldownTicks: 200 } }))), legacy.blink[name], `legacy ${name}`);
}
console.log('blinkstrike landing passed');
