// Direct-execution Node test: `node apps/api/test/future-combat-same-draw.test.js` (after building shared and api).
// A combat change (Gambit, equipment...) simulates the next fights again, but never draws them again.
const assert = require('node:assert/strict');
const { mock } = require('node:test');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { BattleQueueProcessor } = require('../dist/apps/api/src/modules/battle/battle-queue.processor');
const { EncounterClockService } = require('../dist/apps/api/src/modules/battle/encounter-clock.service');
const { MapService } = require('../dist/apps/api/src/modules/map/map.service');
const { Character, BattleQueueEntry, MapKillCounter } = require('../dist/apps/api/src/database/entities');

const MAP = 'map_field';
const parts = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id: `part_${id}`, name: id, type: 'monster_part' }));
const mob = (id, aggressive, moveSpd) => ({
  id, name: id, level: 1, hp: 60, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, atkSpeedTicks: 20, moveSpd,
  isAggressive: aggressive, xpReward: 1, drops: parts.map(({ id: itemId }) => ({ itemId, chance: 0.3 })), combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0,
  gambit: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }], damageTakenMultiplier: { melee: 1, ranged: 1, magic: 1 }, weight: 25,
});
const everyMonster = [mob('mon_a', true, 100), mob('mon_b', true, 80), mob('mon_c', false, 50), mob('mon_d', true, 120)];
const snapshot = {
  level: 1, hp: 1000, sp: 0, maxHp: 1000, maxSp: 0, atk: 20, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0,
  agi: 5, dex: 5, luk: 5, attackSpeed: 200, castTimeReduction: 0, moveSpeed: 120, moveSpeedBase: 120, equippedWeaponTypes: [], skills: {}, skillDefs: {}, statusEffects: [], foodBuffs: [],
};

function matches(row, where) {
  return Object.entries(where).every(([key, value]) => (value && value._type === 'in' ? value._value.includes(row[key]) : row[key] === value));
}
/** The TypeORM calls the services make, over an array. */
function table(rows, prefix) {
  let serial = 0;
  const sorted = (list, order = {}) => list.slice().sort((x, y) => {
    for (const [key, direction] of Object.entries(order)) if (+x[key] !== +y[key]) return (+x[key] - +y[key]) * (direction === 'DESC' ? -1 : 1);
    return 0;
  });
  const repo = {
    create: (value) => value,
    save: async (value) => { if (!value.id) value.id = `${prefix}${++serial}`; if (!rows.includes(value)) rows.push(value); return value; },
    find: async ({ where = {}, order, take } = {}) => sorted(rows.filter((row) => matches(row, where)), order).slice(0, take ?? Infinity),
    findOne: async (options) => (await repo.find({ ...options, take: 1 }))[0] ?? null,
    delete: async (where) => { for (let i = rows.length - 1; i >= 0; i--) if (matches(rows[i], where)) rows.splice(i, 1); },
  };
  return repo;
}
/** encounter_clocks: one row per owner. */
function clockDb() {
  let row = null;
  const manager = { query: async (sql, args = []) => {
    if (sql.startsWith('SELECT *')) return row && row.ownerId === args[0] && (!sql.includes('"mapId"=$2') || row.mapId === args[1]) ? [structuredClone(row)] : [];
    if (sql.startsWith('INSERT')) { row = { ownerId: args[0], mapId: args[1], searchStartedAt: args[2], dueAt: args[3], seed: args[4], roster: JSON.parse(args[5]), status: 'searching' }; return [structuredClone(row)]; }
    if (sql.includes("status='consumed'")) { if (row?.status === 'searching' && row.seed === args[1] && +new Date(row.dueAt) === +args[2]) { row.status = 'consumed'; return [row]; } return []; }
    if (sql.includes("status='cancelled'") && row?.status === 'searching') row.status = 'cancelled';
    return [];
  } };
  return { manager, transaction: async (fn) => fn(manager) };
}

function world({ stance = 'hunting', passive = false } = {}) {
  const monsters = passive ? [mob('mon_c', false, 50)] : everyMonster;
  const rows = [], counters = [], hero = { atk: 20 }, clocks = clockDb();
  const food = { itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, expiresAt: '2099-01-01T00:00:00.000Z' };
  const character = {
    id: 'c', currentMapId: MAP, status: 'grinding', hpCurrent: 1000, spCurrent: 0, level: 1, xp: 0, gold: 0, str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5, statusEffects: [], activeFoodBuff: food, diet: [],
    dietLevels: {}, activeGambitPageId: 'p', lastGrindStance: stance, encounterCycle: {}, gatheringCycle: { progress: 0 }, savedTownMapId: 'map_town', stateVersion: 1,
  };
  const queueRepo = table(rows, 'battle-'), counterRepo = table(counters, 'counter-'), characterRepo = table([character], 'c');
  counterRepo.createQueryBuilder = () => { const q = { insert: () => q, into: () => q, orIgnore: () => q, values: (value) => { q.value = value; return q; }, execute: async () => counterRepo.save({ ...q.value }) }; return q; };
  const manager = { ...clocks.manager, getRepository: (entity) => ({ [Character.name]: characterRepo, [BattleQueueEntry.name]: queueRepo, [MapKillCounter.name]: counterRepo })[entity.name] };
  for (const repo of [queueRepo, characterRepo]) repo.manager = { transaction: async (fn) => fn(manager) };
  const dataService = {
    getMapById: (id) => ({ id, type: id === 'map_town' ? 'town' : 'grind', monsters: monsters.map((m) => ({ monsterId: m.id, raid: { candidates: [{ monsterId: 'mon_a', chance: 30 }] } })) }),
    getMonstersInMap: () => monsters, getMonsterById: (id) => monsters.find((m) => m.id === id), getMonsterSkills: () => [], getStatusEffects: () => [], getItems: () => ({ monsterParts: parts }),
    getItemById: (id) => parts.find((p) => p.id === id) ?? null, getGlobalItemDrops: () => ({ drops: [] }), getWeaponBaseAttackTicks: () => 6, getXpToNextLevel: () => 1e9,
  };
  const quiet = async () => {}, jobs = [];
  /** A service instance keeps nothing between calls: a new one stands for a restarted API. */
  const boot = () => {
    const service = Object.create(BattleService.prototype);
    return Object.assign(service, {
      QUEUE_DEPTH_TARGET: 5, encounterClocks: new EncounterClockService(clocks), characterRepo, battleQueueRepo: queueRepo, mapKillCounterRepo: counterRepo, dataService,
      gambitPageRepo: { findOne: async () => ({ lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }] }) },
      mapPresenceService: { countActiveGrinders: async () => 1, syncCharacter: quiet }, partyCoordinator: () => null,
      equipmentService: { getEquipment: async () => [], applyPendingEquipmentChanges: async () => false }, questService: { recordBattleVictory: quiet },
      loadCombatantLoadout: async () => ({ weaponTypes: [], equipmentStats: { statBonus: {} }, skillDefs: {}, skills: {} }),
      buildCharacterSnapshot: async () => ({ ...structuredClone(snapshot), ...hero, foodBuffs: [{ itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, remainingTicks: 1e6 }] }),
      buildInventoryMap: async () => ({}), buildAuthoritativeBattleSnapshot: async () => ({}), getActiveDietFoodBuffs: () => [food], tryAutoFeed: async () => [],
      pauseTravelProgressForSpeedMutation: quiet, resumeTravelProgressAfterSpeedMutation: quiet, withCharacterQueueLock: async (_id, fn) => fn(), applyMasteryRewards: quiet,
      applyResolvedFoodState() {}, advanceResourceRegenCheckpoint() {}, grantBattleDropsBestEffort: async () => null, publishCommittedBattleJournal: quiet, bullQueue: { add: async (name, data, options) => { jobs.push({ name, data, options }); }, getJob: async () => null },
      safePublishQueueUpdated: quiet, safePublishBattleResolved: quiet, publishQueueUpdated: quiet, removeBattleQueueJobs: quiet, logger: { log() {}, warn() {}, debug() {}, error() {} },
    });
  };
  const w = { jobs, rows, character, hero, clocks, queueRepo, counterRepo, boot, service: boot() };
  w.queue = () => w.service.getBattleQueue('c', 100);
  /** Everything that is drawn, and nothing that the loadout decides. */
  w.draws = async () => (await w.queue()).map((row) => ({
    seed: row.seedUsed, monster: row.monsterId, raid: row.log.header.raidMonsterId ?? null, search: Date.parse(row.log.searchEndAt) - Date.parse(row.log.searchStartAt), drops: row.drops,
  }));
  w.save = (atk) => w.service.runFutureCombatMutation('c', async () => { hero.atk = atk; });
  w.during = async () => { const [first] = await w.queue(); mock.timers.setTime(+first.startAt + 500); return first; };
  /** The Bull job at endAt, then the top-up its processor does. */
  w.finish = async () => {
    const [first] = await w.queue(); mock.timers.setTime(Math.max(Date.now(), +first.endAt));
    await w.service.resolveBattle(first.id); await w.service.queueBattles('c', 5); return first;
  };
  w.maps = Object.assign(Object.create(MapService.prototype), { characterRepo, dataService, get battleService() { return w.service; }, scheduleStationaryActivity: quiet });
  return w;
}
const start = async (options) => { mock.timers.setTime(1_800_000_000_000); const w = world(options); await w.service.queueBattles('c', 5); return w; };
/** The common part of two looks at the queue; the later one may see further ahead. */
const sameDraws = (before, after, message) => {
  const shared = Math.min(before.length, after.length);
  assert(shared >= 3, `${message}: nothing to compare (${shared})`);
  assert.deepEqual(after.slice(0, shared), before.slice(0, shared), message);
};

async function main() {
  mock.timers.enable({ apis: ['Date'] });

  { // The three saves of the report: during a fight, between fights, twice in a row.
    const w = await start();
    for (let fight = 0; fight < 12; fight++) {
      const [first, last] = fight % 2 ? [40, 60] : [9, 7]; // far from the attack the round before ended with
      const before = await w.draws(), ticks = (await w.queue()).map((row) => +row.endAt - +row.startAt);
      const running = await w.during();
      await w.save(first);
      assert.deepEqual((await w.queue()).map((row) => row.id), [running.id], 'the running fight is untouched and the later ones wait for its end');
      if (fight % 3 === 0) await w.save(last);
      await w.finish();
      sameDraws(before.slice(1), await w.draws(), `saved during fight ${fight}`);
      assert.notDeepEqual((await w.queue()).slice(0, 4).map((row) => +row.endAt - +row.startAt), ticks.slice(1), 'the fights were simulated again');
      const between = await w.draws(), due = (await w.queue())[0].startAt;
      await w.save(20);
      assert.deepEqual(await w.draws(), between, `saved between fights, after fight ${fight}`);
      await w.save(last);
      assert.deepEqual(await w.draws(), between, `saved twice between fights, after fight ${fight}`);
      assert.equal(+(await w.queue())[0].startAt, +due, 'the search goes on');
    }
    const seeds = w.rows.map((row) => row.seedUsed);
    assert.equal(new Set(seeds).size, seeds.length, 'no two fights share a seed');
  }
  { // Hunting without touching anything draws the same fights as hunting with a save in each one.
    const plain = await start(), saver = await start();
    for (const w of [plain, saver]) { for (let fight = 0; fight < 15; fight++) { await w.during(); if (w === saver) await w.save(10 + fight); await w.finish(); } }
    assert.deepEqual(saver.rows.slice(0, 15).map((row) => [row.seedUsed, row.drops]), plain.rows.slice(0, 15).map((row) => [row.seedUsed, row.drops]));
  }
  { // API restarted (or Redis lost) while the running fight is alone in the queue.
    const w = await start(); await w.finish(); const before = await w.draws();
    await w.during(); await w.save(10); w.service = w.boot(); await w.finish();
    sameDraws(before.slice(1), await w.draws(), 'restart');
  }
  { // A gatherer who dodges everything: one projection until it runs out, not a new one (and its messages) at every look.
    const w = await start({ stance: 'gathering', passive: true });
    const messages = () => w.jobs.filter((job) => job.name === 'idle-journal-precombat'), again = () => w.jobs.filter((job) => job.name === 'queue-battles');
    const batch = messages().length, begin = Date.now(), end = begin + again()[0].options.delay;
    assert.ok(batch > 50 && end - begin > 100_000, 'the projection is long');
    while (Date.now() + 10_000 < end - 2000) { mock.timers.setTime(Date.now() + 10_000); await w.service.queueBattles('c', 5); }
    assert.deepEqual([messages().length, again().length], [batch, 1], 'looking again schedules nothing');
    mock.timers.setTime(end);
    await w.service.queueBattles('c', 5); await w.service.queueBattles('c', 5);
    assert.deepEqual([messages().length, again().length], [2 * batch, 2], 'the next one starts when this one ends, once');
    const seen = [], worker = Object.assign(Object.create(BattleQueueProcessor.prototype), {
      queueGate: { assertReadyForProcessing: async () => {} }, characterService: { getCharacterById: async () => w.character }, logger: { debug() {} },
      idleJournal: { passed: async (_id, _name, key) => seen.push(key), dodged: async (_id, _name, key) => seen.push(key) },
    });
    const told = async (rows) => { seen.length = 0; for (const row of rows) await worker.publishPreCombatJournal({ data: row.data }); return seen.length; };
    assert.equal(await told(messages().slice(batch)), batch, 'the messages of the projection in force are told');
    // A loadout change draws again at once, and what the old projection still had to say is dropped.
    await w.save(33);
    assert.equal(messages().length, 3 * batch);
    assert.equal(await told(messages().slice(0, 2 * batch)), 0);
    assert.equal(await told(messages().slice(2 * batch)), batch);
    // Back to Hunting there is a fight at once.
    await w.maps.setStance('c', 'hunting');
    assert.ok((await w.queue()).length > 0);
    // And back to Gathering while the projection still runs: the screen is told that those fights are gone.
    const shown = []; w.service.safePublishQueueUpdated = async (_id, entries) => { shown.push(entries.length); };
    await w.maps.setStance('c', 'gathering');
    assert.equal((await w.queue()).length, 0);
    assert.equal(shown.at(-1), 0, 'the empty queue is published');
  }
  { // Stance to Gathering and back: a new search time, the same fights. In Gathering too, a save keeps the draw.
    const w = await start(); await w.finish(); const hunting = await w.draws();
    mock.timers.setTime(Date.now() + 1000);
    await w.maps.setStance('c', 'gathering'); const gathering = await w.draws();
    await w.save(11); assert.deepEqual(await w.draws(), gathering, 'saved between fights while gathering');
    await w.during(); await w.save(12); await w.finish();
    sameDraws(gathering.slice(1), (await w.draws()).map((draw, i) => (i ? draw : { ...draw, search: gathering[1].search })), 'saved during a fight while gathering');
    const back = await start(); await back.finish();
    await back.maps.setStance('c', 'gathering'); await back.maps.setStance('c', 'hunting');
    assert.deepEqual(await back.draws(), hunting, 'back to Hunting');
  }
  { // Another map draws its own fights; coming back finds the ones that were left.
    const w = await start(); await w.finish(); const before = await w.draws();
    const move = async (mapId) => { await w.service.cancelPendingBattles('c'); w.character.currentMapId = mapId; await w.service.queueBattles('c', 5); };
    await move('map_other'); const other = await w.draws();
    assert(other.every((draw) => !before.some((old) => old.seed === draw.seed)));
    await w.finish(); await move(MAP);
    assert.deepEqual(await w.draws(), before);
  }
  { // Left while still searching, and back much later: the same first fight, searched for again from now. Nothing is fought in the past.
    for (const away of [9 * 60_000, 3_600_000]) {
      const w = await start(); const before = await w.draws();
      await w.service.cancelPendingBattles('c'); Object.assign(w.character, { status: 'town', currentMapId: 'map_town' });
      mock.timers.setTime(Date.now() + away); const back = Date.now();
      Object.assign(w.character, { status: 'grinding', currentMapId: MAP }); await w.service.queueBattles('c', 5);
      const [first] = await w.queue();
      assert(Date.parse(first.log.searchStartAt) >= back, 'the search starts on the way back in');
      assert(+first.startAt > back, 'no fight starts before the player is there');
      assert.deepEqual(await w.draws(), before, 'leaving does not reroll the fight');
      await w.save(12); assert.equal(+(await w.queue())[0].startAt, +first.startAt, 'the new time is the reserved one');
      await w.finish(); assert.equal((await w.clocks.manager.query('SELECT *', ['c']))[0].status, 'consumed', 'and it is spent once fought');
    }
  }
  { // A fight that was fled, or lost without dying, is spent: the next one is new.
    const w = await start(); await w.finish(); const before = await w.draws(); const running = await w.during();
    Object.assign(running, { resolved: true, cancellationReason: 'flee', cancelledAt: new Date() });
    await w.service.encounterClocks.consumeProjection(running); await w.service.cancelPendingBattles('c'); await w.service.queueBattles('c', 5);
    sameDraws(before.slice(1), await w.draws(), 'after a flee');
    const lost = await w.during(); lost.outcome = 'loss'; const next = await w.draws();
    await w.service.resolveBattle(lost.id); assert.equal(w.character.status, 'town');
    Object.assign(w.character, { status: 'grinding', currentMapId: MAP }); await w.service.queueBattles('c', 5);
    sameDraws(next.slice(1), await w.draws(), 'after a stalemate');
  }
  { // A leftover row of another map is not the last fight of this one: nothing already fought comes back.
    const w = await start();
    for (let fight = 0; fight < 2; fight++) { // fled: spent, though the kill count stays at 0
      const running = await w.during(); Object.assign(running, { resolved: true, cancellationReason: 'flee', cancelledAt: new Date() });
      await w.service.encounterClocks.consumeProjection(running);
    }
    const next = await w.draws(), fought = w.rows.filter((row) => row.resolved).map((row) => row.seedUsed);
    await w.service.cancelPendingBattles('c');
    await w.queueRepo.save({ ...w.rows[0], id: undefined, resolved: false, mapId: 'map_other', sequenceIndex: 0, seedUsed: 'c:map_other:mon_a:0:0:0' });
    await w.service.queueBattles('c', 5);
    const mine = (await w.queue()).filter((row) => row.mapId === MAP);
    assert.deepEqual(mine.slice(0, next.length).map((row) => row.monsterId), next.map((draw) => draw.monster), 'it goes on where it was');
    assert(mine.every((row) => !fought.includes(row.seedUsed)), 'no fight of this map is repeated');
  }
  { // The last fight is looked up in the history only when neither the queue nor a reservation knows it.
    const w = await start(), { findOne } = w.queueRepo; let lookups = 0;
    w.queueRepo.findOne = (options) => { if (options.order?.startAt) lookups++; return findOne(options); };
    await w.finish(); assert.equal(lookups, 0, 'top-up behind waiting fights');
    await w.save(12); assert.equal(lookups, 0, 'rebuilt from the reservation');
    await w.during(); await w.save(13); await w.finish(); assert.equal(lookups, 1, 'empty queue, nothing reserved');
  }
  { // Death starts a new epoch: a fresh draw.
    const w = await start(); await w.finish(); const before = await w.draws(); const running = await w.during(); running.hpAfter = 0;
    await w.service.resolveBattle(running.id); assert.equal(w.character.status, 'town');
    Object.assign(w.character, { status: 'grinding', currentMapId: MAP, hpCurrent: 1000 }); await w.service.queueBattles('c', 5);
    const after = await w.draws(); assert(after.every((draw) => /:1:\d+$/.test(draw.seed) && !before.some((old) => old.seed === draw.seed)));
  }
  { // The kill count reaches 10,000 with fights still queued: the seeds stay unique.
    const w = await start(); w.counterRepo.findOne({ where: { characterId: 'c' } }).then((counter) => { counter.mapKillCount = 9_998; });
    for (let fight = 0; fight < 14; fight++) await w.finish();
    const seeds = w.rows.map((row) => row.seedUsed); assert.equal(new Set(seeds).size, seeds.length);
    assert(seeds.some((seed) => /:1:\d+$/.test(seed)), 'a new epoch began');
  }
  console.log('future-combat-same-draw passed');
}
module.exports = { start, monsters: everyMonster };
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 1; });
