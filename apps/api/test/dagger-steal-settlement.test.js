// Direct-execution Node test: `node apps/api/test/dagger-steal-settlement.test.js` (after building shared and api).
// A stolen item is the thief's whenever it ends the fight alive, and "You stole X." says only what really reached the bag.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { PartyWorkerService } = require('../dist/apps/api/src/modules/party/party-worker.service');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const catalog = read('items.json');
const items = Object.fromEntries(Object.values(catalog).filter(Array.isArray).flat().map((item) => [item.id, item]));
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const slime = read('monsters.json').monsters.find((m) => m.id === 'mon_slime');
const trees = read('skill_trees.json');
const dagger = Object.fromEntries(trees.trees.dagger.map((skill) => [skill.id, skill]));
const ranked = (id, rank) => ({ ...shared.resolveRankScaledSkill(dagger[id], rank), masteryRank: rank });
const HERBS = 'mat_herbs';
const name = items[HERBS].name;
const tests = [];
const test = (title, fn) => tests.push([title, fn]);

// ---- solo -------------------------------------------------------------------------
function solo({ outcome = 'win', hp = 50, stolen = [HERBS], full = false, events, itemsConsumed = [], bag = {}, row = {} } = {}) {
  const log = events ?? stolen.map((itemId, i) => ({ tick: i, actor: 'character', action: 'steal', itemId }));
  const battle = {
    id: 'battle', characterId: 'c', mapId: 'field', monsterId: 'mon_slime', outcome, hpAfter: hp, spAfter: 5, endAt: new Date(), resolved: false, itemsConsumed,
    drops: shared.stolenDrops({ hp, stolenItems: stolen }), log: { events: log, header: {} }, ...row,
  };
  const character = { id: 'c', level: 1, xp: 500, gold: 0, currentMapId: 'field', status: 'grinding', hpCurrent: 100, spCurrent: 50, knownItemIds: [] };
  const inventory = { ...bag }, lines = [], seen = new Set(), obtained = [];
  const characters = { findOne: async () => character, save: async (x) => x };
  const battles = { findOne: async () => battle, save: async (x) => x, find: async () => [], delete: async () => {} };
  const manager = {
    getRepository: (entity) => entity.name === 'Character' ? characters : entity.name === 'InventoryItem'
      ? { count: async () => Object.keys(inventory).length, find: async () => Object.entries(inventory).map(([itemId, quantity]) => ({ itemId, quantity })) } : battles,
    query: async () => [{ inventory_extra_slots: 0, warehouse_extra_slots: 0, gambit_extra_pages: 0 }],
  };
  battles.manager = { transaction: async (work) => work(manager) };
  const service = Object.create(BattleService.prototype);
  Object.assign(service, {
    characterRepo: characters, battleQueueRepo: battles, logger: { log() {}, debug() {}, warn() {}, error() {} }, withCharacterQueueLock: async (_id, work) => work(),
    dataService: { getItemById: (id) => items[id], getMonsterById: () => slime, getXpToNextLevel: () => 100000, getMapById: (id) => ({ id, type: id === 'field' ? 'grind' : 'town' }), getItems: () => catalog, getMonsterSkills: () => trees.monsterSkills, getStatusEffects: () => Object.values(statuses) },
    inventoryService: {
      getItemCount: async (_c, id) => inventory[id] ?? 0,
      removeItem: async (_c, id, n) => { inventory[id] -= n; },
      canFitInventoryDrop: async () => !full,
      addItem: async (_c, id, n) => { inventory[id] = (inventory[id] ?? 0) + n; },
    },
    idleJournal: {
      youStole: async (_c, item, key) => { if (!seen.has(key)) { seen.add(key); lines.push(item); } },
      fled: async () => {}, ate: async () => {}, stolen: async () => {}, gotAway: async () => {},
    },
    questService: { recordBattleVictory: async () => {} }, equipmentService: { applyPendingEquipmentChanges: async () => false, calculateEquipmentStats: async () => ({}) },
    gatewayService: { publishItemsObtained: async (_c, granted) => obtained.push(...granted) }, notifications: { publish: async () => {} },
    mapPresenceService: { syncCharacter: async () => {}, countActiveGrinders: async () => 1 }, bullQueue: { getJob: async () => null, add: async () => {} },
    incrementKillCounter: async () => ({ mapKillCount: 1, perMonsterCount: 1 }), tryAutoFeed: async () => [], queueBattles: async () => [], getBattleQueue: async () => [], getBattleById: async () => battle,
  });
  for (const method of ['applyMasteryRewards', 'applyResolvedFoodState', 'advanceResourceRegenCheckpoint', 'resetEncounterSequence', 'safePublishBattleResolved', 'safePublishCharacterDied', 'safePublishQueueUpdated', 'buildAuthoritativeBattleSnapshot']) service[method] = async () => {};
  character.activeFoodBuff = { expiresAt: new Date(Date.now() + 60_000).toISOString() };
  return { service, battle, character, inventory, lines, obtained };
}

/** Settles the battle twice: the redelivered job must change nothing. */
async function settle(options) {
  const run = solo(options);
  assert.equal(await run.service.resolveBattle('battle'), true);
  const after = JSON.stringify([run.inventory, run.lines, run.obtained]);
  assert.equal(await run.service.resolveBattle('battle'), false);
  assert.equal(JSON.stringify([run.inventory, run.lines, run.obtained]), after, 'redelivery grants nothing twice');
  return run;
}

test('stolenDrops: whoever ends the fight alive keeps it', () => {
  assert.deepEqual(shared.stolenDrops({ hp: 1, stolenItems: [HERBS, HERBS] }).map((d) => [d.itemId, d.quantity, d.stolen]), [[HERBS, 1, true], [HERBS, 1, true]]);
  assert.deepEqual(shared.stolenDrops({ hp: 0, stolenItems: [HERBS] }), []);
});

test('solo victory: granted once, one line per theft, also for two of the same item', async () => {
  const run = await settle({ stolen: [HERBS, HERBS] });
  assert.equal(run.inventory[HERBS], 2);
  assert.deepEqual(run.lines, [name, name]);
  assert.equal(run.obtained.length, 2);
});

test('solo stalemate with the thief alive: granted', async () => {
  const run = await settle({ outcome: 'loss', hp: 20 });
  assert.equal(run.inventory[HERBS], 1);
  assert.deepEqual(run.lines, [name]);
  assert.equal(run.obtained.length, 1);
  assert.equal(run.character.status, 'town');
});

test('solo death: nothing is kept and nothing is said', async () => {
  const run = await settle({ outcome: 'loss', hp: 0 });
  assert.equal(run.inventory[HERBS], undefined);
  assert.deepEqual(run.lines, []);
});

test('full bag: discarded, so nothing is said', async () => {
  for (const outcome of ['win', 'loss']) {
    const run = await settle({ outcome, full: true });
    assert.equal(run.inventory[HERBS], undefined);
    assert.deepEqual(run.lines, []);
  }
});

test('a normal drop of the same item is not announced as stolen', async () => {
  const run = await settle({ stolen: [], row: { drops: [{ itemId: HERBS, quantity: 1 }] } });
  assert.equal(run.inventory[HERBS], 1);
  assert.deepEqual(run.lines, []);
});

// A real fight: a thief with a poisoned blade against a monster it cannot kill in time.
function realFight() {
  const snapshot = {
    level: 1, characterId: 'c', characterName: 'c', hp: 100000, maxHp: 100000, sp: 1000, maxSp: 1000, atk: 20, matk: 1, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 500,
    agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, attackSpeed: 800, moveSpeed: 400, moveSpeedBase: 400, canMove: true, statusEffects: [], passiveSkills: [],
    skills: { steal: ranked('steal', 4), venom_blade: ranked('venom_blade', 1) }, skillDefs: { steal: ranked('steal', 4), venom_blade: ranked('venom_blade', 1) },
    masteryEquipment: [{ slot: 'mainHand', category: 'dagger', twoHanded: false }], equippedWeaponTypes: ['dagger'],
  };
  const gambits = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId: 'venom_blade' } } }, { priority: 2, conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId: 'steal' } } }, { priority: 3, conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
  const options = { inventory: { deadly_poison: 1 }, itemDefinitions: items, monsterSkillDefs: Object.fromEntries(trees.monsterSkills.map((s) => [s.id, s])), statusEffectDefs: statuses, stopAfterTick: undefined };
  const monster = { ...slime, hp: 3000, atk: 0, gambit: [] };
  for (let seed = 0; seed < 500; seed++) {
    const run = shared.simulateBattleV2Solo(snapshot, monster, gambits, `flee${seed}`, options);
    const stolen = run.log.events.find((e) => e.action === 'steal');
    if (stolen && stolen.tick < 100 && run.log.events.some((e) => e.tick > stolen.tick + 20)) return { snapshot, gambits, monster, options, run, stolen };
  }
  assert.fail('no fight with a theft');
}

test('solo flee: what was stolen up to the checkpoint is kept, the rest is not; the poison leaves the bag once', async () => {
  const { snapshot, gambits, monster, run, stolen } = realFight();
  const startAt = new Date(Date.now() - (stolen.tick + 4) * 500);
  const events = [...run.log.events, { tick: stolen.tick + 1000, actor: 'character', action: 'steal', itemId: 'part_slime_common' }];
  const fight = solo({
    stolen: run.stolenItems, events, bag: { deadly_poison: 3 }, itemsConsumed: run.itemsConsumed,
    row: {
      startAt, endAt: new Date(Date.now() + 3_600_000), tickDurationMs: 500, seedUsed: run.v2Input.seed,
      startingSnapshot: { snapshot, inventory: { deadly_poison: 1 }, worldMoveSpd: 100000, gambitPage: gambits },
      log: { header: { engineVersion: 2, v2Input: run.v2Input }, events },
    },
  });
  fight.service.getBattleQueue = async () => [fight.battle];
  fight.character.travelIntent = { kind: 'saved-town-teleport', fleeRequested: true, generation: 1 };
  fight.service.dataService.getMonsterById = () => ({ ...monster, moveSpd: 0 });
  assert.equal(await fight.service.attemptFlee('c', 1, 'battle'), 'cancelled');
  assert.equal(fight.inventory[stolen.itemId], 1);
  assert.equal(fight.inventory.part_slime_common ?? 0, stolen.itemId === 'part_slime_common' ? 1 : 0, 'a theft after the escape never happened');
  assert.equal(fight.inventory.deadly_poison, 2);
  assert.deepEqual(fight.lines, [items[stolen.itemId].name]);
  assert.equal(fight.obtained.length, 1);
  await fight.service.attemptFlee('c', 1, 'battle').catch(() => {});
  assert.equal(await fight.service.resolveBattle('battle'), false);
  assert.equal(fight.inventory[stolen.itemId], 1);
  assert.equal(fight.inventory.deadly_poison, 2);
  assert.equal(fight.lines.length, 1);
});

test('solo victory with Venom Blade: the Deadly Poison is removed exactly once', async () => {
  const { run } = realFight();
  assert.deepEqual(run.itemsConsumed, [{ itemId: 'deadly_poison', quantity: 1 }]);
  const won = await settle({ stolen: run.stolenItems, itemsConsumed: run.itemsConsumed, bag: { deadly_poison: 3 } });
  assert.equal(won.inventory.deadly_poison, 2);
});

// ---- party ------------------------------------------------------------------------
async function party({ outcome = 'win', hp = 100, stolen = [HERBS], full = false, fled = false }) {
  const service = Object.create(SharedBattleService.prototype), grants = [], outbox = [], announced = [];
  const players = ['a', 'b'].map((id) => ({ id, kind: 'character', team: 'a', inventory: {}, snapshot: { level: 1, maxHp: 100, maxSp: 50, masteryEquipment: [] } }));
  const after = (mine) => Object.fromEntries(players.map((a) => [a.id, { hp: a.id === 'b' ? hp : 100, sp: 50, inventory: {}, statusEffects: [], cooldowns: {}, foodBuffs: [], ...(a.id === 'b' ? { stolenItems: mine } : {}) }]));
  const row = { id: 'battle', state: 'started', mapId: 'map_green_grounds_0', seed: 's', revision: 1, startAt: new Date(0), endAt: new Date(1000),
    snapshot: { balanceRulesVersion: 1, rewardSnapshot: { monsters: { mon_slime: slime }, items: catalog, globalItemDrops: [] }, actors: [...players, { id: 'monster:a:0', kind: 'monster', team: 'b', definitionId: 'mon_slime' }] },
    // Fled: the precomputed end holds a later theft that the checkpoint never reached.
    log: { outcome, durationTicks: 20, events: [], escapedActorIds: [], actorsAfter: after(fled ? [...stolen, 'part_slime_common'] : stolen) },
    result: { roster: [{ characterId: 'a', killIndex: 3 }] } };
  const repo = { save: async (x) => x, findOneBy: async () => null };
  const manager = { getRepository: () => repo, query: async (sql, args) => { if (sql.startsWith('SELECT * FROM shared_battles')) return row.state === 'started' ? [row] : []; if (sql.startsWith('UPDATE shared_battles SET state=')) row.state = args[1]; return []; } };
  Object.assign(service, {
    data: { getMonsterById: () => slime, getItems: () => catalog, getGlobalItemDrops: () => ({ drops: [] }), getXpToNextLevel: () => 1000 },
    inventory: { canFitInventoryDrop: async () => !full, addItem: async (id, itemId) => grants.push({ id, itemId }) },
    quests: { recordBattleVictory: async () => {} }, battle: { announceSteal: async () => assert.fail('nothing is said before the settlement commits'), announceEscape: async () => {} },
    event: async (_m, characterId, event, payload) => outbox.push({ id: `${outbox.length}`, characterId, event, payload }),
  });
  const ctx = { characters: players.map((a) => ({ id: a.id, level: 1, xp: 0, unspentAttributePoints: 0, dietLevels: {}, knownItemIds: [] })), manager, now: 500 };
  const checkpoint = fled ? { durationTicks: 1, events: [], actorsAfter: after(stolen) } : undefined;
  await service.resolve(ctx, row, async () => {}, fled, checkpoint);
  assert.equal(await service.resolve(ctx, row, async () => {}, fled, checkpoint), false, 'a redelivered job grants nothing');
  // The worker publishes the committed outbox.
  const worker = Object.create(PartyWorkerService.prototype);
  Object.assign(worker, {
    battle: { announceSteal: async (id, itemId, key) => announced.push({ id, itemId, key }), announceEscape: async () => {}, announceRaid: async () => {} },
    logger: { warn() {} }, redis: { publish: async (_c, body) => assert.ok(!body.includes('"stolen":['), 'the list is not sent to the client') },
    emptyQueueBackoff: new Map(), gate: { isLocallyReady: () => true, assertReadyForProcessing: async () => {} }, party: { tryAccepted: async () => {}, matchmake: async () => {} },
    db: { query: async (sql) => sql.startsWith('SELECT * FROM party_outbox') ? outbox.filter((e) => e.event === 'battle:sharedUpdated') : [] },
    characters: { getCharacterDtoById: async () => null }, inventory: { getInventory: async () => [], recordSplitFailure: async () => {} }, townRoster: { syncCharacter: async () => {} },
  });
  await worker.pulse();
  return { grants: grants.filter((g) => g.id === 'b' && (stolen.includes(g.itemId) || g.itemId === 'part_slime_common')), announced };
}

test('party: kept on victory, flight, stalemate and a lost fight the thief lived through; announced after the commit', async () => {
  for (const options of [{}, { fled: true }, { outcome: 'loss' }]) {
    const run = await party(options);
    if (!options.outcome && !options.fled) assert.ok(run.grants.some((g) => g.id === 'b' && g.itemId === HERBS));
    else assert.deepEqual(run.grants, [{ id: 'b', itemId: HERBS }], JSON.stringify(options));
    assert.deepEqual(run.announced, [{ id: 'b', itemId: HERBS, key: 'steal:battle:0' }], JSON.stringify(options));
  }
  const twice = await party({ stolen: [HERBS, HERBS], outcome: 'loss' });
  assert.equal(new Set(twice.announced.map((a) => a.key)).size, 2);
});

test('party: a dead thief or a full bag gets nothing and hears nothing', async () => {
  for (const options of [{ hp: 0 }, { hp: 0, outcome: 'loss' }, { full: true, outcome: 'loss' }, { hp: 0, fled: true }]) {
    const run = await party(options);
    assert.deepEqual([run.grants, run.announced], [[], []], JSON.stringify(options));
  }
});

(async () => {
  let failed = 0;
  for (const [title, fn] of tests) {
    try { await fn(); } catch (error) { failed++; console.error(`FAIL ${title}\n  ${String(error.message).split('\n').slice(0, 6).join('\n  ')}`); }
  }
  console.log(`dagger-steal-settlement: ${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
