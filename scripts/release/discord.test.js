'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { discordPayload, post } = require('./discord');

const entry = {
  version: '0.3.26',
  date: '2026-12-27T03:45:49.815Z',
  notes: { title: { pt: 'Novidades', en: 'News' }, body: { pt: '**Oi**\n\n- item', en: 'Hi' } },
};
const answer = (status, retryAfter) => ({ ok: status < 300, status, headers: { get: () => retryAfter ?? null } });

test('payload carries the Portuguese note and never pings', () => {
  const payload = discordPayload(entry);
  assert.equal(payload.embeds[0].title, 'v0.3.26 · Novidades');
  assert.equal(payload.embeds[0].description, '**Oi**\n\n- item');
  assert.deepEqual(payload.allowed_mentions, { parse: [] });
});

test('payload is null without a note and respects the Discord size limit', () => {
  assert.equal(discordPayload({ version: '1.0.0', notes: null }), null);
  assert.equal(discordPayload(undefined), null);
  const long = { ...entry, notes: { ...entry.notes, body: { pt: 'a'.repeat(5000), en: 'b' } } };
  assert.equal(discordPayload(long).embeds[0].description.length, 4096);
});

test('post waits and retries when rate limited', async () => {
  const answers = [answer(429, '1'), answer(204)];
  const waits = [];
  await post('https://discord.test/hook', {}, { fetchFn: async () => answers.shift(), sleep: async (ms) => waits.push(ms) });
  assert.deepEqual(waits, [1000]);
});

test('post gives up at once on a refused webhook, without leaking its URL', async () => {
  let calls = 0;
  await assert.rejects(
    post('https://discord.test/secret', {}, { fetchFn: async () => { calls += 1; return answer(404); } }),
    (error) => /404/.test(error.message) && !/secret/.test(error.message),
  );
  assert.equal(calls, 1);
});
