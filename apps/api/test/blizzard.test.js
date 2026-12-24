// Direct-execution Node test: `node apps/api/test/blizzard.test.js` (after building shared).
// Blizzard, the first channeled skill: a storm on the ground for as long as its caster holds it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { simulateBattleV2, replayBattleV2, simulateBattleV2Solo, calculateGroupMasteryXpAwards, persistStatusEffectsAtCheckpoint } = shared;

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const staff = Object.fromEntries(trees.trees.staff.map((skill) => [skill.id, skill]));
const shadowStep = trees.trees.dagger.find((skill) => skill.id === 'shadow_step');
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));

// ---- fixtures ---------------------------------------------------------------------
/** A skill of the tree at a rank; `now` drops the cast time. */
const at = (skill, rank = 1, o = {}) => ({ ...shared.resolveRankScaledSkill(skill, rank), masteryRank: rank, ...o });
const now = { baseCastTicks: 0 };
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 1000, maxSp: 1000, atk: 20, matk: 100, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 0, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [{ category: 'staff', twoHanded: true }], equippedWeaponTypes: ['staff'], ...o,
});
const walks = (speed = 100) => ({ moveSpeed: speed, moveSpeedBase: speed, canMove: true });
const page = (...lines) => ({ lines: lines.map(([condition, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [typeof condition === 'string' ? { id: condition } : condition], action })) });
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const drink = (itemId) => ({ id: 'use_item', params: { itemId, target: 'self' } });
const hpBelow = (value) => ({ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value } });
const ATTACK = { id: 'attack' };
const NONE = { lines: [] };
const STORM = page(['always', use('blizzard')]);
const storm = (rank = 1, o = {}) => at(staff.blizzard, rank, o);
const mage = (row, column, o = {}, gambits = STORM, id = 'c', inventory = {}) => ({ id, kind: 'character', team: 'a', position: { row, column }, snapshot: stats({ ...own(storm()), ...o }), gambits, inventory });
const rival = (row, column, o = {}, gambits = NONE, id = 'r') => ({ ...mage(row, column, o, gambits, id), team: 'b' });
const attacks = [{ condition: { type: 'always' }, action: { type: 'attack' } }];
const monster = (row, column, o = {}, gambits = NONE, id = 'm', extra = {}) => ({
  id, definitionId: 'mon_slime', kind: 'monster', team: 'b', position: { row, column }, gambits, inventory: {}, attackIntervalTicks: 2,
  snapshot: stats({ masteryEquipment: [], equippedWeaponTypes: [], ...o }), ...extra,
});
const items = { potion: { id: 'potion', type: 'consumable', alchemyCategory: 'potions', cooldownInSeconds: 1, effect: { type: 'heal_hp', amount: 50 } } };
const input = (actors, { seed = 's', maxTicks = 40, skills = {}, ...rest } = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { items, skills, statuses }, actors, ...rest,
});
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, skillId, actorId = null) => of(result, 'use_skill', actorId).filter((e) => e.payload.skillId === skillId);
const blasts = (result, unit = null) => of(result, 'splash').filter((e) => e.payload.skillId === 'blizzard' && (!unit || e.targetIds[0] === unit));
const ends = (result, actorId = 'c') => of(result, 'channel_end', actorId).map((e) => [e.tick, e.payload.cause]);
const statusTicks = (result, action, unit) => of(result, action).filter((e) => e.payload.statusId === 'blizzard' && e.targetIds[0] === unit).map((e) => e.tick);
const ticks = (events) => events.map((e) => e.tick);
const evens = (last) => Array.from({ length: last / 2 }, (_, i) => (i + 1) * 2);
const running = (type, o = {}) => ({ type, appliedAtTick: 0, expiresAtTick: 1000, ...o });
const near = (value, base, message) => assert.ok(value >= Math.floor(base * 0.85) && value <= Math.ceil(base * 1.15), `${message}: ${value} around ${base}`);
/** A foe's instant skill, used once at `tick` (it carries the status that opens it from that tick on). */
const once = (id, effect, o = {}) => ({ id, target: 'foe', spCost: 0, cooldownTicks: 500, baseCastTicks: 0, ranged: true, maxRange: 10, damageType: 'physical', effect, ...o });
/** Cooldown left at the start: the skill is ready exactly at `tick`. */
const readyAt = (tick, ...skills) => ({ ...own(...skills), cooldowns: Object.fromEntries(skills.map((s) => [`skill:${s.id}`, tick + 1])) });
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- the storm --------------------------------------------------------------------
test('ten blasts, one every 2 ticks from tick 2, on the 3x3 where the target stood', () => {
  for (const rank of [1, 2, 3, 4]) {
    const result = fight([mage(5, 0, { ...own(storm(rank)), matk: 200 }), monster(5, 7), monster(4, 8, {}, NONE, 'm2'), monster(5, 9, {}, NONE, 'far')]);
    const [started] = of(result, 'channel_start');
    assert.deepEqual([started.tick, started.payload.skillId, started.payload.center, started.payload.endsAtTick], [0, 'blizzard', { row: 5, column: 7 }, 20]);
    for (const foe of ['m', 'm2']) assert.deepEqual(ticks(blasts(result, foe)), evens(20), `${foe}: ten blasts`);
    assert.equal(blasts(result, 'far').length, 0);
    for (const e of blasts(result)) { near(e.payload.damage, 0.6 * 200 + 72 * rank, `rank ${rank}`); assert.equal(e.payload.damageType, 'magical'); }
    assert.deepEqual(ends(result), [[20, 'done']]);
    const [area] = of(result, 'ground_start');
    assert.equal(area.payload.cells.length, 9);
    assert.deepEqual(of(result, 'ground_end').map((e) => [e.tick, e.payload.groundId]), [[20, area.payload.groundId]]);
  }
});
test('each blast rolls its own damage', () => {
  assert.ok(new Set(blasts(fight([mage(5, 0, { matk: 1000 }), monster(5, 7)])).map((e) => e.payload.damage)).size > 4);
});
test('it is Water: half again on Fire, half on Water', () => {
  const total = (element) => blasts(fight([mage(5, 0, { matk: 1000 }), monster(5, 7, { element })])).reduce((sum, e) => sum + e.payload.damage, 0);
  const neutral = total('neutral');
  assert.ok(Math.abs(total('fire') / neutral - shared.elementalMultiplier('water', 'fire')) < 0.01);
  assert.ok(shared.elementalMultiplier('water', 'fire') > 1);
  assert.ok(Math.abs(total('water') / neutral - shared.elementalMultiplier('water', 'water')) < 0.01);
});
test('a storm on the edge of the grid keeps the cells that exist', () => {
  const result = fight([mage(5, 0), monster(0, 9)]);
  assert.equal(of(result, 'ground_start')[0].payload.cells.length, 4);
  assert.equal(blasts(result).length, 10);
});
test('SP and cooldown are charged at the start and never returned', () => {
  [500, 550, 600, 650].forEach((cost, i) => {
    const stunned = fight([mage(5, 0, own(storm(i + 1))), monster(5, 7, readyAt(5, once('hush', { type: 'apply_status', status: 'silence', durationTicks: 4 })), [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'hush' } }])], { maxTicks: 60 });
    const [cast] = uses(stunned, 'blizzard');
    assert.equal(cast.payload.spSpent, cost);
    assert.equal(cast.actorStates.c.sp, 1000 - cost);
    assert.deepEqual(cast.payload.cooldown, { key: 'skill:blizzard', durationTicks: 121 });
    assert.deepEqual(ends(stunned), [[5, 'silence']]);
    assert.equal(stunned.actorsAfter.c.sp, 1000 - cost, 'nothing back');
    assert.equal(uses(stunned, 'blizzard').length, 1, 'still on cooldown');
  });
  const again = fight([mage(5, 0, { sp: 5000, maxSp: 5000 }), monster(5, 7)], { maxTicks: 200 });
  assert.deepEqual(ticks(uses(again, 'blizzard')), [0, 121]);
});
test('a storm that is not even stopped leaves its cooldown for the next fight', () => {
  const solo = simulateBattleV2Solo(stats({ ...own(storm()), matk: 100, characterId: 'hero' }), { id: 'mon_slime', name: 'Slime', hp: 300, atk: 1, atkSpeedTicks: 12, gambit: [] }, STORM, 'next', { statusEffectDefs: statuses });
  assert.equal(solo.outcome, 'win');
  assert.equal(solo.spAfter, 500);
  assert.equal(solo.cooldownsAfter['skill:blizzard'], 121 - (solo.durationTicks - 1));
  const next = fight([mage(5, 0, { cooldowns: { 'skill:blizzard': 11 } }), monster(5, 7)]);
  assert.equal(uses(next, 'blizzard')[0].tick, 10, 'a cooldown carried in is waited out');
});

// ---- inside the storm ---------------------------------------------------------------
test('inside: 25% less Attack Speed, for a monster and for a player', () => {
  const swings = (foe) => ticks(of(fight([mage(5, 4), mage(5, 6, { ...own(), hp: 1e6, maxHp: 1e6 }, NONE, 'wall'), foe]), 'attack', foe.id)).filter((t) => t > 0 && t <= 18);
  const gap = (list) => (list.at(-1) - list[0]) / (list.length - 1);
  const quiet = (foe) => ticks(of(fight([mage(5, 4, own(), NONE), mage(5, 6, { ...own(), hp: 1e6, maxHp: 1e6 }, NONE, 'wall'), foe]), 'attack', foe.id)).filter((t) => t > 0 && t <= 18);
  const beast = monster(5, 5, {}, attacks, 'm', { attackIntervalTicks: 3 });
  assert.equal(gap(quiet(beast)), 3);
  assert.equal(gap(swings(beast)), 4);
  const fencer = rival(5, 5, { ...own(), attackSpeed: 600 }, page(['always', ATTACK]));
  assert.ok(gap(swings(fencer)) > gap(quiet(fencer)), 'the player too');
});
test('inside: 25% less Cast Time Reduction', () => {
  const bolt = once('bolt', { type: 'magic_damage' }, { baseCastTicks: 10, cooldownTicks: 1 });
  const casts = (o) => { const result = fight([mage(5, 0, o), rival(5, 7, { ...readyAt(1, bolt), castTimeReduction: 400 }, page(['always', use('bolt')]))], { maxTicks: 12 }); const [c] = of(result, 'cast_start', 'r'); return c.payload.resolvesAtTick - c.tick; };
  assert.equal(casts(own()), 6);
  assert.equal(casts({}), 7);
});
test('inside: 25% less movement', () => {
  const steps = (o) => ticks(of(fight([mage(5, 0, o), monster(5, 9, walks(100), attacks)], { maxTicks: 14 }), 'move', 'm'));
  assert.deepEqual(steps(own()).slice(0, 2), [2, 4]);
  // 100 → 75 a tick: the first step takes 3 ticks and not 2.
  assert.equal(steps({})[0], 3);
});
test('inside: a monster running away has 25% less speed to do it', () => {
  const runs = [{ condition: { type: 'always' }, action: { type: 'flee', prepareTicks: 4 } }];
  const chance = (o) => of(fight([mage(5, 0, { ...walks(100), ...o }, STORM), monster(5, 7, walks(120), runs)], { maxTicks: 8 }), 'flee_success').concat(of(fight([mage(5, 0, { ...walks(100), ...o }, STORM), monster(5, 7, walks(120), runs)], { maxTicks: 8 }), 'flee_fail'))[0].payload.chancePercent;
  assert.equal(chance(own()), shared.calculateFleeChancePercent(120, 100, 5));
  assert.equal(chance({}), shared.calculateFleeChancePercent(90, 100, 5));
});
test('the slow comes the tick a foe steps in and is gone one tick after it steps out', () => {
  const result = fight([mage(5, 0), monster(5, 7), monster(5, 9, walks(200), attacks, 'walker')], { maxTicks: 30 });
  const moves = of(result, 'move', 'walker').map((e) => [e.tick, e.payload.to]);
  const inside = ([, p]) => Math.abs(p.row - 5) <= 1 && Math.abs(p.column - 7) <= 1;
  const entered = moves.find(inside)[0]; const left = moves.find(([tick, p]) => tick > entered && !inside([tick, p]))[0];
  assert.deepEqual(statusTicks(result, 'status_apply', 'walker'), [entered]);
  assert.deepEqual(statusTicks(result, 'status_expire', 'walker'), [left + 1]);
  assert.ok(ticks(blasts(result, 'walker')).every((t) => t >= entered && t <= left), 'and outside no blast lands');
  // Whoever stays has it from the first tick to the last.
  assert.deepEqual([statusTicks(result, 'status_apply', 'm'), statusTicks(result, 'status_expire', 'm')], [[0], [20]]);
});
test('a storm cut short lets go of its foes one tick later', () => {
  const hush = once('hush', { type: 'apply_status', status: 'silence', durationTicks: 4 });
  const result = fight([mage(5, 0), monster(5, 7, readyAt(5, hush), [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'hush' } }])]);
  assert.deepEqual(statusTicks(result, 'status_expire', 'm'), [6]);
  assert.deepEqual(ticks(blasts(result)), [2, 4], 'and no blast lands afterwards');
});
test('two storms on the same cells: both blast, the slow does not add up', () => {
  const steps = (casters) => ticks(of(fight([...casters, monster(5, 9, walks(100), attacks)], { maxTicks: 14 }), 'move', 'm'));
  const one = mage(5, 0); const two = mage(4, 0, {}, STORM, 'c2');
  assert.deepEqual(steps([one, two]), steps([one, mage(4, 0, own(), NONE, 'c2')]));
  const both = fight([one, two, monster(5, 7)]);
  assert.equal(blasts(both, 'm').length, 20);
  assert.equal(of(both, 'status_apply').length, 1);
  // The one that lasts longer keeps it on.
  const hush = once('hush', { type: 'apply_status', status: 'silence', durationTicks: 4 });
  const cut = fight([one, two, monster(5, 7, readyAt(5, hush), [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'hush' } }])]);
  assert.deepEqual([ends(cut, 'c').length + ends(cut, 'c2').length, statusTicks(cut, 'status_expire', 'm')], [2, [20]]);
});
test('its own side is not touched, and a frozen or unseen foe inside is still in it', () => {
  const ice = fight([mage(5, 0), mage(5, 6, own(), NONE, 'ally'), monster(5, 7, { statusEffects: [running('frost_heart')] })]);
  assert.equal(blasts(ice, 'ally').length + of(ice, 'status_apply').filter((e) => e.targetIds[0] === 'ally').length, 0);
  assert.equal(ice.actorsAfter.m.hp, 100000);
  assert.ok(blasts(ice, 'm').length === 10 && blasts(ice, 'm').every((e) => e.payload.immune === true && e.payload.damage === 0));
  const unseen = fight([mage(5, 0), monster(5, 7), rival(4, 7, { ...own(), statusEffects: [running('invisible', { sourceSkillId: 'shadow_step' })] })]);
  assert.equal(blasts(unseen, 'r').length, 10, 'an area hit does not need to see');
  assert.deepEqual(of(unseen, 'status_expire', 'r').filter((e) => e.payload.statusId === 'invisible').map((e) => [e.tick, e.payload.revealed]), [[2, true]]);
});

// ---- the caster --------------------------------------------------------------------
test('meanwhile the caster does nothing else, but its regeneration goes on', () => {
  const bolt = once('bolt', { type: 'magic_damage' }, { cooldownTicks: 1 });
  const lines = page([{ id: 'foe_in_range', params: { value: 6 } }, use('blizzard')], ['always', use('bolt')], ['always', drink('potion')], ['always', ATTACK]);
  const result = fight([{ ...mage(5, 0, { ...own(storm(), bolt), ...walks(200), basicAttackRange: 9, basicAttackDamageType: 'ranged', hp: 50000, hpRegenPerTenTicks: 5, spRegenPerTenTicks: 3 }, lines, 'c', { potion: 9 }) }, monster(5, 7)], { maxTicks: 40 });
  const busy = result.events.filter((e) => e.actorId === 'c' && e.tick > 0 && e.tick <= 20 && !['splash', 'channel_end', 'ground_end', 'status_apply'].includes(e.action));
  assert.deepEqual(busy.map((e) => [e.tick, e.action, e.payload.hpGain, e.payload.spGain]), [[19, 'regen', 5, 3]]);
  assert.equal(uses(result, 'bolt')[0].tick, 21, 'free on the next tick, as after any cast');
});
test('stun, silence, a push, a pull and death end it', () => {
  const by = (skill, o = {}, foe = {}) => fight([mage(5, 2, o), monster(5, 7, { ...readyAt(5, skill), ...foe }, [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: skill.id } }])]);
  assert.deepEqual(ends(by(once('s', { type: 'apply_status', status: 'stun', durationTicks: 4 }))), [[5, 'stun']]);
  assert.deepEqual(ends(by(once('s', { type: 'apply_status', status: 'silence', durationTicks: 4 }))), [[5, 'silence']]);
  assert.deepEqual(ends(by(once('s', { type: 'physical_push', damagePerRank: 1, targetDistance: 7 }))), [[5, 'displaced']]);
  const slain = by(once('s', { type: 'physical_damage' }), { hp: 5, maxHp: 5000 });
  assert.deepEqual(ends(slain), [[5, 'death']]);
  assert.deepEqual(ticks(blasts(slain)), [2, 4]);
  const drag = { id: 'drag', kind: 'passive', reaction: { trigger: 'basic_hit', chance: 1, cooldownTicks: 500, pull: true } };
  const pulled = fight([mage(5, 2), monster(5, 7, { ...own(drag), passiveSkills: ['drag'], basicAttackRange: 9, basicAttackDamageType: 'ranged' }, attacks, 'm', { attackIntervalTicks: 5 })]);
  const [pull] = of(pulled, 'move');
  assert.deepEqual([pull.payload.reason, ends(pulled)], ['pull', [[pull.tick, 'displaced']]]);
});
test('a rival\'s fire wall throws the caster back and ends the storm; its own side\'s wall does nothing to it', () => {
  // The same wall goes up over the caster at tick 5, from the side of a foe or of a friend.
  const wall = at(staff.fire_wall, 1, now);
  const under = (team) => fight([mage(5, 4), { ...rival(5, team === 'b' ? 5 : 3, readyAt(5, wall), page(['always', use('fire_wall')])), team }, monster(5, 7)]);
  const theirs = under('b');
  assert.ok(of(theirs, 'ground_start').find((e) => e.payload.skillId === 'fire_wall').payload.cells.some((c) => c.row === 5 && c.column === 4));
  assert.deepEqual(ends(theirs), [[5, 'displaced']]);
  const ours = under('a');
  assert.ok(of(ours, 'ground_start').find((e) => e.payload.skillId === 'fire_wall').payload.cells.some((c) => c.row === 5 && c.column === 4));
  assert.deepEqual(ends(ours), [[20, 'done']]);
});
test('a push that moves nobody, a slow and a plain blow do not end it', () => {
  const hold = (skill, o = {}, column = 2) => fight([mage(5, column, o), monster(5, 7, readyAt(5, skill), [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: skill.id } }])]);
  assert.deepEqual(ends(hold(once('s', { type: 'physical_push', damagePerRank: 1, targetDistance: 9 }), {}, 0)), [[20, 'done']]);
  assert.deepEqual(ends(hold(once('s', { type: 'physical_damage', applyStatus: 'slow' }))), [[20, 'done']]);
  assert.deepEqual(ends(hold(once('s', { type: 'physical_damage', applyStatus: 'disarm' }))), [[20, 'done']]);
});
test('reflected damage that kills the caster stops the storm in the middle of a blast', () => {
  const mirror = { statusEffects: [running('magic_reflection', { reflectPercent: 100 })] };
  const result = fight([mage(5, 0, { hp: 60 }), monster(4, 7, mirror, NONE, 'a1'), monster(5, 7, mirror, NONE, 'b1')]);
  assert.deepEqual([ends(result), blasts(result).length], [[[2, 'death']], 1]);
});
test('it goes on after its first target dies while another foe lives, even an empty storm', () => {
  const near2 = fight([mage(5, 0), monster(5, 7, { hp: 1 }), monster(4, 7, {}, NONE, 'm2')]);
  assert.deepEqual([ticks(blasts(near2, 'm')), ticks(blasts(near2, 'm2')), ends(near2)], [[2], evens(20), [[20, 'done']]]);
  const alone = fight([mage(5, 0), monster(5, 5, { hp: 1 }), monster(5, 9, {}, NONE, 'm2')]);
  assert.deepEqual([blasts(alone).length, ends(alone)], [1, [[20, 'done']]]);
});
test('the last foe down: the storm ends with the fight', () => {
  const result = fight([mage(5, 0), monster(5, 7, { hp: 50 })]);
  assert.equal(result.outcome, 'win');
  assert.deepEqual([ends(result), result.durationTicks, of(result, 'ground_end').length], [[[2, 'done']], 3, 1]);
  assert.equal(result.events.at(-1).tick, 2);
});

// ---- Gambit --------------------------------------------------------------------------
test('no Gambit line is read while the storm runs: a line above waits for its end, then the page is read from the top', () => {
  const kit = own(storm(), at(staff.blink, 1), at(staff.fire_ball, 1, now), at(staff.frost_heart, 1), at(shadowStep, 1));
  // Each line above is out of the question when the storm starts and within its rights from tick 6 on, half-way through.
  const cases = {
    blink: [[hpBelow(30), use('blink')], (r) => uses(r, 'blink')],
    'Frost Heart': [[hpBelow(30), use('frost_heart')], (r) => uses(r, 'frost_heart')],
    'Shadow Step': [[hpBelow(30), use('shadow_step')], (r) => uses(r, 'shadow_step')],
    potion: [[hpBelow(50), drink('potion')], (r) => of(r, 'use_item', 'c')],
    'Fire Ball': [['foe_nearest', use('fire_ball')], (r) => uses(r, 'fire_ball')],
    attack: [['always', ATTACK], (r) => of(r, 'attack', 'c')],
  };
  const blow = once('blow', { type: 'physical_damage', atkMultiplier: 1 });
  for (const [name, [above, acts]] of Object.entries(cases)) {
    // The mage loses 80 of its 100 HP at tick 5; Fire Ball comes out of its cooldown there; the attack line is always willing.
    const result = fight([mage(5, 4, { ...kit, hp: 100, maxHp: 100, cooldowns: { 'skill:fire_ball': 6 } }, page(above, ['always', use('blizzard')]), 'c', { potion: 1 }),
      monster(5, 5, { ...readyAt(5, blow), atk: 80 }, [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'blow' } }]), monster(4, 9, {}, NONE, 'm2')], { maxTicks: 30 });
    assert.deepEqual([ends(result), ticks(blasts(result, 'm'))], [[[20, 'done']], evens(20)], name);
    const first = acts(result)[0];
    assert.ok(first && first.tick > 20, `${name} waits: ${first?.tick}`);
    if (name !== 'attack') assert.equal(first.tick, 21, `${name} is the first thing after it`);
    assert.ok(result.events.filter((e) => e.actorId === 'c' && e.tick > 0 && e.tick <= 20).every((e) => !['attack', 'use_skill', 'use_item', 'move', 'cast_start'].includes(e.action)), name);
  }
});
test('an SP potion line above, made true by paying the storm, waits for its end', () => {
  const tonic = { id: 'tonic', type: 'consumable', alchemyCategory: 'tonics', cooldownInSeconds: 1, effect: { type: 'heal_sp', amount: 100 } };
  const thirsty = { id: 'self_sp', params: { comparator: 'lt', unit: 'percent', value: 60 } };
  const whole = input([mage(5, 0, {}, page([thirsty, drink('tonic')], ['always', use('blizzard')]), 'c', { tonic: 5 }), monster(5, 7)], { maxTicks: 25 });
  const result = simulateBattleV2({ ...whole, definitions: { ...whole.definitions, items: { ...items, tonic } } });
  assert.deepEqual([ends(result), blasts(result).length, of(result, 'use_item')[0].tick], [[[20, 'done']], 10, 21]);
});
test('with the foe beside the caster and an attack line above, the storm still starts', () => {
  const result = fight([mage(5, 4, {}, page(['always', ATTACK], ['always', use('blizzard')])), monster(5, 5)], { maxTicks: 40 });
  assert.deepEqual([ends(result), blasts(result).length], [[[20, 'done']], 10]);
  assert.ok(of(result, 'attack', 'c')[0].tick > 20);
});
test('the line id is on the skill and on the start of its storm', () => {
  const result = fight([mage(5, 0), monster(5, 7)]);
  assert.deepEqual([uses(result, 'blizzard')[0].payload.gambitLineId, of(result, 'channel_start')[0].payload.gambitLineId], ['l0', 'l0']);
  assert.ok(blasts(result).every((e) => !('gambitLineId' in e.payload)));
});
test('"foe is casting" sees a channel: monsters and other players can answer it', () => {
  const hush = once('hush', { type: 'apply_status', status: 'silence', durationTicks: 4 });
  const answer = [{ condition: { type: 'foe_casting' }, action: { type: 'use_skill', skillId: 'hush' } }];
  for (const rules of [{}, { tournamentRulesVersion: 2 }]) {
    const foe = rules.tournamentRulesVersion ? rival(5, 7, readyAt(6, hush), page([{ id: 'foe_casting' }, use('hush')])) : monster(5, 7, readyAt(6, hush), answer);
    const result = fight([mage(5, 0), foe], rules);
    assert.deepEqual(ends(result), [[6, 'silence']]);
    assert.equal(uses(result, 'hush').length, 1);
  }
  const idle = fight([mage(5, 0, own(), NONE), monster(5, 7, own(hush), answer)]);
  assert.equal(uses(idle, 'hush').length, 0);
});
test('a target that vanishes does not take the storm with it', () => {
  const result = fight([mage(5, 0), rival(5, 7, readyAt(3, at(shadowStep, 1)), page(['always', use('shadow_step')]))]);
  assert.deepEqual(ends(result), [[20, 'done']]);
});

// ---- any owner, any battle ----------------------------------------------------------
test('a monster can channel too, after its cast', () => {
  const lines = [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'blizzard' } }];
  const result = fight([mage(5, 0, own(), NONE), monster(5, 7, own(storm(1, { baseCastTicks: 4 })), lines)], { maxTicks: 40 });
  assert.deepEqual([of(result, 'cast_start', 'm')[0].tick, of(result, 'channel_start', 'm')[0].tick, ticks(blasts(result, 'c'))], [0, 4, evens(20).map((t) => t + 4)]);
  assert.deepEqual(ends(result, 'm'), [[24, 'done']]);
});
test('a pushed bomb victim lets go, and the tournament keeps every rule', () => {
  const result = fight([mage(5, 0, { sp: 1e5, maxSp: 1e5, hp: 1e7, maxHp: 1e7 }), rival(5, 7, { hp: 1e7, maxHp: 1e7, ...own() })], { tournamentRulesVersion: 2, maxTicks: 1500 });
  const displaced = ends(result).filter(([, cause]) => cause === 'displaced');
  for (const [tick] of displaced) assert.ok(of(result, 'move', 'c').some((e) => e.tick === tick && e.payload.reason === 'push'));
  assert.ok(displaced.length > 0);
});
test('the storm fills the movement gauge as a cast does: the first step comes as soon after either', () => {
  const long = once('long', { type: 'apply_status', status: 'slow', durationTicks: 500 }, { baseCastTicks: 20 });
  const firstStep = (skill) => { const result = fight([mage(5, 0, { ...own(skill), ...walks(50) }, page(['always', use(skill.id)], ['always', ATTACK])), monster(5, 7)], { maxTicks: 40 }); return of(result, 'move', 'c')[0].tick; };
  assert.equal(firstStep(storm()), 21);
  assert.equal(firstStep(long), 21);
});
test('leaving in the middle: the cost stays, the slow of a storm is not carried out of it', () => {
  const lines = [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'blizzard' } }];
  const whole = input([mage(5, 0), monster(5, 7, own(storm()), lines)]);
  const full = simulateBattleV2(whole); const left = replayBattleV2(whole, 7);
  assert.deepEqual(left.events, full.events.filter((e) => e.tick <= 7), 'a prefix of the same fight');
  assert.deepEqual(ends(left), []);
  assert.deepEqual([left.actorsAfter.c.sp, left.actorsAfter.c.cooldowns['skill:blizzard']], [500, 114]);
  assert.ok(left.actorsAfter.c.statusEffects.some((s) => s.type === 'blizzard'));
  assert.deepEqual(persistStatusEffectsAtCheckpoint([...left.actorsAfter.c.statusEffects, running('slow')], 7, 0).map((s) => s.type), ['slow']);
});
test('same input, same fight', () => {
  const whole = input([mage(5, 0, { ...own(storm(4)), matk: 360 }), monster(5, 7, walks(90), attacks), monster(4, 9, walks(110), attacks, 'm2')], { maxTicks: 60 });
  assert.deepEqual(simulateBattleV2(whole), simulateBattleV2(JSON.parse(JSON.stringify(whole))));
});
test('one action for the Mastery, not ten', () => {
  const whole = input([mage(5, 0), monster(5, 7)]);
  const awards = calculateGroupMasteryXpAwards(whole, simulateBattleV2(whole), { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 });
  assert.deepEqual(awards.c, { staff: 2 });
});

// ---- what it is worth ---------------------------------------------------------------
test('rank 4 at MATK 360 against Fire Ball rank 5, damage per SP', () => {
  /** Mean damage per SP over some seeds; the storm is stopped after `stop` ticks. */
  const seeds = Array.from({ length: 40 }, (_, i) => `v${i}`);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const dealt = (result) => result.events.filter((e) => e.actorId === 'c' && ['use_skill', 'splash'].includes(e.action)).reduce((sum, e) => sum + e.payload.damage, 0);
  const ball = mean(seeds.map((seed) => { const r = fight([mage(5, 0, { ...own(at(staff.fire_ball, 5, now)), matk: 360 }, page(['always', use('fire_ball')])), monster(5, 7)], { seed, maxTicks: 1 }); return dealt(r) / uses(r, 'fire_ball')[0].payload.spSpent; }));
  const blizzard = (foes, stop) => mean(seeds.map((seed) => { const r = fight([mage(5, 0, { ...own(storm(4)), matk: 360 }), ...foes], { seed, maxTicks: stop + 1 }); return dealt(r) / uses(r, 'blizzard')[0].payload.spSpent; })) / ball;
  const one = [monster(5, 7)], two = [...one, monster(4, 7, {}, NONE, 'm2')];
  const value = { one4: blizzard(one, 8), two5: blizzard(two, 10), two4: blizzard(two, 8) };
  console.log('  value', JSON.stringify(value));
  assert.ok(Math.abs(value.one4 - 0.40) < 0.01, `1 target 4 s: ${value.one4}`);
  assert.ok(Math.abs(value.two5 - 1) < 0.02, `2 targets 5 s: ${value.two5}`);
  assert.ok(value.two4 < 0.9, `2 targets 4 s: ${value.two4}`);
});

let failed = 0;
for (const [name, fn] of tests) { try { fn(); console.log(`ok - ${name}`); } catch (error) { failed++; console.log(`FAIL - ${name}\n    ${String(error.message).split('\n').slice(0, 12).join('\n    ')}`); } }
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exitCode = failed ? 1 : 0;
