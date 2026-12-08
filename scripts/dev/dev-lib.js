'use strict';

/** Pure helpers for `pnpm dev:local` (scripts/dev/dev-local.js). */

const FLAGS = { '--reset': 'reset', '--refresh-schema': 'refreshSchema' };

function parseFlags(argv) {
  const flags = { reset: false, refreshSchema: false };
  for (const arg of argv) {
    if (!FLAGS[arg]) throw new Error(`Unknown flag "${arg}". Use --reset and/or --refresh-schema.`);
    flags[FLAGS[arg]] = true;
  }
  return flags;
}

function parseEnvFile(text) {
  const env = {};
  for (const line of String(text).split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[match[1]] = value;
  }
  return env;
}

function assertLocalDb(env) {
  const host = env && env.DB_HOST;
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`Refusing to touch the database: DB_HOST is "${host ?? ''}", not localhost.`);
  }
}

const PASSWORD = 'dev12345';
const SEED_ACCOUNTS = [
  { email: 'gm@dev.test', password: PASSWORD, name: 'GameMaster', role: 'gm', sex: 'male' },
  { email: 'p1@dev.test', password: PASSWORD, name: 'Player1', role: 'player', sex: 'female' },
  { email: 'p2@dev.test', password: PASSWORD, name: 'Player2', role: 'player', sex: 'male' },
  { email: 'p3@dev.test', password: PASSWORD, name: 'Player3', role: 'player', sex: 'female' },
  { email: 'p4@dev.test', password: PASSWORD, name: 'Player4', role: 'player', sex: 'male' },
];

/** Ports (from `ports`) that something on this machine is already listening on. */
async function busyPorts(ports) {
  const net = require('node:net');
  const busy = [];
  for (const port of ports) {
    const inUse = await new Promise((resolve) => {
      const socket = net.connect({ port, host: '127.0.0.1' });
      socket.once('connect', () => { socket.destroy(); resolve(true); });
      socket.once('error', () => resolve(false));
    });
    if (inUse) busy.push(port);
  }
  return busy;
}

module.exports = { parseFlags, parseEnvFile, assertLocalDb, SEED_ACCOUNTS, busyPorts };
