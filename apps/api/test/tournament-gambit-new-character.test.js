const assert = require('node:assert/strict');
const { CharacterService } = require('../dist/apps/api/src/modules/character/character.service');
const pages = [];
let tournament;
const characters = { findOne: async () => null, create: x => x, save: async x => ({ id: 'hero', ...x }) };
const repository = { create: x => x, save: async x => x };
const gambits = {
  create: x => x,
  save: async page => { const saved = { ...structuredClone(page), id: `g${page.slotIndex}` }; pages.push(saved); return saved; },
  manager: { getRepository: () => ({ save: async row => { tournament = structuredClone(row); } }) },
};
const service = new CharacterService(characters, repository, gambits, repository, repository, { getNpcVendor: () => ({sellStock: []}) }, {});
service.resolveAppearance = () => ({ sex: 'male', height: 2, heightCm: 175, appearance: {}, adjustment: { str: 0, luk: 0 } });
service.toDto = async x => x;
(async () => {
  const character = await service.createCharacter('user', 'Tester', 'right', {});
  assert.equal(character.activeGambitPageId, 'g0');
  assert.equal(tournament.characterId, 'hero');
  assert.deepEqual(tournament.lines, pages[0].lines);
  tournament.lines[0].priority = 99;
  assert.notDeepEqual(tournament.lines, pages[0].lines);
  console.log('new character tournament gambit passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
