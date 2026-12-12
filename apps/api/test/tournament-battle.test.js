const assert = require('node:assert/strict');
const { simulateBattleV2, replayBattleV2 } = require('../../../packages/shared/dist');

const actors = ['a', 'b'].flatMap((team, side) => Array.from({ length: 5 }, (_, row) => ({
  id: team + row, kind: 'character', team, position: { row, column: side * 9 },
  snapshot: { level: 99, hp: 260, maxHp: 260, sp: 20, maxSp: 20, atk: 1, matk: 1,
    def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0, agi: 5, dex: 5,
    hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0 },
  gambits: [], inventory: {},
})));
const input = { version: 2, tickDurationMs: 500, seed: 'tournament', actors, definitions: {} };
assert.equal(simulateBattleV2(input).termination, 'stalemate');
const tournament = { ...input, tournamentRulesVersion: 1 };
const result = simulateBattleV2(tournament);
assert.equal(result.ended, true);
const strikes = result.events.filter(event => event.action === 'tournament_lightning');
assert.equal(strikes[0].tick, 600);
assert.deepEqual(strikes.slice(0, 4).map(e => e.payload.damage), [100, 120, 140, 160]);
assert.deepEqual(strikes.slice(0, 4).map(e => e.targetIds[0][0]), [strikes[0].targetIds[0][0], strikes[1].targetIds[0][0], strikes[0].targetIds[0][0], strikes[1].targetIds[0][0]]);
assert.notEqual(strikes[0].targetIds[0][0], strikes[1].targetIds[0][0]);
assert.deepEqual(replayBattleV2(tournament, 600).events, result.events.filter(e => e.tick <= 600));
const mutual = { ...tournament, actors: actors.map(actor => ({
  ...actor, snapshot: { ...actor.snapshot, hp: 2000, maxHp: 2000,
    statusEffects: [{ type: 'test_dot', damagePerTick: 3000, nextDamageAtTick: 600 }] },
})) };
const extreme = simulateBattleV2(mutual);
const restart = extreme.events.find(event => event.action === 'tournament_restart');
assert.equal(restart?.tick, 600);
assert.ok(Object.values(restart.actorStates).every(actor => actor.hp === 2000 && actor.sp === 20));
const continued = extreme.events.filter(event => event.action === 'tournament_lightning' && event.tick > 600);
assert.equal(continued[0]?.payload.damage, 300);
assert.equal(extreme.ended, true);
console.log('tournament battle passed');
