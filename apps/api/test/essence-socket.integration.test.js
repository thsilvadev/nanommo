/**
 * Opt-in: socketing on a real, disposable PostgreSQL (parallel calls, and a party member's action held by a shared battle).
 * ESSENCE_TEST_DATABASE_URL=postgres://...@127.0.0.1:PORT/nanommo_essence_test node apps/api/test/essence-socket.integration.test.js
 * The database is rebuilt from the entities, so any other database name is refused.
 */
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { DataSource } = require('typeorm');
const url = process.env.ESSENCE_TEST_DATABASE_URL;
if (!url) { console.log('essence-socket integration: skipped, ESSENCE_TEST_DATABASE_URL is not set'); process.exit(0); }
if (new URL(url).pathname !== '/nanommo_essence_test') throw Error('Refusing non-disposable database');
const entities = require('../dist/apps/api/src/database/entities');
const { EquipmentService } = require('../dist/apps/api/src/modules/equipment/equipment.service');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { PartyDeadlineGuard1800600000000 } = require('../dist/apps/api/src/database/migrations/1800600000000-PartyDeadlineGuard');
const byId = Object.fromEntries(Object.values(require('../../../items.json')).filter(Array.isArray).flat().map((item) => [item.id, item]));
const BEE = 'essence_mutantbee', WOLF = 'essence_direwolf';

const db = new DataSource({ type: 'postgres', url, entities: Object.values(entities).filter((entity) => typeof entity === 'function') });
const data = { getItemById: (id) => byId[id] ?? null, getMapById: (id) => ({ id, type: 'grind' }) };
const shared = new SharedBattleService(db, {}, data, {}, {}, {});
const party = new PartyService(db, {}, data, shared, {}, {});
party.get = async () => null; // the group window's view, not under test
(async () => {
  await db.initialize();
  await db.synchronize(true);
  await db.query(`ALTER TABLE users ALTER COLUMN role SET DEFAULT 'player'`); // set by its migration, not by the entity
  await db.query('DROP FUNCTION IF EXISTS check_party_deadline_at_commit()');
  const runner = db.createQueryRunner();
  try { await new PartyDeadlineGuard1800600000000().up(runner); } finally { await runner.release(); }
  const bag = db.getRepository(entities.InventoryItem), characters = db.getRepository(entities.Character);
  // Calls run side by side: only the row locks keep them apart, not the battle-queue lock.
  const gear = new EquipmentService(db.getRepository(entities.EquippedItem), characters, {}, bag, {}, data, { runFutureCombatMutation: (_id, work) => work() });
  const user = await db.getRepository(entities.User).save({ email: 'essence@test.invalid', emailVerified: true, provider: 'local' });
  const hero = await characters.save({ userId: user.id, name: 'Essences', hpCurrent: 100, spCurrent: 50, lastSeenAt: new Date(), currentMapId: 'field', status: 'grinding' });
  let slotIndex = 0;
  const give = async (itemId, quantity = 1, instanceData = null) => (await bag.save({ characterId: hero.id, location: 'inventory', slotIndex: slotIndex++, itemId, quantity, instanceData })).id;
  const row = (id) => bag.findOneBy({ id });
  const request = async (essence, piece) => {
    const [seenEssence, seenPiece] = await Promise.all([row(essence), row(piece)]);
    return { essenceInventoryItemId: essence, essenceItemId: seenEssence?.itemId, equipmentInventoryItemId: piece, equipmentItemId: seenPiece.itemId, equipmentInstanceData: seenPiece.instanceData };
  };
  const version = async () => (await characters.findOneBy({ id: hero.id })).stateVersion;

  for (let round = 0; round < 15; round++) {
    const bee = await give(BEE), pieces = await Promise.all(['equip_sword_t2', 'equip_dagger_t2', 'equip_greatsword_t2'].map((id) => give(id)));
    const requests = await Promise.all(pieces.map((piece) => request(bee, piece)));
    const results = await Promise.allSettled(requests.map((one) => gear.socketEssence(hero.id, one)));
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    for (const result of results) if (result.status === 'rejected') assert.equal(result.reason.getResponse?.().code, 'ESSENCE_NOT_FOUND', result.reason.stack);
    assert.equal(await row(bee), null);
    const held = (await Promise.all(pieces.map(row))).flatMap((piece) => piece.instanceData?.essences ?? []);
    assert.deepEqual(held, [BEE]);
    const stack = await give(WOLF, 5), sword = await give('equip_greatsword_t3', 1, { refinementLevel: 7 }), before = await version();
    const click = await request(stack, sword);
    const clicks = await Promise.allSettled([1, 2, 3].map(() => gear.socketEssence(hero.id, click)));
    assert.equal(clicks.filter((click) => click.status === 'fulfilled').length, 1);
    assert.equal((await row(stack)).quantity, 4);
    assert.deepEqual((await row(sword)).instanceData, { refinementLevel: 7, essences: [WOLF] });
    assert.equal(await version(), before + 1, 'the refused clicks change nothing');
    await bag.delete({ characterId: hero.id }); slotIndex = 0;
  }

  // A party member during a shared battle.
  const bee = await give(BEE), wolf = await give(WOLF), sword = await give('equip_greatsword_t3', 1, { rolledStat: 'atk', refinementLevel: 7, rolledStatValue: 15 });
  const partyId = randomUUID(), battleId = randomUUID();
  await db.query(`INSERT INTO parties(id,kind,"leaderCharacterId","mapId") VALUES($1,'manual',$2,'field')`, [partyId, hero.id]);
  await db.query('INSERT INTO party_members("partyId","characterId","orderIndex") VALUES($1,$2,0)', [partyId, hero.id]);
  await db.query(`INSERT INTO shared_battles(id,"mapId",seed,"startAt","endAt",state,snapshot,log) VALUES($1,'field','battle',clock_timestamp(),clock_timestamp()+interval '1 minute','started','{}','{}')`, [battleId]);
  await db.query('INSERT INTO active_battle_participants("characterId","battleId") VALUES($1,$2)', [hero.id, battleId]);
  const command = async (essence, piece, requestId = randomUUID()) => {
    const body = await request(essence, piece);
    await party.serialized([hero.id], (ctx) => shared.enqueue(ctx, hero.id, requestId, 'essence_socket', body));
    await party.enqueueDrain(hero.id);
    return (await db.query('SELECT status FROM character_action_intents WHERE "clientRequestId"=$1', [requestId]))[0].status;
  };
  const clicks = await Promise.allSettled([command(bee, sword), command(bee, sword)]);
  assert.deepEqual(clicks.map((click) => click.value ?? click.reason.getResponse().code).sort(), ['ESSENCE_NOT_FOUND', 'pending']);
  assert.equal(await command(wolf, sword), 'pending');
  assert.equal((await row(bee)).quantity, 1, 'nothing changes during the battle');
  const before = await version();
  await db.query('DELETE FROM active_battle_participants WHERE "characterId"=$1', [hero.id]);
  await party.enqueueDrain(hero.id);
  assert.deepEqual((await row(sword)).instanceData, { rolledStat: 'atk', refinementLevel: 7, rolledStatValue: 15, essences: [BEE, WOLF] });
  assert.equal(await row(bee), null); assert.equal(await row(wolf), null);
  assert(await version() > before);
  const [failed] = await db.query(`SELECT count(*)::int AS n FROM character_action_intents WHERE status<>'applied'`);
  assert.equal(failed.n, 0);

  // Leaving the party with one on hold: the worker drains it for the character alone.
  const slime = await give('essence_slime'), helmet = await give('equip_head_phys_t2');
  await db.query('INSERT INTO active_battle_participants("characterId","battleId") VALUES($1,$2)', [hero.id, battleId]);
  assert.equal(await command(slime, helmet), 'pending');
  await party.leave(hero.id);
  await db.query('DELETE FROM active_battle_participants WHERE "characterId"=$1', [hero.id]);
  assert.equal((await party.member(hero.id)).pendingLeave, true, 'during the battle the member only asks to leave');
  await party.leave(hero.id);
  assert.equal(await party.member(hero.id), null);
  await party.enqueueDrain(hero.id);
  assert.deepEqual((await row(helmet)).instanceData, { essences: ['essence_slime'] }); assert.equal(await row(slime), null);
  console.log('essence-socket integration: parallel calls spend one essence once, and a party action waits for the battle');
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => db.isInitialized && db.destroy());
