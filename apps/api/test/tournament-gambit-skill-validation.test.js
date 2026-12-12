const assert = require('node:assert/strict');
const { GambitService } = require('../dist/apps/api/src/modules/gambit/gambit.service');
const { TournamentGambitService } = require('../dist/apps/api/src/modules/gambit/tournament-gambit.service');
const trees = require('../../../skill_trees.json');
const catalog = require('../../../gambit_catalog.json');
const lines = rank => [{ conditions: [{ id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }], action: { id: 'use_skill', params: { skillId: 'light_of_heaven', skillRank: rank } } }];
const characterRepo = { manager: { getRepository: () => ({ findBy: async () => [] }) } };
const gambits = new GambitService({}, characterRepo, { getSkillTrees: () => trees, getGambitCatalog: () => catalog }, {});
const repo = { findOneBy: async () => ({ characterId: 'hero', lines: [] }), save: async row => row };
const tournament = new TournamentGambitService(repo, gambits);
(async () => {
  await tournament.update('hero', lines(3));
  await assert.rejects(() => tournament.update('hero', lines(6)));
  await assert.rejects(() => gambits.assertValidGambitPage(lines(3), 'hero'));
  console.log('tournament skill rank validation passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
