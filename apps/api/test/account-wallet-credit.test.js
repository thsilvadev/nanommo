// creditSoulTokens through a TypeORM-shaped query shim (UPDATE resolves to [rows, rowCount]).
const assert = require('assert');
const path = require('path');
const { withPixSchema } = require('./pix-db');
const { creditSoulTokens, SOUL_TOKEN_BALANCE_MAX } = require(path.join(__dirname, '../dist/apps/api/src/modules/character/account-wallet'));

(async () => {
  await withPixSchema(async (db) => {
    const [user] = await db.query(`INSERT INTO users (email, soul_tokens) VALUES ('a@b.c', 100) RETURNING id`);
    assert.strictEqual(await creditSoulTokens(db, user.id, 50), 150, 'returns the new balance');

    await db.query('UPDATE users SET soul_tokens = $2 WHERE id = $1', [user.id, SOUL_TOKEN_BALANCE_MAX - 10]);
    await assert.rejects(creditSoulTokens(db, user.id, 11), /balance limit/);
    const [after] = await db.query('SELECT soul_tokens FROM users WHERE id = $1', [user.id]);
    assert.strictEqual(after.soul_tokens, SOUL_TOKEN_BALANCE_MAX - 10, 'refused credit changes nothing');
    assert.strictEqual(await creditSoulTokens(db, user.id, 10), SOUL_TOKEN_BALANCE_MAX, 'credit up to the cap');
  });
  console.log('account-wallet-credit: passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
