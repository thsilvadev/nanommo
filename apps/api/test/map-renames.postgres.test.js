// Saved map ids after IporaBeachRenames, on the real schema: needs an isolated, throwaway PostgreSQL 16
// (TEST_PG_SOCKET, TEST_PG_PORT) and psql on the PATH. It creates a database of its own there and leaves it.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { DataSource } = require('typeorm');
const { IporaBeachRenames1801950000000: Renames, RENAMED_MAP_IDS: ids } = require('../dist/apps/api/src/database/migrations/1801950000000-IporaBeachRenames');
const { TEST_PG_SOCKET: host, TEST_PG_PORT: port } = process.env;
assert.ok(host && port, 'Supply an isolated PostgreSQL socket and port');
const name = 'map_renames_' + randomUUID().replace(/-/g, '');
const options = { type: 'postgres', host, port: Number(port), username: 'postgres' };
const olds = Object.keys(ids), news = olds.map(id => ids[id]);
const LONG_AGO = '2026-12-01T00:00:00.000Z';

/** A neutral value for the columns the table insists on and the test does not care about. */
function neutral(type) {
  if (type === 'uuid') return randomUUID();
  if (type === 'jsonb') return '{}';
  if (type.startsWith('timestamp')) return LONG_AGO;
  if (/int|numeric|double|real/.test(type)) return 1;
  if (type === 'boolean') return false;
  return randomUUID().slice(0, 16);
}

async function insert(db, table, values) {
  const required = await db.query(`SELECT column_name AS n, data_type AS t FROM information_schema.columns
    WHERE table_name=$1 AND table_schema='public' AND is_nullable='NO' AND column_default IS NULL AND is_identity='NO' AND is_generated='NEVER'`, [table]);
  const row = Object.fromEntries(required.map(({ n, t }) => [n, neutral(t)]));
  for (const [key, value] of Object.entries(values)) row[key] = value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
  const keys = Object.keys(row);
  const [saved] = await db.query(`INSERT INTO "${table}" (${keys.map(key => `"${key}"`).join(',')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, keys.map(key => row[key]));
  return saved;
}

async function main() {
  const admin = await new DataSource({ ...options, database: 'postgres' }).initialize();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.destroy();
  execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-d', name, '-q', '-v', 'ON_ERROR_STOP=1', '-f', path.resolve(__dirname, '../src/database/dev-schema.sql')], { stdio: ['ignore', 'ignore', 'pipe'] });
  const db = await new DataSource({ ...options, database: name, migrations: [Renames] }).initialize();
  try {
    const characters = [];
    for (const id of olds) {
      const user = await insert(db, 'users', {});
      const row = await insert(db, 'characters', {
        userId: user.id, currentMapId: id, mapEnteredAt: LONG_AGO, discoveredMapIds: ['map_town', ...olds],
        travelIntent: { kind: 'route', destinationMapId: id, nextMapId: olds[0], routeMapIds: olds, segmentProgress: 0.5 },
        pendingMapTransition: { mapId: id }, gatheringCycle: { mapId: id }, lastDeathLog: { mapId: id, monsterId: 'mon_slime', log: { note: `died in ${id}` } },
      });
      characters.push(row.id);
      await insert(db, 'battle_queue_entries', { characterId: row.id, mapId: id, outcome: 'win', log: { header: { mapId: id } }, startingSnapshot: { mapId: id } });
      await insert(db, 'encounter_clocks', { ownerKind: 'character', ownerId: row.id, mapId: id, status: 'searching', roster: [{ mapId: id }] });
      const party = await insert(db, 'parties', { kind: 'manual', leaderCharacterId: row.id, mapId: id, activity: { kind: 'route', routeMapIds: olds, segmentIndex: 0 } });
      const fight = await insert(db, 'shared_battles', { state: 'started', partyId: party.id, mapId: id, log: { mapId: id }, result: { mapId: id }, snapshot: { mapId: id, rewardSnapshot: { items: { equipment: [{ dropPool: olds.slice(5, 7) }] } } } });
      await insert(db, 'shared_battle_participants', { battleId: fight.id, characterId: row.id, snapshot: { mapId: id }, result: { mapId: id } });
      await insert(db, 'character_action_intents', { characterId: row.id, status: 'pending', payload: { mapId: id } });
      await insert(db, 'party_outbox', { characterId: row.id, payload: { mapId: id } });
    }
    // One character that hunted on every one of them: the ids cross inside the unique (characterId, mapId).
    // Written last to first, so that a direct swap would meet an id still in use.
    for (const [index, mapId] of [...olds.entries()].reverse()) await insert(db, 'map_kill_counters', { characterId: characters[0], mapId, perMonsterKillCount: { mon_slime: index + 1 } });
    const other = await insert(db, 'characters', { userId: (await insert(db, 'users', {})).id, currentMapId: 'map_ipora_beach_1', discoveredMapIds: ['map_town', 'map_kwaioua_forest_2'] });

    assert.equal((await db.runMigrations({ transaction: 'all' })).length, 1);

    const check = async label => {
      for (const [index, id] of characters.entries()) {
        const [row] = await db.query('SELECT * FROM characters WHERE id=$1', [id]);
        assert.equal(row.currentMapId, news[index], label);
        assert.deepEqual(row.discoveredMapIds, ['map_town', ...news]);
        assert.deepEqual(row.travelIntent, { kind: 'route', destinationMapId: news[index], nextMapId: news[0], routeMapIds: news, segmentProgress: 0.5 });
        assert.deepEqual(row.pendingMapTransition, { mapId: news[index] });
        assert.equal(row.lastDeathLog.mapId, news[index]);
        assert.equal(row.lastDeathLog.log.note, `died in ${olds[index]}`, 'only whole strings are ids');
        assert.equal(new Date(row.mapEnteredAt).toISOString(), LONG_AGO, 'a rename is not an arrival');
        const [battle] = await db.query('SELECT "mapId",log,"startingSnapshot" FROM battle_queue_entries WHERE "characterId"=$1', [id]);
        assert.deepEqual([battle.mapId, battle.log.header.mapId, battle.startingSnapshot.mapId], Array(3).fill(news[index]));
        const [clock] = await db.query('SELECT "mapId" FROM encounter_clocks WHERE "ownerId"=$1', [id]);
        assert.equal(clock.mapId, news[index]);
        const [party] = await db.query('SELECT "mapId",activity FROM parties WHERE "leaderCharacterId"=$1', [id]);
        assert.deepEqual([party.mapId, party.activity.routeMapIds], [news[index], news]);
      }
      for (const [table, column, owner, read] of [
        ['characters', 'gatheringCycle', 'id', value => value.mapId], ['encounter_clocks', 'roster', 'ownerId', value => value[0].mapId],
        ['shared_battle_participants', 'snapshot', 'characterId', value => value.mapId], ['shared_battle_participants', 'result', 'characterId', value => value.mapId],
        ['character_action_intents', 'payload', 'characterId', value => value.mapId], ['party_outbox', 'payload', 'characterId', value => value.mapId],
      ]) for (const [index, id] of characters.entries()) {
        const [row] = await db.query(`SELECT "${column}" AS value FROM "${table}" WHERE "${owner}"=$1`, [id]);
        assert.equal(read(row.value), news[index], `${table}.${column}`);
      }
      const shared = await db.query('SELECT "mapId",snapshot,log,result FROM shared_battles');
      assert.deepEqual(shared.map(row => row.mapId).sort(), [...news].sort());
      for (const { mapId, snapshot, log, result } of shared) assert.deepEqual([log.mapId, result.mapId, snapshot.mapId, snapshot.rewardSnapshot.items.equipment[0].dropPool], [mapId, mapId, mapId, news.slice(5, 7)]);
      const kills = await db.query('SELECT "mapId","perMonsterKillCount" AS k FROM map_kill_counters');
      assert.deepEqual(Object.fromEntries(kills.map(row => [row.mapId, row.k.mon_slime])), Object.fromEntries(news.map((id, index) => [id, index + 1])));
      const [untouched] = await db.query('SELECT "currentMapId","discoveredMapIds" FROM characters WHERE id=$1', [other.id]);
      assert.deepEqual(untouched, { currentMapId: 'map_ipora_beach_1', discoveredMapIds: ['map_town', 'map_kwaioua_forest_2'] });
    };
    await check('after the migration');
    assert.equal((await db.runMigrations({ transaction: 'all' })).length, 0, 'a second run has nothing to do');
    await check('after the second run');

    // The arrival trigger is back on.
    await db.query(`UPDATE characters SET "currentMapId"='map_town' WHERE id=$1`, [characters[0]]);
    const [moved] = await db.query('SELECT "mapEnteredAt" FROM characters WHERE id=$1', [characters[0]]);
    assert.notEqual(new Date(moved.mapEnteredAt).toISOString(), LONG_AGO);
    await assert.rejects(() => new Renames().down(), /forward-only/);
    console.log('map-renames.postgres: OK');
  } finally {
    await db.destroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
