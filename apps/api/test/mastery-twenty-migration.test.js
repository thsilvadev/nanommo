/**
 * Opt-in: the mastery reset on a real, disposable PostgreSQL (the schema snapshot plus every migration, run by the real runner).
 * MASTERY_TEST_DATABASE_URL=postgres://...@127.0.0.1:PORT/nanommo_mastery_test node apps/api/test/mastery-twenty-migration.test.js
 * With MASTERY_TEST_REDIS_URL (an empty disposable Redis, port 55487 free) it also starts the real API before and after the migration.
 * The public schema is dropped and rebuilt, so any other database name is refused.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const url = process.env.MASTERY_TEST_DATABASE_URL, redisUrl = process.env.MASTERY_TEST_REDIS_URL;
if (!url) { console.log('mastery-twenty migration: skipped, MASTERY_TEST_DATABASE_URL is not set'); process.exit(0); }
if (new URL(url).pathname !== '/nanommo_mastery_test') throw Error('Refusing non-disposable database');

const API = path.join(__dirname, '..'), DIST = path.join(API, 'dist/apps/api/src');
const NAME = 'MasteryTwentyReset1801800000000', INDEX = 'IDX_battle_queue_entries_character_map_start';
const { DataSource } = require('typeorm');
const { rebaseMasteryXp, masteryLevelForXp, defaultAppearance } = require('../../../packages/shared/dist');
const entities = Object.values(require(DIST + '/database/entities')).filter((entity) => typeof entity === 'function');
const migrations = fs.readdirSync(DIST + '/database/migrations').filter((file) => file.endsWith('.js'))
  .flatMap((file) => Object.values(require(DIST + '/database/migrations/' + file)).filter((value) => typeof value === 'function'));
const Reset = migrations.find((migration) => migration.name === NAME);
assert.ok(Reset, 'the mastery reset migration must exist');

const WEAPONS = ['sword', 'greatsword', 'dagger', 'bow', 'staff', 'rod', 'shield', 'rune'];
const OLD_THRESHOLDS = [0, 50, 200, 500, 1025, 1887, 3255, 5382, 8647, 13619, 21152];
const oldLevel = (xp) => OLD_THRESHOLDS.filter((threshold) => threshold <= Math.max(0, xp)).length - 1;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const source = (list) => new DataSource({ type: 'postgres', url, entities, migrations: list });

/** Production's schema snapshot and every migration but the reset: what production has when it is deployed. */
async function databaseBeforeTheReset() {
  const db = await source(migrations.filter((migration) => migration !== Reset)).initialize();
  await db.query('DROP SCHEMA public CASCADE');
  await db.query('CREATE SCHEMA public');
  const dump = fs.readFileSync(API + '/src/database/dev-schema.sql', 'utf8');
  const [, history] = /^COPY public\.migrations .*?;\n([\s\S]*?)^\\\.$/m.exec(dump);
  await db.query(dump.replace(/^COPY [\s\S]*?^\\\.$/gm, '').replace(/^\\.*$/gm, ''));
  await db.destroy(); // the dump leaves its settings (an empty search_path) on the connection
  await db.initialize();
  for (const [id, timestamp, name] of history.trim().split('\n').map((line) => line.split('\t'))) {
    await db.query('INSERT INTO migrations(id, timestamp, name) VALUES($1, $2, $3)', [id, timestamp, name]);
  }
  await db.runMigrations({ transaction: 'each' });
  return db;
}

async function addCharacter(db, name, fields = {}) {
  const [user] = await db.query('INSERT INTO users(email, "emailVerified") VALUES($1, true) RETURNING id', [name + '@test.invalid']);
  const row = { userId: user.id, name, hpCurrent: 100, spCurrent: 50, lastSeenAt: new Date(), ...fields };
  const keys = Object.keys(row);
  const [character] = await db.query(`INSERT INTO characters(${keys.map((key) => `"${key}"`)}) VALUES(${keys.map((_, i) => '$' + (i + 1))}) RETURNING id`, Object.values(row));
  return character.id;
}
const setMastery = (db, id, weapon, xp, ranks, spent = Object.values(ranks).reduce((sum, rank) => sum + rank, 0)) =>
  db.query('INSERT INTO weapon_proficiencies("characterId", "weaponType", level, xp, "skillRanks", "spentSkillPoints") VALUES($1, $2, $3, $4, $5, $6)',
    [id, weapon, oldLevel(xp), xp, JSON.stringify(ranks), spent]);
/** Everything in a table, so that "nothing changed" is not a list of the columns someone thought of. */
const contents = async (db, table) => (await db.query(`SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS md5 FROM ${table} t`))[0].md5;
const tables = async (db) => (await db.query(`SELECT quote_ident(table_name) AS name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`)).map((row) => row.name);
const photo = async (db) => Object.fromEntries(await Promise.all((await tables(db)).map(async (table) => [table, await contents(db, table)])));

async function theData() {
  let db = await databaseBeforeTheReset();
  // Every XP of the old curve and what players piled up past it, spread over all the weapons.
  const xps = [...Array.from({ length: OLD_THRESHOLDS[10] + 2 }, (_, xp) => xp), 25000, 40164, 1e9, -5];
  const crowd = Math.ceil(xps.length / WEAPONS.length);
  await db.query(`INSERT INTO users(email) SELECT 'crowd' || n || '@test.invalid' FROM generate_series(1, $1::int) n`, [crowd]);
  await db.query(`INSERT INTO characters("userId", name, "hpCurrent", "spCurrent", "lastSeenAt") SELECT id, split_part(email, '@', 1), 100, 50, now() FROM users`);
  const holders = await db.query('SELECT id FROM characters');
  const rows = xps.map((xp, i) => ({ c: holders[Math.floor(i / 8)].id, w: WEAPONS[i % 8], xp, level: oldLevel(xp) }));
  await db.query(`INSERT INTO weapon_proficiencies("characterId", "weaponType", level, xp, "skillRanks", "spentSkillPoints")
    SELECT c, w, level, xp, CASE WHEN level > 0 THEN '{"any_skill": 1}'::jsonb ELSE '{}' END, least(level, 1) FROM jsonb_to_recordset($1) AS x(c uuid, w text, level int, xp bigint)`, [JSON.stringify(rows)]);

  // One character with every weapon at an edge, a purse, a bag, a Gambit page and a status; one with points never spent; one brand new.
  const hero = await addCharacter(db, 'Hero', { level: 30, gold: 123456, status: 'grinding', currentMapId: 'map_green_grounds_0', statusEffects: JSON.stringify([{ id: 'magic_barrier', expiresAt: '2099-01-01T00:00:00.000Z' }]) });
  for (const [i, weapon] of WEAPONS.entries()) await setMastery(db, hero, weapon, OLD_THRESHOLDS[10 - i], { [weapon + '_skill']: 10 - i });
  const saver = await addCharacter(db, 'Saver'), rookie = await addCharacter(db, 'Rookie');
  await setMastery(db, saver, 'bow', 700, {});
  await setMastery(db, rookie, 'bow', 0, {});
  await db.query(`INSERT INTO inventory_items("characterId", location, "slotIndex", "itemId", quantity) VALUES($1, 'inventory', 0, 'pot_small_hp', 7)`, [hero]);
  await db.query(`INSERT INTO gambit_pages("characterId", "slotIndex", lines) VALUES($1, 0, '[{"action":{"id":"use_skill","params":{"skillId":"heavy_swing","skillRank":5}}}]')`, [hero]);

  const fight = async (character, sequence, start, end, resolved = false) => (await db.query(`INSERT INTO battle_queue_entries("characterId", "sequenceIndex", "mapId", "monsterId", "startAt", "endAt", outcome, log, "xpGain", "goldGain", "hpAfter", "spAfter", "seedUsed", resolved)
    VALUES($1, $2, 'map_green_grounds_0', 'mon_slime', now() + $3 * interval '1 second', now() + $4 * interval '1 second', 'win', '{}', 1, 1, 1, 1, $5, $6) RETURNING id`, [character, sequence, start, end, `s:0:${sequence}`, resolved]))[0].id;
  const kept = [await fight(hero, 0, -300, -290, true), await fight(hero, 1, -20, -10), await fight(hero, 2, -5, 600), await fight(saver, 0, 300, 310, true)];
  for (const [character, sequence] of [[hero, 3], [hero, 4], [saver, 1], [rookie, 0]]) await fight(character, sequence, 300 + sequence * 20, 310 + sequence * 20);
  const party = randomUUID(), shared = randomUUID();
  await db.query(`INSERT INTO parties(id, kind, "leaderCharacterId", "mapId") VALUES($1, 'manual', $2, 'map_green_grounds_0')`, [party, hero]);
  await db.query(`INSERT INTO shared_battles(id, "partyId", "mapId", seed, "startAt", "endAt", state, snapshot, log) VALUES($1, $2, 'map_green_grounds_0', 's', now(), now() + interval '1 minute', 'started', '{}', '{}')`, [shared, party]);

  const before = await db.query('SELECT id, "characterId", "weaponType", level, xp FROM weapon_proficiencies'), was = await photo(db);
  await db.destroy();
  db = await source(migrations).initialize();

  // Outside a transaction a failure would keep the marker without the rest, so it refuses before touching anything.
  const runner = db.createQueryRunner();
  await assert.rejects(new Reset().up(runner), /must run inside a transaction/);
  assert.deepEqual(await photo(db), was);

  // Failing halfway, after the XP and the letters: nothing stays, and the run below is the retry.
  await db.query(`CREATE FUNCTION fail_halfway() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    RAISE EXCEPTION 'halfway: % rows still have ranks, % letters, marker %, lock_timeout %', (SELECT count(*) FROM weapon_proficiencies WHERE "skillRanks" <> '{}'),
      (SELECT count(*) > 0 FROM mail_messages), (SELECT count(*) FROM one_time_changes), current_setting('lock_timeout'); END $$`);
  await db.query('CREATE TRIGGER fail_halfway BEFORE DELETE ON battle_queue_entries EXECUTE FUNCTION fail_halfway()');
  await assert.rejects(db.runMigrations({ transaction: 'each' }), /halfway: 0 rows still have ranks, t letters, marker 1, lock_timeout 30s/);
  assert.deepEqual(await photo(db), was, 'XP, ranks, letters, fights, marker and migration history are as before');
  await db.query('DROP FUNCTION fail_halfway() CASCADE');

  const applied = await db.runMigrations({ transaction: 'each' });
  assert.deepEqual(applied.map((migration) => migration.name), [NAME], 'the reset is the newest migration and the only one pending');

  const after = new Map((await db.query('SELECT * FROM weapon_proficiencies')).map((row) => [row.id, row]));
  assert.equal(after.size, before.length);
  const share = (xp, level, thresholds) => (xp - thresholds[level]) / (thresholds[level + 1] - thresholds[level]);
  const NEW = require('../../../packages/shared/dist').MASTERY_LEVEL_XP_THRESHOLDS;
  for (const row of before) {
    const now = after.get(row.id), xp = Number(row.xp), what = `${row.weaponType} ${row.xp}`;
    assert.equal(Number(now.xp), rebaseMasteryXp(xp), what);
    assert.equal(now.level, row.level, what);
    assert.equal(now.level, masteryLevelForXp(Number(now.xp)), what);
    if (row.level < 10 && xp >= 0) assert.ok(share(xp, row.level, OLD_THRESHOLDS) - share(Number(now.xp), row.level, NEW) < 0.02, what);
    assert.deepEqual(now.skillRanks, {}, what);
    assert.equal(now.spentSkillPoints, 0, what);
  }
  const of = async (weapon) => (await db.query('SELECT level, xp FROM weapon_proficiencies WHERE "characterId" = $1 AND "weaponType" = $2', [hero, weapon]))[0];
  assert.deepEqual(await of('sword'), { level: 10, xp: '8037' });

  const left = (await db.query('SELECT id FROM battle_queue_entries')).map((row) => row.id);
  assert.deepEqual(left.sort(), kept.sort(), 'only the fights that had not started are gone');
  const is = await photo(db), changed = Object.keys(is).filter((table) => is[table] !== was[table]);
  assert.deepEqual(changed.sort(), ['battle_queue_entries', 'mail_messages', 'migrations', 'one_time_changes', 'weapon_proficiencies'], 'characters, bags, pages, parties and shared fights stay as they were');

  // Told once: who had points spent.
  const mails = await db.query('SELECT * FROM mail_messages');
  assert.equal(mails.length, 1 + new Set(rows.filter((row) => row.level > 0).map((row) => row.c)).size);
  const [mail, ...more] = mails.filter((row) => row.recipientCharacterId === hero);
  assert.equal(more.length, 0);
  assert.equal(mail.recipientName, 'Hero');
  assert.ok(mail.body.includes('The skill trees grew. Your points came back: spend them again.'));
  assert.ok(mail.body.includes('As árvores de skills cresceram. Seus pontos voltaram: distribua de novo.'));
  assert.ok(!mail.isRead && !mail.itemId && !mail.attachedGold && mail.expiresAt > Date.now() + 29 * 86400e3);
  assert.ok(!mails.some((row) => [saver, rookie].includes(row.recipientCharacterId)), 'nobody is told that points they never spent came back');

  // Again, by the runner and by hand, after the player spent the points and earned XP that would convert a second time.
  await db.query(`UPDATE weapon_proficiencies SET xp = 5000, level = 7, "skillRanks" = '{"riposte": 3}', "spentSkillPoints" = 3 WHERE "characterId" = $1 AND "weaponType" = 'sword'`, [hero]);
  await fight(hero, 5, 300, 310);
  const settled = await photo(db);
  assert.deepEqual(await db.runMigrations({ transaction: 'each' }), []);
  await runner.startTransaction();
  await new Reset().up(runner);
  await runner.commitTransaction();
  assert.equal((await runner.query('SHOW lock_timeout'))[0].lock_timeout, '0', 'the lock timeout ends with the transaction');
  await runner.release();
  assert.deepEqual(await photo(db), settled, 'a second run changes nothing');
  await assert.rejects(new Reset().down(), /irreversible/);

  // The index: the entity and the database agree, and the "last fight of this map" lookup can walk it.
  const [index] = await db.query('SELECT indexdef FROM pg_indexes WHERE indexname = $1', [INDEX]);
  assert.match(index.indexdef, /\("characterId", "mapId", "startAt"\)/);
  const declared = db.getMetadata('BattleQueueEntry').indices.find((entry) => entry.name === INDEX);
  assert.deepEqual(declared.columns.map((column) => column.propertyName), ['characterId', 'mapId', 'startAt']);
  await db.query('SET enable_seqscan = off');
  const plan = await db.query(`EXPLAIN SELECT id FROM battle_queue_entries WHERE "characterId" = $1 AND "mapId" = 'x' ORDER BY "startAt" DESC LIMIT 1`, [hero]);
  assert.match(plan.map((row) => row['QUERY PLAN']).join('\n'), new RegExp(`Index Scan Backward using "${INDEX}"`));
  await db.destroy();
  console.log(`mastery-twenty migration: ${before.length} masteries, the queue, the letter, a failure halfway, the second run and the index passed`);
}

/** The real API or a maintenance command, in its own process and killed like a container. */
function launch(script, extra = {}) {
  const at = new URL(url), log = [];
  const child = spawn(process.execPath, [path.join(DIST, script)], { cwd: API, stdio: ['ignore', 'pipe', 'pipe'], env: {
    PATH: process.env.PATH, NODE_ENV: 'test', NANOMMO_ENV_FILE: '/dev/null', PORT: process.env.MASTERY_TEST_API_PORT ?? '55487', JWT_SECRET: 'test',
    DB_HOST: at.hostname, DB_PORT: at.port, DB_USER: at.username, DB_PASSWORD: at.password, DB_NAME: at.pathname.slice(1), REDIS_URL: redisUrl,
    BATTLE_TICK_DURATION_MS: '500', CHARACTER_3D_CUTOVER_COMPLETE: 'true', ...extra } });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => log.push(String(chunk)));
  const text = () => log.join('');
  const over = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  return { text, over, kill: () => { child.kill('SIGKILL'); return over; }, until: async (what, ready, ms = 60000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { if (await ready()) return; if (child.exitCode !== null) break; }
    child.kill('SIGKILL');
    throw Error(`${what} did not happen\n${text().slice(-3000)}`);
  } };
}

async function theStartup() {
  const Redis = require('ioredis'), Bull = require('bull');
  const redis = new Redis(redisUrl);
  assert.equal(await redis.dbsize(), 0, 'Refusing a Redis that is not empty');
  const db = await databaseBeforeTheReset();
  const food = { itemId: 'food_bread', consumedAt: new Date().toISOString(), digestUntil: new Date(Date.now() + 864e5).toISOString(), dietLevel: 0 };
  const fighter = async (name) => {
    const id = await addCharacter(db, name, { level: 40, str: 60, vit: 60, dex: 40, agi: 20, hpCurrent: 5000, spCurrent: 500, status: 'grinding', currentMapId: 'map_green_grounds_0',
      sex: 'male', height: 2, heightCm: 175, appearance: JSON.stringify(defaultAppearance()), diet: JSON.stringify([food]) });
    await db.query(`INSERT INTO equipped_items("characterId", slot, "itemId") VALUES($1, 'mainHand', 'equip_greatsword_t1')`, [id]);
    await setMastery(db, id, 'greatsword', OLD_THRESHOLDS[10], { brutality: 5, heavy_swing: 5 });
    const line = (priority, action) => ({ priority, enabled: true, conditions: [{ id: 'foe_nearest' }], action });
    const [page] = await db.query('INSERT INTO gambit_pages("characterId", "slotIndex", lines) VALUES($1, 0, $2) RETURNING id',
      [id, JSON.stringify([line(1, { id: 'use_skill', params: { skillId: 'heavy_swing', skillRank: 5 } }), line(2, { id: 'attack' })])]);
    await db.query('UPDATE characters SET "activeGambitPageId" = $2 WHERE id = $1', [id, page.id]);
    return id;
  };
  const running = await fighter('Running'), waiting = await fighter('Waiting'), leader = await fighter('Leader'), member = await fighter('Member');
  const party = randomUUID();
  await db.query(`INSERT INTO parties(id, kind, "leaderCharacterId", "mapId") VALUES($1, 'manual', $2, 'map_green_grounds_0')`, [party, leader]);
  await db.query('INSERT INTO party_members("partyId", "characterId", "orderIndex") VALUES($1, $2, 0), ($1, $3, 1)', [party, leader, member]);
  const queue = (id) => db.query('SELECT * FROM battle_queue_entries WHERE "characterId" = $1 AND NOT resolved ORDER BY "sequenceIndex"', [id]);
  const learned = (row) => Object.keys(row.log.header.characterSnapshot.skillDefs);
  const swings = (row) => row.log.events.filter((event) => event.actor === 'character' && event.skillId === 'heavy_swing').length;
  const active = async () => (await db.query(`SELECT * FROM shared_battles WHERE state = 'started'`))[0];

  // Before the deploy: an API that believes there is nothing to run fills the queues with learned skills.
  await db.query('INSERT INTO migrations(timestamp, name) VALUES(1801800000000, $1)', [NAME]);
  const old = launch('main.js');
  await old.until('the first queues', async () => (await queue(running)).length >= 5 && (await queue(waiting)).length >= 5 && !!(await active()));
  await old.kill();
  await db.query('DELETE FROM migrations WHERE name = $1', [NAME]);
  // One fight running and one party fight in the middle; for the other character every fight is still to come.
  await db.query(`UPDATE battle_queue_entries SET "startAt" = now() + interval '1 hour' + "sequenceIndex" * interval '1 minute', "endAt" = now() + interval '1 hour' + "sequenceIndex" * interval '1 minute' + interval '10 seconds' WHERE NOT resolved`);
  const [now] = await queue(running);
  await db.query(`UPDATE battle_queue_entries SET "startAt" = now() - interval '1 second', "endAt" = now() + interval '10 minutes' WHERE id = $1`, [now.id]);
  const together = await active();
  await db.query(`UPDATE shared_battles SET "endAt" = now() + interval '10 minutes' WHERE id = $1`, [together.id]);
  const gone = [...(await queue(running)).slice(1), ...await queue(waiting)];
  assert.ok(gone.length >= 9 && gone.every((row) => learned(row).includes('heavy_swing')) && gone.some(swings), 'the old fights use the skill');

  // The new API refuses to serve before the migration.
  const early = launch('main.js');
  assert.equal(await early.over, 1, early.text().slice(-3000));
  assert.match(early.text(), new RegExp(`Pending TypeORM migrations detected \\(${NAME}\\)`));
  assert.ok(!early.text().includes('Application listening'));
  assert.deepEqual((await queue(waiting)).length, 5, 'and touches no queue');

  const run = launch('maintenance/run-migrations.js', { BATTLE_QUEUE_MAINTENANCE_ONLY: 'true', CONFIRM_QUEUE_CONSUMERS_STOPPED: '1' });
  assert.equal(await run.over, 0, run.text());
  assert.match(run.text(), new RegExp(`Applied 1 migration\\(s\\): ${NAME}`));
  assert.deepEqual((await queue(waiting)), []);

  const api = launch('main.js');
  await api.until('the new API', async () => api.text().includes('Application listening'));
  assert.ok(!/Failed to top up/.test(api.text()), api.text().slice(-3000));
  const [mine, theirs] = [await queue(running), await queue(waiting)];
  assert.ok(mine.length >= 5 && theirs.length >= 5, 'both queues are full when the port opens');
  assert.equal(mine[0].id, now.id, 'the running fight stays, with the skills it began with');
  assert.ok(learned(mine[0]).includes('heavy_swing'));
  for (const row of [...mine.slice(1), ...theirs]) {
    assert.deepEqual(learned(row), [], 'the new fights know no skill');
    assert.equal(swings(row), 0, 'the old page skips the skill');
    assert.ok(row.log.events.some((event) => event.actor === 'character' && event.action === 'attack'), 'and goes on to the next line');
  }
  assert.deepEqual(theirs.map((row) => row.monsterId), gone.filter((row) => row.characterId === waiting).map((row) => row.monsterId).slice(0, theirs.length), 'same encounters as before');
  const bull = new Bull('battle-queue', { redis: { host: new URL(redisUrl).hostname, port: Number(new URL(redisUrl).port), protocol: 2 } });
  for (const row of gone) assert.equal(await bull.getJob(row.id), null, 'no job points at a deleted fight');
  for (const row of [...mine, ...theirs]) assert.ok(await bull.getJob(row.id), 'every waiting fight has its job');

  // The party's fight goes on untouched, and the next one knows no skill.
  assert.equal((await active()).id, together.id);
  await db.query('UPDATE shared_battles SET "endAt" = now() WHERE id = $1', [together.id]);
  let next;
  await api.until('the next party fight', async () => { next = await active(); return next && next.id !== together.id; });
  const skills = (battle) => battle.snapshot.actors.filter((actor) => actor.kind === 'character').map((actor) => Object.keys(actor.snapshot.skillDefs));
  assert.deepEqual(skills(together), [['brutality', 'heavy_swing'], ['brutality', 'heavy_swing']]);
  assert.deepEqual(skills(next), [[], []]);
  await api.kill();
  await bull.close(); await redis.flushdb(); await redis.quit(); // it was empty when the test began
  await db.destroy();
  console.log('mastery-twenty migration: the API refuses to start before it and rebuilds every queue after it, passed');
}

(async () => {
  await theData();
  if (redisUrl) await theStartup();
  else console.log('mastery-twenty migration: startup part skipped, MASTERY_TEST_REDIS_URL is not set');
})().then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
