// Direct-execution Node test: `node apps/api/test/sword-tree.test.js` (after building shared and api).
// The Sword tree: Power Strike's Bleed, Riposte, Rupture, Sunder, Execute and Rally.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { simulateBattleV2, replayBattleV2, simulateBattleV2Solo, resolveRankScaledSkill, BattleEngine, calculateGroupMasteryXpAwards, persistStatusEffectsAtCheckpoint, statusEffectsForBattle, statusEffectsAfterKo } = require(path.join(root, 'packages/shared/dist'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json').trees;
const statusList = read('status_effects.json').statusEffects;
const statuses = Object.fromEntries(statusList.map((status) => [status.id, status]));
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const sword = Object.fromEntries(trees.sword.map((skill) => [skill.id, skill]));
const NEW = ['riposte', 'rupture', 'sunder', 'execute', 'rally'];

// ---- fixtures ---------------------------------------------------------------------
const skillOf = (tree, id, rank = 1, o = {}) => ({ ...resolveRankScaledSkill(trees[tree].find((skill) => skill.id === id), rank), masteryRank: rank, ...o });
const blade = (id, rank = 1, o = {}) => skillOf('sword', id, rank, o);
const now = (id, rank = 1, o = {}) => blade(id, rank, { baseCastTicks: 0, ...o });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 1e7, maxHp: 1e7, sp: 1000, maxSp: 1000, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'sword', twoHanded: false }], equippedWeaponTypes: ['sword'], ...o,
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

// ---- the tree -----------------------------------------------------------------------
test('the tree sums 30, with the gates of the spec', () => {
  assert.deepEqual(Object.fromEntries(trees.sword.map((s) => [s.id, [s.maxRank, ...(s.prerequisite ? [`${s.prerequisite.skillId} ${s.prerequisite.rank}`] : [])]])), {
    swordsmanship: [5], power_strike: [5, 'swordsmanship 5'], riposte: [4, 'power_strike 3'], rupture: [5, 'riposte 3'],
    sunder: [4, 'power_strike 3'], execute: [4, 'sunder 3'], rally: [3, 'execute 2'],
  });
  assert.equal(trees.sword.reduce((sum, s) => sum + s.maxRank, 0), 30);
});

test('numbers, text in both languages, icons and the Gambit lists', () => {
  const numbers = (id) => { const s = blade(id, 1); return [s.spCost, s.baseCastTicks, s.cooldownTicks]; };
  assert.deepEqual(Object.fromEntries(['power_strike', ...NEW.slice(0, 4)].map((id) => [id, numbers(id)])), {
    power_strike: [40, 4, 20], riposte: [20, 0, 40], rupture: [26, 2, 30], sunder: [20, 2, 40], execute: [40, 6, 20],
  });
  assert.equal(sword.rally.kind, 'passive');
  for (const id of NEW) {
    assert.ok(sword[id].description && sword[id].descriptionPt && sword[id].description !== sword[id].descriptionPt, id);
    assert.ok(!/[\u2013\u2014]/.test(sword[id].description + sword[id].descriptionPt), id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/skill-icons/${id}.svg`)), id);
  }
  const lists = []; (function walk(node) { if (Array.isArray(node) && node.includes('root')) lists.push(node); else if (node && typeof node === 'object') Object.values(node).forEach(walk); })(read('gambit_catalog.json'));
  assert.equal(lists.length, 6);
  for (const id of ['riposte', 'sunder', 'rally']) {
    for (const list of lists) assert.ok(list.includes(id), id);
    assert.ok(statuses[id].description && statuses[id].locales['pt-BR'].description, id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/status/${id}.svg`)), id);
  }
  assert.deepEqual(['riposte', 'sunder', 'rally'].map((id) => statuses[id].polarity), ['buff', 'debuff', 'buff']);
});

// ---- Power Strike ---------------------------------------------------------------------
const striker = (rank, o = {}, id = 'c', row = 5) => caster(id, row, 1, [now('power_strike', 1, { cooldownTicks: 2 }), blade('swordsmanship', rank)], o);

test("Power Strike: 40 SP, the same blow as before, and one Bleed with its owner's Swordsmanship", () => {
  for (const rank of [1, 3, 5]) {
    const result = fight([striker(rank, { atk: 1e5 }), monster('m', 5, 2)], { maxTicks: 1 });
    const [hit] = uses(result, 'power_strike');
    assert.equal(hit.payload.spSpent, 40); about(hit.payload.damage, 1e5 + 50);
    assert.deepEqual(result.actorsAfter.m.statusEffects.map((s) => [s.type, s.damagePerTick, s.damageIntervalTicks, s.nextDamageAtTick, s.expiresAtTick, s.damageType, s.sourceActorId, s.sourceSkillId]), [['bleed', 5 * rank, 10, 10, undefined, 'pure', 'c', 'power_strike']]);
  }
  // It ticks as any Bleed: pure, every 10 ticks.
  const ticks = of(fight([caster('c', 5, 1, [now('power_strike', 1, { cooldownTicks: 500 }), blade('swordsmanship', 5)]), monster('m', 5, 2, { def: 1e6 })], { maxTicks: 25 }), 'status_tick');
  assert.deepEqual(ticks.map((e) => [e.tick, e.actorId, e.payload.damage]), [[10, 'c', 25], [20, 'c', 25]]);
  assert.equal(held(fight([striker(5, { atk: 1e9 }), monster('m', 5, 2)], { maxTicks: 1 }), 'm').length, 0, 'a fallen one does not bleed');
});

test("a skill with a Bleed of its own keeps it, in the hands of a Sword user too", () => {
  const spear = { ...read('skill_trees.json').monsterSkills.find((skill) => skill.id === 'monster_skill_opening_spear'), baseCastTicks: 0, masteryRank: 1 };
  spear.effect = { ...spear.effect, statusChance: 1 };
  const [left] = fight([caster('c', 5, 1, [spear, blade('swordsmanship', 5)]), monster('m', 5, 2)], { maxTicks: 1 }).actorsAfter.m.statusEffects;
  assert.deepEqual([left.type, left.damagePerTick, left.expiresAtTick, left.sourceSkillId], ['bleed', 5, 40, 'monster_skill_opening_spear']);
  // However its own time is written: for all ranks, or by rank.
  for (const lasts of [{ statusDurationTicks: 7 }, { statusDurationTicksByRank: [7, 9] }]) {
    const cut = { ...now('power_strike'), effect: { ...blade('power_strike').effect, ...lasts } };
    const [own] = fight([caster('c', 5, 1, [cut, blade('swordsmanship', 5)]), monster('m', 5, 2)], { maxTicks: 1 }).actorsAfter.m.statusEffects;
    assert.deepEqual([own.type, own.damagePerTick, own.expiresAtTick], ['bleed', 5, 7]);
  }
});

test('five Bleeds on a target whoever leaves them: a second Sword user shares the pile, each with its own damage, and nobody goes over', () => {
  const result = fight([striker(5), striker(2, {}, 'd', 4), monster('m', 5, 2)], { maxTicks: 9 });
  assert.ok(uses(result, 'power_strike').length > 5);
  const pile = result.actorsAfter.m.statusEffects;
  assert.equal(pile.length, 5);
  assert.deepEqual([...new Set(pile.map((s) => `${s.sourceActorId} ${s.damagePerTick}`))].sort(), ['c 25', 'd 10']);
});

test('a Bleed of Power Strike and one of a basic attack are the same Bleed', () => {
  const sure = { ...statuses, bleed: { ...statuses.bleed, procChancePerRank: 1 } };
  const basic = fight([hero('c', 5, 1, own(blade('swordsmanship', 5)), page(attack)), monster('m', 5, 2)], { maxTicks: 4, definitions: { statuses: sure } }).actorsAfter.m.statusEffects[0];
  const strike = fight([striker(5), monster('m', 5, 2)], { maxTicks: 1 }).actorsAfter.m.statusEffects[0];
  assert.deepEqual([strike.damagePerTick, strike.damageType, strike.damageIntervalTicks], [basic.damagePerTick, basic.damageType, basic.damageIntervalTicks]);
});

// ---- Riposte --------------------------------------------------------------------------
const stance = (o = {}) => on('riposte', { sourceSkillId: 'riposte', ...o });
const guarded = (o = {}, id = 'c', row = 5) => hero(id, row, 1, { statusEffects: [stance()], ...o });

test('Riposte: 20 SP, no cast, 8/10/12/14 ticks on oneself, recharge 40', () => {
  [8, 10, 12, 14].forEach((ticks, i) => {
    const result = fight([caster('c', 5, 1, blade('riposte', i + 1), {}, always), monster('m', 5, 9)], { maxTicks: 4 });
    assert.deepEqual(uses(result, 'riposte').map((e) => [e.tick, e.targetIds[0], e.payload.spSpent, e.payload.cooldown.durationTicks]), [[0, 'c', 20, 41]]);
    assert.equal(status(result, 'c', 'riposte').expiresAtTick, ticks);
  });
});

test('the next melee blow does nothing and comes back with the ATK of who struck, against its own DEF; the one after lands', () => {
  for (const def of [0, 300]) {
    const result = fight([guarded({ atk: 7 }), monster('m', 5, 2, { atk: 1e5, def, statusEffects: [on('prowess', { atkBonus: 5e4 })] }, page(attack))], { maxTicks: 8 });
    const [first, ...later] = of(result, 'attack', 'm');
    assert.deepEqual(first.payload, { type: 'action', damage: 0, damageType: 'physical', hit: false, crit: false, parried: true, gambitLineId: 'l0' });
    const [back] = of(result, 'reflect');
    assert.deepEqual([back.tick, back.actorId, back.targetIds[0], back.payload.skillId, back.payload.damageType, back.payload.hit], [first.tick, 'c', 'm', 'riposte', 'physical', true]);
    about(back.payload.damage, BattleEngine.calculatePhysicalDamage(1.5e5, def), `DEF ${def}`);
    assert.equal(1e7 - back.payload.damage, result.actorsAfter.m.hp);
    assert.ok(later.length > 1 && later.every((e) => e.payload.parried === undefined) && later.some((e) => e.payload.hit && e.payload.damage > 0), 'spent once');
    assert.equal(of(result, 'reflect').length, 1);
    assert.deepEqual(of(result, 'status_expire').map((e) => [e.tick, e.targetIds[0], e.payload.statusId]), [[first.tick, 'c', 'riposte']]);
  }
});

test('it asks no roll: a blow that would miss is parried too, and Sunder, buffs of DEF and marks on the striker count', () => {
  const missing = fight([guarded({ evasion: 1e6 }), monster('m', 5, 2, { atk: 1000, accuracy: 0 }, page(attack))], { maxTicks: 4 });
  assert.equal(of(missing, 'attack', 'm')[0].payload.parried, true);
  const back = (statusEffects, def = 300) => of(fight([guarded(), monster('m', 5, 2, { atk: 1e5, def, statusEffects }, page(attack))], { maxTicks: 4 }), 'reflect')[0].payload.damage;
  about(back([on('sunder', { defPenalty: 20 })]), BattleEngine.calculatePhysicalDamage(1e5, 280));
  about(back([on('hunters_mark', { damageTakenBonus: 0.16 })], 0), 116000);
});

test('ranged blows, a bow at point blank and skills go through it, and leave it there', () => {
  for (const [column, o] of [[6, { basicAttackDamageType: 'ranged', basicAttackRange: 8 }], [2, { basicAttackDamageType: 'ranged', basicAttackRange: 8 }]]) {
    const result = fight([guarded(), monster('m', 5, column, { atk: 1000, ...o }, page(attack))], { maxTicks: 6 });
    const blows = of(result, 'attack', 'm');
    assert.ok(blows.length > 1 && blows.every((e) => e.payload.parried === undefined) && blows.some((e) => e.payload.hit && e.payload.damage > 0)); assert.ok(held(result, 'c').includes('riposte'));
  }
  const swing = { ...now('power_strike'), cooldownTicks: 500 };
  const skill = fight([guarded(), rival('r', 5, 2, { atk: 1000, ...own(swing, blade('swordsmanship', 1)) }, page([foeAlive, use('power_strike')]))], { maxTicks: 3 });
  assert.deepEqual([uses(skill, 'power_strike')[0].payload.damage > 900, held(skill, 'c'), of(skill, 'reflect').length], [true, ['bleed', 'riposte'], 0]);
  const whirl = { ...skillOf('greatsword', 'heavy_swing', 1), baseCastTicks: 0, cooldownTicks: 500 };
  assert.ok(held(fight([guarded(), rival('r', 5, 2, { atk: 1000, ...own(whirl) }, page([foeAlive, use('heavy_swing')]))], { maxTicks: 3 }), 'c').includes('riposte'));
});

test('nothing of the parried blow happens: no Lifesteal, poison, Bleed, SP, stun of the shield nor essence', () => {
  const sure = { ...statuses, bleed: { ...statuses.bleed, procChancePerRank: 1 } };
  const rune = { id: 'arcane_dynamo', masteryRank: 5 };
  const reactions = [{ skillId: 'essence_lifesteal', trigger: 'drain', healPercent: 50 }, { skillId: 'essence_opening_spear', trigger: 'opening', applyStatus: 'bleed', stacks: 5, damagePerTick: 10, damageIntervalTicks: 10, durationTicks: 60 }, { skillId: 'x', trigger: 'basic_hit', applyStatus: 'slow' }];
  const striker1 = rival('r', 5, 2, { atk: 1000, hp: 5e6, sp: 0, ...own(blade('swordsmanship', 5), rune), essence: { flags: [], reactions }, masteryEquipment: [{ slot: 'mainHand', category: 'dagger', twoHanded: false }], statusEffects: [on('ambush'), on('venom_blade', { procChance: 1, poisonDamagePerTick: 5, poisonIntervalTicks: 10, poisonDurationTicks: 30 })] }, page(attack));
  const result = fight([guarded({ ...own({ id: 'shield_bash', masteryRank: 50 }), essence: { flags: [], reactions: [{ skillId: 'y', trigger: 'damaged', applyStatus: 'blind' }] } }), striker1], { maxTicks: 40, definitions: { statuses: sure } });
  const [parry, landed] = of(result, 'attack', 'r');
  assert.equal(parry.payload.parried, true); assert.equal(landed.payload.parried, undefined);
  const before = result.events.filter((e) => e.tick < landed.tick);
  assert.deepEqual(before.filter((e) => ['status_apply', 'lifesteal', 'sp_refund'].includes(e.action)).map((e) => [e.action, e.payload.statusId]), []);
  assert.equal(before[before.length - 1].actorStates.r.sp, 0);
  // Neither the ambush nor the opening blow was spent on it.
  assert.deepEqual([landed.payload.crit, landed.payload.procSkillId], [true, 'essence_opening_spear']);
  assert.ok(result.events.some((e) => e.action === 'lifesteal' && e.tick === landed.tick));
});

test('a parry cannot be parried back, nor mirrored; two strikers on the same tick: only one is parried', () => {
  const both = fight([guarded(), monster('m', 5, 2, { atk: 1000, statusEffects: [stance(), on('physical_reflection', { reflectPercent: 100 })] }, page(attack))], { maxTicks: 3 });
  assert.deepEqual([of(both, 'reflect').length, held(both, 'm').includes('riposte'), both.actorsAfter.c.hp], [1, true, 1e7]);
  const two = fight([guarded(), monster('m', 5, 2, { atk: 1000 }, page(attack)), monster('n', 4, 2, { atk: 1000 }, page(attack))], { maxTicks: 3 });
  const first = of(two, 'attack').filter((e) => e.tick === of(two, 'attack')[0].tick);
  assert.deepEqual(first.map((e) => [e.actorId, e.payload.parried === true]), [['m', true], ['n', false]]);
});

test('it may kill: an ordinary win, Rally included, with the Mastery of the riposter only for its own blows', () => {
  const actors = [guarded({ ...own(blade('rally', 2)) }), hero('w', 9, 0), monster('m', 5, 2, { hp: 500, maxHp: 500, atk: 1000 }, page(attack))], whole = input(actors, { maxTicks: 10 });
  const result = simulateBattleV2(structuredClone(whole));
  assert.deepEqual([result.outcome, of(result, 'ko').map((e) => e.actorId)], ['win', ['m']]);
  assert.deepEqual(['c', 'w'].map((id) => status(result, id, 'rally')?.attackSpeedMultiplier), [1.15, 1.15]);
  assert.deepEqual(calculateGroupMasteryXpAwards(whole, result, { twoHandedAction: 10, oneHandedAction: 5, shieldOnHit: 1, runeOnHit: 1 }).c, {});
  // The soul of whoever falls to it goes to its keeper.
  const keeper = hero('k', 9, 5, own(skillOf('rod', 'necromastery', 1)), page([{ id: 'foe_has_status', params: { status: 'ko' } }, use('necromastery')]));
  assert.ok(held(fight([guarded(), keeper, monster('m', 5, 2, { hp: 500, maxHp: 500, atk: 1000 }, page(attack), { definitionId: 'mon_direwolf' }), monster('n', 9, 9)], { maxTicks: 5 }), 'k').includes('necromastering'));
});

test('a servant is parried as any foe, a fall ends the stance and Dispel takes it', () => {
  const template = { name: 'Rat', definitionId: 'rat', snapshot: stats({ hp: 50, maxHp: 50, atk: 1000 }), gambits: page(attack), attackIntervalTicks: 2 };
  const owner = rival('o', 6, 5, { statusEffects: [on('servant', { monsterId: 'rat', hp: 50 })] });
  const result = fight([hero('c', 5, 6, { statusEffects: [stance()] }), owner], { maxTicks: 4, definitions: { servants: { rat: template } } });
  assert.deepEqual([of(result, 'attack')[0].payload.parried, of(result, 'ko').length, result.ended], [true, 1, false]);
  const dead = fight([guarded({ hp: 10 }), hero('w', 9, 0), monster('m', 5, 6, { atk: 1000, basicAttackDamageType: 'ranged', basicAttackRange: 8 }, page(attack))], { maxTicks: 3 });
  assert.deepEqual(held(dead, 'c'), []);
  assert.deepEqual(statusEffectsAfterKo([{ type: 'riposte' }, { type: 'rally' }], statusList).map((s) => s.type), ['rally']);
  const priest = rival('p', 9, 9, own(skillOf('rod', 'dispel', 2, { baseCastTicks: 0, maxRange: 20 })), page([foeAlive, use('dispel')]));
  assert.deepEqual(held(fight([hero('c', 9, 7, { statusEffects: [stance()] }), priest], { maxTicks: 1 }), 'c'), []);
});

// ---- Rupture --------------------------------------------------------------------------
const tearer = (rank = 1, o = {}, id = 'c', row = 5) => caster(id, row, 1, blade('rupture', rank), { atk: 1e5, ...o });

test('Rupture: 0.35 to 0.6 of ATK for each Bleed, all of them gone, 26 SP', () => {
  [0.35, 0.4, 0.45, 0.5, 0.6].forEach((share, i) => {
    for (const count of [1, 3, 5]) {
      const result = fight([tearer(i + 1), monster('m', 5, 2, { statusEffects: Array.from({ length: count }, () => bleed()) })], { maxTicks: 4 });
      const [hit] = uses(result, 'rupture');
      about(hit.payload.damage, 1e5 * share * count, `rank ${i + 1}, ${count} Bleeds`);
      assert.deepEqual([hit.tick, hit.payload.spSpent, hit.payload.cooldown.durationTicks, hit.payload.damageType, held(result, 'm')], [2, 26, 31, 'physical', []]);
      assert.deepEqual(of(result, 'status_expire').map((e) => e.payload.statusId), ['bleed'], 'said once');
    }
  });
});

test("somebody else's Bleeds and those of Opening Spear count and go as well: the pile is one", () => {
  const spear = bleed(10, { sourceActorId: 'd', sourceSkillId: 'essence_opening_spear', expiresAtTick: 60, hitsOnExpiry: true });
  const result = fight([tearer(1), monster('m', 5, 2, { statusEffects: [bleed(25, { sourceActorId: 'd' }), spear, bleed()] })], { maxTicks: 70 });
  about(uses(result, 'rupture')[0].payload.damage, 1e5 * 0.35 * 3);
  assert.deepEqual([held(result, 'm'), of(result, 'status_tick').length], [[], 0]);
});

test('without a Bleed the line is skipped; it goes to the foe that bleeds', () => {
  const none = fight([hero('c', 5, 1, { ...own(blade('rupture', 1)), atk: 100 }, page([foeAlive, use('rupture')], attack)), monster('m', 5, 2)], { maxTicks: 12 });
  assert.deepEqual([uses(none, 'rupture').length, of(none, 'cast_start').length, of(none, 'attack').length > 0, none.actorsAfter.c.sp], [0, 0, true, 1000]);
  const other = fight([tearer(1), monster('m', 5, 2), monster('n', 4, 2, { statusEffects: [bleed()] })], { maxTicks: 4 });
  assert.deepEqual(uses(other, 'rupture').map((e) => e.targetIds[0]), ['n']);
});

test('Bleeds gone while it is cast: it fizzles, with no SP and no recharge', () => {
  const priest = rival('p', 6, 3, own(skillOf('rod', 'dispel', 2, { baseCastTicks: 1, ranged: true })), page([{ id: 'ally_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }, use('dispel')]));
  const result = fight([tearer(1), rival('r', 5, 2, { statusEffects: [bleed()] }), priest], { maxTicks: 6 });
  assert.deepEqual([of(result, 'cast_fizzle').map((e) => [e.tick, e.payload.skillId]), uses(result, 'rupture').length, result.actorsAfter.c.sp, result.actorsAfter.c.cooldowns['skill:rupture'] ?? 0], [[[2, 'rupture']], 0, 1000, 0]);
  // The first of two takes them all.
  const race = fight([tearer(1), tearer(1, {}, 'd', 4), monster('m', 5, 2, { statusEffects: [bleed(), bleed()] })], { maxTicks: 4 });
  assert.deepEqual([uses(race, 'rupture').map((e) => e.actorId), of(race, 'cast_fizzle').map((e) => e.actorId), race.actorsAfter.d.sp], [['c'], ['d'], 1000]);
});

test('the combo: Power Strike bleeds, Rupture tears', () => {
  const both = own(now('power_strike', 1, { cooldownTicks: 500 }), blade('swordsmanship', 5), blade('rupture', 5));
  const result = fight([hero('c', 5, 1, { ...both, atk: 1e5 }, page([foeAlive, use('rupture')], [foeAlive, use('power_strike')])), monster('m', 5, 2)], { maxTicks: 8 });
  assert.deepEqual(of(result, 'use_skill').map((e) => e.payload.skillId), ['power_strike', 'rupture']);
  about(uses(result, 'rupture')[0].payload.damage, 6e4);
});

// ---- Sunder ---------------------------------------------------------------------------
const breaker = (rank, o = {}, id = 'c', row = 5) => caster(id, row, 1, blade('sunder', rank), o);

test('Sunder: no damage, 8/12/16/20 less DEF for 30 ticks', () => {
  [8, 12, 16, 20].forEach((points, i) => {
    const result = fight([breaker(i + 1, { atk: 1e5 }), monster('m', 5, 2, { def: 100 })], { maxTicks: 4 });
    assert.deepEqual(uses(result, 'sunder').map((e) => [e.tick, e.payload.damage, e.payload.spSpent, e.payload.cooldown.durationTicks]), [[2, 0, 20, 41]]);
    assert.deepEqual([status(result, 'm', 'sunder').defPenalty, status(result, 'm', 'sunder').expiresAtTick, result.actorsAfter.m.hp, result.actorsAfter.m.def], [points, 32, 1e7, 100]);
  });
});

test('every physical blow meets the DEF that is left, never below zero, and only for as long as it lasts', () => {
  const blow = (def, statusEffects, tick = 0) => of(fight([hero('c', 5, 1, { atk: 1e5 }, page(attack)), monster('m', 5, 2, { def, statusEffects })], { maxTicks: 40 }), 'attack').find((e) => e.tick >= tick).payload.damage;
  const worth = (def) => BattleEngine.calculatePhysicalDamage(1e5, def);
  about(blow(200, [on('sunder', { defPenalty: 20 })]), worth(180));
  about(blow(200, [on('sunder', { defPenalty: 20 }), on('war_cry_def', { defBonus: 50 })]), worth(230));
  assert.equal(blow(10, [on('sunder', { defPenalty: 20 })]), blow(0, []), 'never below zero');
  assert.equal(blow(200, [on('sunder', { defPenalty: 20, expiresAtTick: 20 })], 20), blow(200, [], 20));
  // The DEF Spines gives back is the DEF of this moment.
  const spines = (statusEffects) => of(fight([hero('c', 5, 1, { atk: 100 }, page(attack)), monster('m', 5, 2, { def: 100, statusEffects, passiveSkills: ['p'], skillDefs: { p: { id: 'p', reaction: { trigger: 'damaged', returnDefPercent: 100 } } } })], { maxTicks: 5 }), 'reflect')[0]?.payload.damage;
  assert.deepEqual([spines([]), spines([on('sunder', { defPenalty: 20 })]), spines([on('sunder', { defPenalty: 200 })])], [100, 80, undefined]);
});

test('the strongest counts: an equal or stronger one there and the line is skipped, a stronger one takes over', () => {
  const run = (rank, there) => fight([breaker(rank), monster('m', 5, 2, { statusEffects: [on('sunder', { defPenalty: there, expiresAtTick: 20 })] })], { maxTicks: 4 });
  const after = (r) => [uses(r, 'sunder').length, status(r, 'm', 'sunder').defPenalty, status(r, 'm', 'sunder').expiresAtTick, r.actorsAfter.c.sp];
  assert.deepEqual([after(run(1, 20)), after(run(2, 12)), after(run(4, 12))], [[0, 20, 20, 1000], [0, 12, 20, 1000], [1, 20, 32, 980]]);
  const other = fight([breaker(1), monster('m', 5, 2, { statusEffects: [on('sunder', { defPenalty: 8 })] }), monster('n', 4, 2)], { maxTicks: 4 });
  assert.deepEqual(uses(other, 'sunder').map((e) => e.targetIds[0]), ['n']);
  // Two at once: the second finds one as strong as its own already there, and keeps its SP.
  const race = fight([breaker(2), breaker(2, {}, 'd', 4), monster('m', 5, 2)], { maxTicks: 4 });
  assert.deepEqual([uses(race, 'sunder').map((e) => e.actorId), of(race, 'cast_fizzle').map((e) => e.actorId), race.actorsAfter.d.sp, status(race, 'm', 'sunder').defPenalty], [['c'], ['d'], 1000, 12]);
});

test('Dispel takes it off a friend, a Fairy too, a boss suffers it, and what is left goes into the next fight', () => {
  const priest = rival('p', 9, 9, own(skillOf('rod', 'dispel', 2, { baseCastTicks: 0 })), page([{ id: 'ally_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }, use('dispel')]));
  assert.deepEqual(held(fight([hero('c', 5, 1), rival('r', 9, 7, { statusEffects: [on('sunder', { defPenalty: 20 })] }), priest], { maxTicks: 1 }), 'r'), []);
  const fairy = page([{ id: 'self_has_status', params: { status: 'ko' } }, { id: 'use_item', params: { itemId: 'fairy_in_a_bottle', target: 'self' } }]);
  const back = fight([hero('c', 5, 1, { atk: 100 }, page(attack)), rival('r', 5, 2, { hp: 50, maxHp: 1e6, statusEffects: [on('sunder', { defPenalty: 20 })] }, fairy, { inventory: { fairy_in_a_bottle: 1 } })], { maxTicks: 6 });
  assert.deepEqual([of(back, 'revive').length, held(back, 'r')], [1, []]);
  assert.equal(status(fight([breaker(4), monster('b', 5, 2, {}, NONE, { rank: 'boss' })], { maxTicks: 4 }), 'b', 'sunder').expiresAtTick, 32);
  const [next] = statusEffectsForBattle(persistStatusEffectsAtCheckpoint([on('sunder', { defPenalty: 20, expiresAtTick: 30 })], 9, 1_000_000, 500), 1_000_000, 500);
  assert.deepEqual([next.type, next.defPenalty, next.expiresAtTick], ['sunder', 20, 20]);
});

// ---- Execute --------------------------------------------------------------------------
const headsman = (rank = 1, o = {}, id = 'c', row = 5) => caster(id, row, 1, blade('execute', rank), { atk: 1000, ...o });

test('Execute: 4/6/8/10 of ATK on a foe below 20% of its HP when it lands, 40 SP', () => {
  [4, 6, 8, 10].forEach((share, i) => {
    const result = fight([headsman(i + 1), monster('m', 5, 2, { hp: 199999, maxHp: 1e6 })], { maxTicks: 8 });
    const [hit] = uses(result, 'execute');
    about(hit.payload.damage, 1000 * share, `rank ${i + 1}`);
    assert.deepEqual([hit.tick, hit.payload.hit, hit.payload.spSpent, hit.payload.cooldown.durationTicks, hit.payload.reason], [6, true, 40, 21, undefined]);
  });
});

test('at 20% or more it does nothing, says why, and the SP and the recharge are gone: the Gambit does not hold it back', () => {
  for (const hp of [200000, 1e6]) {
    const whole = input([headsman(4), monster('m', 5, 2, { hp, maxHp: 1e6 })], { maxTicks: 8 }), result = simulateBattleV2(structuredClone(whole));
    const [hit] = uses(result, 'execute');
    assert.deepEqual(hit.payload, { type: 'action', skillId: 'execute', cooldown: { key: 'skill:execute', durationTicks: 21 }, damage: 0, damageType: 'physical', hit: false, crit: false, spSpent: 40, healAmount: 0, reason: 'too_healthy', gambitLineId: 'l0' });
    assert.deepEqual([result.actorsAfter.m.hp, result.actorsAfter.c.sp, of(result, 'cast_fizzle').length], [hp, 960, 0]);
    assert.deepEqual(calculateGroupMasteryXpAwards(whole, result, { twoHandedAction: 10, oneHandedAction: 5, shieldOnHit: 1, runeOnHit: 1 }).c, {}, 'a wasted blow teaches nothing');
  }
});

test('what counts is the HP when the blow lands, not when the cast begins', () => {
  const healed = fight([headsman(4), rival('r', 5, 2, { hp: 10000, maxHp: 1e6 }), rival('h', 6, 3, own(skillOf('rod', 'light_of_heaven', 5, { baseCastTicks: 3, spCost: 0, effect: { type: 'self_heal', healFlat: 5e5 } })), page([{ id: 'ally_hp', params: { comparator: 'lt', unit: 'percent', value: 20 } }, use('light_of_heaven')]))], { maxTicks: 8 });
  assert.equal(uses(healed, 'execute')[0].payload.reason, 'too_healthy');
  const weakened = fight([headsman(4), monster('m', 5, 2, { hp: 200010, maxHp: 1e6, statusEffects: [bleed(25, { nextDamageAtTick: 3 })] })], { maxTicks: 8 });
  about(uses(weakened, 'execute')[0].payload.damage, 10000);
});

test('on a boss the real skill does half, on a mini-boss all of it; the limit is the same', () => {
  const dealt = (rank, hp = 1e5) => uses(fight([headsman(4), monster('b', 5, 2, { hp, maxHp: 1e6 }, NONE, rank ? { rank } : {})], { maxTicks: 8 }), 'execute')[0].payload;
  const plain = dealt(null).damage;
  assert.deepEqual([dealt('miniboss').damage, Math.abs(dealt('boss').damage - plain / 2) <= 1, dealt('boss', 2e5).reason], [plain, true, 'too_healthy']);
});

// ---- Rally ----------------------------------------------------------------------------
const captain = (rank = 1, o = {}, gambits = page(attack), id = 'c', row = 5) => hero(id, row, 1, { atk: 1000, ...own(blade('rally', rank)), ...o }, gambits);
const weak = { hp: 10, maxHp: 10 };

test('Rally: a kill gives everyone standing 10/15/20% Attack Speed for 30 ticks; the fallen, servants and foes get nothing', () => {
  const template = { name: 'Rat', definitionId: 'rat', snapshot: stats({ hp: 50, maxHp: 50 }), gambits: NONE, attackIntervalTicks: 2 };
  [1.1, 1.15, 1.2].forEach((speed, i) => {
    const result = fight([captain(i + 1), hero('w', 9, 1, { statusEffects: [on('servant', { monsterId: 'rat', hp: 50 })] }), hero('down', 8, 1, { hp: 0 }), monster('m', 5, 2, weak), monster('n', 9, 9)], { maxTicks: 6, definitions: { servants: { rat: template } } });
    const fell = of(result, 'ko')[0].tick;
    for (const id of ['c', 'w']) assert.deepEqual([status(result, id, 'rally').attackSpeedMultiplier, status(result, id, 'rally').expiresAtTick], [speed, fell + 30], id);
    assert.deepEqual(Object.values(result.actorsAfter).filter((a) => a.statusEffects.some((s) => s.type === 'rally')).map((a) => a.id).sort(), ['c', 'w']);
    assert.deepEqual(of(result, 'status_apply').map((e) => [e.actorId, e.payload.sourceSkillId]), [['c', 'rally'], ['c', 'rally']]);
  });
});

test('they do strike faster, and as before once it is over', () => {
  const run = (statusEffects) => of(fight([hero('c', 5, 1, { atk: 1, attackSpeed: 100, statusEffects }, page(attack)), monster('m', 5, 2)], { maxTicks: 600 }), 'attack').length;
  assert.ok(run([on('rally', { attackSpeedMultiplier: 1.2 })]) > run([on('rally', { attackSpeedMultiplier: 1.1 })])); assert.ok(run([on('rally', { attackSpeedMultiplier: 1.1 })]) > run([]));
  assert.equal(run([on('rally', { attackSpeedMultiplier: 1.2, expiresAtTick: 1 })]), run([]));
});

test('any damage of its owner counts: a skill, an area, a Bleed, Execute; the kill of a friend or of a servant does not', () => {
  const rallied = (result, id = 'c') => held(result, id).includes('rally');
  const far = monster('z', 9, 9);
  const area = { ...skillOf('greatsword', 'heavy_swing', 1), baseCastTicks: 0 };
  assert.ok(rallied(fight([captain(1, own(blade('rally', 1), now('power_strike')), page([foeAlive, use('power_strike')])), monster('m', 5, 2, weak), far], { maxTicks: 1 })), 'a skill');
  assert.ok(rallied(fight([captain(1, own(blade('rally', 1), area), page([foeAlive, use('heavy_swing')])), monster('m', 5, 2), monster('n', 4, 2, weak), far], { maxTicks: 1 })), 'an area');
  assert.ok(rallied(fight([captain(1, own(blade('rally', 1), blade('execute', 1)), page([foeAlive, use('execute')])), monster('m', 5, 2, { hp: 100, maxHp: 1000 }), far], { maxTicks: 8 })), 'Execute');
  const drop = (sourceActorId) => fight([captain(1, {}, NONE), hero('d', 9, 0), monster('m', 5, 8, { ...weak, statusEffects: [bleed(25, { sourceActorId, nextDamageAtTick: 2 })] }), far], { maxTicks: 4 });
  assert.deepEqual([rallied(drop('c')), rallied(drop('d')), rallied(drop('gone'))], [true, false, false], 'a Bleed, by who left it');
  assert.ok(!rallied(fight([captain(1, {}, NONE), hero('d', 4, 1, { atk: 1000 }, page(attack)), monster('m', 5, 2, weak), far], { maxTicks: 6 })), "a friend's kill");
  const template = { name: 'Rat', definitionId: 'rat', snapshot: stats({ hp: 50, maxHp: 50, atk: 1000 }), gambits: page(attack), attackIntervalTicks: 2 };
  const owner = captain(1, { statusEffects: [on('servant', { monsterId: 'rat', hp: 50 })] }, NONE);
  const pet = fight([{ ...owner, position: { row: 6, column: 5 } }, monster('m', 5, 6, weak), far], { maxTicks: 6, definitions: { servants: { rat: template } } });
  assert.deepEqual([of(pet, 'ko').length, rallied(pet)], [1, false], "its servant's kill");
});

test('a fall that is no kill gives nothing: a servant, a Fairy, an owner already down', () => {
  const template = { name: 'Rat', definitionId: 'rat', snapshot: stats({ hp: 50, maxHp: 50 }), gambits: NONE, attackIntervalTicks: 2 };
  const killer = hero('c', 4, 5, { atk: 1000, ...own(blade('rally', 1)) }, page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]));
  const servant = fight([killer, rival('o', 6, 5, { statusEffects: [on('servant', { monsterId: 'rat', hp: 50 })] })], { maxTicks: 4, definitions: { servants: { rat: template } } });
  assert.deepEqual([of(servant, 'ko').length, held(servant, 'c')], [1, []]);
  const fairy = page([{ id: 'self_has_status', params: { status: 'ko' } }, { id: 'use_item', params: { itemId: 'fairy_in_a_bottle', target: 'self' } }]);
  const back = fight([captain(1), rival('r', 5, 2, { hp: 50, maxHp: 1e6 }, fairy, { inventory: { fairy_in_a_bottle: 1 } })], { maxTicks: 3 });
  assert.deepEqual([of(back, 'revive').length, held(back, 'c')], [1, []]);
  const gone = fight([captain(1, { hp: 0 }, NONE), hero('w', 9, 1), monster('m', 5, 8, { ...weak, statusEffects: [bleed(25, { nextDamageAtTick: 2 })] }), monster('z', 9, 9)], { maxTicks: 4 });
  assert.deepEqual([of(gone, 'ko').length, held(gone, 'w')], [1, []]);
});

test('it does not add up: a new kill starts the time again, and a weaker captain changes nothing', () => {
  const twice = fight([captain(1), monster('m', 5, 2, weak), monster('n', 4, 2, weak), monster('z', 9, 9)], { maxTicks: 8 });
  const falls = of(twice, 'ko').map((e) => e.tick);
  assert.ok(falls.length === 2 && falls[1] > falls[0]);
  assert.deepEqual(twice.actorsAfter.c.statusEffects.map((s) => [s.type, s.attackSpeedMultiplier, s.expiresAtTick]), [['rally', 1.1, falls[1] + 30]]);
  const weaker = fight([captain(1, { statusEffects: [on('rally', { attackSpeedMultiplier: 1.2, expiresAtTick: 20 })] }), monster('m', 5, 2, weak), monster('z', 9, 9)], { maxTicks: 6 });
  assert.deepEqual(weaker.actorsAfter.c.statusEffects.map((s) => [s.attackSpeedMultiplier, s.expiresAtTick]), [[1.2, 20]]);
});

test('the last kill of a fight goes into the next one with the time it has left; Dispel takes it', () => {
  const result = fight([captain(3), monster('m', 5, 2, weak)], { maxTicks: 10 });
  assert.equal(result.outcome, 'win');
  const [next] = statusEffectsForBattle(persistStatusEffectsAtCheckpoint(result.actorsAfter.c.statusEffects, result.durationTicks - 1, 1_000_000, 500), 1_000_000, 500);
  assert.deepEqual([next.type, next.attackSpeedMultiplier], ['rally', 1.2]);
  assert.ok(next.expiresAtTick >= 29 && next.expiresAtTick <= 30, String(next.expiresAtTick));
  const priest = rival('p', 9, 9, own(skillOf('rod', 'dispel', 2, { baseCastTicks: 0 })), page([foeAlive, use('dispel')]));
  assert.deepEqual(held(fight([hero('c', 9, 7, { statusEffects: [on('rally', { attackSpeedMultiplier: 1.2 })] }), priest], { maxTicks: 1 }), 'c'), []);
});

// ---- all together -----------------------------------------------------------------------
test('the solo log carries the parry and the wasted Execute, flat; a fight cut short is told the same up to there', () => {
  const foe = { id: 'm', name: 'm', level: 1, hp: 100000, atk: 100, matk: 0, def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0, atkSpeedTicks: 4, combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, moveSpd: 50, gambit: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
  const solo = simulateBattleV2Solo(stats({ atk: 10, ...own(blade('riposte', 4), blade('execute', 1)), characterId: 'c', canMove: true, moveSpeed: 100, moveSpeedBase: 100 }), foe, page([always, use('riposte')], [foeAlive, use('execute')]), 'seed', { statusEffectDefs: statuses, itemDefinitions: items, maxTicks: 60, stopAfterTick: 50 });
  assert.ok(solo.log.events.some((e) => e.action === 'attack' && e.actor === 'monster' && e.parried === true && e.hit === false));
  assert.ok(solo.log.events.some((e) => e.action === 'reflect' && e.actor === 'character' && e.target === 'monster' && e.skillId === 'riposte' && e.damage > 0));
  assert.ok(solo.log.events.some((e) => e.action === 'use_skill' && e.reason === 'too_healthy'));
  const whole = input([hero('c', 5, 1, { atk: 100, ...own(blade('riposte', 4), blade('execute', 1), blade('sunder', 1), blade('rupture', 1), blade('power_strike', 1), blade('swordsmanship', 5), blade('rally', 1)) }, page([always, use('riposte')], [foeAlive, use('sunder')], [foeAlive, use('rupture')], [foeAlive, use('power_strike')], attack)), monster('m', 5, 2, { atk: 50, hp: 2000, maxHp: 2000 }, page(attack)), monster('n', 9, 9)], { maxTicks: 90 });
  const all = simulateBattleV2(structuredClone(whole)).events;
  for (const id of ['riposte', 'sunder', 'rupture', 'power_strike']) assert.ok(all.some((e) => e.action === 'use_skill' && e.payload.skillId === id), id);
  for (const tick of [0, 5, 20, 60]) assert.deepEqual(replayBattleV2(structuredClone(whole), tick).events, all.filter((e) => e.tick <= tick), `up to ${tick}`);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (error) { failed++; console.error(`not ok - ${name}\n  ${String(error.message).slice(0, 600)}`); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
if (failed) process.exitCode = 1;
