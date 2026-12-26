// Needs PostgreSQL: `PG_TEST_URL=postgres://… node apps/api/test/gambit-queue-replace.integration.test.js` (after building api). Uses a schema of its own and drops it.
// Edits to a gambit page made during a battle are one queued action, with the last state of the page.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require(require.resolve('pg', { paths: [require.resolve('../package.json')] }));
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
if (!process.env.PG_TEST_URL) { console.log('gambit-queue-replace: skipped (set PG_TEST_URL)'); process.exit(0); }

(async () => {
  const db = new Client({ connectionString: process.env.PG_TEST_URL }); await db.connect();
  const schema = `gambit_queue_${process.pid}`;
  try {
    await db.query(`CREATE SCHEMA ${schema}`); await db.query(`SET search_path TO ${schema}`);
    await db.query(`CREATE TABLE character_action_intents (id uuid PRIMARY KEY, "characterId" uuid NOT NULL, "clientRequestId" varchar NOT NULL, sequence bigint NOT NULL, kind varchar NOT NULL, payload jsonb NOT NULL,
      status varchar NOT NULL, result jsonb, "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(), "completedAt" timestamptz, UNIQUE("characterId","clientRequestId"), UNIQUE("characterId",sequence))`);
    const manager = { query: async (sql, params) => (await db.query(sql, params)).rows, getRepository: () => ({ findOneBy: async () => ({ lines: [] }) }) };
    const service = Object.create(SharedBattleService.prototype);
    service.gambits = { assertValidGambitPage: async (lines) => { if (lines === 'bad') throw new Error('invalid page'); } };
    const me = randomUUID(), other = randomUUID(), ctx = { manager, now: Date.now() };
    const send = (request, pageId, lines, extra = {}, who = me) => service.enqueue(ctx, who, request, 'gambit_update', { pageId, lines, ...extra });
    const rows = async (who = me) => (await db.query('SELECT * FROM character_action_intents WHERE "characterId"=$1 ORDER BY sequence', [who])).rows;

    await send('r1', 'p1', ['a'], { title: 'One' });
    const [first] = await rows();
    await send('r2', 'p1', ['a', 'b']); await send('r3', 'p1', ['b']);
    let all = await rows();
    assert.equal(all.length, 1, 'three edits, one action');
    assert.deepEqual([all[0].id, all[0].sequence, all[0].clientRequestId], [first.id, first.sequence, 'r3'], 'the same place in the queue, found by the last request');
    assert.deepEqual(all[0].payload, { pageId: 'p1', lines: ['b'], title: 'One' }, 'the last lines; what the edit does not say stays');
    await send('r3', 'p1', ['again']); assert.deepEqual((await rows())[0].payload.lines, ['b'], 'the same request twice changes nothing');
    await assert.rejects(send('r4', 'p1', 'bad'), /invalid page/); assert.deepEqual((await rows())[0].payload.lines, ['b'], 'a refused edit leaves the queued one');

    await send('r5', 'p2', ['x']); await send('r6', 'p1', ['y'], {}, other);
    all = await rows(); assert.equal(all.length, 2, 'another page waits on its own');
    assert.equal((await rows(other)).length, 1, 'and so does another character');
    await db.query(`UPDATE character_action_intents SET status='applied' WHERE id=$1`, [first.id]);
    await send('r7', 'p1', ['z']); all = await rows();
    assert.equal(all.length, 3, 'an applied edit is history: the next one is new');
    assert.deepEqual(all.find((row) => row.id === first.id).payload.lines, ['b']);
    console.log('gambit-queue-replace: one queued action per page, holding its last state');
  } finally { await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await db.end(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
