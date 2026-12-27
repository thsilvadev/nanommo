const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const CLI = path.join(__dirname, 'cli.js');

function tmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'patch-notes-'));
  const file = path.join(dir, 'patch-notes.json');
  fs.writeFileSync(file, JSON.stringify([{ version: '0.2.45', date: '2026-12-08T00:00:00.000Z', pr: null, notes: null }]));
  return { dir, file };
}

function append(file, ai, version = '0.2.46') {
  return execFileSync('node', [CLI, 'append', '--version', version, '--pr', '9', '--ai', ai, '--file', file], { encoding: 'utf8' });
}

test('append writes notes from a valid AI file', () => {
  const { dir, file } = tmp();
  const ai = path.join(dir, 'ai.json');
  fs.writeFileSync(ai, JSON.stringify({ player_facing: true, title: { pt: 'Novo', en: 'New' }, body: { pt: 'a', en: 'b' } }));
  const out = append(file, ai);
  assert.match(out, /notes=ok/);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data[0].version, '0.2.46');
  assert.equal(data[0].pr, 9);
  assert.equal(data[0].notes.title.pt, 'Novo');
});

test('append with a missing AI file records notes:null and reports failure', () => {
  const { dir, file } = tmp();
  const out = append(file, path.join(dir, 'missing.json'));
  assert.match(out, /notes=failed/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8'))[0].notes, null);
});

test('append twice on the same version keeps a single entry and its date', () => {
  const { dir, file } = tmp();
  append(file, path.join(dir, 'missing.json'));
  const firstDate = JSON.parse(fs.readFileSync(file, 'utf8'))[0].date;
  const ai = path.join(dir, 'ai.json');
  fs.writeFileSync(ai, '{"player_facing":false}');
  assert.match(append(file, ai), /notes=empty/);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data.filter((e) => e.version === '0.2.46').length, 1);
  assert.equal(data[0].date, firstDate);
});

test('a failed re-run keeps the notes that were already published', () => {
  const { dir, file } = tmp();
  const ai = path.join(dir, 'ai.json');
  fs.writeFileSync(ai, JSON.stringify({ player_facing: true, title: { pt: 'Novo', en: 'New' }, body: { pt: 'a', en: 'b' } }));
  append(file, ai);
  fs.writeFileSync(ai, 'Sorry, I hit a limit.');
  assert.match(append(file, ai), /notes=failed/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8'))[0].notes.title.pt, 'Novo');
});

test('version reuses the tag at the merge commit via --at-tags', () => {
  const { file } = tmp();
  const out = execFileSync('node', [CLI, 'version', '--pr', '4', '--labels', '', '--file', file, '--tags', 'v0.2.45,v0.2.46', '--at-tags', 'v0.2.46'], { encoding: 'utf8' });
  assert.match(out, /version=0\.2\.46/);
  assert.match(out, /existing=true/);
});

test('version reuses the PR entry and computes next from the given tags', () => {
  const { file } = tmp();
  const out = execFileSync('node', [CLI, 'version', '--pr', '3', '--labels', 'marco', '--file', file, '--tags', 'v0.2.45,v0.2.44'], { encoding: 'utf8' });
  assert.match(out, /version=0\.3\.0/);
  assert.match(out, /existing=false/);
});

test('append reports first=true only when the version gets its first note', () => {
  const { dir, file } = tmp();
  const ai = path.join(dir, 'ai.json');
  assert.match(append(file, path.join(dir, 'missing.json')), /first=false/);
  fs.writeFileSync(ai, JSON.stringify({ player_facing: true, title: { pt: 'Novo', en: 'New' }, body: { pt: 'a', en: 'b' } }));
  assert.match(append(file, ai), /first=true/);
  assert.match(append(file, ai), /first=false/);
});
