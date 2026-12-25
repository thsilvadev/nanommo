// Direct-execution Node test: `node apps/api/test/shadow-step.test.js` (after building shared).
// Shadow Step: out of sight, out of the fight, back with a sure critical. Reveal: the Aramaian Warden's answer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { simulateBattleV2, replayBattleV2, simulateBattleV2Solo, BattleEngine } = shared;
const { selectGroupGambit } = require(path.join(root, 'packages/shared/dist/battle-engine/targeting'));
const { createActorStates } = require(path.join(root, 'packages/shared/dist/battle-engine/actors'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const catalogSkills = Object.fromEntries(trees.monsterSkills.map((skill) => [skill.id, skill]));
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((monster) => [monster.id, monster]));
const STEP = 'shadow_step', KEY = `skill:${STEP}`, RAGE = 'monster_skill_rage', REVEAL = 'monster_skill_reveal';
const step = trees.trees.dagger.find((skill) => skill.id === STEP);

// ---- fixtures ---------------------------------------------------------------------
const ranked = (rank) => ({ ...shared.resolveRankScaledSkill(step, rank), masteryRank: rank });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 100, maxSp: 100, atk: 20, matk: 20, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const walks = (speed = 100) => ({ moveSpeed: speed, moveSpeedBase: speed, canMove: true });
const page = (...lines) => ({ lines: lines.map(([condition, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [typeof condition === 'string' ? { id: condition } : condition], action })) });
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const drink = (itemId, target = 'self') => ({ id: 'use_item', params: { itemId, target } });
const ATTACK = { id: 'attack' };
/** Vanishes once a foe is after it. */
const stepWhenHunted = page(['foe_targeting_self', use(STEP)], ['always', ATTACK]);
const stepAndAttack = page(['always', use(STEP)], ['always', ATTACK]);
const hero = (column, o = {}, gambits = stepAndAttack, id = 'c', row = 5, inventory = {}) => ({ id, kind: 'character', team: 'a', position: { row, column }, snapshot: stats({ ...own(ranked(1)), ...o }), gambits, inventory });
const idle = (column, o = {}, id = 'd', row = 5) => hero(column, o, { lines: [] }, id, row);
const rival = (column, o = {}, gambits = page(['always', ATTACK]), id = 'r', row = 5) => ({ ...hero(column, o, gambits, id, row), team: 'b' });
const monsterAttack = [{ condition: { type: 'always' }, action: { type: 'attack' } }];
const monster = (column, o = {}, gambits = monsterAttack, id = 'm', row = 5, definitionId = 'mon_slime') => ({
  id, definitionId, kind: 'monster', team: 'b', position: { row, column }, gambits, inventory: {}, attackIntervalTicks: 2, snapshot: stats(o),
});
const species = (definitionId, column, o = {}, id = 'm', row = 5) => monster(column, { sp: monsters[definitionId].maxSp, maxSp: monsters[definitionId].maxSp, ...o }, monsters[definitionId].gambit, id, row, definitionId);
const items = { potion: { id: 'potion', type: 'consumable', alchemyCategory: 'potions', cooldownInSeconds: 1, effect: { type: 'heal_hp', amount: 50 } } };
const input = (actors, { seed = 's', maxTicks = 40, extraSkills = {}, statusDefs = statuses, ...rest } = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { items, skills: { ...catalogSkills, ...extraSkills }, statuses: statusDefs }, actors, ...rest,
});
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, skillId, actorId = null) => of(result, 'use_skill', actorId).filter((e) => e.payload.skillId === skillId);
const casts = (result, skillId) => of(result, 'cast_start').filter((e) => e.payload.skillId === skillId);
const ended = (result, statusId = 'invisible') => of(result, 'status_expire').filter((e) => e.payload.statusId === statusId);
const applied = (result, statusId, on = null) => of(result, 'status_apply').filter((e) => e.payload.statusId === statusId && (!on || e.targetIds[0] === on));
const running = (type, o = {}) => ({ type, appliedAtTick: 0, expiresAtTick: 1000, ...o });
const hidden = (ticks = 1000) => running('invisible', { expiresAtTick: ticks, sourceSkillId: STEP });
const distance = (a, b) => Math.max(Math.abs(a.row - b.row), Math.abs(a.column - b.column));
/** Ground Slam without its long cast: an area blow around the caster. */
const slam = { id: 'slam', target: 'foe', spCost: 0, cooldownTicks: 1000, baseCastTicks: 0, damageType: 'physical', effect: { dmgMult: 1, areaRadius: 1 } };
const bolt = (ticks = 8, o = {}) => ({ id: 'bolt', target: 'foe', spCost: 10, cooldownTicks: 20, baseCastTicks: ticks, ranged: true, maxRange: 9, damageType: 'magical', effect: { type: 'magic_damage' }, ...o });
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- the skill --------------------------------------------------------------------
test('catalogue: ranks, costs, flags and texts', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((rank) => ranked(rank).spCost), [20, 25, 30, 35, 40]);
  assert.deepEqual(step.effect, { type: 'self_status_buff', applyStatus: 'invisible', statusDurationTicksByRank: [6, 12, 18, 24, 30], cooldownFromEnd: true });
  assert.equal(statuses.invisible.untargetable, true);
  assert.deepEqual(statuses.invisible.blocksActions, ['attack', 'use_skill']);
  assert.deepEqual([statuses.ambush.nextBasicAttackCrit, statuses.ambush.statusDurationTicks], [true, 10]);
  for (const id of ['invisible', 'ambush']) {
    assert.ok(statuses[id].description && statuses[id].locales['pt-BR'].description, id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/status/${id}.svg`)), `${id} icon`);
  }
  assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/skill-icons/${REVEAL}.svg`)));
  const catalog = read('gambit_catalog.json');
  const values = (id) => [...(catalog.conditions ?? Object.values(catalog).flat())].flatMap((group) => [group, ...(group.conditions ?? [])]).find((c) => c.id === id).params[0].values;
  for (const id of ['self_has_status', 'self_missing_status', 'ally_has_status', 'ally_missing_status']) assert.ok(values(id).includes('invisible') && values(id).includes('ambush'), id);
  // A foe nobody sees meets no condition: the choice would never fire.
  for (const id of ['foe_has_status', 'foe_missing_status']) assert.ok(!values(id).includes('invisible') && values(id).includes('ambush'), id);
});

test('lasts 6/12/18/24/30 ticks, costs its SP, and recharges for 120 ticks counted from its end', () => {
  [6, 12, 18, 24, 30].forEach((ticks, i) => {
    const result = fight([hero(4, own(ranked(i + 1))), monster(9)], { maxTicks: 2 * (ticks + 120) + 10 });
    const [first, second] = uses(result, STEP);
    assert.equal(first.payload.spSpent, 20 + 5 * i);
    assert.equal(ended(result)[0].tick - first.tick, ticks, `rank ${i + 1}`);
    assert.equal(second.tick - ended(result)[0].tick, 120, 'usable again 120 ticks after it ended');
    assert.equal(first.payload.cooldown.durationTicks, ticks + 120, 'the timer on screen counts both');
    assert.deepEqual(ended(result)[0].payload.cooldown, { key: KEY, durationTicks: 120 });
  });
});

test('ended early, the recharge starts there', () => {
  const caster = hero(4, own(ranked(5)));
  const result = fight([caster, idle(6), monster(5, own(slam), [{ condition: { type: 'foe_has_status', status: 'silence' }, action: { type: 'use_skill', skillId: 'slam' } }]), idle(6, { statusEffects: [running('silence')] }, 'e', 4)], { extraSkills: { slam }, maxTicks: 200 });
  const [end] = ended(result);
  assert.equal(end.payload.revealed, true);
  const again = uses(result, STEP)[1];
  assert.equal(again.tick - end.tick, 120);
});

test('no attack and no skill while invisible; potions work and do not end it', () => {
  const strike = { id: 'strike', target: 'foe', spCost: 0, cooldownTicks: 0, baseCastTicks: 0, ranged: true, maxRange: 9, damageType: 'physical', effect: { type: 'physical_damage' } };
  const lines = page(['always', use(STEP)], ['always', use('strike')], ['self_cannot_attack', drink('potion')], ['always', ATTACK]);
  const result = fight([hero(4, { ...own(ranked(5), strike), hp: 500 }, lines, 'c', 5, { potion: 50 }), monster(5)], { maxTicks: 40 });
  const from = uses(result, STEP)[0].tick, to = ended(result)[0].tick;
  assert.equal(to - from, 30);
  const during = result.events.filter((e) => e.actorId === 'c' && e.tick > from && e.tick < to);
  assert.ok(during.every((e) => ['move', 'target', 'use_item'].includes(e.action)), 'no attack, no skill');
  assert.ok(during.filter((e) => e.action === 'use_item').length >= 5, '"cannot attack" is true while invisible, and the potion line fires');
  assert.ok(result.events.some((e) => e.actorId === 'c' && e.tick >= to && ['attack', 'use_skill'].includes(e.action)), 'back in the fight afterwards');
});

test('walks away from the foes until an edge, at its own speed', () => {
  const result = fight([hero(4, { ...own(ranked(5)), ...walks() }), monster(5)], { maxTicks: 29 });
  const steps = of(result, 'move', 'c').filter((e) => e.payload.reason === 'retreat');
  assert.deepEqual(steps.map((e) => e.payload.to), [3, 2, 1, 0].map((column) => ({ row: 5, column })), 'straight away, then it stays at the edge');
  assert.ok(steps.slice(1).every((e, i) => e.tick - steps[i].tick === 2), '100 of speed: a cell every 2 ticks');
  const slowed = fight([hero(4, { ...own(ranked(5)), ...walks(), statusEffects: [running('slow')] }), monster(5)], { maxTicks: 29 });
  const pace = of(slowed, 'move', 'c'); assert.equal(pace[2].tick - pace[1].tick, 4, 'a slow counts');
  // Vanishing at the edge with the foe right there: along the edge, out of its reach.
  const cornered = fight([hero(0, { ...own(ranked(5)), ...walks() }), monster(1)], { maxTicks: 29 });
  assert.equal(cornered.actorsAfter.c.position.column, 0);
  assert.equal(distance(cornered.actorsAfter.c.position, { row: 5, column: 1 }), 2);
  const rooted = fight([hero(4, own(ranked(5))), monster(5)], { maxTicks: 29 });
  assert.equal(of(rooted, 'move').length, 0, 'whoever cannot move stays');
});

// ---- foes -------------------------------------------------------------------------
test('alone: the monster stands still, and it is neither a stalemate nor a defeat', () => {
  const result = fight([hero(4, { ...own(ranked(5)), ...walks() }, stepWhenHunted), monster(5, walks())], { maxTicks: 60 });
  const from = uses(result, STEP)[0].tick, to = ended(result)[0].tick;
  assert.deepEqual(result.events.filter((e) => e.actorId === 'm' && e.tick > from && e.tick < to), [], 'it neither moves nor attacks');
  assert.equal(of(result, 'target_lost', 'm').length, 1);
  assert.equal(result.events.find((e) => e.tick === from + 1)?.actorStates.m.targetId, undefined);
  assert.ok(of(result, 'attack', 'm').some((e) => e.tick > to), 'it comes back for the hero');
  assert.equal(result.termination, 'limit', 'the fight goes on to the end of the test');
  // Hidden from the first tick, with only attack lines around.
  const start = fight([hero(4, { statusEffects: [hidden(20)] }, page(['always', ATTACK])), monster(5)], { maxTicks: 60 });
  assert.equal(start.termination, 'limit');
  assert.ok(of(start, 'attack', 'c')[0].tick >= 20);
});

test('in a party: it turns to someone else; with everyone hidden, the main monster and the raider wait', () => {
  const party = fight([hero(4), idle(5, {}, 'd', 6), monster(5)], { maxTicks: 6 });
  const from = uses(party, STEP)[0].tick;
  assert.ok(of(party, 'attack', 'm').filter((e) => e.tick >= from).every((e) => e.targetIds[0] === 'd'));
  assert.ok(of(party, 'attack', 'm').length > 0);
  const gone = [hidden(20)];
  const all = fight([idle(4, { statusEffects: gone }, 'c'), idle(4, { statusEffects: gone }, 'd', 6), monster(5), { ...monster(5, {}, monsterAttack, 'm2', 6), encounterRole: 'raid' }], { maxTicks: 40 });
  assert.ok(of(all, 'attack').every((e) => e.tick >= 20));
  assert.deepEqual(new Set(of(all, 'attack').map((e) => e.actorId)), new Set(['m', 'm2']), 'both resume when they are seen');
  assert.equal(all.termination, 'limit');
  // A KO partner does not make the hidden one a defeat either.
  const last = fight([idle(4, { statusEffects: gone }, 'c'), idle(4, { hp: 0 }, 'd', 6), monster(5)], { maxTicks: 15 });
  assert.equal(last.termination, 'limit');
});

test('the visible ally falls while the other is hidden: the fight goes on, the monster waits and then resumes', () => {
  const result = fight([idle(4, { statusEffects: [hidden(30)] }, 'c'), idle(5, { hp: 60 }, 'd', 6), monster(5)], { maxTicks: 60 });
  const [fall] = of(result, 'ko', 'd');
  assert.ok(fall && fall.tick > 0 && fall.tick < 25, `the ally falls mid-fight (tick ${fall?.tick})`);
  assert.deepEqual(result.events.filter((e) => e.actorId === 'm' && e.tick > fall.tick && e.tick < 30), [], 'nobody left to see: it waits');
  const resumed = of(result, 'attack', 'm').filter((e) => e.tick > fall.tick);
  assert.ok(resumed.length > 0 && resumed.every((e) => e.tick >= 30 && e.targetIds[0] === 'c'), 'it turns to the one who is back');
  assert.equal(result.termination, 'limit', 'neither a defeat nor a stalemate');
  const early = replayBattleV2(input([idle(4, { statusEffects: [hidden(30)] }, 'c'), idle(5, { hp: 60 }, 'd', 6), monster(5)], { maxTicks: 60 }), fall.tick + 2);
  assert.notEqual(early.actorsAfter.m.targetId, 'c', 'what a party flee reads: the monster has no living target');
});

test('a cast already aimed at it fizzles, even one that would land after it is back, and nothing is spent', () => {
  const late = page([{ id: 'foe_casting' }, use(STEP)], ['always', ATTACK]);
  const caster = [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'bolt' } }];
  const result = fight([hero(4, {}, late), monster(5, own(bolt(12)), caster)], { extraSkills: { bolt: bolt(12) }, maxTicks: 12 });
  assert.equal(of(result, 'cast_fizzle', 'm').length, 1);
  assert.equal(of(result, 'cast_fizzle', 'm')[0].tick, uses(result, STEP)[0].tick);
  assert.equal(uses(result, 'bolt').length, 0);
  assert.equal(result.actorsAfter.m.sp, 100);
  // In a party the cast is lost, and the next one goes to somebody else.
  const party = fight([hero(4, {}, late), idle(4, {}, 'd', 6), monster(5, own(bolt(4)), caster)], { extraSkills: { bolt: bolt(4) }, maxTicks: 12 });
  assert.equal(uses(party, 'bolt')[0].targetIds[0], 'd');
  // A cast aimed at someone else goes on.
  const other = fight([hero(9, {}, late), idle(4, {}, 'd', 5), monster(5, own(bolt(4)), caster)], { extraSkills: { bolt: bolt(4) }, maxTicks: 6 });
  assert.equal(of(other, 'cast_fizzle').length, 0);
});

test('damage over time ticks without revealing; area damage hits and reveals', () => {
  const venom = [running('poison', { damagePerTick: 40, damageIntervalTicks: 5, nextDamageAtTick: 5, damageType: 'magic' })];
  const poisoned = fight([hero(4, { ...own(ranked(5)), statusEffects: venom }), monster(9)], { maxTicks: 40 });
  const to = ended(poisoned)[0].tick;
  assert.ok(of(poisoned, 'status_tick').filter((e) => e.tick < to).length >= 5);
  assert.equal(ended(poisoned)[0].payload.revealed, undefined, 'it lasted its time');

  const area = fight([hero(4, { statusEffects: [hidden()] }, { lines: [] }), idle(6), monster(5, own(slam), [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'slam' } }])], { extraSkills: { slam }, maxTicks: 3 });
  assert.equal(uses(area, 'slam')[0].targetIds[0], 'd', 'aimed at the one it sees');
  const [splash] = of(area, 'splash');
  assert.deepEqual([splash.targetIds[0], splash.payload.damage > 0], ['c', true]);
  assert.deepEqual([ended(area).length, ended(area)[0].payload.revealed], [1, true]);
  // Out of its area: neither hit nor revealed.
  const away = fight([hero(2, { statusEffects: [hidden()] }, { lines: [] }), idle(6), monster(5, own(slam), [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'slam' } }])], { extraSkills: { slam }, maxTicks: 3 });
  assert.equal(ended(away).length, 0);
});

test('killed while invisible: the body shows, no ambush is left, and a revive brings it back visible', () => {
  const tea = { id: 'tea', type: 'consumable', effect: { type: 'revive_ally', hpPercent: 50, spPercent: 0 } };
  const venom = running('poison', { damagePerTick: 40, damageIntervalTicks: 5, nextDamageAtTick: 5, damageType: 'pure' });
  const medic = hero(0, {}, page([{ id: 'ally_has_status', params: { status: 'ko' } }, drink('tea', 'ally')]), 'd', 6, { tea: 1 });
  const base = input([hero(4, { hp: 30, statusEffects: [venom, hidden()] }, { lines: [] }), medic, monster(9)], { maxTicks: 9 });
  const result = simulateBattleV2({ ...base, definitions: { ...base.definitions, items: { tea } } });
  assert.equal(of(result, 'ko', 'c').length, 1);
  assert.equal(applied(result, 'ambush').length, 0);
  assert.equal(of(result, 'revive').length, 1);
  assert.ok(!result.actorsAfter.c.statusEffects.some((s) => s.type === 'invisible'));
  assert.ok(result.actorsAfter.c.cooldowns[KEY] > 100, 'its recharge started when it fell');
});

// ---- ambush -----------------------------------------------------------------------
test('on leaving, the first basic attack that lands within 10 ticks is critical, only one', () => {
  const result = fight([hero(4), monster(5)], { maxTicks: 30 });
  const to = ended(result)[0].tick;
  assert.deepEqual(applied(result, 'ambush').map((e) => e.tick), [to]);
  const after = of(result, 'attack', 'c').filter((e) => e.tick >= to);
  assert.equal(after[0].tick, to, 'the blow was held ready');
  assert.deepEqual(after.map((e) => e.payload.crit), after.map((_, i) => i === 0), 'critChance is 0: only the ambush');
  assert.ok(after.length > 2);
  assert.equal(ended(result, 'ambush')[0].tick, to, 'spent');
  // It walked away meanwhile: the blow stays ready on the way back, however slow the weapon.
  const back = fight([hero(4, { ...own(ranked(2)), ...walks(), attackSpeed: 200 }), monster(5, walks())], { maxTicks: 30 });
  const [blow] = of(back, 'attack', 'c').filter((e) => e.tick >= ended(back)[0].tick);
  assert.ok(back.events.some((e) => e.action === 'move' && e.payload.reason === 'retreat') && blow.payload.crit);
  assert.ok(blow.tick - ended(back)[0].tick <= 4, `lands as soon as they meet (${blow.tick - ended(back)[0].tick} ticks)`);
  // Nothing in reach: it lapses after 10 ticks.
  const alone = fight([hero(0), monster(9)], { maxTicks: 30 });
  assert.equal(ended(alone, 'ambush')[0].tick - ended(alone)[0].tick, 10);
  // A miss does not spend it.
  let missedFirst = 0;
  for (let seed = 0; seed < 40; seed++) {
    const run = fight([hero(4, { accuracy: 50, statusEffects: [running('ambush')] }, page(['always', ATTACK])), monster(5, { evasion: 100 })], { seed: `miss:${seed}`, maxTicks: 40 });
    const swings = of(run, 'attack', 'c');
    if (!swings[0].payload.hit) missedFirst++;
    const hits = swings.filter((e) => e.payload.hit);
    if (hits.length) assert.deepEqual(hits.map((e) => e.payload.crit), hits.map((_, i) => i === 0));
  }
  assert.ok(missedFirst > 5, `some first blows miss (${missedFirst})`);
});

// ---- Brute and Warden -------------------------------------------------------------
test('the Rootbound Brute loses its target and rages', () => {
  const result = fight([hero(4, own(ranked(5))), species('mon_rootboundbrute', 5)], { maxTicks: 20 });
  assert.equal(uses(result, RAGE).length, 1);
  assert.ok(uses(result, RAGE)[0].tick > uses(result, STEP)[0].tick);
  assert.equal(uses(fight([hero(4, {}, page(['always', ATTACK])), species('mon_rootboundbrute', 5)]), RAGE).length, 0);
});

test('only the Aramaian Warden has Reveal: it finds who is within 1 cell, nobody farther away', () => {
  assert.deepEqual(Object.values(monsters).filter((m) => JSON.stringify(m).includes(REVEAL)).map((m) => m.id), ['mon_aramaianwarden']);
  const skill = catalogSkills[REVEAL];
  assert.deepEqual([skill.spCost, skill.baseCastTicks, skill.cooldownTicks, skill.effect], [20, 2, 20, { type: 'reveal', radius: 1 }]);
  assert.ok(skill.description && skill.descriptionPt);
  const warden = (heroAt, o = {}, row = 5) => fight([hero(heroAt, { ...own(ranked(5)), ...o }, stepAndAttack, 'c', row), species('mon_aramaianwarden', 5)], { maxTicks: 28 });
  for (const row of [4, 5, 6]) {
    const near = warden(4, {}, row);
    const [cast] = casts(near, REVEAL), [use1] = uses(near, REVEAL);
    assert.equal(use1.tick - cast.tick, 2);
    assert.equal(use1.payload.spSpent, 20);
    assert.deepEqual([ended(near)[0].tick, ended(near)[0].payload.revealed], [use1.tick, true]);
    assert.ok(of(near, 'attack', 'm').some((e) => e.tick > use1.tick), 'and it goes on hitting');
  }
  const far = warden(3);
  assert.deepEqual(uses(far, REVEAL).map((e, i, all) => (i ? e.tick - all[i - 1].tick >= 20 : true)), uses(far, REVEAL).map(() => true));
  assert.ok(uses(far, REVEAL).length >= 1, 'it tries');
  assert.equal(ended(far).length, 0, 'two cells away nobody is found');
  assert.equal(casts(fight([hero(4, {}, page(['always', ATTACK])), species('mon_aramaianwarden', 5)]), REVEAL).length, 0, 'with someone to hit it just attacks');
  // Everyone within reach is found, not only one.
  const two = fight([idle(4, { statusEffects: [hidden()] }, 'c'), idle(5, { statusEffects: [hidden()] }, 'd', 6), idle(8, { statusEffects: [hidden()] }, 'e', 5), species('mon_aramaianwarden', 5)], { maxTicks: 5 });
  assert.deepEqual(ended(two).map((e) => e.actorId).sort(), ['c', 'd']);
});

// ---- other monsters' moves ----------------------------------------------------------
test('a monster can prepare and make its escape while the only player is invisible', () => {
  const runner = [{ condition: { type: 'self_hp', comparator: 'lt', unit: 'percent', value: 50 }, action: { type: 'flee', prepareTicks: 16 } }, ...monsterAttack];
  const outcome = (o) => fight([hero(4, { statusEffects: o }, { lines: [] }), monster(5, { hp: 100, maxHp: 1000, ...walks(200) }, runner)], { maxTicks: 30 });
  const seen = outcome([]), unseen = outcome([hidden()]);
  assert.equal(of(unseen, 'flee_start').length, 1);
  const verdict = (r) => r.events.filter((e) => ['flee_success', 'flee_fail'].includes(e.action)).map((e) => [e.tick, e.action, e.payload.chancePercent]);
  assert.equal(verdict(unseen).length, 1);
  assert.deepEqual(verdict(unseen), verdict(seen), 'the same speed contest: the player is there, only unseen');
});

test('reactions: an area blow triggers none; Silk Snare does not pull someone invisible', () => {
  const SNARE = 'monster_skill_silk_snare';
  const sure = { ...catalogSkills[SNARE], reaction: { ...catalogSkills[SNARE].reaction, chance: 1 } };
  const spider = (o = {}) => monster(7, { passiveSkills: [SNARE], ...o }, [], 'm', 5, 'mon_giantspider');
  const bow = { basicAttackDamageType: 'ranged', basicAttackRange: 9, combatStyle: 'ranged' };
  const pulls = (r) => of(r, 'move').filter((e) => e.payload.reason === 'pull').length;
  // The catalogue's invisibility stops the attack itself, so the guard is seen with a status that only hides.
  const veil = { ...statuses, veil: { id: 'veil', name: 'Veil', stackable: false, statusDurationTicks: 10, untargetable: true } };
  const shot = (o) => fight([hero(0, { ...bow, ...o }, page(['always', ATTACK])), spider()], { extraSkills: { [SNARE]: sure }, statusDefs: veil, maxTicks: 20 });
  assert.equal(pulls(shot({})), 1);
  const veiled = shot({ statusEffects: [running('veil')] });
  assert.ok(of(veiled, 'attack', 'c').length > 0);
  assert.equal(pulls(veiled), 0);
  assert.ok(!veiled.actorsAfter.m.cooldowns[`skill:${SNARE}`], 'its recharge is kept');
  // The area blow that finds an invisible player sets off nothing else.
  const wave = { ...slam, effect: { ...slam.effect, areaRadius: 3 } };
  const area = fight([hero(4, { statusEffects: [hidden()] }, { lines: [] }), idle(6), spider({ ...own(wave) })].map((a) => (a.id === 'm' ? { ...a, gambits: [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'slam' } }] } : a)), { extraSkills: { slam: wave, [SNARE]: sure }, maxTicks: 3 });
  assert.equal(ended(area).length, 1);
  assert.equal(pulls(area), 0);
});

// ---- PvP and allies -----------------------------------------------------------------
test('no condition of an enemy Gambit sees, counts or leaks an invisible fighter', () => {
  const defs = { items, skills: {}, statuses };
  const ask = (condition, { hiddenFoe = true, action = drink('potion'), foe = {} } = {}) => {
    const actors = [hero(5, {}, { lines: [] }), hero(5, {}, { lines: [] }, 'd', 6), { ...rival(6, {}, page([condition, action])), inventory: { potion: 5 } }, rival(9, {}, { lines: [] }, 'r2', 9)];
    const states = createActorStates(actors);
    if (hiddenFoe) states.c.statusEffects = [hidden()];
    Object.assign(states.c, { targetId: 'r', ...foe });
    return selectGroupGambit(actors[2], states.r, Object.values(states), action.id === 'attack' ? 'attack' : 'cast', defs, () => 0)?.target.id ?? null;
  };
  assert.equal(ask({ id: 'self_surrounded', params: { value: 2 } }, { hiddenFoe: false }), 'r');
  assert.equal(ask({ id: 'self_surrounded', params: { value: 2 } }), null, 'one adjacent foe is all it sees');
  const weak = { hp: 100 };
  const low = { id: 'foe_hp', params: { comparator: 'lt', unit: 'percent', value: 50 } };
  assert.equal(ask(low, { hiddenFoe: false, foe: weak }), 'r');
  assert.equal(ask(low, { foe: weak }), null);
  for (const [id, params] of [['foe_has_status', { status: 'invisible' }], ['foe_targeting_self'], ['foe_casting']]) assert.equal(ask({ id, params }, { foe: { pendingCast: { action: use('x'), targetId: 'r', resolvesAtTick: 9, startedAtTick: 0 } } }), null, id);
  // Allies attacked by someone they cannot see.
  assert.equal(ask({ id: 'ally_targeted_by_foe' }, { hiddenFoe: false, action: drink('potion', 'ally') }), 'r');
  assert.equal(ask({ id: 'ally_targeted_by_foe' }, { action: drink('potion', 'ally') }), null);
  for (const id of ['foe_lowest_hp', 'foe_nearest', 'always']) assert.equal(ask({ id }, { action: ATTACK, foe: weak }), 'd', id);
  assert.equal(ask({ id: 'foe_lowest_hp' }, { action: ATTACK, foe: weak, hiddenFoe: false }), 'c');
});

test('allies still see it: heals, items and buffs land; and the PvP bombs find it', () => {
  const heal = { id: 'heal', target: 'ally', spCost: 0, cooldownTicks: 1000, baseCastTicks: 2, ranged: true, maxRange: 9, damageType: 'magical', effect: { type: 'heal', healFlat: 500 } };
  const lines = page([{ id: 'ally_has_status', params: { status: 'invisible' } }, use('heal')], [{ id: 'ally_hp', params: { comparator: 'lt', unit: 'percent', value: 50 } }, drink('potion', 'ally')]);
  const result = fight([hero(4, { hp: 1000, statusEffects: [hidden()] }, { lines: [] }), hero(0, own(heal), lines, 'd', 5, { potion: 3 }), monster(9)], { extraSkills: { heal }, maxTicks: 8 });
  assert.equal(uses(result, 'heal')[0].targetIds[0], 'c');
  assert.ok(of(result, 'use_item', 'd').some((e) => e.targetIds[0] === 'c'));
  assert.equal(ended(result).length, 0);

  const start = 480;
  const veiled = { statusEffects: [hidden(100000)] };
  const bombs = fight([idle(4, veiled, 'c'), rival(6, {}, { lines: [] })], { tournamentRulesVersion: 2, maxTicks: 1200 });
  const [blast] = of(bombs, 'tournament_bomb_explode').filter((e) => e.targetIds[0] === 'c');
  assert.ok(blast && blast.tick >= start);
  assert.deepEqual([ended(bombs)[0].tick, ended(bombs)[0].payload.revealed], [blast.tick, true]);
});

test('PvP with both sides invisible: both wait, then the fight goes on', () => {
  const result = fight([hero(4, own(ranked(1))), rival(5, own(ranked(1)), stepAndAttack)], { tournamentRulesVersion: 2, maxTicks: 40 });
  const starts = uses(result, STEP).map((e) => e.tick), stop = Math.min(...ended(result).map((e) => e.tick));
  assert.equal(starts.length, 2);
  assert.ok(of(result, 'attack').every((e) => e.tick < Math.max(...starts) || e.tick >= stop));
  assert.ok(of(result, 'attack').some((e) => e.tick >= stop));
  assert.equal(result.termination, 'limit');
});

// ---- the rest of the game ------------------------------------------------------------
test('a solo fight: the checkpoint a flee reads, the log view and what carries over', () => {
  const monsterDef = monsters.mon_rootboundbrute;
  const snapshot = { ...stats({ ...own(ranked(5)), ...walks() }), characterId: 'c' };
  const run = (stopAfterTick) => simulateBattleV2Solo(snapshot, monsterDef, stepWhenHunted, 'solo', { statusEffectDefs: statuses, monsterSkillDefs: catalogSkills, itemDefinitions: items, inventory: {}, maxTicks: 400, ...(stopAfterTick === undefined ? {} : { stopAfterTick }) });
  const { checkpoint, log } = run(10);
  assert.ok(checkpoint.statusEffects.some((s) => s.type === 'invisible'));
  assert.equal(checkpoint.battleEnded, false);
  assert.equal(checkpoint.foes[0].hp > 0, true, 'the foe is still there to run from');
  assert.ok(log.events.some((e) => e.action === 'move' && e.reason === 'retreat'));
  const at = 1_000_000;
  const saved = shared.persistStatusEffectsAtCheckpoint(checkpoint.statusEffects, 10, at);
  const next = shared.statusEffectsForBattle(saved, at + 2000).find((s) => s.type === 'invisible');
  const first = log.v2Events.find((e) => e.action === 'use_skill');
  assert.equal(next.expiresAtTick, first.tick + 30 - 11 - 4, 'the time it has left runs on between fights');
  const [target] = replayBattleV2(log.header.v2Input, 10).events.filter((e) => e.action === 'target_lost');
  assert.equal(target.tick, first.tick);
});

test('battles frozen without the flags replay as they were: the names alone mean nothing', () => {
  const bare = Object.fromEntries(Object.entries(statuses).map(([id, s]) => { const { untargetable, blocksActions, revealable, retreat, statusOnEnd, nextBasicAttackCrit, ...rest } = s; return [id, rest]; }));
  const named = fight([hero(4, { statusEffects: [hidden(), running('ambush')] }, page(['always', ATTACK])), monster(5)], { statusDefs: bare, maxTicks: 20 });
  const plain = fight([hero(4, {}, page(['always', ATTACK])), monster(5)], { statusDefs: bare, maxTicks: 20 });
  const shape = (r) => r.events.map((e) => [e.tick, e.actorId, e.action, e.targetIds, e.payload]);
  assert.deepEqual(shape(named), shape(plain));
  assert.ok(of(named, 'attack', 'm').length > 0 && of(named, 'attack', 'c').every((e) => !e.payload.crit));
});

test('the frontend mirrors are in sync', () => {
  for (const file of ['skill_trees.json', 'status_effects.json', 'monsters.json', 'gambit_catalog.json']) assert.deepEqual(read(`apps/frontend/public/data/${file}`), read(file), file);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); } catch (error) { failed++; console.error(`FAIL - ${name}\n  ${String(error?.stack ?? error).split('\n').slice(0, 14).join('\n  ')}`); }
}
if (failed) { console.error(`shadow-step: ${failed} of ${tests.length} failed`); process.exit(1); }
console.log(`shadow-step: OK (${tests.length})`);
