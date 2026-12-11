// Direct-execution Node contract test: `node apps/api/test/passive-skill-icons.test.js`
// Passive skill icons (kind: 'passive' in skill_trees.json, trees and monsterSkills) lose their
// decorative frame and keep only a 2 px black outline; active skill icons stay byte-identical to HEAD.
// Regenerate with `node scripts/passive-skill-icon-frame.mjs`.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const repo = path.join(__dirname, '../../..');
const iconDir = 'apps/frontend/assets/ui/skill-icons';
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const catalog = JSON.parse(fs.readFileSync(path.join(repo, 'skill_trees.json'), 'utf8'));
const passive = new Set();
const walk = node => {
  if (Array.isArray(node)) return node.forEach(walk);
  if (!node || typeof node !== 'object') return;
  if (node.kind === 'passive' && typeof node.id === 'string') passive.add(node.id);
  Object.values(node).forEach(walk);
};
walk(catalog.trees);
walk(catalog.monsterSkills);

const svgIds = fs.readdirSync(path.join(repo, iconDir)).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4));
const passiveWithSvg = svgIds.filter(id => passive.has(id));
const active = svgIds.filter(id => !passive.has(id));
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');

test('catalogue has passive skills with icons', () => {
  assert.ok(passiveWithSvg.length >= 6, `only ${passiveWithSvg.length} passive icons found`);
});

for (const id of passiveWithSvg) {
  test(`${id}: frame removed, 2 px black outline`, () => {
    const svg = fs.readFileSync(path.join(repo, iconDir, `${id}.svg`), 'utf8');
    assert.ok(!/<rect x="10" y="10" width="108" height="108"/.test(svg), 'inner frame rect (128 format) still present');
    assert.ok(!/<rect x="4" y="4" width="28" height="28"[^>]*fill="none"/.test(svg), 'inner frame rect (36 format) still present');
    assert.ok(!svg.includes('M17 19h18'), 'corner tick paths still present');
    const outer = svg.match(/<rect x="(?:3|1)" y="(?:3|1)"[^>]*>/);
    assert.ok(outer, 'outer rect missing');
    assert.match(outer[0], /stroke="#000"/);
    assert.match(outer[0], /stroke-width="2"/);
    assert.match(outer[0], /vector-effect="non-scaling-stroke"/);
    assert.ok(!/#d7c49a|#d7a84f"\s+stroke-width="1\.4"/.test(outer[0]), 'outer rect keeps the gold stroke');
  });
}

for (const id of active) {
  test(`${id}: active icon unchanged from HEAD`, () => {
    const rel = `${iconDir}/${id}.svg`;
    const head = execFileSync('git', ['show', `HEAD:${rel}`], { cwd: repo });
    assert.equal(sha(fs.readFileSync(path.join(repo, rel))), sha(head));
  });
}

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (error) { failed++; console.error(`not ok - ${name}\n  ${error.message}`); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
if (failed) process.exit(1);
