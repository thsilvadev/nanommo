// Direct-execution Node test: `node apps/api/test/necromastery.test.js` (after building shared and api).
// Necromastery: the soul of a monster that fell, kept by whoever has the line "Foe: Status = KO" on its page.
const assert = require('node:assert/strict');
const { mock } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { EncounterClockService } = require('../dist/apps/api/src/modules/battle/encounter-clock.service');
const { GambitService } = require('../dist/apps/api/src/modules/gambit/gambit.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { loadArenaLooks } = require('../dist/apps/api/src/modules/party/party-arena');
const { TownRosterService } = require('../dist/apps/api/src/modules/presence/town-roster.service');
const { Character, BattleQueueEntry, MapKillCounter } = require('../dist/apps/api/src/database/entities');
const { simulateBattleV2, replayBattleV2, resolveRankScaledSkill, calculateGroupMasteryXpAwards, statusEffectsForBattle } = shared;

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const statusList = read('status_effects.json').statusEffects;
const statuses = Object.fromEntries(statusList.map((status) => [status.id, status]));
const items = Object.fromEntries(Object.values(read('items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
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
const ko = (scope) => ({ id: `${scope}_has_status`, params: { status: 'ko' } });
const attack = [foeAlive, { id: 'attack' }];
const NONE = { lines: [] };
const unit = (kind, team) => (id, row, column, o = {}, gambits = NONE, extra = {}) => ({ id, kind, team, position: { row, column }, snapshot: stats(o), gambits, inventory: {}, ...(kind === 'monster' ? { attackIntervalTicks: 2, definitionId: `mon_${id}` } : {}), ...extra });
const hero = unit('character', 'a'), rival = unit('character', 'b'), monster = unit('monster', 'b');
const necro = (id, row, column, { rank = 2, extra = [], o = {}, lines, actor = {} } = {}) =>
  hero(id, row, column, { ...own(skill('rod', 'necromastery', rank), ...extra), ...o }, page(...(lines ?? [[ko('foe'), use('necromastery')]])), actor);
/** Falls by itself at `tick`: nobody has to strike it. */
const doomed = (tick, o = {}) => ({ hp: 10, statusEffects: [{ type: 'poison', appliedAtTick: 0, expiresAtTick: 1000, damagePerTick: 10, damageIntervalTicks: 1000, nextDamageAtTick: tick, damageType: 'pure' }], ...o });
const input = (actors, { seed = 's', maxTicks = 40, version = {}, defs = {}, ...rest } = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1, ...version,
  seed, tickDurationMs: 500, maxTicks, definitions: { items, skills: defs, statuses }, actors, ...rest,
});
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, id = null) => of(result, 'use_skill', id).filter((e) => e.payload.skillId === 'necromastery');
const souls = (result, id) => result.actorsAfter[id].statusEffects.filter((s) => s.type === 'necromastering').map((s) => s.monsterId);
const soul = (monsterId, o = {}) => ({ type: 'necromastering', appliedAtTick: 0, monsterId, monsterLevel: 7, matkBonus: 5, mdefPercentBonus: 5, ...o });
const wait = () => monster('last', 0, 9);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- the capture --------------------------------------------------------------------
test('the soul of the last monster is kept before the victory is decided, for no SP, cast or recharge', () => {
  const result = fight([necro('n', 5, 1), monster('m', 5, 9, doomed(3))]);
  assert.deepEqual([result.termination, result.outcome], ['victory', 'win']);
  assert.deepEqual(uses(result).map((e) => [e.tick, e.actorId, e.targetIds[0], e.payload.hit, e.payload.damage, e.payload.spSpent, e.payload.cooldown, e.payload.gambitLineId]), [[3, 'n', 'm', true, 0, 0, undefined, 'l0']]);
  assert.deepEqual([of(result, 'cast_start').length, of(result, 'ko').length], [0, 1], 'nothing dies twice');
  const [status] = result.actorsAfter.n.statusEffects;
  assert.deepEqual([status.type, status.monsterId, status.monsterLevel, status.matkBonus, status.mdefPercentBonus, 'expiresAtTick' in status], ['necromastering', 'mon_m', 7, 5, 5, false]);
});

test('whoever strikes the blow: the necromancer itself, by basic attack or skill, or a friend', () => {
  const wisp = { ...now(skill('rod', 'wisp_flow')), maxRange: 10 };
  const capture = [ko('foe'), use('necromastery')];
  const cases = {
    attack: [necro('n', 5, 1, { o: { atk: 100 }, lines: [capture, attack] })],
    skill: [necro('n', 5, 1, { extra: [wisp], o: { matk: 100 }, lines: [[foeAlive, use('wisp_flow')], capture] })],
    friend: [necro('n', 5, 1), hero('f', 4, 1, { atk: 100 }, page(attack))],
  };
  for (const [name, team] of Object.entries(cases)) {
    const result = fight([...team, monster('m', 5, 9, { hp: 5 })]);
    assert.deepEqual([souls(result, 'n'), uses(result).length, result.termination], [['mon_m'], 1, 'victory'], name);
  }
});

test('it interrupts neither a cast nor the gauges of its owner', () => {
  const heal = { ...skill('rod', 'light_of_heaven'), baseCastTicks: 10 };
  const run = (lines) => fight([necro('n', 5, 1, { extra: [heal], lines }), monster('m', 5, 9, doomed(4)), wait()], { maxTicks: 30 });
  const cast = [always, use('light_of_heaven')];
  const result = run([cast, [ko('foe'), use('necromastery')]]), without = run([cast]);
  assert.equal(uses(result)[0].tick, 4);
  const healing = (r) => of(r, 'use_skill').filter((e) => e.payload.skillId === 'light_of_heaven').map((e) => e.tick);
  assert.ok(healing(result).length > 0);
  assert.deepEqual(healing(result), healing(without));
});

test('two necromancers: one soul each, once; mastery counts one skill use each', () => {
  const actors = [necro('n1', 5, 1), necro('n2', 4, 1, { rank: 1 }), hero('f', 3, 1), monster('m', 5, 9, doomed(3))];
  const battle = input(actors), result = simulateBattleV2(battle);
  assert.deepEqual(['n1', 'n2', 'f'].map((id) => souls(result, id)), [['mon_m'], ['mon_m'], []]);
  assert.deepEqual(uses(result).map((e) => e.actorId).sort(), ['n1', 'n2']);
  const xp = calculateGroupMasteryXpAwards(battle, result, { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 });
  assert.deepEqual([xp.n1, xp.n2, xp.f], [{ rod: 1 }, { rod: 1 }, {}]);
});

test('never from a player, a servant, a monster that got away, a mini-boss or a boss', () => {
  const line = { lines: [{ priority: 1, conditions: [{ id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }], action: { id: 'flee', params: { prepareTicks: 1 } } }] };
  const foes = {
    player: rival('m', 5, 9, doomed(3)),
    servant: monster('m', 5, 9, doomed(3), NONE, { servantOf: 'x' }),
    miniboss: monster('m', 5, 9, doomed(3), NONE, { rank: 'miniboss' }),
    boss: monster('m', 5, 9, doomed(3), NONE, { rank: 'boss' }),
  };
  for (const [name, foe] of Object.entries(foes)) {
    const result = fight([necro('n', 5, 1), foe]);
    assert.deepEqual([of(result, 'ko').length, souls(result, 'n'), uses(result).length], [1, [], 0], name);
  }
  const away = fight([necro('n', 5, 1), monster('m', 5, 9, { hp: 10, moveSpeed: 1000, moveSpeedBase: 1000 }, line)], { foesFleeAtTick: 5 });
  assert.deepEqual([away.escapedActorIds, souls(away, 'n'), uses(away).length], [['m'], [], 0]);
});

test('the rank of a monster comes from the catalogue, in both kinds of fight', async () => {
  const kill = (rank) => shared.simulateBattleV2Solo(stats({ atk: 100, ...own(skill('rod', 'necromastery')) }), { id: 'mon_x', name: 'X', level: 3, hp: 5, atk: 0, gambit: [], ...(rank ? { rank } : {}) },
    page([ko('foe'), use('necromastery')], attack), 's', { statusEffectDefs: statuses });
  assert.deepEqual(kill().statusEffectsAfter.map((s) => [s.monsterId, s.monsterLevel]), [['mon_x', 3]]);
  assert.deepEqual(kill('miniboss').statusEffectsAfter, []);
  assert.equal(kill('boss').v2Input.actors.find((a) => a.kind === 'monster').rank, 'boss');
});

test('full: the oldest gives way, and is told; rank 1 holds one', () => {
  const foes = [monster('m1', 5, 9, doomed(2)), monster('m2', 4, 9, doomed(4)), monster('m3', 3, 9, doomed(6)), wait()];
  const two = fight([necro('n', 5, 1), ...foes], { maxTicks: 12 });
  assert.deepEqual([souls(two, 'n'), of(two, 'status_expire', 'n').map((e) => [e.tick, e.payload.statusId])], [['mon_m2', 'mon_m3'], [[6, 'necromastering']]]);
  assert.equal(of(two, 'status_expire', 'n')[0].payload.replaced, true, 'the screens tell a swap from a loss');
  assert.deepEqual(souls(fight([necro('n', 5, 1, { rank: 1 }), ...foes], { maxTicks: 12 }), 'n'), ['mon_m3']);
  // The line may ask for less than what was learned; the page's rank is the one that counts.
  assert.deepEqual(souls(fight([necro('n', 5, 1, { lines: [[ko('foe'), use('necromastery', 1)]] }), ...foes], { maxTicks: 12 }), 'n'), ['mon_m3']);
});

test('two of the same monster are two souls, also at the same instant', () => {
  const twin = (id, row) => monster(id, row, 9, doomed(3), NONE, { definitionId: 'mon_wolf' });
  const result = fight([necro('n', 5, 1), twin('m1', 5), twin('m2', 4)]);
  assert.deepEqual([souls(result, 'n'), uses(result).length], [['mon_wolf', 'mon_wolf'], 2]);
});

test('blocked by stun and silence, and by what keeps its owner from using skills; the fallen keep nothing', () => {
  for (const type of ['stun', 'silence', 'frost_heart', 'invisible']) {
    const result = fight([necro('n', 5, 1, { o: { statusEffects: [{ type, appliedAtTick: 0, expiresAtTick: 5 }] } }), monster('m1', 5, 9, doomed(3)), monster('m2', 4, 9, doomed(8)), wait()], { maxTicks: 12 });
    assert.deepEqual([souls(result, 'n'), uses(result).map((e) => e.tick)], [['mon_m2'], [8]], type);
  }
  const fallen = fight([necro('n', 5, 1, { o: doomed(1) }), hero('f', 4, 1), monster('m', 5, 9, doomed(3))]);
  assert.deepEqual([souls(fallen, 'n'), uses(fallen).length], [[], 0]);
});

test('only by its line: with "Foe: KO", with its second condition, and switched on', () => {
  const run = (line, extra = {}) => fight([necro('n', 5, 1, { lines: [line] }), monster('m', 5, 9, { ...doomed(3), targetId: 'n', ...extra })]);
  const kept = (line, extra) => souls(run(line, extra), 'n').length;
  const cap = use('necromastery');
  const hp = (scope, comparator, value) => ({ id: `${scope}_hp`, params: { comparator, unit: 'percent', value } });
  assert.equal(kept([[ko('foe')], cap]), 1);
  assert.deepEqual([kept([[ko('foe'), hp('self', 'gt', 50)], cap]), kept([[ko('foe'), hp('self', 'lt', 50)], cap])], [1, 0]);
  assert.deepEqual([kept([[ko('foe'), { id: 'foe_has_status', params: { status: 'poison' } }], cap]), kept([[ko('foe'), { id: 'foe_has_status', params: { status: 'burn' } }], cap])], [1, 0], 'about the one that fell');
  for (const line of [[foeAlive], [always], [ko('ally')]]) assert.equal(kept([line, cap]), 0, JSON.stringify(line));
  assert.deepEqual(uses(fight([necro('n', 5, 1, { lines: [[foeAlive, cap]] }), wait()], { maxTicks: 10 })), [], 'never cast on the living');
  const off = necro('n', 5, 1); off.gambits.lines[0].enabled = false;
  assert.deepEqual(uses(fight([off, monster('m', 5, 9, doomed(3))])), []);
  assert.deepEqual(uses(fight([necro('n', 5, 1, { o: { skills: {}, skillDefs: {} } }), monster('m', 5, 9, doomed(3))])), [], 'not learned, or no Rod in hand');
});

test('the line does not choose where its owner starts the fight', () => {
  const place = (lines) => shared.placeBattleActors([necro('n', 0, 0, { o: { basicAttackRange: 0, combatStyle: 'melee' }, lines }), monster('m', 0, 0, { basicAttackRange: 0, combatStyle: 'melee' }, page(attack))]).map((a) => a.position);
  assert.deepEqual(place([[ko('foe'), use('necromastery')], attack]), place([attack]));
});

// ---- what a soul gives, and how it is lost ------------------------------------------------
test('each soul gives 5 MATK and 5 MDEF', () => {
  const wisp = { ...now(skill('rod', 'wisp_flow')), maxRange: 10 };
  const hit = (n, mdef = 0) => {
    const o = { matk: 100, mdefPercent: mdef, statusEffects: Array.from({ length: n }, (_, i) => soul(`mon_${i}`)) };
    const result = fight([hero('n', 5, 1, { ...own(wisp), ...o }, page([foeAlive, use('wisp_flow')])), monster('m', 5, 9, { hp: 1e6, maxHp: 1e6, matk: 1e6, basicAttackDamageType: 'magic', atk: 1e6 }, page(attack))], { maxTicks: 6 });
    return { out: of(result, 'use_skill', 'n')[0].payload.damage, taken: of(result, 'attack', 'm')[0]?.payload.damage };
  };
  const raw = (matk) => fight([hero('n', 5, 1, { ...own(wisp), matk }, page([foeAlive, use('wisp_flow')])), monster('m', 5, 9, { hp: 1e6, maxHp: 1e6 })], { maxTicks: 1 }).events.find((e) => e.action === 'use_skill').payload.damage;
  assert.deepEqual([hit(1).out, hit(2).out], [raw(105), raw(110)]);
  const [bare, one, two] = [0, 1, 2].map((n) => hit(n).taken);
  assert.ok(bare > 0);
  assert.deepEqual([one / bare, two / bare].map((x) => Math.round(x * 100)), [95, 90]);
});

test('Dispel from a foe takes them all; the fall takes them too, and neither the Fairy nor Life Blow brings them back', () => {
  const held = { statusEffects: [soul('mon_a'), soul('mon_b')] };
  const dispelled = fight([hero('n', 5, 1, held), rival('x', 5, 5, own(now(skill('rod', 'dispel', 2))), page([foeAlive, use('dispel')]))], { maxTicks: 2 });
  assert.deepEqual(souls(dispelled, 'n'), []);
  const dying = () => doomed(2, { statusEffects: [...held.statusEffects, ...doomed(2).statusEffects] });
  const fairy = fight([{ ...hero('n', 5, 1, dying(), page([ko('self'), { id: 'use_item', params: { itemId: 'fairy_in_a_bottle', target: 'self' } }])), inventory: { fairy_in_a_bottle: 1 } }, wait()], { maxTicks: 6 });
  assert.deepEqual([of(fairy, 'revive').length, fairy.actorsAfter.n.hp > 0, souls(fairy, 'n')], [1, true, []]);
  const blow = fight([hero('n', 5, 1, dying()), hero('h', 4, 1, own(now(skill('rod', 'life_blow'))), page([ko('ally'), use('life_blow')])), wait()], { maxTicks: 6 });
  assert.deepEqual([of(blow, 'revive').length, souls(blow, 'n')], [1, []]);
  const tea = fight([hero('n', 5, 1, dying()), { ...hero('h', 4, 1, {}, page([ko('ally'), { id: 'use_item', params: { itemId: 'super_tonic_sapupema_tea', target: 'ally' } }])), inventory: { super_tonic_sapupema_tea: 1 } }, wait()], { maxTicks: 6 });
  assert.deepEqual([of(tea, 'revive').length, souls(tea, 'n')], [1, []]);
});

test('a fight without the new pieces is the same, and a replay stops where it was', () => {
  const actors = () => [necro('n', 5, 1, { o: { atk: 30 }, lines: [[ko('foe'), use('necromastery')], attack] }), monster('m', 5, 9, { hp: 100, atk: 10 }, page(attack)), wait()];
  const whole = fight(actors()), part = replayBattleV2(input(actors()), 12);
  assert.deepEqual(part.events, whole.events.filter((e) => e.tick <= 12));
  const plain = (lines) => fight([hero('n', 5, 1, { atk: 30 }, page(...lines)), monster('m', 5, 9, { hp: 100, atk: 10 }, page(attack))]).events.map(({ payload: { gambitLineId, ...payload }, ...e }) => ({ ...e, payload }));
  assert.deepEqual(plain([[ko('foe'), use('necromastery')], attack]), plain([attack]));
});

// ---- the Gambit ---------------------------------------------------------------------
test('the page takes Necromastery only with Foe: KO, alone or with a second condition', async () => {
  const skills = Object.values(trees.trees).flat();
  const service = Object.create(GambitService.prototype);
  service.dataService = { getSkillById: (id) => skills.find((s) => s.id === id) ?? null, getSkillTrees: () => trees, getItemById: (id) => items[id] ?? null, getStatusEffects: () => statusList, getGambitCatalog: () => read('gambit_catalog.json'), getItems: () => read('items.json') };
  const errors = async (conditions, action = use('necromastery')) => (await service.validateGambitLine({ priority: 1, conditions: [conditions].flat(), action })).errors.map((e) => e.message);
  for (const line of [ko('foe'), [ko('foe'), always], [always, ko('foe')], [ko('foe'), foeAlive]]) assert.deepEqual(await errors(line), [], JSON.stringify(line));
  for (const line of [foeAlive, always, ko('ally'), ko('self'), [foeAlive, always]]) assert.ok((await errors(line)).length > 0, JSON.stringify(line));
  assert.deepEqual(await errors(ko('foe'), { id: 'attack' }), [], 'other lines are as before');
});

// ---- between fights ---------------------------------------------------------------------
const MAP = 'map_field';
const hunted = ['mon_a', 'mon_b'].map((id) => ({
  id, name: id, level: 4, hp: 30, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, atkSpeedTicks: 20, moveSpd: 10, isAggressive: false, xpReward: 1, drops: [],
  combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, gambit: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }], weight: 25,
}));
function table(rows, prefix) {
  let serial = 0;
  const matches = (row, where) => Object.entries(where).every(([key, value]) => (value && value._type === 'in' ? value._value.includes(row[key]) : row[key] === value));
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
/** The real queue and settlement over arrays: what the database would hold goes through JSON. */
async function hunting({ statusEffects = [], monsters = hunted, hp = 1000, rank = 2 } = {}) {
  mock.timers.setTime(1_800_000_000_000);
  const rows = [], counters = [], clocks = clockDb(), quiet = async () => {};
  const food = { itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, expiresAt: '2099-01-01T00:00:00.000Z' };
  const character = {
    id: 'c', currentMapId: MAP, status: 'grinding', hpCurrent: hp, spCurrent: 1000, level: 4, xp: 0, gold: 0, str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5, statusEffects, activeFoodBuff: food, diet: [],
    dietLevels: {}, activeGambitPageId: 'p', lastGrindStance: 'hunting', encounterCycle: {}, gatheringCycle: { progress: 0 }, savedTownMapId: 'map_town', stateVersion: 1,
  };
  const queueRepo = table(rows, 'battle-'), counterRepo = table(counters, 'counter-'), characterRepo = table([character], 'c');
  counterRepo.createQueryBuilder = () => { const q = { insert: () => q, into: () => q, orIgnore: () => q, values: (value) => { q.value = value; return q; }, execute: async () => counterRepo.save({ ...q.value }) }; return q; };
  const manager = { ...clocks.manager, getRepository: (entity) => ({ [Character.name]: characterRepo, [BattleQueueEntry.name]: queueRepo, [MapKillCounter.name]: counterRepo })[entity.name] };
  for (const repo of [queueRepo, characterRepo]) repo.manager = { transaction: async (fn) => fn(manager) };
  const gambit = page([ko('foe'), use('necromastery')], attack);
  const boot = () => Object.assign(Object.create(BattleService.prototype), {
    QUEUE_DEPTH_TARGET: 5, encounterClocks: new EncounterClockService(clocks), characterRepo, battleQueueRepo: queueRepo, mapKillCounterRepo: counterRepo,
    dataService: {
      getMapById: (id) => ({ id, type: id === 'map_town' ? 'town' : 'grind', monsters: monsters.map((m) => ({ monsterId: m.id })) }), getMonstersInMap: () => monsters, getMonsterById: (id) => monsters.find((m) => m.id === id),
      getMonsterSkills: () => [], getStatusEffects: () => statusList, getItems: () => ({}), getItemById: () => null, getGlobalItemDrops: () => ({ drops: [] }), getWeaponBaseAttackTicks: () => 6, getXpToNextLevel: () => 1e9,
    },
    gambitPageRepo: { findOne: async () => gambit }, mapPresenceService: { countActiveGrinders: async () => 1, syncCharacter: quiet }, partyCoordinator: () => null,
    equipmentService: { getEquipment: async () => [], applyPendingEquipmentChanges: async () => false }, questService: { recordBattleVictory: quiet },
    loadCombatantLoadout: async () => ({ weaponTypes: [], equipmentStats: { statBonus: {} }, skillDefs: {}, skills: {} }),
    buildCharacterSnapshot: async (_c, hpNow) => ({ ...stats({ hp: hpNow, atk: 40, attackSpeed: 200, moveSpeed: 120, moveSpeedBase: 120, canMove: true, ...own(skill('rod', 'necromastery', rank)) }), foodBuffs: [{ itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, remainingTicks: 1e6 }] }),
    buildInventoryMap: async () => ({}), buildAuthoritativeBattleSnapshot: async () => ({}), getActiveDietFoodBuffs: () => [food], tryAutoFeed: async () => [],
    pauseTravelProgressForSpeedMutation: quiet, resumeTravelProgressAfterSpeedMutation: quiet, withCharacterQueueLock: async (_id, fn) => fn(), applyMasteryRewards: quiet,
    applyResolvedFoodState() {}, advanceResourceRegenCheckpoint() {}, grantBattleDropsBestEffort: async () => null, publishCommittedBattleJournal: quiet, bullQueue: { add: quiet, getJob: async () => null },
    safePublishQueueUpdated: quiet, safePublishBattleResolved: quiet, safePublishCharacterDied: quiet, publishQueueUpdated: quiet, removeBattleQueueJobs: quiet, logger: { log() {}, warn() {}, debug() {}, error() {} },
  });
  const w = { rows, character, service: boot(), restart: () => { w.service = boot(); character.statusEffects = JSON.parse(JSON.stringify(character.statusEffects)); } };
  w.queue = () => w.service.getBattleQueue('c', 100);
  w.finish = async () => {
    const [first] = await w.queue(); mock.timers.setTime(Math.max(Date.now(), +first.endAt));
    await w.service.resolveBattle(first.id); await w.service.resolveBattle(first.id); return first;
  };
  await w.service.queueBattles('c', 5);
  return w;
}
const kept = (list) => list.filter((s) => s.type === 'necromastering').map((s) => s.monsterId);
const startsWith = (row) => kept(row.startingSnapshot.snapshot.statusEffects);

test('solo: the queue made ahead carries them from fight to fight, never one more nor one less', async () => {
  const w = await hunting();
  const queue = await w.queue();
  assert.equal(queue.length, 5);
  const seen = [];
  for (const row of queue) { assert.deepEqual(startsWith(row), seen.slice(-2)); seen.push(row.monsterId); }
  const twins = await hunting({ monsters: [hunted[0]] });
  assert.deepEqual((await twins.queue()).map((row) => startsWith(row).length), [0, 1, 2, 2, 2], 'two of the same monster');
  // Settled twice each (Bull delivers again), the API started again and the page saved in between.
  for (const [i, monsterId] of seen.slice(0, 3).entries()) {
    await w.finish();
    const expected = seen.slice(0, i + 1).slice(-2);
    assert.deepEqual([kept(w.character.statusEffects), expected.at(-1)], [expected, monsterId]);
    w.restart();
    await w.service.runFutureCombatMutation('c', async () => {});
    assert.deepEqual(startsWith((await w.queue())[0]), expected);
  }
  assert.ok(w.character.statusEffects.every((s) => !s.expiresAt && !('expiresAtTick' in s)), 'they never run out');
  assert.deepEqual(kept(statusEffectsForBattle(w.character.statusEffects, Date.now() + 90 * 86400_000, 500)).length, 2);
});

test('solo: death takes them, the ones brought from earlier fights included, and what else ends at the fall', async () => {
  const killer = { ...hunted[0], atk: 1e6, hp: 1e6, moveSpd: 200 };
  const w = await hunting({ monsters: [killer], statusEffects: [{ ...soul('mon_old') }, { type: 'madness', foesMdefPenalty: 3, expiresAt: '2099-01-01T00:00:00.000Z' }, { type: 'war_cry_def', defBonus: 1, expiresAt: '2099-01-01T00:00:00.000Z' }] });
  assert.deepEqual(startsWith((await w.queue())[0]), ['mon_old']);
  await w.finish();
  assert.deepEqual([w.character.status, w.character.statusEffects.map((s) => s.type)], ['town', ['war_cry_def']]);
});

test('party: two fights in a row, through the settlement of each', async () => {
  const run = async (actors, statusEffects) => {
    const battle = input(actors), result = simulateBattleV2(battle);
    const row = { id: 'b', state: 'started', mapId: 'field', seed: 'seed', revision: 1, startAt: new Date(0), endAt: new Date(result.durationTicks * 500), snapshot: battle, log: JSON.parse(JSON.stringify(result)), result: { roster: [] } };
    const characters = Object.keys(statusEffects).map((id) => ({ id, hpCurrent: 1000, spCurrent: 1000, level: 1, xp: 500, dietLevels: {}, knownItemIds: [], statusEffects: statusEffects[id] }));
    const service = Object.create(SharedBattleService.prototype);
    Object.assign(service, { data: { getXpToNextLevel: () => 1000, getMonsterById: () => ({ xpReward: 0, drops: [] }), getItems: () => ({}), getGlobalItemDrops: () => null, getItemById: () => null }, inventory: { canFitInventoryDrop: async () => false }, quests: { recordBattleVictory: async () => {} } });
    const manager = {
      getRepository: () => ({ save: async (x) => x, create: (x) => x, findOneBy: async () => null, findOneByOrFail: async ({ id }) => characters.find((c) => c.id === id) }),
      query: async (sql, args) => { if (sql.startsWith('SELECT * FROM shared_battles')) return [row]; if (sql.startsWith('UPDATE shared_battles SET state=')) row.state = args[1]; return []; },
    };
    await service.resolve({ characters, manager, now: 1e6 }, row, async () => {});
    return Object.fromEntries(characters.map((c) => [c.id, JSON.parse(JSON.stringify(c.statusEffects))]));
  };
  const carry = (list) => ({ o: { statusEffects: statusEffectsForBattle(list, 2e6, 500) } });
  const twin = (tick) => monster('m', 5, 9, doomed(tick), NONE, { definitionId: 'mon_wolf' });
  const first = await run([necro('n1', 5, 1), necro('n2', 4, 1, { rank: 1 }), twin(3)], { n1: [], n2: [] });
  assert.deepEqual([kept(first.n1), kept(first.n2)], [['mon_wolf'], ['mon_wolf']]);
  const second = await run([necro('n1', 5, 1, carry(first.n1)), necro('n2', 4, 1, { rank: 1, ...carry(first.n2) }), twin(3)], first);
  assert.deepEqual([kept(second.n1), kept(second.n2)], [['mon_wolf', 'mon_wolf'], ['mon_wolf']]);
  const dead = await run([necro('n1', 5, 1, { o: { ...doomed(1), statusEffects: [...carry(second.n1).o.statusEffects, ...doomed(1).statusEffects] } }), necro('n2', 4, 1, { rank: 1, ...carry(second.n2) }), twin(3)], second);
  assert.deepEqual([kept(dead.n1), kept(dead.n2)], [[], ['mon_wolf']]);
});

test('town and party: everyone is told how many there are, not whose', async () => {
  const two = [soul('mon_a'), soul('mon_b'), { type: 'rage' }];
  const service = Object.create(TownRosterService.prototype);
  service.dataService = { getItemById: () => null };
  const row = (statusEffects) => ({ id: '00000000-0000-0000-0000-000000000001', name: 'N', level: 1, lastSeenAt: new Date(0), statusEffects });
  const entry = service.toEntry(row(two), null, true);
  assert.equal(entry.souls, 2);
  assert.ok(!JSON.stringify(entry).includes('mon_a'));
  for (const none of [[], null, undefined, [{ type: 'rage' }]]) assert.equal(service.toEntry(row(none), null, true).souls, 0);
  service.characterRepo = { query: async () => [] };
  assert.equal(service.toEntry(await service.rowOf(row(two)), null, true).souls, 2);
  const looks = await loadArenaLooks(async (sql) => { assert.match(sql, /c\."statusEffects"/); return [{ id: 'x', appearance: { v: 1 }, statusEffects: two }, { id: 'y', appearance: { v: 1 }, statusEffects: [] }]; }, ['x', 'y'], () => null);
  assert.deepEqual([looks.get('x').souls, looks.get('y').souls], [2, 0]);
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
