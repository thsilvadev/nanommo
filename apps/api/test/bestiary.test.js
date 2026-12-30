// The Bestiary counter (5 kills at most, one row per monster), its one-off seed, and the trimmed battle history.
// Needs a throwaway PostgreSQL: TEST_PG_SOCKET / TEST_PG_PORT (default /tmp, 55439).
// Run: pnpm --filter @nanommo/api build && node apps/api/test/bestiary.test.js
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const src = '../dist/apps/api/src/';
const { BestiaryService } = require(src + 'modules/bestiary/bestiary.service');
const { trimBattleHistory } = require(src + 'modules/battle/battle-history-trim');
const { TrimBattleHistory1802200000000 } = require(src + 'database/migrations/1802200000000-TrimBattleHistory');
const { Bestiary1802100000000 } = require(src + 'database/migrations/1802100000000-Bestiary');

(async () => {
  const db = new Client({ host: process.env.TEST_PG_SOCKET ?? '/tmp', port: Number(process.env.TEST_PG_PORT ?? 55439), user: process.env.USER, database: 'postgres' });
  await db.connect(); const schema = `bestiary_${process.pid}`; let asked = 0;
  const manager = { query: async (sql, args) => { asked++; const r = await db.query(sql, args); return ['UPDATE', 'DELETE'].includes(r.command) ? [r.rows, r.rowCount] : r.rows; } };
  try {
    await db.query(`CREATE SCHEMA ${schema}`); await db.query(`SET search_path TO ${schema}`);
    await db.query(`CREATE TABLE characters (id uuid PRIMARY KEY, "userId" uuid);
      CREATE TABLE battle_queue_entries (id uuid PRIMARY KEY, "characterId" uuid, "monsterId" varchar, "startAt" timestamptz, "endAt" timestamptz, resolved boolean, outcome varchar, "cancellationReason" varchar, log jsonb, "cancelledAt" timestamptz);
      CREATE TABLE shared_battles (id uuid PRIMARY KEY, state varchar, "startAt" timestamptz, "endAt" timestamptz, snapshot jsonb, log jsonb);
      CREATE TABLE shared_battle_participants ("battleId" uuid REFERENCES shared_battles(id) ON DELETE CASCADE, "characterId" uuid)`);
    const [ana, bia, user] = [randomUUID(), randomUUID(), randomUUID()];
    await db.query('INSERT INTO characters VALUES ($1,$3),($2,$2)', [ana, bia, user]);
    const solo = (who, monster, minutesAgo, outcome = 'win', header = {}, reason = null, resolved = true) => db.query(
      `INSERT INTO battle_queue_entries VALUES ($1,$2,$3,now()-$4*interval '1 minute',now()-$4*interval '1 minute',$5,$6,$7,$8)`,
      [randomUUID(), who, monster, minutesAgo, resolved, outcome, reason, JSON.stringify({ header })]);
    const party = async (minutesAgo, outcome, escaped = [], state = 'resolved') => {
      const id = randomUUID();
      await db.query(`INSERT INTO shared_battles VALUES ($1,$2,now()-$3*interval '1 minute',now()-$3*interval '1 minute',$4,$5)`, [id, state, minutesAgo,
        JSON.stringify({ actors: [{ kind: 'character', id: ana }, { kind: 'monster', id: 'm1', definitionId: 'mon_wolf' }, { kind: 'monster', id: 'm2', definitionId: 'mon_wolf' }] }), JSON.stringify({ outcome, escapedActorIds: escaped })]);
      for (const who of [ana, bia]) await db.query('INSERT INTO shared_battle_participants VALUES ($1,$2)', [id, who]);
    };

    // The seed.
    for (let i = 0; i < 40; i++) await solo(ana, 'mon_slime', 100 + i);
    await solo(ana, 'mon_bee', 90, 'loss'); await solo(ana, 'mon_bee', 89, 'win', {}, 'flee');
    await solo(ana, 'mon_treant', 88, 'win', { raidMonsterId: 'mon_viper', escaped: ['monster'] });
    await solo(ana, 'mon_future', 0, 'win', {}, null, false);
    await party(80, 'win', ['m2']);
    await new Bestiary1802100000000().up(manager);
    const known = async (who) => Object.fromEntries((await db.query('SELECT "monsterId", kills FROM bestiary_entries WHERE "characterId"=$1', [who])).rows.map((r) => [r.monsterId, r.kills]));
    assert.deepEqual(await known(ana), { mon_slime: 5, mon_bee: 0, mon_treant: 0, mon_viper: 1, mon_wolf: 1 });
    assert.deepEqual(await known(bia), { mon_wolf: 1 });

    // Counting.
    await db.query('DELETE FROM bestiary_entries');
    const bestiary = new BestiaryService(manager);
    const fight = (...faced) => bestiary.record(manager, ana, faced.map(([monsterId, killed]) => ({ monsterId, killed })));
    await fight(['mon_slime', false]); assert.deepEqual(await known(ana), { mon_slime: 0 }, 'seen, not killed');
    await fight(['mon_slime', true], ['mon_slime', true], ['mon_bee', false]); assert.deepEqual(await known(ana), { mon_slime: 2, mon_bee: 0 }, 'both of a raid count');
    // A settlement that rolls back counts nothing; its retry counts once.
    await db.query('BEGIN'); await fight(['mon_slime', true]); await db.query('ROLLBACK'); await fight(['mon_slime', true]);
    assert.equal((await known(ana)).mon_slime, 3);
    await fight(['mon_slime', true], ['mon_slime', true], ['mon_slime', true]); assert.equal((await known(ana)).mon_slime, 5, 'stops at five');
    await fight(['mon_slime', true]); const before = asked;
    for (let i = 0; i < 50; i++) await fight(['mon_slime', true]);
    assert.equal(asked, before, 'a complete monster costs no query');
    assert.deepEqual((await bestiary.forUser(user)).entries.map((e) => [e.monsterId, e.kills]), [['mon_slime', 5], ['mon_bee', 0]]);

    // History: the 30 newest stay, and whatever ended within the hour.
    for (let i = 0; i < 35; i++) await party(100 + i, 'win');
    await trimBattleHistory(manager, ana);
    const count = async (sql, args = []) => Number((await db.query(sql, args)).rows[0].count);
    assert.equal(await count('SELECT count(*) FROM battle_queue_entries WHERE resolved AND "cancellationReason" IS NULL'), 30);
    assert.equal(await count('SELECT count(*) FROM battle_queue_entries WHERE resolved'), 31, 'and the one fled from');
    assert.equal(await count('SELECT count(*) FROM battle_queue_entries WHERE NOT resolved'), 1, 'the queue is not history');
    assert.equal(await count('SELECT count(*) FROM shared_battle_participants WHERE "characterId"=$1', [ana]), 30);
    assert.equal(await count('SELECT count(*) FROM shared_battles'), 36, 'kept for the other participant');
    await trimBattleHistory(manager, bia); assert.equal(await count('SELECT count(*) FROM shared_battles'), 30);
    for (let i = 0; i < 40; i++) await solo(bia, 'mon_slime', 10);
    await trimBattleHistory(manager, bia); assert.equal(await count('SELECT count(*) FROM battle_queue_entries WHERE "characterId"=$1', [bia]), 40, 'recent fights stay for gathering and regeneration');
    // Fled battles are not on the list: they take nobody's place there, and have their own limit.
    await db.query('DELETE FROM battle_queue_entries');
    for (let i = 0; i < 35; i++) { await solo(ana, 'mon_bee', 100 + i, 'loss', {}, 'flee'); await solo(ana, 'mon_slime', 300 + i); }
    await db.query(`UPDATE battle_queue_entries SET "cancelledAt"="endAt" WHERE "cancellationReason"='flee'`);
    await trimBattleHistory(manager, ana);
    assert.equal(await count(`SELECT count(*) FROM battle_queue_entries WHERE "cancelledAt" IS NULL`), 30);
    assert.equal(await count(`SELECT count(*) FROM battle_queue_entries WHERE "cancelledAt" IS NOT NULL`), 30);
    // The migration does to everyone what the API does to whoever fights.
    const left = async () => JSON.stringify([(await db.query('SELECT id FROM battle_queue_entries ORDER BY id')).rows, (await db.query('SELECT "battleId", "characterId" FROM shared_battle_participants ORDER BY 1, 2')).rows, (await db.query('SELECT id FROM shared_battles ORDER BY id')).rows]);
    await db.query('DELETE FROM battle_queue_entries; DELETE FROM shared_battles');
    for (let i = 0; i < 45; i++) { await solo(ana, 'mon_slime', 70 + i); await solo(bia, 'mon_bee', 40 + i, 'loss', {}, i % 3 ? null : 'flee'); await party(20 + i * 3, 'win', [], i % 4 ? 'resolved' : 'fled'); }
    await solo(ana, 'mon_future', 0, 'win', {}, null, false); await party(0, null, [], 'active');
    await db.query('BEGIN'); for (const who of [ana, bia]) await trimBattleHistory(manager, who); const byApi = await left(); await db.query('ROLLBACK');
    const all = await left(); await new TrimBattleHistory1802200000000().up(manager);
    assert.notEqual(byApi, all); assert.equal(await left(), byApi);
    console.log('bestiary: ok');
  } finally { await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await db.end(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
