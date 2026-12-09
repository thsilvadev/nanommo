#!/usr/bin/env node
'use strict';

/**
 * `pnpm dev:local [--reset] [--refresh-schema]` — the whole game on this machine.
 * See docs/local-dev.md and docs/superpowers/specs/2026-12-08-local-dev-environment-design.md.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const { parseFlags, parseEnvFile, assertLocalDb, busyPorts } = require('./dev-lib');

const ROOT = path.resolve(__dirname, '../..');
const ENV_FILE = path.join(ROOT, '.env.development');
const COMPOSE = ['compose', '-f', path.join(ROOT, 'docker-compose.dev.yml')];
const SCHEMA = path.join(ROOT, 'apps/api/src/database/dev-schema.sql');
const API_URL = 'http://localhost:3000';

const step = (msg) => console.log(`\n\x1b[36m▶ ${msg}\x1b[0m`);

function run(cmd, args, env, extra = {}) {
  const result = spawnSync(cmd, args, { cwd: ROOT, env, stdio: 'inherit', ...extra });
  if (result.status !== 0) throw new Error(`"${cmd} ${args.join(' ')}" failed (exit ${result.status})`);
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const devEnv = parseEnvFile(fs.readFileSync(ENV_FILE, 'utf8'));
  assertLocalDb(devEnv);
  // Another API on :3000 (maybe on the real .env) would answer our readiness check and receive the seed.
  const busy = await busyPorts([3000, 4200]);
  if (busy.length) throw new Error(`Port(s) ${busy.join(', ')} already in use. Stop the other API/frontend first.`);
  // Process env wins over every .env reader; NANOMMO_ENV_FILE keeps the real .env out.
  const env = { ...process.env, ...devEnv, NANOMMO_ENV_FILE: ENV_FILE };
  const psqlArgs = [...COMPOSE, 'exec', '-T', 'db', 'psql', '-U', devEnv.DB_USER, '-d', devEnv.DB_NAME, '-v', 'ON_ERROR_STOP=1'];
  const psql = (sql) => execFileSync('docker', [...psqlArgs, '-qtAc', sql], { cwd: ROOT, encoding: 'utf8' }).trim();

  step('Starting Postgres (:5434) and Redis (:6380)');
  run('docker', [...COMPOSE, 'up', '-d', '--wait'], env);

  if (flags.refreshSchema || !fs.existsSync(SCHEMA)) {
    step('Fetching the production schema snapshot (structure only, read-only)');
    try {
      run('bash', [path.join(ROOT, 'scripts/dev/fetch-prod-schema.sh')], env);
    } catch (error) {
      if (!fs.existsSync(SCHEMA)) {
        throw new Error(`${error.message}\nCould not fetch the schema over SSH. Check \`ssh idlelords\`, then run scripts/dev/fetch-prod-schema.sh.`);
      }
      console.warn('Refresh failed; keeping the existing snapshot.');
    }
  }

  if (flags.reset || psql("SELECT to_regclass('public.users') IS NOT NULL") !== 't') {
    step(flags.reset ? 'Resetting the local database' : 'Creating the local database from the snapshot');
    assertLocalDb(devEnv);
    psql('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    // -1: one transaction, so an interrupted restore leaves an empty schema that the next run restores again.
    run('docker', psqlArgs.concat(['-q', '-1']), env, { stdio: [fs.openSync(SCHEMA, 'r'), 'ignore', 'inherit'] });
    run('docker', [...COMPOSE, 'exec', '-T', 'redis', 'redis-cli', 'FLUSHALL'], env, { stdio: 'ignore' });
  }

  step('Building @nanommo/shared');
  run('pnpm', ['--filter', '@nanommo/shared', 'build'], env);

  step('Applying migrations newer than the snapshot');
  run('pnpm', ['--filter', '@nanommo/api', 'db:migrate'], { ...env, BATTLE_QUEUE_MAINTENANCE_ONLY: 'true', CONFIRM_QUEUE_CONSUMERS_STOPPED: '1' });

  step('Starting API (:3000) and frontend (:4200) — Ctrl+C stops both');
  const children = [
    launch('api', ['--filter', '@nanommo/api', 'dev'], env),
    launch('web', ['--filter', '@nanommo/frontend', 'start'], env),
  ];
  const stop = () => {
    for (const child of children) {
      try { process.kill(-child.pid, 'SIGINT'); } catch { /* already gone */ }
    }
    setTimeout(() => process.exit(0), 1500);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  waitForApi(180_000)
    .then(async () => {
      // Idempotent: creates missing accounts and repairs half-created ones; no HTTP when all are complete.
      step('Checking seed accounts');
      const { seed } = require('./seed');
      await seed({ apiUrl: API_URL, psql });
      console.log('\n\x1b[32m✔ Ready: http://localhost:4200 — gm@dev.test / dev12345 (p1..p4@dev.test too)\x1b[0m');
    })
    .catch((error) => console.error(`\x1b[31m[seed] ${error.message}\x1b[0m`));
}

function launch(name, args, env) {
  const child = spawn('pnpm', args, { cwd: ROOT, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = name === 'api' ? '\x1b[35m[api]\x1b[0m ' : '\x1b[33m[web]\x1b[0m ';
  for (const stream of [child.stdout, child.stderr]) {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) process.stdout.write(prefix + line + '\n');
    });
  }
  child.on('exit', (code) => console.log(`${prefix}exited (${code})`));
  return child;
}

async function waitForApi(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(API_URL + '/');
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  throw new Error(`API did not answer on ${API_URL} within ${timeoutMs / 1000}s`);
}

main().catch((error) => {
  console.error(`\n\x1b[31m✖ ${error.message}\x1b[0m`);
  process.exit(1);
});
