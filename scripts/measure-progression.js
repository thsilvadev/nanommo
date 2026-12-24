#!/usr/bin/env node
// Minutes of chained hunting to reach each level, per weapon, on the real battle engine and current catalogues.
//   node scripts/measure-progression.js [--every-level] [weapon ...]      (needs `pnpm --filter @nanommo/shared build`)
// Assumes: recommended map, HP potion at 40%, unlimited potions, on-time shop gear without rolls, always fed.
// MEASURE_REALISTIC=1: statuses last between fights and the Gambit uses Antidotes. MEASURE_SEED=x: another draw.
// Leaves out: travel, gathering, cooking, party, raids. About 1 minute for the six weapons, one process each.
const path = require('node:path');
const { fork } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const json = (name) => require(path.join(root, name));
const s = require(process.env.NANOMMO_SHARED_DIST || path.join(root, 'packages/shared/dist'));

const byId = (rows) => Object.fromEntries(rows.map((row) => [row.id, row]));
const monsters = byId(json('monsters.json').monsters);
const maps = byId(json('maps.json').maps);
const catalogue = json('items.json');
const items = byId([...catalogue.consumables, ...catalogue.materials, ...catalogue.monsterParts, ...catalogue.equipment, ...catalogue.essences]);
const trees = json('skill_trees.json');
const skills = byId(Object.values(trees.trees).flat());
const monsterSkillDefs = byId(trees.monsterSkills);
const statusEffectDefs = byId(json('status_effects.json').statusEffects);
const curve = json('char_xp_curve.json');
const xpToNext = (level) => curve.find((row) => row.level === level).xpToNext;

const BUILDS = {
  dagger: { off: 'dagger', split: { str: 0.45, agi: 0.35, vit: 0.2 } },
  sword: { off: 'shield', split: { str: 0.5, agi: 0.2, vit: 0.3 } },
  greatsword: { split: { str: 0.55, agi: 0.15, vit: 0.3 } },
  bow: { split: { str: 0.4, dex: 0.3, agi: 0.1, vit: 0.2 } },
  staff: { split: { int: 0.6, dex: 0.25, vit: 0.15 }, caster: true },
  rod: { off: 'rune', split: { int: 0.55, dex: 0.2, vit: 0.25 }, caster: true },
};
// The route of 2026-12-23. Passages (Gods Bridge, Wastelands 0, Kwaiouá 0 and 2) are crossed, not hunted: see measure-gates.js.
const MAP_BY_LEVEL = [[45, 'kwaioua_forest_4'], [42, 'kwaioua_forest_7'], [39, 'caete_3'], [36, 'caete_5'], [33, 'kwaioua_forest_6'], [30, 'caete_4'],
  [27, 'kwaioua_forest_1'], [23, 'wastelands_2'], [18, 'wastelands_1'], [16, 'ipora_beach_1'], [13, 'ipora_beach_0'],
  [10, 'menace_hills_0'], [8, 'green_grounds_4'], [5, 'green_grounds_1'], [1, 'green_grounds_0']];
const mapFor = (level) => maps[`map_${MAP_BY_LEVEL.find(([from]) => level >= from)[1]}`];
// What a player really wears: T1 from the shop, T2 drops from 18 on, T3 from 35 on (level requirements 18 / 35).
const tier = (level) => (level >= 35 ? 3 : level >= 18 ? 2 : 1);
const potions = (level) => (level < 13 ? 'small' : level < 30 ? 'medium' : 'large');

/** First node to its next node's prerequisite, then the second node, then whatever is left. */
function ranksFor(category, points) {
  const [first, second] = trees.trees[category];
  const gate = Math.max(1, Number(second.prerequisite?.rank ?? 1));
  const head = Math.min(points, gate);
  const next = Math.min(second.maxRank, points - head);
  const ranks = { [first.id]: Math.min(first.maxRank, head + (points - head - next)), [second.id]: next };
  return Object.fromEntries(Object.entries(ranks).filter(([, rank]) => rank > 0));
}

function snapshotFor(weapon, level, mastery) {
  const { off, split, caster } = BUILDS[weapon];
  const t = tier(level);
  const attributes = { str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5 };
  for (const [key, share] of Object.entries(split)) attributes[key] += Math.floor(5 * (level - 1) * share);
  const gear = [`equip_${weapon}_t${t}`, off && `equip_${off}_t${t}`, ...(level < 3 ? [] : ['head', 'body', 'cape'].map((slot) => `equip_${slot}_${caster ? 'magic' : 'phys'}_t${t}`))];
  const equipment = { def: 0, mdefPercent: 0, weaponFixedAtk: 0, weaponFixedMatk: 0, accuracyMultiplier: weapon === 'bow' ? 0.5 : 1 };
  gear.forEach((id, index) => {
    if (!id) return;
    const fixed = items[id].fixedStats;
    equipment.def += fixed.def ?? 0; equipment.mdefPercent += fixed.mdefPercent ?? 0;
    equipment.weaponFixedAtk += index === 1 ? Math.floor((fixed.atk ?? 0) / 2) : fixed.atk ?? 0;
    if (index === 0) equipment.weaponFixedMatk += fixed.matk ?? 0;
    for (const [key, value] of Object.entries(fixed.statBonus ?? {})) attributes[key.toLowerCase()] += value;
  });
  const ranks = {};
  for (const category of new Set([weapon, off].filter(Boolean))) Object.assign(ranks, ranksFor(category, s.masteryLevelForXp(mastery[category] ?? 0)));
  attributes.str += 6 * (ranks.brutality ?? 0);
  const derived = s.BattleEngine.calculateDerivedStats(level, attributes, equipment);
  const skillDefs = Object.fromEntries(Object.entries(ranks).map(([id, rank]) => [id, { ...s.resolveRankScaledSkill(skills[id], rank), masteryRank: rank }]));
  const hands = [{ slot: 'mainHand', category: weapon, twoHanded: !off }, ...(off ? [{ slot: 'offHand', category: off, twoHanded: false }] : [])];
  const moveSpeed = 50 + level + (tier(level) === 3 ? 30 : tier(level) === 2 ? 15 : level >= 3 ? 10 : 0);
  const bow = weapon === 'bow';
  return { elementalRulesVersion: 1, ...derived, ...attributes, hp: derived.maxHp, sp: derived.maxSp, moveSpeed, moveSpeedBase: moveSpeed, characterId: 'c', characterName: 'c',
    // Staff and Rod: MEASURE_MAGIC_BASIC=1 reproduces the rule before the 2026-12 foundation.
    basicAttackDamageType: bow ? 'ranged' : caster && process.env.MEASURE_MAGIC_BASIC ? 'magic' : 'melee', basicAttackRange: bow ? 8 : 0, combatStyle: bow || caster ? 'ranged' : 'melee',
    skillDefs, skills: ranks, equippedWeaponTypes: hands.map((hand) => hand.category), masteryEquipment: hands,
    hpRegenPerTenTicks: derived.hpRegenPerTenTicks + 4, spRegenPerTenTicks: derived.spRegenPerTenTicks + 1 };
}

function gambitFor(snapshot, level, caster, antidote) {
  const below = (id, value) => [{ id, params: { comparator: 'lt', unit: 'percent', value } }];
  const use = (kind) => ({ id: 'use_item', params: { itemId: `pot_${kind}_${potions(level)}` } });
  const lines = [{ conditions: below('self_hp', 40), action: use('hp') }];
  if (antidote) lines.push({ conditions: [{ id: 'self_has_status', params: { status: 'poison' } }], action: { id: 'use_item', params: { itemId: 'antidote' } } });
  if (snapshot.skills.light_of_heaven) lines.push({ conditions: below('self_hp', 50), action: { id: 'use_skill', target: 'self', params: { skillId: 'light_of_heaven', target: 'self' } } });
  if (caster) lines.push({ conditions: below('self_sp', 30), action: use('sp') });
  for (const skillId of ['power_strike', 'heavy_swing', 'blinkstrike', 'wisp_flow', 'fire_ball']) if (snapshot.skills[skillId]) lines.push({ conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId } } });
  lines.push({ conditions: [{ id: 'always' }], action: { id: 'attack' } });
  return lines.map((line, index) => ({ ...line, priority: index + 1 }));
}

/** Rates per hour while hunting at a fixed level. `carry` takes statuses (poison, Antidote Ward) into the next fight, as the queue does. */
function hunt(weapon, level, hours, mastery, seed, { map = mapFor(level), antidote = false, carry = false } = {}) {
  const rng = new s.Mulberry32(seed);
  const base = snapshotFor(weapon, level, mastery);
  const gambit = gambitFor(base, level, BUILDS[weapon].caster, antidote);
  const total = map.monsters.reduce((sum, row) => sum + row.presenceRate, 0);
  const gained = {};
  let time = 0, xp = 0, deaths = 0, used = 0, antidotes = 0, escapes = 0, fights = 0, hp = base.maxHp, sp = base.maxSp, cooldowns = {}, statuses = [];
  for (let fight = 0; time < hours * 3600 && fight < 4000; fight++) {
    fights++;
    let roll = rng.next() * total;
    const monster = monsters[(map.monsters.find((row) => (roll -= row.presenceRate) < 0) ?? map.monsters[0]).monsterId];
    const search = 3 + rng.next() * 4;
    time += search;
    const startMs = Math.round(time * 1000);
    const regens = Math.floor(search / 5 + rng.next());
    const snapshot = { ...base, hp: Math.max(1, Math.min(base.maxHp, hp + regens * base.hpRegenPerTenTicks)), sp: Math.min(base.maxSp, sp + regens * base.spRegenPerTenTicks),
      ...(carry ? { statusEffects: s.statusEffectsForBattle(statuses, startMs, 500) } : {}),
      cooldowns: Object.fromEntries(Object.entries(cooldowns).map(([key, ticks]) => [key, ticks - Math.round(search * 2)]).filter(([, ticks]) => ticks > 0)) };
    const inventory = Object.fromEntries(['hp', 'sp'].map((kind) => [`pot_${kind}_${potions(level)}`, 99]));
    if (antidote) inventory.antidote = 99;
    const result = s.simulateBattleV2Solo(snapshot, monster, gambit, `${seed}:${fight}`, { statusEffectDefs, monsterSkillDefs, itemDefinitions: items, inventory });
    time += result.durationTicks / 2;
    cooldowns = result.cooldownsAfter;
    for (const row of result.itemsConsumed) { if (row.itemId === 'antidote') antidotes += row.quantity; else used += row.quantity; }
    const awards = s.calculateMasteryXpAwards({ header: { characterSnapshot: snapshot }, events: result.log.events }, { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 });
    for (const [key, value] of Object.entries(awards)) gained[key] = (gained[key] ?? 0) + value;
    if (result.outcome === 'win') {
      if (result.log.header.escaped?.includes('monster')) escapes++; // an escape pays nothing
      else xp += s.resolveXpGain(monster, 'win', level);
      hp = result.hpAfter; sp = result.spAfter;
      if (carry) statuses = s.persistStatusEffectsAtCheckpoint(result.statusEffectsAfter ?? [], Math.max(0, result.durationTicks - 1), startMs + Math.max(1, result.durationTicks) * 500, 500);
    }
    else { deaths++; time += 60; hp = base.maxHp; sp = base.maxSp; }
  }
  const h = time / 3600;
  return { xp: xp / h, deaths: deaths / h, potions: used / h, antidotes: antidotes / h, escapes: escapes / h, fights: fights / h, mastery: Object.fromEntries(Object.entries(gained).map(([key, value]) => [key, value / h])) };
}

/** Minutes to reach each level. `onLevel(level, mastery)` runs when each level is reached. */
function measure(weapon, seed = '', { until = 50, onLevel, ...hunting } = {}) {
  const mastery = {};
  const minutes = {};
  let hours = 0;
  for (let level = 1; level < until; level++) {
    // Mastery points arrive in the middle of a level: early levels are measured in slices so a new skill counts at once.
    const parts = level < 15 ? 8 : 1;
    for (let part = 0; part < parts; part++) {
      const rate = hunt(weapon, level, level < 15 ? 0.3 : 1.3, mastery, `r${level}:${part}${seed}`, hunting);
      const spent = xpToNext(level) / parts / Math.max(1, rate.xp - rate.deaths * 0.02 * xpToNext(level));
      hours += spent;
      for (const [key, value] of Object.entries(rate.mastery)) mastery[key] = (mastery[key] ?? 0) + value * spent;
    }
    minutes[level + 1] = Math.round(hours * 60);
    onLevel?.(level + 1, mastery);
  }
  return minutes;
}

const REALISTIC = process.env.MEASURE_REALISTIC ? { carry: true, antidote: true } : {}; // statuses last between fights and the Gambit uses Antidotes

if (require.main !== module) module.exports = { BUILDS, maps, monsters, hunt, measure, potions, tier };
else if (process.argv[2] === '--child') { process.send(measure(process.argv[3], process.argv[4], REALISTIC)); process.disconnect(); }
else {
  const args = process.argv.slice(2);
  const everyLevel = args.includes('--every-level');
  const named = args.filter((arg) => arg !== '--every-level');
  const weapons = named.length ? named : Object.keys(BUILDS);
  const levels = everyLevel ? Array.from({ length: 49 }, (_, index) => index + 2) : [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
  for (const weapon of weapons) if (!BUILDS[weapon]) { console.error(`Unknown weapon "${weapon}". Use: ${Object.keys(BUILDS).join(', ')}`); process.exit(1); }
  Promise.all(weapons.map((weapon) => new Promise((resolve, reject) => {
    const child = fork(__filename, ['--child', weapon, process.env.MEASURE_SEED ?? '']);
    child.on('message', resolve); child.on('exit', (code) => code && reject(new Error(`${weapon} failed`)));
  }))).then((results) => {
    const median = (values) => { const sorted = [...values].sort((a, b) => a - b); const mid = sorted.length >> 1; return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2); };
    console.table(Object.fromEntries(levels.map((level) => [`L${level}`, { ...Object.fromEntries(weapons.map((weapon, i) => [weapon, results[i][level]])), median: median(results.map((row) => row[level])) }])));
  }).catch((error) => { console.error(error); process.exit(1); });
}
