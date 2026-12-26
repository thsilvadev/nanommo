// Direct-execution Node test: `node apps/api/test/shield-tree.test.js` (after building shared and api).
// The Shield tree: Provoke, Guardian Link, Bulwark, Shield Charge and Shield Throw.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { simulateBattleV2, replayBattleV2, isImmune, resolveRankScaledSkill, calculateGroupMasteryXpAwards, persistStatusEffectsAtCheckpoint, statusEffectsForBattle } = require(path.join(root, 'packages/shared/dist'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const catalog = read('skill_trees.json');
const trees = catalog.trees;
const statusList = read('status_effects.json').statusEffects;
const statuses = Object.fromEntries(statusList.map((status) => [status.id, status]));
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const shield = Object.fromEntries(trees.shield.map((skill) => [skill.id, skill]));
const NEW = ['provoke', 'guardian_link', 'bulwark', 'shield_charge', 'shield_throw'];

// ---- fixtures ---------------------------------------------------------------------
const skillOf = (tree, id, rank = 1, o = {}) => ({ ...resolveRankScaledSkill(trees[tree].find((skill) => skill.id === id), rank), masteryRank: rank, ...o });
const sh = (id, rank = 1, o = {}) => skillOf('shield', id, rank, o);
const now = (id, rank = 1, o = {}) => sh(id, rank, { baseCastTicks: 0, ...o });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 1e7, maxHp: 1e7, sp: 1000, maxSp: 1000, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'sword', twoHanded: false }, { slot: 'offHand', category: 'shield', twoHanded: false }], equippedWeaponTypes: ['sword', 'shield'], ...o,
});
const page = (...lines) => ({ lines: lines.map(([conditions, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [conditions].flat(), action })) });
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const always = { id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const foeAlive = { id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const attack = [foeAlive, { id: 'attack' }];
const NONE = { lines: [] };
const unit = (kind, team) => (id, row, column, o = {}, gambits = NONE, extra = {}) => ({ id, kind, team, position: { row, column }, snapshot: stats(o), gambits, inventory: {}, ...(kind === 'monster' ? { attackIntervalTicks: 2 } : {}), ...extra });
const hero = unit('character', 'a'), rival = unit('character', 'b'), monster = unit('monster', 'b');
const on = (type, o = {}) => ({ type, appliedAtTick: 0, expiresAtTick: 1000, ...o });
/** A Bleed as Swordsmanship leaves it. */
const bleed = (damagePerTick = 25, o = {}) => ({ type: 'bleed', appliedAtTick: 0, sourceActorId: 'c', sourceSkillId: 'swordsmanship', damagePerTick, damageIntervalTicks: 10, nextDamageAtTick: 10, damageType: 'pure', ...o });
const VERSIONS = { balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1 };
const input = (actors, { seed = 's', maxTicks = 40, version = VERSIONS, definitions = {} } = {}) => ({ version: 2, ...version, seed, tickDurationMs: 500, maxTicks, definitions: { items, skills: {}, statuses, ...definitions }, actors });
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, skillId) => of(result, 'use_skill').filter((e) => e.payload.skillId === skillId);
const held = (result, id) => result.actorsAfter[id].statusEffects.map((s) => s.type).sort();
const status = (result, id, type) => result.actorsAfter[id].statusEffects.find((s) => s.type === type);
/** The share `got` is of `base`, the roll of ±1% aside. */
const about = (got, base, text) => assert.ok(Math.abs(got / base - 1) < 0.0101, `${text ?? ''} ${got} is not about ${base}`);
/** One user of a skill, with it as its only line. */
const caster = (id, row, column, skill, o = {}, conditions = foeAlive, extra = {}) => hero(id, row, column, { ...own(...[skill].flat()), ...o }, page([conditions, use([skill].flat()[0].id)]), extra);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);


const ticks = (events) => events.map((e) => e.tick);
/** Cooldown left at the start: the skill is ready exactly at `tick`. */
const readyAt = (tick, ...skills) => ({ ...own(...skills), cooldowns: Object.fromEntries(skills.map((s) => [`skill:${s.id}`, tick + 1])) });
/** Someone who uses this skill, and only it, from `tick` on. */
const strikes = (team, id, row, column, tick, skill, o = {}, extra = {}) => team(id, row, column, { ...readyAt(tick, { cooldownTicks: 500, ...skill, baseCastTicks: 0 }), ...o }, page([skill.target === 'foe' ? foeAlive : always, use(skill.id)]), extra);
const swings = (id, row, column, atk, o = {}, extra = {}) => monster(id, row, column, { atk, ...o }, page(attack), { attackIntervalTicks: 2, ...extra });
const nextFight = (result, id = 'c') => statusEffectsForBattle(persistStatusEffectsAtCheckpoint(result.actorsAfter[id].statusEffects, result.durationTicks - 1, 1_000_000, 500), 1_000_000, 500);
const moves = (result, reason) => of(result, 'move').filter((e) => e.payload.reason === reason);
const aimed = (result, id, from, to) => result.events.filter((e) => e.actorId === id && e.action === 'attack' && e.tick >= from && e.tick < to).map((e) => e.targetIds[0]);
const only = (list) => [...new Set(list)];
const lowestHp = [{ id: 'foe_lowest_hp' }, { id: 'attack' }];
const walks = (speed = 200) => ({ canMove: true, moveSpeed: speed, moveSpeedBase: speed });
const spin = (id, row, column, o = {}, team = hero) => team(id, row, column, { ...own(skillOf('greatsword', 'whirlwind', 1, { ranged: true, maxRange: 10 })), ...o }, page([foeAlive, use('whirlwind')]));
const shares = (result) => of(result, 'damage_shared');

// ---- the tree -----------------------------------------------------------------------
test('the tree sums 30, with the gates of the spec; Shield Bash and War Cry stay as they were', () => {
  assert.deepEqual(Object.fromEntries(trees.shield.map((s) => [s.id, [s.maxRank, ...(s.prerequisite ? [`${s.prerequisite.skillId} ${s.prerequisite.rank}`] : [])]])), {
    shield_bash: [5], war_cry: [5, 'shield_bash 5'], provoke: [3, 'war_cry 3'], guardian_link: [4, 'provoke 3'], bulwark: [3, 'guardian_link 3'],
    shield_charge: [5, 'war_cry 3'], shield_throw: [5, 'shield_charge 3'],
  });
  assert.equal(trees.shield.reduce((sum, s) => sum + s.maxRank, 0), 30);
  assert.ok(NEW.every((id) => shield[id].requiresWeaponEquipped === 'shield' && shield[id].category === 'shield'));
  assert.deepEqual([shield.war_cry.effect.type, shield.war_cry.effect.defBonusPerRank, shield.shield_bash.kind], ['defense_buff', 10, 'passive']);
});
test('numbers, text in both languages, icons and the Gambit lists', () => {
  const numbers = (id) => { const s = shield[id]; return [s.spCostByRank ?? s.spCost, s.baseCastTicks, s.cooldownTicks]; };
  assert.deepEqual(Object.fromEntries(NEW.map((id) => [id, numbers(id)])), {
    provoke: [[40, 50, 60], 0, 50], guardian_link: [30, 2, 120], bulwark: [[30, 40, 50], 0, 120], shield_charge: [26, 0, 40], shield_throw: [20, 2, 30],
  });
  for (const id of NEW) {
    assert.ok(shield[id].description && shield[id].descriptionPt && shield[id].description !== shield[id].descriptionPt, id);
    assert.ok(!/[\u2013\u2014]/.test(shield[id].description + shield[id].descriptionPt), id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/skill-icons/${id}.svg`)), `${id} icon`);
  }
  const lists = []; (function walk(node) { if (Array.isArray(node) && node.includes('root')) lists.push(node); else if (node && typeof node === 'object') Object.values(node).forEach(walk); })(read('gambit_catalog.json'));
  assert.equal(lists.length, 6);
  for (const [id, polarity] of [['provoke', 'buff'], ['provoked', 'debuff'], ['guarded', 'buff'], ['bulwark', 'buff']]) {
    assert.ok(lists.every((list) => list.includes(id)), id);
    assert.ok(statuses[id].description && statuses[id].locales['pt-BR'].description, id);
    assert.deepEqual([statuses[id].endsOnKo, statuses[id].polarity], [true, polarity], id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/status/${id}.svg`)), `${id} status icon`);
  }
});

// ---- Provoke ---------------------------------------------------------------------------
const tank = (rank = 1, o = {}, extra = {}) => caster('c', 5, 5, sh('provoke', rank), o, foeAlive, extra);
/** A friend anybody would rather hit: hardly any HP. */
const bait = (row = 5, column = 7, o = {}) => hero('w', row, column, { hp: 1000, maxHp: 1e7, ...o });
test('foes in the 3x3 aim only at the caster for 8/12/16 ticks, and the caster has the Defense meanwhile', () => {
  [[8, 5, 40], [12, 10, 50], [16, 15, 60]].forEach(([lasts, def, sp], i) => {
    const greedy = (id, row, column) => monster(id, row, column, { atk: 1 }, page(lowestHp), { attackIntervalTicks: 1 });
    const result = fight([tank(i + 1), bait(), greedy('m', 5, 6), greedy('far', 5, 8)], { maxTicks: 30 });
    const [cast] = uses(result, 'provoke');
    assert.deepEqual([cast.tick, cast.payload.spSpent], [0, sp]);
    const mine = cast.actorStates.c.statusEffects.find((s) => s.type === 'provoke'), his = cast.actorStates.m.statusEffects.find((s) => s.type === 'provoked');
    assert.deepEqual([mine.defBonus, mine.expiresAtTick, his.expiresAtTick, his.byActorId], [def, lasts, lasts, 'c']);
    assert.ok(!cast.actorStates.far.statusEffects.length, 'two cells away');
    assert.deepEqual(only(aimed(result, 'm', 0, lasts)), ['c']);
    assert.deepEqual(only(aimed(result, 'm', lasts, 30)), ['w'], 'then it chooses again');
    assert.deepEqual(only(aimed(result, 'far', 0, 30)), ['w']);
    assert.deepEqual(held(result, 'c').concat(held(result, 'm')), []);
  });
  assert.deepEqual(ticks(uses(fight([tank(), monster('m', 5, 6)], { maxTicks: 60 }), 'provoke')), [0, 51]);
});
test('its skills for foes too; those for itself, its friends and the ground around it still work', () => {
  const bolt = skillOf('bow', 'violent_shot', 1, { baseCastTicks: 0, cooldownTicks: 0, spCost: 0 });
  const shooter = monster('m', 5, 6, own(bolt), page([{ id: 'foe_lowest_hp' }, use('violent_shot')]));
  const shots = uses(fight([tank(), bait(), shooter], { maxTicks: 14 }), 'violent_shot').map((e) => [e.tick, e.targetIds[0]]);
  assert.deepEqual(only(shots.filter(([t]) => t < 8).map(([, id]) => id)), ['c']);
  assert.deepEqual(only(shots.filter(([t]) => t > 8).map(([, id]) => id)), ['w']);
  const heal = skillOf('rod', 'light_of_heaven', 1, { baseCastTicks: 0, spCost: 0 });
  const friend = fight([tank(), monster('m', 5, 6, { ...own(heal), matk: 100 }, page([{ id: 'ally_hp', params: { comparator: 'lt', unit: 'percent', value: 90 } }, use('light_of_heaven')])), monster('n', 9, 9, { hp: 10 })], { maxTicks: 3 });
  assert.equal(uses(friend, 'light_of_heaven')[0].targetIds[0], 'n');
  const cry = fight([tank(), monster('m', 5, 6, own(now('war_cry')), page([always, use('war_cry')]))], { maxTicks: 3 });
  assert.equal(uses(cry, 'war_cry').length, 1);
  // An area around itself hits whoever is there, its blow being aimed at the caster.
  const quake = fight([tank(), bait(4, 6, { hp: 1e6 }), monster('m', 5, 6, { ...own(skillOf('greatsword', 'heavy_swing', 1, { baseCastTicks: 0 })), atk: 100 }, page([{ id: 'foe_lowest_hp' }, use('heavy_swing')]))], { maxTicks: 3 });
  assert.equal(uses(quake, 'heavy_swing')[0].targetIds[0], 'c');
  assert.equal(of(quake, 'splash')[0].targetIds[0], 'w');
});
test('a cast already running keeps its target', () => {
  const long = skillOf('bow', 'violent_shot', 1, { baseCastTicks: 5 });
  const result = fight([caster('c', 5, 5, sh('provoke'), readyAt(2, sh('provoke'))), bait(), monster('m', 5, 6, own(long), page([{ id: 'foe_lowest_hp' }, use('violent_shot')]))], { maxTicks: 7 });
  assert.equal(uses(result, 'provoke')[0].tick, 2);
  assert.deepEqual(uses(result, 'violent_shot').map((e) => [e.tick, e.targetIds[0]]), [[5, 'w']]);
});
test('it ends at once if the caster falls or can no longer be chosen', () => {
  const greedy = (id, row, column, atk = 1) => monster(id, row, column, { atk }, page(lowestHp), { attackIntervalTicks: 1 });
  const fell = fight([tank(3, { hp: 10, maxHp: 1e6 }), bait(4, 7, { hp: 1e6 }), greedy('m', 5, 6, 50)], { maxTicks: 10 });
  const [ko] = of(fell, 'ko', 'c');
  assert.ok(ko.tick < 5);
  assert.ok(of(fell, 'status_expire', 'm').some((e) => e.tick === ko.tick && e.payload.statusId === 'provoked'));
  assert.deepEqual(only(aimed(fell, 'm', ko.tick + 1, 10)), ['w']);
  const cloak = skillOf('dagger', 'shadow_step', 1, { baseCastTicks: 0 });
  const vanished = fight([hero('c', 5, 5, { ...own(sh('provoke', 3), cloak), cooldowns: { 'skill:shadow_step': 5 } }, page([foeAlive, use('provoke')], [always, use('shadow_step')])), bait(4, 7), greedy('m', 5, 6)], { maxTicks: 10 });
  const [gone] = uses(vanished, 'shadow_step');
  assert.ok(of(vanished, 'status_expire').some((e) => e.tick === gone.tick && e.actorId === 'm' && e.payload.statusId === 'provoked'));
  assert.ok(!held(vanished, 'c').includes('provoke'));
  assert.deepEqual(only(aimed(vanished, 'm', gone.tick + 1, 10)), ['w']);
});
test('a boss shrugs it off; with nobody around to provoke, nothing is spent', () => {
  assert.deepEqual([isImmune({ rank: 'boss' }, 'provoked'), isImmune({ rank: 'miniboss' }, 'provoked')], [true, false]);
  const boss = (o = {}) => monster('b', 5, 6, o, NONE, { rank: 'boss' });
  const mixed = fight([tank(), boss(), monster('m', 5, 4)], { maxTicks: 2 });
  assert.deepEqual([of(mixed, 'immune').map((e) => [e.targetIds[0], e.payload.effect]), held(mixed, 'b'), held(mixed, 'm')], [[['b', 'provoked']], [], ['provoked']]);
  for (const foes of [[boss()], [monster('m', 5, 7)]]) {
    const result = fight([tank(), ...foes], { maxTicks: 4 });
    assert.deepEqual([uses(result, 'provoke').length, result.actorsAfter.c.sp], [0, 1000]);
  }
});
test('a provoked foe walks to the caster; one held by Root out of its reach goes back to its own Gambit at once', () => {
  // Provoked beside, then thrown far: it comes back past the bait.
  const result = fight([tank(3), bait(5, 9), monster('m', 5, 8, { atk: 1, ...walks(), statusEffects: [on('provoked', { byActorId: 'c', expiresAtTick: 16 })] }, page(attack), { attackIntervalTicks: 2 })], { maxTicks: 16 });
  assert.ok(moves(result, 'approach').some((e) => e.actorId === 'm' && e.targetIds[0] === 'c'));
  assert.deepEqual(only(aimed(result, 'm', 0, 16)), ['c']);
  const taunted = (until = 16) => on('provoked', { byActorId: 'c', expiresAtTick: until });
  const rooted = (o = {}, lines = [attack], ends = 1000) => fight([hero('c', 5, 2), bait(5, 9), monster('m', 5, 8, { atk: 1, ...walks(), statusEffects: [taunted(30), on('root', { expiresAtTick: ends })], ...o }, page(...lines), { attackIntervalTicks: 2 })], { maxTicks: 30 });
  assert.deepEqual([only(aimed(rooted(), 'm', 0, 4)), only(aimed(rooted(), 'm', 4, 30))], [['w'], ['w']]);
  // The roots let go first: it is after the caster again.
  const freed = rooted({}, [attack], 10);
  assert.deepEqual([only(aimed(freed, 'm', 0, 10)), only(aimed(freed, 'm', 10, 30))], [['w'], ['c']]);
  assert.ok(moves(freed, 'approach').every((e) => e.tick >= 10));
  // The same for one that never walks (Thornsprout).
  const planted = fight([hero('c', 5, 2), bait(5, 9), monster('m', 5, 8, { atk: 1, statusEffects: [taunted(30)], moveSpeed: 0 }, page(attack), { attackIntervalTicks: 2 })], { maxTicks: 30 });
  assert.deepEqual(only(aimed(planted, 'm', 0, 30)), ['w']);
});
test('an Antidote and Rage say which statuses they take off', () => {
  const gone = (result, id, actor) => of(result, 'status_expire', actor).filter((e) => e.payload.statusId === id).length;
  const drink = [always, { id: 'use_item', params: { itemId: 'antidote' } }];
  const cured = fight([hero('c', 5, 2, { statusEffects: [on('poison')] }, page(drink), { inventory: { antidote: 1 } }), monster('m', 5, 8)], { maxTicks: 4 });
  assert.deepEqual([gone(cured, 'poison', 'c'), held(cured, 'c')], [1, ['antidote_ward']]);
  const rage = { ...catalog.monsterSkills.find((skill) => skill.id === 'monster_skill_rage'), baseCastTicks: 0 };
  const mad = fight([hero('c', 5, 2), monster('m', 5, 8, { ...own(rage), statusEffects: [on('burn')] }, page([always, use(rage.id)]))], { maxTicks: 4 });
  assert.deepEqual([gone(mad, 'burn', 'm'), held(mad, 'm')], [1, ['rage']]);
});
test('held by Root, line by line: what reaches the caster still goes to the caster, the rest does not', () => {
  const held = [on('provoked', { byActorId: 'c', expiresAtTick: 30 }), on('root')];
  const bolt = skillOf('bow', 'violent_shot', 1, { baseCastTicks: 0, cooldownTicks: 6, spCost: 0 }), jab = skillOf('sword', 'power_strike', 1, { baseCastTicks: 0, cooldownTicks: 6, spCost: 0 });
  const near = { id: 'foe_nearest' };
  const both = (skills, lines, column = 2, o = {}) => fight([hero('c', 5, column), bait(5, 9), monster('m', 5, 8, { atk: 1, ...walks(), ...own(...skills), statusEffects: held, ...o }, page(...lines), { attackIntervalTicks: 2 })], { maxTicks: 20 });
  const targets = (result, id) => only(uses(result, id).map((e) => e.targetIds[0]));
  const mixed = both([bolt], [[near, use('violent_shot')], [near, { id: 'attack' }]]);
  assert.deepEqual([targets(mixed, 'violent_shot'), only(aimed(mixed, 'm', 0, 20))], [['c'], ['w']], 'the shot reaches, the fist does not');
  assert.deepEqual(targets(both([jab], [[near, use('power_strike')]]), 'power_strike'), ['w'], 'a skill too short goes back to its Gambit');
  // Reach is counted as when the blow is made: beside it, both obey.
  const beside = both([jab], [[{ id: 'foe_lowest_hp' }, use('power_strike')], [{ id: 'foe_lowest_hp' }, { id: 'attack' }]], 7);
  assert.deepEqual([targets(beside, 'power_strike'), only(aimed(beside, 'm', 0, 20))], [['c'], ['c']]);
  // A bow reaches from where it is held; one cell too far and it does not.
  const bow = { basicAttackDamageType: 'ranged', basicAttackRange: 5, combatStyle: 'ranged' };
  assert.deepEqual([only(aimed(both([], [[near, { id: 'attack' }]], 2, bow), 'm', 0, 20)), only(aimed(both([], [[near, { id: 'attack' }]], 1, bow), 'm', 0, 20))], [['c'], ['w']]);
  // Thrown things reach anywhere, and not every foe that stands still is held.
  const flask = Object.values(items).find((item) => item.effect?.foeOnly);
  const thrower = rival('m', 5, 8, { ...walks(), statusEffects: held }, page([near, { id: 'use_item', params: { itemId: flask.id, target: 'foe' } }]), { inventory: { [flask.id]: 1 } });
  assert.equal(of(fight([hero('c', 5, 2), bait(5, 9), thrower], { maxTicks: 8 }), 'use_item')[0].targetIds[0], 'c');
});
test('two provokers: the latest has it', () => {
  const result = fight([tank(3), caster('d', 5, 7, sh('provoke', 1), readyAt(3, sh('provoke'))), monster('m', 5, 6, { atk: 1 }, page(attack), { attackIntervalTicks: 1 })], { maxTicks: 16 });
  assert.deepEqual([only(aimed(result, 'm', 1, 3)), only(aimed(result, 'm', 4, 11))], [['c'], ['d']]);
  assert.ok(!of(result, 'status_apply').some((e) => e.tick === 3 && e.payload.statusId === 'provoked' && e.actorId === 'c'));
});
test('in the tournament a rival is provoked too, items included', () => {
  const flask = Object.values(items).find((item) => item.effect?.foeOnly);
  const greedy = rival('r', 5, 6, { atk: 1, attackSpeed: 800 }, page([{ id: 'foe_lowest_hp' }, { id: 'use_item', params: { itemId: flask.id, target: 'foe' } }], lowestHp), { inventory: { [flask.id]: 1 } });
  const result = simulateBattleV2({ ...input([tank(3), bait(), greedy], { maxTicks: 24 }), tournamentRulesVersion: 2 });
  assert.equal(of(result, 'use_item', 'r')[0].targetIds[0], 'c');
  assert.deepEqual([only(aimed(result, 'r', 1, 16)), only(aimed(result, 'r', 17, 24))], [['c'], ['w']]);
});
test('a foe that spins or holds a skill is not provoked, and it shows', () => {
  const result = fight([tank(), spin('s', 5, 6, {}, rival)], { maxTicks: 1 });
  // The caster went first here: whoever spins later is caught. The other way round it is not.
  assert.deepEqual(held(result, 's').includes('provoked'), true);
  const late = fight([caster('c', 5, 5, sh('provoke'), readyAt(2, sh('provoke'))), spin('s', 5, 6, {}, rival)], { maxTicks: 4 });
  assert.deepEqual([held(late, 's'), of(late, 'splash').filter((e) => e.payload.skillId === 'provoke').map((e) => [e.targetIds[0], e.payload.immune, e.payload.reason])], [['whirlwind'], [['s', true, 'no_effect']]]);
});
test('a Dispel on the foe frees it', () => {
  const priest = rival('p', 0, 0, own(skillOf('rod', 'dispel', 2, { baseCastTicks: 0, ranged: true, maxRange: 10 })), page([{ id: 'ally_hp', params: { comparator: 'gt', unit: 'percent', value: 0 } }, use('dispel')]));
  assert.ok(!held(fight([tank(), monster('m', 5, 6), priest], { maxTicks: 2 }), 'm').includes('provoked'));
});

// ---- Guardian Link ------------------------------------------------------------------------
const link = (share = 0.4, by = 'g') => on('guarded', { share, byActorId: by, sourceActorId: by });
const guard = (o = {}, lines = NONE, extra = {}) => hero('g', 5, 4, o, lines, extra);
const friend = (o = {}, lines = NONE, extra = {}) => hero('w', 5, 5, { statusEffects: [link()], ...o }, lines, extra);
test('cast on an ally, never on oneself; 120 ticks; 10/20/30/40%', () => {
  [0.1, 0.2, 0.3, 0.4].forEach((share, i) => {
    const result = fight([caster('g', 5, 4, sh('guardian_link', i + 1), {}, always), hero('w', 5, 5), monster('m', 9, 9)], { maxTicks: 3 });
    const [cast] = uses(result, 'guardian_link'); const given = status(result, 'w', 'guarded');
    assert.deepEqual([cast.tick, cast.payload.spSpent, given.share, given.byActorId, given.expiresAtTick, held(result, 'g')], [2, 30, share, 'g', 122, []]);
  });
  const alone = fight([caster('g', 5, 4, sh('guardian_link'), {}, always), monster('m', 9, 9)], { maxTicks: 6 });
  assert.deepEqual([uses(alone, 'guardian_link').length, of(alone, 'cast_start').length, alone.actorsAfter.g.sp], [0, 0, 1000]);
});
test('a share of the final number, after DEF and marks, goes to the guard as it is', () => {
  const marks = [link(), on('blood_rage', { lowHpDamageBonus: 0, damageTakenBonus: 0.15 })];
  // The guard has DEF, a mark and a reflection of its own: none of them has a say.
  const wall = { def: 500, statusEffects: [on('blood_rage', { lowHpDamageBonus: 0, damageTakenBonus: 0.15 }), on('physical_reflection', { reflectPercent: 100 })] };
  const result = fight([guard(wall), friend({ def: 50, statusEffects: marks }), swings('m', 5, 6, 1000)], { maxTicks: 3 });
  const [blow] = of(result, 'attack', 'm'); const [part] = shares(result);
  assert.ok(blow.payload.damage < 1150, 'DEF counted');
  assert.equal(part.payload.damage, Math.floor(blow.payload.damage * 0.4));
  assert.deepEqual([blow.payload.shared, part.actorId, part.targetIds, part.payload.damageType, part.tick], [part.payload.damage, 'w', ['g'], 'pure', blow.tick]);
  assert.deepEqual([1e7 - result.actorsAfter.w.hp, 1e7 - result.actorsAfter.g.hp], [blow.payload.damage - part.payload.damage, part.payload.damage]);
  assert.deepEqual(of(result, 'reflect'), []);
  assert.equal(result.actorsAfter.m.hp, 1e7);
});
test('Magic Barrier comes first, and what it holds is shared by nobody', () => {
  const barrier = on('magic_barrier', { absorbRemaining: 1e6 });
  const ball = strikes(monster, 'm', 5, 7, 1, skillOf('staff', 'fire_ball', 1, { ranged: true, maxRange: 10 }), { matk: 1000 });
  const result = fight([guard(), friend({ statusEffects: [link(), barrier] }), ball], { maxTicks: 2 });
  assert.deepEqual([shares(result), result.actorsAfter.w.hp, result.actorsAfter.g.hp], [[], 1e7, 1e7]);
});
test('damage over time and damage given back are shared as well', () => {
  const bled = fight([guard(), friend({ statusEffects: [link(), bleed(100, { nextDamageAtTick: 2 })] }), monster('m', 9, 9)], { maxTicks: 4 });
  assert.deepEqual([1e7 - bled.actorsAfter.w.hp, 1e7 - bled.actorsAfter.g.hp], [60, 40]);
  const quills = { id: 'q', kind: 'passive', reaction: { trigger: 'damaged', returnDefPercent: 100 } };
  const pricked = fight([guard(), friend({ atk: 1000, attackSpeed: 800 }, page(attack)), monster('m', 5, 6, { def: 100, ...own(quills), passiveSkills: ['q'] })], { maxTicks: 4 });
  const count = of(pricked, 'reflect').length;
  assert.ok(count > 0);
  assert.deepEqual([1e7 - pricked.actorsAfter.w.hp, 1e7 - pricked.actorsAfter.g.hp], [60 * count, 40 * count]);
});
test('never shared twice: guards of guards, and two who guard each other', () => {
  const chain = fight([guard({ statusEffects: [link(0.4, 'x')] }), hero('x', 0, 0), friend(), swings('m', 5, 6, 1000)], { maxTicks: 3 });
  assert.ok(chain.actorsAfter.g.hp < 1e7);
  assert.equal(chain.actorsAfter.x.hp, 1e7);
  const pair = fight([guard({ statusEffects: [link(0.4, 'w')] }), friend(), swings('m', 5, 6, 1000)], { maxTicks: 3 });
  assert.equal(shares(pair).length, of(pair, 'attack', 'm').filter((e) => e.payload.hit).length);
});
test('it can bring the guard down: Last Stand and the Fairy have their say; the link ends with either', () => {
  const dies = fight([guard({ hp: 10 }), friend(), swings('m', 5, 6, 1000)], { maxTicks: 8 });
  assert.equal(of(dies, 'ko', 'g').length, 1);
  assert.equal(shares(dies).length, 1, 'then the whole is its own again');
  assert.deepEqual(held(dies, 'w'), []);
  const stands = fight([guard({ hp: 10, ...own(skillOf('greatsword', 'last_stand')) }), friend(), swings('m', 5, 6, 1000)], { maxTicks: 5 });
  assert.deepEqual([stands.actorsAfter.g.hp, held(stands, 'g'), of(stands, 'ko')], [1, ['last_stand'], []]);
  const fairy = Object.keys(items).find((id) => items[id].effect?.type === 'revive_full_cleanse');
  const saved = fight([guard({ hp: 10, maxHp: 500 }, page([{ id: 'upon_death' }, { id: 'use_item', params: { itemId: fairy } }]), { inventory: { [fairy]: 1 } }), friend(), swings('m', 5, 6, 1000)], { maxTicks: 8 });
  assert.deepEqual([of(saved, 'revive').length, saved.actorsAfter.g.hp, held(saved, 'w')], [1, 500, []]);
  const lost = fight([guard(), friend({ hp: 10, maxHp: 1000 }), swings('m', 5, 6, 1000)], { maxTicks: 8 });
  assert.ok(of(lost, 'ko', 'w').length === 1 && !held(lost, 'w').includes('guarded'));
});
test('a guard felled in the middle of an area falls once and is not hit again', () => {
  for (const id of ['earthbreaker', 'whirlwind']) {
    const skill = skillOf('greatsword', id, 1, { ranged: true, maxRange: 10 });
    // Ids decide the order: the friend ("a") is hit before its guard ("g").
    const result = fight([hero('g', 5, 5, { hp: 10 }), hero('a', 4, 6, { statusEffects: [link()] }), hero('z', 6, 6), strikes(rival, 'r', 5, 6, 0, skill, { atk: 5000 })], { maxTicks: 14 });
    assert.equal(of(result, 'ko', 'g').length, 1, id);
    const [ko] = of(result, 'ko', 'g');
    assert.ok(!result.events.some((e) => e.actorId === 'r' && e.targetIds[0] === 'g' && result.events.indexOf(e) > result.events.indexOf(ko) && ['splash', 'use_skill'].includes(e.action)), id);
  }
});
test('the attacker gets what its whole blow is worth: lifesteal, and the kill', () => {
  const drain = { reactions: [{ trigger: 'drain', skillId: 'essence_lifesteal', healPercent: 10 }], flags: [] };
  const result = fight([guard(), friend(), rival('r', 5, 6, { atk: 10000, hp: 1, essence: drain }, page(attack))], { maxTicks: 6 });
  const [blow] = of(result, 'attack', 'r').filter((e) => e.payload.hit);
  assert.equal(of(result, 'lifesteal')[0].payload.healAmount, Math.floor(blow.payload.damage * 0.1));
  const reaper = skillOf('greatsword', 'reaper');
  const kill = fight([guard(), friend({ hp: 100, maxHp: 100 }), strikes(rival, 'r', 5, 6, 0, reaper, { atk: 1000, hp: 10, maxHp: 1000 })], { maxTicks: 2 });
  assert.equal(of(kill, 'lifesteal').length, 1);
  const captain = { ...own(skillOf('sword', 'rally')), atk: 1000, hp: 1e7 };
  const rally = fight([guard({ hp: 10 }), friend(), rival('r', 5, 6, captain, page(attack))], { maxTicks: 6 });
  assert.ok(of(rally, 'status_apply').some((e) => e.actorId === 'r' && e.payload.statusId === 'rally'), 'a guard felled is a foe felled');
});
test('on one ally only the strongest link counts; an equal one waits', () => {
  const linker = (id, row, rank, at) => strikes(hero, id, row, 4, at, sh('guardian_link', rank));
  const up = fight([linker('g', 4, 1, 0), linker('k', 6, 4, 2), hero('w', 5, 5, { hp: 2e7, maxHp: 2e7 }), monster('m', 9, 9)], { maxTicks: 4 });
  assert.deepEqual([status(up, 'w', 'guarded').byActorId, status(up, 'w', 'guarded').share], ['k', 0.4]);
  for (const rank of [1, 4]) {
    // `w` has the most HP: with no other condition, both links go to it.
    const down = fight([linker('g', 4, 4, 0), linker('k', 6, rank, 2), hero('w', 5, 5, { hp: 2e7, maxHp: 2e7 }), monster('m', 9, 9)], { maxTicks: 4 });
    assert.equal(status(down, 'w', 'guarded')?.byActorId ?? 'none', 'g', `rank ${rank}`);
  }
});
test('a guard no skill can touch still pays; one out of reach of all damage does not, and its friend takes it whole', () => {
  const spinning = fight([spin('g', 5, 4, {}), friend(), swings('m', 5, 6, 1000)], { maxTicks: 6 });
  assert.ok(shares(spinning).length > 0 && spinning.actorsAfter.g.hp < 1e7);
  const frozen = fight([guard({ statusEffects: [on('frost_heart')] }), friend(), swings('m', 5, 6, 1000)], { maxTicks: 6 });
  assert.deepEqual([shares(frozen), frozen.actorsAfter.g.hp], [[], 1e7]);
  assert.equal(1e7 - frozen.actorsAfter.w.hp, of(frozen, 'attack', 'm').reduce((sum, e) => sum + e.payload.damage, 0));
});
test('it goes on into the next fight with its guard, and not without', () => {
  const first = fight([strikes(hero, 'g', 5, 4, 0, sh('guardian_link', 4)), hero('w', 5, 5), monster('m', 9, 9)], { maxTicks: 20 });
  const kept = nextFight(first, 'w');
  assert.deepEqual(kept.map((s) => [s.type, s.share, s.byActorId, s.expiresAtTick]), [['guarded', 0.4, 'g', 100]]);
  const second = (...rest) => fight([hero('w', 5, 5, { statusEffects: structuredClone(kept) }), ...rest, swings('m', 5, 6, 1000)], { maxTicks: 5 });
  assert.ok(shares(second(guard())).length > 0);
  for (const without of [second(), second(guard({ hp: 0 }))]) assert.deepEqual([shares(without), held(without, 'w')], [[], []]);
});
test('a tournament bomb is shared, and a guard felled by it is not hit by it again', () => {
  const { TOURNAMENT_BOMB } = require(path.join(root, 'packages/shared/dist'));
  const crowd = [0, 1, 2].flatMap((row) => [0, 1, 2].map((column) => ({ row: row * 3 + 1, column: column * 3 + 1 })));
  const team = crowd.map((p, i) => hero(`a${i}`, p.row, p.column, { statusEffects: i ? [link(0.4, 'a0')] : [], hp: 1e6, maxHp: 1e6 }));
  const result = simulateBattleV2({ ...input([...team, rival('r', 0, 0)], { maxTicks: 560 }), tournamentRulesVersion: 2 });
  assert.ok(shares(result).length > 0);
  assert.ok(shares(result).every((e) => e.payload.damage === Math.floor(TOURNAMENT_BOMB.damage * 0.4)));
});

// ---- Bulwark -----------------------------------------------------------------------------
const planted = (rank = 1, o = {}) => caster('c', 5, 5, sh('bulwark', rank), o, always);
test('8/12/16 ticks; it takes Root off, and no Stun, Root, push or pull gets in', () => {
  [[8, 30], [12, 40], [16, 50]].forEach(([lasts, sp], i) => {
    const cast = fight([planted(i + 1, { statusEffects: [on('root')] }), monster('m', 9, 9)], { maxTicks: 1 });
    assert.deepEqual([held(cast, 'c'), status(cast, 'c', 'bulwark').expiresAtTick, uses(cast, 'bulwark')[0].payload.spSpent], [['bulwark'], lasts, sp]);
    assert.ok(of(cast, 'status_expire', 'c').some((e) => e.payload.statusId === 'root'));
  });
  const blow = (effect) => ({ id: 'blow', name: 'blow', target: 'foe', ranged: true, maxRange: 10, baseCastTicks: 0, cooldownTicks: 500, spCost: 0, masteryRank: 1, damageType: 'physical', effect: { type: 'physical_damage', atkMultiplier: 1, ...effect } });
  for (const [name, effect] of [['stun', { applyStatus: 'stun', statusChance: 1, statusDurationTicks: 4 }], ['root', { applyStatus: 'root', statusChance: 1, statusDurationTicks: 4 }], ['push', { type: 'physical_push', damagePerRank: 10, targetDistance: 6 }]]) {
    const go = (o) => fight([planted(1, o), strikes(monster, 'm', 5, 6, 2, blow(effect), { atk: 100 })], { maxTicks: 4 });
    const safe = go({}); const other = go({ cooldowns: { 'skill:bulwark': 99 } });
    assert.ok(uses(safe, 'blow')[0].payload.damage > 0, `${name}: the damage lands`);
    assert.deepEqual([held(safe, 'c'), safe.actorsAfter.c.position, of(safe, 'immune').map((e) => [e.targetIds[0], e.payload.effect])], [['bulwark'], { row: 5, column: 5 }, [['c', name]]], name);
    assert.ok(held(other, 'c').length > 0 || other.actorsAfter.c.position.column !== 5, `${name} works on others`);
  }
  const hook = { id: 'p', kind: 'passive', reaction: { trigger: 'basic_hit', pull: true } };
  const pulled = (o) => fight([planted(1, o), swings('m', 5, 8, 1, { basicAttackRange: 4, basicAttackDamageType: 'ranged', ...own(hook), passiveSkills: ['p'] })], { maxTicks: 7 });
  assert.equal(moves(pulled({}), 'pull').length, 0);
  assert.ok(of(pulled({}), 'immune').some((e) => e.payload.effect === 'pull'));
  assert.ok(moves(pulled({ cooldowns: { 'skill:bulwark': 99 } }), 'pull').length > 0);
});
test('Fire Wall does not throw it back; Slow and Silence still get in; it lasts no longer than it says', () => {
  const wall = strikes(rival, 'r', 5, 8, 1, skillOf('staff', 'fire_wall', 1, { ranged: true, maxRange: 10 }), { matk: 100 });
  const walker = fight([hero('c', 5, 3, { ...own(sh('bulwark', 3)), atk: 1, ...walks() }, page([always, use('bulwark')], attack)), wall], { maxTicks: 12 });
  assert.deepEqual(moves(walker, 'knockback'), []);
  const hex = (id) => ({ id: 'hex', target: 'foe', ranged: true, maxRange: 10, baseCastTicks: 0, cooldownTicks: 2, spCost: 0, masteryRank: 1, effect: { type: 'apply_status', status: id, durationTicks: 5 } });
  assert.deepEqual(held(fight([planted(), strikes(monster, 'm', 5, 6, 1, hex('silence'))], { maxTicks: 3 }), 'c'), ['bulwark', 'silence']);
  // A Gambit does not waste a pure Stun on it, and a cast on its way when it goes up fizzles for free.
  const stunner = (cast) => monster('m', 5, 6, own({ ...hex('stun'), baseCastTicks: cast, spCost: 7 }), page([foeAlive, use('hex')]));
  assert.deepEqual(ticks(uses(fight([planted(), stunner(0)], { maxTicks: 10 }), 'hex')), [8]);
  const late = fight([planted(1, { cooldowns: { 'skill:bulwark': 3 } }), stunner(4)], { maxTicks: 6 });
  assert.deepEqual([ticks(of(late, 'cast_fizzle', 'm')), late.actorsAfter.m.sp, held(late, 'c')], [[4], 1000, ['bulwark']]);
});
test('a stunned tank cannot cast it; it moves on its own all the same', () => {
  const stunned = fight([planted(1, { statusEffects: [on('stun', { expiresAtTick: 6 })] }), monster('m', 9, 9)], { maxTicks: 8 });
  assert.equal(uses(stunned, 'bulwark')[0].tick, 6);
  const runs = fight([hero('c', 5, 1, { ...own(sh('bulwark'), sh('shield_charge')) }, page([always, use('bulwark')], [foeAlive, use('shield_charge')])), monster('m', 5, 6)], { maxTicks: 3 });
  assert.equal(moves(runs, 'charge').length, 1);
});

// ---- Shield Charge -------------------------------------------------------------------------
const charger = (row, column, o = {}, rank = 1) => caster('c', row, column, sh('shield_charge', rank), o);
test('up to 6 cells in a straight line, stopping beside the target, and the blow on arrival', () => {
  for (const [from, foe, stop] of [[[5, 0], [5, 7], [5, 6]], [[0, 0], [7, 7], [6, 6]], [[2, 1], [4, 6], [4, 5]], [[9, 5], [3, 5], [4, 5]]]) {
    const result = fight([charger(...from, { atk: 100 }), monster('m', ...foe)], { maxTicks: 1 });
    const [run] = moves(result, 'charge'); const [hit] = uses(result, 'shield_charge');
    assert.deepEqual([run.payload.from, run.payload.to, run.targetIds], [{ row: from[0], column: from[1] }, { row: stop[0], column: stop[1] }, ['m']]);
    assert.ok(hit.payload.damage > 0 && result.events.indexOf(hit) > result.events.indexOf(run));
    assert.deepEqual([hit.tick, hit.payload.spSpent, result.actorsAfter.c.position], [0, 26, run.payload.to]);
  }
  const beside = fight([charger(5, 5, { atk: 100 }), monster('m', 5, 6)], { maxTicks: 1 });
  assert.deepEqual([moves(beside, 'charge'), uses(beside, 'shield_charge').length], [[], 1]);
  assert.deepEqual(ticks(uses(fight([charger(5, 5), monster('m', 5, 6)], { maxTicks: 50 }), 'shield_charge')), [0, 41]);
});
test('0.4 of ATK and 0.4/0.55/0.7/0.85/1 of DEF, as it is now', () => {
  [0.4, 0.55, 0.7, 0.85, 1].forEach((share, i) => {
    const hit = (o) => uses(fight([charger(5, 2, { atk: 10000, def: 20000, ...o }, i + 1), monster('m', 5, 6)], { maxTicks: 1 }), 'shield_charge')[0].payload.damage;
    about(hit({}), 4000 + 20000 * share, `rank ${i + 1}`);
    about(hit({ statusEffects: [on('war_cry_def', { defBonus: 10000 })] }), 4000 + 30000 * share, `rank ${i + 1}, War Cry`);
    about(hit({ statusEffects: [on('sunder', { defPenalty: 5000 })] }), 4000 + 15000 * share, `rank ${i + 1}, Sunder`);
  });
});
test('farther than that it walks up first; blocked or held by roots, nothing is spent', () => {
  const far = fight([charger(5, 0, walks()), monster('m', 5, 9)], { maxTicks: 6 });
  assert.ok(moves(far, 'approach').length >= 1);
  assert.deepEqual(moves(far, 'charge')[0].payload.to, { row: 5, column: 8 });
  const wall = strikes(rival, 'r', 0, 5, 0, skillOf('staff', 'fire_wall', 1, { ranged: true, maxRange: 10 }), {});
  const nothing = (result) => { assert.deepEqual([uses(result, 'shield_charge').length, moves(result, 'charge').length, result.actorsAfter.c.sp], [0, 0, 1000]); };
  nothing(fight([charger(5, 2), hero('w', 5, 4), monster('m', 5, 6)], { maxTicks: 6 }));
  nothing(fight([charger(5, 2, { statusEffects: [on('root')] }), monster('m', 5, 6)], { maxTicks: 6 }));
  // Another foe in the way is one it can reach: that one is hit instead.
  assert.deepEqual(uses(fight([charger(5, 2), monster('n', 5, 4), monster('m', 5, 6)], { maxTicks: 2 }), 'shield_charge')[0].targetIds, ['n']);
  // A foe's wall across the line bars it; the fallen do not.
  const barred = fight([charger(5, 5, readyAt(2, sh('shield_charge'))), wall], { maxTicks: 6 });
  assert.equal(of(barred, 'ground_start').length, 1);
  nothing(barred);
  assert.equal(uses(fight([charger(5, 2), hero('w', 5, 4, { hp: 0 }), monster('m', 5, 6)], { maxTicks: 2 }), 'shield_charge').length, 1);
});
test('at someone who spins: the caster gets there, and the blow does nothing', () => {
  const result = fight([caster('c', 5, 1, sh('shield_charge', 5), { ...readyAt(2, sh('shield_charge', 5)), atk: 1000, def: 1000 }), spin('s', 5, 6, {}, rival)], { maxTicks: 4 });
  const [hit] = uses(result, 'shield_charge');
  assert.deepEqual([hit.tick, hit.payload.damage, hit.payload.immune, hit.payload.reason], [2, 0, true, 'no_effect']);
  assert.deepEqual([result.actorsAfter.c.position, moves(result, 'charge').length, result.actorsAfter.s.hp, held(result, 's')], [{ row: 5, column: 5 }, 1, 1e7, ['whirlwind']]);
});

// ---- Shield Throw --------------------------------------------------------------------------
test('up to 7 cells: 0.5 of ATK and 0.6/0.8/1/1.2/1.4 of DEF, and a Stun of one tick that cuts a cast', () => {
  [0.6, 0.8, 1, 1.2, 1.4].forEach((share, i) => {
    const long = skillOf('staff', 'fire_ball', 1, { baseCastTicks: 20, ranged: true, maxRange: 10 });
    const result = fight([caster('c', 5, 1, sh('shield_throw', i + 1), { atk: 10000, def: 20000 }), monster('m', 5, 8, own(long), page([foeAlive, use('fire_ball')]))], { maxTicks: 3 });
    const [hit] = uses(result, 'shield_throw');
    assert.deepEqual([hit.tick, hit.payload.spSpent, hit.payload.damageType], [2, 20, 'physical']);
    about(hit.payload.damage, 5000 + 20000 * share, `rank ${i + 1}`);
    assert.equal(status(result, 'm', 'stun').expiresAtTick, 3);
    assert.deepEqual(of(result, 'cast_interrupted', 'm').map((e) => e.payload.cause), ['stun']);
  });
  assert.equal(uses(fight([caster('c', 5, 1, now('shield_throw')), monster('m', 5, 9)], { maxTicks: 4 }), 'shield_throw').length, 0, '8 cells');
  assert.deepEqual(ticks(uses(fight([caster('c', 5, 1, now('shield_throw')), monster('m', 5, 6)], { maxTicks: 40 }), 'shield_throw')), [0, 31]);
});
test('at someone who spins it does nothing; a boss is hurt and not stunned', () => {
  const spun = fight([strikes(hero, 'c', 5, 1, 2, sh('shield_throw', 5), { atk: 1000, def: 1000 }), spin('s', 5, 6, {}, rival)], { maxTicks: 4 });
  assert.deepEqual([uses(spun, 'shield_throw')[0].payload.immune, spun.actorsAfter.s.hp, held(spun, 's')], [true, 1e7, ['whirlwind']]);
  const boss = fight([strikes(hero, 'c', 5, 1, 0, sh('shield_throw', 5), { atk: 1000 }), monster('m', 5, 6, {}, NONE, { rank: 'boss' })], { maxTicks: 1 });
  assert.ok(boss.actorsAfter.m.hp < 1e7);
  assert.deepEqual(held(boss, 'm'), []);
});

// ---- all together ---------------------------------------------------------------------------
test('mastery: a guard earns nothing for the share it takes, and its Shield still does for the blows on it', () => {
  const policy = { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 };
  const actors = (tied) => [guard({ hp: 1e6 }), friend(tied ? {} : { statusEffects: [] }), swings('m', 5, 6, 1000)];
  const awards = (list) => { const whole = input(list, { maxTicks: 6 }); const result = simulateBattleV2(whole); return [shares(result).length, calculateGroupMasteryXpAwards(whole, result, policy)]; };
  const [tied, one] = awards(actors(true)), [free, other] = awards(actors(false));
  assert.ok(tied > 0 && free === 0);
  assert.deepEqual(one, other);
  assert.ok(one.w.shield > 0 && !one.g.shield, JSON.stringify(one));
});
test('the same fight twice, and replayed half way, is the same fight', () => {
  const lines = page([always, use('bulwark')], [foeAlive, use('provoke')], [{ id: 'ally_lowest_hp' }, use('guardian_link')], [foeAlive, use('shield_charge')], [foeAlive, use('shield_throw')], attack);
  const knight = (team, id, row, column) => team(id, row, column, { ...own(...NEW.map((s) => sh(s, 3))), atk: 200, def: 100, hp: 5000, maxHp: 5000, ...walks(120) }, lines);
  const whole = input([knight(hero, 'g', 5, 1), hero('w', 4, 1, { hp: 5000, maxHp: 5000, atk: 300, ...walks(120) }, page(attack)), knight(rival, 'r', 5, 8), rival('x', 4, 8, { hp: 5000, maxHp: 5000, atk: 300, ...walks(120) }, page(attack))], { maxTicks: 300 });
  const all = simulateBattleV2(structuredClone(whole)).events;
  assert.deepEqual(simulateBattleV2(structuredClone(whole)).events, all);
  for (const id of NEW) assert.ok(all.some((e) => e.action === 'use_skill' && e.payload.skillId === id), id);
  assert.ok(all.some((e) => e.action === 'damage_shared'));
  for (const tick of [0, 5, 20, 60]) assert.deepEqual(replayBattleV2(structuredClone(whole), tick).events, all.filter((e) => e.tick <= tick), `up to ${tick}`);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (error) { failed++; console.error(`not ok - ${name}\n  ${String(error.message).slice(0, 600)}`); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
if (failed) process.exitCode = 1;
