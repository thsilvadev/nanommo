const assert = require('node:assert/strict');
const { nextTournamentMatch } = require('../dist/apps/api/src/modules/tournament/tournament-bracket');
const winners = [];
const rounds = [['yellow','green'],['white','black'],['purple','brown'],['blue','red'],['yellow','white'],['purple','blue'],['yellow','purple'],['yellow','idle-lords']];
for (const expected of rounds) {
  assert.deepEqual(nextTournamentMatch(winners, true), expected);
  winners.push(expected[0]);
}
assert.equal(nextTournamentMatch(winners, true), null);
assert.equal(nextTournamentMatch(winners.slice(0, 7), false), null);
assert.throws(() => nextTournamentMatch(['red'], true), /winner/i);
