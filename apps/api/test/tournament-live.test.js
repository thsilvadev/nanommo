const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { TournamentLiveFeed, publishedThrough, TOURNAMENT_LOOKAHEAD_TICKS, TOURNAMENT_LIVE_CHANNEL } =
  require('../dist/apps/api/src/modules/tournament/tournament-live');

(async () => {
  assert.equal(TOURNAMENT_LOOKAHEAD_TICKS, 20, '10 s ahead at 500 ms ticks');
  assert.equal(publishedThrough(0, 600), 20);
  assert.equal(publishedThrough(590, 600), 600, 'never past the end');
  assert.equal(publishedThrough(-1, 600), 19);

  const started = Date.parse('2026-12-16T03:00:00Z');
  let now = started + 5_000; // tick 10
  let matchPhase = 'betting';
  let matchReads = 0;
  const events = Array.from({ length: 80 }, (_, tick) => ({ tick, actorId: 'a', action: 'attack' }));
  const query = async (sql, params) => {
    if (sql.includes('FROM tournaments t')) {
      return [{ cup_id: 'cup', cup_phase: 'match', match_id: 'm1', match_phase: matchPhase,
        started_at: matchPhase === 'betting' ? null : new Date(started), now: new Date(now) }];
    }
    matchReads++;
    assert.deepEqual(params, ['m1']);
    return [{ result: { durationTicks: 60, events }, tick_ms: 500, actors: [{ id: 'a' }, { id: 'b' }] }];
  };
  const sent = [];
  const feed = new TournamentLiveFeed(query, async message => { sent.push(message); });

  await feed.step();
  assert.deepEqual(sent.map(m => m.kind), ['changed'], 'announces the state once, sends no events before playing');
  await feed.step();
  assert.equal(sent.length, 1, 'no repeat while nothing changes');

  matchPhase = 'playing';
  await feed.step();
  assert.deepEqual(sent.map(m => m.kind), ['changed', 'changed', 'events']);
  const first = sent[2];
  assert.equal(first.matchId, 'm1');
  assert.equal(first.from, -1);
  assert.equal(first.through, 30, 'tick 10 plus the 20-tick lookahead');
  assert.deepEqual(first.events.map(e => e.tick), Array.from({ length: 31 }, (_, i) => i));

  now = started + 5_400; // still tick 10
  await feed.step();
  assert.equal(sent.length, 3, 'nothing new within the same tick');

  now = started + 6_000; // tick 12
  await feed.step();
  const second = sent[3];
  assert.equal(second.from, 30, 'each slice starts where the last one ended');
  assert.equal(second.through, 32);
  assert.deepEqual(second.events.map(e => e.tick), [31, 32]);

  now = started + 60_000; // tick 120, past the 60-tick end
  await feed.step();
  assert.equal(sent[4].through, 60, 'stops at the end of the match');
  assert.ok(sent[4].events.every(e => e.tick <= 60));
  await feed.step();
  assert.equal(sent.length, 5, 'nothing after the end');
  assert.equal(matchReads, 1, 'the match log is read once per match, not every second');

  // A failed publish is retried with the same slice on the next step.
  const retry = [];
  let fail = true;
  const flaky = new TournamentLiveFeed(query, async message => {
    if (message.kind === 'events' && fail) { fail = false; throw new Error('redis down'); }
    retry.push(message);
  });
  now = started + 5_000;
  await assert.rejects(flaky.step());
  await flaky.step();
  assert.deepEqual(retry.filter(m => m.kind === 'events').map(m => [m.from, m.through]), [[-1, 30]]);

  // Contracts: the service publishes on the channel the gateway relays to the tournament room, and the view reveals the
  // same lookahead the stream does.
  const src = path.join(__dirname, '../src/modules');
  const service = fs.readFileSync(path.join(src, 'tournament/tournament.service.ts'), 'utf8');
  const gateway = fs.readFileSync(path.join(src, 'gateway/nanommo.gateway.ts'), 'utf8');
  assert.match(service, /redis\.publish\(TOURNAMENT_LIVE_CHANNEL/);
  assert.match(service, /publishedThrough\(elapsed, duration\)/);
  assert.match(service, /event\.tick <= published/);
  assert.equal(TOURNAMENT_LIVE_CHANNEL, 'gateway:tournament:live');
  assert.match(gateway, /subscribe\([^)]*TOURNAMENT_LIVE_CHANNEL\)/);
  assert.match(gateway, /to\('tournament'\)\.emit\('tournament:live'/);
  assert.match(gateway, /@SubscribeMessage\('tournament:watch'\)/);
  assert.match(gateway, /@SubscribeMessage\('tournament:unwatch'\)/);
  assert.match(gateway, /to\(`char:\$\{payload\.characterId\}`\)\.emit\('tournament:own-decisions'/);

  // Line ids never reach the shared room; each fighter gets only their own, privately.
  const marked = Array.from({ length: 4 }, (_, tick) => ({ tick, actorId: tick % 2 ? 'b' : 'a', action: 'attack', payload: { gambitLineId: `line-${tick % 2 ? 'b' : 'a'}${tick}` } }));
  const privateSent = [];
  now = started + 5_000;
  const privacyFeed = new TournamentLiveFeed(async (sql) => sql.includes('FROM tournaments t')
    ? [{ cup_id: 'cup', cup_phase: 'match', match_id: 'm1', match_phase: 'playing', started_at: new Date(started), now: new Date(now) }]
    : [{ result: { durationTicks: 60, events: marked }, tick_ms: 500, actors: [{ id: 'a' }, { id: 'b' }] }],
  async message => { privateSent.push(message); });
  await privacyFeed.step();
  const shared = privateSent.filter(m => m.kind === 'events');
  assert.ok(shared.length && shared.every(m => m.events.every(e => !JSON.stringify(e).includes('gambitLineId'))));
  assert.equal(marked[0].payload.gambitLineId, 'line-a0', 'the source log is untouched');
  const own = privateSent.filter(m => m.kind === 'own_decisions');
  assert.deepEqual(own.map(m => m.characterId).sort(), ['a', 'b']);
  const ownA = own.find(m => m.characterId === 'a');
  assert.deepEqual(ownA.decisions, [{ tick: 0, action: 'attack', gambitLineId: 'line-a0' }, { tick: 2, action: 'attack', gambitLineId: 'line-a2' }]);
  assert.deepEqual(own.find(m => m.characterId === 'b').decisions.map(d => d.gambitLineId), ['line-b1', 'line-b3']);
  assert.ok(own.every(m => m.from === -1 && m.through === 30));
  console.log('tournament live feed passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
