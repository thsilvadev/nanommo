const assert = require('node:assert/strict');
const { Client } = require('pg');
const { TournamentGambitPage1801100000000 } = require('../dist/apps/api/src/database/migrations/1801100000000-TournamentGambitPage');
(async () => {
  const client = new Client({ host: process.env.TEST_PG_SOCKET, port: Number(process.env.TEST_PG_PORT), database: 'postgres' });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('CREATE TABLE characters (id uuid PRIMARY KEY, "activeGambitPageId" uuid)');
    await client.query('CREATE TABLE gambit_pages (id uuid PRIMARY KEY, "characterId" uuid, lines jsonb)');
    await client.query(`INSERT INTO characters VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000002',NULL)`);
    await client.query(`INSERT INTO gambit_pages VALUES ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','[{"action":"attack"}]')`);
    await new TournamentGambitPage1801100000000().up(client);
    const rows = (await client.query('SELECT * FROM tournament_gambit_pages ORDER BY "characterId"')).rows;
    assert.deepEqual(rows.map(row => row.lines), [[{action:'attack'}], []]);
    await client.query(`UPDATE gambit_pages SET lines='[]'`);
    assert.deepEqual((await client.query('SELECT lines FROM tournament_gambit_pages ORDER BY "characterId"')).rows[0].lines, [{action:'attack'}]);
    await client.query(`DELETE FROM characters WHERE id='00000000-0000-0000-0000-000000000001'`);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM tournament_gambit_pages')).rows[0].n, 1);
    console.log('tournament migration passed');
  } finally { await client.query('ROLLBACK'); await client.end(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
