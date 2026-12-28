const test = require('node:test');
const assert = require('node:assert/strict');
const { VideoAnnouncerService, parseFeed } = require('../dist/apps/api/src/modules/video-announcer/video-announcer.service');

const NOW = Date.parse('2026-12-27T12:00:00Z');
const entry = (id, at) => `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><title>a &amp; b</title><published>${at}</published></entry>`;
const feed = (...entries) => `<?xml version="1.0"?><feed><published>2020-01-01T00:00:00+00:00</published>${entries.join('')}</feed>`;
const OLD = entry('oldvideo001', '2026-12-20T18:00:00+00:00');
const NEW = entry('newvideo001', '2026-12-27T11:00:00+00:00');
const NEWER = entry('newvideo002', '2026-12-27T11:30:00+00:00');

function setup() {
  const sets = new Map(); const posts = [];
  const redis = {
    exists: async (k) => (sets.has(k) ? 1 : 0),
    sadd: async (k, ...ids) => { const s = sets.get(k) ?? sets.set(k, new Set()).get(k); const before = s.size; ids.forEach((i) => s.add(i)); return s.size - before; },
    srem: async (k, id) => (sets.get(k).delete(id) ? 1 : 0),
  };
  const service = new VideoAnnouncerService(redis);
  const state = { xml: feed(OLD), discord: 204 };
  service.request = async (url, init) => {
    if (init.method !== 'POST') return { ok: true, status: 200, text: async () => state.xml };
    if (state.discord < 300) posts.push(JSON.parse(init.body).content);
    return { ok: state.discord < 300, status: state.discord };
  };
  return { state, posts, check: () => service.check('UCx', 'https://discord.test/secret', NOW) };
}

test('reads the feed oldest first', () => {
  assert.deepEqual(parseFeed(feed(NEWER, NEW)).map((v) => v.id), ['newvideo001', 'newvideo002']);
  assert.deepEqual(parseFeed('not a feed'), []);
});

test('the first check announces nothing; each new video is posted once, in order', async () => {
  const s = setup();
  await s.check();
  assert.equal(s.posts.length, 0);
  s.state.xml = feed(NEWER, NEW, OLD);
  await s.check(); await s.check();
  assert.equal(s.posts.length, 2);
  assert.match(s.posts[0], /watch\?v=newvideo001$/); assert.match(s.posts[1], /watch\?v=newvideo002$/);
});

test('a video that failed to post is tried again, and the error does not carry the webhook', async () => {
  const s = setup();
  await s.check();
  s.state.xml = feed(NEW); s.state.discord = 500;
  await assert.rejects(s.check(), (e) => /500/.test(e.message) && !/secret/.test(e.message));
  s.state.discord = 204;
  await s.check();
  assert.equal(s.posts.length, 1);
});

test('an old video that comes back into the feed is not news', async () => {
  const s = setup();
  await s.check();
  s.state.xml = feed(entry('ancient0001', '2026-11-01T00:00:00+00:00'));
  await s.check();
  assert.equal(s.posts.length, 0);
});
