const assert = require('assert');
const path = require('path');
const { Client } = require('pg');
const { NotFoundException, BadRequestException, BadGatewayException } = require('@nestjs/common');
const { PIX_PACKAGES } = require('../../../packages/shared/dist');
const { withPixSchema, makeShim } = require('./pix-db');
const { PixDonationService } = require(path.join(__dirname, '../dist/apps/api/src/modules/payments/pix-donation.service'));
const { MercadoPagoError } = require(path.join(__dirname, '../dist/apps/api/src/modules/payments/mercadopago.client'));

const env = { MERCADOPAGO_ACCESS_TOKEN: 'TEST-token', PUBLIC_API_URL: 'https://api.example/' };
const config = { get: (k) => env[k] };
const quietLogger = { log() {}, warn() {}, error() {} };

function makeFakeClient() {
  let next = 7000;
  const fake = {
    created: [],
    gets: [],
    remote: new Map(), // provider id -> MpPayment
    createError: null,
    getError: null,
    async createPixPayment(input) {
      fake.created.push(input);
      if (fake.createError) throw fake.createError;
      const id = ++next;
      const payment = {
        id,
        status: 'pending',
        transaction_amount: input.amountCents / 100,
        currency_id: 'BRL',
        external_reference: input.externalReference,
        point_of_interaction: { transaction_data: { qr_code: `qr-${id}`, qr_code_base64: `b64-${id}`, ticket_url: `https://mp/t/${id}` } },
      };
      fake.remote.set(String(id), payment);
      return payment;
    },
    async getPayment(id) {
      fake.gets.push(id);
      if (fake.getError) throw fake.getError;
      const p = fake.remote.get(String(id));
      if (!p) throw new MercadoPagoError(404, 'not found');
      return p;
    },
    approve(id) {
      fake.remote.get(String(id)).status = 'approved';
    },
  };
  return fake;
}

function makeBattle() {
  const battle = { pushes: [], async publishQueueUpdated(characterId) { battle.pushes.push(characterId); } };
  return battle;
}

function makeService(db, client, battle = makeBattle()) {
  const service = new PixDonationService(db, config, client, battle);
  service.logger = quietLogger;
  return service;
}

async function seedUser(db, email) {
  const [user] = await db.query(`INSERT INTO users (email) VALUES ($1) RETURNING id`, [email]);
  const [character] = await db.query(`INSERT INTO characters ("userId") VALUES ($1) RETURNING id`, [user.id]);
  return { userId: user.id, characterId: character.id };
}

const rowOf = async (db, id) => (await db.query('SELECT * FROM pix_payments WHERE id = $1', [id]))[0];
const balanceOf = async (db, userId) => Number((await db.query('SELECT soul_tokens FROM users WHERE id = $1', [userId]))[0].soul_tokens);

async function rejects(promise, Type) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof Type, `expected ${Type.name}, got ${err && err.constructor && err.constructor.name}: ${err && err.message}`);
    return true;
  });
}

(async () => {
  // disabled
  await withPixSchema(async (db) => {
    const u = await seedUser(db, 'off@x.y');
    const service = makeService(db, null);
    assert.strictEqual(service.isEnabled(), false);
    assert.deepStrictEqual(service.config(), { enabled: false, packages: PIX_PACKAGES });
    await rejects(service.create(u.userId, 'brl_25'), NotFoundException);
    await service.handleWebhook('123'); // no-op
  });

  // create, reuse, limit, unknown package
  await withPixSchema(async (db) => {
    const u = await seedUser(db, 'player@x.y');
    const fake = makeFakeClient();
    const service = makeService(db, fake);
    assert.strictEqual(service.config().enabled, true);

    const before = Date.now();
    const view = await service.create(u.userId, 'brl_25');
    assert.strictEqual(view.amountCents, 2500);
    assert.strictEqual(view.soulTokens, 30000);
    assert.strictEqual(view.packageId, 'brl_25');
    assert.strictEqual(view.status, 'pending');
    assert.strictEqual(view.creditedAt, null);
    const row = await rowOf(db, view.id);
    const providerId = row.provider_payment_id;
    assert.ok(providerId);
    assert.strictEqual(view.qrCode, `qr-${providerId}`);
    assert.strictEqual(view.qrCodeBase64, `b64-${providerId}`);
    assert.strictEqual(view.ticketUrl, `https://mp/t/${providerId}`);
    assert.strictEqual(fake.created.length, 1);
    const input = fake.created[0];
    assert.strictEqual(input.idempotencyKey, view.id);
    assert.strictEqual(input.externalReference, view.id);
    assert.strictEqual(input.amountCents, 2500);
    assert.strictEqual(input.payerEmail, 'player@x.y');
    assert.strictEqual(input.description, 'Idle Lords — 30,000 Soul Tokens');
    assert.strictEqual(input.notificationUrl, 'https://api.example/payments/mercadopago/webhook');
    assert.ok(Math.abs(input.expiresAt.getTime() - (before + 30 * 60_000)) < 5000, String(input.expiresAt));
    assert.ok(Math.abs(new Date(view.expiresAt).getTime() - input.expiresAt.getTime()) < 5000);
    assert.strictEqual(providerId, String(fake.remote.keys().next().value));
    assert.strictEqual(row.user_id, u.userId);
    assert.strictEqual(row.character_id, u.characterId);

    const again = await service.create(u.userId, 'brl_25');
    assert.strictEqual(again.id, view.id);
    assert.strictEqual(fake.created.length, 1);

    await service.create(u.userId, 'brl_5');
    await service.create(u.userId, 'brl_10');
    await rejects(service.create(u.userId, 'brl_50'), BadRequestException);
    assert.strictEqual(fake.created.length, 3);

    await rejects(service.create(u.userId, 'brl_7'), BadRequestException);
    await rejects(service.create(u.userId, { id: 'brl_5' }), BadRequestException);
  });

  // MP failure on create → cancelled, BadGateway; raw network errors too
  await withPixSchema(async (db) => {
    const u = await seedUser(db, 'fail@x.y');
    const fake = makeFakeClient();
    const service = makeService(db, fake);
    fake.createError = new MercadoPagoError(400, 'payer email forbidden');
    await assert.rejects(service.create(u.userId, 'brl_10'), (err) => {
      assert.ok(err instanceof BadGatewayException);
      assert.strictEqual(err.message, 'Could not create the PIX charge. Please try again in a moment.');
      return true;
    });
    fake.createError = new TypeError('fetch failed');
    await rejects(service.create(u.userId, 'brl_10'), BadGatewayException);
    const rows = await db.query('SELECT status FROM pix_payments WHERE user_id = $1', [u.userId]);
    assert.deepStrictEqual(rows.map((r) => r.status), ['cancelled', 'cancelled']);
    // cancelled rows neither block nor count
    fake.createError = null;
    const view = await service.create(u.userId, 'brl_10');
    assert.strictEqual(view.status, 'pending');
  });

  // get: ownership, bad id, reconcile → credited, throttled re-poll
  await withPixSchema(async (db) => {
    const u = await seedUser(db, 'a@x.y');
    const other = await seedUser(db, 'b@x.y');
    const fake = makeFakeClient();
    const battle = makeBattle();
    const service = makeService(db, fake, battle);
    const view = await service.create(u.userId, 'brl_25');
    await rejects(service.get(other.userId, view.id), NotFoundException);
    await rejects(service.get(u.userId, 'not-a-uuid'), NotFoundException);

    fake.approve((await rowOf(db, view.id)).provider_payment_id);
    const got = await service.get(u.userId, view.id);
    assert.strictEqual(got.status, 'credited');
    assert.ok(got.creditedAt);
    assert.strictEqual(await balanceOf(db, u.userId), 30000);
    assert.deepStrictEqual(battle.pushes, [u.characterId]);
    assert.strictEqual(fake.gets.length, 1);

    const again = await service.get(u.userId, view.id);
    assert.strictEqual(again.status, 'credited');
    assert.strictEqual(fake.gets.length, 1);
  });

  // get: pending re-poll within 5 s does not hit MP; MP down does not fail the request
  await withPixSchema(async (db) => {
    const u = await seedUser(db, 'a@x.y');
    const fake = makeFakeClient();
    const service = makeService(db, fake);
    const view = await service.create(u.userId, 'brl_5');
    assert.strictEqual((await service.get(u.userId, view.id)).status, 'pending');
    assert.strictEqual((await service.get(u.userId, view.id)).status, 'pending');
    assert.strictEqual(fake.gets.length, 1);

    await db.query(`UPDATE pix_payments SET last_reconciled_at = now() - interval '10 seconds' WHERE id = $1`, [view.id]);
    fake.getError = new TypeError('fetch failed');
    assert.strictEqual((await service.get(u.userId, view.id)).status, 'pending');
    assert.strictEqual(fake.gets.length, 2);
  });

  // get: past expiry and MP still pending → expired
  await withPixSchema(async (db) => {
    const u = await seedUser(db, 'a@x.y');
    const fake = makeFakeClient();
    const service = makeService(db, fake);
    const view = await service.create(u.userId, 'brl_5');
    await db.query(`UPDATE pix_payments SET expires_at = now() - interval '1 minute' WHERE id = $1`, [view.id]);
    const got = await service.get(u.userId, view.id);
    assert.strictEqual(got.status, 'expired');
    assert.strictEqual(fake.gets.length, 1);
    // an expired charge no longer blocks a new one for the same package
    const fresh = await service.create(u.userId, 'brl_5');
    assert.notStrictEqual(fresh.id, view.id);
  });

  // webhook: credits once, pushes once; unknown ids are ignored
  await withPixSchema(async (db) => {
    const u = await seedUser(db, 'a@x.y');
    const fake = makeFakeClient();
    const battle = makeBattle();
    const service = makeService(db, fake, battle);
    const view = await service.create(u.userId, 'brl_25');
    const providerId = (await rowOf(db, view.id)).provider_payment_id;
    fake.approve(providerId);
    await service.handleWebhook(providerId);
    await service.handleWebhook(providerId);
    assert.strictEqual(await balanceOf(db, u.userId), 30000);
    assert.strictEqual((await rowOf(db, view.id)).status, 'credited');
    assert.deepStrictEqual(battle.pushes, [u.characterId]);

    await service.handleWebhook('999999'); // MP 404 → ignored
    const gets = fake.gets.length;
    await service.handleWebhook('../etc'); // not a payment id → ignored without calling MP
    assert.strictEqual(fake.gets.length, gets);

    fake.getError = new TypeError('fetch failed');
    await assert.rejects(service.handleWebhook(providerId), TypeError); // surfaces → 500 → MP retries
  });

  // push failure is only logged
  await withPixSchema(async (db) => {
    const u = await seedUser(db, 'a@x.y');
    const fake = makeFakeClient();
    const battle = { async publishQueueUpdated() { throw new Error('socket down'); } };
    const service = makeService(db, fake, battle);
    const view = await service.create(u.userId, 'brl_5');
    fake.approve((await rowOf(db, view.id)).provider_payment_id);
    await service.handleWebhook((await rowOf(db, view.id)).provider_payment_id);
    assert.strictEqual(await balanceOf(db, u.userId), 5000);
  });

  // double click: two concurrent creates of the same package on two connections → one MP charge
  await withPixSchema(async (dbA) => {
    const u = await seedUser(dbA, 'a@x.y');
    const clientB = new Client({ connectionString: dbA.connectionString });
    await clientB.connect();
    try {
      await clientB.query(`SET search_path TO ${dbA.schema}`);
      const dbB = makeShim(clientB);
      const fake = makeFakeClient();
      const [a, b] = await Promise.all([makeService(dbA, fake).create(u.userId, 'brl_10'), makeService(dbB, fake).create(u.userId, 'brl_10')]);
      assert.strictEqual(a.id, b.id);
      assert.strictEqual(fake.created.length, 1);
      const rows = await dbA.query('SELECT id FROM pix_payments WHERE user_id = $1', [u.userId]);
      assert.strictEqual(rows.length, 1);
    } finally {
      await clientB.end();
    }
  });

  console.log('pix-donation-service.test.js passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
