// The timer of a status is all the player sees of it: its tooltip has to say what the status does, in both languages.
const assert = require('node:assert/strict');
const { statusEffects } = require('../../../status_effects.json');
for (const status of statusEffects) {
  const texts = [status.description, status.locales?.['pt-BR']?.description ?? status.descriptionPt];
  for (const text of texts) assert.ok(typeof text === 'string' && text.trim().length > 5, `${status.id} says what it does, in English and Portuguese`);
  for (const field of ['moveSpeedPercentPerStack', 'attackSpeedPercentPerStack']) {
    if (status[field]) for (const text of texts) assert.ok(text.includes(`${status[field]}%`), `${status.id} quotes ${field}`);
  }
  assert.notEqual(texts[0], texts[1], `${status.id} is translated`);
  // The numbers the text quotes are the ones the engine uses.
  for (const field of ['moveSpeedPenalty', 'moveSpeedPenaltyPerStack', 'attackSpeedPenaltyPerStack', 'defBonus', 'mdefPercentBonus']) {
    if (status[field]) for (const text of texts) assert.match(text, new RegExp(`\\b${status[field]}\\b`), `${status.id} quotes ${field}`);
  }
}
assert.deepEqual(require('../../frontend/public/data/status_effects.json').statusEffects, statusEffects, 'mirror');
console.log('status descriptions passed');
