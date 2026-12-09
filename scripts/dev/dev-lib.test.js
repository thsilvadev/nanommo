const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { parseFlags, parseEnvFile, assertLocalDb, SEED_ACCOUNTS, busyPorts } = require('./dev-lib');

test('busyPorts reports a port that is already listening', async () => {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const taken = server.address().port;
  try {
    assert.deepEqual(await busyPorts([taken]), [taken]);
  } finally {
    server.close();
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(await busyPorts([taken]), []);
});

test('parseFlags reads both flags and rejects unknown ones', () => {
  assert.deepEqual(parseFlags(['--reset', '--refresh-schema']), { reset: true, refreshSchema: true });
  assert.deepEqual(parseFlags([]), { reset: false, refreshSchema: false });
  assert.throws(() => parseFlags(['--x']), /unknown flag/i);
});

test('parseEnvFile handles comments, blanks and quotes', () => {
  assert.deepEqual(parseEnvFile('A=1\n# c\n\nB="x y"\nC=\'z\'\n'), { A: '1', B: 'x y', C: 'z' });
});

test('assertLocalDb refuses anything but localhost', () => {
  assert.throws(() => assertLocalDb({ DB_HOST: '177.53.148.235' }), /refusing.*DB_HOST/i);
  assert.throws(() => assertLocalDb({}), /refusing.*DB_HOST/i);
  assert.doesNotThrow(() => assertLocalDb({ DB_HOST: 'localhost' }));
  assert.doesNotThrow(() => assertLocalDb({ DB_HOST: '127.0.0.1' }));
});

test('SEED_ACCOUNTS has 5 valid accounts and exactly one GM', () => {
  assert.equal(SEED_ACCOUNTS.length, 5);
  assert.equal(SEED_ACCOUNTS.filter((a) => a.role === 'gm').length, 1);
  for (const account of SEED_ACCOUNTS) {
    assert.match(account.name, /^[a-zA-Z0-9]{3,16}$/);
    assert.match(account.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    assert.equal(account.password, 'dev12345');
  }
  assert.equal(SEED_ACCOUNTS.find((a) => a.role === 'gm').email, 'gm@dev.test');
});
