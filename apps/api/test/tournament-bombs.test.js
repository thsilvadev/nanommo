// Tournament rules v2: sudden death at 240 s with bombs thrown from the stands (v1 keeps the lightning at 300 s).
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/tournament-bombs.test.js
const assert = require('node:assert/strict');
const {
  simulateBattleV2, replayBattleV2, tournamentBombLandTicks, bombPushTarget,
  TOURNAMENT_SUDDEN_DEATH_SECONDS, TOURNAMENT_BOMB_GAPS_SECONDS, TOURNAMENT_BOMB,
} = require('../../../packages/shared/dist');

assert.deepEqual(TOURNAMENT_SUDDEN_DEATH_SECONDS, { 1: 300, 2: 240 });
assert.deepEqual([...TOURNAMENT_BOMB_GAPS_SECONDS], [1, 28, 14, 7, 4, 2]);
assert.deepEqual({ ...TOURNAMENT_BOMB }, { fuseSeconds: 3, damage: 350, radius: 1, pushCells: 2 });

// Schedule: 1 s after the start, then 28, 14, 7, 4, 2 s, then one per second.
const expected = [482, 538, 566, 580, 588, 592];
for (let t = 594; t <= 620; t += 2) expected.push(t);
assert.deepEqual(tournamentBombLandTicks(480, 620), expected);
assert.deepEqual(tournamentBombLandTicks(480, 481), []);

// Push: two cells straight away from the centre; a fighter or the edge stops it early.
const never = () => { throw new Error('pickDirection only for the centre cell'); };
assert.deepEqual(bombPushTarget({ row: 5, column: 5 }, { row: 5, column: 6 }, new Set(), never), { row: 5, column: 8 });
assert.deepEqual(bombPushTarget({ row: 5, column: 5 }, { row: 5, column: 6 }, new Set(['5:7']), never), { row: 5, column: 6 });
assert.deepEqual(bombPushTarget({ row: 5, column: 8 }, { row: 5, column: 9 }, new Set(), never), { row: 5, column: 9 });
assert.deepEqual(bombPushTarget({ row: 5, column: 5 }, { row: 4, column: 4 }, new Set(), never), { row: 2, column: 2 });
assert.deepEqual(bombPushTarget({ row: 5, column: 5 }, { row: 6, column: 4 }, new Set(['8:2']), never), { row: 7, column: 3 });
let picked = 0;
assert.deepEqual(bombPushTarget({ row: 5, column: 5 }, { row: 5, column: 5 }, new Set(), () => { picked++; return [-1, 1]; }), { row: 3, column: 7 });
assert.equal(picked, 1);
// A hostile wall: the fighter stops on it; one it already met this tick is as good as the edge.
const at5 = (kind) => (cell) => (cell.column === 7 ? kind : null);
assert.deepEqual(bombPushTarget({ row: 5, column: 5 }, { row: 5, column: 6 }, new Set(), never, at5('meets')), { row: 5, column: 7 });
assert.deepEqual(bombPushTarget({ row: 5, column: 5 }, { row: 5, column: 6 }, new Set(), never, at5('met')), { row: 5, column: 6 });

const actors = ['a', 'b'].flatMap((team, side) => Array.from({ length: 5 }, (_, row) => ({
  id: team + row, kind: 'character', team, position: { row: row * 2, column: side * 9 },
  snapshot: { level: 99, hp: 1200, maxHp: 1200, sp: 20, maxSp: 20, atk: 1, matk: 1,
    def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0, agi: 5, dex: 5,
    hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0 },
  gambits: [], inventory: {},
})));
const input = { version: 2, tickDurationMs: 500, seed: 'bombs', actors, definitions: {}, tournamentRulesVersion: 2, maxTicks: 2400 };
const result = simulateBattleV2(input);
assert.equal(result.events.filter(e => e.action === 'tournament_lightning').length, 0, 'v2 has no lightning');
const lands = result.events.filter(e => e.action === 'tournament_bomb_land');
const explodes = result.events.filter(e => e.action === 'tournament_bomb_explode');
assert.ok(lands.length > 6 && explodes.length > 0, 'bombs land and hit fighters');
assert.equal(lands[0].tick, 482);
assert.deepEqual(lands.map(e => e.tick), tournamentBombLandTicks(480, lands[lands.length - 1].tick));
for (const land of lands) {
  assert.equal(land.actorId, 'stadium');
  assert.equal(land.payload.type, 'action');
  assert.equal(land.payload.explodesAtTick, land.tick + 6);
  assert.ok(land.payload.cell.row >= 0 && land.payload.cell.row <= 9 && land.payload.cell.column >= 0 && land.payload.cell.column <= 9);
}
const byId = new Map(lands.map(e => [e.payload.bombId, e]));
assert.equal(byId.size, lands.length, 'bomb ids are unique');
for (const hit of explodes) {
  const land = byId.get(hit.payload.bombId);
  assert.ok(land, 'explosion of a landed bomb');
  assert.equal(hit.tick, land.payload.explodesAtTick);
  assert.deepEqual(hit.payload.cell, land.payload.cell);
  assert.equal(hit.payload.damage, 350);
  assert.equal(hit.payload.damageType, 'pure');
  assert.deepEqual(hit.targetIds, [hit.actorId]);
  const at = hit.actorStates[hit.actorId].position;
  assert.ok(Math.max(Math.abs(at.row - hit.payload.cell.row), Math.abs(at.column - hit.payload.cell.column)) <= 1, 'hit inside the 3x3 area');
}
// Every bomb that explodes inside the fight hits everyone alive in its area: check against the state before it.
const pushes = result.events.filter(e => e.action === 'move' && e.payload.reason === 'push');
assert.ok(pushes.length > 0, 'bombs push fighters');
for (const push of pushes) {
  assert.ok(explodes.some(e => e.tick === push.tick && e.actorId === push.actorId), 'push follows the bomb hit');
  const dr = Math.abs(push.payload.to.row - push.payload.from.row), dc = Math.abs(push.payload.to.column - push.payload.from.column);
  assert.ok(Math.max(dr, dc) <= 2 && Math.max(dr, dc) >= 1);
}
for (const e of result.events.filter(e => e.tick >= 480)) {
  const alive = Object.values(e.actorStates).filter(s => s.hp > 0);
  for (const s of alive) assert.ok(s.position.row >= 0 && s.position.row <= 9 && s.position.column >= 0 && s.position.column <= 9);
  assert.equal(new Set(alive.map(s => `${s.position.row}:${s.position.column}`)).size, alive.length, `no shared cell at tick ${e.tick}`);
}
assert.equal(result.events.filter(e => e.tick < 480 && e.action.startsWith('tournament_bomb')).length, 0);

// Deterministic, and replay agrees mid-sudden-death.
assert.equal(JSON.stringify(simulateBattleV2(input).events), JSON.stringify(result.events));
const mid = explodes[Math.floor(explodes.length / 2)].tick;
assert.deepEqual(replayBattleV2(input, mid).events, result.events.filter(e => e.tick <= mid));

// v1 unchanged: lightning at 300 s, no bombs.
const v1 = simulateBattleV2({ ...input, tournamentRulesVersion: 1, maxTicks: undefined });
const strikes = v1.events.filter(e => e.action === 'tournament_lightning');
assert.equal(strikes[0].tick, 600);
assert.equal(v1.events.filter(e => e.action.startsWith('tournament_bomb')).length, 0);
// A bomb that knocks out the last fighter of both teams restarts the fight, like any tournament mutual defeat.
const duel = seed => simulateBattleV2({ ...input, seed, maxTicks: 900, actors: [
  { ...actors[0], position: { row: 4, column: 4 }, snapshot: { ...actors[0].snapshot, hp: 350, maxHp: 350 } },
  { ...actors[5], position: { row: 4, column: 5 }, snapshot: { ...actors[5].snapshot, hp: 350, maxHp: 350 } },
] });
let mutual = null;
for (let i = 0; i < 400 && !mutual; i++) {
  const r = duel('duel' + i);
  const hits = r.events.filter(e => e.action === 'tournament_bomb_explode');
  if (hits.length >= 2 && hits[0].tick === hits[1].tick) mutual = r;
}
assert.ok(mutual, 'found a seed where one bomb hits both duellists');
const both = mutual.events.find(e => e.action === 'tournament_bomb_explode').tick;
const restart = mutual.events.find(e => e.action === 'tournament_restart');
assert.equal(restart?.tick, both);
assert.ok(Object.values(restart.actorStates).every(s => s.hp === 350));
assert.ok(mutual.events.some(e => e.tick > both), 'the fight goes on after the restart');
console.log('tournament bombs passed', { lands: lands.length, hits: explodes.length, pushes: pushes.length, end: result.durationTicks, termination: result.termination });
