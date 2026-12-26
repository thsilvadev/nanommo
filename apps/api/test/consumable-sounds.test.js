// Every food and consumable of the catalogue is heard when used (the Antidote, the Deadly Poison, the tea and the plain Elixirs were silent).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const file = path.join(__dirname, '../../frontend/src/app/shared/consumable-sound.ts');
const module_ = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: 'commonjs' } }).outputText)(module_, module_.exports);
const { consumableSound } = module_.exports;
for (const item of require('../../../items.json').consumables) {
  const expected = item.type === 'food' ? 'eat' : item.id === 'fairy_in_a_bottle' ? 'use_fairy_in_a_bottle'
    : item.alchemyCategory === 'super_tonics' ? 'super_tonic' : item.alchemyCategory === 'tonics' ? 'use_tonic' : 'potion_drink';
  assert.equal(consumableSound(item.id), expected, item.id);
}
console.log('consumable-sounds: ok');
