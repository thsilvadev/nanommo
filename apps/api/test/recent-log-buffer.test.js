// Ring buffer of recent ERROR/WARN lines for the admin health panel.
const assert = require('node:assert/strict');
const { RecentLogBuffer } = require('../dist/apps/api/src/logging/recent-log-buffer');

let t = Date.parse('2026-12-18T12:00:00Z');
const buf = new RecentLogBuffer(3, () => new Date(t));
buf.ingest('[Nest] 1  - 12/18/2026   LOG [App] started\n');
buf.ingest('\u001b[31m[Nest] 1  - 12/18/2026   ERROR\u001b[39m [Pix] boom\n[Nest] 1  - 12/18/2026    WARN [Bull] slow\n');
assert.deepEqual(buf.snapshot().map((e) => [e.level, e.text]), [
  ['WARN', '[Nest] 1  - 12/18/2026    WARN [Bull] slow'],
  ['ERROR', '[Nest] 1  - 12/18/2026   ERROR [Pix] boom'],
]);
assert.equal(buf.snapshot()[0].at, '2026-12-18T12:00:00.000Z');
buf.ingest(Buffer.from('Error: raw console failure\nWARN a\nWARN b\n'));
const snap = buf.snapshot();
assert.equal(snap.length, 3, 'capped');
assert.deepEqual(snap.map((e) => e.text), ['WARN b', 'WARN a', 'Error: raw console failure']);
assert.equal(buf.totals().ERROR, 2);
assert.equal(buf.totals().WARN, 3);
// Long lines are cut, never kept whole.
buf.ingest('ERROR ' + 'x'.repeat(5000) + '\n');
assert.ok(buf.snapshot()[0].text.length <= 1000);
console.log('recent-log-buffer: ok');
