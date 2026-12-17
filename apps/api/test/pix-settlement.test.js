const assert = require('assert');
const path = require('path');
const { randomUUID } = require('crypto');
const { Client } = require('pg');
const { withPixSchema, makeShim } = require('./pix-db');
const { settlePixPayment } = require(path.join(__dirname, '../dist/apps/api/src/modules/payments/pix-settlement'));

const logs = [];
const logger = {
  log: (m) => logs.push(['log', m]),
  warn: (m) => logs.push(['warn', m]),
  error: (m) => logs.push(['error', m]),
};
const logged = (level, prefix) => logs.some(([l, m]) => l === level && m.startsWith(prefix));

async function seedUser(db, balance = 0) {
  const [user] = await db.query(`INSERT INTO users (email, soul_tokens) VALUES ('a@b.c', $1) RETURNING id`, [balance]);
  const [character] = await db.query(`INSERT INTO characters ("userId") VALUES ($1) RETURNING id`, [user.id]);
  return { userId: user.id, characterId: character.id };
}

async function seedPayment(db, over = {}) {
  const r = { user_id: null, character_id: null, status: 'pending', provider_payment_id: null, ...over };
  const [row] = await db.query(
    `INSERT INTO pix_payments (id, user_id, character_id, package_id, amount_cents, soul_tokens, status, provider_payment_id, expires_at)
     VALUES (gen_random_uuid(), $1, $2, 'brl_10', 1000, 11000, $3, $4, now() + interval '30 minutes') RETURNING id`,
    [r.user_id, r.character_id, r.status, r.provider_payment_id],
  );
  return row.id;
}

const mp = (ref, over = {}) => ({ id: 9001, status: 'approved', transaction_amount: 10.0, currency_id: 'BRL', external_reference: ref, ...over });
const balanceOf = async (db, userId) => Number((await db.query('SELECT soul_tokens FROM users WHERE id = $1', [userId]))[0].soul_tokens);
const statusOf = async (db, id) => (await db.query('SELECT status FROM pix_payments WHERE id = $1', [id]))[0].status;
const settle = (db, payment) => settlePixPayment(db, payment, logger);

async function withUserAndPayment(fn, { balance = 0, payment = {} } = {}) {
  await withPixSchema(async (db) => {
    const u = await seedUser(db, balance);
    const id = await seedPayment(db, { user_id: u.userId, character_id: u.characterId, ...payment });
    await fn(db, u, id);
  });
}

(async () => {
  // credits once
  await withUserAndPayment(async (db, u, id) => {
    const first = await settle(db, mp(id));
    assert.strictEqual(first.kind, 'credited');
    assert.strictEqual(first.paymentId, id);
    assert.strictEqual(first.userId, u.userId);
    assert.strictEqual(first.characterId, u.characterId);
    assert.strictEqual(first.soulTokens, 11000);
    assert.strictEqual(first.balance, 11000);
    assert.strictEqual(await balanceOf(db, u.userId), 11000);
    const [row] = await db.query('SELECT status, provider_payment_id, last_provider_status, credited_at FROM pix_payments WHERE id = $1', [id]);
    assert.strictEqual(row.status, 'credited');
    assert.strictEqual(row.provider_payment_id, '9001');
    assert.strictEqual(row.last_provider_status, 'approved');
    assert.ok(row.credited_at);
    const [ch] = await db.query('SELECT "stateVersion" FROM characters WHERE "userId" = $1', [u.userId]);
    assert.strictEqual(ch.stateVersion, 1);
    assert.ok(logged('log', `[pix] credited ${u.userId} +11000 payment ${id}`));

    const second = await settle(db, mp(id));
    assert.strictEqual(second.kind, 'unchanged');
    assert.strictEqual(await balanceOf(db, u.userId), 11000);
  });

  // concurrent settles credit once
  await withUserAndPayment(async (dbA, u, id) => {
    const clientB = new Client({ connectionString: dbA.connectionString });
    await clientB.connect();
    try {
      await clientB.query(`SET search_path TO ${dbA.schema}`);
      const dbB = makeShim(clientB);
      const results = await Promise.all([settle(dbA, mp(id)), settle(dbB, mp(id))]);
      assert.strictEqual(results.filter((r) => r.kind === 'credited').length, 1, JSON.stringify(results));
      assert.strictEqual(results.filter((r) => r.kind === 'unchanged').length, 1, JSON.stringify(results));
      assert.strictEqual(await balanceOf(dbA, u.userId), 11000);
    } finally {
      await clientB.end();
    }
  });

  // forced overlap: B's claim waits on A's row lock, then sees the row credited
  await withUserAndPayment(async (dbA, u, id) => {
    const clientB = new Client({ connectionString: dbA.connectionString });
    await clientB.connect();
    try {
      await clientB.query(`SET search_path TO ${dbA.schema}`);
      const dbB = makeShim(clientB);
      const pidB = (await clientB.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      let settleB = null;
      let sawBWaiting = false;
      const gatedA = {
        query: dbA.query,
        transaction: (fn) => dbA.transaction((m) => fn({
          query: async (sql, args) => {
            const rows = await m.query(sql, args);
            if (!settleB && /SET status = 'credited'/.test(sql)) {
              settleB = settle(dbB, mp(id));
              for (let i = 0; i < 200 && !sawBWaiting; i++) {
                const [a] = await m.query('SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1', [pidB]);
                sawBWaiting = a?.wait_event_type === 'Lock';
                if (!sawBWaiting) await new Promise((r) => setTimeout(r, 10));
              }
            }
            return rows;
          },
        })),
      };
      const a = await settle(gatedA, mp(id));
      const b = await settleB;
      assert.ok(sawBWaiting, 'B blocked on the claimed row');
      assert.strictEqual(a.kind, 'credited');
      assert.strictEqual(b.kind, 'unchanged');
      assert.strictEqual(await balanceOf(dbA, u.userId), 11000);
    } finally {
      await clientB.end();
    }
  });

  // expired then approved still credits
  await withUserAndPayment(async (db, u, id) => {
    assert.strictEqual((await settle(db, mp(id))).kind, 'credited');
    assert.strictEqual(await balanceOf(db, u.userId), 11000);
  }, { payment: { status: 'expired' } });

  // cancelled by us, then approved by MP: credited once
  await withUserAndPayment(async (db, u, id) => {
    assert.strictEqual((await settle(db, mp(id))).kind, 'credited');
    assert.strictEqual(await balanceOf(db, u.userId), 11000);
    assert.strictEqual(await statusOf(db, id), 'credited');
    assert.strictEqual((await settle(db, mp(id))).kind, 'unchanged');
    assert.strictEqual(await balanceOf(db, u.userId), 11000);
  }, { payment: { status: 'cancelled' } });

  // amount mismatch
  await withUserAndPayment(async (db, u, id) => {
    const r = await settle(db, mp(id, { transaction_amount: 1.0 }));
    assert.strictEqual(r.kind, 'updated');
    assert.strictEqual(r.status, 'credit_failed');
    assert.strictEqual(await statusOf(db, id), 'credit_failed');
    assert.strictEqual(await balanceOf(db, u.userId), 0);
    assert.ok(logged('error', '[pix] amount mismatch'));
  });
  await withUserAndPayment(async (db, u, id) => {
    const r = await settle(db, mp(id, { currency_id: 'USD' }));
    assert.strictEqual(r.kind, 'updated');
    assert.strictEqual(await statusOf(db, id), 'credit_failed');
    assert.strictEqual(await balanceOf(db, u.userId), 0);
  });

  // orphan
  await withPixSchema(async (db) => {
    const id = await seedPayment(db, { user_id: null });
    const r = await settle(db, mp(id));
    assert.strictEqual(r.kind, 'updated');
    assert.strictEqual(await statusOf(db, id), 'credit_failed');
    assert.ok(logged('error', `[pix] orphan payment ${id}`));
  });

  // balance cap
  await withUserAndPayment(async (db, u, id) => {
    const r = await settle(db, mp(id));
    assert.strictEqual(r.kind, 'updated');
    assert.strictEqual(r.status, 'credit_failed');
    assert.strictEqual(await statusOf(db, id), 'credit_failed');
    assert.strictEqual(await balanceOf(db, u.userId), 2147483647 - 100);
    const [ch] = await db.query('SELECT "stateVersion" FROM characters WHERE "userId" = $1', [u.userId]);
    assert.strictEqual(ch.stateVersion, 0, 'rolled back with the credit');
  }, { balance: 2147483647 - 100 });

  // transient failure inside the transaction: rethrown, claim rolled back, row stays retryable
  await withUserAndPayment(async (db, u, id) => {
    const flaky = {
      query: db.query,
      transaction: (fn) => db.transaction(async (m) => {
        await fn(m);
        throw new Error('connection terminated unexpectedly');
      }),
    };
    await assert.rejects(settle(flaky, mp(id)), /connection terminated/);
    assert.strictEqual(await statusOf(db, id), 'pending');
    assert.strictEqual(await balanceOf(db, u.userId), 0);
    assert.strictEqual((await settle(db, mp(id))).kind, 'credited', 'a retry still credits');
    assert.strictEqual(await balanceOf(db, u.userId), 11000);
  });

  // rejected / cancelled
  await withUserAndPayment(async (db, u, id) => {
    const r = await settle(db, mp(id, { status: 'rejected' }));
    assert.strictEqual(r.kind, 'updated');
    assert.strictEqual(await statusOf(db, id), 'rejected');
  });
  await withUserAndPayment(async (db, u, id) => {
    const r = await settle(db, mp(id, { status: 'cancelled' }));
    assert.strictEqual(r.kind, 'updated');
    assert.strictEqual(await statusOf(db, id), 'cancelled');
    assert.strictEqual(await balanceOf(db, u.userId), 0);
  });

  // refund after credit (no clawback)
  await withUserAndPayment(async (db, u, id) => {
    assert.strictEqual((await settle(db, mp(id))).kind, 'credited');
    const r = await settle(db, mp(id, { status: 'refunded' }));
    assert.strictEqual(r.kind, 'updated');
    assert.strictEqual(await statusOf(db, id), 'refunded');
    assert.strictEqual(await balanceOf(db, u.userId), 11000);
    assert.ok(logged('warn', `[pix] refunded after credit ${id} user ${u.userId} st 11000`));
  });

  // in-flight MP statuses only touch last_provider_status
  await withUserAndPayment(async (db, u, id) => {
    const r = await settle(db, mp(id, { status: 'in_process' }));
    assert.strictEqual(r.kind, 'unchanged');
    const [row] = await db.query('SELECT status, last_provider_status FROM pix_payments WHERE id = $1', [id]);
    assert.strictEqual(row.status, 'pending');
    assert.strictEqual(row.last_provider_status, 'in_process');
  });

  // unknown reference
  await withPixSchema(async (db) => {
    assert.strictEqual((await settle(db, mp('nope'))).kind, 'unknown');
    assert.strictEqual((await settle(db, mp(null))).kind, 'unknown');
    assert.strictEqual((await settle(db, mp(randomUUID()))).kind, 'unknown');
  });

  // foreign provider id
  await withUserAndPayment(async (db, u, id) => {
    const r = await settle(db, mp(id, { id: 222 }));
    assert.strictEqual(r.kind, 'unchanged');
    assert.strictEqual(await statusOf(db, id), 'pending');
    assert.strictEqual(await balanceOf(db, u.userId), 0);
    assert.ok(logs.some(([l, m]) => l === 'error' && m.includes(id)));
  }, { payment: { provider_payment_id: '111' } });

  // the push targets the account's current character: recreated after create → the new id; none → null
  await withUserAndPayment(async (db, u, id) => {
    await db.query('DELETE FROM characters WHERE id = $1', [u.characterId]);
    const [fresh] = await db.query('INSERT INTO characters ("userId") VALUES ($1) RETURNING id', [u.userId]);
    const r = await settle(db, mp(id));
    assert.strictEqual(r.kind, 'credited');
    assert.strictEqual(r.characterId, fresh.id);
    const [ch] = await db.query('SELECT "stateVersion" FROM characters WHERE id = $1', [fresh.id]);
    assert.strictEqual(ch.stateVersion, 1);
  });
  await withUserAndPayment(async (db, u, id) => {
    await db.query('DELETE FROM characters WHERE id = $1', [u.characterId]);
    const r = await settle(db, mp(id));
    assert.strictEqual(r.kind, 'credited');
    assert.strictEqual(r.characterId, null);
    assert.strictEqual(await balanceOf(db, u.userId), 11000);
  });

  // a final MP status on a row we cancelled is recorded, so the sweep stops polling it
  await withUserAndPayment(async (db, u, id) => {
    const r = await settle(db, mp(id, { status: 'rejected' }));
    assert.strictEqual(r.kind, 'unchanged');
    const [row] = await db.query('SELECT status, last_provider_status FROM pix_payments WHERE id = $1', [id]);
    assert.strictEqual(row.status, 'cancelled');
    assert.strictEqual(row.last_provider_status, 'rejected');
  }, { payment: { status: 'cancelled', provider_payment_id: '9001' } });

  console.log('pix-settlement: passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
