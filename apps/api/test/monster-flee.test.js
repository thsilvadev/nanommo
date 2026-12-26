// Direct-execution Node test: `node apps/api/test/monster-flee.test.js` (after building shared and api).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { simulateBattleV2, replayBattleV2, simulateBattleV2Solo, calculateFleeChancePercent, calculateMasteryXpAwards, calculateGroupMasteryXpAwards } = shared;
const POLICY = { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 };
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { IdleJournalService } = require('../dist/apps/api/src/modules/chat/chat-history.service');
const { partyHistoryEntry } = require('../dist/apps/api/src/modules/battle/party-battle-history');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((monster) => [monster.id, monster]));

// ---- catalogue ------------------------------------------------------------------
const fleeLine = (id) => monsters[id].gambit.find((line) => line.action.type === 'flee');
for (const [id, percent] of [['mon_bandit', 10], ['mon_kwaiouaranger', 15]]) {
  const line = fleeLine(id);
  assert.deepEqual(line.condition, { type: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: percent } }, id);
  assert.ok(Number.isInteger(line.action.prepareTicks) && line.action.prepareTicks > 0, `${id} has a preparation`);
  assert.ok(!line.action.disabled);
}

// ---- engine ---------------------------------------------------------------------
const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 100, maxSp: 100, atk: 20, matk: 20, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 100, moveSpeedBase: 100, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 150, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const attackLines = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
const idle = { lines: [] };
const castLines = (skillId) => ({ lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId } } }] });
const flee = (prepareTicks, value = 10, extra = {}) => [
  { priority: 1, condition: { type: 'self_hp', params: { comparator: 'lt', unit: 'percent', value } }, action: { type: 'flee', prepareTicks, ...extra } },
  { priority: 2, condition: { type: 'always' }, action: { type: 'attack' } },
];
const hero = (column, o = {}, gambits = idle, id = 'c', row = 5) => ({ id, kind: 'character', team: 'a', position: { row, column }, snapshot: stats(o), gambits, inventory: {} });
const foe = (o = {}, gambits = flee(10), id = 'm', row = 5, column = 5) => ({
  id, definitionId: 'mon_bandit', kind: 'monster', team: 'b', position: { row, column }, gambits, inventory: {}, attackIntervalTicks: 2, snapshot: stats({ hp: 5000, ...o }),
});
const input = (actors, seed = 's', skills = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks: 200, definitions: { skills, statuses }, actors,
});
const of = (result, action, actorId = 'm') => result.events.filter((e) => e.action === action && e.actorId === actorId);
const seedWhere = (make, want) => { for (let i = 0; i < 500; i++) { const result = simulateBattleV2(make(`s${i}`)); if (want(result)) return { result, seed: `s${i}` }; } throw new Error('no seed'); };

{ // thresholds, preparation, no attack while preparing
  for (const [hp, starts] of [[10000, 0], [9999, 1]]) assert.equal(of(simulateBattleV2(input([hero(4), foe({ hp })])), 'flee_start').length, starts, `hp ${hp}`);
  const ranger = monsters.mon_kwaiouaranger.gambit;
  for (const [hp, starts] of [[15000, 0], [14999, 1]]) assert.equal(of(simulateBattleV2(input([hero(4), foe({ hp }, ranger)])), 'flee_start').length, starts, `ranger ${hp}`);
  const { result } = seedWhere((seed) => input([hero(4), foe()], seed), (r) => of(r, 'flee_success').length === 1);
  const [start] = of(result, 'flee_start'), [done] = of(result, 'flee_success');
  assert.equal(start.tick, 0);
  assert.equal(start.payload.resolvesAtTick, 10);
  assert.equal(done.tick, 10);
  assert.equal(of(result, 'attack').length, 0, 'no attack while preparing');
  assert.deepEqual([result.outcome, result.termination, result.durationTicks], ['win', 'victory', 11]);
  assert.deepEqual(result.escapedActorIds, ['m']);
  assert.equal(result.actorsAfter.m.hp, 5000, 'its last state stays');
  assert.equal(done.payload.chancePercent, calculateFleeChancePercent(100, 100, 5));
}
{ // a failed attempt is the only one: it fights again
  const { result } = seedWhere((seed) => input([hero(4), foe()], seed), (r) => of(r, 'flee_fail').length === 1);
  assert.equal(of(result, 'flee_start').length, 1);
  assert.ok(of(result, 'attack').length > 0);
  assert.equal(result.escapedActorIds, undefined);
}
{ // stun, silence and push cancel it, once per fight
  const skill = (effect) => ({ target: 'foe', ranged: true, maxRange: 9, baseCastTicks: 8, spCost: 0, cooldownTicks: 0, damageType: 'physical', effect });
  const cases = [
    ['stun', skill({ type: 'physical_damage', atkMultiplier: 0.01, applyStatus: 'stun', statusChance: 1 }), {}],
    ['silence', skill({ type: 'apply_status', status: 'silence', durationTicks: 4 }), {}],
    ['displaced', skill({ type: 'physical_push', damagePerRank: 1, pushToRowEnd: true }), {}],
  ];
  for (const [cause, def] of cases) {
    const result = simulateBattleV2(input([hero(4, { skills: { s: 1 }, skillDefs: { s: def } }, castLines('s')), foe({}, flee(20))], 's', { s: def }));
    assert.equal(of(result, 'flee_start').length, 1, `${cause}: one attempt`);
    assert.equal(of(result, 'flee_cancel').length, 1, cause);
    assert.equal(of(result, 'flee_cancel')[0].payload.cause, cause);
    assert.equal(of(result, 'flee_success').length + of(result, 'flee_fail').length, 0, `${cause}: never resolves`);
  }
}
{ // current slows count on both sides
  const slow = [{ type: 'slow', appliedAtTick: 0, expiresAtTick: 1000, moveSpeedPenalty: 40 }];
  const chanceOf = (actors) => { const r = simulateBattleV2(input(actors)); return r.events.find((e) => ['flee_success', 'flee_fail'].includes(e.action)).payload.chancePercent; };
  assert.equal(chanceOf([hero(4), foe({ statusEffects: slow })]), calculateFleeChancePercent(60, 100, 5));
  assert.equal(chanceOf([hero(4, { statusEffects: slow }), foe()]), calculateFleeChancePercent(100, 60, 5));
  // The fastest living opponent is the one to outrun.
  assert.equal(chanceOf([hero(4, { moveSpeed: 70, moveSpeedBase: 70 }), hero(4, { moveSpeed: 130, moveSpeedBase: 130 }, idle, 'c2', 4), foe()]), calculateFleeChancePercent(100, 130, 5));
}
{ // death during the preparation is an ordinary kill
  const result = simulateBattleV2(input([hero(4, { atk: 100000 }, attackLines), foe({}, flee(100))]));
  assert.equal(of(result, 'flee_start').length, 1);
  assert.equal(result.outcome, 'win');
  assert.equal(result.actorsAfter.m.hp, 0);
  assert.equal(result.escapedActorIds, undefined);
}
{ // the last opponent falls to a status tick on the resolving tick: nothing left to escape from
  const poison = [{ type: 'poison', appliedAtTick: 0, expiresAtTick: 1000, damagePerTick: 100, damageIntervalTicks: 10, nextDamageAtTick: 10 }];
  for (let i = 0; i < 20; i++) {
    const result = simulateBattleV2(input([hero(4, { hp: 100, statusEffects: poison }), foe()], `dead${i}`));
    assert.equal(of(result, 'flee_start').length, 1);
    assert.equal(result.actorsAfter.c.hp, 0);
    assert.equal(of(result, 'flee_success').length + of(result, 'flee_fail').length, 0, 'no escape after the last ko');
    assert.equal(result.outcome, 'loss');
    assert.equal(result.escapedActorIds, undefined);
  }
}
{ // raid: the escaped one leaves, the fight goes on against the other
  const make = (seed) => input([hero(4, { atk: 100 }, attackLines), foe({}, flee(1)), foe({ hp: 1000, maxHp: 1000 }, [{ condition: { type: 'always' }, action: { type: 'attack' } }], 'm2', 6)], seed);
  const { result, seed } = seedWhere(make, (r) => r.escapedActorIds?.[0] === 'm');
  const done = of(result, 'flee_success')[0];
  const later = result.events.filter((e) => e.tick > done.tick);
  assert.ok(later.length && later.every((e) => !e.targetIds.includes('m') && e.actorId !== 'm' && !('m' in (e.actorStates ?? {}))), 'gone after its tick');
  assert.equal(result.actorsAfter.m2.hp, 0);
  assert.equal(result.outcome, 'win');
  assert.deepEqual(replayBattleV2(make(seed), 100000).escapedActorIds, ['m'], 'replay agrees');
}
{ // inputs frozen before this change never flee: the old disabled line, and a player's page cannot
  const old = [{ priority: 1, condition: { type: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 10 } }, action: { type: 'flee', disabled: true, note: 'Future FLEE mechanic; currently not executable' } }, { priority: 2, condition: { type: 'always' }, action: { type: 'attack' } }];
  const result = simulateBattleV2(input([hero(4), foe({ hp: 100 }, old)]));
  assert.equal(result.events.filter((e) => e.action.startsWith('flee')).length, 0);
  assert.equal(result.escapedActorIds, undefined);
  const cheat = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'flee', prepareTicks: 1 } }] };
  assert.equal(of(simulateBattleV2(input([hero(4, {}, cheat), foe({ hp: 100000 })])), 'flee_start', 'c').length, 0);
}

// ---- mastery ----------------------------------------------------------------------
{
  const sword = [{ category: 'sword', twoHanded: false }];
  const make = (seed) => input([hero(4, { atk: 10, masteryEquipment: sword }, attackLines), foe({}, flee(20))], seed);
  const { result, seed } = seedWhere(make, (r) => r.escapedActorIds?.length === 1);
  assert.ok(result.events.some((e) => e.action === 'attack' && e.actorId === 'c'), 'it was hit');
  assert.deepEqual(calculateGroupMasteryXpAwards(make(seed), result, POLICY).c, {}, 'nothing from an escape');
  const log = { header: { characterSnapshot: { masteryEquipment: sword }, escaped: ['monster'] }, events: [{ actor: 'character', target: 'monster', action: 'attack', hit: true }] };
  assert.deepEqual(calculateMasteryXpAwards(log, POLICY), {});
  const raid = { header: { ...log.header, raidMonsterId: 'mon_wolf' }, events: [...log.events, { actor: 'character', target: 'raid', action: 'attack', hit: true }] };
  assert.deepEqual(calculateMasteryXpAwards(raid, POLICY), { sword: POLICY.oneHandedAction }, 'only the one still there counts');
}

// ---- solo: queue, resolve, journal, history ----------------------------------------
const mob = (id, name, extra = {}) => ({ id, name, level: 1, hp: 30, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, atkSpeedTicks: 20, moveSpd: 0, isAggressive: true, xpReward: 100, drops: [], combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, gambit: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }], damageTakenMultiplier: { melee: 1, ranged: 1, magic: 1 }, weight: 100, ...extra });
const items = { monsterParts: [{ id: 'part_a', type: 'monster_part' }, { id: 'part_b', type: 'monster_part' }] };
// Always below the threshold and far faster than the hero: it starts at once and gets away.
const runner = mob('mon_bandit', 'Bandit', { hp: 1000, moveSpd: 10000, drops: [{ itemId: 'part_a', chance: 1 }], gambit: flee(1, 101) });
const wolf = mob('mon_wolf', 'Dire Wolf', { xpReward: 40, drops: [{ itemId: 'part_b', chance: 1 }] });
const byId = { mon_bandit: runner, mon_wolf: wolf };
const snapshot = { level: 1, hp: 1000, sp: 0, maxHp: 1000, maxSp: 0, atk: 20, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 5, dex: 5, luk: 5, attackSpeed: 200, castTimeReduction: 0, moveSpeed: 60, moveSpeedBase: 60, equippedWeaponTypes: [], masteryEquipment: [{ category: 'sword' }], skills: {}, skillDefs: {}, statusEffects: [], foodBuffs: [{ itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, remainingTicks: 7200 }] };

async function solo(raidChance, { main = runner, raider = wolf } = {}) {
  const queue = [], journal = [], quests = [];
  const food = { itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, expiresAt: new Date(Date.now() + 3600000).toISOString() };
  const character = { id: 'c', currentMapId: 'map', status: 'grinding', hpCurrent: 1000, spCurrent: 0, level: 1, xp: 500, gold: 7, str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5, statusEffects: [], diet: [], dietLevels: {}, activeFoodBuff: food, activeGambitPageId: 'p', lastGrindStance: 'hunting', encounterCycle: {}, gatheringCycle: {} };
  const counter = { epoch: 0, mapKillCount: 0, perMonsterKillCount: {} };
  let serial = 0;
  const repo = {
    create: (v) => v, save: async (v) => { if (!v.id) { v.id = `b${++serial}`; queue.push(v); } return v; },
    findOne: async ({ where }) => queue.find((b) => b.id === where.id) ?? null, find: async () => [], delete: async () => {},
  };
  const characters = { findOne: async () => character, save: async (v) => v };
  const counters = { findOne: async () => counter, save: async (v) => v };
  const manager = { getRepository: (e) => e.name === 'Character' ? characters : e.name === 'MapKillCounter' ? counters : repo };
  repo.manager = { transaction: async (work) => work(manager) };
  const service = Object.create(BattleService.prototype);
  Object.assign(service, {
    characterRepo: characters, battleQueueRepo: repo,
    gambitPageRepo: { findOne: async () => ({ lines: [{ priority: 1, conditions: [{ id: 'foe_nearest' }], action: { id: 'attack' } }] }) },
    getBattleQueue: async () => queue.filter((b) => !b.resolved), discardUnresolvedBattles: async () => {},
    mapPresenceService: { countActiveGrinders: async () => 1, syncCharacter: async () => {} },
    equipmentService: { getEquipment: async () => [], applyPendingEquipmentChanges: async () => false, calculateEquipmentStats: async () => ({ statBonus: {} }) },
    inventoryService: { getItemCount: async () => 0, removeItem: async () => {} },
    loadCombatantLoadout: async () => ({ weaponTypes: [], equipmentStats: { statBonus: {} }, skillDefs: {}, skills: {} }),
    buildCharacterSnapshot: async () => structuredClone(snapshot), buildAuthoritativeBattleSnapshot: async () => ({}), buildInventoryMap: async () => ({}),
    getOrCreateKillCounter: async () => counter, getActiveDietFoodBuffs: () => [food],
    dataService: { getMapById: (id) => ({ id, type: 'grind', monsters: [{ monsterId: main.id, presenceRate: 100, raid: { candidates: [{ monsterId: raider.id, chance: raidChance }] } }] }), getMonstersInMap: () => [main], getMonsterById: (id) => byId[id], getMonsterSkills: () => [], getStatusEffects: () => [], getItems: () => items, getItemById: (id) => items.monsterParts.find((i) => i.id === id) ?? null, getGlobalItemDrops: () => ({ drops: [] }), getWeaponBaseAttackTicks: () => 6, getXpToNextLevel: () => 100000 },
    bullQueue: { add: async () => {}, getJob: async () => null }, safePublishQueueUpdated: async () => {}, safePublishBattleResolved: async () => {},
    withCharacterQueueLock: async (_id, fn) => fn(), queueBattles: async () => [], invalidateAndRebuildFutureCombatQueue: async () => {},
    applyResolvedFoodState() {}, advanceResourceRegenCheckpoint() {}, tryAutoFeed: async () => [],
    grantBattleDropsBestEffort: async () => ({ inventoryBecameFull: false, discardedRareDrops: [], granted: [] }),
    questService: { recordBattleVictory: async (_m, _c, battle) => quests.push(battle.monsterId) },
    gatewayService: { publishItemsObtained: async () => {} }, notifications: { publish: async () => {} },
    idleJournal: new IdleJournalService({ claimJournalKey: async (_id, key) => !journal.some((r) => r.id === key), appendJournal: async (_id, row) => journal.push(row) }),
    logger: { log() {}, warn() {}, debug() {}, error() {} },
  });
  return { service, queue, journal, quests, character, counter };
}

async function soloCases() {
  const lone = await solo(0);
  await lone.service.queueBattlesLocked('c', 2);
  assert.equal(lone.queue.length, 2, 'the queue keeps going');
  assert.deepEqual(lone.queue.map((b) => b.sequenceIndex), [0, 1].map((i) => lone.queue[0].sequenceIndex + i));
  assert.notEqual(lone.queue[0].seedUsed, lone.queue[1].seedUsed, 'the encounter sequence advances');
  const [battle] = lone.queue;
  assert.deepEqual([battle.outcome, battle.xpGain, battle.goldGain, battle.drops], ['win', 0, 0, []]);
  assert.deepEqual(battle.log.header.escaped, ['monster']);
  assert.deepEqual(calculateMasteryXpAwards(battle.log, POLICY), {});
  const fleeEvent = battle.log.events.find((e) => e.action === 'flee_success');
  assert.equal(fleeEvent.actor, 'monster');
  assert.equal(await lone.service.resolveBattle(battle.id), true);
  assert.equal(await lone.service.resolveBattle(battle.id), false, 'a redelivered job changes nothing');
  assert.deepEqual([lone.character.xp, lone.character.gold, lone.character.status, lone.character.hpCurrent], [500, 7, 'grinding', battle.hpAfter]);
  assert.deepEqual(lone.quests, []);
  assert.deepEqual(lone.counter, { epoch: 0, mapKillCount: 1, perMonsterKillCount: {} }, 'sequence moves, no kill counted');
  assert.deepEqual(lone.journal.map((r) => r.message), ['Bandit got away.']);
  lone.service.partyBattleRows = async () => [];
  lone.service.battleQueueRepo.find = async () => lone.queue.filter((b) => b.resolved);
  const [entry] = await lone.service.getResolvedBattleHistory('c');
  assert.deepEqual([entry.outcome, entry.escaped, entry.xpGain], ['win', true, 0]);

  // A defeat in which the monster had also escaped reads as a defeat.
  battle.outcome = 'loss';
  assert.equal((await lone.service.getResolvedBattleHistory('c'))[0].escaped, false);

  // Party list: the query projects only part of the log, and the escape must be in that part.
  const log = { outcome: 'win', escapedActorIds: ['m'], events: [] };
  const listed = Object.create(BattleService.prototype);
  Object.assign(listed, { dataService: lone.service.dataService, battleQueueRepo: { find: async () => [], manager: { query: async (sql) => {
    const projected = /jsonb_build_object\((.*?)\) AS log|b\.log AS log/s.exec(sql);
    const keys = projected[1] ? [...projected[1].matchAll(/'(\w+)', b\.log->'\1'/g)].map((m) => m[1]) : Object.keys(log);
    return [{ id: 'sb', mapId: 'map', state: 'resolved', startAt: new Date(0), endAt: new Date(5000), actors: [{ id: 'm', kind: 'monster', definitionId: 'mon_bandit' }], log: Object.fromEntries(keys.map((key) => [key, log[key] ?? null])) }];
  } } } });
  const [row] = await listed.getResolvedBattleHistory('c');
  assert.deepEqual([row.outcome, row.escaped], ['win', true], 'list and detail agree');
  log.outcome = 'loss';
  assert.deepEqual((await listed.getResolvedBattleHistory('c')).map((r) => [r.outcome, r.escaped]), [['loss', false]]);

  // Raid in which the raider gets away and the main monster dies: the main one pays and is counted.
  const reversed = await solo(100, { main: wolf, raider: runner });
  await reversed.service.queueBattlesLocked('c', 1);
  const [mainKill] = reversed.queue;
  assert.deepEqual(mainKill.log.header.escaped, ['raid']);
  assert.deepEqual([mainKill.outcome, mainKill.drops.map((d) => d.itemId)], ['win', ['part_b']]);
  assert.ok(mainKill.xpGain > 0);
  await reversed.service.resolveBattle(mainKill.id);
  assert.deepEqual(reversed.quests, ['mon_wolf']);
  assert.deepEqual(reversed.counter.perMonsterKillCount, { mon_wolf: 1 });
  assert.deepEqual(reversed.journal.map((r) => r.message).filter((m) => m.endsWith('got away.')), ['Bandit got away.']);

  // Raid: only the one killed pays.
  const raid = await solo(100);
  await raid.service.queueBattlesLocked('c', 1);
  const [both] = raid.queue;
  assert.deepEqual(both.log.header.escaped, ['monster']);
  assert.equal(both.outcome, 'win');
  assert.deepEqual(both.drops.map((d) => d.itemId), ['part_b']);
  assert.equal(both.xpGain, shared.resolveRewards({ monster: wolf, mapId: 'map', outcome: 'win', items, killIndex: 0, seed: 'x', characterLevel: 1 }).xpGain);
  await raid.service.resolveBattle(both.id);
  assert.deepEqual(raid.quests, ['mon_wolf']);
  assert.deepEqual(raid.counter.perMonsterKillCount, {});
  raid.service.partyBattleRows = async () => [];
  raid.service.battleQueueRepo.find = async () => raid.queue.filter((b) => b.resolved);
  assert.equal((await raid.service.getResolvedBattleHistory('c'))[0].escaped, false);
}

// ---- party ------------------------------------------------------------------------
async function partyCase(withWolf) {
  const quests = [], events = [], counter = { epoch: 0, mapKillCount: 0, perMonsterKillCount: {} };
  const actors = [
    { ...hero(4, { atk: 20, masteryEquipment: [{ category: 'sword' }] }, attackLines), orderIndex: 0 },
    foe({ hp: 1000, maxHp: 1000 }, flee(1, 101), 'monster:c:0'),
    ...(withWolf ? [{ ...foe({ hp: 40, maxHp: 40 }, [{ condition: { type: 'always' }, action: { type: 'attack' } }], 'monster:c:1', 6), definitionId: 'mon_wolf' }] : []),
  ];
  actors[1].snapshot.moveSpeed = actors[1].snapshot.moveSpeedBase = 10000;
  const snapshotInput = { ...input(actors), rewardSnapshot: { items, globalItemDrops: [], monsters: byId } };
  const result = simulateBattleV2(snapshotInput);
  assert.deepEqual([result.outcome, result.escapedActorIds], ['win', ['monster:c:0']]);
  const row = { id: 'sb', state: 'started', mapId: 'map', seed: 's', startAt: new Date(0), endAt: new Date(10000), revision: 1, log: result, snapshot: snapshotInput, result: { roster: [{ characterId: 'c', monsterId: 'mon_bandit', killIndex: 0 }] } };
  const character = { id: 'c', level: 1, xp: 500, unspentAttributePoints: 0, hpCurrent: 100000, spCurrent: 100 };
  const proficiency = [];
  const manager = {
    query: async (sql, args) => { if (sql.startsWith('SELECT *')) return [row]; if (sql.includes('party_outbox')) events.push({ event: args[2], payload: JSON.parse(args[3]) }); return []; },
    getRepository: (e) => e.name === 'MapKillCounter' ? { findOneBy: async () => counter, save: async (v) => v }
      : e.name === 'WeaponProficiency' ? { findOneBy: async () => null, create: (v) => v, save: async (v) => proficiency.push(v) } : { save: async (v) => v },
  };
  const service = Object.create(SharedBattleService.prototype);
  Object.assign(service, {
    data: { getXpToNextLevel: () => 100000, getMonsterById: (id) => byId[id], getItems: () => items }, inventory: { canFitInventoryDrop: async () => false },
    quests: { recordBattleVictory: async (_m, _c, battle) => quests.push(battle.monsterId) }, applyBattleEndSplits: async () => [],
  });
  assert.equal(await service.resolve({ characters: [character], manager, now: 5000 }, row, async () => {}), true);
  const resolved = events.find((e) => e.event === 'battle:resolved').payload;
  const updated = events.find((e) => e.event === 'battle:sharedUpdated').payload;
  assert.equal(resolved.outcome, 'win');
  assert.deepEqual(updated.gotAway, ['mon_bandit']);
  assert.deepEqual(counter, { epoch: 0, mapKillCount: 1, perMonsterKillCount: {} });
  const xp = withWolf ? wolf.xpReward : 0;
  assert.equal(resolved.xpGain, xp); assert.equal(character.xp, 500 + xp);
  assert.deepEqual(quests, withWolf ? ['mon_wolf'] : []);
  assert.equal(proficiency.length, withWolf ? 1 : 0, 'mastery only against what was not let go');
  const history = partyHistoryEntry({ id: 'sb', mapId: 'map', state: 'resolved', startAt: row.startAt, endAt: row.endAt, snapshot: snapshotInput, log: result }, 'c', { getMonsterById: (id) => byId[id], getMapById: () => null });
  assert.equal(history.escaped, !withWolf);
}

async function partyRaiderEscapes() {
  const quests = [], counter = { epoch: 0, mapKillCount: 0, perMonsterKillCount: {} };
  const actors = [
    { ...hero(4, { atk: 20 }, attackLines), orderIndex: 0 },
    { ...foe({ hp: 40, maxHp: 40 }, [{ condition: { type: 'always' }, action: { type: 'attack' } }], 'monster:c:0'), definitionId: 'mon_wolf' },
    foe({ hp: 1000, maxHp: 1000 }, flee(1, 101), 'monster:c:1', 6),
  ];
  actors[2].snapshot.moveSpeed = actors[2].snapshot.moveSpeedBase = 10000;
  const snapshotInput = { ...input(actors), rewardSnapshot: { items, globalItemDrops: [], monsters: byId } };
  const result = simulateBattleV2(snapshotInput);
  assert.deepEqual([result.outcome, result.escapedActorIds], ['win', ['monster:c:1']]);
  const row = { id: 'sb', state: 'started', mapId: 'map', seed: 's', startAt: new Date(0), endAt: new Date(10000), revision: 1, log: result, snapshot: snapshotInput, result: { roster: [{ characterId: 'c', monsterId: 'mon_wolf', killIndex: 0 }] } };
  const character = { id: 'c', level: 1, xp: 500, unspentAttributePoints: 0, hpCurrent: 100000, spCurrent: 100 };
  const manager = {
    query: async (sql) => (sql.startsWith('SELECT *') ? [row] : []),
    getRepository: (e) => e.name === 'MapKillCounter' ? { findOneBy: async () => counter, save: async (v) => v } : { findOneBy: async () => null, create: (v) => v, save: async (v) => v },
  };
  const service = Object.create(SharedBattleService.prototype);
  Object.assign(service, {
    data: { getXpToNextLevel: () => 100000, getMonsterById: (id) => byId[id], getItems: () => items }, inventory: { canFitInventoryDrop: async () => false },
    quests: { recordBattleVictory: async (_m, _c, battle) => quests.push(battle.monsterId) }, applyBattleEndSplits: async () => [],
  });
  assert.equal(await service.resolve({ characters: [character], manager, now: 5000 }, row, async () => {}), true);
  assert.equal(character.xp, 500 + wolf.xpReward);
  assert.deepEqual(quests, ['mon_wolf']);
  assert.deepEqual(counter.perMonsterKillCount, { mon_wolf: 1 });
}

{ // "Foe is casting -> Throatchaser" sees the preparation and stops it, solo and party; without that line nothing changes
  // The Bandit these fights were recorded with (level 25 until 2026-12-25).
  const recorded = { ...monsters, mon_bandit: { ...monsters.mon_bandit, level: 25, moveSpd: 78, hp: 1366, atk: 91, matk: 61, def: 16, accuracy: 104, evasion: 115, critChance: 4.6, xpReward: 547 } };
  const { createHash } = require('node:crypto');
  const throatchaser = { ...read('skill_trees.json').trees.dagger.find((skill) => skill.id === 'throatchaser') };
  // Certain Silence: the chance by rank is Throatchaser's own test, not this one's.
  throatchaser.effect = { ...throatchaser.effect, statusChanceByRank: [1, 1, 1] };
  const own = { skills: { throatchaser: 3 }, skillDefs: { throatchaser }, equippedWeaponTypes: ['dagger'] };
  const counter = { priority: 1, conditions: [{ id: 'foe_casting' }], action: { id: 'use_skill', params: { skillId: 'throatchaser' } } };
  const page = (...lines) => ({ lines: lines.map((line, index) => ({ ...line, priority: index + 1 })) });
  const attack = attackLines.lines[0];
  // Just above the threshold, so the hero's own blows bring it down to the escape.
  const weak = (id) => { const maxHp = 1000; return { hp: 10 * fleeLine(id).condition.params.value + 30, maxHp }; };
  const options = { statusEffectDefs: statuses };
  const solo = (id, gambits, seed) => {
    const fresh = simulateBattleV2Solo(stats({ ...own, canMove: true, characterId: 'hero' }), recorded[id], gambits, seed, { ...options, stopAfterTick: 0 }).v2Input;
    const persistedInput = { ...fresh, actors: fresh.actors.map((actor) => (actor.kind === 'monster' ? { ...actor, snapshot: { ...actor.snapshot, ...weak(id) } } : actor)) };
    return simulateBattleV2Solo(persistedInput.actors[0].snapshot, recorded[id], gambits, seed, { ...options, persistedInput }).v2Result;
  };
  const party = (id, gambits, seed) => simulateBattleV2(input([hero(4, own, gambits), hero(4, {}, idle, 'c2', 4), foe(weak(id), monsters[id].gambit)], seed));
  // Recorded before the condition saw an escape.
  const golden = {
    'mon_bandit solo': '76d3a18bec8b6648060457115352305338cb93d9be0321d9a471946a84eaead6',
    'mon_bandit party': '720633f45f6fd44528ef0adc4f986179ead5ff343c41424bcbba7b00c0d217bb',
    'mon_kwaiouaranger solo': '84dcf903d2c761a7f4997f72a4ac8be4ff27984315021ccb0e0c9e1993f085bb',
    'mon_kwaiouaranger party': '228fac72e0a58cc8b5f9b1241b13e69aa2f12b9953cdef5f84614f10618c8d06',
  };
  for (const id of ['mon_bandit', 'mon_kwaiouaranger']) {
    for (const [mode, run] of [['solo', solo], ['party', party]]) {
      const label = `${id} ${mode}`;
      const kinds = (result) => result.events.filter((e) => e.action.startsWith('flee_')).map((e) => e.action);
      for (let i = 0; i < 20; i++) {
        const result = run(id, page(counter, attack), `counter${i}`);
        assert.deepEqual(kinds(result), ['flee_start', 'flee_cancel'], `${label}: Throatchaser stops the escape`);
        assert.equal(result.events.find((e) => e.action === 'flee_cancel').payload.cause, 'silence', label);
        assert.equal(result.escapedActorIds, undefined, label);
        assert.equal(result.outcome, 'win', label);
      }
      const plain = Array.from({ length: 5 }, (_, i) => run(id, page(attack), `golden${i}`));
      assert.ok(plain.every((result) => kinds(result)[0] === 'flee_start' && !kinds(result).includes('flee_cancel')), `${label}: nothing stops it without the line`);
      assert.equal(createHash('sha256').update(JSON.stringify(plain.map((result) => [result.outcome, result.durationTicks, result.events]))).digest('hex'), golden[label], `${label}: golden`);
    }
  }
}

(async () => {
  await soloCases();
  await partyRaiderEscapes();
  await partyCase(false);
  await partyCase(true);
  console.log('monster-flee passed');
})().catch((e) => { console.error(e); process.exitCode = 1; });
