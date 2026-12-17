const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { MercadoPagoClient, MercadoPagoError } = require('../dist/apps/api/src/modules/payments/mercadopago.client');
const { verifyMercadoPagoSignature } = require('../dist/apps/api/src/modules/payments/mercadopago-signature');

function fakeFetch(status, body) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return { ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), json: async () => body };
  };
  return { impl, calls };
}

(async () => {
  const input = {
    idempotencyKey: 'key-1', amountCents: 2500, description: 'Donation', payerEmail: 'a@b.c',
    externalReference: 'ref-1', notificationUrl: null, expiresAt: new Date('2026-01-01T00:00:00Z'),
  };
  const ok = fakeFetch(201, { id: 1, status: 'pending' });
  const client = new MercadoPagoClient('TEST-tok', ok.impl);
  const res = await client.createPixPayment(input);
  assert.deepEqual(res, { id: 1, status: 'pending' });
  const c = ok.calls[0];
  assert.equal(c.url, 'https://api.mercadopago.com/v1/payments');
  assert.equal(c.init.method, 'POST');
  assert.equal(c.init.headers['X-Idempotency-Key'], 'key-1');
  assert.equal(c.init.headers.Authorization, 'Bearer TEST-tok');
  const body = JSON.parse(c.init.body);
  assert.equal(body.transaction_amount, 25);
  assert.equal(body.payment_method_id, 'pix');
  assert.equal(body.date_of_expiration, '2026-01-01T00:00:00.000Z');
  assert.ok(!('notification_url' in body));

  const withUrl = fakeFetch(201, { id: 2 });
  await new MercadoPagoClient('TEST-tok', withUrl.impl).createPixPayment({ ...input, notificationUrl: 'https://x/y' });
  assert.equal(JSON.parse(withUrl.calls[0].init.body).notification_url, 'https://x/y');

  const bad = fakeFetch(400, '{"message":"payer email forbidden"}');
  await assert.rejects(new MercadoPagoClient('TEST-tok', bad.impl).createPixPayment(input), (err) => {
    assert.ok(err instanceof MercadoPagoError);
    assert.equal(err.httpStatus, 400);
    assert.ok(err.detail.includes('payer email forbidden'));
    assert.ok(!String(err).includes('TEST-tok'));
    assert.ok(!err.detail.includes('TEST-tok'));
    return true;
  });

  const g = fakeFetch(200, { id: 123 });
  await new MercadoPagoClient('TEST-tok', g.impl).getPayment('123');
  assert.equal(g.calls[0].url, 'https://api.mercadopago.com/v1/payments/123');
  assert.equal(g.calls[0].init.method, 'GET');

  const v1 = crypto.createHmac('sha256', 's3cret').update('id:abc123;request-id:req-1;ts:1700000000;').digest('hex');
  const base = { signatureHeader: `ts=1700000000,v1=${v1}`, requestId: 'req-1', dataId: 'ABC123', secret: 's3cret' };
  assert.equal(verifyMercadoPagoSignature(base), true);
  assert.equal(verifyMercadoPagoSignature({ ...base, signatureHeader: ` ts=1700000000 , v1=${v1} ` }), true);
  assert.equal(verifyMercadoPagoSignature({ ...base, secret: 'nope' }), false);
  assert.equal(verifyMercadoPagoSignature({ ...base, signatureHeader: undefined }), false);
  assert.equal(verifyMercadoPagoSignature({ ...base, requestId: undefined }), false);
  assert.equal(verifyMercadoPagoSignature({ ...base, signatureHeader: `ts=1700000001,v1=${v1}` }), false);
  assert.equal(verifyMercadoPagoSignature({ ...base, signatureHeader: `ts=1700000000,v1=abcd` }), false);
  console.log('mercadopago-client: passed');
})().catch((e) => { console.error(e); process.exit(1); });
