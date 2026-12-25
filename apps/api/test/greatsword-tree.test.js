// Direct-execution Node test: `node apps/api/test/greatsword-tree.test.js` (after building shared and api).
// The Greatsword tree: Whirlwind and what no skill can touch, Earthbreaker, Blood Rage, Last Stand and Reaper.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { simulateBattleV2, replayBattleV2, simulateBattleV2Solo, resolveRankScaledSkill, calculateGroupMasteryXpAwards, persistStatusEffectsAtCheckpoint, statusEffectsForBattle, statusEffectsAfterKo } = require(path.join(root, 'packages/shared/dist'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const catalog = read('skill_trees.json');
const trees = catalog.trees;
const statusList = read('status_effects.json').statusEffects;
const statuses = Object.fromEntries(statusList.map((status) => [status.id, status]));
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const greatsword = Object.fromEntries(trees.greatsword.map((skill) => [skill.id, skill]));
const NEW = ['whirlwind', 'earthbreaker', 'blood_rage', 'last_stand', 'reaper'];

// ---- fixtures ---------------------------------------------------------------------
const skillOf = (tree, id, rank = 1, o = {}) => ({ ...resolveRankScaledSkill(trees[tree].find((skill) => skill.id === id), rank), masteryRank: rank, ...o });
const great = (id, rank = 1, o = {}) => skillOf('greatsword', id, rank, o);
const now = (id, rank = 1, o = {}) => great(id, rank, { baseCastTicks: 0, ...o });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 1e7, maxHp: 1e7, sp: 1000, maxSp: 1000, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'greatsword', twoHanded: true }], equippedWeaponTypes: ['greatsword'], ...o,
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

/** Begun with no foe beside (it takes one in the game), so each test puts the others where it wants them. */
const FAR = { ranged: true, maxRange: 10 };
/** Spins from tick 0 and does nothing else. */
const spin = (rank = 1, o = {}, id = 'c', team = hero, extra = {}) => team(id, 5, 5, { ...own(great('whirlwind', rank, FAR)), ...o }, page([foeAlive, use('whirlwind')]), extra);
/** Cooldown left at the start: the skill is ready exactly at `tick`. */
const readyAt = (tick, ...skills) => ({ ...own(...skills), cooldowns: Object.fromEntries(skills.map((s) => [`skill:${s.id}`, tick + 1])) });
/** Someone who uses this skill, and only it, from `tick` on. */
const strikes = (team, id, row, column, tick, skill, o = {}, extra = {}) => team(id, row, column, { ...readyAt(tick, { cooldownTicks: 500, ...skill, baseCastTicks: 0 }), ...o }, page([skill.target === 'foe' ? foeAlive : always, use(skill.id)]), extra);
const splashes = (result, skillId, target = null) => of(result, 'splash').filter((e) => e.payload.skillId === skillId && (!target || e.targetIds[0] === target));
const ticks = (events) => events.map((e) => e.tick);
const ends = (result, id = 'c') => of(result, 'channel_end', id).map((e) => [e.tick, e.payload.cause]);
/** Its basic attacks, the 5% that always miss aside. */
const landed = (result, id) => of(result, 'attack', id).filter((e) => e.payload.hit);
/** A foe that hits hard, once in a while. */
const swings = (id, row, column, atk, o = {}, extra = {}) => monster(id, row, column, { atk, ...o }, page(attack), { attackIntervalTicks: 4, ...extra });
const nextFight = (result, id = 'c') => statusEffectsForBattle(persistStatusEffectsAtCheckpoint(result.actorsAfter[id].statusEffects, result.durationTicks - 1, 1_000_000, 500), 1_000_000, 500);

// ---- the tree -----------------------------------------------------------------------
test('the tree sums 30, with the gates of the spec', () => {
  assert.deepEqual(Object.fromEntries(trees.greatsword.map((s) => [s.id, [s.maxRank, ...(s.prerequisite ? [`${s.prerequisite.skillId} ${s.prerequisite.rank}`] : [])]])), {
    brutality: [5], heavy_swing: [5, 'brutality 5'], whirlwind: [5, 'heavy_swing 5'], earthbreaker: [4, 'whirlwind 3'],
    blood_rage: [5, 'heavy_swing 3'], last_stand: [2, 'blood_rage 3'], reaper: [4, 'last_stand 2'],
  });
  assert.equal(trees.greatsword.reduce((sum, s) => sum + s.maxRank, 0), 30);
});

test('numbers, text in both languages, icons and the Gambit lists', () => {
  const numbers = (id) => { const s = great(id, 1); return [s.spCost, s.baseCastTicks, s.cooldownTicks]; };
  assert.deepEqual(Object.fromEntries(['whirlwind', 'earthbreaker', 'blood_rage', 'reaper'].map((id) => [id, numbers(id)])), {
    whirlwind: [25, 0, 120], earthbreaker: [30, 2, 60], blood_rage: [20, 0, 120], reaper: [25, 3, 40],
  });
  assert.equal(greatsword.last_stand.kind, 'passive');
  for (const id of NEW) {
    assert.ok(greatsword[id].description && greatsword[id].descriptionPt && greatsword[id].description !== greatsword[id].descriptionPt, id);
    assert.ok(!/[\u2013\u2014]/.test(greatsword[id].description + greatsword[id].descriptionPt), id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/skill-icons/${id}.svg`)), id);
  }
  const lists = []; (function walk(node) { if (Array.isArray(node) && node.includes('root')) lists.push(node); else if (node && typeof node === 'object') Object.values(node).forEach(walk); })(read('gambit_catalog.json'));
  assert.equal(lists.length, 6);
  for (const id of ['whirlwind', 'blood_rage', 'last_stand']) {
    assert.ok(lists.every((list) => list.includes(id)), id);
    assert.ok(statuses[id].description && statuses[id].locales['pt-BR'].description, id);
    assert.equal(statuses[id].endsOnKo, true, id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/status/${id}.svg`)), id);
  }
});

// ---- Whirlwind: the blows -------------------------------------------------------------
test('three blows at ticks 4, 8 and 12, each once on every foe of the 3x3 around the wielder', () => {
  [0.8, 0.95, 1.1, 1.25, 1.4].forEach((share, i) => {
    const result = fight([spin(i + 1, { atk: 10000 }), monster('m', 5, 6), monster('n', 4, 4), monster('far', 5, 7), hero('ally', 6, 5)]);
    const [started] = of(result, 'channel_start');
    assert.deepEqual([started.tick, started.payload.center, started.payload.endsAtTick], [0, { row: 5, column: 5 }, 12]);
    for (const foe of ['m', 'n']) assert.deepEqual(ticks(splashes(result, 'whirlwind', foe)), [4, 8, 12]);
    assert.equal(splashes(result, 'whirlwind').length, 6, 'nobody else');
    for (const e of splashes(result, 'whirlwind')) { about(e.payload.damage, 10000 * share, `rank ${i + 1}`); assert.equal(e.payload.damageType, 'physical'); }
    assert.deepEqual([uses(result, 'whirlwind')[0].payload.damage, uses(result, 'whirlwind')[0].payload.spSpent], [0, 25]);
    assert.deepEqual(ends(result), [[12, 'done']]);
  });
});
test('its blows are cut by Defense, and an ATK bonus of the start counts', () => {
  const blow = (o, foe) => splashes(fight([spin(1, { atk: 10000, ...o }), monster('m', 5, 6, foe)]), 'whirlwind')[0].payload.damage;
  assert.ok(blow({}, { def: 100 }) < 0.8 * 10000 * 0.99);
  about(blow({ statusEffects: [on('rage', { atkBonus: 10000 })] }), 16000);
});
test('meanwhile: no basic attack, no step, no potion, no other skill; one use, 60 seconds apart', () => {
  const lines = page([foeAlive, use('whirlwind')], [always, use('blood_rage')], [always, { id: 'use_item', params: { itemId: 'small_red_potion', target: 'self' } }], attack);
  const potion = Object.keys(items).find((id) => items[id].effect?.type === 'heal_hp');
  lines.lines[2].action.params.itemId = potion;
  const result = fight([hero('c', 5, 5, { ...own(great('whirlwind'), great('blood_rage')), atk: 10, hp: 5e6, canMove: true, moveSpeed: 200, moveSpeedBase: 200, hpRegenPerTenTicks: 5 }, lines, { inventory: { [potion]: 9 } }), monster('m', 5, 6), monster('far', 0, 0)], { maxTicks: 130 });
  assert.deepEqual(result.events.filter((e) => e.actorId === 'c' && e.tick > 0 && e.tick <= 12).map((e) => e.action), ['splash', 'splash', 'splash', 'channel_end', 'ground_end', 'status_expire']);
  assert.equal(uses(result, 'blood_rage')[0].tick, 13, 'free on the next tick');
  assert.ok(of(result, 'use_item', 'c').length > 0 && of(result, 'attack', 'c').length > 0, 'and afterwards it does it all');
  assert.deepEqual(ticks(uses(result, 'whirlwind')), [0, 121]);
});

// ---- Whirlwind: what no skill can touch -------------------------------------------------
const FOE_SKILLS = [...Object.values(trees), catalog.monsterSkills, catalog.essenceSkills].flat().filter((skill) => skill.kind !== 'passive' && skill.target === 'foe' && skill.id !== 'necromastery');
test('no skill of a foe does anything to who spins, whichever it is: no damage, status, push or loss', () => {
  assert.ok(FOE_SKILLS.length > 25, String(FOE_SKILLS.length));
  for (const raw of FOE_SKILLS) {
    const skill = { ...skillOf2(raw), ranged: true, maxRange: 10 };
    if (skill.effect?.targetHpBelowPercent && skill.effect.type === 'physical_damage') skill.effect = { ...skill.effect, targetHpBelowPercent: 101 };
    const wound = [bleed(0, { nextDamageAtTick: 999 })];
    const setup = (spinner) => [spinner, strikes(monster, 'm', 5, 6, 2, skill, { atk: 5000, matk: 5000, sp: 9999, maxSp: 9999 })];
    const pocket = { inventory: { stone: 5 } };
    const result = fight(setup(spin(1, { statusEffects: wound }, 'c', hero, pocket)), { maxTicks: 6 });
    if (raw.id === 'dispel') continue;
    assert.equal(uses(result, raw.id).length + of(result, 'item_stolen').length > 0, !['steal', 'essence_pickpocket'].includes(raw.id), `${raw.id} is used all the same`);
    const { c } = result.actorsAfter;
    assert.deepEqual([c.hp, c.position, held(result, 'c'), c.inventory], [1e7, { row: 5, column: 5 }, ['bleed', 'whirlwind'], { stone: 5 }], raw.id);
    assert.deepEqual(ends(result), [], raw.id);
    // The same skill on someone who only stands there does something (the spin is what stopped it).
    if (['pickpocket', 'steal'].includes(skill.effect?.type)) continue;
    const plain = fight(setup(hero('c', 5, 5, { statusEffects: wound, luk: 0 }, NONE, pocket)), { maxTicks: 14 }).actorsAfter.c;
    if (!skill.effect?.statusChance && !skill.effect?.statusChanceByRank) assert.ok(plain.hp < 1e7 || plain.statusEffects.length > 1 || plain.position.column !== 5, `${raw.id} works on others`);
  }
});
function skillOf2(raw) { return { ...resolveRankScaledSkill(raw, 1), masteryRank: 1 }; }
test('Violent Shot lands and does nothing, and it is shown', () => {
  const [shot] = uses(fight([spin(), strikes(monster, 'm', 5, 7, 2, skillOf('bow', 'violent_shot'))], { maxTicks: 6 }), 'violent_shot');
  assert.deepEqual([shot.tick, shot.payload.damage, shot.payload.hit, shot.payload.immune, shot.payload.reason, shot.payload.spSpent], [2, 0, true, true, 'no_effect', 20]);
});
test('the others in an area still take it; the wielder among them does not', () => {
  // Arrow Rain on the friend beside: 1 cell away from the spinner.
  const rain = strikes(rival, 'r', 0, 0, 2, skillOf('bow', 'arrow_rain'), { atk: 1000 });
  const splashed = fight([spin(1, { hp: 1e7 }), hero('ally', 4, 4, { hp: 10000, maxHp: 10000 }), rain], { maxTicks: 6 });
  assert.ok(splashed.actorsAfter.ally.hp < 10000);
  const [passed] = splashes(splashed, 'arrow_rain', 'c');
  assert.deepEqual([passed.payload.damage, passed.payload.immune, splashed.actorsAfter.c.hp], [0, true, 1e7]);
  // And aimed at the spinner, it still falls around it.
  const aimed = fight([spin(), hero('ally', 4, 4, { hp: 10000, maxHp: 10000 }), strikes(rival, 'r', 5, 6, 2, skillOf('bow', 'arrow_rain'), { atk: 1000 })], { maxTicks: 6 });
  assert.equal(uses(aimed, 'arrow_rain')[0].targetIds[0], 'c');
  assert.ok(splashes(aimed, 'arrow_rain', 'ally')[0].payload.damage > 0);
});
test('the ground and what flies pass by: Fire Wall, Blizzard, Piercing Shot', () => {
  const staff = (id) => ({ ...skillOf('staff', id), ranged: true, maxRange: 10 });
  const wall = fight([spin(), strikes(rival, 'r', 5, 9, 2, staff('fire_wall'), { matk: 5000 })], { maxTicks: 10 });
  assert.equal(of(wall, 'ground_start').filter((e) => e.payload.skillId === 'fire_wall').length, 1);
  const storm = fight([spin(), strikes(rival, 'r', 5, 9, 2, staff('blizzard'), { matk: 5000, sp: 9999, maxSp: 9999 })], { maxTicks: 12 });
  assert.ok(splashes(storm, 'blizzard', 'c').filter((e) => e.tick < 12).length === 4);
  assert.ok(splashes(storm, 'blizzard', 'c').filter((e) => e.tick < 12).every((e) => e.payload.immune === true));
  const arrow = fight([spin(), strikes(rival, 'r', 5, 9, 2, skillOf('bow', 'piercing_shot'), { matk: 5000 })], { maxTicks: 12 });
  assert.deepEqual(splashes(arrow, 'piercing_shot').map((e) => [e.targetIds[0], e.payload.immune, e.payload.damage]), [['c', true, 0]]);
  for (const result of [wall, storm, arrow]) assert.deepEqual([result.actorsAfter.c.hp, result.actorsAfter.c.position, held(result, 'c').filter((s) => s !== 'whirlwind'), ends(result).filter(([, cause]) => cause !== 'done')], [1e7, { row: 5, column: 5 }, [], []]);
});
test('a Blizzard that goes on after the spin gets hold of the wielder', () => {
  const storm = fight([spin(), strikes(rival, 'r', 5, 9, 2, { ...skillOf('staff', 'blizzard'), maxRange: 10 }, { matk: 5000, sp: 9999, maxSp: 9999 })], { maxTicks: 20 });
  assert.ok(splashes(storm, 'blizzard', 'c').filter((e) => e.tick > 12).every((e) => e.payload.damage > 0));
  assert.deepEqual(of(storm, 'status_apply', 'r').map((e) => [e.targetIds[0], e.payload.statusId, e.tick]), [['c', 'blizzard', 12]]);
});
test('what a skill had already left goes on hurting; a basic attack hurts, and brings what it brings', () => {
  const running = fight([spin(1, { statusEffects: [bleed(25, { nextDamageAtTick: 3, damageIntervalTicks: 3 })] }), monster('m', 5, 6)], { maxTicks: 12 });
  assert.equal(running.actorsAfter.c.hp, 1e7 - 25 * 3);
  const hit = fight([spin(), swings('m', 5, 6, 1000, { ...own(blade2('swordsmanship', 5)) })], { maxTicks: 12 });
  assert.ok(landed(hit, 'm').length >= 1 && landed(hit, 'm').every((e) => e.payload.damage > 0 && e.payload.immune === undefined));
  // Venom Blade's poison comes with the basic attack.
  const venom = fight([spin(), rival('r', 5, 6, { atk: 10, attackSpeed: 700, masteryEquipment: [{ slot: 'mainHand', category: 'dagger', twoHanded: false }], statusEffects: [on('venom_blade', { procChance: 1, poisonDamagePerTick: 10, poisonIntervalTicks: 2, poisonDurationTicks: 20 })] }, page(attack))], { maxTicks: 11 });
  assert.deepEqual(held(venom, 'c'), ['poison', 'whirlwind']);
  // Sticky Mud, the passive of the Ancient Mudcrawler, is a rider of its basic attack and no skill of its own: it lands. A skill with the same status does not.
  const mud = read('skill_trees.json').monsterSkills.find((s) => s.id === 'monster_skill_sticky_mud');
  const crawler = fight([spin(), swings('m', 5, 6, 10, { ...own({ ...mud, reaction: { ...mud.reaction, chance: 1 } }), passiveSkills: [mud.id] })], { maxTicks: 11 });
  assert.deepEqual(held(crawler, 'c'), ['sticky_mud', 'whirlwind']);
  const thrown = { id: 'mud', kind: 'active', target: 'foe', ranged: true, maxRange: 9, baseCastTicks: 0, spCost: 0, cooldownTicks: 9, damageType: 'physical', effect: { type: 'physical_damage', atkMultiplier: 1, applyStatus: 'sticky_mud', statusChance: 1 } };
  const spat = fight([spin(), monster('m', 5, 8, { atk: 10, ...own(thrown) }, page([foeAlive, use('mud')]))], { maxTicks: 11 });
  assert.deepEqual([uses(spat, 'mud').length > 0, held(spat, 'c'), spat.actorsAfter.c.hp], [true, ['whirlwind'], 1e7]);
});
function blade2(id, rank) { return skillOf('sword', id, rank); }
test('a monster passive that answers the blows, a thrown poison and an aura of MDEF do nothing to it either', () => {
  const spines = { id: 'monster_skill_spines', kind: 'passive', reaction: { trigger: 'damaged', returnDefPercent: 100, applyStatus: 'stun', durationTicks: 4 } };
  // Its own blows are no basic attacks, so a passive of that kind has nothing to answer.
  const sting = fight([spin(1, { atk: 100 }), monster('m', 5, 6, { def: 50, ...own(spines), passiveSkills: ['monster_skill_spines'] })], { maxTicks: 14 });
  assert.deepEqual([sting.actorsAfter.c.hp, ends(sting)], [1e7, [[12, 'done']]]);
  const flask = Object.values(items).find((item) => item.effect?.foeOnly);
  const throws = (target) => fight([target, rival('r', 5, 7, {}, page([foeAlive, { id: 'use_item', params: { itemId: flask.id, target: 'foe' } }]), { inventory: { [flask.id]: 1 } })], { maxTicks: 4 });
  const [thrown] = of(throws(spin()), 'use_item');
  assert.deepEqual([thrown.payload.immune, throws(spin()).actorsAfter.r.inventory[flask.id], held(throws(spin()), 'c')], [true, 0, ['whirlwind']]);
  assert.deepEqual(held(throws(hero('c', 5, 5)), 'c'), ['poison']);
});
test('friends: healing, buffs and Dispel are not wasted on it, and one on its way fizzles for free', () => {
  const rod = (id, rank = 1, o = {}) => skillOf('rod', id, rank, { baseCastTicks: 0, ...o });
  const wounded = { hp: 5e6, statusEffects: [bleed(0, { nextDamageAtTick: 999 })] };
  const anyAlly = { id: 'ally_hp', params: { comparator: 'lt', unit: 'percent', value: 90 } };
  const healer = (skill, conditions, o = {}) => hero('z', 5, 4, { matk: 1000, ...own(skill), ...o }, page([conditions, use(skill.id)]));
  assert.equal(uses(fight([healer(rod('light_of_heaven'), anyAlly), spin(1, wounded), monster('m', 5, 6)], { maxTicks: 10 }), 'light_of_heaven').filter((e) => e.tick > 0).length, 0);
  assert.equal(uses(fight([healer(rod('dispel'), anyAlly), spin(1, wounded), monster('m', 5, 6)], { maxTicks: 10 }), 'dispel').filter((e) => e.tick > 0).length, 0);
  const late = fight([healer(rod('light_of_heaven', 1, { baseCastTicks: 6 }), anyAlly), spin(1, { ...wounded, cooldowns: { 'skill:whirlwind': 4 } }), monster('m', 5, 6)], { maxTicks: 10 });
  assert.equal(of(late, 'cast_fizzle', 'z').length, 1);
  assert.equal(late.actorsAfter.z.sp, 1000);
  // A skill for the whole party reaches the others.
  for (const [skill, sees] of [[rod('saviors_martyr', 3), (r) => r.actorsAfter.d.hp > 5e6], [skillOf('bow', 'concentration', 1, { baseCastTicks: 0 }), (r) => held(r, 'd').includes('concentrated')]]) {
    const result = fight([spin(1, wounded), hero('d', 9, 9, { hp: 5e6 }), hero('z', 5, 4, { cooldowns: { [`skill:${skill.id}`]: 3 }, ...own(skill) }, page([always, use(skill.id)])), monster('m', 5, 6)], { maxTicks: 8 });
    assert.ok(sees(result), skill.id);
    assert.deepEqual([result.actorsAfter.c.hp, held(result, 'c')], [5e6, ['bleed', 'whirlwind']], skill.id);
  }
  const captain = hero('z', 0, 0, { atk: 1000, ...own(skillOf('sword', 'rally', 1)) }, page(attack));
  assert.deepEqual(held(fight([captain, spin(), monster('w', 0, 1, { hp: 1, maxHp: 1 }), monster('m', 5, 6)], { maxTicks: 8 }), 'c'), ['whirlwind']);
});
test('the wielder is no safer from itself: its own potion waits, its own passives work', () => {
  // Last Stand is its own: the basic attack that would kill it does not.
  const result = fight([spin(1, { hp: 10, maxHp: 1000, ...own(great('whirlwind', 1, FAR), great('last_stand')) }), swings('m', 5, 6, 5000)], { maxTicks: 12 });
  assert.deepEqual([result.actorsAfter.c.hp, held(result, 'c')], [1, ['last_stand', 'whirlwind']]);
});

// ---- Whirlwind: how it ends --------------------------------------------------------------
test('the third blow is still covered; the next tick it is not, nor in the next fight', () => {
  const at = (tick) => uses(fight([spin(), strikes(monster, 'm', 5, 6, tick, skillOf('greatsword', 'reaper'), { atk: 1000 })], { maxTicks: 16 }), 'reaper')[0].payload;
  assert.equal(at(11).immune, true);
  assert.ok(at(13).damage > 0 && at(13).immune === undefined);
  const won = fight([spin(1, { atk: 1000 }), monster('m', 5, 6, { hp: 10, maxHp: 10 })]);
  assert.deepEqual([won.outcome, won.durationTicks, ends(won), held(won, 'c'), nextFight(won)], ['win', 5, [[4, 'done']], [], []]);
  // Cut short in the middle (a flight, a travel): the spin stays behind.
  const cut = fight([spin(), monster('m', 5, 6)], { maxTicks: 6 });
  assert.deepEqual([held(cut, 'c'), nextFight(cut)], [['whirlwind'], []]);
});
test('a basic attack can still stop it: a stun or a pull that comes with one ends it, nothing refunded, and the skills reach it again', () => {
  const brings = (reaction, column = 6) => fight([spin(1, { atk: 100 }), swings('m', 5, column, 1, { basicAttackRange: 4, basicAttackDamageType: 'ranged', ...own({ id: 'p', kind: 'passive', reaction: { trigger: 'basic_hit', ...reaction } }), passiveSkills: ['p'] }), strikes(monster, 'n', 4, 4, 10, skillOf('bow', 'violent_shot'))], { maxTicks: 13 });
  const stunned = brings({ applyStatus: 'stun', durationTicks: 3 });
  const [[tick, cause]] = ends(stunned);
  assert.equal(cause, 'stun');
  assert.ok(tick < 10);
  assert.equal(stunned.actorsAfter.c.sp, 975);
  assert.deepEqual(splashes(stunned, 'whirlwind').filter((e) => e.tick > tick), []);
  assert.ok(of(stunned, 'status_expire', 'c').some((e) => e.payload.statusId === 'whirlwind' && e.tick === tick));
  assert.ok(uses(stunned, 'violent_shot')[0].payload.damage > 0, 'and the next skill hurts');
  assert.equal(ends(brings({ pull: true }, 8))[0][1], 'displaced');
  // Disarm keeps its hands from attacking, not from spinning.
  assert.deepEqual(ends(fight([spin(), swings('m', 5, 6, 1, { statusEffects: [on('tip_of_pain', { disarmTicks: 20 })] })], { maxTicks: 14 })), [[12, 'done']]);
});
test('death ends it, and whoever gets up again is not spinning', () => {
  const lines = page([foeAlive, use('whirlwind')], [{ id: 'upon_death' }, { id: 'use_item', params: { itemId: 'fairy_queen' } }]);
  const fairy = Object.keys(items).find((id) => items[id].effect?.type === 'revive_full_cleanse');
  lines.lines[1].action.params.itemId = fairy;
  const result = fight([hero('c', 5, 5, { hp: 10, maxHp: 1000, ...own(great('whirlwind')) }, lines, { inventory: { [fairy]: 1 } }), swings('m', 5, 6, 5000, {}, { attackIntervalTicks: 5 })], { maxTicks: 8 });
  assert.equal(ends(result)[0][1], 'death');
  assert.equal(of(result, 'revive').length, 1);
  assert.deepEqual(held(result, 'c'), []);
  assert.deepEqual(splashes(result, 'whirlwind').filter((e) => e.tick > ends(result)[0][0]), []);
});

// ---- Earthbreaker ------------------------------------------------------------------------
test('Earthbreaker: every foe of the 3x3 is hurt and stunned, casts are cut', () => {
  [[0.5, 3], [0.6, 4], [0.7, 5], [0.8, 6]].forEach(([share, stun], i) => {
    const slow = skillOf('staff', 'fire_ball', 1, { baseCastTicks: 20, maxRange: 10 });
    const result = fight([caster('c', 5, 5, great('earthbreaker', i + 1), { atk: 10000 }), monster('m', 5, 6, own(slow), page([foeAlive, use('fire_ball')])), monster('n', 4, 4, own(slow), page([foeAlive, use('fire_ball')])), monster('far', 5, 7)], { maxTicks: 4 });
    const [blow] = uses(result, 'earthbreaker');
    assert.deepEqual([blow.tick, blow.payload.spSpent], [2, 30]);
    const [other] = splashes(result, 'earthbreaker');
    for (const e of [blow, other]) about(e.payload.damage, 10000 * share, `rank ${i + 1}`);
    assert.deepEqual([...new Set([...blow.targetIds, ...other.targetIds])].sort(), ['m', 'n']);
    for (const id of ['m', 'n']) assert.equal(status(result, id, 'stun').expiresAtTick, 2 + stun);
    assert.deepEqual(of(result, 'cast_interrupted').map((e) => [e.actorId, e.payload.cause]).sort(), [['m', 'stun'], ['n', 'stun']]);
    assert.deepEqual([held(result, 'far'), result.actorsAfter.far.hp], [[], 1e7]);
  });
  assert.equal(uses(fight([caster('c', 5, 5, now('earthbreaker')), monster('m', 5, 6)], { maxTicks: 62 }), 'earthbreaker').length, 2);
});
test('a boss is hurt and not stunned', () => {
  const result = fight([caster('c', 5, 5, now('earthbreaker'), { atk: 1000 }), monster('m', 5, 6, {}, NONE, { rank: 'boss' })], { maxTicks: 2 });
  assert.ok(result.actorsAfter.m.hp < 1e7);
  assert.deepEqual(held(result, 'm'), []);
});

// ---- Blood Rage -------------------------------------------------------------------------
test('Blood Rage: more damage for the HP missing at each blow, 15% more taken, for 60 seconds', () => {
  const rage = (rank) => on('blood_rage', { lowHpDamageBonus: [0.2, 0.3, 0.4, 0.5, 0.6][rank - 1], damageTakenBonus: 0.15 });
  [0.2, 0.3, 0.4, 0.5, 0.6].forEach((bonus, i) => {
    const cast = fight([caster('c', 5, 5, great('blood_rage', i + 1), {}, always), monster('m', 5, 9)], { maxTicks: 1 });
    const given = status(cast, 'c', 'blood_rage');
    assert.deepEqual([given.lowHpDamageBonus, given.damageTakenBonus, given.expiresAtTick, uses(cast, 'blood_rage')[0].payload.spSpent], [bonus, 0.15, 120, 20]);
    for (const [hp, missing] of [[1000, 0], [500, 0.5], [100, 0.9]]) {
      const result = fight([hero('c', 5, 5, { atk: 10000, hp, maxHp: 1000, statusEffects: [rage(i + 1)], ...own(now('reaper')) }, page([foeAlive, use('reaper')], attack)), monster('m', 5, 6)], { maxTicks: 20 });
      about(uses(result, 'reaper')[0].payload.damage, 12000 * (1 + bonus * missing), `rank ${i + 1}, ${hp} HP, skill`);
      about(landed(result, 'c')[0].payload.damage, 10000 * (1 + bonus * missing), `rank ${i + 1}, ${hp} HP, basic`);
    }
  });
  const hurt = fight([hero('c', 5, 5, { statusEffects: [rage(1)] }), swings('m', 5, 6, 10000)], { maxTicks: 12 });
  about(landed(hurt, 'm')[0].payload.damage, 11500);
});
test('it is counted anew at each blow of a Whirlwind, once', () => {
  const result = fight([spin(1, { atk: 10000, hp: 1e6, maxHp: 1e6, statusEffects: [on('blood_rage', { lowHpDamageBonus: 0.6, damageTakenBonus: 0 })] }), swings('m', 5, 6, 200000)], { maxTicks: 13 });
  const blows = splashes(result, 'whirlwind');
  assert.equal(blows.length, 3);
  for (const blow of blows) about(blow.payload.damage, 8000 * (1 + 0.6 * (1 - blow.actorStates.c.hp / 1e6)), `tick ${blow.tick}`);
  assert.ok(blows[2].payload.damage > blows[0].payload.damage);
});
test('nor on the blow a Riposte gives back: it is the ATK of whoever struck', () => {
  const back = (statusEffects) => of(fight([hero('c', 5, 5, { hp: 1e6, statusEffects: [on('riposte', { sourceSkillId: 'riposte' }), ...statusEffects] }), swings('m', 5, 6, 10000)], { maxTicks: 6 }), 'reflect')[0].payload.damage;
  assert.equal(back([on('blood_rage', { lowHpDamageBonus: 0.6, damageTakenBonus: 0.15 })]), back([]));
});
test('never on pure damage: a Bleed of its own hurts the same, and its owner takes no more from one', () => {
  const raging = on('blood_rage', { lowHpDamageBonus: 0.6, damageTakenBonus: 0.15 });
  const result = fight([hero('c', 5, 5, { hp: 100, maxHp: 1000, statusEffects: [raging, bleed(25, { nextDamageAtTick: 2 })] }), monster('m', 5, 6, { statusEffects: [bleed(25, { nextDamageAtTick: 2 })] })], { maxTicks: 4 });
  assert.deepEqual([result.actorsAfter.c.hp, result.actorsAfter.m.hp], [75, 1e7 - 25]);
  const poisoned = fight([hero('c', 5, 5, { statusEffects: [raging, { type: 'poison', appliedAtTick: 0, damagePerTick: 1000, damageIntervalTicks: 10, nextDamageAtTick: 2, damageType: 'magic' }] }), monster('m', 5, 6)], { maxTicks: 4 });
  assert.equal(poisoned.actorsAfter.c.hp, 1e7 - 1150, 'magic over time is not pure');
});
test("a foe's Dispel finds nothing to take off a Whirlwind, and is not spent on it", () => {
  const priest = rival('p', 5, 6, own(skillOf('rod', 'dispel', 2, { baseCastTicks: 0 })), page([foeAlive, use('dispel')]));
  const result = fight([spin(1, { statusEffects: [on('blood_rage')] }), priest], { maxTicks: 6 });
  assert.deepEqual([held(result, 'c').sort(), uses(result, 'dispel').filter((e) => e.tick > 0).length], [['blood_rage', 'whirlwind'], 0]);
});
test('Dispel takes it, the next fight keeps what is left of it, a fall ends it', () => {
  const cast = fight([caster('c', 5, 5, great('blood_rage', 5), {}, always), monster('m', 5, 9)], { maxTicks: 20 });
  assert.deepEqual(nextFight(cast).map((s) => [s.type, s.lowHpDamageBonus, s.damageTakenBonus, s.expiresAtTick]), [['blood_rage', 0.6, 0.15, 100]]);
  assert.deepEqual(statusEffectsAfterKo([{ type: 'blood_rage' }, { type: 'poison' }], statusList), [{ type: 'poison' }]);
  const priest = rival('p', 5, 6, own(skillOf('rod', 'dispel', 2, { baseCastTicks: 0 })), page([foeAlive, use('dispel')]));
  assert.deepEqual(held(fight([hero('c', 5, 5, { statusEffects: [on('blood_rage'), on('last_stand')] }), priest], { maxTicks: 1 }), 'c'), ['last_stand']);
});

// ---- Last Stand --------------------------------------------------------------------------
const stubborn = (rank = 1, o = {}, lines = NONE, extra = {}) => hero('c', 5, 5, { hp: 50, maxHp: 1000, ...own(great('last_stand', rank)), ...o }, lines, extra);
test('Last Stand: the first killing blow leaves 1 HP, nothing kills for 6/10 ticks, then the next one does', () => {
  [6, 10].forEach((window, i) => {
    const result = fight([stubborn(i + 1), swings('m', 5, 6, 5000, {}, { attackIntervalTicks: 1 })], { maxTicks: 30 });
    const [applied] = of(result, 'status_apply', 'c'); const [ended] = of(result, 'status_expire', 'c'); const [ko] = of(result, 'ko', 'c');
    assert.equal(ended.tick - applied.tick, window);
    const between = of(result, 'attack', 'm').filter((e) => e.tick >= applied.tick && e.tick < ended.tick);
    assert.ok(between.length >= window - 1 && between.every((e) => e.actorStates.c.hp === 1), 'blow after blow, 1 HP');
    assert.ok(ko.tick >= ended.tick && ko.tick <= ended.tick + 2, `${ko.tick} right after ${ended.tick}`);
    assert.equal(of(result, 'status_apply', 'c').length, 1, 'once');
  });
});
test('healing works in the window, and a heal is worth what it is worth', () => {
  const potion = Object.values(items).find((item) => item.effect?.type === 'heal_hp' && item.effect.amount >= 50);
  const low = { id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 2 } };
  const result = fight([stubborn(2, {}, page([low, { id: 'use_item', params: { itemId: potion.id, target: 'self' } }]), { inventory: { [potion.id]: 1 } }), swings('m', 5, 6, 5000, {}, { attackIntervalTicks: 9 })], { maxTicks: 12 });
  assert.equal(of(result, 'use_item', 'c')[0].payload.healAmount, Math.min(999, potion.effect.amount));
  assert.equal(result.actorsAfter.c.hp, 1 + Math.min(999, potion.effect.amount));
});
test('it goes before the Fairy, which is still there for the next killing blow; and never twice in a fight', () => {
  const fairy = Object.keys(items).find((id) => items[id].effect?.type === 'revive_full_cleanse');
  const result = fight([stubborn(1, {}, page([{ id: 'upon_death' }, { id: 'use_item', params: { itemId: fairy } }]), { inventory: { [fairy]: 1 } }), swings('m', 5, 6, 5000, {}, { attackIntervalTicks: 2 })], { maxTicks: 40 });
  const [stand] = of(result, 'status_apply', 'c'); const falls = of(result, 'ko', 'c'); const [raised] = of(result, 'revive');
  assert.ok(stand.tick + 6 <= falls[0].tick && raised.tick === falls[0].tick, 'the Fairy waits for the end of the window');
  assert.equal(falls.length, 2, 'and after the Fairy, no second stand');
  assert.equal(of(result, 'status_apply', 'c').length, 1);
});
test('whatever the source: damage over time, a skill, an area twice in a tick, damage given back', () => {
  const stands = (result, id = 'c') => { assert.equal(of(result, 'ko', id).length, 0); assert.deepEqual([result.actorsAfter[id].hp, held(result, id).includes('last_stand')], [1, true]); };
  stands(fight([stubborn(1, { statusEffects: [bleed(500, { nextDamageAtTick: 2, damageIntervalTicks: 1 })] }), monster('m', 9, 9)], { maxTicks: 5 }));
  stands(fight([stubborn(1), strikes(monster, 'm', 5, 6, 1, skillOf('greatsword', 'reaper'), { atk: 5000 })], { maxTicks: 4 }));
  const twice = fight([stubborn(1), ...['m', 'n'].map((id, i) => strikes(monster, id, 5, 6 + i, 1, skillOf('greatsword', 'heavy_swing'), { atk: 5000, hp: 1e7 }))], { maxTicks: 4 });
  stands(twice);
  // Physical Reflection sends the blow back; Riposte too.
  const mirror = { statusEffects: [on('physical_reflection', { reflectPercent: 100 })] };
  stands(fight([stubborn(1, { atk: 5000 }, page(attack)), monster('m', 5, 6, mirror)], { maxTicks: 4 }));
  stands(fight([stubborn(1, { atk: 5000 }, page(attack)), monster('m', 5, 6, { statusEffects: [on('riposte', { sourceSkillId: 'riposte' })] })], { maxTicks: 4 }));
  const quills = { id: 'q', kind: 'passive', reaction: { trigger: 'damaged', returnDefPercent: 100 } };
  stands(fight([stubborn(1, { atk: 5000 }, page(attack)), monster('m', 5, 6, { def: 900, ...own(quills), passiveSkills: ['q'] })], { maxTicks: 4 }));
});
test('the tournament sudden death respects it, and a restart gives it back', () => {
  for (const tournamentRulesVersion of [1, 2]) {
    const result = simulateBattleV2({ ...input([stubborn(1, { hp: 1, maxHp: 1 }), rival('r', 5, 6, { hp: 1, maxHp: 1, ...own(great('last_stand', 1)) })], { maxTicks: 3000, seed: `t${tournamentRulesVersion}` }), tournamentRulesVersion });
    const stands = of(result, 'status_apply').filter((e) => e.payload.statusId === 'last_stand');
    const restarts = of(result, 'tournament_restart').map((e) => e.tick);
    assert.ok(stands.length >= 2, String(stands.length));
    for (const id of ['c', 'r']) for (const [i, from] of [-1, ...restarts].entries()) assert.ok(stands.filter((e) => e.actorId === id && e.tick > from && e.tick <= (restarts[i] ?? Infinity)).length <= 1, `${id} once a round`);
    assert.ok(of(result, 'ko').every((e) => stands.some((s) => s.actorId === e.actorId && s.tick < e.tick)), 'nobody fell before its stand');
  }
});
test('a blow that cannot kill does not use it, nor a miss of the last HP; Frost Heart comes first', () => {
  const grazed = fight([stubborn(1, { hp: 1000 }), swings('m', 5, 6, 100)], { maxTicks: 6 });
  assert.deepEqual(of(grazed, 'status_apply', 'c'), []);
  const frozen = fight([stubborn(1, { statusEffects: [on('frost_heart')] }), swings('m', 5, 6, 5000)], { maxTicks: 8 });
  assert.deepEqual([frozen.actorsAfter.c.hp, held(frozen, 'c')], [50, ['frost_heart']]);
});
test('it ends with the fight: its window and its mark stay behind', () => {
  const result = fight([stubborn(2, { atk: 5000 }, page(attack)), swings('m', 5, 6, 5000, { hp: 20000, maxHp: 20000 }, { attackIntervalTicks: 3 })], { maxTicks: 40 });
  assert.equal(result.outcome, 'win');
  assert.equal(result.actorsAfter.c.hp, 1);
  assert.deepEqual([held(result, 'c'), nextFight(result)], [['last_stand'], []]);
  const foe = { id: 'm', name: 'm', level: 1, hp: 20000, atk: 5000, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, atkSpeedTicks: 6, attackIntervalTicks: 6, combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, moveSpd: 100, gambit: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
  const solo = simulateBattleV2Solo(stats({ atk: 5000, hp: 50, maxHp: 1000, canMove: true, moveSpeed: 100, moveSpeedBase: 100, ...own(great('last_stand', 2)), characterId: 'c' }), foe, page(attack), 'seed', { statusEffectDefs: statuses, itemDefinitions: items });
  assert.deepEqual([solo.outcome, solo.hpAfter], ['win', 1]);
  // `v2Result` is the raw fight; the saved Character is made of the rest.
  const { log, v2Input, v2Result, ...saved } = solo;
  assert.ok(!JSON.stringify(saved).includes('spentSkills'), 'the mark is not saved');
});
test('no rank, no stand', () => {
  for (const o of [{ ...own(great('last_stand', 1, { masteryRank: 0 })) }, own()]) assert.equal(fight([stubborn(1, o), swings('m', 5, 6, 5000)], { maxTicks: 10 }).actorsAfter.c.hp, 0);
});

// ---- Reaper ------------------------------------------------------------------------------
const reap = (rank = 1, o = {}) => hero('c', 5, 5, { atk: 1000, hp: 100, maxHp: 1000, ...own(great('reaper', rank)), ...o }, page([foeAlive, use('reaper')]));
test('Reaper: 1.2/1.4/1.6/1.8 of ATK; the kill heals 15% of max HP, and only the kill', () => {
  [1.2, 1.4, 1.6, 1.8].forEach((share, i) => {
    const [hit] = uses(fight([reap(i + 1, { atk: 10000 }), monster('m', 5, 6)], { maxTicks: 5 }), 'reaper');
    about(hit.payload.damage, 10000 * share, `rank ${i + 1}`);
    assert.deepEqual([hit.tick, hit.payload.spSpent, hit.actorStates.c.hp], [3, 25, 100]);
  });
  const alive = fight([reap(), monster('m', 5, 6)], { maxTicks: 5 });
  assert.deepEqual([of(alive, 'lifesteal'), alive.actorsAfter.c.hp], [[], 100]);
  const kill = fight([reap(), monster('m', 5, 6, { hp: 10, maxHp: 10 }), monster('z', 9, 9)], { maxTicks: 5 });
  assert.deepEqual(of(kill, 'lifesteal').map((e) => [e.actorId, e.targetIds[0], e.payload.skillId, e.payload.healAmount]), [['c', 'm', 'reaper', 150]]);
  assert.equal(kill.actorsAfter.c.hp, 250);
  assert.equal(fight([reap(1, { hp: 950 }), monster('m', 5, 6, { hp: 10, maxHp: 10 })], { maxTicks: 5 }).actorsAfter.c.hp, 1000, 'never over the top');
});
test('the last kill of a won fight counts for the HP that is saved', () => {
  const foe = { id: 'm', name: 'm', level: 1, hp: 100, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 0, evasion: 0, critChance: 0, atkSpeedTicks: 100, combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, moveSpd: 50, gambit: [] };
  const solo = simulateBattleV2Solo(stats({ atk: 1000, hp: 100, maxHp: 1000, canMove: true, moveSpeed: 100, moveSpeedBase: 100, ...own(great('reaper')), characterId: 'c' }), foe, page([foeAlive, use('reaper')]), 'seed', { statusEffectDefs: statuses, itemDefinitions: items });
  assert.deepEqual([solo.outcome, solo.hpAfter], ['win', 250]);
});
test('no heal for one the Fairy raises at once, one that makes its Last Stand, or one that was spinning', () => {
  const fairy = Object.keys(items).find((id) => items[id].effect?.type === 'revive_full_cleanse');
  const saved = rival('r', 5, 6, { hp: 10, maxHp: 10 }, page([{ id: 'upon_death' }, { id: 'use_item', params: { itemId: fairy } }]), { inventory: { [fairy]: 1 } });
  for (const foe of [saved, rival('r', 5, 6, { hp: 10, maxHp: 10, ...own(great('last_stand')) }), rival('r', 5, 6, { hp: 10, maxHp: 10, ...own(great('whirlwind')) }, page([foeAlive, use('whirlwind')]))])
    assert.deepEqual(of(fight([reap(), foe], { maxTicks: 4 }), 'lifesteal'), []);
});
test('a blow sent back that kills the wielder: no heal brings it back', () => {
  const mirror = monster('m', 5, 6, { hp: 1000, maxHp: 1000, statusEffects: [on('physical_reflection', { reflectPercent: 100 })] });
  const result = fight([reap(1, { atk: 10000, hp: 100, maxHp: 1000 }), mirror, monster('z', 9, 9)], { maxTicks: 5 });
  // The kill heals first, as the fall comes before what is sent back.
  assert.equal(of(result, 'lifesteal').length, 1);
  assert.equal(result.actorsAfter.c.hp, 0);
});

// ---- all together ------------------------------------------------------------------------
test('mastery: a Whirlwind is one use, whoever it hits', () => {
  const whole = input([spin(1, { atk: 10 }), monster('m', 5, 6), monster('n', 4, 5)], { maxTicks: 14 });
  assert.deepEqual(calculateGroupMasteryXpAwards(whole, simulateBattleV2(whole), { twoHandedAction: 10, oneHandedAction: 5, shieldOnHit: 1, runeOnHit: 1 }).c, { greatsword: 10 });
});
test('a fight cut short is told the same up to there', () => {
  const lines = page([always, use('blood_rage')], [foeAlive, use('earthbreaker')], [foeAlive, use('whirlwind')], [foeAlive, use('reaper')], attack);
  const whole = input([hero('c', 5, 5, { atk: 300, hp: 900, maxHp: 1000, ...own(great('whirlwind', 5), great('earthbreaker', 4), great('blood_rage', 5), great('last_stand', 2), great('reaper', 4)) }, lines), ...[[5, 6], [4, 4], [6, 5]].map(([r, c], i) => swings(`m${i}`, r, c, 150, { hp: 2500, maxHp: 2500, evasion: 5 }))], { maxTicks: 120 });
  const all = simulateBattleV2(structuredClone(whole)).events;
  for (const id of ['blood_rage', 'earthbreaker', 'whirlwind', 'reaper']) assert.ok(all.some((e) => e.action === 'use_skill' && e.payload.skillId === id), id);
  assert.ok(all.some((e) => e.payload.statusId === 'last_stand'));
  for (const tick of [0, 5, 20, 60]) assert.deepEqual(replayBattleV2(structuredClone(whole), tick).events, all.filter((e) => e.tick <= tick), `up to ${tick}`);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (error) { failed++; console.error(`not ok - ${name}\n  ${String(error.message).slice(0, 600)}`); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
if (failed) process.exitCode = 1;
