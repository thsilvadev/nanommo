#!/usr/bin/env node
'use strict';

/**
 * Posts one patch note to the Discord #patch-notes channel.
 * Used by .github/workflows/patch-notes.yml; can also be run by hand.
 *
 *   DISCORD_PATCH_NOTES_WEBHOOK=<url> node scripts/release/discord.js --version X.Y.Z [--file <path>]
 *
 * The webhook URL is a secret (whoever has it can post), so it is never printed.
 */

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_FILE = path.join(__dirname, '..', '..', 'patch-notes.json');
const COLOR = 0x9b59b6;
const MAX_TITLE = 256;
const MAX_DESCRIPTION = 4096;
const ATTEMPTS = 3;

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Same title and body the game shows in Portuguese; null when the version has no player-facing note. */
function discordPayload(entry) {
  const title = entry?.notes?.title?.pt;
  const body = entry?.notes?.body?.pt;
  if (!title || !body) return null;
  return {
    embeds: [{
      title: clip(`v${entry.version} · ${title}`, MAX_TITLE),
      description: clip(body, MAX_DESCRIPTION),
      color: COLOR,
      timestamp: entry.date,
    }],
    allowed_mentions: { parse: [] },
  };
}

async function post(url, payload, { fetchFn = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (response.ok) return;
    const retry = response.status === 429 || response.status >= 500;
    if (!retry || attempt >= ATTEMPTS) throw new Error(`Discord answered ${response.status}`);
    const wait = Number(response.headers.get('retry-after')) || attempt * 2;
    await sleep(Math.min(wait, 30) * 1000);
  }
}

async function main(argv) {
  const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const version = option('--version');
  if (!version) throw new Error('--version is required');
  const url = (process.env.DISCORD_PATCH_NOTES_WEBHOOK || '').trim();
  if (!url) throw new Error('DISCORD_PATCH_NOTES_WEBHOOK is not set');
  if (!URL.canParse(url)) throw new Error('DISCORD_PATCH_NOTES_WEBHOOK is not a valid URL');
  const entries = JSON.parse(fs.readFileSync(option('--file') || DEFAULT_FILE, 'utf8'));
  const payload = discordPayload(entries.find((entry) => entry.version === version));
  if (!payload) throw new Error(`v${version} has no player-facing note`);
  await post(url, payload);
  process.stdout.write(`Posted v${version} to Discord.\n`);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  });
}

module.exports = { discordPayload, post };
