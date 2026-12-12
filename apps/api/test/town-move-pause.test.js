const assert = require('node:assert/strict');
const { TOWN_MOVE_RESUME_MS } = require('../../../packages/shared/dist');
assert.equal(TOWN_MOVE_RESUME_MS, 30000, 'manual movement pauses wandering for 30 seconds after arrival');
console.log('town-move-pause: passed');
