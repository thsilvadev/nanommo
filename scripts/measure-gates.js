#!/usr/bin/env node
// Does each dangerous passage stop the lower level and let the right one through? Hunts it solo and prints deaths and potions per hour.
//   node scripts/measure-gates.js [--detail]      (needs `pnpm --filter @nanommo/shared build`)
// Same player as measure-progression.js, statuses carried between fights. "with": an Antidote on the first poison; "without": none.
// A verdict is judged "with". WEAPONS=dagger,rod narrows it. Under 2 minutes, one process per core.
// "close": the error bar crosses the limit; SEEDS=16 HOURS=4 (about 5 minutes) settles it.
const os = require('node:os');
const path = require('node:path');
const { fork } = require('node:child_process');
const { hunt, measure, maps, BUILDS } = require('./measure-progression');

const JUDGED = ['dagger', 'sword', 'greatsword', 'bow'];
// [map, level, rule on deaths/h, how many of the four weapons must meet it]
const GATES = [
  // The medium potion of level 13 ends the deaths of these four: from there to 18 the passage costs gold.
  ['gods_bridge', 12, '>=', 4, 4], ['gods_bridge', 18, '<=', 1, 4],
  ['wastelands_0', 12, '>=', 8, 4], ['wastelands_0', 18, '<=', 1, 4],
  ['ipora_beach_0', 12, '>=', 4, 3], ['ipora_beach_0', 21, '<=', 1, 4],
  ['kwaioua_forest_0', 17, '>=', 4, 3], ['kwaioua_forest_0', 20, '<=', 2, 4],
  ['kwaioua_forest_2', 17, '>=', 4, 2], ['kwaioua_forest_2', 20, '<=', 2, 4],
  ['caete_4', 30], ['ipora_beach_3', 30],
];
const MIN_EXTRA_POTIONS = 1.3; // Iporá Beach 3 against Caetê 4
const LEVELS = [...new Set(GATES.map(([, level]) => level))];
const SEEDS = Number(process.env.SEEDS || 8), HOURS = Number(process.env.HOURS || 2);

if (process.argv[2] === '--mastery') {
  const reached = {};
  measure(process.argv[3], '', { until: Math.max(...LEVELS), onLevel: (level, mastery) => { if (LEVELS.includes(level)) reached[level] = { ...mastery }; } });
  process.send(reached); process.disconnect();
} else if (process.argv[2] === '--hunt') {
  const { weapon, mapId, level, mastery, antidote } = JSON.parse(process.argv[3]);
  const runs = Array.from({ length: SEEDS }, (_, n) => hunt(weapon, level, HOURS, mastery, `gate:${mapId}:${level}:${n}`, { map: maps[`map_${mapId}`], antidote, carry: true }));
  const mean = (key) => runs.reduce((sum, run) => sum + run[key], 0) / SEEDS;
  const spread = Math.sqrt(runs.reduce((sum, run) => sum + (run.deaths - mean('deaths')) ** 2, 0) / (SEEDS - 1 || 1) / SEEDS);
  process.send({ deaths: mean('deaths'), error: 2 * spread, potions: mean('potions'), antidotes: mean('antidotes'), escapes: mean('escapes'), fights: mean('fights'), xp: mean('xp') });
  process.disconnect();
} else main().catch((error) => { console.error(error); process.exit(1); });

function child(...args) {
  return new Promise((resolve, reject) => {
    const proc = fork(__filename, args);
    proc.on('message', resolve); proc.on('exit', (code) => code && reject(new Error(`${args.join(' ')} failed`)));
  });
}

async function main() {
  const weapons = process.env.WEAPONS ? process.env.WEAPONS.split(',') : JUDGED;
  for (const weapon of weapons) if (!BUILDS[weapon]) throw new Error(`Unknown weapon "${weapon}"`);
  const mastery = Object.fromEntries(await Promise.all(weapons.map(async (weapon) => [weapon, await child('--mastery', weapon)])));
  const jobs = GATES.flatMap(([mapId, level]) => weapons.flatMap((weapon) => [true, false].map((antidote) => ({ mapId, level, weapon, antidote }))));
  const results = {};
  const key = (mapId, level, weapon, antidote) => [mapId, level, weapon, antidote].join();
  const queue = [...jobs];
  await Promise.all(Array.from({ length: Math.max(1, os.cpus().length - 2) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) results[key(job.mapId, job.level, job.weapon, job.antidote)] = await child('--hunt', JSON.stringify({ ...job, mastery: mastery[job.weapon][job.level] }));
  }));

  const verdict = (rows, rule, limit, need) => {
    const met = (shift) => rows.filter(({ deaths, error }) => (rule === '>=' ? deaths + shift * error >= limit : deaths + shift * error <= limit)).length;
    const passes = (shift) => met(shift) >= Math.min(need, rows.length);
    return `${passes(0) ? 'ok' : 'MISS'} ${met(0)}/${rows.length}${passes(-1) === passes(1) ? '' : ' close'}`;
  };
  console.log('Deaths per hour, with / without the Antidote');
  console.table(Object.fromEntries(GATES.map(([mapId, level, rule, limit, need]) => {
    const cell = (weapon) => [true, false].map((antidote) => results[key(mapId, level, weapon, antidote)].deaths.toFixed(2)).join(' / ');
    const judged = (antidote) => rule ? verdict(weapons.map((weapon) => results[key(mapId, level, weapon, antidote)]), rule, limit, need) : '-';
    return [`${mapId} L${level}`, { target: rule ? `${rule} ${limit} for ${need}` : '-', ...Object.fromEntries(weapons.map((weapon) => [weapon, cell(weapon)])), with: judged(true), without: judged(false) }];
  })));
  console.log('Potions per hour at 30, with / without the Antidote (Iporá Beach 3 must cost at least 30% more)');
  console.table(Object.fromEntries(weapons.map((weapon) => {
    const [four, five] = ['caete_4', 'ipora_beach_3'].map((mapId) => [true, false].map((antidote) => results[key(mapId, 30, weapon, antidote)].potions));
    const extra = five.map((value, index) => value / four[index]);
    return [weapon, { 'Caetê 4': four.map(Math.round).join(' / '), 'Iporá Beach 3': five.map(Math.round).join(' / '), extra: extra.map((value) => `${Math.round((value - 1) * 100)}%`).join(' / '), verdict: extra[0] >= MIN_EXTRA_POTIONS ? 'ok' : 'MISS' }];
  })));
  if (process.argv.includes('--detail')) {
    console.table(jobs.map((job) => {
      const row = results[key(job.mapId, job.level, job.weapon, job.antidote)];
      return { map: job.mapId, level: job.level, weapon: job.weapon, antidote: job.antidote, deaths: row.deaths.toFixed(2), '±2se': row.error.toFixed(2), 'potions/h': Math.round(row.potions), 'antidotes/h': row.antidotes.toFixed(1), 'escapes/h': row.escapes.toFixed(1), 'fights/h': Math.round(row.fights), 'XP/h': Math.round(row.xp) };
    }));
  }
}
