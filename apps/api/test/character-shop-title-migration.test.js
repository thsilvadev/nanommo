const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const migrationSource = path.join(root, 'src/database/migrations/1801000000000-CharacterShopTitle.ts');
assert.ok(fs.existsSync(migrationSource), 'shop title migration source exists');

const migrationsDir = path.join(root, 'src/database/migrations');
const older = fs.readdirSync(migrationsDir).map((f) => Number(f.split('-')[0])).filter((t) => Number.isFinite(t) && t !== 1801000000000);
assert.ok(older.includes(1800900000000) && older.every((t) => t < 1801000000000 || t > 1801000000000), 'shop title migration sorts after the migrations it was written against');

const { CharacterShopTitle1801000000000 } = require('../dist/apps/api/src/database/migrations/1801000000000-CharacterShopTitle');
const { AppDataSource } = require('../dist/apps/api/src/database/data-source');
assert.ok(AppDataSource.options.migrations.some((glob) => /migrations\/\*/.test(String(glob))), 'migration glob picks up every migration file');

const entitySource = fs.readFileSync(path.join(root, 'src/database/entities/character.entity.ts'), 'utf8');
assert.match(entitySource, /@Column\(\{\s*type:\s*'varchar',\s*length:\s*40,\s*nullable:\s*true\s*\}\)\s*shopTitle!?:\s*string \| null;/, 'entity declares shopTitle varchar(40) nullable');

(async () => {
  const queries = [];
  const migration = new CharacterShopTitle1801000000000();
  await migration.up({ async query(sql) { queries.push(String(sql).replace(/\s+/g, ' ').trim()); } });
  assert.equal(queries.length, 1);
  assert.match(queries[0], /ALTER TABLE characters ADD COLUMN "shopTitle" varchar\(40\) NULL/);
  await assert.rejects(() => migration.down(), /forward-only/);
  console.log('character-shop-title-migration: passed column, glob, entity and forward-only guard');
})().catch((error) => { console.error(error); process.exit(1); });
