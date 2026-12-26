// Direct-execution Node test: `node apps/api/test/rod-healer.test.js` (after building shared and api).
// The Rod tree, and its healer branch: Dispel, Savior's Martyr, Life Blow.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { simulateBattleV2, resolveRankScaledSkill, treeLayout, selectGroupGambit } = shared;
const { CharacterService } = require('../dist/apps/api/src/modules/character/character.service.js');
const { GambitService } = require('../dist/apps/api/src/modules/gambit/gambit.service.js');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service.js');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const catalogStatuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
// A soul as the next tasks will declare it, and the servant, which is neither buff nor debuff.
const statuses = { ...catalogStatuses, necromastering: catalogStatuses.necromastering ?? { id: 'necromastering', stackable: true, maxStacks: 2, polarity: 'buff' }, plain: { id: 'plain' } };
const rod = Object.fromEntries(trees.trees.rod.map((skill) => [skill.id, skill]));

// ---- fixtures ---------------------------------------------------------------------
const ranked = (id, rank = 1) => ({ ...resolveRankScaledSkill(rod[id], rank), masteryRank: rank });
const now = (skill) => ({ ...skill, baseCastTicks: 0 });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 1000, maxHp: 1000, sp: 1000, maxSp: 1000, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'rod', twoHanded: false }], equippedWeaponTypes: ['rod'], ...o,
});
const page = (...lines) => ({ lines: lines.map(([conditions, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [conditions].flat(), action })) });
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const always = { id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const foeAlive = { id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const allyAlive = { id: 'ally_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const ko = (scope) => ({ id: `${scope}_has_status`, params: { status: 'ko' } });
const NONE = { lines: [] };
const unit = (kind, team) => (id, row, column, o = {}, gambits = NONE, extra = {}) => ({ id, kind, team, position: { row, column }, snapshot: stats(o), gambits, inventory: {}, ...(kind === 'monster' ? { attackIntervalTicks: 2 } : {}), ...extra });
const hero = unit('character', 'a'), rival = unit('character', 'b'), monster = unit('monster', 'b');
const far = () => monster('m', 5, 9);
const on = (type, o = {}) => ({ type, appliedAtTick: 0, expiresAtTick: 1000, ...o });
const input = (actors, { seed = 's', maxTicks = 40, statusDefs = statuses, version = {} } = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1, ...version,
  seed, tickDurationMs: 500, maxTicks, definitions: { items, skills: {}, statuses: statusDefs }, actors,
});
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, skillId) => of(result, 'use_skill').filter((e) => e.payload.skillId === skillId);
const held = (result, id) => result.actorsAfter[id].statusEffects.map((s) => s.type).sort();
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- the tree -----------------------------------------------------------------------
function allocator() {
  const row = { characterId: 'c', weaponType: 'rod', level: 20, xp: 0, spentSkillPoints: 0, skillRanks: {} };
  const repo = { findOne: async () => row, save: async (entity) => entity };
  const masteryRepo = { manager: { transaction: async (work) => work({ getRepository: () => repo }) } };
  const service = new CharacterService({ findOne: async () => ({ id: 'c', userId: 'u', level: 1 }) }, masteryRepo, {}, {}, {},
    { getSkillsForWeapon: (category) => trees.trees[category] ?? [] }, { runFutureCombatMutation: async (_id, work) => work() });
  return (ranks) => service.applyMasteryRanks('u', 'rod', ranks);
}
const HEALER = { light_of_heaven: 5, wisp_flow: 3, dispel: 2, saviors_martyr: 2, life_blow: 5 };
const NECROMANCER = { light_of_heaven: 5, wisp_flow: 5, madness: 5, necromastery: 2, necromancer: 3 };

test('the tree sums 30, with the gates of the spec', () => {
  assert.deepEqual(Object.fromEntries(trees.trees.rod.map((s) => [s.id, [s.maxRank, ...[s.prerequisite, ...(s.alsoRequires ?? [])].filter(Boolean).map((g) => `${g.skillId} ${g.rank}`)]])), {
    light_of_heaven: [5], wisp_flow: [5, 'light_of_heaven 1'],
    dispel: [2, 'wisp_flow 3', 'light_of_heaven 5'], saviors_martyr: [3, 'dispel 2'], life_blow: [5, 'saviors_martyr 2'],
    madness: [5, 'wisp_flow 5', 'light_of_heaven 5'], necromastery: [2, 'madness 3'], necromancer: [3, 'necromastery 2'],
  });
  assert.equal(trees.trees.rod.reduce((sum, s) => sum + s.maxRank, 0), 30);
});

test('both paths allocate one point at a time; no 20-point build holds Life Blow and Necromancer', async () => {
  for (const build of [HEALER, NECROMANCER]) {
    const allocate = allocator(), ranks = {};
    for (const [id, target] of Object.entries(build)) for (let rank = 1; rank <= target; rank++) { ranks[id] = rank; await allocate({ ...ranks }); }
  }
  // The cheapest way to one point in each.
  const both = { light_of_heaven: 5, wisp_flow: 5, dispel: 2, saviors_martyr: 2, life_blow: 1, madness: 3, necromastery: 2, necromancer: 1 };
  assert.equal(Object.values(both).reduce((a, b) => a + b), 21);
  await assert.rejects(allocator()(both), /exceed available/);
});

test('each half of a double gate is asked for, one rank short is refused', async () => {
  const refused = async (ranks) => assert.rejects(allocator()(ranks), /Prerequisite not met/, JSON.stringify(ranks));
  await refused({ light_of_heaven: 4, wisp_flow: 3, dispel: 1 });
  await refused({ light_of_heaven: 5, wisp_flow: 2, dispel: 1 });
  await refused({ light_of_heaven: 4, wisp_flow: 5, madness: 1 });
  await refused({ light_of_heaven: 5, wisp_flow: 4, madness: 1 });
  await refused({ light_of_heaven: 5, wisp_flow: 3, dispel: 1, saviors_martyr: 1 });
  await refused({ light_of_heaven: 5, wisp_flow: 3, dispel: 2, saviors_martyr: 1, life_blow: 1 });
  await refused({ light_of_heaven: 5, wisp_flow: 5, madness: 2, necromastery: 1 });
  await refused({ light_of_heaven: 5, wisp_flow: 5, madness: 3, necromastery: 1, necromancer: 1 });
  await allocator()({ light_of_heaven: 5, wisp_flow: 3, dispel: 1 });
  await allocator()({ light_of_heaven: 5, wisp_flow: 5, madness: 1 });
});

test('the layout: the two branches mirror each other, a line for every gate', () => {
  const { nodes, edges } = treeLayout(trees.trees.rod);
  const at = Object.fromEntries(nodes.map((n) => [n.id, [n.x, n.row]]));
  assert.deepEqual(at, { light_of_heaven: [0, 0], wisp_flow: [0, 1], dispel: [-0.5, 2], saviors_martyr: [-0.5, 3], life_blow: [-0.5, 4], madness: [0.5, 2], necromastery: [0.5, 3], necromancer: [0.5, 4] });
  assert.deepEqual(edges.filter((e) => ['dispel', 'madness'].includes(e.to)).map((e) => [e.to, e.from, e.rank]).sort(),
    [['dispel', 'light_of_heaven', 5], ['dispel', 'wisp_flow', 3], ['madness', 'light_of_heaven', 5], ['madness', 'wisp_flow', 5]]);
});

test('numbers of the six new skills, text in both languages, icon', () => {
  const numbers = (id) => Array.from({ length: rod[id].maxRank }, (_, i) => ranked(id, i + 1)).map((s) => [s.spCost, s.baseCastTicks, s.cooldownTicks]);
  assert.deepEqual(numbers('dispel'), [[40, 6, 40], [40, 2, 20]]);
  assert.deepEqual(numbers('saviors_martyr'), [[120, 20, 40], [160, 16, 40], [200, 12, 40]]);
  assert.deepEqual(numbers('life_blow'), [[150, 16, 120], [175, 14, 120], [200, 12, 120], [225, 10, 120], [250, 8, 120]]);
  assert.deepEqual(numbers('madness'), Array(5).fill([80, 4, 120]));
  assert.deepEqual(numbers('necromastery'), Array(2).fill([0, 0, 0]));
  assert.deepEqual(numbers('necromancer'), Array(3).fill([200, 6, 60]));
  for (const id of Object.keys(rod).slice(2)) {
    assert.ok(rod[id].description && rod[id].descriptionPt && rod[id].description !== rod[id].descriptionPt, id);
    assert.ok(!/[\u2013\u2014]/.test(rod[id].description + rod[id].descriptionPt), id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/skill-icons/${id}.svg`)), id);
  }
});

// ---- Dispel -------------------------------------------------------------------------
const cleric = (line, o = {}, rank = 1, extra = {}) => hero('c', 5, 1, { ...own(now(ranked('dispel', rank))), ...o }, page([line, use('dispel')]), extra);
const DEBUFFS = Object.values(catalogStatuses).filter((s) => s.polarity === 'debuff').map((s) => s.id);
// Whirlwind lets no skill in, Dispel included: greatsword-tree.test.js.
const BUFFS = Object.values(statuses).filter((s) => s.polarity === 'buff' && !s.skillImmune).map((s) => s.id);
// Some last only while whoever gave them stands (Provoke, Guardian Link): given by the caster.
const every = [...DEBUFFS, ...BUFFS, 'plain'].map((id) => on(id, catalogStatuses[id]?.tiedToSource ? { byActorId: 'c' } : {}));

test('on an ally: every debuff, nothing else; the caster can be that ally', () => {
  // Silence would stop the caster and Invisible its actions: only the ally carries them.
  const result = fight([cleric([{ id: 'ally_has_status', params: { status: 'poison' } }]), hero('d', 6, 1, { statusEffects: every }), far()], { maxTicks: 1 });
  assert.deepEqual(uses(result, 'dispel').map((e) => [e.targetIds[0], e.payload.spSpent]), [['d', 40]]);
  assert.deepEqual(held(result, 'd'), [...BUFFS, 'plain'].sort());
  assert.deepEqual(of(result, 'status_expire').map((e) => e.payload.statusId).sort(), [...DEBUFFS].sort(), 'each is told once');
  for (const line of [always, { id: 'ally_has_status', params: { status: 'slow' } }]) {
    const self = fight([cleric([line], { statusEffects: [on('slow'), on('burn'), on('kombucha')] }), far()], { maxTicks: 1 });
    assert.deepEqual([uses(self, 'dispel')[0].targetIds[0], held(self, 'c')], ['c', ['kombucha']]);
  }
});

test('on a foe: every buff, rage, reflections and souls included; stacks count as one', () => {
  const seen = every.filter((s) => s.type !== 'invisible');
  const result = fight([cleric([foeAlive]), rival('m', 5, 6, { statusEffects: [...seen, on('necromastering'), on('prowess')] })], { maxTicks: 1 });
  assert.deepEqual(held(result, 'm'), [...DEBUFFS, 'plain'].sort());
  for (const id of ['rage', 'physical_reflection', 'magic_reflection', 'necromastering', 'prowess']) assert.equal(of(result, 'status_expire').filter((e) => e.payload.statusId === id).length, 1, id);
  assert.equal(uses(result, 'dispel')[0].payload.damage, 0);
});

test('essences and food stay', () => {
  const essence = { flags: ['rooted'], reactions: [], damageTaken: { melee: 0.5 } };
  const foodBuffs = [{ itemId: 'food_bread', hpRegenPerTenTicks: 5, spRegenPerTenTicks: 0, remainingTicks: 100 }];
  const result = fight([cleric([foeAlive]), rival('m', 5, 6, { essence, foodBuffs, statusEffects: [on('rage')] })], { maxTicks: 1 });
  assert.deepEqual(held(result, 'm'), []);
  assert.deepEqual(result.actorsAfter.m.essence, essence);
  assert.equal(result.actorsAfter.m.foodBuffs.length, 1);
});

test('with nothing to take off the line is skipped, and it picks whoever has something', () => {
  const nothing = fight([cleric([allyAlive]), hero('d', 6, 1, { statusEffects: [on('kombucha')] }), rival('m', 5, 6, { statusEffects: [on('burn')] })], { maxTicks: 5 });
  assert.equal(uses(nothing, 'dispel').length, 0);
  assert.equal(nothing.actorsAfter.c.sp, 1000);
  const second = fight([cleric([foeAlive]), monster('m', 5, 3), monster('n', 5, 8, { statusEffects: [on('rage')] })], { maxTicks: 5 });
  assert.deepEqual(uses(second, 'dispel').map((e) => e.targetIds[0]), ['n']);
});

test('the cast takes 6 or 2 ticks and it recharges in 40 or 20', () => {
  for (const [rank, ticks, recharge] of [[1, 6, 40], [2, 2, 20]]) {
    const caster = hero('c', 5, 1, own(ranked('dispel', rank)), page([foeAlive, use('dispel')]));
    const result = fight([caster, monster('m', 5, 6, { statusEffects: [on('rage')] })], { maxTicks: 10 });
    assert.deepEqual([of(result, 'cast_start')[0].tick, uses(result, 'dispel')[0].tick], [0, ticks]);
    assert.equal(uses(result, 'dispel')[0].payload.cooldown.durationTicks, recharge + 1);
  }
});

test('Light of Heaven takes 2/2.5/3/3.5/4 s, and a lower rank chosen in the Gambit takes its own time', () => {
  const healed = (learned, skillRank) => {
    const line = use('light_of_heaven'); if (skillRank) line.params = { ...line.params, skillRank };
    const result = fight([hero('c', 5, 1, { hp: 10, ...own(ranked('light_of_heaven', learned)) }, page([always, line])), far()], { maxTicks: 12 });
    return uses(result, 'light_of_heaven')[0].tick - of(result, 'cast_start')[0].tick;
  };
  assert.deepEqual([1, 2, 3, 4, 5].map((rank) => healed(rank)), [4, 5, 6, 7, 8]);
  assert.deepEqual([1, 3].map((rank) => healed(5, rank)), [4, 6]);
});

// ---- Savior's Martyr -------------------------------------------------------------------
const martyr = (rank, line = always, o = {}) => hero('c', 5, 1, { hp: 100, ...own(now(ranked('saviors_martyr', rank))), ...o }, page([line, use('saviors_martyr')]));
test('the last status ran out during the cast: it fizzles, no SP and no cooldown spent', () => {
  const brief = on('slow', { expiresAtTick: 3 });
  const result = fight([hero('c', 5, 1, own(ranked('dispel', 1)), page([{ id: 'ally_has_status', params: { status: 'slow' } }, use('dispel')])), hero('d', 6, 1, { statusEffects: [brief] }), far()], { maxTicks: 14 });
  assert.deepEqual(of(result, 'cast_fizzle').map((e) => [e.tick, e.payload.skillId]), [[6, 'dispel']]);
  assert.deepEqual([uses(result, 'dispel').length, result.actorsAfter.c.sp, result.actorsAfter.c.cooldowns['skill:dispel'] ?? 0], [0, 1000, 0]);
});

test('heals each member for 12/16/20% of their own maximum HP, the caster too, for no HP', () => {
  [[1, 0.12, 120], [2, 0.16, 160], [3, 0.2, 200]].forEach(([rank, share, sp]) => {
    const result = fight([martyr(rank), hero('d', 0, 9, { hp: 100, maxHp: 2000 }), hero('e', 9, 0, { hp: 990 }), hero('f', 7, 1, { hp: 0 }), monster('m', 5, 9, { hp: 500 })], { maxTicks: 1 });
    const hp = (id) => result.actorsAfter[id].hp;
    assert.deepEqual([hp('c'), hp('d'), hp('e'), hp('f'), hp('m')], [100 + 1000 * share, 100 + 2000 * share, 1000, 0, 500]);
    assert.equal(result.actorsAfter.c.sp, 1000 - sp);
    assert.deepEqual(uses(result, 'saviors_martyr').map((e) => [e.targetIds[0], e.payload.healAmount]), [['c', 1000 * share]], 'one use of the skill');
    assert.deepEqual(of(result, 'splash').map((e) => [e.targetIds[0], e.payload.healAmount]), [['d', 2000 * share], ['e', 10]]);
  });
});

test('an ally condition sets it off; a fallen one only when the line asks for KO', () => {
  const hurt = { id: 'ally_hp', params: { comparator: 'lt', unit: 'percent', value: 50 } };
  const casts = (line, hp) => uses(fight([martyr(1, line, { hp: 1000 }), hero('d', 6, 1, { hp }), far()], { maxTicks: 1 }), 'saviors_martyr').length;
  assert.deepEqual([casts(hurt, 400), casts(hurt, 600), casts(hurt, 0), casts(ko('ally'), 0)], [1, 0, 0, 1]);
  // Whoever set it off may fall during the cast: the others are still healed.
  const slow = hero('c', 5, 1, { hp: 1000, ...own(ranked('saviors_martyr', 3)) }, page([hurt, use('saviors_martyr')]));
  const poison = on('poison', { damagePerTick: 400, damageIntervalTicks: 5, nextDamageAtTick: 5, damageType: 'pure' });
  const result = fight([slow, hero('d', 6, 1, { hp: 400, statusEffects: [poison] }), hero('e', 7, 1, { hp: 600 }), far()], { maxTicks: 14 });
  assert.equal(of(result, 'ko', 'd').length, 1);
  assert.deepEqual([of(result, 'cast_start')[0].tick, uses(result, 'saviors_martyr')[0].tick, result.actorsAfter.e.hp], [0, 12, 800]);
});

// ---- Life Blow ------------------------------------------------------------------------
const reviver = (rank = 1, { cast = false, o = {}, lines = [[ko('ally'), use('life_blow')]] } = {}) => hero('c', 5, 1, { ...own(cast ? ranked('life_blow', rank) : now(ranked('life_blow', rank))), ...o }, page(...lines));
test('brings one KO ally back with 20/30/40/50/60% HP, the SP it had and no status', () => {
  [[1, 200, 150], [2, 300, 175], [3, 400, 200], [4, 500, 225], [5, 600, 250]].forEach(([rank, hp, sp]) => {
    const fallen = { hp: 0, sp: 70, statusEffects: [on('kombucha'), on('burn'), on('necromastering')] };
    const result = fight([reviver(rank), hero('d', 6, 1, fallen), hero('e', 7, 1, fallen), far()], { maxTicks: 1 });
    const [cast, ...more] = uses(result, 'life_blow');
    assert.equal(more.length, 0);
    const [up, down] = cast.targetIds[0] === 'd' ? ['d', 'e'] : ['e', 'd'];
    assert.deepEqual([result.actorsAfter[up].hp, result.actorsAfter[up].sp, held(result, up)], [hp, 70, []]);
    assert.equal(result.actorsAfter[down].hp, 0);
    assert.deepEqual([cast.payload.healAmount, cast.payload.spSpent, result.actorsAfter.c.sp], [hp, sp, 1000 - sp]);
    assert.equal(of(result, 'revive')[0].targetIds[0], up);
  });
});

test('cast 16/14/12/10/8, cooldown 120', () => {
  [16, 14, 12, 10, 8].forEach((ticks, i) => {
    const result = fight([reviver(i + 1, { cast: true }), hero('d', 6, 1, { hp: 0 }), far()], { maxTicks: 20 });
    assert.deepEqual([of(result, 'cast_start')[0].tick, uses(result, 'life_blow')[0].tick, uses(result, 'life_blow')[0].payload.cooldown.durationTicks], [0, ticks, 121]);
  });
});

test('someone else got the ally up during the cast: it fizzles, no SP and no cooldown spent', () => {
  // The tea is drunk late: its line waits for the fallen one's friend to be burned below half.
  const poison = on('poison', { damagePerTick: 600, damageIntervalTicks: 6, nextDamageAtTick: 6, damageType: 'pure', expiresAtTick: 7 });
  const friend = hero('e', 7, 1, { statusEffects: [poison] }, page([[ko('ally'), { id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 50 } }], { id: 'use_item', params: { itemId: 'super_tonic_sapupema_tea', target: 'ally' } }]), { inventory: { super_tonic_sapupema_tea: 1 } });
  const result = fight([reviver(1, { cast: true }), hero('d', 6, 1, { hp: 0 }), friend, far()], { maxTicks: 20 });
  assert.deepEqual([of(result, 'cast_start')[0].tick, of(result, 'revive').length, of(result, 'revive')[0].tick], [0, 1, 6]);
  assert.deepEqual(of(result, 'cast_fizzle').map((e) => [e.tick, e.payload.skillId]), [[16, 'life_blow']]);
  assert.equal(uses(result, 'life_blow').length, 0);
  assert.deepEqual([result.actorsAfter.c.sp, result.actorsAfter.c.cooldowns['skill:life_blow'] ?? 0, result.actorsAfter.d.hp], [1000, 0, 500]);
});

test('alone, or with everyone up, the line is skipped and the next one acts', () => {
  const lines = [[ko('ally'), use('life_blow')], [foeAlive, { id: 'attack' }]];
  for (const friends of [[], [hero('d', 6, 1)]]) {
    const result = fight([reviver(1, { lines, o: { atk: 1 } }), ...friends, monster('m', 5, 2)], { maxTicks: 10 });
    assert.equal(uses(result, 'life_blow').length, 0);
    assert.ok(of(result, 'attack', 'c').length > 0);
  }
});

test('the fallen healer revives nobody with it, and its Fairy line below still works', () => {
  const fairy = [ko('self'), { id: 'use_item', params: { itemId: 'fairy_in_a_bottle', target: 'self' } }];
  const poison = on('poison', { damagePerTick: 600, damageIntervalTicks: 2, nextDamageAtTick: 2, damageType: 'pure', expiresAtTick: 3 });
  for (const [skill, line] of [['life_blow', ko('ally')], ['dispel', allyAlive]]) {
    const healer = { ...hero('c', 5, 1, { hp: 500, sp: skill === 'dispel' ? 1000 : 1000, ...own(ranked(skill)), statusEffects: [poison] }, page([line, use(skill)], fairy)), inventory: { fairy_in_a_bottle: 1 } };
    const result = fight([healer, hero('d', 6, 1, { hp: 1000, statusEffects: [on('slow')] }), far()], { maxTicks: 4 });
    assert.equal(of(result, 'ko', 'c').length, 1);
    assert.deepEqual(of(result, 'use_item', 'c').map((e) => e.payload.itemId), ['fairy_in_a_bottle'], skill);
    assert.equal(result.actorsAfter.c.hp, 1000);
  }
});

test('whoever is revived on an enemy ground effect meets it', () => {
  const wall = { ...resolveRankScaledSkill(trees.trees.staff.find((s) => s.id === 'fire_wall'), 4), masteryRank: 4, baseCastTicks: 0, spCost: 0 };
  const mage = rival('m', 5, 6, { matk: 100, ...own(wall) }, page([foeAlive, use('fire_wall')]));
  const bait = hero('b', 5, 2);
  const healer = hero('h', 5, 0, own({ ...ranked('life_blow', 5), baseCastTicks: 4 }), page([ko('ally'), use('life_blow')]));
  const result = fight([healer, bait, hero('d', 5, 5, { hp: 0 }), mage], { maxTicks: 8 });
  const back = of(result, 'revive')[0];
  assert.ok(back && of(result, 'ground_start').length);
  assert.deepEqual(of(result, 'splash', 'm').filter((e) => e.targetIds[0] === 'd').map((e) => e.tick), [back.tick]);
});

async function deathXp(result, id) {
  const service = Object.create(SharedBattleService.prototype);
  const actor = { id, kind: 'character', team: 'a', inventory: {}, snapshot: { level: 1, maxHp: 1000, maxSp: 1000, masteryEquipment: [] } };
  const row = { id: 'b', state: 'started', mapId: 'field', seed: 'seed', revision: 1, startAt: new Date(0), endAt: new Date(1000), snapshot: { actors: [actor] }, log: result, result: { roster: [] } };
  const character = { id, hpCurrent: 1000, spCurrent: 1000, level: 1, xp: 500, dietLevels: {}, knownItemIds: [] };
  const manager = { getRepository: () => ({ save: async (x) => x, findOneBy: async () => null }), query: async (sql, args) => { if (sql.startsWith('SELECT * FROM shared_battles')) return [row]; if (sql.startsWith('UPDATE shared_battles SET state=')) row.state = args[1]; return []; } };
  Object.assign(service, { data: { getXpToNextLevel: () => 1000 }, inventory: {}, quests: {} });
  await service.resolve({ characters: [character], manager, now: 1000 }, row, async () => {}, true, result);
  return character.xp;
}
test('back in time, the fight ends with no death penalty', async () => {
  const party = (skill) => fight([reviver(1, { o: skill ? {} : { sp: 0 } }), hero('d', 6, 1, { hp: 100, statusEffects: [on('poison', { damagePerTick: 100, damageIntervalTicks: 2, nextDamageAtTick: 2, damageType: 'pure' })] }), far()], { maxTicks: 8 });
  const saved = party(true), lost = party(false);
  assert.deepEqual([of(saved, 'ko', 'd').length, saved.actorsAfter.d.hp, lost.actorsAfter.d.hp], [1, 200, 0]);
  assert.deepEqual([await deathXp(saved, 'd'), await deathXp(lost, 'd')], [500, 480]);
});

// ---- the Gambit ---------------------------------------------------------------------
test('the page accepts Ally: KO with Life Blow, and only that; Martyr takes Self or Ally conditions', async () => {
  const skills = Object.values(trees.trees).flat();
  const service = Object.create(GambitService.prototype);
  service.dataService = { getSkillById: (id) => skills.find((s) => s.id === id) ?? null, getSkillTrees: () => trees, getItemById: (id) => items[id] ?? null, getStatusEffects: () => Object.values(catalogStatuses), getGambitCatalog: () => read('gambit_catalog.json'), getItems: () => read('items.json') };
  const errors = async (conditions, skillId) => (await service.validateGambitLine({ priority: 1, conditions: [conditions].flat(), action: use(skillId) })).errors.map((e) => e.message);
  assert.deepEqual(await errors(ko('ally'), 'life_blow'), []);
  assert.deepEqual(await errors([ko('ally'), { id: 'self_sp', params: { comparator: 'gt', unit: 'percent', value: 50 } }], 'life_blow'), []);
  for (const line of [allyAlive, always, foeAlive, ko('foe'), [ko('foe'), allyAlive]]) assert.equal((await errors(line, 'life_blow')).length > 0, true, JSON.stringify(line));
  assert.ok((await errors(ko('self'), 'life_blow')).length > 0);
  for (const line of [always, allyAlive, [always, foeAlive]]) assert.deepEqual(await errors(line, 'saviors_martyr'), [], JSON.stringify(line));
  assert.ok((await errors(foeAlive, 'saviors_martyr')).length > 0);
  for (const line of [always, allyAlive, foeAlive]) assert.deepEqual(await errors(line, 'dispel'), [], JSON.stringify(line));
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok - ${name}`); }
    catch (error) { failed++; console.error(`not ok - ${name}\n  ${error.stack.split('\n').slice(0, 14).join('\n  ')}`); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
