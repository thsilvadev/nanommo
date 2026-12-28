const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

/** Runs the script with a fake `docker` and `sleep` that write down what they were asked. */
function run({ running = 'old', built = 'new', publish = '1' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'announce-'));
  const log = path.join(dir, 'log');
  fs.writeFileSync(log, '');
  fs.writeFileSync(path.join(dir, 'docker'), `#!/usr/bin/env bash
case "$*" in
  *"image inspect"*) echo '${built}';;
  *Config.Image*) echo nanommo-backend;;
  "inspect "*) echo '${running}';;
  *PUBLISH*) echo "PUBLISH $(cat)" >> '${log}'; echo '${publish}';;
  *LPUSH*) echo "LPUSH $(cat)" >> '${log}';;
  *LTRIM*) echo LTRIM >> '${log}';;
esac
`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'sleep'), `#!/usr/bin/env bash\necho "sleep $1" >> '${log}'\n`, { mode: 0o755 });
  const result = spawnSync('bash', [path.join(__dirname, 'announce-update.sh')], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }, encoding: 'utf8' });
  const lines = fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean);
  fs.rmSync(dir, { recursive: true });
  return { status: result.status, lines };
}

test('warns, keeps the row in the chat history and waits one minute', () => {
  const { status, lines } = run();
  assert.equal(status, 0);
  assert.deepEqual(lines.map((l) => l.split(' ')[0]), ['PUBLISH', 'LPUSH', 'LTRIM', 'sleep']);
  assert.equal(lines[3], 'sleep 60');
  const row = JSON.parse(lines[0].slice('PUBLISH '.length));
  assert.equal(row.type, 'server_announce');
  assert.equal(row.channel, 'journal');
  assert.equal(row.key, 'server.update');
  assert.deepEqual(row.params, { minutes: 1, returnMinutes: 10 });
  assert.match(row.message, /desligado em 1 minuto e deve voltar em até 10 minutos/);
  assert.ok(Number.isFinite(Date.parse(row.sentAt)));
  assert.equal(lines[1].slice('LPUSH '.length), lines[0].slice('PUBLISH '.length));
});

test('nothing is said, nor waited for, when the API is down or did not change', () => {
  assert.deepEqual(run({ running: '' }), { status: 0, lines: [] });
  assert.deepEqual(run({ running: 'same', built: 'same' }), { status: 0, lines: [] });
});

test('a warning nobody received, or a Redis error, never holds the deploy', () => {
  for (const publish of ['0', '', 'NOAUTH Authentication required.']) {
    const { status, lines } = run({ publish });
    assert.equal(status, 0);
    assert.deepEqual(lines.map((l) => l.split(' ')[0]), ['PUBLISH']);
  }
});

test('the deploy builds first, then warns, then replaces the API', () => {
  const yml = fs.readFileSync(path.join(__dirname, '../../.github/workflows/deploy-backend.yml'), 'utf8');
  const at = ['docker compose build backend', 'bash scripts/release/announce-update.sh', 'docker compose up -d'].map((s) => yml.indexOf(s));
  assert.ok(at.every((i) => i > 0));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});
