#!/usr/bin/env node
// What the monster essences are worth, on the real battle engine and current catalogues.
//   node scripts/measure-essences.js [each] [sets] [passages] [duels] [classes] [null]      (needs `pnpm --filter @nanommo/shared build`; duels also the API build)
// each: every essence alone, level 45, Kwaiouá 7. sets: the full sets below against none. passages: the best T2 sets at 18.
// duels: tournament mirror matches, a set against none. Same player as measure-progression.js, statuses carried between fights.
// classes: every class against every other in the Tournament, Mastery of level 45 (MASTERY20=1: 20). null: what Null Rune is worth against magic.
// No section named: sets, passages, duels. WEAPONS=staff,rod narrows it; SEEDS=16 HOURS=8 narrows the error (± is two standard errors).
const path = require('node:path');
const { fork } = require('node:child_process');
const m = require('./measure-progression');
const { shared: s, items, maps, monsters } = m;
const SEEDS = Number(process.env.SEEDS || 8), HOURS = Number(process.env.HOURS || 6), DUELS = Number(process.env.DUELS || 300);
const WEAPONS = (process.env.WEAPONS || 'dagger,bow,greatsword,sword,rod,staff').split(',');

// Mastery assumed at 18 and at 45.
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

/** `spear`: Opening Spear numbers to try before they are in the catalogue, e.g. { stacks: 1 }. */
const withSpear = (snapshot, spear) => { if (spear && snapshot.essence) snapshot.essence = { ...snapshot.essence, reactions: snapshot.essence.reactions.map((row) => (row.trigger === 'opening' ? { ...row, ...spear } : row)) }; };
function runHunt({ weapon, level, map, essences, spear }) {
  const tweak = (snapshot) => withSpear(snapshot, spear);
  const xpLost = 0.02 * require('../char_xp_curve.json').find((row) => row.level === level).xpToNext;
  const rows = Array.from({ length: SEEDS }, (_, index) => {
    const rate = m.hunt(weapon, level, HOURS, masteryOf(weapon, level), `essence:${level}:${map}:${index}`, { map: maps[`map_${map}`], carry: true, antidote: true, essences, tweak });
    return { ...rate, net: rate.xp - rate.deaths * xpLost };
  });
  const mean = (key) => rows.reduce((sum, row) => sum + row[key], 0) / SEEDS;
  const error = (key) => 2 * Math.sqrt(rows.reduce((sum, row) => sum + (row[key] - mean(key)) ** 2, 0) / Math.max(1, SEEDS - 1) / SEEDS);
  return Object.fromEntries(['xp', 'net', 'deaths', 'potions'].map((key) => [key, { mean: mean(key), error: error(key) }]));
}

/** The real loadout code of the Tournament, on the catalogues of the repository. */
const tournament = () => {
  const trees = require('../skill_trees.json'), statuses = require('../status_effects.json').statusEffects;
  const data = { getItems: () => require('../items.json'), getItemById: (key) => items[key], getSkillsForWeapon: (type) => trees.trees[type] ?? [], getSkillTrees: () => trees, getStatusEffects: () => statuses };
  return { loadout: require('../apps/api/dist/apps/api/src/modules/tournament/tournament-loadout'), data, trees, statuses };
};
/** T3 in every slot, the essences in the first piece. */
const tournamentGear = (weapon, off, kind, name, worn) => [['mainHand', `equip_${weapon}_t3`], ...(off ? [['offHand', `equip_${off}_t3`]] : []), ['head', `equip_head_${kind}_t3`], ['body', `equip_body_${kind}_t3`], ['shoes', 'equip_shoes_fire_t3']]
  .map(([slot, itemId], index) => ({ id: `${name}${index}`, slot, itemId, instanceData: index === 0 ? { essences: worn } : {} }));
/** Two actors in the ring: the loser is whoever fell; two falling or two standing is a draw. */
function fightDuel(pair, seed, statuses) {
  const actors = s.placeBattleActors(pair.map((row, side) => ({ ...row, team: side ? 'b' : 'a', orderIndex: 0 })));
  const result = s.simulateBattleV2({ version: 2, tournamentRulesVersion: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
    seed, tickDurationMs: 500, maxTicks: 2400, actors, definitions: { items: Object.fromEntries(pair.flatMap((row) => Object.keys(row.inventory)).map((key) => [key, items[key]])), statuses: Object.fromEntries(statuses.map((row) => [row.id, row])) } });
  const last = result.events.at(-1).actorStates;
  return { alive: (name) => last[name].hp > 0, seconds: result.events.at(-1).tick / 2, events: result.events };
}
/** A mirror match: same Mastery, same rolled attributes, alternating sides and ids (a tie goes by id). */
function runDuels({ weapon, essences, spear }) {
  const { loadout, data, trees, statuses } = tournament();
  const { off } = m.BUILDS[weapon], kind = m.BUILDS[weapon].caster ? 'magic' : 'phys';
  const ranks = m.snapshotFor(weapon, 45, masteryOf(weapon, 45)).skills;
  const mastery = [...new Set([weapon, off].filter(Boolean))].map((category) => ({ category, level: MASTERY[45], ranks: Object.fromEntries(Object.entries(ranks).filter(([skill]) => trees.trees[category].some((row) => row.id === skill))) }));
  const line = (skillId, conditions) => ({ conditions, action: { id: 'use_skill', params: { skillId } }, enabled: true });
  const near = [{ id: 'foe_nearest' }], lines = {
    essence_sting: line('essence_sting', [{ id: 'self_missing_status', params: { status: 'tip_of_pain' } }]), essence_enraged_strike: line('essence_enraged_strike', near),
    essence_ground_slam: line('essence_ground_slam', [{ id: 'foe_in_range', params: { value: 0 } }]), essence_moonhush: line('essence_moonhush', near),
    essence_magic_reflection: line('essence_magic_reflection', [{ id: 'always' }]), ice_bolt: line('ice_bolt', near),
    essence_regenerate: line('essence_regenerate', [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 50 } }]) };
  const actor = (name, worn, seed) => {
    const fighter = { id: name, name, kind: 'player', team: name, level: 45, locked: true, courtesy: loadout.DEFAULT_COURTESY, mastery, gear: tournamentGear(weapon, off, kind, name, worn) };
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
    const duel = fightDuel(pair, `duel:${index}`, statuses);
    if (duel.alive(set) === duel.alive(none)) draws++; else wins += duel.alive(set);
    seconds += duel.seconds;
  }
  return { wins, draws, duels: DUELS, seconds: seconds / DUELS };
}

// ---- Class against class ----
/** One or more builds per class. The page is the hunting page, with what a duel asks for: potions below 50%, the shove when a foe is on you. */
const CLASSES = ['dagger:blink', 'dagger:thief', 'dagger:blink+rune:null', 'dagger:blink+shield:attack', 'sword:execute+shield:attack', 'sword:execute+rune:null', 'greatsword:whirlwind', 'greatsword:reaper', 'bow:rain', 'bow:piercing', 'staff:ice', 'staff:fire', 'rod:necromancer+rune:null', 'rod:healer+shield:attack'];
const TONICS = { staff: 'tonic_capo', rod: 'tonic_capo', 'bow:piercing': 'tonic_capo' };
const tonicOf = (name) => { const { weapon, path } = m.splitName(name); return TONICS[`${weapon}:${path}`] ?? TONICS[weapon] ?? 'tonic_haste_shot'; };
function duelPage(name, snapshot, drop = []) {
  const below = (kind, value) => [{ id: `self_${kind}`, params: { comparator: 'lt', unit: 'percent', value } }], inRange = (value) => [{ id: 'foe_in_range', params: { value } }];
  const use = (itemId, conditions) => ({ conditions, action: { id: 'use_item', params: { itemId } } }), cast = (skillId, conditions) => ({ conditions, action: { id: 'use_skill', params: { skillId } } });
  const { weapon } = m.splitName(name), tonic = tonicOf(name);
  const page = m.gambitFor(snapshot, 45, true, false).filter((line) => line.action.id !== 'use_item' && !drop.includes(line.action.params?.skillId));
  // Speed is for when the blades meet; faster casts and arrows from the start.
  const opener = use(tonic, tonic === 'tonic_haste_shot' && weapon !== 'bow' ? inRange(0) : [{ id: 'always' }]);
  return [use('pot_hp_large', below('hp', 50)), use('pot_sp_large', below('sp', 50)), opener, ...(snapshot.skills.violent_shot ? [cast('violent_shot', inRange(0))] : []), ...page].map((line, index) => ({ ...line, priority: index + 1, enabled: true }));
}
/** `rules`: 'tournament', as the game does it (level 99, 490 attribute points drawn at random), or 'own', the level 45 characters as they are (no such mode in the game). */
function duellist(name, id, seed, { rules, drop }) {
  const { weapon, build: { off, caster } } = m.splitName(name), mastery = process.env.MASTERY20 ? s.MASTERY_LEVEL_CAP : undefined;
  const own = m.snapshotFor(name, 45, m.masteryAt(45, name, mastery)); delete own.skills.necromancer; delete own.skillDefs.necromancer;
  if (rules === 'own') return { id, name, kind: 'character', position: { row: 0, column: 0 }, snapshot: { ...own, characterId: id }, gambits: duelPage(name, own, drop), inventory: { pot_hp_large: 4, pot_sp_large: 4, [tonicOf(name)]: 1 } };
  const { loadout, data, trees } = tournament();
  const rows = [...new Set([weapon, off].filter(Boolean))].map((category) => ({ category, level: 45, ranks: Object.fromEntries(Object.entries(own.skills).filter(([skill]) => trees.trees[category].some((row) => row.id === skill))) }));
  const fighter = { id, name: id, kind: 'player', team: id, level: 45, locked: true, courtesy: [...loadout.DEFAULT_COURTESY, tonicOf(name)], mastery: rows, gear: tournamentGear(weapon, off, caster ? 'magic' : 'phys', id, []), gambits: [] };
  const actor = loadout.tournamentActor(data, fighter, seed);
  return { ...actor, gambits: duelPage(name, { ...actor.snapshot, skills: own.skills }, drop) };
}
function runClassDuels({ a, b, rules, from, count, dropA }) {
  const { statuses } = tournament();
  let wins = 0, draws = 0, seconds = 0;
  for (let index = from; index < from + count; index++) {
    const [ida, idb] = index % 4 < 2 ? ['x', 'y'] : ['y', 'x'];
    const pair = [duellist(a, ida, `class:${index}:a`, { rules, drop: dropA }), duellist(b, idb, `class:${index}:b`, { rules })];
    if (index % 2) pair.reverse();
    const duel = fightDuel(pair, `class:${index}`, statuses);
    if (duel.alive(ida) === duel.alive(idb)) draws++; else wins += duel.alive(ida);
    seconds += duel.seconds;
  }
  return { wins, draws, duels: count, seconds };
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

SECTIONS.classes = async (run) => {
  const classOf = (name) => name.split(/[:+]/)[0], names = (process.env.BUILDS || CLASSES.join(',')).split(',');
  for (const rules of (process.env.RULES || 'tournament').split(',')) {
    const pairs = names.flatMap((a, i) => names.slice(i + 1).filter((b) => classOf(a) !== classOf(b)).map((b) => [a, b]));
    const results = await Promise.all(pairs.map(([a, b]) => run({ kind: 'class', a, b, rules, from: 0, count: DUELS })));
    const against = Object.fromEntries(names.map((name) => [name, {}]));
    pairs.forEach(([a, b], index) => { const { wins, draws, duels } = results[index]; against[a][b] = (wins + draws / 2) / duels; against[b][a] = 1 - against[a][b]; });
    // The opponent brings the build of his class that does best against the field; every other class weighs the same.
    const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const field = (name) => mean([...new Set(names.map(classOf))].filter((id) => id !== classOf(name)).map((id) => mean(names.filter((other) => classOf(other) === id).map((other) => against[name][other]))));
    const best = {}; for (const name of names) if (!(best[classOf(name)] && field(best[classOf(name)]) >= field(name))) best[classOf(name)] = name;
    const finalists = Object.values(best);
    console.log(`\nDuels, rules: ${rules === 'own' ? 'the level 45 characters as they are, T3, 4 HP and 4 SP potions, 1 tonic (no such mode in the game)' : 'the Tournament (level 99, attributes drawn at random, 4 HP and 4 SP potions, 1 tonic, no servant)'}; Mastery ${process.env.MASTERY20 ? 20 : 'of level 45'}, ${DUELS} duels a pair, both sides, a draw is half`);
    console.log(`Each build against the field. Seconds a duel: ${(results.reduce((sum, row) => sum + row.seconds, 0) / results.length / DUELS).toFixed(0)}, draws ${(100 * results.reduce((sum, row) => sum + row.draws, 0) / results.length / DUELS).toFixed(0)}%`);
    console.table(Object.fromEntries(names.map((name) => [name, { 'against the field': `${(100 * field(name)).toFixed(0)}%`, best: finalists.includes(name) ? 'best' : '' }])));
    console.log(`Best build of each class, row against column (± ${(100 / Math.sqrt(DUELS)).toFixed(0)}; average ± ${(100 / Math.sqrt(DUELS * (finalists.length - 1))).toFixed(1)})`);
    console.table(Object.fromEntries(finalists.map((a) => { const others = finalists.filter((b) => b !== a), all = mean(others.map((b) => against[a][b])); return [a, { ...Object.fromEntries(finalists.map((b) => [classOf(b), a === b ? '' : `${(100 * against[a][b]).toFixed(0)}%`])), average: `${(100 * all).toFixed(1)}%`, verdict: all > 0.65 ? 'ABOVE 65%' : 'ok' }]; })));
  }
};
SECTIONS.null = async (run) => {
  const rows = {};
  await Promise.all(['tournament', 'own'].flatMap((rules) => ['sword:before+rune:null', 'dagger:blink+rune:null'].flatMap((a) => ['staff:ice', 'staff:fire', 'bow:piercing', 'rod:necromancer+shield:attack'].map(async (b) => {
    const [without, withRune] = await Promise.all([['null_rune'], []].map((dropA) => run({ kind: 'class', a, b, rules, from: 0, count: DUELS, dropA })));
    const won = (row) => (row.wins + row.draws / 2) / row.duels, text = (row) => `${(100 * won(row)).toFixed(0)}% ±${(200 * Math.sqrt(won(row) * (1 - won(row)) / row.duels)).toFixed(0)}`;
    rows[`${rules}: ${a} against ${b}`] = { 'line off': text(without), 'Null Rune when the foe casts': text(withRune) };
  }))));
  console.log(`\nNull Rune against magic, ${DUELS} duels each`); console.table(Object.fromEntries(Object.entries(rows).sort()));
};

if (process.argv[2] === '--child') process.on('message', (job) => process.send(job.kind === 'duel' ? runDuels(job) : job.kind === 'class' ? runClassDuels(job) : runHunt(job)));
else if (require.main !== module) module.exports = { SETS, runHunt, runDuels, runClassDuels };
else main().catch((error) => { console.error(error); process.exit(1); });

async function main() {
  const names = process.argv.length > 2 ? process.argv.slice(2) : ['sets', 'passages', 'duels'];
  for (const name of names) if (!SECTIONS[name]) throw new Error(`Unknown section "${name}". Use: ${Object.keys(SECTIONS).join(', ')}`);
  const queue = [], idle = [];
  const children = Array.from({ length: 12 }, () => { const child = fork(path.resolve(__filename), ['--child']); child.on('exit', (code) => { if (code) { console.error('A measuring process failed'); process.exit(1); } }); idle.push(child); return child; });
  const pump = () => { while (queue.length && idle.length) { const child = idle.pop(), { job, resolve } = queue.shift(); child.once('message', (result) => { idle.push(child); resolve(result); pump(); }); child.send(job); } };
  const run = (job) => new Promise((resolve) => { queue.push({ job, resolve }); pump(); });
  for (const name of names) await SECTIONS[name](run);
  children.forEach((child) => child.disconnect());
}
