// Stable gambit line ids on every save path.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/gambit-line-ids.test.js
const assert = require('node:assert/strict');
const { ensureLineIds, newGambitLineId } = require('../dist/apps/api/src/modules/gambit/gambit-line-ids');
const { GambitService } = require('../dist/apps/api/src/modules/gambit/gambit.service');
const { TournamentGambitService } = require('../dist/apps/api/src/modules/gambit/tournament-gambit.service');
const { lockGambitLines, fighterDefaultGambits, withoutLineIds } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');

(async () => {
  assert.match(newGambitLineId(), /^[a-z0-9]{8}$/);
  const r = ensureLineIds([{}, { id: 'keep' }, { id: 'keep' }, { id: 5 }, { id: 'has space' }]);
  assert.equal(r.changed, true);
  assert.equal(r.lines[1].id, 'keep');
  assert.equal(new Set(r.lines.map(l => l.id)).size, 5);
  for (const l of r.lines) assert.match(l.id, /^[A-Za-z0-9_-]{1,32}$/);
  assert.equal(ensureLineIds([{ id: 'a' }, { id: 'b' }]).changed, false);

  const line = { priority: 1, conditions: [{ id: 'foe_nearest' }], action: { id: 'attack' } };
  const service = new GambitService({}, {}, {}, {});
  const canon = service.canonicalizeLines([line, { ...line, id: 'x1' }]);
  assert.ok(canon[0].id); assert.equal(canon[1].id, 'x1');

  const makeRepo = lines => {
    const calls = [];
    return { calls, find: async () => [{ id: 'p1', slotIndex: 1, title: 't', lines: structuredClone(lines) }],
      findOneBy: async () => ({ id: 'p1', characterId: 'c', lines: structuredClone(lines) }), query: async (...a) => { calls.push(a); return []; } };
  };
  const old = [{ action: 'a' }, { action: 'b' }];
  let repo = makeRepo(old);
  const pages = await new GambitService(repo, {}, {}, {}).getGambitPages('c');
  assert.equal(repo.calls.length, 1);
  const [sql, params] = repo.calls[0];
  assert.match(sql, /AND lines=/);
  assert.deepEqual(params, [JSON.stringify(pages[0].lines), 'p1', JSON.stringify(old)]);
  assert.ok(pages[0].lines.every(l => l.id));
  repo = makeRepo([{ id: 'a' }]);
  await new GambitService(repo, {}, {}, {}).getGambitPages('c');
  assert.equal(repo.calls.length, 0);

  repo = makeRepo(old);
  const page = await new TournamentGambitService(repo, service).get('c');
  assert.equal(repo.calls.length, 1);
  assert.match(repo.calls[0][0], /tournament_gambit_pages.*"characterId"=\$2 AND lines=/);
  assert.equal(repo.calls[0][1][1], 'c');
  assert.ok(page.lines.every(l => l.id));

  // A failed backfill is best effort, but not silent: a warning names the page and the error.
  const { Logger } = require('@nestjs/common');
  const warnings = [];
  const originalWarn = Logger.prototype.warn;
  Logger.prototype.warn = function (message) { warnings.push(String(message)); };
  try {
    const failing = { query: async () => { throw new Error('db down'); } };
    await GambitService.persistBackfilledIds(failing, 'gambit_pages', 'id', 'p9', old, old);
  } finally {
    Logger.prototype.warn = originalWarn;
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /gambit_pages/);
  assert.match(warnings[0], /p9/);
  assert.match(warnings[0], /db down/);

  // Tournament lock helper: defaults and page lines both carry ids.
  const data = { getItemById: () => ({ weaponType: 'dagger' }) };
  const locked = lockGambitLines(undefined, () => fighterDefaultGambits(data, [{ slot: 'mainHand', itemId: 'x' }], []));
  assert.ok(locked.length > 0 && locked.every(l => /^[A-Za-z0-9_-]{1,32}$/.test(l.id)));
  const fromPage = lockGambitLines(old, () => []);
  assert.ok(fromPage.every(l => l.id));
  assert.deepEqual(withoutLineIds(fromPage), old);
  console.log('gambit line ids passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
