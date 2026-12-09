// Source-contract test: every .env reader of the API honours NANOMMO_ENV_FILE first,
// so `pnpm dev:local` can point the API at .env.development instead of the real .env.
// Run: node apps/api/test/dev-env-file.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const files = [
  'src/app.module.ts',
  'src/database/data-source.ts',
  'src/config/battle-runtime.config.ts',
];

for (const rel of files) {
  const source = fs.readFileSync(path.join(root, rel), 'utf8');
  const override = source.indexOf('process.env.NANOMMO_ENV_FILE');
  assert.ok(override >= 0, `${rel} must read process.env.NANOMMO_ENV_FILE`);
  const fallback = source.search(/['"`][./]*\.env['"`]|'\.env'\)/);
  assert.ok(fallback >= 0, `${rel} must keep its default .env fallback`);
  assert.ok(override < fallback, `${rel} must check NANOMMO_ENV_FILE before the default .env`);
}

console.log(`dev-env-file: ${files.length} readers honour NANOMMO_ENV_FILE`);
