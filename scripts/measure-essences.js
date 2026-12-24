#!/usr/bin/env node
// What the monster essences are worth, on the real battle engine and current catalogues.
//   node scripts/measure-essences.js [each] [sets] [passages] [duels]      (needs `pnpm --filter @nanommo/shared build`; duels also the API build)
// each: every essence alone, level 45, Kwaiouá 7. sets: the full sets below against none. passages: the best T2 sets at 18.
// duels: tournament mirror matches, a set against none. Same player as measure-progression.js, statuses carried between fights.
// No section named: sets, passages, duels. WEAPONS=staff,rod narrows it; SEEDS=16 HOURS=8 narrows the error (± is two standard errors).
const path = require('node:path');
const { fork } = require('node:child_process');
const m = require('./measure-progression');
const { shared: s, items, maps, monsters } = m;
const SEEDS = Number(process.env.SEEDS || 8), HOURS = Number(process.env.HOURS || 6), DUELS = Number(process.env.DUELS || 300);
const WEAPONS = (process.env.WEAPONS || 'dagger,bow,greatsword,sword,rod,staff').split(',');

// Mastery reached at 18 and at 45, from measure-progression.js.
const MASTERY = { 18: 8, 45: 16 };
const masteryOf = (weapon, level) => Object.fromEntries([weapon.split(':')[0], m.BUILDS[weapon.split(':')[0]].off].filter(Boolean).map((id) => [id, s.MASTERY_LEVEL_XP_THRESHOLDS[MASTERY[level]]]));
const id = (monster) => `essence_${monster}`;
/** The best hunting set of each build, five pieces. Two-handed weapons hold two; two daggers one each. */
const SETS = {
  dagger: ['sacredforestguardian', 'mudflatcrocodile', 'needlebackstalker', 'ridgebreaker', 'fieldbat'],
  sword: ['sacredforestguardian', 'venomviper', 'needlebackstalker', 'aramaianwarden', 'fieldbat'],
  greatsword: ['sacredforestguardian', 'direwolf', 'needlebackstalker', 'aramaianwarden', 'fieldbat'],
  bow: ['sacredforestguardian', 'direwolf', 'needlebackstalker', 'aramaianwarden', 'giantmantis'],
  rod: ['unicorn', 'wraith', 'needlebackstalker', 'aramaianwarden', 'giantmantis'],
  staff: ['unicorn', 'flamingtreant', 'slime', 'aramaianwarden', 'mudcrawler'],
  'staff + Ranger': ['unicorn', 'flamingtreant', 'kwaiouaranger', 'aramaianwarden', 'mudcrawler'],
};
const WANTED = { dagger: [15, 30], bow: [15, 30], greatsword: [15, 30], sword: [15, 30], rod: [0, 45], staff: [5, Infinity] };
const fits = (weapon, essence) => { const { off } = m.BUILDS[weapon], { slot } = essence.essence; return !['shield', 'rune'].includes(slot) || off === slot; };

/** `spear`: Opening Spear numbers to try before they are in the catalogue, e.g. { damageMultiplier: 2.5, stacks: 1 }. */
const withSpear = (snapshot, spear) => { if (spear && snapshot.essence) snapshot.essence = { ...snapshot.essence, reactions: snapshot.essence.reactions.map((row) => (row.trigger === 'opening' ? { ...row, ...spear } : row)) }; };
function runHunt({ weapon, level, map, essences, spear }) {
  const tweak = (snapshot) => withSpear(snapshot, spear);
  const xpLost = 0.02 * require('../char_xp_curve.json').find((row) => row.level === level).xpToNext;
  const rows = Array.from({ length: SEEDS }, (_, index) => {
    const n = { lifesteal: 0, lifestealOver: 0, poisonDamage: 0, reflected: 0 };
    const rate = m.hunt(weapon, level, HOURS, masteryOf(weapon, level), `essence:${level}:${map}:${index}`, { map: maps[`map_${map}`], carry: true, antidote: true, essences, tweak });
    return { ...rate, ...n, net: rate.xp - rate.deaths * xpLost };
  });
  const mean = (key) => rows.reduce((sum, row) => sum + row[key], 0) / SEEDS;
  const error = (key) => 2 * Math.sqrt(rows.reduce((sum, row) => sum + (row[key] - mean(key)) ** 2, 0) / Math.max(1, SEEDS - 1) / SEEDS);
  return Object.fromEntries(['xp', 'net', 'deaths', 'potions'].map((key) => [key, { mean: mean(key), error: error(key) }]));
}

/** A tournament mirror match (the real loadout code: same Mastery, same rolled attributes), alternating sides and ids (a tie goes by id). */
function runDuels({ weapon, essences, spear }) {
  const loadout = require('../apps/api/dist/apps/api/src/modules/tournament/tournament-loadout');
  const trees = require('../skill_trees.json'), statuses = require('../status_effects.json').statusEffects;
  const data = { getItems: () => require('../items.json'), getItemById: (key) => items[key], getSkillsForWeapon: (type) => trees.trees[type] ?? [], getSkillTrees: () => trees, getStatusEffects: () => statuses };
  const { off } = m.BUILDS[weapon], kind = m.BUILDS[weapon].caster ? 'magic' : 'phys';
  const gear = [['mainHand', `equip_${weapon}_t3`], ...(off ? [['offHand', `equip_${off}_t3`]] : []), ['head', `equip_head_${kind}_t3`], ['body', `equip_body_${kind}_t3`], ['shoes', 'equip_shoes_fire_t3']];
  const ranks = m.snapshotFor(weapon, 45, masteryOf(weapon, 45)).skills;
  const mastery = [...new Set([weapon, off].filter(Boolean))].map((category) => ({ category, level: MASTERY[45], ranks: Object.fromEntries(Object.entries(ranks).filter(([skill]) => trees.trees[category].some((row) => row.id === skill))) }));
  const line = (skillId, conditions) => ({ conditions, action: { id: 'use_skill', params: { skillId } }, enabled: true });
  const near = [{ id: 'foe_nearest' }], lines = {
    essence_sting: line('essence_sting', [{ id: 'self_missing_status', params: { status: 'tip_of_pain' } }]), essence_enraged_strike: line('essence_enraged_strike', near),
    essence_ground_slam: line('essence_ground_slam', [{ id: 'foe_in_range', params: { value: 0 } }]), essence_moonhush: line('essence_moonhush', near),
    essence_magic_reflection: line('essence_magic_reflection', [{ id: 'always' }]), ice_bolt: line('ice_bolt', near),
    essence_regenerate: line('essence_regenerate', [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 50 } }]) };
  const actor = (name, worn, seed) => {
    const fighter = { id: name, name, kind: 'player', team: name, level: 45, locked: true, courtesy: loadout.DEFAULT_COURTESY, mastery,
      gear: gear.map(([slot, itemId], index) => ({ id: `${name}${index}`, slot, itemId, instanceData: index === 0 ? { essences: worn } : {} })) };
    const page = loadout.defaultTournamentGambits(weapon, Object.assign({}, ...mastery.map((row) => row.ranks)));
    const granted = worn.map((key) => items[key].essence.skill?.id).filter((key) => lines[key]).map((key) => lines[key]);
    fighter.gambits = [...page.slice(0, 2), ...granted, ...page.slice(2)].map((row, index) => ({ ...row, priority: index + 1 }));
    const built = loadout.tournamentActor(data, fighter, seed);
    withSpear(built.snapshot, spear);
    return built;
  };
  let wins = 0, draws = 0, seconds = 0;
  for (let index = 0; index < DUELS; index++) {
    const [set, none] = index % 4 < 2 ? ['x', 'y'] : ['y', 'x'];
    const pair = [actor(set, essences, `duel:${index}`), actor(none, [], `duel:${index}`)];
    if (index % 2) pair.reverse();
    const actors = s.placeBattleActors(pair.map((row, side) => ({ ...row, team: side ? 'b' : 'a', orderIndex: 0 })));
    const result = s.simulateBattleV2({ version: 2, tournamentRulesVersion: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
      seed: `duel:${index}`, tickDurationMs: 500, maxTicks: 2400, actors, definitions: { items: Object.fromEntries(Object.keys(pair[0].inventory).map((key) => [key, items[key]])), statuses: Object.fromEntries(statuses.map((row) => [row.id, row])) } });
    const last = result.events.at(-1).actorStates;
    const alive = (name) => last[name].hp > 0;
    if (alive(set) === alive(none)) draws++; else wins += alive(set);
    seconds += result.events.at(-1).tick / 2;
  }
  return { wins, draws, duels: DUELS, seconds: seconds / DUELS };
}

const KWAIOUA = { level: 45, map: 'kwaioua_forest_7' };
const setsOf = () => Object.keys(SETS).filter((name) => WEAPONS.includes(name.split(' ')[0])).map((name) => [name, name.split(' ')[0], SETS[name].map(id)]);
const share = (a, b) => `${a >= b ? '+' : ''}${(100 * (a / b - 1)).toFixed(1)}%`;
const cell = ({ mean, error }) => `${mean >= 100 ? Math.round(mean) : mean.toFixed(2)} ±${error >= 100 ? Math.round(error) : error.toFixed(2)}`;
const SECTIONS = {
  each: async (run) => {
    const jobs = WEAPONS.flatMap((weapon) => [null, ...Object.values(items).filter((item) => item.type === 'essence' && fits(weapon, item))].map((item) => ({ kind: 'hunt', weapon, ...KWAIOUA, essences: item ? [item.id] : [], name: item?.id.slice(8) ?? 'none', slot: item?.essence.slot })));
    const results = await Promise.all(jobs.map(run));
    for (const weapon of WEAPONS) {
      const rows = jobs.map((job, index) => ({ ...job, ...results[index] })).filter((row) => row.weapon === weapon), none = rows[0];
      console.log(`\n${weapon}, each essence alone, level 45, Kwaiouá 7`);
      console.table(Object.fromEntries([none, ...rows.slice(1).sort((a, b) => b.net.mean - a.net.mean)].map((row) => [row.name, { slot: row.slot ?? '', 'xp/h': cell(row.xp), 'xp/h less deaths': share(row.net.mean, none.net.mean), 'deaths/h': cell(row.deaths), 'potions/h': cell(row.potions) }])));
    }
  },
  sets: async (run) => {
    const rows = await Promise.all(setsOf().map(async ([name, weapon, essences]) => {
      const [none, set, noSpear] = await Promise.all([[], essences, essences.filter((key) => key !== id('sacredforestguardian'))].map((worn) => run({ kind: 'hunt', weapon, ...KWAIOUA, essences: worn })));
      const [low, high] = WANTED[weapon], gain = 100 * (set.xp.mean / none.xp.mean - 1);
      return [name, { none: cell(none.xp), set: cell(set.xp), gain: share(set.xp.mean, none.xp.mean), 'less deaths': share(set.net.mean, none.net.mean), 'without Spear': share(noSpear.xp.mean, none.xp.mean), deaths: `${none.deaths.mean.toFixed(1)} -> ${set.deaths.mean.toFixed(1)}`, potions: share(set.potions.mean, none.potions.mean), wanted: gain < low ? 'below' : gain > high ? 'ABOVE' : 'ok' }];
    }));
    console.log('\nFull sets against none, level 45, Kwaiouá 7 (XP per hour)'); console.table(Object.fromEntries(rows));
  },
  passages: async (run) => {
    const rows = await Promise.all(setsOf().filter(([name]) => !name.includes(' ')).map(async ([name, weapon, essences]) => {
      const at = (map, worn) => run({ kind: 'hunt', weapon, level: 18, map, essences: worn });
      const [waste, k0, k2, k0none, k2none] = await Promise.all([at('wastelands_0', essences), at('kwaioua_forest_0', essences), at('kwaioua_forest_2', essences), at('kwaioua_forest_0', []), at('kwaioua_forest_2', [])]);
      const verdict = (gate) => (gate.deaths.mean >= 4 ? 'kills' : gate.potions.mean >= 1.2 * waste.potions.mean ? 'dear' : 'OPEN');
      return [name, { 'K0 deaths, none': cell(k0none.deaths), 'K0 deaths, set': cell(k0.deaths), 'K0 potions': share(k0.potions.mean, waste.potions.mean), K0: verdict(k0), 'K2 deaths, none': cell(k2none.deaths), 'K2 deaths, set': cell(k2.deaths), 'K2 potions': share(k2.potions.mean, waste.potions.mean), K2: verdict(k2) }];
    }));
    console.log('\nLevel 18, T2, full set. A passage must kill (4 deaths/h) or cost 20% more potions than Wastelands 0'); console.table(Object.fromEntries(rows));
  },
  duels: async (run) => {
    const rows = await Promise.all(setsOf().map(async ([name, weapon, essences]) => { const row = await run({ kind: 'duel', weapon, essences }); const decided = row.duels - row.draws; const won = row.wins / decided;
      return [name, { 'set wins': `${(100 * won).toFixed(0)}% ±${(200 * Math.sqrt(won * (1 - won) / decided)).toFixed(0)}`, draws: row.draws, seconds: row.seconds.toFixed(0), wanted: won < 0.8 ? 'ok' : 'ABOVE 80%' }]; }));
    console.log(`\nTournament mirror matches, full set against none, ${DUELS} each`); console.table(Object.fromEntries(rows));
  },
};

if (process.argv[2] === '--child') process.on('message', (job) => process.send(job.kind === 'duel' ? runDuels(job) : runHunt(job)));
else if (require.main !== module) module.exports = { SETS, runHunt, runDuels };
else main().catch((error) => { console.error(error); process.exit(1); });

async function main() {
  const names = process.argv.length > 2 ? process.argv.slice(2) : ['sets', 'passages', 'duels'];
  for (const name of names) if (!SECTIONS[name]) throw new Error(`Unknown section "${name}". Use: ${Object.keys(SECTIONS).join(', ')}`);
  const queue = [], idle = [];
  const children = Array.from({ length: 8 }, () => { const child = fork(path.resolve(__filename), ['--child']); child.on('exit', (code) => { if (code) { console.error('A measuring process failed'); process.exit(1); } }); idle.push(child); return child; });
  const pump = () => { while (queue.length && idle.length) { const child = idle.pop(), { job, resolve } = queue.shift(); child.once('message', (result) => { idle.push(child); resolve(result); pump(); }); child.send(job); } };
  const run = (job) => new Promise((resolve) => { queue.push({ job, resolve }); pump(); });
  for (const name of names) await SECTIONS[name](run);
  children.forEach((child) => child.disconnect());
}
