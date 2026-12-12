const assert = require('node:assert/strict');
const { drawTournament } = require('../dist/apps/api/src/modules/tournament/tournament-draw');
const players = n => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, online: i % 2 === 0 }));
const bots = n => Array.from({ length: n }, (_, i) => ({ id: `b${i}` }));
const first = drawTournament(players(12), bots(40), [], 'seed');
assert.equal(first.length, 40);
assert.equal(first.filter(p => p.kind === 'player').length, 12);
assert.equal(first.filter(p => p.kind === 'bot').length, 28);
assert.equal(new Set(first.map(p => p.id)).size, 40);
assert.deepEqual(first, drawTournament(players(12), bots(40), [], 'seed'));
const more = drawTournament(players(42), bots(40), ['p0', 'p1'], 'second');
assert.equal(more.filter(p => p.kind === 'player').length, 40);
assert.ok(!more.some(p => p.id === 'p0' || p.id === 'p1'));
assert.throws(() => drawTournament(players(0), bots(39), [], 'seed'), /bots/i);
const counts = { online: 0, offline: 0 };
for (let i = 0; i < 3000; i++) {
  const result = drawTournament([{id:'on',online:true},{id:'off',online:false}], [], [], `seed-${i}`, 1);
  counts[result[0].id === 'on' ? 'online' : 'offline']++;
}
assert.ok(counts.online / counts.offline > 1.35 && counts.online / counts.offline < 1.65, JSON.stringify(counts));
console.log('tournament draw passed');
