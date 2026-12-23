const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { BattleEngine, normalizeLegacyGambitLines, simulateBattleV2Solo } = require(path.join(root, 'packages/shared/dist/battle-engine'));
const { GambitService } = require('../dist/apps/api/src/modules/gambit/gambit.service');
const { TournamentService } = require('../dist/apps/api/src/modules/tournament/tournament.service');
const { TournamentGambitService } = require('../dist/apps/api/src/modules/gambit/tournament-gambit.service');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

const old = (id, value, params = true) => ({ priority: 1, id: 'x', enabled: true, conditions: [params ? { id, params: { value } } : { id, value }], action: { id: 'attack' } });
const want = (id, value) => [{ id, params: { comparator: 'lt', unit: 'percent', value } }];
for (const inline of [true, false]) {
  assert.deepEqual(normalizeLegacyGambitLines([old('self_hp_below_percent', 30, inline)])[0].conditions, want('self_hp', 30));
  assert.deepEqual(normalizeLegacyGambitLines([old('self_sp_below_percent', 20, inline)])[0].conditions, want('self_sp', 20));
  assert.deepEqual(normalizeLegacyGambitLines([old('foe_hp_below_percent', 15, inline)])[0].conditions, want('foe_hp', 15));
}
// The retired HP band of a foe, with the editor's mapping.
const bands = { FULL: ['gt', 99], HIGH: ['gt', 69], MEDIUM: ['gt', 29], LOW: ['lt', 30], CRITICAL: ['lt', 10] };
for (const [band, [comparator, value]] of Object.entries(bands)) {
  for (const condition of [{ id: 'foe_hp_band', params: { band } }, { id: 'foe_hp_band', band }]) {
    assert.deepEqual(normalizeLegacyGambitLines([{ conditions: [condition], action: { id: 'attack' } }])[0].conditions, [{ id: 'foe_hp', params: { comparator, unit: 'percent', value } }], band);
  }
}
assert.deepEqual(normalizeLegacyGambitLines([{ conditions: [{ id: 'foe_hp_band' }] }])[0].conditions, want('foe_hp', 30), 'no band means LOW');
// The server leaves foe_element_is alone: the editor's conversion changes what it means.
const elemental = [{ conditions: [{ id: 'foe_element_is', params: { element: 'fire' } }] }];
assert.equal(normalizeLegacyGambitLines(elemental), elemental);

const modern = [{ priority: 1, conditions: want('self_hp', 30), action: { id: 'attack' } }];
assert.equal(normalizeLegacyGambitLines(modern), modern);

// Pure: the input is untouched, the rest of the line survives, a missing value means 30.
const source = [old('self_hp_below_percent', 40), modern[0]];
const before = JSON.stringify(source);
const translated = normalizeLegacyGambitLines(source);
assert.equal(JSON.stringify(source), before);
assert.notEqual(translated, source);
assert.equal(translated[1], modern[0]);
assert.deepEqual(translated[0], { ...source[0], conditions: want('self_hp', 40) });
assert.deepEqual(normalizeLegacyGambitLines([{ conditions: [{ id: 'self_sp_below_percent' }], action: { id: 'attack' } }])[0].conditions, want('self_sp', 30));
assert.equal(normalizeLegacyGambitLines(null), null);

assert.ok(!fs.readFileSync(path.join(root, 'monsters.json'), 'utf8').includes('below_percent'));

const items = read('items.json');
const itemDefinitions = Object.fromEntries([...items.consumables, ...items.equipment].map((item) => [item.id, item]));
const skills = read('skill_trees.json');
const monsterSkillDefs = Object.fromEntries(skills.monsterSkills.map((skill) => [skill.id, skill]));
const statusEffectDefs = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((monster) => [monster.id, monster]));

function character(overrides = {}) {
  const derived = BattleEngine.calculateDerivedStats(10, { str: 20, agi: 10, dex: 30, vit: 15, int: 5, luk: 5 }, { weaponFixedAtk: 20 });
  return {
    elementalRulesVersion: 1, ...derived, hp: derived.maxHp, sp: derived.maxSp, characterId: 'c', characterName: 'c',
    moveSpeed: 70, moveSpeedBase: 70, basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee',
    statusEffects: [], skills: {}, skillDefs: {}, masteryEquipment: [], equippedWeaponTypes: ['sword'], ...overrides,
  };
}
const fight = (snapshot, monster, lines, seed, inventory = {}) =>
  simulateBattleV2Solo(snapshot, monster, { lines }, seed, { itemDefinitions, monsterSkillDefs, statusEffectDefs, inventory });

// A starter page nobody reopened: the potion is drunk once HP falls under 30%.
const starter = [
  { priority: 1, conditions: [{ id: 'self_hp_below_percent', params: { value: 30 } }], action: { id: 'use_item', params: { itemId: 'pot_hp_small' } }, enabled: true },
  { priority: 2, conditions: [{ id: 'always' }], action: { id: 'attack' }, enabled: true },
];
const hunter = character();
const brute = { id: 'brute', name: 'brute', level: 10, hp: 100000, atk: 40, def: 0, accuracy: 1000, evasion: 0, atkSpeedTicks: 4, gambit: [{ condition: { type: 'always' }, action: { type: 'attack' } }] };
const hunt = fight(hunter, brute, normalizeLegacyGambitLines(starter), 'starter-potion', { pot_hp_small: 5 });
const drink = hunt.log.events.findIndex((event) => event.action === 'use_item' && event.itemId === 'pot_hp_small');
assert.ok(drink > 0, 'the normalized starter line consumes pot_hp_small');
assert.ok(hunt.log.events[drink - 1].hpRemaining.character < hunter.maxHp * 0.3, 'it waits for HP under 30%');
assert.ok(hunt.itemsConsumed.some((row) => row.itemId === 'pot_hp_small'));

// The catalogue monsters cast again. The Ranger's line is flee, which stays disabled.
const attack = [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }];
const tank = { hp: 100000, maxHp: 100000, atk: 120, accuracy: 1000 };
for (const [id, skillId, overrides] of [
  ['mon_direwolf', 'monster_skill_massive_damage', {}],
  ['mon_venomviper', 'monster_skill_poison_sting', {}],
  ['mon_bandit', 'monster_skill_pickpocket', { hp: 15000 }],
  ['mon_boneknight', 'monster_skill_self_heal', {}],
]) {
  const cast = Array.from({ length: 30 }, (_, seed) => fight(character({ ...tank, ...overrides }), monsters[id], attack, `${id}:${seed}`))
    .some((result) => result.log.events.some((event) => event.actor === 'monster' && event.action === 'use_skill' && event.skillId === skillId));
  assert.ok(cast, `${id} casts ${skillId}`);
}
const flee = monsters.mon_kwaiouaranger.gambit.find((line) => line.action.type === 'flee');
assert.deepEqual(flee.condition, { type: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 10 } });
assert.equal(flee.action.disabled, true);

// Reads translate; the database keeps what the player saved.
(async () => {
  const stored = () => ({ id: 'p', characterId: 'c', slotIndex: 0, title: 'Default Gambit', lines: [old('self_hp_below_percent', 30)] });
  const writes = [];
  const repo = {
    find: async () => [stored()],
    findOneBy: async () => stored(),
    query: async (...args) => writes.push(args),
    save: async (page) => { writes.push(page); return page; },
  };
  const characterRepo = { findOne: async () => ({ id: 'c', activeGambitPageId: 'p' }) };
  const service = new GambitService(repo, characterRepo, {}, {});
  assert.deepEqual((await service.getGambitPages('c'))[0].lines[0].conditions, want('self_hp', 30));
  assert.deepEqual((await service.getGambitPage('p')).lines[0].conditions, want('self_hp', 30));
  assert.deepEqual((await service.getActiveGambitPage('c')).lines[0].conditions, want('self_hp', 30));
  assert.deepEqual((await new TournamentGambitService(repo, service).get('c')).lines[0].conditions, want('self_hp', 30));
  assert.equal(writes.length, 0, 'translation on read is never saved');

  // A champion locked before the deploy carries its stored actor from cup to cup and is never re-read.
  const actor = (id) => ({ id, name: id, kind: 'character', snapshot: character({ characterId: id }), inventory: {}, gambits: [old('self_hp_below_percent', 30)] });
  const champion = { id: 'champion', kind: 'bot', actor: actor('champion') };
  const cup = { id: 'cup', seed: 'seed', roster: [{ id: 'rival', kind: 'bot', team: 'yellow', actor: actor('rival') }], defending: { streak: 2, fighters: [champion] } };
  const storedChampion = JSON.stringify(champion);
  let input;
  const manager = { query: async (sql, params) => { if (sql.includes('INSERT INTO tournament_matches')) input = JSON.parse(params[6]); } };
  const tournament = Object.assign(Object.create(TournamentService.prototype), { data: { getItemById: () => undefined, getStatusEffects: () => [] } });
  await tournament.openMatch(manager, cup, 0, ['idle-lords', 'yellow'], new Date());
  assert.equal(input.actors.length, 2);
  for (const fighter of input.actors) assert.deepEqual(fighter.gambits[0].conditions, want('self_hp', 30), `${fighter.id} fights with the translated line`);
  assert.equal(JSON.stringify(champion), storedChampion, 'the stored champion is left as it was');
  console.log('legacy-gambit-conditions: passed');
})().catch((error) => { console.error(error); process.exit(1); });
