// The Teleporter: Caelum <-> Sierra and Sierra <-> Kwaiouá, 2500 gold, paid and travelled in one transaction.
// Run after building shared and api.
const test = require('node:test');
const assert = require('node:assert/strict');
const dist = '../dist/apps/api/src';
const { MapService } = require(`${dist}/modules/map/map.service`);
const { TownTeleportDto } = require(`${dist}/modules/map/dto/town-teleport.dto`);
const { validateSync } = require('class-validator');
const S = require('../../../packages/shared/dist');
const npcs = require('../../../npc_catalog.json').npcs;
const maps = require('../../../maps.json').maps;
const scenes = require('../../../town_scenes.json').towns;

const SIERRA = 'map_town', CAELUM = 'map_emperial_capital_caelum', TABA = 'map_kwaioua_taba';
const npc = npcs.find((n) => n.id === 'teleporter');

function setup(over = {}, members = [], kind = 'manual') {
  const c = { id: 'c', userId: 'u', currentMapId: SIERRA, status: 'town', travelIntent: null, pendingMapTransition: null, gold: 3000, discoveredMapIds: [SIERRA, CAELUM, TABA], ...over };
  const calls = [];
  const ctx = { manager: { getRepository: () => ({ save: async () => calls.push('saved') }) }, characters: [c], now: Date.now(), members, party: members.length ? { kind } : null };
  const party = { serialized: async (_ids, fn) => fn(ctx), leaveForTrip: async (_ctx, id) => calls.push(`left:${id}`) };
  const svc = Object.create(MapService.prototype);
  Object.assign(svc, {
    dataService: { getMapById: (id) => maps.find((m) => m.id === id), getNpcCatalog: () => ({ npcs }) },
    battleService: { partyCoordinator: () => party },
    mapPresenceService: { syncCharacter: async (id, from) => calls.push(`presence:${id}:${from}`) },
    logger: { warn() {} },
  });
  return { svc, c, calls };
}
const code = (expected) => (e) => e.getStatus() === 400 && e.getResponse().code === expected;

test('the catalogue: 2500 gold and exactly the two trips asked for, both ways', () => {
  assert.equal(npc.teleport.price, 2500);
  assert.deepEqual(S.teleportDestinations(npc, SIERRA).sort(), [CAELUM, TABA].sort());
  assert.deepEqual(S.teleportDestinations(npc, CAELUM), [SIERRA]);
  assert.deepEqual(S.teleportDestinations(npc, TABA), [SIERRA]);
  assert.deepEqual(S.teleportDestinations(npc, 'map_outpost'), []);
  const homes = maps.filter((m) => m.npcIds?.includes('teleporter')).map((m) => m.id).sort();
  assert.deepEqual(homes, [SIERRA, CAELUM, TABA].sort());
  for (const id of homes) {
    const scene = scenes.find((s) => s.mapId === id), spot = scene.npcSpots.teleporter;
    const stone = scene.obstacles.filter((o) => o.kind === 'waystone');
    assert.equal(stone.length, 1, id);
    assert.ok(Math.hypot(stone[0].x - spot.x, stone[0].z - spot.z) < 3, `${id}: she stands by the stone`);
  }
});

test('pays and arrives: gold, map and presence', async () => {
  const { svc, c, calls } = setup();
  assert.deepEqual(await svc.teleportBetweenTowns('c', CAELUM), { currentMapId: CAELUM, goldSpent: 2500 });
  assert.equal(c.gold, 500);
  assert.equal(c.currentMapId, CAELUM);
  assert.equal(c.status, 'town');
  assert.deepEqual(calls, ['saved', `presence:c:${SIERRA}`]);
});

test('refuses without charging: no gold, no such trip, on the road, out of town', async () => {
  for (const [over, to, expected] of [
    [{ gold: 2499 }, CAELUM, 'TELEPORT_GOLD'],
    [{ currentMapId: CAELUM }, TABA, 'TELEPORT_ROUTE'],
    [{ discoveredMapIds: [SIERRA] }, CAELUM, 'TELEPORT_UNVISITED'],
    [{ discoveredMapIds: [SIERRA, CAELUM] }, TABA, 'TELEPORT_UNVISITED'],
    [{ discoveredMapIds: null }, CAELUM, 'TELEPORT_UNVISITED'],
    [{}, 'map_green_grounds_0', 'TELEPORT_ROUTE'],
    [{}, SIERRA, 'TELEPORT_ROUTE'],
    [{ currentMapId: 'map_outpost' }, SIERRA, 'TELEPORT_PLACE'],
    [{ travelIntent: { kind: 'route' } }, CAELUM, 'TELEPORT_PLACE'],
    [{ currentMapId: 'map_green_grounds_0', status: 'grinding' }, CAELUM, 'TELEPORT_PLACE'],
  ]) {
    const { svc, c, calls } = setup(over);
    const before = { ...c };
    await assert.rejects(svc.teleportBetweenTowns('c', to), code(expected), expected);
    assert.deepEqual(c, before, expected);
    assert.deepEqual(calls, [], expected);
  }
});

test('a newcomer who walked there once may go back and forth', async () => {
  const { svc, c } = setup({ currentMapId: CAELUM, discoveredMapIds: [SIERRA, CAELUM], gold: 5000 });
  await svc.teleportBetweenTowns('c', SIERRA);
  await svc.teleportBetweenTowns('c', CAELUM);
  assert.deepEqual([c.currentMapId, c.gold], [CAELUM, 0]);
});

for (const kind of ['manual', 'auto']) test(`she takes one person at a time: the ${kind} party is left behind`, async () => {
  const { svc, c, calls } = setup({}, [{ characterId: 'c' }, { characterId: 'd' }], kind);
  await svc.teleportBetweenTowns('c', TABA);
  assert.equal(c.currentMapId, TABA);
  assert.equal(calls[0], 'left:c');
});

test('the request only takes a map id', () => {
  const errors = (destinationMapId) => validateSync(Object.assign(new TownTeleportDto(), { destinationMapId })).length;
  assert.equal(errors(CAELUM), 0);
  for (const bad of [undefined, 5, { $ne: '' }, 'x'.repeat(81)]) assert.equal(errors(bad), 1);
});
