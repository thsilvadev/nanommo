// Direct-execution Node test: `node apps/api/test/rune-tree.test.js` (after building shared and api).
// The Rune tree: Null Rune, Mana Burn, Elemental Infusion, Overload and Time Rune.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { simulateBattleV2, resolveRankScaledSkill, persistStatusEffectsAtCheckpoint, statusEffectsForBattle, weaponElementErrors, itemAffinity } = require(path.join(root, 'packages/shared/dist'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const catalog = read('skill_trees.json');
const trees = catalog.trees;
const statusList = read('status_effects.json').statusEffects;
const statuses = Object.fromEntries(statusList.map((status) => [status.id, status]));
const itemCatalog = read('items.json');
const items = Object.fromEntries(Object.values(itemCatalog).filter(Array.isArray).flat().map((item) => [item.id, item]));
const rune = Object.fromEntries(trees.rune.map((skill) => [skill.id, skill]));

// ---- fixtures ---------------------------------------------------------------------
const skillOf = (tree, id, rank = 1, o = {}) => ({ ...resolveRankScaledSkill(trees[tree].find((skill) => skill.id === id), rank), masteryRank: rank, ...o });
const ru = (id, rank = 1, o = {}) => skillOf('rune', id, rank, o);
const now = (id, rank = 1, o = {}) => ru(id, rank, { baseCastTicks: 0, ...o });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 1e7, maxHp: 1e7, sp: 1000, maxSp: 1000, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'sword', twoHanded: false }, { slot: 'offHand', category: 'rune', twoHanded: false }], equippedWeaponTypes: ['sword', 'rune'], ...o,
});
const page = (...lines) => ({ lines: lines.map(([conditions, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [conditions].flat(), action })) });
const use = (skillId, params = {}) => ({ id: 'use_skill', params: { skillId, ...params } });
const always = { id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const foeAlive = { id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const attack = [foeAlive, { id: 'attack' }];
const NONE = { lines: [] };
const unit = (kind, team) => (id, row, column, o = {}, gambits = NONE, extra = {}) => ({ id, kind, team, position: { row, column }, snapshot: stats(o), gambits, inventory: {}, ...(kind === 'monster' ? { attackIntervalTicks: 2 } : {}), ...extra });
const hero = unit('character', 'a'), rival = unit('character', 'b'), monster = unit('monster', 'b');
const on = (type, o = {}) => ({ type, appliedAtTick: 0, expiresAtTick: 1000, ...o });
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
const nextFight = (result, id = 'c') => statusEffectsForBattle(persistStatusEffectsAtCheckpoint(result.actorsAfter[id].statusEffects, result.durationTicks - 1, 1_000_000, 500), 1_000_000, 500);

const swings = (id, row, column, atk, o = {}, extra = {}) => monster(id, row, column, { atk, ...o }, page(attack), { attackIntervalTicks: 2, ...extra });
const total = (events) => events.reduce((n, e) => n + (e.payload.damage ?? 0), 0);
/** Ratio of two numbers that shared every roll: only the rounding down is left. */
const exactly = (got, base, ratio, text) => assert.ok(base > 0 && Math.abs(got - base * ratio) <= 2, `${text ?? ''} ${got} is not ${ratio} x ${base}`);
const FIRE_BALL = skillOf('staff', 'fire_ball', 1, { baseCastTicks: 0, spCost: 0, cooldownTicks: 0 });

/** Dispel lands on the side its conditions look at. */
const dispeller = () => ({ ...caster('z', 5, 5, skillOf('rod', 'dispel', 1, { baseCastTicks: 0 })), team: 'b' });

// ---- the tree -----------------------------------------------------------------------
test('the tree sums 30, with the gates of the spec; Arcane Dynamo and Magic Barrier stay as they were', () => {
  assert.deepEqual(Object.fromEntries(trees.rune.map((s) => [s.id, [s.maxRank, ...(s.prerequisite ? [`${s.prerequisite.skillId} ${s.prerequisite.rank}`] : [])]])), {
    arcane_dynamo: [5], magic_barrier: [5, 'arcane_dynamo 5'], null_rune: [3, 'magic_barrier 3'], mana_burn: [4, 'null_rune 2'],
    elemental_infusion: [4, 'magic_barrier 3'], overload: [4, 'elemental_infusion 3'], time_rune: [5, 'magic_barrier 5'],
  });
  assert.equal(trees.rune.reduce((sum, s) => sum + s.maxRank, 0), 30);
  assert.deepEqual([rune.arcane_dynamo.effect.spRefundPerRank, rune.magic_barrier.spCostPerRank, rune.magic_barrier.effect.absorbPerRank, rune.magic_barrier.cooldownTicks], [2, 50, 100, 60]);
});
test('SP, cast and recharge of each skill', () => {
  const row = (id, rank) => { const s = ru(id, rank); return [s.spCost, s.baseCastTicks, s.cooldownTicks]; };
  assert.deepEqual([1, 3].map((r) => row('null_rune', r)), [[130, 0, 120], [130, 0, 120]]);
  assert.deepEqual([1, 4].map((r) => row('mana_burn', r)), [[52, 2, 40], [52, 2, 40]]);
  assert.deepEqual([1, 4].map((r) => row('elemental_infusion', r)), [[26, 0, 10], [26, 0, 10]]);
  assert.deepEqual([1, 4].map((r) => row('overload', r)), [[40, 0, 60], [40, 0, 60]]);
  assert.deepEqual([1, 5].map((r) => row('time_rune', r)), [[40, 0, 120], [40, 0, 120]]);
});
test('every new status can be asked about in the Gambit, on the six lists', () => {
  const lists = JSON.stringify(read('gambit_catalog.json'));
  for (const id of ['null_rune', 'infused', 'overload', 'overheated']) assert.equal(lists.split(`"${id}"`).length - 1, 6, id);
});

// ---- Null Rune ------------------------------------------------------------------------
const guarded = (o = {}, rank = 3, gambits, extra) => hero('c', 5, 1, { ...own(now('null_rune', rank)), ...o }, gambits ?? page([always, use('null_rune', { target: 'self' })]), extra);
test('Null Rune takes every debuff off and lasts 8/12/16 ticks, for 130 SP', () => {
  for (const [i, lasts] of [8, 12, 16].entries()) {
    const r = fight([guarded({ statusEffects: [on('poison', { damagePerTick: 5 }), on('slow'), on('bleed'), on('hunters_mark', { damageTakenBonus: 0.1 }), on('rally')] }, i + 1), monster('z', 5, 9)], { maxTicks: 40 });
    const [cast] = uses(r, 'null_rune');
    assert.deepEqual([cast.tick, cast.payload.spSpent, uses(r, 'null_rune').length], [0, 130, 1]);
    assert.deepEqual(of(r, 'status_expire').filter((e) => e.tick === 0).map((e) => e.payload.statusId).sort(), ['bleed', 'hunters_mark', 'poison', 'slow']);
    assert.deepEqual(ticks(of(r, 'status_expire').filter((e) => e.payload.statusId === 'null_rune')), [lasts]);
    assert.deepEqual(held(r, 'c'), ['rally'], 'buffs stay');
  }
});
test('Magic Barrier goes on oneself or on an ally up to 8 cells away', () => {
  const team = (target) => [hero('c', 5, 1, own(now('magic_barrier', 1)), page([always, use('magic_barrier', { target })])), hero('m', 5, 7), monster('z', 1, 9)];
  assert.deepEqual(uses(fight(team('self')), 'magic_barrier').map((e) => e.targetIds), [['c']]);
  const cast = fight(team('ally'));
  assert.deepEqual(uses(cast, 'magic_barrier').map((e) => e.targetIds), [['m']]);
  assert.deepEqual([held(cast, 'c'), held(cast, 'm')], [[], ['magic_barrier']]);
  assert.equal(of(cast, 'move', 'c').length, 0, 'cast from where it stands');
});
test('of several allies: the most max HP, then the lowest share of it, then the furthest, and each gets its own', () => {
  const missing = { id: 'ally_missing_status', params: { status: 'magic_barrier' } };
  const team = (mates) => [hero('c', 5, 1, own({ ...now('magic_barrier', 1), cooldownTicks: 1 }), page([missing, use('magic_barrier', { target: 'ally' })])), ...mates, monster('z', 1, 9)];
  const order = (mates) => uses(fight(team(mates), { maxTicks: 12 }), 'magic_barrier').map((e) => e.targetIds[0]);
  assert.deepEqual(order([hero('whole', 5, 2, { hp: 1000, maxHp: 1000 }), hero('tank', 5, 6, { hp: 3900, maxHp: 4000 }), hero('hurt', 5, 4, { hp: 100, maxHp: 1000 })]), ['tank', 'hurt', 'whole']);
  assert.deepEqual(order([hero('a', 5, 3), hero('b', 5, 6)]), ['b', 'a'], 'the same HP: the furthest');
});
test('it goes on an ally too, and the line says on whom', () => {
  const team = (target, mate = {}) => [hero('c', 5, 1, own(now('null_rune', 1)), page([always, use('null_rune', target ? { target } : {})])), hero('m', 5, 2, mate), monster('z', 5, 9)];
  assert.deepEqual(uses(fight(team('self')), 'null_rune').map((e) => e.targetIds), [['c']]);
  assert.deepEqual(uses(fight(team('ally', { statusEffects: [on('slow')] })), 'null_rune').map((e) => e.targetIds), [['m']]);
  assert.ok(!held(fight(team('ally', { statusEffects: [on('slow')] })), 'm').includes('slow'));
  assert.deepEqual(uses(fight(team()), 'null_rune').map((e) => e.targetIds), [['c']], 'a line that does not say: the side of its conditions');
  assert.deepEqual(uses(fight(team('foe')), 'null_rune').map((e) => e.targetIds), [['c']], 'never on a foe');
  const alone = fight([guarded({}, 1, page([always, use('null_rune', { target: 'ally' })])), monster('z', 5, 9)]);
  assert.equal(uses(alone, 'null_rune').length, 0, 'an ally is someone else');
});
test('no magic damage for as long as it lasts, however many skills come; it all works again afterwards', () => {
  const r = fight([guarded({}, 1), caster('z', 5, 5, FIRE_BALL, { matk: 1000 })].map((a, i) => (i ? { ...a, team: 'b' } : a)), { maxTicks: 14 });
  const balls = uses(r, 'fire_ball');
  const during = balls.filter((e) => e.tick < 8), after = balls.filter((e) => e.tick >= 8);
  assert.ok(during.length >= 5 && after.length >= 3);
  assert.ok(during.every((e) => e.payload.damage === 0 && e.payload.immune === true));
  assert.ok(after.every((e) => e.payload.damage > 0 && !e.payload.immune));
});
test('a magic basic attack does nothing either; a physical one hurts in full, whatever its element', () => {
  const hit = (style, o = {}) => of(fight([hero('c', 5, 4, { ...o, statusEffects: [on('null_rune')] }), swings('z', 5, 5, 500, { matk: 500, basicAttackDamageType: style, element: 'fire' })], { maxTicks: 9 }), 'attack', 'z').filter((e) => e.payload.hit);
  assert.ok(hit('magic').length > 1 && hit('magic').every((e) => e.payload.damage === 0 && e.payload.immune));
  assert.ok(hit('melee').every((e) => e.payload.damage > 480));
  assert.ok(hit('melee', { element: 'earth' }).every((e) => e.payload.damage > 700), 'the element of a physical blow still counts');
});
test('a physical skill with a debuff: the damage goes in, the debuff does not', () => {
  const r = fight([hero('c', 5, 4, { statusEffects: [on('null_rune')] }), { ...strikes(rival, 'z', 5, 5, 0, skillOf('greatsword', 'earthbreaker', 1), { atk: 1000 }) }], { maxTicks: 5 });
  assert.ok(uses(r, 'earthbreaker')[0].payload.damage > 400);
  assert.deepEqual(held(r, 'c'), ['null_rune']);
  assert.deepEqual(of(r, 'immune').map((e) => [e.payload.effect, e.targetIds[0]]), [['stun', 'c']]);
});
test('Silence, Bleed, Poison, Provoke and Hunter\'s Mark do not land; a skill that is only a debuff is not even tried', () => {
  const warded = () => hero('c', 5, 4, { statusEffects: [on('null_rune')] });
  const swordsman = { ...own(skillOf('sword', 'swordsmanship', 5)), atk: 100 };
  const always100 = { ...statuses, bleed: { ...statuses.bleed, procChancePerRank: 1 } };
  assert.deepEqual(held(fight([warded(), rival('z', 5, 5, swordsman, page(attack))], { maxTicks: 9, definitions: { statuses: always100 } }), 'c'), ['null_rune'], 'Bleed');
  const poison = monster('z', 5, 5, { ...own(catalog.monsterSkills.find((s) => s.id === 'monster_skill_poison_sting')), sp: 500 }, page([foeAlive, use('monster_skill_poison_sting')]));
  assert.ok(!held(fight([warded(), poison], { maxTicks: 30 }), 'c').includes('poison'));
  const provoker = rival('z', 5, 5, own(skillOf('shield', 'provoke', 1, { baseCastTicks: 0 })), page([always, use('provoke')]));
  assert.equal(uses(fight([warded(), provoker]), 'provoke').length, 0, 'nobody around it can provoke');
  const both = fight([warded(), hero('m', 4, 4), provoker], { maxTicks: 4 });
  assert.deepEqual([held(both, 'c'), held(both, 'm')], [['null_rune'], ['provoked']]);
  for (const [tree, id] of [['bow', 'hunters_mark'], ['dagger', 'throatchaser'], ['sword', 'sunder']]) {
    assert.equal(uses(fight([warded(), strikes(rival, 'z', 5, 5, 0, skillOf(tree, id, 1, { ranged: true, maxRange: 9 }))]), id).length, 0, id);
  }
  const caught = fight([hero('c', 5, 1, { ...readyAt(2, ru('null_rune', 1)) }, page([always, use('null_rune', { target: 'self' })])), strikes(rival, 'z', 5, 5, 0, skillOf('bow', 'hunters_mark', 1))].map((a, i) => { if (i) a.snapshot.skillDefs.hunters_mark.baseCastTicks = 4; return a; }), { maxTicks: 9 });
  assert.deepEqual([of(caught, 'cast_fizzle').length, caught.actorsAfter.z.sp], [1, 1000], 'the rune came during its cast: no SP spent');
});
test('pushes, heals and buffs get through', () => {
  const shot = fight([hero('c', 5, 4, { statusEffects: [on('null_rune')] }), strikes(rival, 'z', 5, 5, 0, skillOf('bow', 'violent_shot', 1), { atk: 100 })], { maxTicks: 3 });
  assert.equal(of(shot, 'move')[0].payload.reason, 'push');
  assert.deepEqual(held(shot, 'c'), ['null_rune'], 'the slow of the push does not');
  const heal = fight([hero('c', 5, 4, { hp: 100, maxHp: 1000, statusEffects: [on('null_rune')] }), caster('m', 5, 3, skillOf('rod', 'light_of_heaven', 1, { baseCastTicks: 0 }), {}, { id: 'ally_hp', params: { comparator: 'lt', unit: 'percent', value: 50 } }), monster('z', 5, 9)], { maxTicks: 1 });
  assert.ok(uses(heal, 'light_of_heaven')[0].payload.healAmount > 0);
  const buffed = fight([hero('c', 5, 4, { statusEffects: [on('null_rune')] }), strikes(hero, 'm', 5, 3, 0, skillOf('bow', 'concentration', 1)), monster('z', 5, 9)], { maxTicks: 3 });
  assert.deepEqual(held(buffed, 'c'), ['concentrated', 'null_rune']);
});
test('a Blizzard neither hurts nor slows, and does not say so every tick; the slow comes when the rune ends', () => {
  const storm = strikes(rival, 'z', 5, 8, 0, skillOf('staff', 'blizzard', 1), { matk: 1000 });
  const during = (maxTicks) => fight([hero('c', 5, 4, { statusEffects: [on('null_rune', { expiresAtTick: 6 })] }), storm], { maxTicks });
  const early = during(6);
  assert.deepEqual([held(early, 'c'), total(of(early, 'splash')), of(early, 'immune').length], [['null_rune'], 0, 0]);
  const late = during(9);
  assert.deepEqual(held(late, 'c'), ['blizzard']);
  assert.ok(total(of(late, 'splash')) > 0);
});
test('a foe\'s Dispel takes the rune off', () => {
  const r = fight([hero('c', 5, 4, { statusEffects: [on('null_rune')] }), dispeller()], { maxTicks: 3 });
  assert.deepEqual(held(r, 'c'), []);
});
test('the line is skipped while the rune is still on, and what is left of it goes into the next fight, not past a fall', () => {
  const r = fight([guarded({ statusEffects: [on('null_rune', { expiresAtTick: 5 })] }, 3), monster('z', 5, 9)], { maxTicks: 9 });
  assert.deepEqual(ticks(uses(r, 'null_rune')), [5]);
  const [left] = nextFight(r).filter((s) => s.type === 'null_rune');
  assert.equal(left.expiresAtTick, 5 + 16 - 9);
  const fallen = fight([hero('c', 5, 4, { hp: 10, statusEffects: [on('null_rune')] }), hero('m', 1, 1), swings('z', 5, 5, 500)], { maxTicks: 9 });
  assert.equal(fallen.actorsAfter.c.hp, 0);
  assert.deepEqual(held(fallen, 'c'), []);
});

// ---- Mana Burn ------------------------------------------------------------------------
const burn = (rank, foe, o = {}, options = {}) => fight([strikes(hero, 'c', 5, 1, 0, ru('mana_burn', rank), o), foe], { maxTicks: 6, ...options });
test('Mana Burn takes up to 30/60/90/120 SP and does that much magic damage', () => {
  for (const [i, sp] of [30, 60, 90, 120].entries()) {
    const r = burn(i + 1, rival('z', 5, 5, { sp: 500 }));
    const [cast] = uses(r, 'mana_burn');
    assert.deepEqual([cast.payload.spBurned, r.actorsAfter.z.sp, cast.payload.damageType, cast.payload.spSpent], [sp, 500 - sp, 'magical', 52]);
    assert.ok(Math.abs(cast.payload.damage - sp) <= 2, `${cast.payload.damage} of ${sp}`);
  }
});
test('it only burns what is there, Magic Defense reduces it, and a monster has SP to burn too', () => {
  const [little] = uses(burn(4, monster('z', 5, 5, { sp: 25, maxSp: 60 })), 'mana_burn');
  assert.equal(little.payload.spBurned, 25);
  assert.ok(Math.abs(little.payload.damage - 25) <= 1);
  const [resisted] = uses(burn(4, rival('z', 5, 5, { mdefPercent: 50 })), 'mana_burn');
  assert.deepEqual([resisted.payload.spBurned, Math.abs(resisted.payload.damage - 60) <= 1], [120, true]);
});
test('nobody without SP is aimed at, and one emptied during the cast takes nothing', () => {
  assert.equal(uses(burn(4, rival('z', 5, 5, { sp: 0 })), 'mana_burn').length, 0);
  const two = fight([strikes(hero, 'c', 5, 1, 0, ru('mana_burn', 1)), rival('y', 5, 2, { sp: 0 }), rival('z', 5, 5)], { maxTicks: 3 });
  assert.deepEqual(uses(two, 'mana_burn')[0].targetIds, ['z']);
  const race = fight([caster('c', 5, 1, ru('mana_burn', 4)), strikes(hero, 'm', 5, 2, 1, ru('mana_burn', 4)), rival('z', 5, 5, { sp: 100 })], { maxTicks: 6 });
  assert.deepEqual([uses(race, 'mana_burn').map((e) => e.actorId), race.actorsAfter.c.sp, race.actorsAfter.z.sp, of(race, 'cast_fizzle', 'c').length], [['m'], 1000, 0, 1]);
});
test('a foe left without the SP of the skill it is casting does not cast it', () => {
  const r = burn(4, strikes(rival, 'z', 5, 5, 0, skillOf('staff', 'fire_blast', 1), { sp: 130, matk: 1000 }));
  const slow = fight([strikes(hero, 'c', 5, 1, 1, ru('mana_burn', 4)), rival('z', 5, 5, { ...own(skillOf('staff', 'fire_blast', 1, { baseCastTicks: 4 })), sp: ru('mana_burn', 4).effect.burnSpByRank[3], matk: 1000 }, page([foeAlive, use('fire_blast')]))], { maxTicks: 8 });
  assert.ok(uses(r, 'mana_burn').length);
  assert.deepEqual([of(slow, 'cast_start', 'z').length, uses(slow, 'fire_blast').length, of(slow, 'cast_fizzle', 'z').length], [1, 0, 1]);
});
test('on Null Rune the SP burns and nothing hurts; Magic Barrier takes the damage', () => {
  const [warded] = uses(burn(4, rival('z', 5, 5, { statusEffects: [on('null_rune')] })), 'mana_burn');
  assert.deepEqual([warded.payload.spBurned, warded.payload.damage, warded.payload.immune], [120, 0, true]);
  const barrier = burn(4, rival('z', 5, 5, { statusEffects: [on('magic_barrier', { absorbRemaining: 1000 })] }));
  assert.deepEqual([uses(barrier, 'mana_burn')[0].payload.damage, barrier.actorsAfter.z.sp], [0, 880]);
});

// ---- Elemental Infusion -----------------------------------------------------------------
const ELEMENTS = ['fire', 'water', 'earth', 'wind'];
const WEAK = { fire: 'earth', water: 'fire', earth: 'wind', wind: 'water' };
const infuser = (lines, o = {}, rank = 4) => hero('c', 5, 4, { atk: 1000, ...own(ru('elemental_infusion', rank)), ...o }, page(...lines, attack));
const infuse = (skillRank) => [always, use('elemental_infusion', skillRank ? { skillRank } : {})];
const hits = (r) => of(r, 'attack', 'c').filter((e) => e.payload.hit);
test('the rank in the line picks Fire, Water, Earth or Wind for basic attacks, for 120 ticks and 26 SP', () => {
  for (const [i, element] of ELEMENTS.entries()) {
    const against = (body) => fight([infuser([infuse(i + 1)]), monster('z', 5, 5, { element: body })], { maxTicks: 6 });
    const r = against(WEAK[element]);
    assert.deepEqual([status(r, 'c', 'infused').element, status(r, 'c', 'infused').expiresAtTick, uses(r, 'elemental_infusion')[0].payload.spSpent], [element, 120, 26]);
    assert.ok(hits(r).length && hits(r).every((e) => Math.abs(e.payload.damage / 1500 - 1) < 0.011), `${element} on its weak body`);
    assert.ok(hits(against(element)).every((e) => Math.abs(e.payload.damage / 500 - 1) < 0.011), `${element} on its own`);
  }
});
test('it takes the place of the element of the weapon, in both hands, and the body of its owner stays as it is', () => {
  const o = { element: 'water', basicAttackElement: 'holy', basicAttackElements: [{ slot: 'mainHand', element: 'holy', attack: 500 }, { slot: 'offHand', element: 'shadow', attack: 500 }] };
  const plain = fight([infuser([], o), monster('z', 5, 5, { element: 'earth' })], { maxTicks: 6 });
  const r = fight([infuser([infuse(1)], o), swings('z', 5, 5, 1000, { element: 'earth', basicAttackElement: 'fire' })], { maxTicks: 6 });
  assert.ok(hits(plain).every((e) => Math.abs(e.payload.damage / 1000 - 1) < 0.011));
  assert.ok(hits(r).every((e) => Math.abs(e.payload.damage / 1500 - 1) < 0.011));
  assert.ok(of(r, 'attack', 'z').filter((e) => e.payload.hit).every((e) => Math.abs(e.payload.damage / 750 - 1) < 0.011), 'its body is still Water');
});
test('a rank not learned is never used; the element already on the weapon is skipped, another takes its place', () => {
  assert.equal(uses(fight([infuser([infuse(4)], {}, 3), monster('z', 5, 5)]), 'elemental_infusion').length, 0);
  assert.deepEqual(ticks(uses(fight([infuser([infuse(2)]), monster('z', 5, 5)], { maxTicks: 130 }), 'elemental_infusion')), [0, 120], 'again only when it ended');
  const two = fight([infuser([infuse(1), infuse(2)]), monster('z', 5, 5)], { maxTicks: 13 });
  assert.deepEqual(uses(two, 'elemental_infusion').map((e) => e.payload.skillRank), [1, 2], 'one weapon, one element: the last one stays');
  assert.deepEqual([held(two, 'c'), status(two, 'c', 'infused').element], [['infused'], 'water']);
  const born = { basicAttackElement: 'fire', basicAttackElements: [{ slot: 'mainHand', element: 'fire', attack: 1000 }] };
  assert.equal(uses(fight([infuser([infuse(1)], born), monster('z', 5, 5)]), 'elemental_infusion').length, 0);
});
test('physical skills stay neutral, and the element crosses to the next fight with the time left', () => {
  const strike = skillOf('sword', 'power_strike', 1, { baseCastTicks: 0 });
  const r = fight([hero('c', 5, 4, { atk: 1000, statusEffects: [on('infused', { element: 'fire' })], ...own(strike) }, page([foeAlive, use('power_strike')])), monster('z', 5, 5, { element: 'earth' })], { maxTicks: 2 });
  const plain = fight([hero('c', 5, 4, { atk: 1000, ...own(strike) }, page([foeAlive, use('power_strike')])), monster('z', 5, 5, { element: 'earth' })], { maxTicks: 2 });
  assert.equal(uses(r, 'power_strike')[0].payload.damage, uses(plain, 'power_strike')[0].payload.damage);
  const [left] = nextFight(fight([infuser([infuse(3)]), monster('z', 5, 5)], { maxTicks: 20 }));
  assert.deepEqual([left.type, left.element, left.expiresAtTick], ['infused', 'earth', 100]);
});
test('the catalogues give those four elements to a weapon nowhere else, and the check that says so works', () => {
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const check = (change) => { const rows = [itemCatalog, catalog, statusList].map(clone); change?.(...rows); return weaponElementErrors(...rows); };
  assert.deepEqual(check(), []);
  const firstWeapon = (all) => Object.values(all).filter(Array.isArray).flat().find((item) => item.weaponType === 'sword');
  for (const [text, change] of [
    ['an item', (all) => { firstWeapon(all).element = 'fire'; }],
    ['an item, by another name', (all) => { firstWeapon(all).fixedStats.element = 'lightning'; }],
    ['an item that is drunk', (all) => { items.antidote; Object.values(all).filter(Array.isArray).flat().find((item) => item.id === 'antidote').effect = { type: 'apply_status', status: 'infused', element: 'wind' }; }],
    ['an essence with the element', (all) => { all.essences[0].essence.weaponElement = 'earth'; }],
    ['an essence with the skill', (all) => { all.essences[0].essence.skill = { id: 'elemental_infusion', level: 1 }; }],
    ['a skill', (_, skills) => { skills.trees.staff[0].effect.applyStatus = 'infused'; skills.trees.staff[0].effect.elementByRank = ['holy', 'water']; }],
    ['a monster\'s passive', (_, skills) => { skills.monsterSkills[0].reaction = { trigger: 'damaged', applyStatus: 'infused', element: 'fire' }; }],
  ]) assert.equal(check(change).length, 1, text);
  assert.deepEqual(check((all) => { firstWeapon(all).element = 'holy'; }), [], 'Holy and Shadow may come from elsewhere');
  assert.ok(Object.values(items).some((item) => item.slot === 'shoes' && ELEMENTS.includes(itemAffinity(item))), 'shoes still give the body one');
  const { DataService } = require(path.join(root, 'apps/api/dist/apps/api/src/modules/data/data.service.js'));
  const cwd = process.cwd(); process.chdir(path.join(root, 'apps/api'));
  try {
    const service = new DataService();
    const load = service.loadJsonFile.bind(service);
    service.loadJsonFile = (file) => { const data = load(file); if (path.basename(file) === 'items.json') firstWeapon(data).element = 'fire'; return data; };
    assert.throws(() => { service.onModuleInit(); }, /weapon element/i, 'the API does not start');
  } finally { process.chdir(cwd); }
});

// ---- Overload -----------------------------------------------------------------------------
const BONUS = [0.3, 0.45, 0.6, 0.75];
/** Overload on tick 0 (or none), then `skill` on tick 1. The same rolls either way. */
const overloaded = (rank, skill, o = {}, foes = [monster('z', 5, 5)], options = {}) => {
  const s = { cooldownTicks: 500, ...skill, baseCastTicks: 0 };
  const line = [skill.target === 'foe' ? foeAlive : always, use(skill.id)];
  const charged = hero('c', 5, 4, { atk: 1000, matk: 1000, ...own(ru('overload', rank || 1), s), cooldowns: { [`skill:${s.id}`]: 2, ...(rank ? {} : { 'skill:overload': 900 }) }, ...o }, page([always, use('overload')], line, ...(options.lines ?? [])), { inventory: options.inventory ?? {} });
  return fight([charged, ...foes], { maxTicks: 40, ...options });
};
test('Overload adds 30/45/60/75% to the next damaging skill, physical or magic, after everything that reduces it', () => {
  for (const skill of [skillOf('sword', 'power_strike', 3), skillOf('staff', 'fire_blast', 2), skillOf('shield', 'shield_charge', 1)]) for (const rank of [1, 2, 3, 4]) {
    const foes = () => [monster('z', 5, 5, { def: 40, mdefPercent: 30 })];
    const [plain, boosted] = [0, rank].map((r) => uses(overloaded(r, skill, {}, foes()), skill.id)[0]);
    assert.deepEqual([plain.tick, boosted.tick], [1, 1]);
    exactly(boosted.payload.damage, plain.payload.damage, 1 + BONUS[rank - 1], `${skill.id} ${rank}`);
  }
});
test('one skill only, and within 20 ticks', () => {
  const strike = skillOf('sword', 'power_strike', 1);
  const r = overloaded(1, strike, {}, undefined, { maxTicks: 60 });
  assert.equal(uses(r, 'overload')[0].payload.spSpent, 40);
  assert.deepEqual(ticks(of(r, 'status_expire').filter((e) => e.payload.statusId === 'overload')), [1]);
  const late = (at) => { const c = overloaded(1, strike, { cooldowns: { 'skill:power_strike': at + 1 } }, undefined, { maxTicks: 30 }); return uses(c, 'power_strike')[0]; };
  assert.ok(late(19).payload.damage > late(20).payload.damage * 1.25, 'too late on tick 20');
});
test('it is not spent, nor any use, on a skill that does no damage', () => {
  for (const other of [skillOf('shield', 'war_cry', 1), skillOf('rod', 'light_of_heaven', 1), skillOf('sword', 'sunder', 1), skillOf('bow', 'concentration', 1), skillOf('staff', 'blink', 1), skillOf('shield', 'provoke', 1)]) {
    const r = overloaded(1, other, { hp: 5e6 }, undefined, { maxTicks: 6 });
    assert.ok(uses(r, other.id).length, other.id);
    assert.ok(held(r, 'c').includes('overload') && !held(r, 'c').includes('overheated'), other.id);
  }
});
test('then no skill for 8 ticks: the Gambit goes on to attacks and items', () => {
  const potion = Object.values(items).find((i) => i.effect?.type === 'heal_hp');
  const ball = { ...FIRE_BALL, spCost: 0, cooldownTicks: 0 };
  const line = [always, { id: 'use_item', params: { itemId: potion.id, target: 'self' } }];
  const r = fight([hero('c', 5, 4, { atk: 1000, matk: 1000, hp: 5e6, ...own(ru('overload', 1), ball) }, page([always, use('overload')], [foeAlive, use('fire_ball')], line, attack), { inventory: { [potion.id]: 5 } }), monster('z', 5, 5)], { maxTicks: 14 });
  assert.deepEqual(ticks(uses(r, 'fire_ball')).slice(0, 3), [1, 9, 10], 'overheated from tick 1 to tick 9');
  const between = r.events.filter((e) => e.actorId === 'c' && e.tick > 1 && e.tick < 9).map((e) => e.action);
  assert.ok(between.includes('attack') && between.includes('use_item'));
  assert.ok(!statuses.overheated.polarity, 'Dispel and Null Rune do not touch the price of it');
});
test('a skill that fails spends it too, and overheats: Execute on a healthy foe, Blink Strike with nowhere to land', () => {
  const execute = overloaded(1, skillOf('sword', 'execute', 1), {}, undefined, { maxTicks: 6 });
  assert.equal(uses(execute, 'execute')[0].payload.reason, 'too_healthy');
  assert.deepEqual(held(execute, 'c'), ['overheated']);
  // In the corner, with friends of the caster on the three cells around it.
  const walls = [monster('z', 0, 0), ...[[0, 1], [1, 0], [1, 1]].map(([row, column], i) => hero(`w${i}`, row, column))];
  const cornered = overloaded(1, skillOf('dagger', 'blinkstrike', 1), {}, walls, { maxTicks: 6 });
  assert.deepEqual(uses(cornered, 'blinkstrike').map((e) => [e.tick, e.payload.reason, e.payload.damage]), [[1, 'blink_blocked', 0]]);
  assert.deepEqual(held(cornered, 'c'), ['overheated'], 'Overload spent, and the price of it paid');
  const kill = overloaded(4, skillOf('sword', 'execute', 1), {}, [monster('z', 5, 5, { hp: 1.9e6 })], { maxTicks: 6 }), plain = overloaded(0, skillOf('sword', 'execute', 1), {}, [monster('z', 5, 5, { hp: 1.9e6 })], { maxTicks: 6 });
  exactly(uses(kill, 'execute')[0].payload.damage, uses(plain, 'execute')[0].payload.damage, 1.75, 'the trick of the spec');
});
test('everyone an area hits, whatever an arrow or a wall meets: all of it carries the bonus', () => {
  const crowd = () => [monster('z', 5, 5), monster('y', 4, 5), monster('x', 6, 5)];
  const damageOf = (r, id) => [...uses(r, id), ...of(r, 'splash').filter((e) => e.payload.skillId === id)].map((e) => [e.tick, e.targetIds[0], e.payload.damage]);
  for (const [tree, id, foes] of [['greatsword', 'earthbreaker', crowd], ['bow', 'piercing_shot', () => [monster('z', 5, 5), monster('y', 5, 7)]], ['staff', 'fire_wall', () => [monster('z', 5, 5)]]]) {
    const [plain, boosted] = [0, 4].map((rank) => damageOf(overloaded(rank, skillOf(tree, id, 1), {}, foes(), { maxTicks: 12 }), id).filter((row) => row[2] > 0));
    assert.ok(plain.length >= foes().length && plain.length === boosted.length, id);
    boosted.forEach((row, i) => { assert.deepEqual(row.slice(0, 2), plain[i].slice(0, 2)); exactly(row[2], plain[i][2], 1.75, id); });
  }
});
test('every blast of a held skill has it, and the overheating starts when it ends', () => {
  for (const [tree, id, ends] of [['staff', 'blizzard', null], ['greatsword', 'whirlwind', null], ['staff', 'blizzard', 5]]) {
    const stunner = ends ? [strikes(monster, 'y', 5, 0, ends, skillOf('shield', 'shield_throw', 1))] : [];
    const [plain, boosted] = [0, 4].map((rank) => overloaded(rank, skillOf(tree, id, 1), {}, [monster('z', 5, 5), ...stunner], { maxTicks: 60 }));
    const blasts = (r) => of(r, 'splash').filter((e) => e.payload.skillId === id && e.targetIds[0] === 'z').map((e) => e.payload.damage);
    assert.ok(blasts(plain).length >= (ends ? 1 : 3) && blasts(plain).length === blasts(boosted).length, id);
    blasts(boosted).forEach((hit, i) => exactly(hit, blasts(plain)[i], 1.75, id));
    const [over] = of(boosted, 'channel_end'), [hot] = of(boosted, 'status_apply').filter((e) => e.payload.statusId === 'overheated');
    assert.equal(hot.tick, over.tick, `${id} ${over.payload.cause}`);
    assert.equal(of(plain, 'status_apply').filter((e) => e.payload.statusId === 'overheated').length, 0);
  }
});
test('the Burn a skill leaves does not grow, and Overload never goes on top of Overload', () => {
  const burning = { ...FIRE_BALL, effect: { ...FIRE_BALL.effect, burnChance: 1 } };
  const dot = (rank) => status(overloaded(rank, burning, {}, undefined, { maxTicks: 5 }), 'z', 'burn').damagePerTick;
  assert.equal(dot(4), dot(0));
  const r = fight([hero('c', 5, 4, own(ru('overload', 1, { cooldownTicks: 0 })), page([always, use('overload')])), monster('z', 5, 5)], { maxTicks: 25 });
  assert.deepEqual(ticks(uses(r, 'overload')), [0, 20]);
});
test('it ends with a fall, a foe can dispel it, and both statuses cross to the next fight', () => {
  assert.ok(statuses.overload.endsOnKo && statuses.overheated.endsOnKo);
  const r = fight([hero('c', 5, 4, { statusEffects: [on('overload', { bonus: 0.3 })] }), dispeller()], { maxTicks: 3 });
  assert.deepEqual(held(r, 'c'), []);
  const [waiting] = nextFight(fight([hero('c', 5, 4, own(ru('overload', 2)), page([always, use('overload')])), monster('z', 5, 5)], { maxTicks: 5 }));
  assert.deepEqual([waiting.type, waiting.bonus, waiting.expiresAtTick], ['overload', 0.45, 15]);
  const [hot] = nextFight(overloaded(1, skillOf('sword', 'power_strike', 1), {}, undefined, { maxTicks: 4 }));
  assert.deepEqual([hot.type, hot.expiresAtTick], ['overheated', 5]);
});

// ---- Time Rune -----------------------------------------------------------------------------
const CUT = [4, 8, 12, 16, 20];
const recharging = (id, ticksLeft, o = {}) => ({ ...own(skillOf('sword', 'power_strike', 1)), cooldowns: { 'skill:power_strike': ticksLeft + 1 }, ...o });
const clock = (target, rank = 5, o = {}, conditions = always) => hero('c', 5, 4, { ...own(ru('time_rune', rank)), ...o }, page([conditions, use('time_rune', target ? { target } : {})]));
test('Time Rune takes 4/8/12/16/20 ticks off what is recharging, on oneself, an ally or a foe', () => {
  for (const [i, cut] of CUT.entries()) {
    const own = fight([clock('self', i + 1, { cooldowns: { 'skill:fire_ball': 41 } }), monster('z', 5, 5)], { maxTicks: 1 });
    assert.equal(own.actorsAfter.c.cooldowns['skill:fire_ball'], 40 - cut);
    assert.equal(uses(own, 'time_rune')[0].payload.spSpent, 40);
    const team = (target) => fight([clock(target, i + 1), hero('m', 5, 3, recharging('m', 40)), rival('z', 5, 5, recharging('z', 40))], { maxTicks: 1 });
    assert.deepEqual([team('ally'), team('foe')].map((r) => [r.actorsAfter.m, r.actorsAfter.z].map((a) => a.cooldowns['skill:power_strike'])), [[40 - cut, 40], [40, 40 - cut]]);
  }
});
test('the skill comes back that much earlier, and the event tells the arena how long is left', () => {
  const comes = (line) => ticks(uses(fight([line, hero('m', 5, 6, { ...own(skillOf('sword', 'power_strike', 1, { baseCastTicks: 0 })), cooldowns: { 'skill:power_strike': 31 }, atk: 100 }, page([foeAlive, use('power_strike')])), monster('z', 5, 5)], { maxTicks: 40 }), 'power_strike'))[0];
  assert.deepEqual([comes(hero('c', 5, 4)), comes(clock('ally', 2))], [30, 22]);
  const r = fight([clock('foe', 3), rival('z', 5, 5, { ...recharging('z', 40), cooldowns: { 'skill:power_strike': 41, 'skill:fire_ball': 6 } })], { maxTicks: 1 });
  assert.deepEqual(uses(r, 'time_rune')[0].payload.cooldownsCut, { 'skill:power_strike': 28, 'skill:fire_ball': 0 });
});
test('never its own recharge, what is used once per fight, items, or a recharge that waits for its status to end', () => {
  const skills = own(ru('time_rune', 5), skillOf('sword', 'power_strike', 1), { id: 'once', kind: 'active', oncePerBattle: true, cooldownTicks: 60, effect: { type: 'physical_damage' } }, catalog.monsterSkills.find((s) => s.id === 'monster_skill_massive_damage'), skillOf('dagger', 'shadow_step', 1));
  const cooldowns = { 'skill:time_rune': 51, 'skill:once': 51, 'skill:monster_skill_massive_damage': 1000, 'item:potion': 15, 'skill:shadow_step': 100 };
  const step = { type: skills.skillDefs.shadow_step.effect.applyStatus, appliedAtTick: 0, expiresAtTick: 500 };
  const run = (extra = {}) => fight([clock('foe'), rival('z', 5, 5, { ...skills, cooldowns: { ...cooldowns, ...extra }, statusEffects: [{ ...step, type: 'invisible' }] }), rival('y', 5, 6)], { maxTicks: 1, definitions: { statuses: { ...statuses, invisible: { ...statuses.invisible, untargetable: false, retreat: false } } } });
  assert.equal(uses(run(), 'time_rune').length, 0, 'nothing to cut: the line is skipped');
  assert.deepEqual(run({ 'skill:power_strike': 40 }).actorsAfter.z.cooldowns, { 'skill:time_rune': 50, 'skill:once': 50, 'skill:monster_skill_massive_damage': 999, 'item:potion': 14, 'skill:shadow_step': 99, 'skill:power_strike': 19 });
});
test('with nothing recharging the line is skipped; two of them never feed each other', () => {
  assert.equal(uses(fight([clock('self'), monster('z', 5, 5)]), 'time_rune').length, 0);
  assert.equal(uses(fight([clock('ally'), hero('m', 5, 3), rival('z', 5, 5, recharging('z', 40))]), 'time_rune').length, 0);
  const pair = fight([clock('ally'), { ...clock('ally'), id: 'm', position: { row: 5, column: 3 } }, monster('z', 5, 5)]);
  assert.equal(uses(pair, 'time_rune').length, 0);
});
test('a miniboss does not suffer it; Null Rune does not stop it, for it is no debuff', () => {
  const boss = monster('z', 5, 5, recharging('z', 40), NONE, { rank: 'miniboss' });
  assert.equal(uses(fight([clock('foe'), boss]), 'time_rune').length, 0);
  assert.equal(uses(fight([clock('foe'), rival('z', 5, 5, { ...recharging('z', 40), statusEffects: [on('null_rune')] })], { maxTicks: 1 }), 'time_rune').length, 1);
});
test('the line saved without a target follows its conditions', () => {
  const r = (conditions) => uses(fight([clock(undefined, 1, { cooldowns: { 'skill:x': 50 } }, conditions), hero('m', 5, 3, recharging('m', 40)), rival('z', 5, 5, recharging('z', 40))], { maxTicks: 1 }), 'time_rune')[0].targetIds[0];
  assert.deepEqual([r(always), r(foeAlive), r({ id: 'ally_hp', params: { comparator: 'gt', unit: 'value', value: 0 } })], ['c', 'z', 'm']);
});
test('the server refuses a target the skill does not have', async () => {
  const { GambitService } = require(path.join(root, 'apps/api/dist/apps/api/src/modules/gambit/gambit.service.js'));
  const { DataService } = require(path.join(root, 'apps/api/dist/apps/api/src/modules/data/data.service.js'));
  const cwd = process.cwd(); process.chdir(path.join(root, 'apps/api'));
  try {
    const data = new DataService(); await data.onModuleInit();
    const service = Object.create(GambitService.prototype); service.dataService = data;
    const errors = async (skillId, target, conditions = [always]) => (await service.validateGambitLine({ priority: 1, conditions, action: { id: 'use_skill', params: { skillId, skillRank: 1, ...(target ? { target } : {}) } } })).errors.map((e) => e.path);
    assert.deepEqual([await errors('time_rune', 'foe'), await errors('time_rune', 'self'), await errors('null_rune', 'ally'), await errors('time_rune')], [[], [], [], []]);
    assert.deepEqual([await errors('null_rune', 'foe'), await errors('time_rune', 'everyone')], [['line.action.target'], ['line.action.target']]);
    assert.deepEqual(await errors('time_rune', 'self', [always, { id: 'foe_nearest' }]), ['line.conditions'], 'a selector is about who the action lands on');
    assert.deepEqual(await errors('time_rune', 'foe', [always, { id: 'foe_nearest' }]), []);
    // The rank of Elemental Infusion is the element: a line without one says nothing to do. Any other skill may leave it out.
    const line = async (skillId, rank, conditions = [always]) => (await service.validateGambitLine({ priority: 1, conditions, action: { id: 'use_skill', params: { skillId, ...rank } } })).errors.map((e) => [e.path, e.message]);
    const missing = [['line.action.skillRank', 'Choose which element this skill puts on your weapon.']];
    assert.deepEqual(await line('elemental_infusion', {}), missing);
    assert.deepEqual([await line('elemental_infusion', { skillRank: 2 }), await line('overload', {})], [[], []]);
  } finally { process.chdir(cwd); }
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok   ${name}`); } catch (error) { failed++; console.log(`FAIL ${name}\n     ${String(error?.message ?? error).split('\n').slice(0, 14).join('\n     ')}`); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exit(1);
})();
