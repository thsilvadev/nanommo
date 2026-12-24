// Direct-execution Node test: `node apps/api/test/reward-draw-secret.test.js` (after building shared and api).
// Rewards are drawn from a seed only the server can compute. The public parts of a fight no longer tell what it pays.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mock } = require('node:test');
process.env.JWT_SECRET = 'first-test-secret';
const S = require('@nanommo/shared');
const { start, monsters } = require('./future-combat-same-draw.test.js');
const { Character, InventoryItem, GambitPage, MapKillCounter, EquippedItem, QuestInstance } = require('../dist/apps/api/src/database/entities');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { MapService } = require('../dist/apps/api/src/modules/map/map.service');
const { QuestService } = require('../dist/apps/api/src/modules/quests/quest.service');
const { publicQueueEntry } = require('../dist/apps/api/src/modules/battle/queue-entry-privacy');
const draw = require('../dist/apps/api/src/config/reward-draw');

const withSecret = async (secret, work) => { const old = process.env.JWT_SECRET; if (secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret; try { return await work(); } finally { process.env.JWT_SECRET = old; } };
const parts = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id: `part_${id}`, name: id, type: 'monster_part' }));
const ids = (drops) => drops.map((drop) => drop.itemId);
/** What the reward code pays for a solo row, for any seed. */
const payout = (row, seed) => {
  const pay = (id, stream) => ids(S.resolveRewards({ monster: monsters.find((m) => m.id === id), mapId: row.mapId, outcome: 'win', items: { monsterParts: parts }, killIndex: Number(/:(\d+)$/.exec(row.seedUsed)[1]), seed: stream, characterLevel: 1, globalItemDrops: [] }).drops);
  const raid = row.log.header.raidMonsterId;
  return [...pay(row.monsterId, seed), ...(raid ? pay(raid, `${seed}:raid`) : [])];
};
const farm = async (fights) => { const w = await start(); for (let i = 0; i < fights; i++) await w.finish(); return w; };

/** Two members on one map with a thief's chance on every monster; `resolve` pays the stored row. */
function party(clockSeed) {
  const bandit = { ...monsters[0], id: 'mon_bandit_like', drops: parts.map(({ id: itemId }) => ({ itemId, chance: 0.5 })) };
  const characters = ['a', 'b'].map((id) => ({ id, name: id, level: 1, hpCurrent: 1000, spCurrent: 0, xp: 0, dietLevels: {}, diet: [], knownItemIds: [], lastGrindStance: 'hunting', activeGambitPageId: 'p' }));
  const grants = [], questDraws = []; let row;
  const repos = new Map([
    [InventoryItem, { findBy: async () => [] }], [EquippedItem, { findBy: async () => [] }],
    [GambitPage, { findOneBy: async () => ({ lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }] }) }],
    [MapKillCounter, { findOneBy: async () => ({ epoch: 0, mapKillCount: 0 }), save: async (v) => v }],
    [Character, { save: async (v) => v, findOneByOrFail: async ({ id }) => characters.find((c) => c.id === id) }],
  ]);
  const manager = {
    getRepository: (entity) => repos.get(entity) ?? { findOneBy: async () => null, create: (v) => v, save: async (v) => v },
    query: async (sql, args) => {
      if (sql.startsWith('INSERT INTO shared_battles')) row = { id: 'battle', state: 'started', mapId: 'map_field', seed: args[3], revision: 1, startAt: new Date(args[4]), endAt: new Date(args[5]), snapshot: JSON.parse(args[6]), log: JSON.parse(args[7]), result: JSON.parse(args[8]) };
      return sql.startsWith('SELECT * FROM shared_battles') ? [row] : [];
    },
  };
  const service = Object.assign(Object.create(SharedBattleService.prototype), {
    battle: { buildCharacterSnapshot: async () => ({ level: 1, hp: 1000, sp: 0, maxHp: 1000, maxSp: 0, atk: 60, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 5, dex: 5, luk: 5, attackSpeed: 200, moveSpeed: 120, equippedWeaponTypes: [], skills: {}, skillDefs: {}, statusEffects: [], foodBuffs: [] }) },
    data: { getMonstersInMap: () => [bandit], getMonsterById: () => bandit, getMapById: () => ({ monsters: [] }), getItems: () => ({ monsterParts: parts }), getGlobalItemDrops: () => ({ drops: [] }), getMonsterSkills: () => [], getStatusEffects: () => [], getXpToNextLevel: () => 1e9, getItemById: () => null },
    inventory: { canFitInventoryDrop: async () => true, addItem: async (id, itemId) => { grants.push(`${id}:${itemId}`); } },
    quests: { recordBattleVictory: async (...args) => { questDraws.push(args[5]); } }, logger: { log() {}, warn() {} },
  });
  const ctx = () => ({ party: { id: 'party', mapId: 'map_field', leaderCharacterId: 'a' }, characters, members: characters.map((c, orderIndex) => ({ characterId: c.id, orderIndex })), manager, now: Date.now() });
  return {
    begin: async () => { await service.start(ctx(), { dueAt: new Date(), seed: clockSeed }); return row; },
    resolve: async (stored) => { row = structuredClone(stored); grants.length = questDraws.length = 0; await service.resolve(ctx(), row, async () => {}); return [...grants]; },
    questDraws,
  };
}

async function main() {
  mock.timers.enable({ apis: ['Date'] });

  { // The draw itself: repeatable, bound to the secret and to what it is for, and it gives neither the secret nor the key away.
    const one = draw.secretSeed('reward', 'c:map:mon:1:0:1');
    assert.match(one, /^[0-9a-f]{64}$/); assert.equal(draw.secretSeed('reward', 'c:map:mon:1:0:1'), one);
    assert.notEqual(draw.secretSeed('reward', 'c:map:mon:2:0:2'), one);
    assert.notEqual(draw.secretSeed('fight', 'c:map:mon:1:0:1'), one, 'the fight, which the client watches, says nothing about the rewards');
    assert.notEqual(await withSecret('other', () => draw.secretSeed('reward', 'c:map:mon:1:0:1')), one);
  }
  { // No secret: production refuses to start; elsewhere the development value is used and said aloud.
    assert.throws(() => draw.assertRewardDrawSecret({ NODE_ENV: 'production' }), /JWT_SECRET/);
    assert.throws(() => draw.assertRewardDrawSecret({ NODE_ENV: 'production', JWT_SECRET: '  ' }), /JWT_SECRET/);
    const said = []; const warn = (text) => said.push(text);
    draw.assertRewardDrawSecret({ JWT_SECRET: 'a-real-one' }, warn); assert.deepEqual(said, []);
    draw.assertRewardDrawSecret({}, warn); assert.equal(said.length, 1);
    const example = /^JWT_SECRET=(.+)$/m.exec(require('node:fs').readFileSync(`${__dirname}/../../../.env.example`, 'utf8'))[1];
    draw.assertRewardDrawSecret({ JWT_SECRET: example }, warn); assert.equal(said.length, 2, 'the value of .env.example is public');
    const from = process.cwd(); process.chdir(require('node:os').tmpdir()); // the production image has no .env.example
    try { draw.assertRewardDrawSecret({ NODE_ENV: 'production', JWT_SECRET: example }, warn); } finally { process.chdir(from); }
    assert.equal(said.length, 3, 'said in the container too');
    assert(!said.join().includes(example), 'the value is never written');
    await withSecret(undefined, async () => {
      const env = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
      try { assert.throws(() => draw.secretSeed('reward', 'x'), /JWT_SECRET/); } finally { if (env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = env; }
    });
  }
  { // Solo and raids: the seed a player can rebuild pays something else; the server's pays what is stored.
    const w = await farm(14); let raids = 0, guessed = 0;
    for (const row of w.rows) {
      raids += row.log.header.raidMonsterId ? 1 : 0;
      assert.deepEqual(ids(row.drops), payout(row, draw.secretSeed('reward', row.seedUsed)), row.seedUsed);
      if (JSON.stringify(payout(row, row.seedUsed)) === JSON.stringify(ids(row.drops))) guessed++;
      assert.notEqual(row.log.header.v2Input.seed, row.seedUsed, 'the combat, theft included, is drawn from the secret too');
      const sent = JSON.stringify(publicQueueEntry({ ...row, resolved: false }));
      assert(!sent.includes(row.log.header.v2Input.seed) && !sent.includes(row.startingSnapshot.rewardSeed), 'neither seed goes out before the end');
    }
    assert(raids > 0, 'a raid was looked at'); assert(guessed < w.rows.length / 2, `${guessed} of ${w.rows.length} guessed`);
    const stored = JSON.stringify(w.rows); assert(!stored.includes(process.env.JWT_SECRET), 'the secret is never stored');
    const again = await farm(14);
    assert.deepEqual(again.rows.map((row) => [row.seedUsed, row.drops, row.endAt]), w.rows.map((row) => [row.seedUsed, row.drops, row.endAt]), 'same secret, same fights');
    const other = await withSecret('second-test-secret', () => farm(14));
    assert.notDeepEqual(other.rows.map((row) => row.drops), w.rows.map((row) => row.drops), 'another secret, other rewards');
    assert.deepEqual(other.rows.map((row) => row.monsterId), w.rows.map((row) => row.monsterId), 'the monsters are not rewards');
  }
  { // A queued fight pays what it stored, whatever the secret is when it ends. Quest drops too.
    const w = await start(), [queued] = await w.queue(), drops = structuredClone(queued.drops), seen = [];
    w.service.questService = { recordBattleVictory: async (...args) => { seen.push(args[5]); } };
    await withSecret('second-test-secret', () => w.finish());
    assert(queued.resolved); assert.deepEqual(queued.drops, drops); assert.equal(seen[0], queued.startingSnapshot.rewardSeed);
    const [old] = await w.queue(); delete old.startingSnapshot.rewardSeed; seen.length = 0; // queued by the version before
    await w.finish(); assert.equal(seen[0], old.id);
  }
  { // Party.
    const p = party('party:map:1'), row = structuredClone(await p.begin()), grants = await p.resolve(row);
    assert.equal(row.seed, 'party:map:1', 'the reservation keeps its identity'); assert.equal(row.snapshot.foesFleeAtTick, S.ENDLESS_FIGHT_TICKS, 'a party fight has its 15 minutes');
    assert.equal(row.snapshot.seed, draw.secretSeed('fight', 'party:map:1')); assert.equal(row.snapshot.rewardSeed, draw.secretSeed('reward', 'party:map:1'));
    assert(grants.length > 0); assert.deepEqual(await p.resolve(row), grants, 'a retry pays the same');
    assert(p.questDraws.every((seed) => seed.startsWith(row.snapshot.rewardSeed)));
    assert.deepEqual(await withSecret('second-test-secret', () => p.resolve(row)), grants, 'from what it stored');
    // A row stored by the version before has no reward seed: it pays from its own, as it did.
    const { rewardSeed, ...snapshot } = row.snapshot, old = await p.resolve({ ...row, snapshot });
    assert.notDeepEqual(old, grants, 'the seed a player can guess pays something else');
    assert(p.questDraws.length > 0 && p.questDraws.every((seed) => seed === undefined), 'and leaves the quest drops as they were');
    const expected = row.snapshot.actors.filter((a) => a.kind === 'monster').flatMap((m) => ids(S.resolveRewards({ monster: row.snapshot.rewardSnapshot.monsters[m.definitionId], mapId: 'map_field', outcome: 'win', items: { monsterParts: parts }, killIndex: 0, seed: `party:map:1:${m.id}:drops`, characterLevel: 1, globalItemDrops: [] }).drops));
    assert.deepEqual(old.map((grant) => grant.split(':')[1]).sort(), expected.sort());
  }
  { // Quest drops follow the seed they are given; without one, the battle's id as before.
    const quest = { id: 'q', objectives: [{ id: 'o', type: 'monster_drop', quantity: 1000, monsterIds: ['m'], itemId: 'i', itemQuantity: 1, chancePercent: 50 }] };
    const wins = async (seedOf) => {
      const got = [];
      for (let i = 0; i < 40; i++) {
        const instance = { id: 'inst', questId: 'q', acceptedAt: new Date(0), progress: {} };
        const manager = { getRepository: () => ({ find: async () => [instance], save: async (v) => v }) };
        const service = Object.assign(Object.create(QuestService.prototype), { expire: async () => {}, definition: () => quest, grantQuestDrop: async () => 1 });
        await service.recordBattleVictory(manager, { id: 'c' }, { id: `b${i}`, monsterId: 'm', mapId: 'x', endAt: new Date() }, false, 1, seedOf?.(i));
        got.push(instance.progress.o === 1);
      }
      return got;
    };
    const rolled = (key) => createHash('sha256').update(`${key}:inst:o`).digest().readUInt32BE(0) % 10000 < 5000;
    assert.deepEqual(await wins(), Array.from({ length: 40 }, (_, i) => rolled(`b${i}`)));
    assert.deepEqual(await wins((i) => `s${i}`), Array.from({ length: 40 }, (_, i) => rolled(`s${i}`)));
  }
  { // Gathering: the material and the quest find of the next cycles cannot be computed either.
    const pool = [{ itemId: 'one', weight: 50 }, { itemId: 'two', weight: 50 }];
    const gather = async () => {
      const granted = [], now = Date.now(), character = { id: 'c', status: 'grinding', currentMapId: 'm', travelIntent: null, gatheringLevel: 1, gatheringXp: 0, knownItemIds: [], gatheringCycle: { progress: 0, cycleIndex: 0, lastUpdatedAt: new Date(now - 14_400_000).toISOString() } };
      const builder = { where: () => builder, andWhere: () => builder, orderBy: () => builder, getMany: async () => [] };
      const repo = { findOne: async () => character, save: async (v) => v }, manager = { query: async () => [], getRepository: (e) => (e === Character ? repo : { createQueryBuilder: () => builder }), transaction: async (fn) => fn(manager) };
      repo.manager = manager;
      const service = Object.assign(Object.create(MapService.prototype), {
        characterRepo: repo, questService: { applyGatheringBonuses: async () => {} }, mapPresenceService: { countActiveGrinders: async () => 1 }, idleJournal: { gathered: async () => {} }, scheduleStationaryActivity: async () => {}, logger: { log() {}, warn() {} },
        battleService: { withCharacterQueueLock: async (_id, fn) => fn(), publishQueueUpdated: async () => {}, publishItemsObtained: async () => {} },
        dataService: { getMapById: () => ({ id: 'm', type: 'grind', mapLength: 25, gatheringPool: pool }), getItemById: () => null }, inventoryService: { canFitInventoryDrop: async () => true, addItem: async (_id, itemId) => { granted.push(itemId); } },
      });
      await service.advanceStationaryActivity('c', 0); return granted;
    };
    const found = await gather(); assert(found.length > 20, `${found.length} cycles`);
    const guess = found.map((_item, i) => (S.deterministicIntInclusive(`c:m:${i}:material`, 1, 100) <= 50 ? 'one' : 'two'));
    assert.notDeepEqual(found, guess); assert.deepEqual(await gather(), found); assert.notDeepEqual(await withSecret('second-test-secret', gather), found);
    const quest = { id: 'q', objectives: [{ id: 'o', type: 'gathering_bonus', mapIds: ['m'], quantity: 1000, itemQuantity: 1, containerItem: 'i', chancePercent: 50 }] };
    const finds = async () => { const got = []; for (let i = 0; i < 40; i++) { const row = { id: 'inst', questId: 'q', acceptedAt: new Date(0), progress: {} };
      await Object.assign(Object.create(QuestService.prototype), { expire: async () => {}, definition: () => quest, grantQuestDrop: async () => 1 }).applyGatheringBonuses({ getRepository: () => ({ find: async () => [row], save: async (v) => v }) }, { id: 'c' }, 'm', i); got.push(row.progress.o === 1); } return got; };
    const open = Array.from({ length: 40 }, (_, i) => createHash('sha256').update(`c:m:${i}:inst:o:gather`).digest().readUInt32BE(0) % 10000 < 5000);
    assert.notDeepEqual(await finds(), open); assert.deepEqual(await finds(), await finds());
  }
  console.log('reward-draw-secret passed');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
