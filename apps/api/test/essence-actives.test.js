// Direct-execution Node test: `node apps/api/test/essence-actives.test.js` (after building shared and api).
// The skills the worn essences grant: their numbers, how they reach the fight, the sheet and the Gambit, and what they do.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const S = require(path.join(root, 'packages/shared/dist'));
const { simulateBattleV2, resolveEssences } = S;
const api = (file) => require(path.join(root, 'apps/api/dist/apps/api/src/modules', file));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
const trees = read('skill_trees.json'), items = read('items.json'), gambitCatalog = read('gambit_catalog.json');
const treeSkills = byId(Object.values(trees.trees).flat()), essenceSkills = byId(trees.essenceSkills);
const statuses = byId(read('status_effects.json').statusEffects);
const essences = byId(items.essences), itemById = byId(Object.values(items).filter(Array.isArray).flat());
const slime = read('monsters.json').monsters.find((m) => m.id === 'mon_slime');

const tests = [];
const test = (name, run) => tests.push([name, run]);

// ---- helpers ----------------------------------------------------------------------
/** Pieces the tests wear: one weapon of a category, and any other piece that only holds its essence. */
const piece = (slot, essence, weaponType) => ({ slot, itemId: `piece_${slot}${weaponType ? `_${weaponType}` : ''}`, instanceData: essence ? { essences: [`essence_${essence}`] } : null });
const dataService = {
  getItemById: (id) => id?.startsWith('piece_') ? { id, name: id, type: 'equipment', slot: id.split('_')[1], fixedStats: {}, ...(id.split('_')[2] ? { weaponType: id.split('_')[2] } : {}) } : itemById[id],
  getItems: () => items, getSkillTrees: () => trees, getSkillsForWeapon: (type) => trees.trees[type] ?? [], getGambitCatalog: () => gambitCatalog,
  getStatusEffects: () => Object.values(statuses), getConsumables: () => items.consumables,
};
/** What a fight gets for this gear and these mastery ranks, by the API's own path. */
async function loadout(rows, mastery = []) {
  const { BattleService } = api('battle/battle.service');
  const service = Object.assign(Object.create(BattleService.prototype), { dataService, equipmentService: {
    getEquipment: async () => rows, calculateEquipmentStats: async () => ({}), getWeaponMasteryRows: async () => mastery,
  } });
  return service.loadCombatantLoadout('hero');
}
/** A granted skill as the snapshot carries it, at its essence's level or another one. */
const granted = (id, level) => {
  const skill = { ...(essenceSkills[id] ?? treeSkills[id]), masteryRank: level };
  const known = { [id]: { ...skill, ...S.resolveRankScaledSkill(skill, level) } };
  return { skills: known, skillDefs: known };
};
const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 1000, maxSp: 1000, atk: 100, matk: 100, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 0, dex: 0, vit: 10, int: 10, str: 10, castTimeReduction: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 150, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const line = (action, condition = { id: 'always' }) => ({ priority: 1, conditions: [condition], action });
const use = (skillId, condition) => line({ id: 'use_skill', params: { skillId } }, condition);
const page = (...lines) => ({ lines: lines.map((l, i) => ({ ...l, priority: i + 1 })) });
const attack = line({ id: 'attack' });
const unit = (id, team, column, o = {}, gambits = page(), row = 5) => ({ id, name: id, kind: 'character', team, position: { row, column }, gambits, inventory: {}, snapshot: stats(o) });
const hero = (o, gambits, column = 4) => unit('c', 'a', column, o, gambits);
const foe = (o, gambits, column = 5, id = 'f', row = 5) => unit(id, 'b', column, o, gambits, row);
const prey = (o = {}, id = 'm', row = 5) => ({ ...unit(id, 'b', 5, o, page(), row), kind: 'monster', definitionId: 'mon_slime', gambits: [], attackIntervalTicks: 4, stealTable: S.buildStealTable(slime, itemById) });
const fight = (actors, { seed = 's', maxTicks = 40, ...more } = {}) => simulateBattleV2({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { items: itemById, statuses }, actors, ...more,
});
const events = (result, action, want = () => true) => result.events.filter((e) => e.action === action && want(e));
const casts = (result, skillId, actor = 'c') => events(result, 'use_skill', (e) => e.actorId === actor && e.payload.skillId === skillId);
const statusOf = (result, actor, id) => result.events.flatMap((e) => (e.actorStates[actor]?.statusEffects ?? []).filter((s) => s.type === id));
const lasts = (result, actor, id) => { const s = statusOf(result, actor, id)[0]; return s && s.expiresAtTick - s.appliedAtTick; };
const seeds = (n, one) => Array.from({ length: n }, (_, i) => one(`q:${i}`));

// ---- numbers ----------------------------------------------------------------------
test('the seven new actives and Ice Bolt cost, cast and recharge as in the spec', () => {
  const want = { // SP, cast and cooldown in ticks
    essence_sting: [30, 4, 60], essence_enraged_strike: [30, 8, 0], essence_ground_slam: [50, 0, 80], essence_moonhush: [40, 4, 60],
    essence_magic_reflection: [30, 0, 90], essence_regenerate: [150, 0, 60], essence_pickpocket: [60, 0, 40],
  };
  for (const [id, numbers] of Object.entries(want)) {
    const skill = essenceSkills[id];
    for (const level of [1, skill.maxRank]) { const at = S.resolveRankScaledSkill(skill, level); assert.deepEqual([at.spCost, at.baseCastTicks, at.cooldownTicks], numbers, `${id} ${level}`); }
    assert.equal(skill.kind, 'active');
    assert.ok(skill.description && skill.descriptionPt, `${id} says what it does`);
    assert.ok(!/—/.test(skill.description + skill.descriptionPt));
  }
  const e = (id) => essenceSkills[`essence_${id}`].effect;
  assert.deepEqual(e('sting').disarmTicksByRank, [10, 14, 20]);
  assert.deepEqual(e('enraged_strike').atkMultiplierByRank, [3, 3.5, 4]);
  assert.deepEqual([e('ground_slam').atkMultiplier, e('ground_slam').areaRadius, e('ground_slam').statusDurationTicksByRank], [1.2, 1, [6, 8, 10]]);
  assert.deepEqual([e('moonhush').statusChanceByRank, e('moonhush').statusDurationTicksByRank], [[0.5, 0.75, 1, 1, 1], [10, 10, 10, 12, 14]]);
  assert.deepEqual([e('magic_reflection').reflectPercentByRank, e('magic_reflection').durationTicks], [[10, 20, 30, 40, 50], 30]);
  assert.deepEqual(e('regenerate').healPercentMaxHpByRank, [0.05, 0.1, 0.15, 0.2, 0.25]);
  assert.deepEqual([e('pickpocket').chanceByRank, e('pickpocket').targetHpBelowPercent], [[0.1, 0.15, 0.2, 0.25, 0.3], 20]);
  const bolt = S.resolveRankScaledSkill(treeSkills.ice_bolt, 1);
  assert.deepEqual([bolt.spCost, bolt.baseCastTicks, bolt.cooldownTicks, bolt.effect.matkMultiplier, bolt.effect.flatPerRank], [10, 8, 2, 0.6, 15]);
  assert.deepEqual(['mutantbee', 'direwolf', 'ruinsguardian', 'moonleafarcanist', 'arcanewisp', 'boneknight', 'bandit', 'wraith'].map((m) => [essences[`essence_${m}`].essence.skill.id, essences[`essence_${m}`].essence.skill.level]),
    [['essence_sting', 1], ['essence_enraged_strike', 1], ['essence_ground_slam', 1], ['essence_moonhush', 3], ['essence_magic_reflection', 3], ['essence_regenerate', 2], ['essence_pickpocket', 1], ['ice_bolt', 1]]);
});
test('an active without the numbers of every level stops the API', () => {
  const monsters = read('monsters.json').monsters;
  assert.deepEqual(S.validateEssences(items, monsters, trees), []);
  const broken = structuredClone(trees); broken.essenceSkills.find((s) => s.id === 'essence_moonhush').effect.statusChanceByRank.pop();
  assert.ok(S.validateEssences(items, monsters, broken).some((e) => e.includes('essence_moonhush')));
  const empty = structuredClone(trees); delete empty.essenceSkills.find((s) => s.id === 'essence_sting').effect;
  assert.ok(S.validateEssences(items, monsters, empty).some((e) => e.includes('essence_sting')));
});

// ---- in the fight -----------------------------------------------------------------
test('Regenerate 2 heals 10% of the max HP at once, for 150 SP, every 30 seconds', () => {
  const result = fight([hero({ ...granted('essence_regenerate', 2), hp: 1000, maxHp: 5005 }, page(use('essence_regenerate'))), foe()], { maxTicks: 70 });
  const used = casts(result, 'essence_regenerate');
  assert.deepEqual([used[0].tick, used[0].payload.healAmount, used[0].payload.spSpent], [0, 500, 150]);
  assert.equal(events(result, 'cast_start').length, 0);
  assert.equal(used[1].tick - used[0].tick, 60 + 1, 'the cooldown of every skill counts from the next tick');
  assert.equal(casts(fight([hero({ ...granted('essence_regenerate', 2), sp: 149 }, page(use('essence_regenerate'))), foe()]), 'essence_regenerate').length, 0, 'not enough SP');
});
test('Moonhush 3 always silences for 5 seconds, 1 and 2 only sometimes, 4 and 5 for longer', () => {
  const run = (level, seed) => fight([hero(granted('essence_moonhush', level), page(use('essence_moonhush')), 0), foe({}, page(), 6)], { seed, maxTicks: 6 });
  assert.ok(seeds(40, (seed) => lasts(run(3, seed), 'f', 'silence')).every((ticks) => ticks === 10));
  assert.deepEqual([4, 5].map((level) => lasts(run(level, 's'), 'f', 'silence')), [12, 14]);
  const landed = (level) => seeds(200, (seed) => lasts(run(level, seed), 'f', 'silence')).filter(Boolean).length / 200;
  assert.ok(Math.abs(landed(1) - 0.5) < 0.1 && Math.abs(landed(2) - 0.75) < 0.1);
  assert.equal(events(run(3, 's'), 'cast_start')[0].payload.resolvesAtTick, 4);
});
test('Sting makes the next blow twice as strong and disarms by its level', () => {
  for (const [level, ticks] of [[1, 10], [2, 14], [3, 20]]) {
    const result = fight([hero(granted('essence_sting', level), page(use('essence_sting', { id: 'self_missing_status', params: { status: 'tip_of_pain' } }), attack)), foe()], { maxTicks: 40 });
    const plain = fight([hero({}, page(attack)), foe()], { maxTicks: 40, seed: 's' });
    const blows = events(result, 'attack');
    assert.ok(blows[0].payload.damage > 1.7 * plain.events.find((e) => e.action === 'attack').payload.damage, 'twice, with the usual variance');
    assert.ok(blows[1].payload.damage < 1.3 * plain.events.find((e) => e.action === 'attack').payload.damage, 'only the next one');
    assert.equal(lasts(result, 'f', 'disarm'), ticks);
    assert.equal(statusOf(result, 'f', 'disarm')[0].sourceSkillId, 'essence_sting');
  }
});
test('the Mutant Bee still disarms for 10 seconds', () => {
  const bee = byId(trees.monsterSkills).monster_skill_sting;
  const result = fight([hero(), { ...prey({ skills: { [bee.id]: bee }, skillDefs: { [bee.id]: bee } }), gambits: read('monsters.json').monsters.find((m) => m.id === 'mon_mutantbee').gambit }], { maxTicks: 30 });
  assert.equal(lasts(result, 'c', 'disarm'), 20);
});
test('Ground Slam hits everyone around and stuns only the target, for 3 seconds', () => {
  const crowd = () => [foe(), foe({}, page(), 3, 'g'), foe({}, page(), 4, 'h', 6), foe({}, page(), 7, 'far')];
  const result = fight([hero(granted('essence_ground_slam', 1), page(use('essence_ground_slam', { id: 'foe_nearest' }))), ...crowd()], { maxTicks: 2 });
  const [slam] = casts(result, 'essence_ground_slam'), target = slam.targetIds[0];
  assert.equal(slam.tick, 0);
  assert.ok(Math.abs(slam.payload.damage - 120) <= 13, `about 1.2 of the ATK, not ${slam.payload.damage}`);
  assert.deepEqual([target, ...events(result, 'splash').map((e) => e.targetIds[0])].sort(), ['f', 'g', 'h']);
  assert.deepEqual(events(result, 'status_apply').map((e) => [e.targetIds[0], e.payload.statusId]), [[target, 'stun']]);
  assert.equal(lasts(result, target, 'stun'), 6);
  assert.deepEqual([2, 3].map((level) => { const r = fight([hero(granted('essence_ground_slam', level), page(use('essence_ground_slam'))), foe()], { maxTicks: 2 }); return lasts(r, 'f', 'stun'); }), [8, 10]);
});
test('Enraged Strike does 3, 3.5 and 4 times the ATK, once per fight, and is free again in the next one', () => {
  const run = (level, extra = {}) => fight([hero(granted('essence_enraged_strike', level), page(use('essence_enraged_strike'))), foe()], { maxTicks: 3000, ...extra });
  for (const [level, times] of [[1, 3], [2, 3.5], [3, 4]]) {
    const used = casts(run(level), 'essence_enraged_strike');
    assert.equal(used.length, 1, 'once in 25 minutes');
    assert.ok(Math.abs(used[0].payload.damage / (100 * times) - 1) < 0.11, `level ${level}: ${used[0].payload.damage}`);
    assert.equal(used[0].tick, 8);
  }
  // Nothing goes with the character into the next fight, unlike a cooldown.
  assert.ok(!(run(1, { maxTicks: 20 }).actorsAfter.c.cooldowns['skill:essence_enraged_strike'] > 0));
  // Interrupted, it was not used: the strike is still there.
  const curse = { id: 'curse', name: 'curse', kind: 'active', target: 'foe', ranged: true, maxRange: 9, damageType: 'physical', spCost: 1, cooldownTicks: 4000, baseCastTicks: 4, effect: { type: 'physical_damage', atkMultiplier: 0, applyStatus: 'stun', statusChance: 1, statusDurationTicks: 4 } };
  const cut = fight([hero(granted('essence_enraged_strike', 1), page(use('essence_enraged_strike'))), foe({ skills: { curse }, skillDefs: { curse } }, page(use('curse')))], { maxTicks: 60 });
  assert.equal(events(cut, 'cast_interrupted').length, 1);
  assert.equal(casts(cut, 'essence_enraged_strike').length, 1);
});
test('a tournament that starts over gives the once-per-fight skill back', () => {
  // Both fall at once to a returned blow: the strike kills the foe, whose reflection kills the hero.
  const mirror = { type: 'physical_reflection', appliedAtTick: 0, expiresAtTick: 5000, reflectPercent: 100 };
  const result = fight([hero({ ...granted('essence_enraged_strike', 1), hp: 50, maxHp: 50 }, page(use('essence_enraged_strike'))), foe({ hp: 200, maxHp: 200, statusEffects: [mirror] })], { maxTicks: 60, tournamentRulesVersion: 2 });
  assert.ok(events(result, 'tournament_restart').length >= 1);
  assert.equal(casts(result, 'essence_enraged_strike').length, 2);
});
test('Magic Reflection returns 10 to 50% of the magic damage for 15 seconds', () => {
  const bolt = { id: 'bolt', name: 'Bolt', kind: 'active', target: 'foe', ranged: true, maxRange: 9, damageType: 'magical', spCost: 1, cooldownTicks: 4, baseCastTicks: 1, effect: { type: 'magic_damage', matkMultiplier: 1 } };
  for (const level of [1, 3, 5]) {
    const result = fight([hero(granted('essence_magic_reflection', level), page(use('essence_magic_reflection'))), foe({ matk: 10000, skills: { bolt }, skillDefs: { bolt } }, page(use('bolt')))], { maxTicks: 40 });
    assert.equal(lasts(result, 'c', 'magic_reflection'), 30);
    const hit = casts(result, 'bolt', 'f')[0].payload.damage;
    assert.equal(events(result, 'reflect')[0].payload.damage, Math.floor(hit * level * 10 / 100));
    assert.ok(events(result, 'reflect').every((e) => e.tick < 30));
  }
});
test('Ice Bolt 1 deals 0.6 MATK + 15 and leaves one Freeze', () => {
  const result = fight([hero({ ...granted('ice_bolt', 1), equippedWeaponTypes: ['rod'] }, page(use('ice_bolt')), 0), foe({}, page(), 6)], { maxTicks: 10 });
  const [bolt] = casts(result, 'ice_bolt');
  assert.ok(Math.abs(bolt.payload.damage / 75 - 1) < 0.12, String(bolt.payload.damage));
  assert.equal(statusOf(result, 'f', 'freeze').length > 0 && result.actorsAfter.f.statusEffects.length, 1);
  assert.equal(lasts(result, 'f', 'freeze'), 30);
});

// ---- Pickpocket -------------------------------------------------------------------
const low = { hp: 19000 };
const sure = (id, level) => { const g = granted(id, level); const def = { ...g.skillDefs[id], cooldownTicks: 2, spCost: 0, effect: { ...g.skillDefs[id].effect, chanceByRank: [1, 1, 1, 1, 1], maxChance: 1 } }; return { [id]: def }; };
test('Pickpocket only tries a monster below 20% of its HP that has something to take', () => {
  const run = (o, extra) => casts(fight([hero(granted('essence_pickpocket', 1), page(use('essence_pickpocket'))), { ...prey(o), ...extra }], { maxTicks: 10 }), 'essence_pickpocket').length;
  assert.deepEqual([run({ hp: 20000 }), run({ hp: 19999 })], [0, 1]);
  assert.equal(run(low, { stealTable: [] }), 0);
  assert.equal(casts(fight([hero(granted('essence_pickpocket', 1), page(use('essence_pickpocket'))), foe(low)], { maxTicks: 10 }), 'essence_pickpocket').length, 0, 'nothing to take from a player');
});
test('Pickpocket succeeds 10 to 30% of the times', () => {
  for (const [level, chance] of [[1, 0.1], [3, 0.2], [5, 0.3]]) {
    const won = seeds(400, (seed) => events(fight([hero({ ...granted('essence_pickpocket', level), moveSpeedBase: 400 }, page(use('essence_pickpocket'))), prey(low)], { seed, maxTicks: 2 }), 'steal').length);
    const share = won.reduce((a, b) => a + b, 0) / won.length;
    assert.ok(Math.abs(share - chance) < 0.055, `level ${level}: ${share}, Move Speed does not matter`);
  }
});
test('Pickpocket and Steal take one item per monster between them, of the same table, by attempt and not by tick', () => {
  const skills = { ...sure('steal', 4), ...sure('essence_pickpocket', 1) };
  const both = fight([hero({ skills, skillDefs: skills }, page(use('steal'), use('essence_pickpocket'))), prey(low)], { maxTicks: 60 });
  assert.equal(events(both, 'steal').length, 1);
  const party = fight([hero({ skills: sure('steal', 4), skillDefs: sure('steal', 4) }, page(use('steal'))), unit('d', 'a', 6, { skills: sure('essence_pickpocket', 1), skillDefs: sure('essence_pickpocket', 1) }, page(use('essence_pickpocket'))), prey(low)], { maxTicks: 60 });
  assert.equal(events(party, 'steal').length, 1, 'for the whole party');
  const table = new Set(S.buildStealTable(slime, itemById).map((row) => row.itemId));
  for (const seed of ['a', 'b', 'c', 'd']) {
    const took = (id) => events(fight([hero({ skills: sure(id, 1), skillDefs: sure(id, 1) }, page(use(id))), prey(low)], { seed, maxTicks: 4 }), 'steal')[0].payload.itemId;
    assert.equal(took('steal'), took('essence_pickpocket'));
    assert.ok(table.has(took('steal')));
  }
  // The same attempt, later in the fight, lands the same.
  const outcomes = (delay) => seeds(40, (seed) => {
    const start = delay ? { statusEffects: [{ type: 'silence', appliedAtTick: 0, expiresAtTick: delay }] } : {};
    const r = fight([hero({ ...granted('essence_pickpocket', 5), ...start }, page(use('essence_pickpocket'))), prey(low)], { seed, maxTicks: 90 });
    return casts(r, 'essence_pickpocket').findIndex((e, i, all) => events(r, 'steal').some((s) => s.tick === e.tick));
  }).map((attempt) => attempt === 0);
  assert.deepEqual(outcomes(0), outcomes(7));
});

// ---- from the piece to the fight ----------------------------------------------------
test('a granted skill needs no weapon category, and passives and stats grant no action', async () => {
  const { skills, skillDefs } = await loadout([piece('mainHand', 'mutantbee', 'rod'), piece('offHand', 'wraith', 'rune'), piece('head', 'moonleafarcanist'), piece('body', 'boneknight'), piece('shoes', 'bandit')]);
  assert.deepEqual(Object.entries(skills).map(([id, s]) => [id, s.masteryRank]).sort(), [['essence_moonhush', 3], ['essence_pickpocket', 1], ['essence_regenerate', 2], ['essence_sting', 1], ['ice_bolt', 1]]);
  assert.deepEqual(Object.keys(skillDefs).sort(), Object.keys(skills).sort());
  assert.equal(skills.ice_bolt.spCost, 10);
  assert.deepEqual((await loadout([piece('mainHand', 'giantmosquito', 'sword'), piece('head', 'slime')])).skills, {});
  assert.deepEqual((await loadout([piece('body', 'boneknight')])).skills.essence_regenerate.spCost, 150, 'bare hands');
  // End to end: the Rod casts it.
  const result = fight([hero({ skills, skillDefs, equippedWeaponTypes: ['rod'] }, page(use('ice_bolt')), 0), foe({}, page(), 6)], { maxTicks: 12 });
  assert.equal(casts(result, 'ice_bolt').length, 1);
});
test('mastery and essence never add up: the higher level is used', async () => {
  const level = async (rank, rows = [piece('mainHand', null, 'staff'), piece('offHand', 'wraith', 'rune')]) => (await loadout(rows, [{ weaponType: 'staff', skillRanks: { ice_bolt: rank } }])).skills.ice_bolt?.masteryRank;
  assert.deepEqual([await level(0), await level(1), await level(3)], [1, 1, 3]);
  assert.equal(await level(3, [piece('mainHand', null, 'rod'), piece('offHand', 'wraith', 'rune')]), 1, 'what the Staff mastery knows stays with the Staff');
  assert.equal(await level(3, [piece('mainHand', null, 'rod')]), undefined);
});
test('Silence stops a granted skill like any other', () => {
  const silent = { statusEffects: [{ type: 'silence', appliedAtTick: 0, expiresAtTick: 20 }] };
  for (const id of ['essence_regenerate', 'essence_sting', 'essence_ground_slam', 'ice_bolt']) {
    const result = fight([hero({ ...granted(id, 1), ...silent }, page(use(id))), foe()], { maxTicks: 30 });
    assert.ok([...casts(result, id), ...events(result, 'cast_start')].every((e) => e.tick >= 20) && result.events.some((e) => e.payload?.skillId === id), id);
  }
});
test('a granted skill teaches the weapon in hand', () => {
  const policy = { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 };
  const input = (id) => ({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1, seed: 's', tickDurationMs: 500, maxTicks: 5, definitions: { statuses },
    actors: [hero({ ...granted(id, 1), masteryEquipment: [{ slot: 'mainHand', category: 'sword', twoHanded: false }, { slot: 'offHand', category: 'shield', twoHanded: false }] }, page(use(id))), foe()] });
  for (const id of ['essence_regenerate', 'essence_ground_slam', 'essence_magic_reflection']) assert.deepEqual(S.calculateGroupMasteryXpAwards(input(id), simulateBattleV2(input(id)), policy).c, { sword: 1 }, id);
});
test('the tournament grants them too', () => {
  const { tournamentActor } = api('tournament/tournament-loadout'), { DataService } = api('data/data.service');
  const data = Object.assign(Object.create(DataService.prototype), dataService);
  const actor = tournamentActor(data, { id: 'x', name: 'x', kind: 'player', team: 'a', level: 99, mastery: [], gear: [{ id: '1', ...piece('body', 'boneknight') }], gambits: [], courtesy: [], diet: [] }, 'seed');
  assert.deepEqual([Object.keys(actor.snapshot.skills), actor.snapshot.skills.essence_regenerate.masteryRank], [['essence_regenerate'], 2]);
});

// ---- the sheet and the Gambit -------------------------------------------------------
test('grantedSkills lists every skill, passives too, with its level and piece', () => {
  const { wornEssences, grantedSkills } = api('equipment/worn-essences');
  const rows = [piece('mainHand', 'giantmosquito', 'sword'), piece('body', 'boneknight'), piece('offHand', 'wraith', 'rune'), piece('head', 'slime')];
  assert.deepEqual(grantedSkills(dataService, wornEssences(dataService, rows)), [
    { id: 'essence_regenerate', level: 2, maxLevel: 5, kind: 'active', sourceItemId: 'piece_body' },
    { id: 'essence_lifesteal', level: 1, maxLevel: 3, kind: 'passive', sourceItemId: 'piece_mainHand_sword' },
    { id: 'ice_bolt', level: 1, maxLevel: 5, kind: 'active', sourceItemId: 'piece_offHand_rune' },
  ]);
  assert.match(fs.readFileSync(path.join(root, 'apps/api/src/modules/character/character.service.ts'), 'utf8'), /grantedSkills: grantedSkills\(/);
});
function gambits({ worn = [], ranks = [], saved = [] } = {}) {
  const { GambitService } = api('gambit/gambit.service');
  const repository = (entity) => ({ findBy: async () => entity.name === 'EquippedItem' ? worn : ranks });
  const manager = { getRepository: repository };
  const stored = { id: 'p', characterId: 'hero', lines: structuredClone(saved) };
  const pages = { findOne: async () => stored, find: async () => [stored], save: async (x) => x, findOneBy: async () => stored };
  const service = new GambitService(pages, { manager, findOne: async () => ({ id: 'hero', activeGambitPageId: 'other' }) }, dataService, { runFutureCombatMutation: async (_id, work) => work() });
  return { service, stored, save: (...lines) => service.updateGambitPage('hero', 'p', { lines }) };
}
const own = { id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const act = (skillId, rank, condition = own) => line({ id: 'use_skill', params: { skillId, ...(rank === undefined ? {} : { skillRank: rank }) } }, condition);
const refused = async (promise, want) => assert.rejects(promise, (error) => { assert.equal(error.getStatus?.(), 400, error.stack); assert.match(JSON.stringify(error.getResponse()), want); return true; });
const knight = [piece('body', 'boneknight')], NOT_WORN = /This skill comes from an essence you are not wearing\./;
test('saving a line with a granted skill needs the piece worn, up to its level', async () => {
  await gambits({ worn: knight }).save(act('essence_regenerate', 2));
  await gambits({ worn: knight }).save(act('essence_regenerate', 1));
  await gambits({ worn: knight }).save(act('essence_regenerate'));
  await refused(gambits({ worn: knight }).save(act('essence_regenerate', 3)), /skillRank/);
  await refused(gambits().save(act('essence_regenerate', 2)), NOT_WORN);
  await refused(gambits().save(act('essence_regenerate')), NOT_WORN);
  await refused(gambits({ worn: [piece('mainHand', 'giantmosquito', 'sword')] }).save(act('essence_lifesteal', 1)), /skillRank|unknown skillId/);
  // The same target rules as any skill.
  await gambits({ worn: knight }).save(act('essence_regenerate', 2, { id: 'foe_nearest', params: {} })); // a self skill, whatever the reason
  await refused(gambits({ worn: knight }).save({ ...act('essence_regenerate', 2), conditions: [own, { id: 'foe_nearest' }] }), /must be about who/);
});
test('the granted Ice Bolt is allowed without the Staff mastery, only up to the essence', async () => {
  const wraith = [piece('offHand', 'wraith', 'rune')], at = (rank) => act('ice_bolt', rank, { id: 'foe_nearest', params: {} });
  await gambits({ worn: wraith }).save(at(1));
  await refused(gambits({ worn: wraith }).save(at(2)), /skillRank/);
  await gambits({ worn: wraith, ranks: [{ weaponType: 'staff', skillRanks: { ice_bolt: 3 } }] }).save(at(3));
  await refused(gambits().save(at(1)), /skillRank/);
});
test('after the piece comes off, the saved line loads and the page still saves, but no new one gets in', async () => {
  const kept = { ...act('essence_regenerate', 2), id: 'l1' };
  const { service, save } = gambits({ saved: [kept] });
  assert.equal((await service.getGambitPages('hero'))[0].lines[0].action.params.skillId, 'essence_regenerate');
  const after = await save({ ...kept, conditions: [{ ...own, params: { ...own.params, value: 5 } }] }, line({ id: 'attack' }, { id: 'foe_nearest' }));
  assert.equal(after.lines.length, 2);
  await refused(save(kept, act('essence_sting', 1)), NOT_WORN);
  await refused(save(act('essence_regenerate', 1)), NOT_WORN);
  // In the fight the line is skipped and the next one plays.
  const result = fight([hero({}, page(use('essence_regenerate'), attack)), foe()], { maxTicks: 30 });
  assert.equal(casts(result, 'essence_regenerate').length, 0);
  assert.ok(events(result, 'attack').length > 0);
});
test('the tournament page accepts any granted skill of the catalogue, up to its highest level', async () => {
  const { service } = gambits();
  await service.assertValidGambitPage([act('essence_regenerate', 5)], 'hero', undefined, 'catalog');
  await refused(service.assertValidGambitPage([act('essence_regenerate', 6)], 'hero', undefined, 'catalog'), /skillRank/);
});

(async () => {
  let failed = 0;
  for (const [name, run] of tests) try { await run(); } catch (error) { failed++; console.error(`FAIL ${name}\n`, error.stack.split('\n').slice(0, 9).join('\n')); }
  console.log(`essence-actives: ${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
