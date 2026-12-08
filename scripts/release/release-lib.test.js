const test = require('node:test');
const assert = require('node:assert/strict');
const { latestVersion, nextVersion, resolveVersion, parseAiOutput, upsertEntry, prSourceText } = require('./release-lib');

test('prSourceText joins title, description and commit messages without merges or trailers', () => {
  const text = prSourceText({
    title: 'Venda em lote',
    body: '',
    commits: [
      { messageHeadline: 'feat: venda em lote no NPC', messageBody: 'Clique direito → vender.\n\nCo-Authored-By: Claude <noreply@anthropic.com>' },
      { messageHeadline: "Merge branch 'main' into venda", messageBody: '' },
      { messageHeadline: 'fix: drop do slime 5% -> 8%', messageBody: '' },
    ],
  });
  assert.match(text, /^# Venda em lote/);
  assert.match(text, /## Commits/);
  assert.match(text, /- feat: venda em lote no NPC\n {2}Clique direito → vender\./);
  assert.match(text, /- fix: drop do slime 5% -> 8%/);
  assert.doesNotMatch(text, /Merge branch/);
  assert.doesNotMatch(text, /Co-Authored-By/);
  assert.doesNotMatch(text, /## Description/);
});

test('prSourceText caps very long input', () => {
  const long = 'x'.repeat(50000);
  const text = prSourceText({ title: 't', body: long, commits: [{ messageHeadline: 'c', messageBody: long }] });
  assert.ok(text.length <= 20000 + 100, `length ${text.length}`);
});

test('latestVersion picks the highest semver tag numerically and ignores junk', () => {
  assert.equal(latestVersion(['v0.2.9', 'v0.2.10', 'v0.1.99', 'release-1', 'v0.3']), '0.2.10');
  assert.equal(latestVersion([]), null);
});

test('nextVersion bumps patch, minor (marco) or major', () => {
  assert.equal(nextVersion('0.2.45', []), '0.2.46');
  assert.equal(nextVersion('0.2.45', ['marco']), '0.3.0');
  assert.equal(nextVersion('0.2.45', ['major', 'marco']), '1.0.0');
});

test('resolveVersion reuses the entry of a re-run PR and fails without tags', () => {
  assert.deepEqual(
    resolveVersion({ tags: ['v0.2.45'], labels: [], entries: [{ version: '0.2.46', pr: 7, notes: null }], pr: 7 }),
    { version: '0.2.46', existing: true },
  );
  assert.deepEqual(
    resolveVersion({ tags: ['v0.2.45'], labels: [], entries: [], pr: 8 }),
    { version: '0.2.46', existing: false },
  );
  assert.throws(() => resolveVersion({ tags: [], labels: [], entries: [], pr: 1 }), /bootstrap tag/);
});

test('resolveVersion reuses a tag already on the merge commit (re-run after a failed commit step)', () => {
  assert.deepEqual(
    resolveVersion({ tags: ['v0.2.45', 'v0.2.46'], tagsAtCommit: ['v0.2.46'], labels: [], entries: [], pr: 9 }),
    { version: '0.2.46', existing: true },
  );
});

test('parseAiOutput accepts fenced json, rejects partial or invalid output', () => {
  assert.deepEqual(parseAiOutput('```json\n{"player_facing":false}\n```'), { ok: true, notes: null });
  assert.equal(parseAiOutput('{"player_facing":true,"title":{"pt":"a"},"body":{"pt":"b","en":"c"}}').ok, false);
  assert.equal(parseAiOutput('oops').ok, false);
  assert.equal(parseAiOutput(null).ok, false);
  const good = parseAiOutput('{"player_facing":true,"title":{"pt":"a","en":"b"},"body":{"pt":"c","en":"d"}}');
  assert.deepEqual(good, { ok: true, notes: { title: { pt: 'a', en: 'b' }, body: { pt: 'c', en: 'd' } } });
});

test('upsertEntry inserts newest first and replaces the same version', () => {
  let list = upsertEntry([{ version: '0.2.45' }], { version: '0.2.46' });
  assert.deepEqual(list.map((e) => e.version), ['0.2.46', '0.2.45']);
  list = upsertEntry(list, { version: '0.2.46', notes: { x: 1 } });
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].notes, { x: 1 });
});
