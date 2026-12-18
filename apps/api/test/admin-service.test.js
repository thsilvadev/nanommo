// Admin overview: donations totals/alerts, online players, health — against a disposable PIX schema.
// Needs Postgres (TEST_DATABASE_URL, default the local dev DB on :5434).
const assert = require('node:assert/strict');
const { withPixSchema } = require('./pix-db');
const { createFakeRedis } = require('./helpers/fake-redis');
const { AdminService } = require('../dist/apps/api/src/modules/admin/admin.service');
const { RecentLogBuffer } = require('../dist/apps/api/src/logging/recent-log-buffer');

(async () => {
  await withPixSchema(async (db) => {
    await db.query(`ALTER TABLE characters ADD COLUMN name varchar, ADD COLUMN level int DEFAULT 1, ADD COLUMN "currentMapId" varchar, ADD COLUMN "lastSeenAt" timestamptz`);
    await db.query(`CREATE TABLE battle_queue_entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "endAt" timestamptz NOT NULL, resolved boolean NOT NULL DEFAULT false)`);
    const [u1] = await db.query(`INSERT INTO users (email) VALUES ('ana@x.test') RETURNING id`);
    const [u2] = await db.query(`INSERT INTO users (email) VALUES ('bob@x.test') RETURNING id`);
    const [c1] = await db.query(`INSERT INTO characters ("userId", name, level, "currentMapId", "lastSeenAt") VALUES ($1, 'Ana', 12, 'map_town', now()) RETURNING id`, [u1.id]);
    const [c2] = await db.query(`INSERT INTO characters ("userId", name, level, "currentMapId") VALUES ($1, 'Bob', 3, 'map_green') RETURNING id`, [u2.id]);

    const pay = (status, cents, tokens, extra = {}) => db.query(
      `INSERT INTO pix_payments (id, user_id, character_id, package_id, amount_cents, soul_tokens, status, expires_at, created_at, credited_at)
       VALUES (gen_random_uuid(), $1, $2, 'p1', $3, $4, $5, $6, $7, $8)`,
      [u1.id, c1.id, cents, tokens, status, extra.expiresAt ?? new Date(Date.now() + 3600e3), extra.createdAt ?? new Date(), extra.creditedAt ?? null]);
    await pay('credited', 1000, 1000, { creditedAt: new Date() });
    await pay('credited', 2500, 2750, { createdAt: new Date(Date.now() - 10 * 86400e3), creditedAt: new Date(Date.now() - 10 * 86400e3) });
    await pay('credited', 5000, 5500, { createdAt: new Date(Date.now() - 90 * 86400e3), creditedAt: new Date(Date.now() - 90 * 86400e3) });
    await pay('pending', 1000, 1000);
    await pay('pending', 1000, 1000, { expiresAt: new Date(Date.now() - 60e3) });
    await pay('credit_failed', 1000, 1000);
    await pay('refunded', 1000, 1000);

    await db.query(`INSERT INTO battle_queue_entries ("endAt", resolved) VALUES (now() - interval '5 minutes', false), (now() - interval '5 minutes', true), (now() + interval '1 minute', false)`);

    const redis = createFakeRedis();
    await redis.sadd('players:online', c1.id, c2.id, '00000000-0000-0000-0000-000000000000');
    redis.ping = async () => 'PONG';
    const queue = { getJobCounts: async () => ({ waiting: 1, active: 2, delayed: 30, failed: 0, completed: 9, paused: 0 }) };
    const env = { MERCADOPAGO_ACCESS_TOKEN: 'secret-token', PUBLIC_API_URL: 'https://api.example' };
    const logs = new RecentLogBuffer(10);
    logs.ingest('[Nest] ERROR [Pix] boom\n');

    const svc = new AdminService(db, redis, queue, { get: (k) => env[k] }, logs);
    const o = await svc.overview();
    const json = JSON.stringify(o);
    assert.ok(!json.includes('secret-token'), 'never leaks secrets');

    assert.equal(o.donations.ok, true);
    const d = o.donations.data;
    assert.deepEqual(d.totals.today, { count: 1, amountCents: 1000, soulTokens: 1000 });
    assert.deepEqual(d.totals.last30Days, { count: 2, amountCents: 3500, soulTokens: 3750 });
    assert.deepEqual(d.totals.allTime, { count: 3, amountCents: 8500, soulTokens: 9250 });
    assert.equal(d.byStatus.credited, 3);
    assert.equal(d.byStatus.pending, 2);
    assert.equal(d.openPending, 1);
    assert.deepEqual(d.alerts.map((a) => a.status).sort(), ['credit_failed', 'refunded']);
    assert.equal(d.recent.length, 7);
    assert.equal(d.recent[0].characterName, 'Ana');
    assert.equal(d.recent[0].email, 'ana@x.test');

    assert.equal(o.online.ok, true);
    assert.equal(o.online.data.count, 3);
    assert.equal(o.online.data.unknownIds, 1);
    assert.deepEqual(o.online.data.players.map((p) => [p.name, p.level, p.mapId, p.email]), [['Ana', 12, 'map_town', 'ana@x.test'], ['Bob', 3, 'map_green', 'bob@x.test']]);

    assert.equal(o.health.ok, true);
    const h = o.health.data;
    assert.equal(h.database.ok, true);
    assert.equal(h.redis.ok, true);
    assert.deepEqual(h.battleQueue.jobs, { waiting: 1, active: 2, delayed: 30, failed: 0, completed: 9 });
    assert.equal(h.battleQueue.overdueEntries, 1);
    assert.equal(h.battleQueue.pendingEntries, 2);
    assert.deepEqual(h.pix, { enabled: true, webhookSecretSet: false, publicApiUrlSet: true });
    assert.equal(h.logs.totals.ERROR, 1);
    assert.equal(h.logs.recent[0].text, '[Nest] ERROR [Pix] boom');

    // A failing dependency fails only its own part.
    const broken = new AdminService(db, { smembers: async () => { throw new Error('redis down'); }, ping: async () => { throw new Error('redis down'); } },
      { getJobCounts: async () => { throw new Error('bull down'); } }, { get: () => undefined }, logs);
    const b = await broken.overview();
    assert.equal(b.online.ok, false);
    assert.match(b.online.error, /redis down/);
    assert.equal(b.donations.ok, true);
    assert.equal(b.health.ok, true);
    assert.equal(b.health.data.redis.ok, false);
    assert.equal(b.health.data.battleQueue.jobs, null);
    assert.equal(b.health.data.pix.enabled, false);
  });
  console.log('admin-service: ok');
})().catch((e) => { console.error(e); process.exit(1); });
