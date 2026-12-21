// Christmas 2026: Santa and his tree in every town, his quest, and the hat that doubles drops until the season ends.
// Run after building shared and api.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../../packages/shared/dist');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { QuestService } = require('../dist/apps/api/src/modules/quests/quest.service');
const items = require('../../../items.json');
const maps = require('../../../maps.json').maps;
const npcs = require('../../../npc_catalog.json').npcs;
const quests = require('../../../quests.json').quests;
const scenes = require('../../../town_scenes.json').towns;

const END = '2027-01-16T00:00:00-03:00'; // January 15 is the last day, in Brasília
const at = Date.parse(END);
const hat = items.equipment.find((i) => i.id === 'equip_head_santa_hat');
const quest = quests.find((q) => q.id === 'santa_sleigh_repair');

test('every season date in the catalogues is the same instant', () => {
  assert.equal(hat.dropChanceBonus.until, END);
  assert.equal(quest.availableUntil, END);
  assert.equal(npcs.find((n) => n.id === 'santa_claus').availableUntil, END);
  const towns = maps.filter((m) => m.type === 'town');
  assert.equal(towns.length, 5);
  for (const town of towns) {
    assert.ok(town.npcIds.includes('santa_claus'), `Santa in ${town.id}`);
    const scene = scenes.find((s) => s.mapId === town.id);
    const tree = scene.obstacles.filter((o) => o.kind === 'christmas_tree');
    assert.equal(tree.length, 1, `one tree in ${town.id}`);
    assert.equal(tree[0].availableUntil, END);
    const santa = scene.npcSpots.santa_claus;
    assert.ok(Math.hypot(santa.x - tree[0].x, santa.z - tree[0].z) < 4, `Santa beside the tree in ${town.id}`);
  }
});

test('the quest asks for the five things and gives the hat once', () => {
  assert.deepEqual(quest.objectives[0].items, ['mat_carrot', 'mat_wood', 'mat_silkthread', 'food_honey', 'mat_milk'].map((itemId) => ({ itemId, quantity: 1 })));
  assert.deepEqual(quest.rewards.items.map((i) => i.itemId), ['equip_head_santa_hat']);
  assert.equal(quest.repeatable, false);
  const all = Object.values(items).flat();
  for (const { itemId } of quest.objectives[0].items) assert.ok(all.some((i) => i.id === itemId), itemId);
});

test('the bonus is 2 while equipped, 1 from the end on, and never stacks', () => {
  assert.equal(S.equippedDropMultiplier([hat], at - 1), 2);
  assert.equal(S.equippedDropMultiplier([hat, hat], at - 1), 2);
  assert.equal(S.equippedDropMultiplier([hat], at), 1);
  assert.equal(S.equippedDropMultiplier([null, undefined, {}], at - 1), 1);
  assert.equal(S.isNpcInSeason(npcs, 'santa_claus', at - 1), true);
  assert.equal(S.isNpcInSeason(npcs, 'santa_claus', at), false);
  assert.equal(S.isNpcInSeason(npcs, 'oracle', at), true);
});

const monster = { id: 'mob', level: 1, xpReward: 0, drops: [{ itemId: 'loot', chance: 0.1 }, { itemId: 'rare', chance: 0.02 }] };
const roll = (seed, dropWindow) => S.resolveRewards({ monster, mapId: 'field', outcome: 'win', items: {}, killIndex: 0, seed, globalItemDrops: [{ itemId: 'gem', baseChancePercent: 5, maxChancePercent: 5 }], dropWindow }).drops.map((d) => d.itemId);

test('doubling keeps every plain drop and gives about twice as many, global drops included', () => {
  const N = 40000, plain = {}, doubled = {};
  for (let i = 0; i < N; i++) {
    const a = roll(`s${i}`), b = roll(`s${i}`, { from: 0, to: 2 }), extra = roll(`s${i}`, { from: 1, to: 2 });
    for (const id of a) { plain[id] = (plain[id] ?? 0) + 1; assert.ok(b.includes(id)); }
    for (const id of b) doubled[id] = (doubled[id] ?? 0) + 1;
    assert.deepEqual([...a, ...extra].sort(), [...b].sort());
  }
  for (const id of ['loot', 'rare', 'gem']) {
    const ratio = doubled[id] / plain[id];
    assert.ok(ratio > 1.8 && ratio < 2.2, `${id}: ×${ratio.toFixed(2)}`);
  }
});

/** Resolves one won party battle (a and b alive) and returns what each was granted. */
async function party(seed, dropMultipliers) {
  const service = Object.create(SharedBattleService.prototype);
  const after = { hp: 100, sp: 100, inventory: {}, statusEffects: [], cooldowns: {}, foodBuffs: [] };
  const actors = ['a', 'b'].map((id) => ({ id, kind: 'character', team: 'a', inventory: {}, snapshot: { level: 1, maxHp: 100, maxSp: 100, masteryEquipment: [] } }));
  actors.push({ id: 'monster:a:0', kind: 'monster', team: 'b', definitionId: 'mob' });
  const mob = { ...monster, drops: [{ itemId: 'loot', chance: 0.2 }] };
  const row = { id: seed, state: 'started', mapId: 'field', seed, revision: 1, startAt: new Date(0), endAt: new Date(1000), snapshot: { actors, dropMultipliers, rewardSnapshot: { monsters: { mob }, items: {}, globalItemDrops: [] } }, log: { outcome: 'win', durationTicks: 2, events: [], actorsAfter: { a: { ...after }, b: { ...after } } }, result: { roster: [] } };
  const characters = ['a', 'b'].map((id) => ({ id, hpCurrent: 100, spCurrent: 100, level: 1, xp: 0, dietLevels: {}, knownItemIds: [] }));
  const got = { a: 0, b: 0 }, multipliers = {};
  const repo = { save: async (v) => v, findOneBy: async () => null, findOneByOrFail: async ({ id }) => characters.find((c) => c.id === id) };
  const manager = { getRepository: () => repo, query: async (sql) => (sql.startsWith('SELECT * FROM shared_battles') ? [row] : []) };
  Object.assign(service, {
    data: { getMonsterById: () => mob, getItems: () => ({}), getGlobalItemDrops: () => ({ drops: [] }) },
    inventory: { canFitInventoryDrop: async () => true, addItem: async (id, _item, qty) => { got[id] += Number(qty); } },
    quests: { recordBattleVictory: async (_m, c, _b, _s, multiplier) => { multipliers[c.id] = multiplier; } },
  });
  await service.resolve({ party: { id: 'p', mapId: 'field' }, characters, manager, now: 1000 }, row, async () => {});
  return { got, multipliers };
}

test('party: the wearer gets about twice their share and nobody loses a drop', async () => {
  const sum = { plain: { a: 0, b: 0 }, hat: { a: 0, b: 0 } };
  for (let i = 0; i < 4000; i++) {
    const plain = (await party(`p${i}`, undefined)).got;
    const worn = await party(`p${i}`, { a: 2, b: 1 });
    assert.equal(worn.got.b, plain.b, 'the one without a hat keeps exactly the same loot');
    assert.ok(worn.got.a >= plain.a);
    assert.deepEqual(worn.multipliers, { a: 2, b: 1 });
    for (const id of ['a', 'b']) { sum.plain[id] += plain[id]; sum.hat[id] += worn.got[id]; }
  }
  const ratio = sum.hat.a / sum.plain.a;
  assert.ok(ratio > 1.75 && ratio < 2.25, `wearer ×${ratio.toFixed(2)}`);
});

test('an accepted quest expires with the season, or with its own limit if that is sooner', () => {
  const expiryFor = (q, when) => QuestService.prototype['expiryFor'].call({}, q, new Date(when));
  assert.equal(expiryFor(quest, at - 1000).getTime(), at);
  assert.equal(expiryFor({ timeLimitSeconds: 60, availableUntil: END }, at - 3600_000).getTime(), at - 3540_000);
  assert.equal(expiryFor({ timeLimitSeconds: null }, at), null);
});

test('Santa and the quest are gone once the season is over', async () => {
  const service = Object.create(QuestService.prototype);
  const character = { id: 'c', level: 1, currentMapId: 'map_town', status: 'town', pendingMapTransition: null, travelIntent: null };
  const manager = { query: async () => [], getRepository: () => ({ find: async () => [], findOne: async () => character }) };
  service.data = { getMapById: () => maps.find((m) => m.id === 'map_town'), getNpcCatalog: () => ({ npcs }), getQuests: () => ({ quests }) };
  const realNow = Date.now;
  try {
    Date.now = () => at - 1;
    assert.equal(await service['eligible'](character, quest, manager), true);
    assert.equal((await service['characterAtTown'](manager, 'c', 'santa_claus')).id, 'c');
    Date.now = () => at;
    assert.equal(await service['eligible'](character, quest, manager), false);
    await assert.rejects(service['characterAtTown'](manager, 'c', 'santa_claus'), /not present/);
  } finally { Date.now = realNow; }
});
