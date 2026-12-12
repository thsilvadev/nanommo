const assert = require('node:assert/strict');
const { TournamentGambitService } = require('../dist/apps/api/src/modules/gambit/tournament-gambit.service');
(async () => {
  const stored = { characterId: 'hero', lines: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
  let saved;
  const repo = { findOneBy: async criteria => criteria.characterId === 'hero' ? stored : null, save: async value => (saved = value) };
  let validations = 0;
  const gambits = { assertValidGambitPage: async (_lines, id) => { assert.equal(id, 'hero'); validations++; }, canonicalizeLines: lines => structuredClone(lines) };
  const service = new TournamentGambitService(repo, gambits);
  const lines = [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }];
  assert.deepEqual(await service.get('hero'), stored);
  await service.update('hero', lines);
  assert.equal(validations, 1);
  assert.deepEqual(saved.lines, lines);
  await assert.rejects(() => service.get('other'), /not found/i);
  await assert.rejects(() => service.update('other', lines), /not found/i);
  console.log('tournament gambit service passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
