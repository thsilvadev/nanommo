// Direct-execution Node test: `node apps/api/test/bow-tree.test.js` (after building shared and api).
// The Bow tree: Concentration, Arrow Rain, Pinning Shot, Hunter's Mark, and Piercing Shot with its slow arrow.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { simulateBattleV2, replayBattleV2, simulateBattleV2Solo, resolveRankScaledSkill, BattleEngine, gridLine, calculateGroupMasteryXpAwards, persistStatusEffectsAtCheckpoint, statusEffectsForBattle } = require(path.join(root, 'packages/shared/dist'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json').trees;
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const bow = Object.fromEntries(trees.bow.map((skill) => [skill.id, skill]));
const NEW = ['concentration', 'arrow_rain', 'pinning_shot', 'hunters_mark', 'piercing_shot'];

// ---- fixtures ---------------------------------------------------------------------
const skillOf = (tree, id, rank = 1) => ({ ...resolveRankScaledSkill(trees[tree].find((skill) => skill.id === id), rank), masteryRank: rank });
const now = (skill) => ({ ...skill, baseCastTicks: 0 });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 1e7, maxHp: 1e7, sp: 1000, maxSp: 1000, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'bow', twoHanded: true }], equippedWeaponTypes: ['bow'], ...o,
});
const page = (...lines) => ({ lines: lines.map(([conditions, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [conditions].flat(), action })) });
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const always = { id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const foeAlive = { id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const furthest = { id: 'foe_furthest' };
const attack = [foeAlive, { id: 'attack' }];
const NONE = { lines: [] };
const unit = (kind, team) => (id, row, column, o = {}, gambits = NONE, extra = {}) => ({ id, kind, team, position: { row, column }, snapshot: stats(o), gambits, inventory: {}, ...(kind === 'monster' ? { attackIntervalTicks: 2 } : {}), ...extra });
const hero = unit('character', 'a'), rival = unit('character', 'b'), monster = unit('monster', 'b');
const walks = (moveSpeed, o = {}) => ({ canMove: true, moveSpeed, moveSpeedBase: moveSpeed, ...o });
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
/** Damage of the events, compared with the same fight without the mark: same rolls, so it is exact. */
const ratios = (withIt, without, action, target) => {
  const of1 = (r) => r.events.filter((e) => e.action === action && e.targetIds[0] === target && e.payload.hit !== false).map((e) => e.payload.damage);
  const a = of1(withIt), b = of1(without);
  assert.ok(a.length > 0 && a.length === b.length && b[0] > 0, `${action} on ${target}: ${a.length} and ${b.length}`);
  return [...new Set(a.map((x, i) => Math.round((x / b[i]) * 1000) / 1000))];
};
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- the tree -----------------------------------------------------------------------
test('the tree sums 30, with the gates of the spec; the two old skills are as they were', () => {
  assert.deepEqual(Object.fromEntries(trees.bow.map((s) => [s.id, [s.maxRank, ...(s.prerequisite ? [`${s.prerequisite.skillId} ${s.prerequisite.rank}`] : [])]])), {
    fearless_focus: [5], violent_shot: [5, 'fearless_focus 5'], concentration: [3, 'violent_shot 3'], arrow_rain: [5, 'concentration 2'],
    pinning_shot: [4, 'violent_shot 3'], hunters_mark: [3, 'pinning_shot 3'], piercing_shot: [5, 'hunters_mark 2'],
  });
  assert.equal(trees.bow.reduce((sum, s) => sum + s.maxRank, 0), 30);
  assert.deepEqual([bow.violent_shot.spCostByRank, bow.violent_shot.cooldownTicks, bow.violent_shot.effect.damagePerRank, bow.fearless_focus.effect.atkPerSpace], [[20, 40, 60, 80, 100], 36, 25, 5]);
});

test('numbers, text in both languages and icons of the five new skills', () => {
  const numbers = (id) => { const s = Array.from({ length: bow[id].maxRank }, (_, i) => skillOf('bow', id, i + 1)); return [s.map((x) => x.spCost), s[0].baseCastTicks, s[0].cooldownTicks]; };
  assert.deepEqual(Object.fromEntries(NEW.map((id) => [id, numbers(id)])), {
    concentration: [[50, 65, 80], 4, 120], arrow_rain: [Array(5).fill(33), 4, 30], pinning_shot: [Array(4).fill(20), 2, 30],
    hunters_mark: [Array(3).fill(26), 0, 60], piercing_shot: [Array(5).fill(33), 6, 24],
  });
  for (const id of NEW) {
    assert.ok(bow[id].description && bow[id].descriptionPt && bow[id].description !== bow[id].descriptionPt, id);
    assert.ok(!/[\u2013\u2014]/.test(bow[id].description + bow[id].descriptionPt), id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/skill-icons/${id}.svg`)), id);
  }
  const catalog = read('gambit_catalog.json');
  const lists = []; (function walk(node) { if (Array.isArray(node) && node.includes('root')) lists.push(node); else if (node && typeof node === 'object') Object.values(node).forEach(walk); })(catalog);
  assert.equal(lists.length, 6);
  for (const list of lists) for (const id of ['concentrated', 'hunters_mark']) assert.ok(list.includes(id), id);
  assert.deepEqual([statuses.concentrated.polarity, statuses.hunters_mark.polarity], ['buff', 'debuff']);
  for (const id of ['concentrated', 'hunters_mark']) assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/status/${id}.svg`)), id);
});

// ---- Concentration --------------------------------------------------------------------
const focus = (rank = 1, id = 'c', row = 5, column = 1, extra = [], conditions = always) => hero(id, row, column, own(now(skillOf('bow', 'concentration', rank))), page([conditions, use('concentration')], ...extra));

test('Concentration: 3/4/5 DEX and AGI on everyone standing in the party for 600 ticks', () => {
  [3, 4, 5].forEach((points, i) => {
    const result = fight([hero('c', 5, 1, own(skillOf('bow', 'concentration', i + 1)), page([always, use('concentration')])), hero('w', 9, 1), hero('down', 8, 1, { hp: 0 }), monster('m', 5, 9)], { maxTicks: 10 });
    assert.deepEqual([of(result, 'cast_start')[0].tick, uses(result, 'concentration').map((e) => [e.tick, e.targetIds[0], e.payload.spSpent, e.payload.cooldown.durationTicks])], [0, [[4, 'c', [50, 65, 80][i], 121]]]);
    for (const id of ['c', 'w']) { const s = status(result, id, 'concentrated'); assert.deepEqual([s.dexBonus, s.agiBonus, s.expiresAtTick], [points, points, 604], id); }
    assert.deepEqual([held(result, 'down'), held(result, 'm')], [[], []]);
  });
});

test('a servant is no party: it gets nothing', () => {
  const template = { name: 'Rat', definitionId: 'rat', snapshot: stats({ hp: 50, maxHp: 50 }), gambits: NONE, attackIntervalTicks: 2 };
  const owner = hero('o', 9, 1, { statusEffects: [on('servant', { monsterId: 'rat', hp: 50 })] });
  const result = fight([focus(), owner, monster('m', 5, 9)], { maxTicks: 3, definitions: { servants: { rat: template } } });
  const servant = Object.values(result.actorsAfter).find((a) => a.servantOf);
  assert.ok(servant); assert.deepEqual(servant.statusEffects, []);
  assert.ok(status(result, 'o', 'concentrated'));
});

/** Every stat the attributes build, as the real snapshot has them. */
const derived = (dex, agi, equipment) => BattleEngine.calculateDerivedStats(30, { str: 20, agi, dex, vit: 20, int: 20, luk: 5 }, equipment);
test('with the status a character fights exactly as if it had that DEX and AGI, and nothing of it is written on it', () => {
  const bolt = { ...skillOf('staff', 'fire_ball', 1), cooldownTicks: 90, baseCastTicks: 13, spCost: 0 };
  let differ = 0;
  for (const equipment of [{ accuracyMultiplier: 0.5 }, { accuracyMultiplier: 0.5, accuracyModifier: 1 }, { accuracyMultiplier: 0.25, accuracyModifier: 2, castTimeReductionModifier: 57 }, {}]) for (const dex of [19, 20, 21, 22]) for (const seed of ['a', 'b']) {
    const build = (more, statusEffects) => {
      const o = { ...derived(dex + more, dex + more, equipment), ...own(bolt), hp: 1e6, maxHp: 1e6, basicAttackDamageType: 'ranged', basicAttackRange: 8, statusEffects };
      return fight([hero('c', 5, 1, o, page([foeAlive, use('fire_ball')], attack)), rival('r', 5, 5, { accuracy: 60, evasion: 62, atk: 10, attackSpeed: 300, basicAttackDamageType: 'ranged', basicAttackRange: 8 }, page(attack))], { maxTicks: 600, seed });
    };
    const plain = build(0, []), buffed = build(0, [on('concentrated', { dexBonus: 5, agiBonus: 5 })]), born = build(5, []);
    const story = (r) => JSON.stringify(r.events.map((e) => [e.tick, e.actorId, e.action, e.payload]));
    assert.equal(story(buffed), story(born), `${JSON.stringify(equipment)} ${dex}`);
    if (story(buffed) !== story(plain)) differ++;
    for (const key of ['dex', 'agi', 'accuracy', 'evasion', 'attackSpeed', 'castTimeReduction']) assert.equal(buffed.actorsAfter.c[key], plain.actorsAfter.c[key], key);
  }
  assert.ok(differ >= 28, `the points do change the fight: ${differ} of 32`);
});

test('it ends after 600 ticks, and the stats with it', () => {
  const run = (statusEffects) => fight([hero('c', 5, 1, { ...derived(20, 20, {}), atk: 100, hp: 1e6, maxHp: 1e6, statusEffects }, page(attack)), monster('m', 5, 2)], { maxTicks: 100 });
  const swings = (r) => of(r, 'attack', 'c').map((e) => e.tick), gaps = (list) => list.slice(1).map((t, i) => t - list[i]);
  const short = run([on('concentrated', { dexBonus: 5, agiBonus: 60, expiresAtTick: 50 })]);
  assert.deepEqual(of(short, 'status_expire').map((e) => [e.tick, e.payload.statusId]), [[50, 'concentrated']]);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const during = gaps(swings(short).filter((t) => t < 50)), after = gaps(swings(short).filter((t) => t > 62)), never = gaps(swings(run([])));
  assert.ok(mean(during) < mean(after)); assert.ok(Math.abs(mean(after) - mean(never)) < 0.5);
  assert.equal(statuses.concentrated.statusDurationTicks, 600);
});

test('it goes on into the next fight with the time it has left', () => {
  const result = fight([focus(2), monster('m', 5, 9)], { maxTicks: 10 });
  const kept = persistStatusEffectsAtCheckpoint(result.actorsAfter.c.statusEffects, 9, 1_000_000, 500);
  const [next] = statusEffectsForBattle(kept, 1_000_000, 500);
  assert.deepEqual([next.type, next.dexBonus, next.agiBonus, next.expiresAtTick], ['concentrated', 4, 4, 590]);
});

test('the stronger one counts: a weaker archer changes nothing and is skipped, a stronger one takes over', () => {
  const line = own(now(skillOf('bow', 'concentration', 1)));
  const weak = (points) => fight([hero('c', 5, 1, { ...line, statusEffects: [on('concentrated', { dexBonus: points, agiBonus: points, expiresAtTick: 20 })] }, page([always, use('concentration')])), monster('m', 5, 9)], { maxTicks: 3 });
  assert.equal(uses(weak(5), 'concentration').length, 0);
  assert.equal(weak(5).actorsAfter.c.sp, 1000);
  assert.deepEqual([uses(weak(3), 'concentration').length, status(weak(3), 'c', 'concentrated').expiresAtTick], [1, 600]);
  // Someone without it is a reason; whoever has the stronger one keeps it.
  const mixed = fight([hero('c', 5, 1, { ...line, statusEffects: [on('concentrated', { dexBonus: 5, agiBonus: 5, expiresAtTick: 20 })] }, page([always, use('concentration')])), hero('w', 9, 1), monster('m', 5, 9)], { maxTicks: 3 });
  assert.deepEqual([status(mixed, 'c', 'concentrated').dexBonus, status(mixed, 'c', 'concentrated').expiresAtTick, status(mixed, 'w', 'concentrated').dexBonus], [5, 20, 3]);
  // A stronger one that lands while the weaker archer is casting: the cast fizzles, nothing spent.
  const race = fight([hero('c', 5, 1, own(skillOf('bow', 'concentration', 1)), page([always, use('concentration')])), hero('d', 6, 1, own({ ...skillOf('bow', 'concentration', 3), baseCastTicks: 2 }), page([always, use('concentration')])), monster('m', 5, 9)], { maxTicks: 6 });
  assert.deepEqual([of(race, 'cast_fizzle', 'c').length, race.actorsAfter.c.sp, uses(race, 'concentration').map((e) => e.actorId), status(race, 'c', 'concentrated').dexBonus], [1, 1000, ['d'], 5]);
});

test('it reveals the invisible foes within one cell of the archer only', () => {
  const veiled = { statusEffects: [on('invisible')] };
  const result = fight([focus(), hero('w', 9, 5), rival('x', 4, 2, veiled), rival('y', 5, 3, veiled), rival('z', 9, 6, veiled), monster('m', 5, 9)], { maxTicks: 1 });
  assert.deepEqual(['x', 'y', 'z'].map((id) => held(result, id).includes('invisible')), [false, true, true]);
  assert.deepEqual(of(result, 'status_expire').map((e) => [e.targetIds[0], e.payload.revealed]), [['x', true]]);
  // That alone is worth a cast to someone whose party has the stronger one.
  const strong = { ...own(now(skillOf('bow', 'concentration', 1))), statusEffects: [on('concentrated', { dexBonus: 5, agiBonus: 5 })] };
  assert.equal(uses(fight([hero('c', 5, 1, strong, page([always, use('concentration')])), rival('x', 4, 2, veiled), monster('m', 5, 9)], { maxTicks: 1 }), 'concentration').length, 1);
});

// ---- Arrow Rain -----------------------------------------------------------------------
test('Arrow Rain: 0.8 to 1.2 of ATK on the target and everyone within one cell of it, physical, allies safe', () => {
  [0.8, 0.9, 1, 1.1, 1.2].forEach((share, i) => {
    const result = fight([hero('c', 5, 1, { atk: 100000, matk: 5, basicAttackDamageType: 'ranged', ...own(now(skillOf('bow', 'arrow_rain', i + 1)), skillOf('bow', 'fearless_focus', 5)) }, page([furthest, use('arrow_rain')])),
      hero('w', 5, 6), rival('t', 5, 9), rival('n', 4, 8), rival('o', 5, 7)], { maxTicks: 1 });
    const [hit] = uses(result, 'arrow_rain'), splash = of(result, 'splash');
    assert.deepEqual([hit.targetIds[0], hit.payload.damageType, splash.map((e) => e.targetIds[0])], ['t', 'physical', ['n']]);
    for (const e of [hit, ...splash]) about(e.payload.damage, 100000 * share, `rank ${i + 1}`);
  });
});

// ---- Pinning Shot ---------------------------------------------------------------------
test('Pinning Shot: 0.6 to 0.9 of ATK and Root for 4/6/8/10 ticks; the cast it hits goes on', () => {
  [[0.6, 4], [0.7, 6], [0.8, 8], [0.9, 10]].forEach(([share, ticks], i) => {
    const mage = rival('t', 5, 6, own({ ...skillOf('staff', 'fire_ball', 1), baseCastTicks: 6 }), page([foeAlive, use('fire_ball')]));
    const result = fight([hero('c', 5, 1, { atk: 100000, ...own(skillOf('bow', 'pinning_shot', i + 1)) }, page([foeAlive, use('pinning_shot')])), mage], { maxTicks: 8 });
    const [hit] = uses(result, 'pinning_shot');
    about(hit.payload.damage, 100000 * share); assert.deepEqual([hit.tick, hit.payload.spSpent, hit.payload.cooldown.durationTicks], [2, 20, 31]);
    const applied = of(result, 'status_apply').find((e) => e.payload.statusId === 'root');
    assert.equal(applied.actorStates.t.statusEffects.find((s) => s.type === 'root').expiresAtTick, 2 + ticks);
    assert.deepEqual([of(result, 'cast_interrupted').length, uses(result, 'fire_ball').length], [0, 1]);
  });
});

test('a boss shrugs the Root off and still takes the arrow', () => {
  const result = fight([hero('c', 5, 1, { atk: 1000, ...own(now(skillOf('bow', 'pinning_shot', 4))) }, page([foeAlive, use('pinning_shot')])), monster('b', 5, 6, {}, NONE, { rank: 'boss' })], { maxTicks: 1 });
  assert.ok(uses(result, 'pinning_shot')[0].payload.damage > 800);
  assert.deepEqual([held(result, 'b'), of(result, 'immune').map((e) => e.payload.effect)], [[], ['root']]);
});

// ---- Hunter's Mark --------------------------------------------------------------------
const mark = (share, o = {}) => on('hunters_mark', { damageTakenBonus: share, ...o });
const marker = (rank, id = 'c', row = 5, o = {}) => hero(id, row, 1, { ...own(skillOf('bow', 'hunters_mark', rank)), ...o }, page([foeAlive, use('hunters_mark')]));

test("Hunter's Mark: no cast, 26 SP, no damage, 8/12/16% for 60 ticks", () => {
  [0.08, 0.12, 0.16].forEach((share, i) => {
    const result = fight([marker(i + 1), monster('m', 5, 9)], { maxTicks: 3 });
    assert.deepEqual(uses(result, 'hunters_mark').map((e) => [e.tick, e.targetIds[0], e.payload.damage, e.payload.spSpent, e.payload.cooldown.durationTicks]), [[0, 'm', 0, 26, 61]]);
    assert.deepEqual([status(result, 'm', 'hunters_mark').damageTakenBonus, status(result, 'm', 'hunters_mark').expiresAtTick], [share, 60]);
  });
});

test('it reaches blows, skills, areas, servants and typed damage over time; pure damage and everyone else are left alone', () => {
  const rows = (statusEffects) => [statusEffects, (actors, options) => fight(actors(statusEffects), options)];
  const compare = (actors, action, target, options) => ratios(rows([mark(0.16)])[1](actors, options), rows([])[1](actors, options), action, target);
  const big = { atk: 1e5, matk: 1e5 };
  assert.deepEqual(compare((s) => [hero('c', 5, 1, big, page(attack)), monster('m', 5, 2, { statusEffects: s })], 'attack', 'm'), [1.16], 'a blow');
  assert.deepEqual(compare((s) => [hero('c', 5, 1, { ...big, basicAttackDamageType: 'magic' }, page(attack)), monster('m', 5, 2, { statusEffects: s, mdefPercent: 30 })], 'attack', 'm'), [1.16], 'a magic blow');
  const rain = (s) => [hero('c', 5, 1, { ...big, ...own(now(skillOf('bow', 'arrow_rain', 3))) }, page([foeAlive, use('arrow_rain')])), monster('m', 5, 5, { statusEffects: s }), monster('n', 6, 5, { statusEffects: s }), monster('o', 5, 4)];
  assert.deepEqual([compare(rain, 'splash', 'm'), compare(rain, 'splash', 'n'), compare(rain, 'use_skill', 'o')], [[1.16], [1.16], [1]], 'an area, and who has no mark');
  const template = { name: 'Rat', definitionId: 'rat', snapshot: stats({ hp: 50, maxHp: 50, atk: 1e5 }), gambits: page(attack), attackIntervalTicks: 2 };
  const servant = (s) => [hero('o', 6, 5, { statusEffects: [on('servant', { monsterId: 'rat', hp: 50 })] }), monster('m', 5, 6, { statusEffects: s })];
  assert.deepEqual(compare(servant, 'attack', 'm', { definitions: { servants: { rat: template } } }), [1.16], 'a servant');
  const tick = (type, damageType, element) => on(type, { damagePerTick: 1e5, damageIntervalTicks: 2, nextDamageAtTick: 2, damageType, ...(element ? { element } : {}) });
  const dot = (dose) => (s) => [hero('c', 5, 1), monster('m', 5, 9, { statusEffects: [...s, dose] })];
  assert.deepEqual([compare(dot(tick('burn', 'magical', 'fire')), 'status_tick', 'm'), compare(dot(tick('poison', 'magic')), 'status_tick', 'm'), compare(dot(tick('bleed', 'pure')), 'status_tick', 'm')], [[1.16], [1.16], [1]], 'Burn, Poison, Bleed');
  // Holy light on Shadow is pure.
  const light = (s) => [hero('c', 5, 1, { matk: 1000, ...own(now(skillOf('rod', 'light_of_heaven', 5))) }, page([foeAlive, use('light_of_heaven')])), monster('m', 5, 5, { statusEffects: s, element: 'shadow' })];
  assert.deepEqual(compare(light, 'use_skill', 'm'), [1]);
  // What a mirror sends back is typed damage from a foe.
  const mirror = (s) => [hero('c', 5, 1, { ...big, statusEffects: s }, page(attack)), monster('m', 5, 2, { statusEffects: [on('physical_reflection', { reflectPercent: 30 })] })];
  assert.deepEqual(compare(mirror, 'reflect', 'c'), [1.16]);
});

test('the strongest mark counts: the weaker archer is skipped, a stronger one takes over, the same one starts again', () => {
  const run = (rank, there) => fight([marker(rank), monster('m', 5, 9, { statusEffects: [mark(there, { expiresAtTick: 20 })] })], { maxTicks: 3 });
  const after = (r) => [uses(r, 'hunters_mark').length, status(r, 'm', 'hunters_mark').damageTakenBonus, status(r, 'm', 'hunters_mark').expiresAtTick];
  assert.deepEqual([after(run(1, 0.16)), after(run(2, 0.12)), after(run(3, 0.08))], [[0, 0.16, 20], [1, 0.12, 60], [1, 0.16, 60]]);
  assert.equal(run(1, 0.16).actorsAfter.c.sp, 1000);
  // The line goes on to a foe it is of use to.
  const other = fight([marker(1), monster('m', 5, 5, { statusEffects: [mark(0.16)] }), monster('n', 5, 9)], { maxTicks: 1 });
  assert.deepEqual(uses(other, 'hunters_mark').map((e) => e.targetIds[0]), ['n']);
  // The rank the line asks for, not the one learned.
  const chosen = fight([hero('c', 5, 1, own(skillOf('bow', 'hunters_mark', 3)), page([foeAlive, { id: 'use_skill', params: { skillId: 'hunters_mark', skillRank: 1 } }])), monster('m', 5, 9, { statusEffects: [mark(0.12)] })], { maxTicks: 1 });
  assert.equal(uses(chosen, 'hunters_mark').length, 0);
});

test('a Fairy takes the mark away, and Dispel does on a friend', () => {
  const page1 = page([{ id: 'self_has_status', params: { status: 'ko' } }, { id: 'use_item', params: { itemId: 'fairy_in_a_bottle', target: 'self' } }]);
  const result = fight([hero('c', 5, 1, { atk: 100 }, page(attack)), rival('r', 5, 2, { hp: 50, maxHp: 1e6, statusEffects: [mark(0.16)] }, page1, { inventory: { fairy_in_a_bottle: 1 } })], { maxTicks: 12 });
  const back = of(result, 'revive')[0].tick;
  const blows = of(result, 'attack', 'c');
  about(blows.find((e) => e.tick === back).payload.damage, 116, 'marked'); about(blows.find((e) => e.tick > back).payload.damage, 100, 'clean');
  const priest = rival('p', 9, 9, own(now(skillOf('rod', 'dispel', 2))), page([{ id: 'ally_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }, use('dispel')]));
  assert.deepEqual(held(fight([hero('c', 5, 1), rival('r', 9, 7, { statusEffects: [mark(0.16)] }), priest], { maxTicks: 1 }), 'r'), []);
});

// ---- the line -------------------------------------------------------------------------
test('gridLine: through the target and on to the edge, one cell a step; ties go to the lower row', () => {
  const line = (a, b) => gridLine({ row: a[0], column: a[1] }, { row: b[0], column: b[1] }).map((c) => [c.row, c.column]);
  assert.deepEqual(line([5, 6], [5, 8]), [[5, 7], [5, 8], [5, 9]]);
  assert.deepEqual(line([5, 3], [4, 3]), [[4, 3], [3, 3], [2, 3], [1, 3], [0, 3]]);
  assert.deepEqual(line([5, 1], [7, 3]), [[6, 2], [7, 3], [8, 4], [9, 5]]);
  assert.deepEqual(line([5, 1], [6, 3]), [[5, 2], [6, 3], [6, 4], [7, 5], [7, 6], [8, 7], [8, 8], [9, 9]]);
  assert.deepEqual(line([5, 1], [4, 3]), [[4, 2], [4, 3], [3, 4], [3, 5], [2, 6], [2, 7], [1, 8], [1, 9]]);
  assert.deepEqual(line([5, 5], [5, 5]), [], 'nowhere to go from a cell to itself');
  for (let a = 0; a < 100; a++) for (let b = 0; b < 100; b++) if (a !== b) {
    const from = { row: Math.floor(a / 10), column: a % 10 }, to = { row: Math.floor(b / 10), column: b % 10 }, cells = gridLine(from, to);
    const far = Math.max(Math.abs(from.row - to.row), Math.abs(from.column - to.column));
    assert.deepEqual(cells[far - 1], to, 'crosses the target, as many cells away as it is');
    cells.forEach((c, i) => { const p = i ? cells[i - 1] : from; assert.equal(Math.max(Math.abs(c.row - p.row), Math.abs(c.column - p.column)), 1); assert.ok(c.row >= 0 && c.row < 10 && c.column >= 0 && c.column < 10 && !Object.is(c.row, -0) && !Object.is(c.column, -0)); });
    const last = cells[cells.length - 1]; assert.ok([last.row, last.column].some((v) => v === 0 || v === 9), 'ends at the edge');
  }
});

// ---- Piercing Shot --------------------------------------------------------------------
/** The archer lets the arrow go at tick 0: it is on the i-th cell of its line (from 0) at tick i + 1. */
const archer = (id, row, column, rank = 1, o = {}, conditions = furthest) => hero(id, row, column, { matk: 1e5, ...own({ ...now(skillOf('bow', 'piercing_shot', rank)), cooldownTicks: 500 }), ...o }, page([conditions, use('piercing_shot')]));
const hits = (result, target = null) => of(result, 'splash').filter((e) => e.payload.skillId === 'piercing_shot' && (!target || e.targetIds[0] === target));
const when = (result, target = null) => hits(result, target).map((e) => [e.targetIds[0], e.tick]);

test('Piercing Shot: one cell a tick, everyone on the line once, 1.4 to 2.2 of MATK and 10% more for each cell before the hit', () => {
  [1.4, 1.6, 1.8, 2, 2.2].forEach((share, i) => {
    const result = fight([archer('c', 5, 1, i + 1), rival('t', 5, 5), rival('near', 5, 2), rival('last', 5, 9), rival('off', 6, 5)], { maxTicks: 14 });
    const [shot] = uses(result, 'piercing_shot');
    assert.deepEqual([shot.tick, shot.payload.damage, shot.payload.damageType, shot.payload.spSpent], [0, 0, 'magical', 33]);
    assert.deepEqual(when(result), [['near', 1], ['t', 4], ['last', 8]]);
    [0, 3, 7].forEach((flown, n) => { const e = hits(result)[n]; about(e.payload.damage, 1e5 * share * (1 + 0.1 * flown), `rank ${i + 1}, ${flown} cells`); assert.deepEqual([e.actorId, e.payload.damageType, e.payload.hit], ['c', 'magical', true]); });
  });
});

test('its events: where it goes, from when, and when it is gone', () => {
  const result = fight([archer('c', 5, 1), rival('t', 5, 5)], { maxTicks: 20 });
  const [start] = of(result, 'projectile_start'), [end] = of(result, 'projectile_end');
  assert.deepEqual([start.tick, start.actorId, start.payload], [0, 'c', { type: 'projectile', projectileId: 0, skillId: 'piercing_shot', from: { row: 5, column: 1 }, cells: [2, 3, 4, 5, 6, 7, 8, 9].map((column) => ({ row: 5, column })), nextCellTick: 1 }]);
  assert.deepEqual([end.tick, end.actorId, end.payload], [8, 'c', { type: 'projectile', projectileId: 0, skillId: 'piercing_shot' }]);
  assert.equal(hits(result)[0].payload.projectileId, 0);
  assert.deepEqual([of(result, 'projectile_start').length, of(result, 'projectile_end').length], [1, 1]);
});

test('it leaves at the end of the cast, aimed at where the target is then', () => {
  const walker = rival('t', 5, 6, walks(200), page(attack)), bait = hero('w', 9, 6);
  const result = fight([hero('c', 5, 1, { matk: 1e5, ...own(skillOf('bow', 'piercing_shot', 1)) }, page([foeAlive, use('piercing_shot')])), bait, walker], { maxTicks: 16 });
  const [start] = of(result, 'projectile_start');
  assert.equal(start.tick, 6);
  const there = start.actorStates.t.position;
  assert.notDeepEqual(there, { row: 5, column: 6 });
  assert.deepEqual(start.payload.cells, gridLine({ row: 5, column: 1 }, there));
});

test('whoever leaves its cell in time is missed; one tick later it is hit', () => {
  // The arrow is on its cell at tick 4; it walks down its column, towards the friend.
  const away = (speed) => fight([archer('c', 5, 0), hero('w', 7, 4), rival('t', 5, 4, walks(speed), page(attack))], { maxTicks: 12 });
  const left = (r) => of(r, 'move', 't')[0];
  assert.deepEqual([left(away(100)).tick, left(away(100)).payload.to.row, when(away(100))], [2, 6, []]);
  assert.deepEqual([left(away(45)).tick, when(away(45))], [5, [['t', 4]]]);
});

test('whoever walks into its path is hit, on the tick it steps under it too', () => {
  // Down column 6, which the arrow crosses at tick 5.
  const run = (speed) => fight([archer('c', 5, 1, 1, {}, { id: 'foe_furthest' }), hero('w', 8, 6), rival('t', 5, 9), rival('x', 3, 6, walks(speed), page(attack))], { maxTicks: 14 });
  const crossed = (r) => of(r, 'move', 'x').find((e) => e.payload.to.row === 5)?.tick;
  assert.deepEqual([crossed(run(100)), when(run(100), 'x')], [4, [['x', 5]]], 'already there');
  assert.deepEqual([crossed(run(80)), when(run(80), 'x')], [5, [['x', 5]]], 'steps under it');
  assert.deepEqual([crossed(run(70)), when(run(70), 'x')], [6, []], 'too late');
});

test('head on, foe and arrow never slip past each other', () => {
  for (const column of [3, 4, 5, 6, 7, 8, 9]) for (const speed of [40, 65, 100, 150, 200]) {
    const result = fight([archer('c', 5, 1), rival('t', 5, column, walks(speed), page(attack))], { maxTicks: 14 });
    assert.equal(hits(result, 't').length, 1, `from ${column} at ${speed}`);
  }
});

test('a foe pushed into the line is hit, one pushed out of it is not', () => {
  const knock = { ...skillOf('bow', 'violent_shot', 1), baseCastTicks: 0, cooldownTicks: 500 };
  const pusher = (row, column) => hero('p', row, column, { ...own(knock) }, page([{ id: 'foe_nearest' }, use('violent_shot')]));
  // Along its row to the edge: off a diagonal line, or onto one.
  const out = fight([archer('c', 1, 1, 1, {}, { id: 'foe_furthest' }), pusher(5, 3), rival('x', 5, 5), rival('t', 9, 9)], { maxTicks: 14 });
  assert.deepEqual([of(out, 'move', 'p')[0].targetIds[0], when(out)], ['x', [['t', 8]]]);
  const into = fight([archer('c', 1, 1, 1, {}, { id: 'foe_furthest' }), pusher(8, 5), rival('x', 8, 6), hero('stop', 8, 9), rival('t', 9, 9)], { maxTicks: 14 });
  assert.deepEqual([of(into, 'move', 'p')[0].payload.to, when(into)], [{ row: 8, column: 8 }, [['x', 7], ['t', 8]]]);
});

test('who hides in the line is hit and found out; friends and their servants are never touched, a foe servant is', () => {
  const template = { name: 'Rat', definitionId: 'rat', snapshot: stats({ hp: 1e6, maxHp: 1e6 }), gambits: NONE, attackIntervalTicks: 2 };
  const withServant = { statusEffects: [on('servant', { monsterId: 'rat', hp: 1e6 })] };
  const result = fight([archer('c', 5, 1), hero('w', 5, 2), hero('o', 6, 3, withServant), rival('hid', 5, 4, { statusEffects: [on('invisible')] }), rival('q', 6, 5, withServant), rival('t', 5, 9)], { maxTicks: 14, definitions: { servants: { rat: template } } });
  const servants = Object.values(result.actorsAfter).filter((a) => a.servantOf);
  assert.deepEqual(servants.map((s) => [s.servantOf, s.position]).sort(), [['o', { row: 5, column: 3 }], ['q', { row: 5, column: 5 }]]);
  assert.deepEqual(when(result), [['hid', 3], [servants.find((s) => s.servantOf === 'q').id, 4], ['t', 8]]);
  assert.ok(!held(result, 'hid').includes('invisible'));
  assert.ok(of(result, 'status_expire').some((e) => e.targetIds[0] === 'hid' && e.payload.revealed));
  assert.deepEqual([result.actorsAfter.w.hp, servants.find((s) => s.servantOf === 'o').hp], [1e7, 1e6]);
});

test('it flies on when its target falls, and when its archer does; the hits are still the archer’s', () => {
  const killer = hero('k', 4, 5, { atk: 1e9 }, page(attack));
  const dropped = fight([archer('c', 5, 1, 1, {}, { id: 'foe_nearest' }), killer, rival('t', 5, 5, { hp: 10 }), rival('behind', 5, 8)], { maxTicks: 14 });
  assert.ok(of(dropped, 'ko', 't')[0].tick < 4);
  assert.deepEqual(when(dropped), [['behind', 7]]);
  const murder = rival('v', 4, 1, { atk: 1e9 }, page(attack));
  const fallen = fight([archer('c', 5, 1, 1, { hp: 10 }), hero('w', 9, 0), murder, rival('t', 5, 5, { hp: 10 }), rival('u', 5, 9)], { maxTicks: 14 });
  assert.equal(of(fallen, 'ko', 'c')[0].tick, 0);
  assert.deepEqual([when(fallen), hits(fallen).every((e) => e.actorId === 'c'), of(fallen, 'ko', 't')[0].tick, of(fallen, 'projectile_end')[0].tick], [[['t', 4], ['u', 8]], true, 4, 8]);
});

test('the arrow leaves its owner the soul of a monster it brings down, unless the owner fell first', () => {
  const keeps = (o = {}) => { const a = archer('c', 5, 1, 1, { ...own({ ...now(skillOf('bow', 'piercing_shot', 1)), cooldownTicks: 500 }, skillOf('rod', 'necromastery', 1)), ...o }); return { ...a, gambits: page([{ id: 'foe_has_status', params: { status: 'ko' } }, use('necromastery')], [furthest, use('piercing_shot')]) }; };
  const prey = monster('t', 5, 5, { hp: 10 }, NONE, { definitionId: 'mon_t' });
  const alive = fight([keeps(), prey, monster('u', 7, 3)], { maxTicks: 8 });
  assert.deepEqual([when(alive, 't'), alive.actorsAfter.c.statusEffects.map((s) => [s.type, s.monsterId])], [[['t', 4]], [['necromastering', 'mon_t']]]);
  const murder = rival('v', 4, 1, { atk: 1e9 }, page(attack));
  const fallen = fight([keeps({ hp: 10 }), hero('w', 9, 0), murder, prey], { maxTicks: 8 });
  assert.deepEqual([of(fallen, 'ko', 'c')[0].tick, of(fallen, 'ko', 't')[0].tick, uses(fallen, 'necromastery').length, held(fallen, 'c')], [0, 4, 0, []]);
});

test('the numbers are those of the release: what the archer gains or loses afterwards changes nothing', () => {
  const run = (statusEffects) => hits(fight([archer('c', 5, 1, 1, { statusEffects }), rival('t', 5, 9)], { maxTicks: 14 }))[0].payload.damage;
  about(run([on('necromastering', { matkBonus: 1e5, expiresAtTick: 3 })]), run([]) * 2);
});

test('two at once: each hits everyone on its own line, once', () => {
  const result = fight([archer('c', 5, 1), archer('d', 1, 5, 1, {}, { id: 'foe_nearest' }), rival('t', 5, 5), rival('u', 5, 9)], { maxTicks: 14 });
  assert.deepEqual(of(result, 'projectile_start').map((e) => [e.actorId, e.payload.projectileId]), [['c', 0], ['d', 1]]);
  assert.deepEqual(hits(result).map((e) => [e.payload.projectileId, e.targetIds[0], e.tick]), [[0, 't', 4], [1, 't', 4], [0, 'u', 8]]);
  assert.deepEqual(of(result, 'projectile_end').map((e) => [e.payload.projectileId, e.tick]).sort(), [[0, 8], [1, 8]]);
  // One that stands still under it while it passes, or walks along with it, is not hit again.
  const along = fight([archer('c', 5, 1), rival('t', 5, 3, walks(200), page(attack)), hero('w', 5, 9)], { maxTicks: 14 });
  assert.equal(hits(along, 't').length, 1);
});

test('it ends with the fight, lost or won, and a fight cut short is told the same up to there', () => {
  const won = fight([archer('c', 5, 1), hero('k', 4, 9, { atk: 1e9, attackSpeed: 400 }, page(attack)), rival('t', 5, 9, { hp: 10 })], { maxTicks: 40 });
  assert.deepEqual([won.outcome, won.ended, hits(won).length, of(won, 'projectile_end').length], ['win', true, 0, 1]);
  assert.ok(of(won, 'projectile_end')[0].tick < 8);
  assert.equal(won.events[won.events.length - 1].action, 'projectile_end');
  const lost = fight([archer('c', 5, 1, 1, { hp: 10 }), rival('t', 5, 9), rival('v', 5, 0, { atk: 1e9 }, page(attack))], { maxTicks: 40 });
  assert.deepEqual([lost.outcome, hits(lost).length, of(lost, 'projectile_end').map((e) => e.tick)], ['loss', 0, [0]]);
  const whole = input([archer('c', 5, 1), rival('t', 5, 5), rival('u', 5, 8)], { maxTicks: 30 });
  const all = simulateBattleV2(structuredClone(whole)).events;
  for (const tick of [0, 3, 4, 7, 9]) assert.deepEqual(replayBattleV2(structuredClone(whole), tick).events, all.filter((e) => e.tick <= tick), `up to ${tick}`);
});

test('a tournament that starts over has nothing in the air', () => {
  // Both fall on the same tick: a mirror sends the blow back.
  const result = simulateBattleV2({ ...input([archer('c', 5, 1, 1, { hp: 5, maxHp: 5, castTimeReduction: 0 }), rival('t', 5, 3, { hp: 5, maxHp: 5, statusEffects: [on('magic_reflection', { reflectPercent: 100 })] })], { maxTicks: 4 }), tournamentRulesVersion: 2 });
  assert.equal(of(result, 'tournament_restart').length, 1);
  assert.deepEqual(of(result, 'projectile_end').map((e) => e.tick), of(result, 'tournament_restart').map((e) => e.tick));
});

test('a hit does what any magic skill damage does: MDEF, barrier, mirror, Frost Heart, passives, Fairy', () => {
  const one = (o, extra = {}, options = {}) => fight([archer('c', 5, 1), rival('t', 5, 3, o, extra.page, extra)], { maxTicks: 6, ...options });
  const plain = hits(one({}))[0].payload.damage;
  about(hits(one({ mdefPercent: 50 }))[0].payload.damage, plain / 2); about(hits(one({ def: 1e6 }))[0].payload.damage, plain);
  assert.equal(hits(one({ statusEffects: [on('magic_barrier', { absorbRemaining: 1e6 })] }))[0].payload.damage, 0);
  about(hits(one({ statusEffects: [mark(0.16)] }))[0].payload.damage, plain * 1.16);
  const mirrored = one({ statusEffects: [on('magic_reflection', { reflectPercent: 30 })] });
  about(of(mirrored, 'reflect')[0].payload.damage, plain * 0.3); assert.equal(of(mirrored, 'reflect')[0].targetIds[0], 'c');
  assert.equal(of(one({ statusEffects: [on('physical_reflection', { reflectPercent: 30 })] }), 'reflect').length, 0);
  const iced = one({ statusEffects: [on('frost_heart')] });
  assert.deepEqual([hits(iced)[0].payload.damage, hits(iced)[0].payload.immune], [0, true]);
  // Passives that answer to a skill's damage, and one that answers to being aimed at (once, as the arrow leaves).
  const answers = (reaction) => ({ passiveSkills: ['p'], skillDefs: { p: { id: 'p', reaction } } });
  const struck = (reaction) => of(one(answers(reaction)), 'status_apply').map((e) => [e.tick, e.targetIds[0], e.payload.statusId]);
  assert.deepEqual(struck({ trigger: 'damaged', applyStatus: 'slow' }), [[2, 'c', 'slow']]);
  assert.deepEqual(struck({ trigger: 'damaged', applyStatus: 'slow', damageType: 'physical' }), []);
  assert.deepEqual(struck({ trigger: 'damaged', applyStatus: 'slow', minDistance: 3 }), []);
  assert.deepEqual(struck({ trigger: 'skill_aimed', applyStatus: 'prowess' }), [[0, 't', 'prowess']]);
  const fairy = one({ hp: 10 }, { page: page([{ id: 'self_has_status', params: { status: 'ko' } }, { id: 'use_item', params: { itemId: 'fairy_in_a_bottle', target: 'self' } }]), inventory: { fairy_in_a_bottle: 1 } });
  assert.deepEqual([of(fairy, 'revive').map((e) => e.tick), hits(fairy).length, fairy.actorsAfter.t.hp > 0], [[2], 1, true]);
});

test('Fearless Focus and ATK add nothing to it; one shot is one use for the Mastery, whoever it hits', () => {
  const run = (o) => fight([archer('c', 5, 1, 1, o), rival('t', 5, 5), rival('u', 5, 9)], { maxTicks: 14 });
  const shot = own({ ...now(skillOf('bow', 'piercing_shot', 1)), cooldownTicks: 500 }, skillOf('bow', 'fearless_focus', 5));
  assert.deepEqual(hits(run({ ...shot, atk: 9999 })).map((e) => e.payload.damage), hits(run({})).map((e) => e.payload.damage));
  const actors = [archer('c', 5, 1), rival('t', 5, 5), rival('u', 5, 9)], whole = input(actors, { maxTicks: 14 });
  assert.deepEqual(calculateGroupMasteryXpAwards(whole, simulateBattleV2(whole), { twoHandedAction: 10, oneHandedAction: 5, shieldOnHit: 1, runeOnHit: 1 }).c, { bow: 10 });
});

test('the magic archer: Pinning Shot first and the slow arrow finds its target; without it, the target has walked off', () => {
  const run = (...ids) => fight([hero('c', 5, 1, { matk: 1000, atk: 10, ...own(...ids.map((id) => ({ ...skillOf('bow', id, 4), cooldownTicks: 500 }))) }, page(...ids.map((id) => [{ id: 'foe_nearest' }, use(id)]))),
    hero('w', 9, 4, { hp: 1000 }), rival('t', 5, 4, walks(100), page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]))], { maxTicks: 20 });
  assert.deepEqual([when(run('pinning_shot', 'piercing_shot')), when(run('piercing_shot'))], [[['t', 12]], []]);
});

test('the solo log carries it, flat', () => {
  const skill = { ...now(skillOf('bow', 'piercing_shot', 1)), cooldownTicks: 500 };
  const foe = { id: 'm', name: 'm', level: 1, hp: 100000, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0, atkSpeedTicks: 4, combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, moveSpd: 50, gambit: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
  const solo = simulateBattleV2Solo(stats({ matk: 100, ...own(skill), characterId: 'c' }), foe, page([foeAlive, use('piercing_shot')]), 'seed', { statusEffectDefs: statuses, itemDefinitions: items, maxTicks: 40, stopAfterTick: 30 });
  const start = solo.log.events.find((e) => e.action === 'projectile_start');
  assert.deepEqual([start.projectileId, start.skillId, start.nextCellTick, start.cells.length], [0, 'piercing_shot', 1, 9]);
  assert.ok(solo.log.events.some((e) => e.action === 'splash' && e.projectileId === 0 && e.damage > 0 && e.target === 'monster'));
  assert.ok(solo.log.events.some((e) => e.action === 'projectile_end' && e.projectileId === 0));
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (error) { failed++; console.error(`not ok - ${name}\n  ${String(error.message).slice(0, 600)}`); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
if (failed) process.exitCode = 1;
