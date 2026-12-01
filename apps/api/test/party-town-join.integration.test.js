// Disposable PostgreSQL only. Build API first, then set PARTY_REGRESSION_DATABASE_URL.
const assert = require('node:assert/strict');
const { DataSource } = require('typeorm');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');
const { PartyDeadlineGuard1800600000000 } = require('../dist/apps/api/src/database/migrations/1800600000000-PartyDeadlineGuard');
const url = process.env.PARTY_REGRESSION_DATABASE_URL;
if (!url || new URL(url).pathname !== '/nanommo_party_regression') throw Error('Disposable nanommo_party_regression database required');
const db = new DataSource({ type: 'postgres', url });
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const I = '00000000-0000-4000-8000-00000000000c';

(async () => {
  await db.initialize();
  // Each run owns an isolated schema, including the actual deferred deadline trigger.
  const runner = db.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    await runner.query('CREATE SCHEMA party_join_regression');
    await runner.query('SET LOCAL search_path TO party_join_regression');
    await runner.query(`
      CREATE TABLE characters (id uuid PRIMARY KEY, name text, "currentMapId" text);
      CREATE TABLE parties (id uuid PRIMARY KEY, kind text, "leaderCharacterId" uuid, "mapId" text, revision int DEFAULT 1, "updatedAt" timestamptz);
      CREATE TABLE party_members ("partyId" uuid, "characterId" uuid, "orderIndex" int);
      CREATE TABLE party_invites (id uuid PRIMARY KEY, "inviterId" uuid, "candidateId" uuid, "partyId" uuid, mode text, status text, revision int DEFAULT 1, "expiresAt" timestamptz, "createdAt" timestamptz DEFAULT clock_timestamp());
      CREATE TABLE encounter_clocks ("ownerKind" text, "ownerId" uuid, "mapId" text, status text, "dueAt" timestamptz, seed text);
      CREATE TABLE battle_queue_entries ("characterId" uuid, "startAt" timestamptz, resolved boolean, "seedUsed" text);
      CREATE TABLE active_battle_participants ("characterId" uuid);
      CREATE TABLE party_outbox (id uuid, "characterId" uuid, event text, payload jsonb);
    `);
    await new PartyDeadlineGuard1800600000000().up(runner);
    const manager = runner.manager;
    const service = Object.create(PartyService.prototype);
    const characters = [A, B].map((id) => ({ id, currentMapId: 'map_town', appearance: { v: 1 } }));
    service.db = { query: (sql, args) => runner.query(sql, args), transaction: (op) => op(manager) };
    service.data = { getMapById: (id) => ({ type: id === 'map_town' ? 'town' : 'grind' }) };
    // Exercise the real join, busy checks, reconciliation, outbox and commit guard;
    // Character entity loading/locks are covered by the existing concurrency tests.
    service.serialized = async (_ids, op) => op({ manager, characters, party: null, members: [], now: Date.now() });
    service.reserveClock = async () => {};

    for (const scenario of [
      { name: 'old field search after arrival in town', map: 'map_town', clockMap: 'field', joins: true },
      { name: 'invalid town search', map: 'map_town', clockMap: 'map_town', joins: true },
      { name: 'old search after changing fields', map: 'field2', clockMap: 'field', joins: true },
      { name: 'real due encounter in current field', map: 'field', clockMap: 'field', joins: false },
      { name: 'real started solo battle', map: 'field', solo: true, joins: false },
      { name: 'real active shared battle', map: 'field', shared: true, joins: false },
    ]) {
      await runner.query('TRUNCATE characters, parties, party_members, party_invites, encounter_clocks, battle_queue_entries, active_battle_participants, party_outbox');
      for (const c of characters) {
        c.currentMapId = scenario.map;
        await runner.query('INSERT INTO characters VALUES ($1,$2,$3)', [c.id, c.id, c.currentMapId]);
      }
      await runner.query(`INSERT INTO party_invites(id,"inviterId","candidateId",mode,status,"expiresAt") VALUES($1,$2,$3,'manual','accepted',clock_timestamp()+interval '1 minute')`, [I, A, B]);
      if (scenario.clockMap) await runner.query(`INSERT INTO encounter_clocks VALUES('character',$1,$2,'searching',clock_timestamp()-interval '1 minute','old-search')`, [B, scenario.clockMap]);
      if (scenario.solo) await runner.query(`INSERT INTO battle_queue_entries VALUES($1,clock_timestamp()-interval '1 second',false,'battle')`, [B]);
      if (scenario.shared) await runner.query('INSERT INTO active_battle_participants VALUES($1)', [B]);
      await service.tryAccepted();
      const [invite] = await runner.query('SELECT status FROM party_invites WHERE id=$1', [I]);
      assert.equal(invite.status, scenario.joins ? 'joined' : 'accepted', scenario.name);
      const members = await runner.query('SELECT * FROM party_members');
      assert.equal(members.length, scenario.joins ? 2 : 0, scenario.name);
      // Force the actual deferred guard now: obsolete clocks must not reject the commit.
      await runner.query('SET CONSTRAINTS ALL IMMEDIATE');
      await runner.query('SET CONSTRAINTS ALL DEFERRED');
    }
    await runner.query('TRUNCATE party_members, party_outbox');
    await runner.query('INSERT INTO party_members VALUES($1,$2,0),($1,$3,1),($1,$4,2)', [I, A, B, I]);
    await service.notifyResourcesChanged([A, B]);
    const notifications = await runner.query('SELECT "characterId",event,payload FROM party_outbox ORDER BY "characterId"');
    assert.deepEqual(notifications, [A, B, I].map(characterId => ({ characterId, event: 'party:updated', payload: {refresh:true} })), 'two regenerating members notify each teammate exactly once');
    console.log('party-town-join: 6 PostgreSQL scenarios passed');
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => db.isInitialized && db.destroy());
