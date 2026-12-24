// Direct-execution Node test: `node apps/api/test/necromancer.test.js` (after building shared and api).
// Necromancer: a soul becomes a servant, which is an actor of the fight and, between fights, only a status of its owner.
const assert = require('node:assert/strict');
const { mock } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const src = '../dist/apps/api/src';
const { BattleService } = require(`${src}/modules/battle/battle.service`);
const { BattleRecoveryService } = require(`${src}/modules/battle/battle-recovery.service`);
const { EncounterClockService } = require(`${src}/modules/battle/encounter-clock.service`);
const { MapService } = require(`${src}/modules/map/map.service`);
const { PartyService } = require(`${src}/modules/party/party.service`);
const { SharedBattleService } = require(`${src}/modules/party/shared-battle.service`);
const { partyBattleDetail, partyHistoryEntry } = require(`${src}/modules/battle/party-battle-history`);
const { publicQueueEntry } = require(`${src}/modules/battle/queue-entry-privacy`);
const { Character, BattleQueueEntry, MapKillCounter } = require(`${src}/database/entities`);
const { simulateBattleV2, replayBattleV2, resolveRankScaledSkill, statusEffectsForBattle, persistStatusEffectsAtCheckpoint, gridDistance, BattleEngine } = shared;

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const statusList = read('status_effects.json').statusEffects;
const statuses = Object.fromEntries(statusList.map((status) => [status.id, status]));
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const catalogue = read('monsters.json'), monsterList = Array.isArray(catalogue) ? catalogue : catalogue.monsters;
const monsterSkills = Object.fromEntries(trees.monsterSkills.map((s) => [s.id, s]));
const skill = (tree, id, rank = 1) => ({ ...resolveRankScaledSkill(trees.trees[tree].find((s) => s.id === id), rank), masteryRank: rank });
const now = (s) => ({ ...s, baseCastTicks: 0, spCost: 0, cooldownTicks: 0 });

// ---- fixtures ---------------------------------------------------------------------
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  level: 7, hp: 1000, maxHp: 1000, sp: 1000, maxSp: 1000, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 9, combatStyle: 'ranged', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'rod', twoHanded: false }], equippedWeaponTypes: ['rod'], ...o,
});
const page = (...lines) => ({ lines: lines.map(([conditions, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [conditions].flat(), action })) });
const use = (skillId, skillRank) => ({ id: 'use_skill', params: { skillId, ...(skillRank ? { skillRank } : {}) } });
const gt0 = (id) => ({ id, params: { comparator: 'gt', unit: 'value', value: 0 } });
const foeAlive = gt0('foe_hp'), always = gt0('self_hp');
const pct = (id, comparator, value) => ({ id, params: { comparator, unit: 'percent', value } });
const ko = (scope) => ({ id: `${scope}_has_status`, params: { status: 'ko' } });
const attack = [foeAlive, { id: 'attack' }];
const raiseLine = [always, use('necromancer')];
const NONE = { lines: [] };
const unit = (kind, team) => (id, row, column, o = {}, gambits = NONE, extra = {}) => ({ id, kind, team, position: { row, column }, snapshot: stats(o), gambits, inventory: {}, ...(kind === 'monster' ? { attackIntervalTicks: 2, definitionId: `mon_${id}` } : {}), ...extra });
const hero = unit('character', 'a'), rival = unit('character', 'b'), monster = unit('monster', 'b');
const def = (id, o = {}) => ({
  id, name: id.replace('mon_', ''), level: 7, hp: 501, atk: 101, matk: 53, def: 27, mdefPercent: 33, accuracy: 10000, evasion: 12, critChance: 3, atkSpeedTicks: 9, moveSpd: 61, xpReward: 5, drops: [],
  combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 9, canMove: false, gambit: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }], ...o,
});
const bestiary = Object.fromEntries([def('mon_wolf'), def('mon_bear', { hp: 2000 }), def('mon_quiet', { gambit: [] }), def('mon_old', { level: 13 }), def('mon_edge', { level: 12 })].map((d) => [d.id, d]));
const templates = (...ids) => Object.fromEntries((ids.length ? ids : Object.keys(bestiary)).map((id) => [id, shared.servantTemplate(bestiary[id])]));
const soul = (monsterId, o = {}) => ({ type: 'necromastering', appliedAtTick: 0, monsterId, monsterLevel: bestiary[monsterId]?.level ?? 7, matkBonus: 5, mdefPercentBonus: 5, ...o });
const bound = (monsterId, o = {}) => ({ type: 'servant', appliedAtTick: 0, monsterId, hp: 200, expiresAtTick: 600, ...o });
const necro = (id, row, column, { rank = 1, souls = [], extra = [], o = {}, lines = [raiseLine], actor = {} } = {}) =>
  hero(id, row, column, { ...own(skill('rod', 'necromancer', rank), ...extra), statusEffects: souls.map((s) => (typeof s === 'string' ? soul(s) : s)), ...o }, page(...lines), actor);
const poison = (tick, damagePerTick = 1e6) => ({ type: 'poison', appliedAtTick: 0, expiresAtTick: 1000, damagePerTick, damageIntervalTicks: 1000, nextDamageAtTick: tick, damageType: 'pure' });
const wait = (row = 0) => monster(`last${row}`, row, 9, { hp: 1e6, maxHp: 1e6 });
const input = (actors, { seed = 's', maxTicks = 40, defs = {}, servants = templates(), ...rest } = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { items, skills: defs, statuses, servants }, actors, ...rest,
});
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const casts = (result, id = null) => of(result, 'use_skill', id).filter((e) => e.payload.skillId === 'necromancer');
const joins = (result) => of(result, 'servant_join');
const servantOf = (result, id = 'n') => Object.values(result.actorsAfter).filter((a) => a.servantOf === id);
const held = (result, id, type) => result.actorsAfter[id].statusEffects.filter((s) => s.type === type);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- raising it ----------------------------------------------------------------------
test('200 SP, 3 seconds of cast, 30 of recharge; 5, 10 or 15 minutes; the newest soul is spent', () => {
  for (const [rank, ticks] of [[1, 600], [2, 1200], [3, 1800]]) {
    const result = fight([necro('n', 5, 1, { rank, souls: ['mon_bear', 'mon_wolf'] }), wait()], { maxTicks: 20 });
    const [cast] = casts(result);
    assert.deepEqual([of(result, 'cast_start')[0].tick, cast.tick, cast.payload.spSpent, cast.payload.cooldown.durationTicks], [0, 6, 200, 61]);
    assert.equal(result.actorsAfter.n.sp, 800);
    assert.deepEqual(held(result, 'n', 'necromastering').map((s) => s.monsterId), ['mon_bear']);
    const [status] = held(result, 'n', 'servant');
    assert.deepEqual([status.monsterId, status.hp, status.expiresAtTick], ['mon_wolf', 200, 6 + ticks]);
    assert.equal(joins(result).length, 1);
  }
});

test('40% of HP, ATK, MATK, DEF and MDEF, rounded down; the rest is the monster as the catalogue has it', () => {
  assert.equal(shared.SERVANT_STAT_SHARE, 0.4);
  const whole = BattleEngine.buildMonsterSnapshot(bestiary.mon_wolf), part = shared.servantSnapshot(bestiary.mon_wolf, shared.SERVANT_STAT_SHARE);
  assert.deepEqual([part.hp, part.maxHp, part.atk, part.matk, part.def, part.mdefPercent], [200, 200, 40, 21, 10, 13]);
  const rest = ({ hp, maxHp, atk, matk, def: _d, mdefPercent, ...other }) => other;
  assert.deepEqual(rest(part), rest(whole));
  for (const real of monsterList) {
    const a = BattleEngine.buildMonsterSnapshot(real), b = shared.servantSnapshot(real, 0.4);
    assert.deepEqual([b.maxHp, b.atk, b.matk, b.def, b.mdefPercent], [Math.max(1, Math.floor(a.maxHp * 0.4)), ...['atk', 'matk', 'def', 'mdefPercent'].map((k) => Math.floor(a[k] * 0.4))], real.id);
    assert.deepEqual(rest(b), rest(a), real.id);
  }
  const files = ['packages/shared/src', 'apps/api/src', 'apps/frontend/src'].flatMap((dir) => fs.readdirSync(path.join(root, dir), { recursive: true }).filter((f) => /\.ts$/.test(f)).map((f) => path.join(root, dir, f)));
  assert.deepEqual(files.filter((f) => /SERVANT_STAT_SHARE\s*=/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.basename(f)), ['servant.ts']);
});

test('it enters on the nearest free cell to its owner and joins the fight under way, at the pace of its species', () => {
  const result = fight([necro('n', 5, 1, { souls: ['mon_wolf'] }), hero('f', 4, 1), wait(5)], { maxTicks: 40 });
  const [join] = joins(result), [servant] = servantOf(result);
  assert.deepEqual([join.tick, join.actorId, join.targetIds, join.payload.monsterId, join.payload.name, join.payload.maxHp], [6, servant.id, ['n'], 'mon_wolf', 'wolf', 200]);
  assert.deepEqual(join.actorStates[servant.id].position, { row: 5, column: 0 }, 'up is taken by the friend');
  const blows = of(result, 'attack', servant.id);
  assert.ok(blows.length >= 3);
  assert.deepEqual(blows.slice(1).map((e, i) => e.tick - blows[i].tick), blows.slice(1).map(() => 9), 'attack interval of the original');
  assert.ok(blows.every((e) => e.targetIds[0] === 'last5' && e.payload.damage > 0));
});

test('with its own Gambit and skills, never fleeing nor using an item', () => {
  const bite = { id: 'bite', name: 'Bite', kind: 'active', target: 'foe', damageType: 'physical', baseCastTicks: 2, spCost: 0, cooldownTicks: 0, maxRange: 10, ranged: true, effect: { dmgMult: 2 } };
  const wolf = def('mon_wolf', { gambit: [
    { conditions: [{ id: 'always' }], action: { id: 'flee', params: { prepareTicks: 1 } } },
    { conditions: [{ id: 'always' }], action: { id: 'use_item', params: { itemId: 'minor_health_potion' } } },
    { conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId: 'bite' } } }] });
  const result = fight([necro('n', 5, 1, { souls: ['mon_wolf'] }), wait()], { defs: { bite }, servants: { mon_wolf: shared.servantTemplate(wolf) }, foesFleeAtTick: 30 });
  const [servant] = servantOf(result);
  assert.ok(of(result, 'use_skill', servant.id).length > 3);
  assert.equal(of(result, 'use_skill', servant.id)[0].payload.damage > 60, true, 'twice 40 ATK');
  assert.deepEqual([of(result, 'flee_start').length, result.escapedActorIds], [0, ['last0']], 'only the foe gets away');
  assert.equal(servant.hp, 200);
});

test('every monster of the catalogue can serve for a whole minute', () => {
  for (const real of monsterList) {
    const result = fight([necro('n', 5, 1, { souls: [soul(real.id, { monsterLevel: 1 })] }), monster('m', 5, 9, { hp: 1e7, maxHp: 1e7, atk: 1, basicAttackRange: 0, canMove: true, moveSpeed: 120, moveSpeedBase: 120 }, page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]))],
      { maxTicks: 120, defs: monsterSkills, servants: { [real.id]: shared.servantTemplate(real) } });
    const [servant] = servantOf(result);
    assert.ok(servant && result.events.some((e) => e.actorId === servant.id && ['attack', 'use_skill', 'move'].includes(e.action)), real.id);
  }
});

// ---- when it is refused ------------------------------------------------------------------
test('no soul, one too strong, a servant standing or the Tournament: the line is skipped and nothing is spent', () => {
  const next = [always, use('light_of_heaven')];
  const run = (souls, options = {}, extra = {}) => fight([necro('n', 5, 1, { souls, extra: [now(skill('rod', 'light_of_heaven'))], lines: [raiseLine, next], ...extra }), wait()], { maxTicks: 10, ...options });
  const refused = (result, name) => {
    assert.deepEqual([casts(result).length, result.actorsAfter.n.sp], [0, 1000], name);
    assert.ok(of(result, 'use_skill', 'n').length > 0, `${name}: the next line acts`);
  };
  refused(run([]), 'no soul');
  refused(run(['mon_old']), '6 levels above');
  assert.equal(casts(run(['mon_edge'])).length, 1, '5 levels above');
  refused(run([bound('mon_wolf'), 'mon_wolf']), 'one already standing');
  refused(run(['mon_wolf'], { tournamentRulesVersion: 2 }), 'tournament');
  refused(run([soul('mon_gone')]), 'a monster nobody knows any more');
  const strong = run(['mon_wolf', 'mon_old']);
  assert.deepEqual([held(strong, 'n', 'servant')[0].monsterId, held(strong, 'n', 'necromastering').map((s) => s.monsterId)], ['mon_wolf', ['mon_old']], 'the strong one is passed over and stays');
  const tournament = run([bound('mon_wolf')], { tournamentRulesVersion: 2 });
  assert.deepEqual([joins(tournament).length, servantOf(tournament).length], [0, 0], 'nor does one come from outside');
});

test('the soul gone during the cast: it fizzles for free', () => {
  const dispel = { ...now(skill('rod', 'dispel', 2)), maxRange: 10 };
  const result = fight([necro('n', 5, 1, { souls: ['mon_wolf'] }), rival('x', 5, 9, own(dispel), page([{ id: 'foe_casting' }, use('dispel')]))], { maxTicks: 12 });
  assert.deepEqual([casts(result).length, of(result, 'cast_fizzle', 'n').map((e) => e.tick), result.actorsAfter.n.sp, joins(result).length, result.actorsAfter.n.cooldowns['skill:necromancer'] ?? 0], [0, [6], 1000, 0, 0]);
});

test('another one after the recharge, when the first is gone', () => {
  const result = fight([necro('n', 5, 1, { souls: ['mon_bear', 'mon_wolf'], o: { hp: 1e6, maxHp: 1e6, statusEffects: [soul('mon_bear'), soul('mon_wolf')] } }), monster('m', 5, 9, { atk: 100, hp: 1e6, maxHp: 1e6 }, page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]))], { maxTicks: 100 });
  assert.deepEqual(joins(result).map((e) => e.payload.monsterId), ['mon_wolf', 'mon_bear']);
  assert.equal(new Set(joins(result).map((e) => e.actorId)).size, 2, 'an id each');
  assert.ok(casts(result)[1].tick >= casts(result)[0].tick + 61 + 6);
});

// ---- who may choose it ---------------------------------------------------------------------
test('friends never choose it: no heal, potion, revive, party heal, ally condition; the foes do', () => {
  const cure = now(skill('rod', 'light_of_heaven')), martyr = now(skill('rod', 'saviors_martyr')), blow = now(skill('rod', 'life_blow')), dispel = now(skill('rod', 'dispel', 2));
  const wounded = [bound('mon_wolf', { hp: 1 })];
  const run = (lines, extra = {}) => fight([necro('n', 5, 1, { souls: wounded, extra: [cure, martyr, blow, dispel], lines, actor: { inventory: { minor_health_potion: 9, super_tonic_sapupema_tea: 9 } }, ...extra }), hero('f', 4, 1), wait()], { maxTicks: 8 });
  const touched = (result) => result.events.filter((e) => e.actorId !== servantOf(result)[0].id && e.action !== 'servant_join' && e.targetIds.includes(servantOf(result)[0].id));
  for (const line of [
    [pct('ally_hp', 'lt', 90), use('light_of_heaven')], [{ id: 'ally_lowest_hp' }, use('light_of_heaven')], [pct('ally_hp', 'lt', 90), use('saviors_martyr')],
    [pct('ally_hp', 'lt', 90), { id: 'use_item', params: { itemId: 'minor_health_potion', target: 'ally' } }], [pct('ally_hp', 'lt', 90), { id: 'attack' }],
  ]) {
    const result = run([line]);
    assert.deepEqual([touched(result), servantOf(result)[0].hp], [[], 1], JSON.stringify(line));
    if (line[0].params) assert.equal(result.events.some((e) => e.actorId === 'n' && ['use_skill', 'use_item', 'attack'].includes(e.action)), false, `nobody else is hurt: ${JSON.stringify(line)}`);
  }
  const all = run([[always, use('saviors_martyr')]]);
  assert.deepEqual([of(all, 'use_skill', 'n').length > 0, servantOf(all)[0].hp], [true, 1]);
  // It counts as nobody's friend: the foe it strikes is still one no ally is targeting.
  const free = run([[{ id: 'foe_not_targeted_by_ally' }, { id: 'attack' }]]);
  assert.ok(of(free, 'attack', 'n').length > 0);
  const down = fight([necro('n', 5, 1, { souls: [bound('mon_wolf')], extra: [blow], lines: [[ko('ally'), use('life_blow')], [ko('ally'), { id: 'use_item', params: { itemId: 'super_tonic_sapupema_tea', target: 'ally' } }]], actor: { inventory: { super_tonic_sapupema_tea: 1 } } }),
    monster('m', 4, 1, { atk: 1e6, basicAttackRange: 0, hp: 1e6, maxHp: 1e6 }, page(attack))], { maxTicks: 1, servants: { mon_wolf: shared.servantTemplate(bestiary.mon_quiet) } });
  assert.ok(down);
  const struck = fight([necro('n', 5, 1, { souls: [bound('mon_wolf', { expiresAtTick: 3 })], extra: [blow], lines: [[ko('ally'), use('life_blow')]] }), wait()], { maxTicks: 20 });
  assert.deepEqual([of(struck, 'ko').length, of(struck, 'use_skill', 'n').length, of(struck, 'revive').length], [1, 0, 0], 'a fallen servant is no fallen friend');
  const hunted = fight([necro('n', 5, 1, { souls: [bound('mon_quiet')], lines: [] }), monster('m', 5, 9, { atk: 10, hp: 1e6, maxHp: 1e6 }, page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]))], { maxTicks: 10 });
  assert.ok(of(hunted, 'attack', 'm').length > 0 && of(hunted, 'attack', 'm').every((e) => e.targetIds[0] === servantOf(hunted)[0].id));
});

test('it fills a cell; area damage hits it from the foes only', () => {
  const nova = { id: 'nova', name: 'Nova', kind: 'active', damageType: 'magical', baseCastTicks: 0, spCost: 0, cooldownTicks: 0, masteryRank: 1, effect: { type: 'magic_damage', matkMultiplier: 1, areaRadius: 9, areaCenter: 'target' }, maxRange: 10, ranged: true, target: 'foe' };
  const cast = page([foeAlive, use('nova')]);
  const mine = fight([necro('n', 5, 1, { souls: [bound('mon_quiet')], extra: [nova], o: { matk: 50, ...own(nova), statusEffects: [bound('mon_quiet')] }, lines: [[foeAlive, use('nova')]] }), wait()], { maxTicks: 6 });
  assert.equal(servantOf(mine)[0].hp, 200);
  const theirs = fight([necro('n', 5, 1, { souls: [bound('mon_quiet')], lines: [] }), monster('m', 5, 9, { matk: 50, hp: 1e6, maxHp: 1e6, ...own(nova) }, cast)], { maxTicks: 6 });
  assert.ok(servantOf(theirs)[0].hp < 200);
  for (const e of theirs.events) { const cells = Object.values(e.actorStates).filter((s) => s.hp > 0).map((s) => `${s.position.row}:${s.position.column}`); assert.equal(new Set(cells).size, cells.length); }
});

test('Madness works for its blows; it neither keeps souls nor raises servants', () => {
  const caster = def('mon_wolf', { basicAttackDamageType: 'magic', matk: 1000 });
  const run = (extra) => {
    const result = fight([necro('n', 5, 1, { souls: [bound('mon_wolf'), ...extra], lines: [] }), wait()], { maxTicks: 30, servants: { mon_wolf: shared.servantTemplate(caster) } });
    return of(result, 'attack', servantOf(result)[0].id)[0].payload.damage;
  };
  const [bare, aura] = [run([]), run([{ type: 'madness', appliedAtTick: 0, expiresAtTick: 100, foesMdefPenalty: 15 }])];
  assert.equal(Math.round(aura / bare * 100), 115);
  const greedy = def('mon_wolf', { gambit: [{ conditions: [ko('foe')], action: use('necromastery') }, { conditions: [always], action: use('necromancer') }, { conditions: [{ id: 'foe_lowest_hp' }], action: { id: 'attack' } }] });
  const result = fight([necro('n', 5, 1, { souls: [bound('mon_wolf')], lines: [] }), monster('m', 5, 9, { hp: 1 }), wait()], { maxTicks: 30, defs: Object.fromEntries(['necromastery', 'necromancer'].map((id) => [id, now(skill('rod', id))])), servants: { mon_wolf: shared.servantTemplate(greedy) } });
  assert.deepEqual([of(result, 'ko').map((e) => e.actorId), servantOf(result)[0].statusEffects, joins(result).length], [['m'], [], 1]);
});

test('its kill is a kill of the team: the soul stays with the owner, the victory is the owner\'s', () => {
  const result = fight([necro('n', 5, 1, { souls: [bound('mon_wolf')], extra: [skill('rod', 'necromastery', 2)], lines: [[ko('foe'), use('necromastery')]] }), monster('m', 5, 9, { hp: 1 })]);
  assert.deepEqual([result.outcome, of(result, 'ko').map((e) => e.actorId), held(result, 'n', 'necromastering').map((s) => s.monsterId)], ['win', ['m'], ['mon_m']]);
});

// ---- how it leaves -------------------------------------------------------------------------
test('its owner falls: it falls in the same tick and the fight is lost, whatever it could still do', () => {
  const result = fight([necro('n', 5, 1, { souls: [bound('mon_wolf'), poison(4)], lines: [attack] }), monster('m', 5, 9, { hp: 41, maxHp: 41 })]);
  assert.deepEqual([result.termination, result.outcome, result.durationTicks], ['defeat', 'loss', 5]);
  assert.deepEqual(of(result, 'ko').map((e) => [e.tick, e.actorId]), [[4, 'n'], [4, servantOf(result)[0].id]]);
  assert.deepEqual([servantOf(result)[0].hp, held(result, 'n', 'servant')], [0, []]);
});

test('a party left with servants only has lost', () => {
  const result = fight([necro('n', 5, 1, { souls: [bound('mon_wolf'), poison(4)], lines: [] }), hero('f', 3, 1, { statusEffects: [poison(8)] }), wait()]);
  assert.deepEqual([result.termination, result.durationTicks, of(result, 'ko').map((e) => e.tick)], ['defeat', 9, [4, 4, 8]]);
});

test('its owner back on its feet in time: Fairy, tea or Life Blow, the servant stays gone', () => {
  const dying = [bound('mon_wolf'), poison(2)];
  const fairy = [ko('self'), { id: 'use_item', params: { itemId: 'fairy_in_a_bottle', target: 'self' } }];
  const cases = {
    fairy: [necro('n', 5, 1, { souls: dying, lines: [fairy], actor: { inventory: { fairy_in_a_bottle: 1 } } })],
    tea: [necro('n', 5, 1, { souls: dying, lines: [] }), { ...hero('h', 4, 1, {}, page([ko('ally'), { id: 'use_item', params: { itemId: 'super_tonic_sapupema_tea', target: 'ally' } }])), inventory: { super_tonic_sapupema_tea: 1 } }],
    blow: [necro('n', 5, 1, { souls: dying, lines: [] }), hero('h', 4, 1, own(now(skill('rod', 'life_blow'))), page([ko('ally'), use('life_blow')]))],
  };
  for (const [name, team] of Object.entries(cases)) {
    const result = fight([...team, wait()], { maxTicks: 12 });
    assert.deepEqual([of(result, 'revive').length, result.actorsAfter.n.hp > 0, held(result, 'n', 'servant'), servantOf(result).map((s) => s.hp), joins(result).length], [1, true, [], [0], 1], name);
  }
});

test('its time runs out inside a fight, on the very tick', () => {
  const result = fight([necro('n', 5, 1, { souls: [bound('mon_wolf', { expiresAtTick: 7 })], lines: [] }), wait()], { maxTicks: 20 });
  assert.deepEqual([of(result, 'ko').map((e) => [e.tick, e.actorId]), of(result, 'status_expire', 'n').map((e) => [e.tick, e.payload.statusId])], [[[7, servantOf(result)[0].id]], [[7, 'servant']]]);
  assert.equal(result.events.some((e) => e.tick > 7 && (e.actorId === servantOf(result)[0].id || servantOf(result)[0].id in e.actorStates)), false, 'nothing of it is left');
  assert.equal(result.termination, 'limit', 'and the fight goes on');
});

test('struck down it leaves its owner free; its killer keeps no soul of it', () => {
  const result = fight([necro('n', 5, 1, { souls: [bound('mon_quiet', { hp: 5 })], lines: [] }), monster('m', 5, 9, { atk: 50, hp: 1e6, maxHp: 1e6 }, page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]))], { maxTicks: 10 });
  assert.deepEqual([of(result, 'ko').length, held(result, 'n', 'servant'), result.actorsAfter.n.hp > 0], [1, [], true]);
});

test('Dispel leaves it: it is neither buff nor debuff', () => {
  const dispel = { ...now(skill('rod', 'dispel', 2)), maxRange: 10 };
  const run = (gambit, foe) => fight([necro('n', 5, 1, { souls: [bound('mon_quiet')], extra: [dispel], lines: gambit }), foe], { maxTicks: 6 });
  const foes = run([], rival('x', 5, 9, own(dispel), page([foeAlive, use('dispel')])));
  const mine = run([[always, use('dispel')]], wait());
  for (const result of [foes, mine]) assert.deepEqual([held(result, 'n', 'servant').length, servantOf(result)[0].hp, of(result, 'use_skill').length], [1, 200, 0]);
  assert.equal(statuses.servant.polarity, undefined);
});

test('a hundred random fights: nobody shares a cell, no servant without its status, and a replay stops where it was', () => {
  for (let i = 0; i < 100; i++) {
    const real = (n) => monsterList[(i * 7 + n) % monsterList.length];
    const actors = shared.placeBattleActors([
      ...[0, 1, 2].map((n) => ({ ...necro(`n${n}`, 0, 0, { rank: 3, souls: n === i % 3 ? [bound('mon_a', { hp: 50 + i, expiresAtTick: 20 + i })] : [soul('mon_b', { monsterLevel: 1 })], extra: [skill('rod', 'necromastery', 2), skill('rod', 'light_of_heaven', 3)], o: { hp: 300, matk: 40, atk: 30, attackSpeed: 200, canMove: true, moveSpeed: 90, moveSpeedBase: 90, basicAttackRange: 0 },
        lines: [raiseLine, [ko('foe'), use('necromastery')], [pct('ally_hp', 'lt', 60), use('light_of_heaven')], attack] }), orderIndex: n })),
      ...[0, 1, 2].map((n) => ({ id: `monster:${n}`, kind: 'monster', team: 'b', position: { row: 0, column: 0 }, orderIndex: n, snapshot: BattleEngine.buildMonsterSnapshot(real(n)), gambits: real(n).gambit, inventory: {}, attackIntervalTicks: real(n).atkSpeedTicks, definitionId: real(n).id })),
    ]);
    const battle = input(actors, { seed: `r${i}`, maxTicks: 3000, defs: monsterSkills, foesFleeAtTick: 1800 });
    battle.definitions.servants = shared.servantTemplates(actors, (id) => (id === 'mon_a' ? real(4) : id === 'mon_b' ? real(5) : monsterList.find((m) => m.id === id)));
    const result = simulateBattleV2(JSON.parse(JSON.stringify(battle)));
    assert.ok(result.ended, `fight ${i}`);
    for (const e of result.events) {
      const alive = Object.entries(e.actorStates).filter(([, s]) => s.hp > 0);
      assert.equal(new Set(alive.map(([, s]) => `${s.position.row}:${s.position.column}`)).size, alive.length, `cells, fight ${i} tick ${e.tick}`);
    }
    for (const id of ['n0', 'n1', 'n2']) {
      const standing = servantOf(result, id).filter((s) => s.hp > 0);
      assert.deepEqual(held(result, id, 'servant').map((s) => s.hp), standing.map((s) => s.hp), `fight ${i} ${id}`);
      if (result.actorsAfter[id].hp <= 0) assert.equal(standing.length, 0);
    }
    const stop = Math.floor(result.durationTicks / 2), part = replayBattleV2(battle, stop);
    assert.deepEqual(part.events, result.events.filter((e) => e.tick <= stop));
  }
});

// ---- between fights --------------------------------------------------------------------------
test('its deadline is a moment on the clock: no fight, however it starts, gives it a millisecond more', () => {
  const end = Date.parse('2030-01-01T00:10:00.123Z');
  let list = [{ type: 'servant', monsterId: 'mon_wolf', hp: 77, expiresAt: new Date(end).toISOString() }], at = end - 300_000;
  for (let i = 0; i < 40; i++) {
    const started = at + 777 * (i % 3) + 1;
    const during = statusEffectsForBattle(list, started, 500);
    assert.equal(during[0].expiresAtTick, Math.ceil((end - started) / 500));
    list = persistStatusEffectsAtCheckpoint(during, 9, started + 5000, 500);
    assert.deepEqual(list, [{ type: 'servant', monsterId: 'mon_wolf', hp: 77, expiresAt: new Date(end).toISOString() }]);
    at = started + 5000;
  }
  assert.deepEqual(statusEffectsForBattle(list, end, 500), []);
});

const MAP = 'map_field', T0 = 1_800_000_000_000;
const prey = def('mon_prey', { level: 4, hp: 100, atk: 25, def: 0, mdefPercent: 0, canMove: true, moveSpd: 100, basicAttackRange: 0, gambit: [{ conditions: [{ id: 'foe_lowest_hp' }], action: { id: 'attack' } }] });
function table(rows, prefix) {
  let serial = 0;
  const matches = (row, where) => Object.entries(where).every(([key, value]) => (value && value._type === 'in' ? value._value.includes(row[key]) : value && value._type === 'lessThan' ? +row[key] < +value._value : row[key] === value));
  const sorted = (list, order = {}) => list.slice().sort((x, y) => { for (const [key, way] of Object.entries(order)) if (+x[key] !== +y[key]) return (+x[key] - +y[key]) * (way === 'DESC' ? -1 : 1); return 0; });
  const repo = {
    create: (value) => value,
    save: async (value) => { if (!value.id) value.id = `${prefix}${++serial}`; if (!rows.includes(value)) rows.push(value); return value; },
    find: async ({ where = {}, order, take } = {}) => sorted(rows.filter((row) => matches(row, where)), order).slice(0, take ?? Infinity),
    findOne: async (options) => (await repo.find({ ...options, take: 1 }))[0] ?? null,
    delete: async (where) => { for (let i = rows.length - 1; i >= 0; i--) if (matches(rows[i], where)) rows.splice(i, 1); },
  };
  return repo;
}
function clockDb() {
  let row = null;
  const manager = { query: async (sql, args = []) => {
    if (sql.startsWith('SELECT *')) return row && row.ownerId === args[0] && (!sql.includes('"mapId"=$2') || row.mapId === args[1]) ? [structuredClone(row)] : [];
    if (sql.startsWith('INSERT')) { row = { ownerId: args[0], mapId: args[1], searchStartedAt: args[2], dueAt: args[3], seed: args[4], roster: JSON.parse(args[5]), status: 'searching' }; return [structuredClone(row)]; }
    if (sql.includes("status='consumed'")) { if (row?.status === 'searching') { row.status = 'consumed'; return [row]; } return []; }
    if (sql.includes("status='cancelled'") && row?.status === 'searching') row.status = 'cancelled';
    return [];
  } };
  return { manager, transaction: async (fn) => fn(manager) };
}
/** The real queue, settlement, flight and recovery over arrays. */
async function hunting({ statusEffects = [], monsters = [prey], hp = 1000, atk = 0, lines = [raiseLine] } = {}) {
  mock.timers.setTime(T0);
  const rows = [], counters = [], victories = [], mastery = [], clocks = clockDb(), quiet = async () => {};
  const food = { itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, expiresAt: '2099-01-01T00:00:00.000Z' };
  const character = {
    id: 'c', currentMapId: MAP, status: 'grinding', hpCurrent: hp, spCurrent: 1000, level: 7, xp: 0, gold: 0, str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5, statusEffects, activeFoodBuff: food, diet: [food],
    dietLevels: {}, activeGambitPageId: 'p', lastGrindStance: 'hunting', encounterCycle: {}, gatheringCycle: { progress: 0 }, savedTownMapId: 'map_town', stateVersion: 1,
  };
  const queueRepo = table(rows, 'battle-'), counterRepo = table(counters, 'counter-'), characterRepo = table([character], 'c');
  counterRepo.createQueryBuilder = () => { const q = { insert: () => q, into: () => q, orIgnore: () => q, values: (value) => { q.value = value; return q; }, execute: async () => counterRepo.save({ ...q.value }) }; return q; };
  const manager = { ...clocks.manager, getRepository: (entity) => ({ [Character.name]: characterRepo, [BattleQueueEntry.name]: queueRepo, [MapKillCounter.name]: counterRepo })[entity.name] ?? { find: async () => [] } };
  for (const repo of [queueRepo, characterRepo]) repo.manager = { transaction: async (fn) => fn(manager) };
  const known = { ...bestiary, ...Object.fromEntries(monsters.map((m) => [m.id, m])) };
  const dataService = {
    getMapById: (id) => ({ id, type: id === 'map_town' ? 'town' : 'grind', monsters: monsters.map((m) => ({ monsterId: m.id })) }), getMonstersInMap: () => monsters.map((m) => ({ ...m, weight: 25 })), getMonsterById: (id) => known[id] ?? null,
    getMonsterSkills: () => [], getStatusEffects: () => statusList, getItems: () => ({}), getItemById: () => null, getGlobalItemDrops: () => ({ drops: [] }), getWeaponBaseAttackTicks: () => 6, getXpToNextLevel: () => 1e9,
  };
  const boot = () => Object.assign(Object.create(BattleService.prototype), {
    QUEUE_DEPTH_TARGET: 5, encounterClocks: new EncounterClockService(clocks), characterRepo, battleQueueRepo: queueRepo, mapKillCounterRepo: counterRepo, dataService,
    gambitPageRepo: { findOne: async () => page(...lines) }, mapPresenceService: { countActiveGrinders: async () => 1, syncCharacter: quiet }, partyCoordinator: () => null,
    equipmentService: { getEquipment: async () => [], applyPendingEquipmentChanges: async () => false }, questService: { recordBattleVictory: async (_m, _c, battle) => { victories.push(battle.monsterId); } },
    loadCombatantLoadout: async () => ({ weaponTypes: [], equipmentStats: { statBonus: {} }, skillDefs: {}, skills: {} }),
    buildCharacterSnapshot: async (_c, hpNow, spNow) => ({ ...stats({ hp: hpNow, sp: spNow, atk, attackSpeed: 200, moveSpeed: 120, moveSpeedBase: 120, canMove: true, ...own(skill('rod', 'necromancer', 3)) }), foodBuffs: [{ itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, remainingTicks: 1e6 }] }),
    buildInventoryMap: async () => ({}), buildAuthoritativeBattleSnapshot: async () => ({}), getActiveDietFoodBuffs: () => [food], tryAutoFeed: async () => [],
    pauseTravelProgressForSpeedMutation: quiet, resumeTravelProgressAfterSpeedMutation: quiet, withCharacterQueueLock: async (_id, fn) => fn(),
    idleJournal: { fled: quiet }, scheduleFleeAttempt: quiet,
    applyMasteryRewards: async (battle) => { mastery.push(shared.calculateMasteryXpAwards(battle.log, { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 })); },
    applyResolvedFoodState() {}, advanceResourceRegenCheckpoint() {}, grantBattleDropsBestEffort: async () => ({ granted: [], stolen: [] }), publishDropNotices: quiet, publishCommittedBattleJournal: quiet, bullQueue: { add: quiet, getJob: async () => null },
    safePublishQueueUpdated: quiet, safePublishBattleResolved: quiet, safePublishCharacterDied: quiet, publishQueueUpdated: quiet, removeBattleQueueJobs: quiet, logger: { log() {}, warn() {}, debug() {}, error() {} },
  });
  const w = { rows, character, counters, victories, mastery, characterRepo, queueRepo, dataService, service: boot(), restart: () => { w.service = boot(); character.statusEffects = JSON.parse(JSON.stringify(character.statusEffects)); } };
  w.queue = () => w.service.getBattleQueue('c', 100);
  w.finish = async () => {
    const [first] = await w.queue(); mock.timers.setTime(Math.max(Date.now(), +first.endAt));
    await w.service.resolveBattle(first.id); await w.service.resolveBattle(first.id); return first;
  };
  await w.service.queueBattles('c', 5);
  return w;
}
const bond = (list) => (list ?? []).filter((s) => s.type === 'servant').map((s) => ({ monsterId: s.monsterId, hp: s.hp, expiresAt: s.expiresAt }));
const opening = (row) => (row.startingSnapshot.snapshot.statusEffects ?? []).filter((s) => s.type === 'servant');
const stands = (hp, seconds) => ({ type: 'servant', monsterId: 'mon_bear', hp, expiresAt: new Date(T0 + seconds * 1000).toISOString() });

test('solo: the queue made ahead hands it from fight to fight with the HP and the deadline it had', async () => {
  const w = await hunting({ statusEffects: [stands(500, 900)] });
  const queue = await w.queue();
  assert.equal(queue.length, 5);
  let hp = 500;
  for (const row of queue) {
    const [start] = opening(row);
    assert.deepEqual([start.hp, start.expiresAtTick], [hp, Math.ceil((T0 + 900_000 - +row.startAt) / 500)]);
    const [after] = bond(row.log.finalCharacterStatusEffects);
    assert.ok(after.hp < hp, 'the prey bites');
    assert.equal(after.expiresAt, new Date(T0 + 900_000).toISOString());
    assert.equal(row.outcome, 'win', 'its owner has no attack: the servant wins');
    hp = after.hp;
  }
});

test('solo: settled twice, the API started again, the queue made anew: neither healed, doubled nor brought back', async () => {
  const w = await hunting({ statusEffects: [stands(790, 900)] });
  for (let i = 0; i < 3; i++) {
    const row = await w.finish();
    const expected = bond(row.log.finalCharacterStatusEffects);
    assert.deepEqual([bond(w.character.statusEffects), expected.length], [expected, 1]);
    w.restart();
    await w.service.runFutureCombatMutation('c', async () => {});
    const [next] = await w.queue();
    assert.deepEqual(opening(next).map((s) => s.hp), [expected[0].hp]);
    assert.deepEqual(w.rows.filter((r) => !r.resolved).map((r) => shared.simulateBattleV2(r.log.header.v2Input).events.filter((e) => e.action === 'servant_join').length), [1, 1, 1, 1, 1]);
  }
  // The queue made anew while a fight is on: the next one follows the end of that fight.
  const [running] = await w.queue(); mock.timers.setTime(+running.startAt + 500);
  await w.service.runFutureCombatMutation('c', async () => {});
  await w.service.queueBattles('c', 5);
  const [same, next] = await w.queue();
  assert.equal(same.id, running.id);
  assert.equal(opening(next)[0].hp, bond(running.log.finalCharacterStatusEffects)[0].hp);
  // Dead in a fight: gone for good, rebuilt or not.
  w.character.statusEffects = [stands(1, 900)]; w.rows.length = 0; w.restart();
  await w.service.queueBattles('c', 5);
  assert.deepEqual((await w.queue()).slice(1).flatMap(opening), []);
});

test('solo: each fight ahead compares the deadline with its own start', async () => {
  const w = await hunting({ statusEffects: [stands(800, 40)], atk: 60, lines: [attack] });
  const queue = await w.queue(), end = T0 + 40_000;
  assert.ok(+queue[0].startAt < end && +queue.at(-1).startAt > end, 'the queue crosses the deadline');
  for (const row of queue) {
    assert.equal(opening(row).length, +row.startAt < end ? 1 : 0);
    assert.equal(bond(row.log.finalCharacterStatusEffects).length, +row.endAt < end ? 1 : 0);
  }
});

test('solo: raised in one fight it serves in the next, and the kills pay as always', async () => {
  const soulOf = { type: 'necromastering', monsterId: 'mon_bear', monsterLevel: 7, matkBonus: 5, mdefPercentBonus: 5 };
  const w = await hunting({ statusEffects: [soulOf], monsters: [def('mon_prey', { level: 4, hp: 400, atk: 10, def: 0 })] });
  const [first, second] = await w.queue();
  assert.deepEqual([first.outcome, opening(first).length, opening(second)[0].monsterId, opening(second)[0].hp], ['win', 0, 'mon_bear', bond(first.log.finalCharacterStatusEffects)[0].hp]);
  assert.ok(first.xpGain > 0);
  await w.finish();
  assert.deepEqual([w.character.xp, w.victories, w.counters[0].mapKillCount, w.counters[0].perMonsterKillCount], [first.xpGain, ['mon_prey'], 1, { mon_prey: 1 }]);
  assert.deepEqual(w.mastery, [{ rod: 1 }], 'one skill used: the blows of the servant teach nothing');
  // What the client gets of the fight, before and after it.
  for (const log of [first.log, publicQueueEntry({ ...first, resolved: false }).log]) {
    assert.ok(log.events.some((e) => e.actor === 'servant' && e.action === 'attack' && e.target === 'monster'));
    assert.ok(log.events.every((e) => e.actorId?.startsWith('servant:') ? e.actor === 'servant' : e.actor !== 'servant'));
    assert.ok(log.v2Events.some((e) => e.action === 'servant_join'));
  }
});

test('solo: the poison of a servant, and the blows it takes, are never the owner\'s', () => {
  const sting = { id: 'sting', kind: 'active', target: 'foe', damageType: 'physical', baseCastTicks: 0, spCost: 0, cooldownTicks: 200, maxRange: 10, effect: { dmgMult: 1, applyStatus: 'poison', damagePerTick: 5, durationTicks: 40 } };
  const snapshot = stats({ statusEffects: [bound('mon_wolf')], masteryEquipment: [{ slot: 'offHand', category: 'shield', twoHanded: false }] });
  const wolf = def('mon_wolf', { gambit: [{ conditions: [always], action: use('sting') }] });
  const result = shared.simulateBattleV2Solo(snapshot, def('mon_prey', { hp: 60, atk: 12, gambit: [{ conditions: [{ id: 'foe_lowest_hp' }], action: { id: 'attack' } }] }), page(attack), 's', { statusEffectDefs: statuses, monsterSkillDefs: { sting }, monsterById: () => wolf });
  const log = result.log;
  assert.ok(log.events.some((e) => e.action === 'status_tick' && e.actor === 'servant' && e.target === 'monster'));
  assert.ok(log.events.some((e) => e.action === 'attack' && e.actor === 'monster' && e.target === 'servant'));
  assert.deepEqual(shared.calculateMasteryXpAwards(log, { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 }), {}, 'a shield learns nothing from it');
});

test('solo: a character that got away takes it along, with the HP of that moment', async () => {
  const w = await hunting({ statusEffects: [stands(500, 900)], monsters: [def('mon_prey', { level: 4, hp: 5000, atk: 60, moveSpd: 1, gambit: prey.gambit })] });
  const [row] = await w.queue();
  w.character.travelIntent = { kind: 'route', generation: 1, fleeRequested: true, fleeBattleId: row.id, destinationMapId: 'x' };
  row.startingSnapshot.snapshot.moveSpeed = 1e6; row.startingSnapshot.worldEquipment = null; row.startingSnapshot.worldMoveSpd = 1e6;
  mock.timers.setTime(+row.startAt + 30_000);
  const at = replayBattleV2(row.log.header.v2Input, 60).actorsAfter;
  await w.service.attemptFlee('c', 1, row.id);
  assert.equal(row.cancellationReason, 'flee');
  const servant = Object.values(at).find((a) => a.servantOf);
  assert.ok(servant.hp > 0 && servant.hp < 500);
  assert.deepEqual(bond(w.character.statusEffects), [{ monsterId: 'mon_bear', hp: servant.hp, expiresAt: new Date(T0 + 900_000).toISOString() }]);
});

/** A shared battle of these actors, settled as the worker does; `flee`: at that tick. */
async function settle(battle, list, { flee = null, startAt = 0, monsterById = () => ({ xpReward: 7, drops: [] }) } = {}) {
  const result = simulateBattleV2(battle), victories = [], outbox = [];
  const row = { id: 'b', state: 'started', mapId: 'field', seed: 'seed', revision: 1, startAt: new Date(startAt), endAt: new Date(startAt + result.durationTicks * 500), snapshot: battle, log: JSON.parse(JSON.stringify(result)), result: { roster: [] } };
  const characters = Object.keys(list).map((id) => ({ id, hpCurrent: 1000, spCurrent: 1000, level: 7, xp: 500, dietLevels: {}, knownItemIds: [], statusEffects: list[id], currentMapId: 'field', status: 'grinding' }));
  const service = Object.create(SharedBattleService.prototype);
  Object.assign(service, { data: { getXpToNextLevel: () => 1e6, getMonsterById: monsterById, getItems: () => ({}), getGlobalItemDrops: () => null, getItemById: () => null }, inventory: { canFitInventoryDrop: async () => false }, quests: { recordBattleVictory: async (_m, c, kill) => { victories.push([c.id, kill.monsterId]); } } });
  const manager = {
    getRepository: () => ({ save: async (x) => x, create: (x) => x, findOneBy: async () => null, findOneByOrFail: async ({ id }) => characters.find((c) => c.id === id) }),
    query: async (sql, args) => { if (sql.startsWith('SELECT * FROM shared_battles')) return [row]; if (sql.startsWith('UPDATE shared_battles SET state=')) { row.state = args[1]; row.paid = JSON.parse(args[2]); } if (sql.startsWith('INSERT INTO party_outbox')) outbox.push(args); return []; },
  };
  const ctx = { characters, manager, now: flee === null ? 1e6 : startAt + flee * 500, party: { mapId: 'field' } };
  const again = () => service.resolve(ctx, row, async () => {});
  if (flee === null) await again(); else assert.equal(await service.attemptFlee(ctx, row, service.fleeCheckpoint(ctx, row), characters[0], async () => {}), true);
  await again();
  return { row, result, victories, outbox, after: Object.fromEntries(characters.map((c) => [c.id, JSON.parse(JSON.stringify(c))])) };
}

test('party: it crosses from settlement to settlement; its kills pay the party, it is paid nothing', async () => {
  const day = 1_900_000_000_000, persisted = [{ type: 'servant', monsterId: 'mon_wolf', hp: 150, expiresAt: new Date(day + 60_000).toISOString() }];
  const team = (list, at) => [necro('n', 5, 1, { o: { statusEffects: statusEffectsForBattle(list, at, 500) }, lines: [] }), hero('f', 4, 1)];
  const prowler = () => monster('m', 5, 9, { hp: 60, atk: 14 }, page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]));
  const one = await settle(input([...team(persisted, day), prowler()]), { n: persisted, f: [] }, { startAt: day });
  assert.deepEqual([one.row.state, one.result.outcome, Object.keys(one.row.paid.awards).sort(), one.row.paid.awards.n.xp + one.row.paid.awards.f.xp], ['resolved', 'win', ['f', 'n'], 7]);
  assert.deepEqual(one.victories.sort(), [['f', 'mon_m'], ['n', 'mon_m']]);
  const [first] = bond(one.after.n.statusEffects);
  assert.ok(first.hp > 0 && first.hp < 150);
  assert.equal(first.expiresAt, persisted[0].expiresAt);
  const two = await settle(input([...team(one.after.n.statusEffects, day + 20_333), prowler()]), { n: one.after.n.statusEffects, f: [] }, { startAt: day + 20_333 });
  assert.equal(joins(two.result)[0].actorStates[joins(two.result)[0].actorId].hp, first.hp);
  assert.deepEqual(bond(two.after.n.statusEffects).map((s) => [s.hp < first.hp, s.expiresAt]), [[true, persisted[0].expiresAt]]);
  const late = await settle(input([...team(one.after.n.statusEffects, day + 60_000), prowler()], { maxTicks: 500 }), { n: [], f: [] }).catch((error) => error);
  assert.ok(late instanceof Error || joins(late.result).length === 0);
  // Its owner fell while the party won.
  const fallen = await settle(input([necro('n', 5, 1, { souls: [bound('mon_wolf'), soul('mon_bear'), poison(2)], lines: [] }), hero('f', 4, 1, { atk: 10 }, page(attack)), prowler()]), { n: [], f: [] });
  assert.deepEqual([fallen.result.outcome, fallen.after.n.statusEffects.map((s) => s.type), fallen.after.n.status], ['win', ['poison'], 'town']);
});

test('party: a flight takes it along; a foe after the servant is outrun by its owner', async () => {
  const slow = (o) => monster('m', 5, 9, { hp: 1e6, maxHp: 1e6, atk: 20, moveSpeed: 0, ...o }, page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]));
  const team = () => [necro('n', 5, 1, { souls: [bound('mon_quiet')], lines: [], o: { moveSpeed: 1e6, moveSpeedBase: 1e6, statusEffects: [bound('mon_quiet')] } })];
  const { row, after, result } = await settle(input([...team(), slow()], { maxTicks: 60 }), { n: [] }, { flee: 20 });
  assert.equal(row.state, 'fled');
  const at = replayBattleV2(row.snapshot, 20).actorsAfter[servantOf(result)[0].id];
  assert.ok(at.hp > 0 && at.hp < 200);
  assert.deepEqual(bond(after.n.statusEffects).map((s) => s.hp), [at.hp]);
  const service = Object.create(SharedBattleService.prototype); service.event = async () => {};
  const battle = input([...team(), slow({ moveSpeed: 1e9 })], { maxTicks: 60 }), checkpoint = replayBattleV2(battle, 20);
  assert.equal(checkpoint.actorsAfter.m.targetId, servantOf(checkpoint)[0].id);
  battle.actors[0].snapshot.moveSpeed = 1;
  assert.equal(await service.attemptFlee({ now: 1, characters: [], manager: { getRepository: () => ({ save: async () => {} }) } }, { seed: 's', snapshot: battle }, checkpoint, { id: 'n', fleeAttemptIndex: 0 }, async () => {}), false);
});

test('both kinds of fight freeze the servants they may need, from the catalogue', async () => {
  const learned = own(skill('rod', 'necromancer'));
  const known = (id) => bestiary[id] ?? prey;
  const ids = (statusEffects, skills = {}) => Object.keys(shared.servantTemplates([hero('n', 0, 0, { statusEffects, ...skills }), monster('prey', 0, 9)], known) ?? {}).sort();
  assert.deepEqual([ids([]), ids([], learned), ids([soul('mon_wolf')], learned), ids([soul('mon_wolf')]), ids([bound('mon_bear')])], [[], ['mon_prey'], ['mon_prey', 'mon_wolf'], [], ['mon_bear']]);
  assert.equal(shared.servantTemplates([hero('n', 0, 0), monster('prey', 0, 9)], known), undefined, 'a fight without necromancers carries nothing new');
  // A foe made stronger by an event or a raid is raised as the catalogue has it.
  const solo = shared.simulateBattleV2Solo(stats(learned), def('mon_wolf', { hp: 9999, atk: 5 }), page(attack), 's', { statusEffectDefs: statuses, monsterById: known });
  assert.equal(solo.v2Input.definitions.servants.mon_wolf.snapshot.maxHp, 200);
  // The party's own builder.
  const inserted = [];
  const repo = { findOneBy: async (where) => (where.id === 'p' ? page(raiseLine) : { epoch: 0, mapKillCount: 0 }), findBy: async () => [], save: async (x) => x, create: (x) => x };
  const service = Object.create(SharedBattleService.prototype);
  Object.assign(service, {
    battle: { buildCharacterSnapshot: async () => ({ ...stats({ statusEffects: [soul('mon_wolf')], ...learned }), equippedWeaponTypes: ['rod'] }) },
    data: { getItems: () => ({}), getMonsterSkills: () => [], getStatusEffects: () => statusList, getMonstersInMap: () => [{ ...prey, hp: 2000, weight: 1 }], getMapById: () => ({ monsters: [] }), getMonsterById: known, getGlobalItemDrops: () => null, getItemById: () => null },
  });
  await service.start({ party: { id: 'P', mapId: 'field', leaderCharacterId: 'c' }, members: [{ characterId: 'c', orderIndex: 0 }], characters: [{ id: 'c', name: 'Ana', hpCurrent: 10, spCurrent: 10, activeGambitPageId: 'p', lastGrindStance: 'hunting' }], manager: { getRepository: () => repo, query: async (sql, args) => { if (sql.startsWith('INSERT INTO shared_battles')) inserted.push(args); return []; } } }, { dueAt: new Date(T0), seed: 'x' });
  const snapshot = JSON.parse(inserted[0][6]), log = JSON.parse(inserted[0][7]);
  assert.deepEqual([Object.keys(snapshot.definitions.servants).sort(), snapshot.actors.length], [['mon_prey', 'mon_wolf'], 2]);
  assert.equal(log.events.filter((e) => e.action === 'servant_join').length, 1);
});

test('the party history names it and never mistakes it for a foe or a member', () => {
  const battle = input([necro('n', 5, 1, { souls: ['mon_wolf'], actor: { name: 'Ana' } }), hero('f', 4, 1, {}, NONE, { name: 'Bia' }), monster('m', 5, 9, { hp: 100, atk: 5 }, page([{ id: 'foe_lowest_hp' }, { id: 'attack' }]), { name: 'Bat' })]);
  const log = simulateBattleV2(battle);
  const row = { id: 'b', mapId: 'field', state: 'resolved', startAt: new Date(0), endAt: new Date(1), snapshot: battle, log };
  const data = { getMonsterById: () => null, getMapById: () => null };
  assert.deepEqual([partyHistoryEntry(row, 'f', data).allies, partyHistoryEntry(row, 'f', data).monsterName], [['Ana'], 'Bat']);
  const events = partyBattleDetail(row, 'f', data).log.events;
  const blow = events.find((e) => e.action === 'attack' && e.actorServantOf);
  assert.deepEqual([blow.actor, blow.actorName, blow.actorServantOf, blow.targetName], ['ally', 'wolf', 'Ana', 'Bat']);
  assert.ok(events.every((e) => e.actorName !== 'Unknown' && e.targetName !== 'Unknown'));
});

// ---- the town ------------------------------------------------------------------------------------
const TOWN = 'map_town';
const luggage = () => [stands(300, 600), { type: 'necromastering', monsterId: 'mon_wolf', monsterLevel: 7, matkBonus: 5, mdefPercentBonus: 5 }];
const kinds = (character) => character.statusEffects.map((s) => s.type);
const world = { getMapById: (id) => (id ? { id, type: id.includes('town') ? 'town' : 'grind', name: id, coordinates: { x: { map_town: 0, exit: 1, field: 2, far: 3 }[id] ?? 9, y: 0 }, mapLength: 25, isClickable: true } : null), getMaps: () => ['map_town', 'exit', 'field', 'far'].map((id) => world.getMapById(id)), getItems: () => ({}), getItemById: () => null };
async function travel(character, rows = []) {
  const service = Object.create(MapService.prototype), quiet = async () => {};
  const characters = { findOne: async () => character, save: quiet }, battles = { find: async () => rows, delete: quiet };
  Object.assign(service, {
    characterRepo: { manager: { transaction: async (fn) => fn({ getRepository: (entity) => (entity === Character ? characters : battles) }) } },
    battleService: { withCharacterQueueLock: async (_id, fn) => fn(), publishQueueUpdated: quiet, removeBattleQueueJobs: quiet, queueBattles: quiet },
    dataService: world, equipmentService: { getEquipment: async () => [] }, mapPresenceService: { syncCharacter: quiet, countActiveGrinders: async () => 1 }, townRoster: { syncCharacter: quiet },
    logger: { log() {}, warn() {}, debug() {} }, enqueueTravelSchedule: quiet, scheduleStationaryActivity: quiet,
  });
  await service.advanceTravel(character.id, 1);
  return character;
}
const walker = (o, intent) => ({ id: 'w', status: 'grinding', savedTownMapId: TOWN, statusEffects: luggage(), str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5, level: 7, ...o, travelIntent: { generation: 1, segmentProgress: 0.999, lastAccruedAt: new Date(Date.now() - 100_000).toISOString(), lastDurationSeconds: 10, ...intent } });

test('town by travel and by warp, also only passing by: the servant is gone and the souls stay', async () => {
  mock.timers.setTime(T0);
  const home = await travel(walker({ currentMapId: 'exit' }, { kind: 'route', destinationMapId: TOWN, routeMapIds: ['exit', TOWN], segmentIndex: 0 }));
  assert.deepEqual([home.currentMapId, kinds(home)], [TOWN, ['necromastering']]);
  const warped = await travel(walker({ currentMapId: 'field' }, { kind: 'saved-town-teleport', destinationMapId: TOWN }));
  assert.deepEqual([warped.currentMapId, warped.status, kinds(warped)], [TOWN, 'town', ['necromastering']]);
  const through = await travel(walker({ currentMapId: 'field' }, { kind: 'saved-town-route-teleport', waypointMapId: TOWN, destinationMapId: 'exit' }));
  assert.deepEqual([through.currentMapId, through.status, kinds(through)], ['exit', 'grinding', ['necromastering']]);
  const road = await travel(walker({ currentMapId: 'far' }, { kind: 'route', destinationMapId: 'field', routeMapIds: ['far', 'field'], segmentIndex: 0, encounterDisabled: true }));
  if (road.currentMapId === 'field') assert.deepEqual(kinds(road), ['servant', 'necromastering'], 'it walks from field to field');
});

test('town by GM warp and by the party\'s move', async () => {
  const quiet = async () => {};
  const character = { id: 'w', userId: 'u', currentMapId: 'field', status: 'grinding', statusEffects: luggage() };
  const service = Object.create(MapService.prototype);
  const manager = { getRepository: () => ({ find: async () => [], delete: quiet, save: quiet }) };
  Object.assign(service, {
    gmTeleportMode: { assertEnabled: quiet }, dataService: world, logger: { warn() {} }, mapPresenceService: { syncCharacter: quiet }, scheduleStationaryActivity: quiet,
    battleService: { partyCoordinator: () => ({ serialized: async (_ids, fn) => fn({ characters: [character], manager, now: T0 }), prepareGmTeleport: quiet }), cancelPendingEncounterSearch: quiet, publishQueueUpdated: quiet },
  });
  await service.gmTeleport('u', 'w', 'far');
  assert.deepEqual(kinds(character), ['servant', 'necromastering']);
  await service.gmTeleport('u', 'w', TOWN);
  assert.deepEqual([character.currentMapId, kinds(character)], [TOWN, ['necromastering']]);
  const party = Object.create(PartyService.prototype); party.data = world; party.event = quiet;
  const member = { id: 'm', currentMapId: 'field', statusEffects: luggage() };
  await party.moveCharacter({ now: T0, manager }, member, 'far');
  assert.deepEqual(kinds(member), ['servant', 'necromastering']);
  await party.moveCharacter({ now: T0, manager }, member, TOWN);
  assert.deepEqual([member.status, kinds(member)], ['town', ['necromastering']]);
});

test('town by death: servant and souls are both gone; by a fight it could not win, only the servant', async () => {
  const killer = def('mon_prey', { hp: 1e6, atk: 1e6, moveSpd: 200, canMove: true, gambit: [{ conditions: [{ id: 'foe_highest_hp' }], action: { id: 'attack' } }] });
  const w = await hunting({ monsters: [killer], statusEffects: luggage(), lines: [] });
  const row = await w.finish();
  assert.deepEqual([row.outcome, row.hpAfter, w.character.status, w.character.statusEffects], ['loss', 0, 'town', []]);
  const idle = await hunting({ statusEffects: luggage(), lines: [attack] });
  const [first] = await idle.queue(); Object.assign(first, { outcome: 'loss', hpAfter: 5 });
  await idle.finish();
  assert.deepEqual([idle.character.status, kinds(idle.character)], ['town', ['necromastering']]);
});

test('a fight nobody won still leaves the souls kept in it, and never the servant', async () => {
  const w = await hunting({ statusEffects: luggage(), lines: [attack] });
  const [row] = await w.queue(), kept = [...luggage(), { ...luggage().find((s) => s.type === 'necromastering'), monsterId: 'mon_new' }];
  Object.assign(row, { outcome: 'loss', hpAfter: 5 }); row.log.finalCharacterStatusEffects = kept;
  await w.finish();
  assert.deepEqual(w.character.statusEffects.map((s) => [s.type, s.monsterId]), kept.filter((s) => s.type !== 'servant').map((s) => [s.type, s.monsterId]));
});

test('"missing status" can ask for Madness, a soul or a servant', () => {
  const catalog = read('gambit_catalog.json');
  const lists = catalog.conditions.filter((c) => JSON.stringify(c).includes('"venom_blade"'));
  assert.equal(lists.length, 6);
  for (const c of lists) for (const id of ['madness', 'necromastering', 'servant']) assert.ok(JSON.stringify(c).includes(`"${id}"`), `${c.id}: ${id}`);
});

test('town by the order given during a fight, by hunger, and by the start of the API', async () => {
  const asked = await hunting({ statusEffects: luggage(), lines: [attack], atk: 60 });
  asked.character.pendingMapTransition = { destinationMapId: TOWN, reason: 'town_request' };
  await asked.finish();
  assert.deepEqual([asked.character.currentMapId, asked.character.status, kinds(asked.character)], [TOWN, 'town', ['necromastering']]);
  const hungry = await hunting({ statusEffects: luggage(), lines: [attack], atk: 60 });
  hungry.character.activeFoodBuff = null; hungry.character.diet = [];
  await hungry.finish();
  assert.deepEqual([hungry.character.status, kinds(hungry.character)], ['town', ['necromastering']]);
  const starved = await hunting({ statusEffects: luggage(), lines: [attack] });
  starved.rows.length = 0; starved.service.getActiveDietFoodBuffs = () => [];
  await starved.service.queueBattles('c', 5);
  assert.deepEqual([starved.character.status, kinds(starved.character)], ['town', ['necromastering']]);
  const lost = await hunting({ statusEffects: luggage() });
  lost.character.pendingMapTransition = { destinationMapId: TOWN, reason: 'town_request' };
  const recovery = Object.assign(Object.create(BattleRecoveryService.prototype), { characterRepo: lost.characterRepo, battleQueueRepo: lost.queueRepo, dataService: lost.dataService, bullQueue: { getJobs: async () => [], getJob: async () => null, add: async () => {} }, logger: { warn() {} } });
  await recovery.reconcilePersistedQueueAndJobs();
  assert.deepEqual([lost.character.currentMapId, kinds(lost.character)], [TOWN, ['necromastering']]);
});

test('the start of the API settles what ended meanwhile and goes on with the servant as it was', async () => {
  const w = await hunting({ statusEffects: [stands(500, 900)] });
  const queue = await w.queue();
  mock.timers.setTime(+queue[1].endAt + 1000);
  w.restart();
  const recovery = Object.assign(Object.create(BattleRecoveryService.prototype), { characterRepo: w.characterRepo, battleQueueRepo: w.queueRepo, dataService: w.dataService, battleService: w.service, bullQueue: { getJobs: async () => [], getJob: async () => null, add: async () => {} }, logger: { log() {}, warn() {}, error(...args) { console.error(...args); } } });
  await recovery.reconcilePersistedQueueAndJobs();
  assert.equal(await recovery.resolveStaleBattles(), 2);
  assert.deepEqual(bond(w.character.statusEffects), bond(queue[1].log.finalCharacterStatusEffects));
  await recovery.topUpQueues();
  const next = await w.queue();
  assert.equal(next.length, 5);
  assert.equal(opening(next[0])[0].hp, bond(queue[1].log.finalCharacterStatusEffects)[0].hp);
});

(async () => {
  mock.timers.enable({ apis: ['Date'] });
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok - ${name}`); }
    catch (error) { failed++; console.error(`not ok - ${name}\n  ${error.stack.split('\n').slice(0, 14).join('\n  ')}`); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
