const assert = require('assert');
const path = require('path');
const { withPixSchema } = require('./pix-db');

const insert = (db, over = {}) => {
  const r = { user_id: null, package_id: 'p1', amount_cents: 500, soul_tokens: 100, status: 'pending', provider_payment_id: null, ...over };
  return db.query(
    `INSERT INTO pix_payments (id, user_id, package_id, amount_cents, soul_tokens, status, provider_payment_id, expires_at)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, now() + interval '30 minutes') RETURNING id`,
    [r.user_id, r.package_id, r.amount_cents, r.soul_tokens, r.status, r.provider_payment_id],
  );
};

(async () => {
  await withPixSchema(async (db) => {
    const [user] = await db.query(`INSERT INTO users (email) VALUES ('a@b.c') RETURNING id`);
    const [row] = await insert(db, { user_id: user.id });
    assert.ok(row.id, 'pending row inserts');

    await assert.rejects(insert(db, { status: 'approved' }), /check/i);
    await assert.rejects(insert(db, { amount_cents: 0 }), /check/i);
    await assert.rejects(insert(db, { soul_tokens: 0 }), /check/i);

    await insert(db, { provider_payment_id: 'mp-1' });
    await assert.rejects(insert(db, { provider_payment_id: 'mp-1' }), /unique|duplicate/i);

    await db.query('DELETE FROM users');
    const [after] = await db.query('SELECT user_id FROM pix_payments WHERE id = $1', [row.id]);
    assert.strictEqual(after.user_id, null, 'row survives user deletion');

    const { PixPayments1801600000000 } = require(path.join(__dirname, '../dist/apps/api/src/database/migrations/1801600000000-PixPayments'));
    assert.strictEqual(new PixPayments1801600000000().name, 'PixPayments1801600000000');
    await assert.rejects(new PixPayments1801600000000().down(), /forward-only/);
  });
  console.log('pix-payments-migration: passed');
})().catch((e) => { console.error(e); process.exit(1); });
