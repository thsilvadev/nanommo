#!/usr/bin/env node
'use strict';

/**
 * Patch-notes release CLI, used by .github/workflows/patch-notes.yml.
 *
 *   node scripts/release/cli.js version --pr <n> --labels <csv> [--sha <merge sha>] [--tags <csv>] [--at-tags <csv>] [--file <path>]
 *     → prints `version=X.Y.Z` and `existing=true|false` (GITHUB_OUTPUT format)
 *   node scripts/release/cli.js append --version X.Y.Z --pr <n> --ai <path> [--file <path>]
 *     → upserts the entry in patch-notes.json, prints `notes=ok|empty|failed` and
 *       `first=true|false` (true when this version gets its first player-facing note)
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { resolveVersion, parseAiOutput, upsertEntry } = require('./release-lib');

const DEFAULT_FILE = path.join(__dirname, '..', '..', 'patch-notes.json');

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1] ?? '';
  }
  return out;
}

function csv(value) {
  return String(value || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function readEntries(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
}

function gitTags(pointsAt) {
  const extra = pointsAt ? ['--points-at', pointsAt] : [];
  return execFileSync('git', ['tag', '--list', ...extra, 'v*'], { encoding: 'utf8' }).split('\n');
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  const opts = args(rest);
  const file = opts.file || DEFAULT_FILE;
  const pr = opts.pr ? Number(opts.pr) : null;

  if (command === 'version') {
    const tags = opts.tags !== undefined ? csv(opts.tags) : gitTags();
    const tagsAtCommit = opts['at-tags'] !== undefined ? csv(opts['at-tags']) : opts.sha ? gitTags(opts.sha) : [];
    const { version, existing } = resolveVersion({ tags, tagsAtCommit, labels: csv(opts.labels), entries: readEntries(file), pr });
    process.stdout.write(`version=${version}\nexisting=${existing}\n`);
    return;
  }

  if (command === 'append') {
    if (!opts.version) throw new Error('append requires --version');
    const text = opts.ai && fs.existsSync(opts.ai) ? fs.readFileSync(opts.ai, 'utf8') : null;
    const { ok, notes } = parseAiOutput(text);
    const entries = readEntries(file);
    const previous = entries.find((e) => e.version === opts.version);
    // A failed AI run never erases a note that was already published.
    const kept = ok ? notes : previous?.notes ?? null;
    const entry = { version: opts.version, date: previous?.date ?? new Date().toISOString(), pr, notes: kept };
    fs.writeFileSync(file, JSON.stringify(upsertEntry(entries, entry), null, 2) + '\n');
    process.stdout.write(`notes=${!ok ? 'failed' : notes ? 'ok' : 'empty'}\n`);
    process.stdout.write(`first=${Boolean(kept && !previous?.notes)}\n`);
    return;
  }

  throw new Error(`Unknown command "${command}". Use "version" or "append".`);
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}
