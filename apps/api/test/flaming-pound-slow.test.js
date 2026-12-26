// Direct-execution Node test: `node apps/api/test/flaming-pound-slow.test.js` (after building shared and api).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const statusList = read('status_effects.json').statusEffects;
const statuses = Object.fromEntries(statusList.map((status) => [status.id, status]));
const skills = Object.fromEntries(read('skill_trees.json').monsterSkills.map((skill) => [skill.id, skill]));
const POUND = 'monster_skill_flaming_pound';
const oldPound = { ...skills[POUND], effects: [{ type: 'status_on_basic_hit', applyStatus: 'burn', statusChance: 0.2 }] };

const stats = (o = {}) => ({
  level: 1, hp: 100000, maxHp: 100000, sp: 100, maxSp: 100, atk: 20, matk: 20, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 5,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 150, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const attackLines = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
function fight({ pound = skills[POUND], seed = 'pound', maxTicks = 100, hero = {}, column = 8, lines = [] } = {}) {
  return shared.simulateBattleV2({
    version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
    seed, tickDurationMs: 500, maxTicks, definitions: { items: {}, skills: { [POUND]: pound }, statuses },
    actors: [
      { id: 'c', kind: 'character', team: 'a', position: { row: 5, column }, snapshot: stats(hero), gambits: { lines }, inventory: {} },
      { id: 'm', definitionId: 'mon_flamingtreant', kind: 'monster', team: 'b', position: { row: 5, column: 9 }, gambits: attackLines.lines, inventory: {}, attackIntervalTicks: 4,
        snapshot: stats({ passiveSkills: [POUND] }) },
    ],
  });
}
const applied = (result, id) => result.events.filter((e) => e.action === 'status_apply' && e.payload.statusId === id);
const speedOf = (statusEffects) => fight({ maxTicks: 1, column: 1, lines: attackLines.lines, hero: { moveSpeed: 100, moveSpeedBase: 100, canMove: true, statusEffects } }).actorsAfter.c.moveSpeed;
const timed = (type, extra = {}) => ({ type, appliedAtTick: 0, expiresAtTick: 1000, ...extra });

(async () => {
  // ---- the catalogue ----------------------------------------------------------------
  assert.deepEqual(
    (({ stackable, reapplication, statusDurationTicks, moveSpeedPenalty, polarity }) => ({ stackable, reapplication, statusDurationTicks, moveSpeedPenalty, polarity }))(statuses.heavy_slow ?? {}),
    { stackable: false, reapplication: 'refresh', statusDurationTicks: 50, moveSpeedPenalty: 70, polarity: 'debuff' },
  );

  // ---- one roll, two statuses --------------------------------------------------------
  {
    // The blow that procs is recorded after its statuses, so it is counted through `procs`.
    let hits = 0, procs = 0;
    for (let i = 0; i < 300; i++) {
      const result = fight({ seed: `pound:${i}` });
      const burns = applied(result, 'burn'), slows = applied(result, 'heavy_slow');
      assert.deepEqual(slows.map((e) => e.tick), burns.map((e) => e.tick), 'always together');
      const first = result.events.findIndex((e) => e.action === 'status_apply');
      hits += result.events.slice(0, first < 0 ? undefined : first).filter((e) => e.action === 'attack' && e.actorId === 'm' && e.payload.hit).length;
      procs += first < 0 ? 0 : 1;
    }
    assert.ok(Math.abs(procs / (hits + procs) - 0.3) < 0.04, `30% of the hits, got ${procs}/${hits + procs}`);

    const short = fight({ seed: 'pound:len', maxTicks: 40, pound: { ...skills[POUND], effects: [{ ...skills[POUND].effects[0], statusChance: 1 }] } });
    const carried = short.actorsAfter.c.statusEffects;
    for (const type of ['burn', 'heavy_slow']) {
      const status = carried.find((s) => s.type === type);
      assert.equal(status.expiresAtTick - status.appliedAtTick, 50, `${type} lasts 25 s`);
    }
    // The second status draws nothing: at the same chance the fight is the same with or without it.
    for (let i = 0; i < 20; i++) {
      const effects = [{ type: 'status_on_basic_hit', applyStatus: 'burn', statusChance: 0.3 }];
      const without = fight({ seed: `pound:draw:${i}`, pound: { ...skills[POUND], effects } });
      const withSlow = fight({ seed: `pound:draw:${i}` });
      assert.deepEqual(withSlow.events.filter((e) => e.payload.statusId !== 'heavy_slow').map((e) => [e.tick, e.action, e.payload.statusId, e.payload.damage]),
        without.events.map((e) => [e.tick, e.action, e.payload.statusId, e.payload.damage]));
    }
  }

  // ---- an input frozen before this change --------------------------------------------
  {
    let hits = 0, procs = 0;
    for (let i = 0; i < 300; i++) {
      const result = fight({ seed: `old:${i}`, pound: oldPound });
      assert.equal(applied(result, 'heavy_slow').length, 0);
      const first = result.events.findIndex((e) => e.action === 'status_apply');
      hits += result.events.slice(0, first < 0 ? undefined : first).filter((e) => e.action === 'attack' && e.actorId === 'm' && e.payload.hit).length;
      procs += first < 0 ? 0 : 1;
    }
    assert.ok(Math.abs(procs / (hits + procs) - 0.2) < 0.04, `its own 20%, got ${procs}/${hits + procs}`);
  }

  // ---- slow and heavy_slow do not add up; everything else still does ------------------
  const both = [timed('slow', { moveSpeedPenalty: 50 }), timed('heavy_slow', { moveSpeedPenalty: 70 })];
  assert.equal(speedOf(both), 30, 'approach: 70, not 120');
  assert.equal(speedOf([timed('slow', { moveSpeedPenalty: 50 }), timed('freeze')]), 45, 'approach: freeze still counts, as 10% of what is left');
  const world = (list) => shared.calculateWorldMoveSpeed({ level: 66 }, [], [], list.map((s) => ({ type: s.type, moveSpeedPenalty: s.moveSpeedPenalty })));
  assert.equal(world(both), 116 - 70);
  assert.equal(world([...both, { type: 'violent_shot_slow', moveSpeedPenalty: 10 }]), 116 - 80);
  assert.equal(shared.statusMovePenalty(both, statuses), 70);
  assert.equal(shared.statusMovePenalty([{ type: 'slow' }, { type: 'violent_shot_slow', moveSpeedPenalty: 10 }], statuses), 60, 'the catalogue fills in what the status does not carry');

  // ---- it survives the fight, until it expires ----------------------------------------
  {
    const result = fight({ seed: 'pound:len', maxTicks: 40, pound: { ...skills[POUND], effects: [{ ...skills[POUND].effects[0], statusChance: 1 }] } });
    const endAt = Date.parse('2026-12-23T12:00:00Z');
    const persisted = shared.persistStatusEffectsAtCheckpoint(result.actorsAfter.c.statusEffects, result.durationTicks - 1, endAt, 500);
    const slow = persisted.find((s) => s.type === 'heavy_slow');
    assert.ok(Date.parse(slow.expiresAt) > endAt);
    assert.equal(shared.calculateWorldMoveSpeed({ level: 66 }, [], [], persisted, endAt), 46, 'slower on the road and at the next dodge');
    assert.equal(shared.calculateWorldMoveSpeed({ level: 66 }, [], [], persisted, Date.parse(slow.expiresAt)), 116, 'gone when it expires');
  }

  // ---- solo flee, mid battle: 116 against 81 -----------------------------------------
  async function soloChance(statusEffects, foeEffects = []) {
    const input = {
      version: 2, balanceRulesVersion: 1, tickDurationMs: 500, seed: 'solo-pound', definitions: { items: {}, skills: {}, statuses },
      actors: [
        { id: 'character', kind: 'character', team: 'a', position: { row: 5, column: 4 }, snapshot: stats({ statusEffects }), gambits: { lines: [] }, inventory: {} },
        { id: 'monster', kind: 'monster', team: 'b', position: { row: 5, column: 5 }, snapshot: stats({ statusEffects: foeEffects }), gambits: attackLines.lines, inventory: {} },
      ],
    };
    const now = Date.now(), lines = [];
    const character = { id: 'c', level: 1, xp: 0, currentMapId: 'field', status: 'grinding', travelIntent: { kind: 'saved-town-teleport', fleeRequested: true, generation: 1 } };
    const battle = { id: 'b', characterId: 'c', monsterId: 'mon_flamingtreant', startAt: new Date(now - 2000), endAt: new Date(now + 60000), resolved: false, tickDurationMs: 500, seedUsed: input.seed,
      startingSnapshot: { snapshot: stats(), inventory: {}, worldMoveSpd: 116 }, log: { header: { engineVersion: 2, v2Input: input }, events: [] } };
    const repo = { findOne: async () => battle, save: async (x) => x, find: async () => [], delete: async () => {} };
    const characters = { findOne: async () => character, save: async (x) => x };
    const manager = { getRepository: (e) => e.name === 'Character' ? characters : e.name === 'InventoryItem' ? { find: async () => [] } : repo };
    repo.manager = { transaction: async (work) => work(manager) };
    const note = (line) => lines.push(line);
    const service = Object.create(BattleService.prototype);
    Object.assign(service, { characterRepo: characters, battleQueueRepo: repo, getBattleQueue: async () => [battle], getBattleById: async () => battle, withCharacterQueueLock: async (_id, work) => work(),
      dataService: { getItems: () => ({}), getMonsterSkills: () => [], getStatusEffects: () => statusList, getMonsterById: () => ({ id: 'mon_flamingtreant', moveSpd: 81 }) },
      inventoryService: {}, equipmentService: { applyPendingEquipmentChanges: async () => false }, logger: { log: note, debug: note, warn: note }, bullQueue: { getJob: async () => null, add: async () => {} }, idleJournal: { fled: async () => {} } });
    // Settling a successful escape reaches collaborators this test does not stub; the chance is logged before that.
    await service.attemptFlee('c', 1, battle.id).catch(() => {});
    const found = lines.join('\n').match(/chance=([\d.]+)%/);
    assert.ok(found, `no flee attempt: ${lines.join('\n')}`);
    return Number(found[1]);
  }
  const clean = await soloChance([]), slowed = await soloChance([timed('heavy_slow', { moveSpeedPenalty: 70 })]);
  assert.ok(clean > 89 && clean < 93, `about 91%, got ${clean}`);
  assert.ok(slowed > 7 && slowed < 11, `about 9%, got ${slowed}`);
  assert.equal(await soloChance(both), slowed, 'slow on top changes nothing');

  // Inside a storm: 25% slower, each side.
  const storm = [timed('blizzard', { fromGround: true })];
  const about = (got, wanted, why) => assert.ok(Math.abs(got - wanted) < 0.02, `${why}: ${wanted}, got ${got}`);
  about(await soloChance(storm), shared.calculateFleeChancePercent(116 * 0.75, 81, 5), 'the character inside a storm');
  about(await soloChance([timed('slow', { moveSpeedPenalty: 50 }), ...storm]), shared.calculateFleeChancePercent(66 * 0.75, 81, 5), 'after the other slows, as in the fight');
  about(await soloChance([timed('heavy_slow', { moveSpeedPenalty: 70 })], storm), shared.calculateFleeChancePercent(46, 81 * 0.75, 5), 'the monster inside a storm');

  // ---- party flee gives the same drop ------------------------------------------------
  async function partyRate(memberStatuses, foeStatuses = []) {
    let escaped = 0;
    const tries = 1000;
    const service = Object.create(SharedBattleService.prototype);
    Object.assign(service, { resolve: async () => true, event: async () => {} });
    const ctx = { now: 1000, manager: { getRepository: () => ({ save: async (x) => x }) } };
    for (let i = 0; i < tries; i++) {
      const row = { id: 'b', seed: `party:${i}`, snapshot: { definitions: { statuses }, actors: [
        { id: 'c', team: 'a', snapshot: { moveSpeed: 116, luk: 5 } }, { id: 'm', team: 'b', snapshot: { moveSpeed: 81 } }] } };
      const state = { actorsAfter: { c: { hp: 10, statusEffects: memberStatuses }, m: { hp: 10, targetId: 'c', statusEffects: foeStatuses } } };
      if (await service.attemptFlee(ctx, row, state, { id: 'c', fleeAttemptIndex: 0 }, async () => {})) escaped++;
    }
    return escaped / tries;
  }
  const partyClean = await partyRate([]), partySlowed = await partyRate([timed('heavy_slow', { moveSpeedPenalty: 70 })]);
  assert.ok(Math.abs(partyClean - 0.91) < 0.03, `about 91%, got ${partyClean}`);
  assert.ok(Math.abs(partySlowed - 0.09) < 0.03, `about 9%, got ${partySlowed}`);
  assert.ok(await partyRate([], [timed('slow', { moveSpeedPenalty: 50 })]) > partyClean, 'a slowed monster is easier to outrun, as solo');

  // ---- party dodge before the next fight ---------------------------------------------
  async function partyDodgeRate(statusEffects) {
    let dodged = 0;
    const tries = 400;
    for (let i = 0; i < tries; i++) {
      const treant = { id: 'mon_flamingtreant', name: 'Flaming Treant', moveSpd: 81, isAggressive: true, weight: 1, level: 38, hp: 10 };
      const service = Object.create(SharedBattleService.prototype);
      Object.assign(service, {
        battle: { buildCharacterSnapshot: async () => ({ ...stats({ moveSpeed: 116, statusEffects }), equippedWeaponTypes: [] }) },
        data: { getItems: () => ({}), getMonsterSkills: () => [], getStatusEffects: () => statusList, getMonstersInMap: () => [treant], getMapById: () => ({ monsters: [] }), getMonsterById: () => treant,
          getGlobalItemDrops: () => { throw new Error('FIGHT'); } },
        inventoryMap: async () => ({}), advanceCounters: async () => {},
      });
      const repo = { findOneBy: async () => ({ mapKillCount: 0, epoch: 0 }), save: async (x) => x, create: (x) => x };
      const character = { id: 'c', name: 'C', hpCurrent: 10, spCurrent: 10, lastGrindStance: 'gathering' };
      const ctx = { party: { id: 'p', leaderCharacterId: 'c', mapId: 'map' }, members: [{ characterId: 'c', orderIndex: 0 }], characters: [character], manager: { getRepository: () => repo, query: async () => [] } };
      try { if (await service.start(ctx, { dueAt: new Date(0), seed: `dodge:${i}` }) === false) dodged++; }
      catch (error) { if (error.message !== 'FIGHT') throw error; }
    }
    return dodged / tries;
  }
  const dodgeClean = await partyDodgeRate([]), dodgeSlowed = await partyDodgeRate([timed('heavy_slow', { moveSpeedPenalty: 70 })]);
  assert.ok(Math.abs(dodgeClean - 0.91) < 0.05, `about 91%, got ${dodgeClean}`);
  assert.ok(Math.abs(dodgeSlowed - 0.09) < 0.05, `about 9%, got ${dodgeSlowed}`);

  // ---- party trip: as long as the solo trip with the same slow ------------------------
  async function partyTrip(statusEffects, mapLength) {
    const now = Date.parse('2026-12-23T12:00:00Z'), queries = [];
    const service = Object.create(PartyService.prototype);
    const source = { id: 'from', type: 'grind', mapLength, coordinates: { x: 0, y: 0 } }, next = { id: 'to', type: 'grind', mapLength, coordinates: { x: 1, y: 0 } };
    Object.assign(service, {
      // The snapshot's speed carries no statuses (as BattleService builds it).
      battle: { buildCharacterSnapshot: async () => ({ moveSpeed: 116 }) },
      data: { getMapById: (id) => (id === 'from' ? source : next), getStatusEffects: () => statusList },
      reserveClock: async () => {}, changed: async () => {},
    });
    const leader = { id: 'c', level: 66, statusEffects };
    const activity = { kind: 'route', destinationMapId: 'to', routeMapIds: ['from', 'to'], segmentIndex: 0, participantIds: ['c'] };
    const ctx = { now, party: { id: 'p', leaderCharacterId: 'c', mapId: 'from', activity }, characters: [leader], members: [{ characterId: 'c' }],
      manager: { query: async (...args) => queries.push(args), getRepository: () => ({ save: async (x) => x }) } };
    await service.advanceRoute(ctx, true);
    assert.equal(leader.travelIntent.segmentDueAt, activity.segmentDueAt);
    return (activity.segmentDueAt - now) / 1000;
  }
  // What MapService does every second: accrue with the last duration, then take the speed of that moment.
  function soloTrip(statusEffects, mapLength) {
    const start = Date.parse('2026-12-23T12:00:00Z');
    const duration = (at) => shared.calculateTravelDurationSeconds(shared.calculateWorldMoveSpeed({ level: 66 }, [], [], statusEffects, at), mapLength);
    let progress = 0, last = start, previous = duration(start);
    for (let now = start + 1000; ; now += 1000) {
      const step = shared.accrueTravelSegmentProgress(progress, last, now, previous);
      if (step.completed) return (step.completedAt - start) / 1000;
      progress = step.progress; last = now; previous = duration(now);
    }
  }
  const slowFor = (seconds, extra = {}) => ({ type: 'heavy_slow', moveSpeedPenalty: 70, expiresAt: new Date(Date.parse('2026-12-23T12:00:00Z') + seconds * 1000).toISOString(), ...extra });
  const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1.01, `${label}: party ${actual} s, solo ${expected} s`);
  const freeTrip = await partyTrip([], 100);
  near(freeTrip, soloTrip([], 100), 'no slow');
  assert.equal(await partyTrip([slowFor(-1)], 100), freeTrip, 'an expired slow does not count');
  const slowTrip = await partyTrip([slowFor(3600)], 100);
  assert.ok(slowTrip > freeTrip * 1.5, `slower: ${slowTrip} against ${freeTrip}`);
  near(slowTrip, soloTrip([slowFor(3600)], 100), 'slow for the whole trip');
  near(await partyTrip([slowFor(25)], 100), soloTrip([slowFor(25)], 100), 'slow that ends on the way');
  // Speed 0: the trip waits for the slow to end, as solo does.
  near(await partyTrip([slowFor(25, { moveSpeedPenalty: 200 })], 100), soloTrip([slowFor(25, { moveSpeedPenalty: 200 })], 100), 'stopped');

  // ---- a fight pauses a group trip: what is left of the way is walked at the speed of the resume ----
  const T0 = Date.parse('2026-12-23T12:00:00Z');
  const freeMs = shared.calculateTravelDurationSeconds(116, 100) * 1000, slowedMs = shared.calculateTravelDurationSeconds(46, 100) * 1000;
  const slowUntil = (ms) => ({ type: 'heavy_slow', moveSpeedPenalty: 70, expiresAt: new Date(ms).toISOString() });
  function pausedTrip({ statusEffects = [], activity }) {
    const leader = { id: 'c', level: 66, statusEffects, currentMapId: 'from', status: 'grinding' };
    const party = { id: 'p', kind: 'manual', leaderCharacterId: 'c', mapId: 'from', activity };
    const world = { now: T0, clock: null };
    const ctx = () => ({ now: world.now, party, characters: [leader], members: [{ characterId: 'c' }], manager: {
      query: async (sql) => (world.clock && /FROM encounter_clocks/.test(sql) ? [{ dueAt: new Date(world.clock) }] : []),
      getRepository: () => ({ save: async (x) => x }) } });
    const service = Object.create(PartyService.prototype);
    Object.assign(service, {
      db: { query: async () => [{ characterId: 'c' }] },
      serialized: async (_ids, work) => work(ctx()),
      shared: { drain: async () => {}, start: async () => { world.clock = null; return true; } },
      battle: { buildCharacterSnapshot: async () => ({ moveSpeed: 116 }), preparePartyFood: async () => true },
      data: { getMapById: (id) => ({ id, type: 'grind', mapLength: 100, coordinates: { x: id === 'from' ? 0 : 1, y: 0 } }), getStatusEffects: () => statusList },
      syncMemberStances: async () => {}, reserveClock: async () => {}, changed: async () => {},
    });
    return { leader, party, world, ctx, service, tick: () => service.tickParty('p') };
  }
  const segment = (dueMs) => ({ kind: 'route', destinationMapId: 'to', routeMapIds: ['from', 'to'], segmentIndex: 0, participantIds: ['c'], paused: false, segmentStartedAt: T0, segmentDueAt: T0 + dueMs, remainingMs: dueMs });
  async function fightAtAQuarter(before, atResume) {
    const total = before.length ? slowedMs : freeMs;
    const trip = pausedTrip({ statusEffects: before, activity: segment(total) });
    trip.world.clock = T0 + total / 4; trip.world.now = T0 + total / 4;
    await trip.tick();
    assert.equal(trip.party.activity.paused, true);
    assert.ok(Math.abs(trip.party.activity.remainingMs - total * 0.75) < 2, 'the time left is kept for the progress bar');
    trip.party.activity = JSON.parse(JSON.stringify(trip.party.activity)); // as the database gives it back
    trip.world.now = T0 + total / 4 + 60_000;
    trip.leader.travelIntent = { partyId: 'p', lastDurationSeconds: total / 1000 };
    trip.leader.statusEffects = atResume;
    await trip.tick();
    const activity = trip.party.activity;
    assert.equal(activity.paused, false);
    const left = activity.segmentDueAt - trip.world.now;
    assert.ok(Math.abs(1 - left / (trip.leader.travelIntent.lastDurationSeconds * 1000) - 0.25) < 0.001, 'the bar stays at a quarter');
    assert.equal(trip.leader.travelIntent.segmentDueAt, activity.segmentDueAt);
    return left;
  }
  const lasting = slowUntil(T0 + 3_600_000);
  const caught = await fightAtAQuarter([], [lasting]);
  assert.ok(Math.abs(caught - slowedMs * 0.75) < 2, `a slow caught in the fight counts at once: ${caught} against ${slowedMs * 0.75}`);
  const ranOut = await fightAtAQuarter([lasting], [slowUntil(T0)]);
  assert.ok(Math.abs(ranOut - freeMs * 0.75) < 2, `a slow that ran out is not charged: ${ranOut} against ${freeMs * 0.75}`);
  {
    // A destination chosen during a fight: the new segment is paused at its start.
    const trip = pausedTrip({ activity: segment(freeMs) });
    const context = trip.ctx();
    await trip.service.pauseRoute(context, trip.party.activity, T0);
    trip.leader.statusEffects = [lasting];
    await trip.tick();
    assert.ok(Math.abs(trip.party.activity.segmentDueAt - T0 - slowedMs) < 2, 'the whole way is still ahead');
  }
  {
    // Paused before this change: only the time left was stored.
    const trip = pausedTrip({ statusEffects: [lasting], activity: { ...segment(freeMs), paused: true, remainingMs: 12_345 } });
    await trip.tick();
    assert.equal(trip.party.activity.segmentDueAt, T0 + 12_345);
    assert.equal(trip.party.activity.paused, false);
  }

  console.log(`flaming-pound-slow: one roll for Burn and Heavy Slow; flee solo ${clean}%->${slowed}%, party ${partyClean}->${partySlowed}, party dodge ${dodgeClean}->${dodgeSlowed}`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
