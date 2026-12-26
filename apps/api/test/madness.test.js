// Direct-execution Node test: `node apps/api/test/madness.test.js` (after building shared and api).
// Madness: an aura on its caster that lowers the MDEF of every foe, read from the caster and never written on the foes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { magicDamageMultiplier, simulateBattleV2, replayBattleV2, simulateBattleV2Solo, resolveRankScaledSkill, strongestFoeAura, persistStatusEffectsAtCheckpoint, statusEffectsForBattle } = require(path.join(root, 'packages/shared/dist'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json').trees;
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const skillOf = (tree, id, rank) => ({ ...resolveRankScaledSkill(trees[tree].find((skill) => skill.id === id), rank), masteryRank: rank });

// ---- fixtures ---------------------------------------------------------------------
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 1e7, maxHp: 1e7, sp: 1000, maxSp: 1000, atk: 0, matk: 0, def: 0, mdef: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'rod', twoHanded: false }], equippedWeaponTypes: ['rod'], ...o,
});
const page = (...lines) => ({ lines: lines.map(([conditions, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [conditions].flat(), action })) });
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const always = { id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const foeAlive = { id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const allyKo = { id: 'ally_has_status', params: { status: 'ko' } };
const attack = [foeAlive, { id: 'attack' }];
const NONE = { lines: [] };
const unit = (kind, team) => (id, row, column, o = {}, gambits = NONE, extra = {}) => ({ id, kind, team, position: { row, column }, snapshot: stats(o), gambits, inventory: {}, ...(kind === 'monster' ? { attackIntervalTicks: 2 } : {}), ...extra });
const hero = unit('character', 'a'), rival = unit('character', 'b'), monster = unit('monster', 'b');
const on = (type, o = {}) => ({ type, appliedAtTick: 0, expiresAtTick: 1000, ...o });
const aura = (foesMdefPenalty, o = {}) => on('madness', { foesMdefPenalty, ...o });
const VERSIONS = { balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1 };
const input = (actors, { seed = 's', maxTicks = 40, version = VERSIONS } = {}) => ({ version: 2, ...version, seed, tickDurationMs: 500, maxTicks, definitions: { items, skills: {}, statuses }, actors });
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, skillId) => of(result, 'use_skill').filter((e) => e.payload.skillId === skillId);
const held = (result, id) => result.actorsAfter[id].statusEffects.map((s) => s.type).sort();
/** Damage each event did, compared with the same fight without the aura: 1.15 = 15% more. */
const ratios = (withAura, without, action, target) => {
  const of1 = (r) => r.events.filter((e) => e.action === action && e.targetIds[0] === target && e.payload.hit !== false).map((e) => e.payload.damage);
  const a = of1(withAura), b = of1(without);
  assert.ok(a.length > 0 && a.length === b.length, `${action} on ${target}: ${a.length} and ${b.length}`);
  return a.map((x, i) => Math.round((x / b[i]) * 10000) / 10000);
};
const all = (list, value, text) => assert.deepEqual([...new Set(list)], [value], text);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- the cast ---------------------------------------------------------------------
/** Share of a magic blow that gets through this much MDEF. */
const taken = (mdef) => magicDamageMultiplier(mdef);
const AURA = Math.round(magicDamageMultiplier(-15) * 10000) / 10000;
const mad = (rank = 1, o = {}, ...lines) => hero('c', 5, 1, { ...own(skillOf('rod', 'madness', rank)), ...o }, page([always, use('madness')], ...lines));
test('80 SP, cast 4, cooldown 120, a buff on the caster for 120 ticks with 3/7/10/14/18', () => {
  [3, 7, 10, 14, 18].forEach((points, i) => {
    const result = fight([mad(i + 1), monster('m', 5, 9)], { maxTicks: 10 });
    assert.deepEqual([of(result, 'cast_start')[0].tick, uses(result, 'madness').map((e) => [e.tick, e.targetIds[0], e.payload.damage, e.payload.spSpent, e.payload.cooldown.durationTicks])], [0, [[4, 'c', 0, 80, 121]]]);
    const [status] = result.actorsAfter.c.statusEffects;
    assert.deepEqual([status.type, status.expiresAtTick, status.foesMdefPenalty], ['madness', 124, points]);
    assert.equal(statuses.madness.polarity, 'buff');
    assert.deepEqual(held(result, 'm'), [], 'nothing is written on the foe');
  });
});

test('a Gambit line casts it again only after it is over', () => {
  const result = fight([mad(1), monster('m', 5, 9)], { maxTicks: 140 });
  const [first, second] = uses(result, 'madness'), [over] = of(result, 'status_expire');
  assert.deepEqual([first.tick, over.tick, of(result, 'cast_start')[1].tick, second.tick], [4, 124, 125, 129]);
});

// ---- the points -------------------------------------------------------------------
const wisp = () => ({ ...skillOf('rod', 'wisp_flow', 1), baseCastTicks: 0, spCost: 0, cooldownTicks: 0, maxRange: 10 });
/** A caster carrying `points` and a mage whose basic attack is magic, against whoever is given. */
const team = (points, ...foes) => [hero('c', 0, 0, { statusEffects: points ? [aura(points)] : [] }), hero('w', 5, 4, { matk: 100000, basicAttackDamageType: 'magic', basicAttackRange: 9 }, page(attack)), ...foes];

test('a foe loses the points whatever its MDEF, below zero too, smoothly', () => {
  for (const mdef of [60, 15, 8, 0]) for (const points of [3, 7, 10, 14, 18]) {
    const foe = () => monster('m', 5, 5, { mdef: mdef });
    const got = ratios(fight(team(points, foe())), fight(team(0, foe())), 'attack', 'm');
    for (const more of got) assert.ok(Math.abs(more - taken(mdef - points) / taken(mdef)) < 0.0002, `${mdef} - ${points}: ${more}`);
  }
});

test('every living foe, one that gets up later too; allies, the caster and DEF are left alone', () => {
  const zone = { ...skillOf('staff', 'fire_blast', 1), baseCastTicks: 0, spCost: 0, cooldownTicks: 0 };
  const priest = () => rival('p', 9, 9, { ...own({ ...skillOf('rod', 'life_blow', 5), baseCastTicks: 6 }) }, page([allyKo, use('life_blow')]));
  const build = (points) => fight([
    hero('c', 0, 0, { statusEffects: points ? [aura(points)] : [], mdef: 20, def: 50 }),
    hero('w', 5, 4, { matk: 1000, ...own(zone) }, page([foeAlive, use('fire_blast')])),
    rival('x', 5, 5), rival('y', 5, 6, { mdef: 40 }), rival('z', 4, 5, { hp: 0 }), priest(),
    // Its magic lands on the caster of the aura, its arrows on the mage.
    rival('q', 1, 1, { matk: 100000, basicAttackDamageType: 'magic', basicAttackRange: 9 }, page(attack)),
  ], { maxTicks: 20 });
  const a = build(15), b = build(0);
  const hits = (r, id) => r.events.filter((e) => e.targetIds[0] === id && ['use_skill', 'splash'].includes(e.action) && e.payload.skillId === 'fire_blast').map((e) => [e.tick, e.payload.damage]);
  for (const [id, more] of [['x', taken(-15)], ['y', taken(25) / taken(40)], ['z', taken(-15)]]) {
    const [first, plain] = [hits(a, id), hits(b, id)];
    assert.ok(first.length > 0, id);
    first.forEach(([, d], i) => assert.ok(Math.abs(d / plain[i][1] - more) < 0.002, `${id} ${d} / ${plain[i][1]}`));
  }
  assert.ok(hits(a, 'z')[0][0] >= 6, 'z was down until then');
  all(ratios(a, b, 'attack', 'c'), 1, 'the caster keeps its own MDEF');
  const physical = (points) => fight([hero('c', 0, 0, { statusEffects: points ? [aura(points)] : [], def: 30 }), hero('w', 5, 4, { atk: 100000 }, page(attack)), monster('m', 5, 5, { def: 80, atk: 5000 }, page(attack))]);
  all(ratios(physical(15), physical(0), 'attack', 'm'), 1);
  all(ratios(physical(15), physical(0), 'attack', 'w'), 1);
  assert.deepEqual([physical(15).actorsAfter.m.def, physical(15).actorsAfter.c.def], [80, 30]);
});

test('it reaches damage over time and what a mirror sends back, in old battles too', () => {
  const poison = (o) => on('poison', { damagePerTick: 10000, damageIntervalTicks: 2, nextDamageAtTick: 2, damageType: 'magic', ...o });
  const burn = on('burn', { damagePerTick: 10000, damageIntervalTicks: 2, nextDamageAtTick: 2, damageType: 'magical', element: 'fire' });
  const legacy = { balanceRulesVersion: 1 };
  for (const [name, status, version] of [['poison', poison(), VERSIONS], ['burn', burn, VERSIONS], ['old poison', poison(), legacy]]) for (const mdef of [40, 5]) {
    const run = (points) => fight([hero('c', 0, 0, { statusEffects: points ? [aura(points)] : [] }), monster('m', 5, 5, { mdef: mdef, statusEffects: [status] })], { maxTicks: 10, version });
    for (const more of ratios(run(15), run(0), 'status_tick', 'm')) assert.ok(Math.abs(more - taken(mdef - 15) / taken(mdef)) < 0.0005, `${name}: ${more}`);
  }
  const pure = (points) => fight([hero('c', 0, 0, { statusEffects: points ? [aura(points)] : [] }), monster('m', 5, 5, { statusEffects: [on('bleed', { damagePerTick: 100, damageIntervalTicks: 2, nextDamageAtTick: 2, damageType: 'pure' })] })], { maxTicks: 10 });
  all(ratios(pure(15), pure(0), 'status_tick', 'm'), 1);
  // The mage on the other side hits a mirror; what comes back is magic damage on it.
  const mirror = (points) => fight([
    hero('c', 5, 4, { statusEffects: [on('magic_reflection', { reflectPercent: 30 }), ...(points ? [aura(points)] : [])] }),
    rival('m', 5, 5, { matk: 100000, basicAttackDamageType: 'magic', basicAttackRange: 9 }, page(attack)),
  ]);
  all(ratios(mirror(15), mirror(0), 'reflect', 'm').map((x) => Math.round(x * 100) / 100), 1.13);
  all(ratios(mirror(15), mirror(0), 'attack', 'c'), 1);
});

test('of two casters the stronger counts, whoever comes first; each side has its own', () => {
  const foe = () => monster('m', 5, 5);
  const two = (a, b) => fight([hero('c', 0, 0, { statusEffects: [aura(a)] }), hero('d', 0, 1, { statusEffects: [aura(b)] }), ...team(0, foe()).slice(1)]);
  const none = fight([hero('c', 0, 0), hero('d', 0, 1), ...team(0, foe()).slice(1)]);
  for (const [a, b] of [[15, 6], [6, 15], [15, 15]]) all(ratios(two(a, b), none, 'attack', 'm'), AURA);
  const theirs = fight(team(0, monster('m', 5, 5, { statusEffects: [aura(15)] })));
  all(ratios(theirs, fight(team(0, foe())), 'attack', 'm'), 1);
});

// ---- the end ----------------------------------------------------------------------
/** The mage's hits on `m`, tick by tick, as a ratio to the same fight without the aura. */
const line = (build, options) => {
  const a = build(true), b = build(false);
  const hits = (r) => r.events.filter((e) => e.action === 'status_tick' && e.targetIds[0] === 'm').map((e) => [e.tick, e.payload.damage]);
  const plain = new Map(hits(fight(b, options)));
  return new Map(hits(fight(a, options)).map(([tick, d]) => [tick, Math.round((d / plain.get(tick)) * 100) / 100]));
};
// Poison every tick on the foe shows the MDEF of that very tick.
const gauge = (o = {}) => on('poison', { damagePerTick: 10000, damageIntervalTicks: 1, nextDamageAtTick: 1, damageType: 'magic', ...o });

test('it lasts to its last tick and not one more, on either team', () => {
  for (const [side, other] of [[hero, rival], [rival, hero]]) {
    const seen = line((lit) => [side('c', 5, 1, { statusEffects: lit ? [aura(15, { expiresAtTick: 10 })] : [] }), other('m', 5, 9, { statusEffects: [gauge()] })], { maxTicks: 20 });
    assert.deepEqual([seen.get(1), seen.get(9), seen.get(10), seen.get(11)], [1.13, 1.13, 1, 1]);
  }
});

test('it ends on the tick its caster falls, and does not come back with it', () => {
  const killer = on('bleed', { damagePerTick: 2e7, damageIntervalTicks: 5, nextDamageAtTick: 5, damageType: 'pure' });
  const priest = () => hero('p', 9, 0, { ...own({ ...skillOf('rod', 'life_blow', 5), baseCastTicks: 2 }) }, page([allyKo, use('life_blow')]));
  const tea = () => hero('p', 9, 0, {}, page([allyKo, { id: 'use_item', params: { itemId: 'super_tonic_sapupema_tea', target: 'ally' } }]), { inventory: { super_tonic_sapupema_tea: 1 } });
  for (const friend of [priest, tea]) {
    const build = (lit) => [hero('c', 5, 1, { statusEffects: [killer, ...(lit ? [aura(15)] : [])] }), friend(), rival('m', 5, 9, { statusEffects: [gauge()] })];
    const seen = line(build, { maxTicks: 14 });
    assert.deepEqual([seen.get(4), seen.get(5), seen.get(6), seen.get(9)], [1.13, 1, 1, 1]);
    const result = fight(build(true), { maxTicks: 9 });
    assert.ok(of(result, 'revive').length > 0, 'the caster got up again');
    assert.deepEqual(of(result, 'status_expire').filter((e) => e.payload.statusId === 'madness').map((e) => [e.tick, e.actorId]), [[5, 'c']]);
    assert.ok(!held(result, 'c').includes('madness'));
  }
});

test('Dispel on the caster ends it at once; on a foe it changes nothing', () => {
  const dispel = { ...skillOf('rod', 'dispel', 2), baseCastTicks: 4 };
  const enemy = (lit) => [hero('c', 5, 1, { statusEffects: lit ? [aura(15), on('kombucha')] : [on('kombucha')] }), rival('m', 5, 9, { statusEffects: [gauge()] }), rival('n', 5, 6, own(dispel), page([foeAlive, use('dispel')]))];
  const ended = line(enemy, { maxTicks: 10 });
  assert.deepEqual([ended.get(4), ended.get(5), ended.get(6)], [1.13, 1, 1]);
  const cleanse = (lit) => [hero('c', 5, 1, { statusEffects: lit ? [aura(15)] : [] }), rival('m', 5, 9, { statusEffects: [gauge(), on('slow')] }), rival('n', 5, 6, own(dispel), page([{ id: 'ally_has_status', params: { status: 'slow' } }, use('dispel')]))];
  // The cleanse takes the poison too: a hit after it is what is measured.
  const hit = (lit) => fight([...cleanse(lit), hero('w', 6, 8, { matk: 100000, basicAttackDamageType: 'magic', basicAttackRange: 9 }, page(attack))], { maxTicks: 16 });
  const [a, b] = [hit(true), hit(false)];
  assert.deepEqual([held(a, 'm'), held(a, 'c')], [[], ['madness']]);
  const after = (r) => of(r, 'attack', 'w').filter((e) => e.tick > 4).map((e) => e.payload.damage);
  assert.ok(after(a).length > 0);
  after(a).forEach((d, i) => assert.ok(Math.abs(d / after(b)[i] - AURA) < 0.005));
});

// ---- from one fight to the next ------------------------------------------------------
test('what is left of it goes into the next fight, alone or in a party, with its recharge', () => {
  const def = { id: 'mon_x', name: 'X', maxHp: 1e7, atk: 0, matk: 0, def: 0, mdef: 0, accuracy: 0, evasion: 0, critChance: 0, atkSpeedTicks: 12, moveSpd: 0, gambit: [] };
  const skills = own(skillOf('rod', 'madness', 5), wisp());
  const solo = (o, maxTicks) => simulateBattleV2Solo({ ...stats({ matk: 1000, ...skills, ...o }), characterId: 'c' }, def, page([always, use('madness')], [foeAlive, use('wisp_flow')]), 'seed', { itemDefinitions: items, statusEffectDefs: statuses, stopAfterTick: maxTicks });
  const first = solo({}, 40);
  assert.equal(first.statusEffectsAfter.find((s) => s.type === 'madness').expiresAtTick, 124);
  const end = 1_800_000_000_000;
  const saved = persistStatusEffectsAtCheckpoint(first.statusEffectsAfter, first.durationTicks - 1, end, 500);
  const [carried] = statusEffectsForBattle(saved, end + 10_000, 500);
  assert.deepEqual([carried.type, carried.foesMdefPenalty, carried.expiresAtTick], ['madness', 18, 124 - first.durationTicks - 20]);
  const cooldowns = { 'skill:madness': first.cooldownsAfter['skill:madness'] - 20 };
  assert.ok(cooldowns['skill:madness'] >= carried.expiresAtTick);
  const hits = (r) => r.log.v2Events.filter((e) => e.action === 'use_skill' && e.payload.skillId === 'wisp_flow').map((e) => e.payload.damage);
  assert.equal(first.statusEffectsAfter.length, 1, 'nothing on it but the aura');
  const lit = hits(solo({ statusEffects: [carried], cooldowns }, 10)), plain = hits(solo({ cooldowns }, 10));
  assert.ok(lit.length > 0 && lit.length === plain.length);
  lit.forEach((d, i) => assert.ok(Math.abs(d / plain[i] - magicDamageMultiplier(-18)) < 0.01));
  // The party's fight starts from the same saved statuses and counts for all of it.
  const party = (points) => fight([hero('c', 0, 0, { statusEffects: points ? [carried] : [] }), ...team(0, monster('m', 5, 5)).slice(1)]);
  for (const more of ratios(party(15), party(0), 'attack', 'm')) assert.ok(Math.abs(more - magicDamageMultiplier(-18)) < 0.001);
});

// ---- what the screens read -----------------------------------------------------------
test('strongestFoeAura names who is behind it: standing, still under it, the strongest', () => {
  const who = (list, tick = 0) => strongestFoeAura(list, tick)?.caster.id ?? null;
  const caster = (id, points, o = {}) => ({ id, hp: 10, statusEffects: [aura(points)], ...o });
  assert.equal(who([]), null);
  assert.equal(who([{ id: 'a', hp: 10 }, { id: 'b', hp: 10, statusEffects: [on('rage')] }]), null);
  assert.equal(who([caster('a', 3), caster('b', 15), caster('c', 15)]), 'b');
  assert.equal(who([caster('a', 3), caster('b', 15, { hp: 0 })]), 'a');
  assert.equal(who([caster('a', 3, { statusEffects: [aura(3, { expiresAtTick: 5 })] })], 5), null);
  assert.equal(who([caster('a', 3, { statusEffects: [aura(3, { expiresAtTick: 5 })] })], 4), 'a');
});

test('a replay up to any tick is the same fight', () => {
  const build = () => input([mad(5), ...team(0, monster('m', 5, 5, { mdef: 10 })).slice(1)], { maxTicks: 60 });
  const whole = simulateBattleV2(build());
  assert.deepEqual(replayBattleV2(build(), 30).events, whole.events.filter((e) => e.tick <= 30));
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
