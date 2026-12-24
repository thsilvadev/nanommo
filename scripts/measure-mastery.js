#!/usr/bin/env node
// Dagger and Staff with the Mastery-20 trees: XP, deaths, Steal's gold, Shadow Step and Freeze, on the real battle engine.
//   node scripts/measure-mastery.js [staff] [dagger] [steal] [shadow] [freeze]      (needs `pnpm --filter @nanommo/shared build`)
// Same player, maps and Gambit page as measure-progression.js; statuses last between fights. No section named: all of them.
// Ten seconds to two minutes a section, 6 processes. SEEDS=16 HOURS=8 narrows the error (± is two standard errors between seeds).
const { fork } = require('node:child_process');
const { items, maps, monsters, statusEffectDefs, monsterSkillDefs, shared: s, snapshotFor, gambitFor, hunt, potions } = require('./measure-progression');
const SEEDS = Number(process.env.SEEDS || 8), HOURS = Number(process.env.HOURS || 4);

// Mastery level when that character level is reached, from measure-progression.js.
const MASTERY = { dagger: { 24: 10, 37: 14, 45: 16, 50: 20 }, staff: { 28: 10, 37: 14, 45: 16, 49: 19, 50: 20 } };
const masteryFor = (weapon, level) => ({ [weapon]: s.MASTERY_LEVEL_XP_THRESHOLDS[MASTERY[weapon][level]] });

// ---- What one fight tells ----
const itemPrice = (() => { // the vendor's 40% of the base price, never above 40% of what he sells it for
  const stock = Object.fromEntries(require('../npc_vendor.json').sellStock.map((row) => [row.itemId, row.price]));
  return (id) => { const item = items[id]; const pay = Math.floor(Number(item?.marketBasePrice ?? item?.sellPriceToVendor ?? 0) * 0.4); return stock[id] ? Math.min(pay, Math.floor(stock[id] * 0.4)) : pay; };
})();
const stealTable = (monster) => s.buildStealTable(monster, items);
const poolPrice = (() => { const pool = Object.values(items).filter((item) => ['consumable', 'food'].includes(item.type)); return pool.reduce((sum, item) => sum + itemPrice(item.id), 0) / pool.length; })();
const globalDrops = require('../global_item_drops.json').drops;
/** NPC gold one kill is worth on average: averages, not rolls, so a rare drop does not blur the comparison. */
const dropGold = (monster) => (monster.drops ?? []).reduce((sum, row) => sum + row.chance * (row.itemId === s.CONSUMABLE_POOL_SENTINEL ? poolPrice : itemPrice(row.itemId)), 0)
  + globalDrops.reduce((sum, row) => sum + Math.min(row.maxChancePercent, row.baseChancePercent + (monster.level - row.baseMonsterLevel) * row.perLevelIncreasePercent) / 100 * itemPrice(row.itemId), 0);
/** NPC gold one theft is worth on average. */
const theftGold = (monster) => { const table = stealTable(monster); const total = table.reduce((sum, row) => sum + row.weight, 0); return table.reduce((sum, row) => sum + row.weight / total * itemPrice(row.itemId), 0); };

function watcher() {
  const n = { drops: 0, thefts: 0, stolen: 0, tries: 0, steps: 0, struck: 0, lapsed: 0, fireBalls: 0, melted: 0, freezeTicks: [0, 0, 0, 0], maxFreeze: 0, blows: 0, taken: 0, meleeBlows: 0, blasts: 0 };
  return { n, see(result, monster) {
    if (result.outcome === 'win' && !result.log.header.escaped?.includes('monster')) n.drops += dropGold(monster);
    if (result.outcome === 'win') n.stolen += (result.stolenItems?.length ?? 0) * theftGold(monster);
    n.thefts += result.stolenItems?.length ?? 0;
    let frozen = 0, since = 0; const count = (tick) => { n.freezeTicks[frozen] += tick - since; since = tick; };
    let struckAt = -1, thawedAt = -1, thawed = 0;
    for (const event of result.log.v2Events) {
      const { payload } = event; const mine = event.actorId === 'c';
      const foe = event.actorStates?.[Object.keys(event.actorStates).find((id) => id !== 'c')];
      const stacks = Math.min(3, (foe?.statusEffects ?? []).filter((status) => (status.type ?? status.id) === 'freeze').length);
      if (event.action === 'status_expire' && payload.statusId === 'freeze') { if (thawedAt !== event.tick) thawed = 0; thawedAt = event.tick; thawed += Math.max(0, frozen - stacks); }
      if (stacks !== frozen) { count(event.tick); frozen = stacks; n.maxFreeze = Math.max(n.maxFreeze, stacks); }
      if (event.action === 'use_skill' && mine) {
        if (payload.skillId === 'fire_ball') { n.fireBalls++; if (thawedAt === event.tick) n.melted += thawed; } // the ball that melts them lands on that same tick
        if (payload.skillId === 'steal') n.tries++;
        if (payload.skillId === 'shadow_step') n.steps++;
      }
      if (event.action === 'splash' && mine && payload.skillId === 'blizzard') n.blasts++;
      if (event.action === 'attack' && mine && payload.hit) struckAt = event.tick;
      if (event.action === 'status_expire' && payload.statusId === 'ambush') { if (struckAt === event.tick) n.struck++; else n.lapsed++; }
      if (event.action === 'attack' && !mine) { n.blows++; if (monster.combatStyle !== 'ranged') n.meleeBlows++; n.taken += Number(payload.damage ?? 0); }
    }
    count(result.durationTicks);
  } };
}

// ---- Jobs ----
/** `tweak`: numbers to try before they are in the catalogue, e.g. { steal: { cooldownTicks: 120 }, ice_bolt: { effect: { statusDurationTicks: 30 } } }. */
const applyTweak = (snapshot, tweak = {}) => { for (const [id, { effect, ...rest }] of Object.entries(tweak)) if (snapshot.skillDefs[id]) snapshot.skillDefs[id] = { ...snapshot.skillDefs[id], ...rest, effect: { ...snapshot.skillDefs[id].effect, ...effect } }; };
function runHunt({ name, level, map, options = {}, page, tweak, seeds = SEEDS, hours = HOURS }) {
  const weapon = name.split(':')[0];
  const rows = Array.from({ length: seeds }, (_, index) => {
    const { n, see } = watcher();
    const rate = hunt(name, level, hours, masteryFor(weapon, level), `mastery:${level}:${index}`, { carry: true, antidote: true, ...(map ? { map: maps[`map_${map}`] } : {}), ...options,
      ...(page ? { page: PAGES[page] } : {}), tweak: (snapshot) => applyTweak(snapshot, tweak), onFight: see });
    const perHour = (value) => value / hours; const { mastery, ...rates } = rate;
    return { ...rates, ...Object.fromEntries(Object.entries(n).filter(([, value]) => typeof value === 'number').map(([key, value]) => [key, key === 'maxFreeze' ? value : perHour(value)])),
      gold: perHour(n.drops + n.stolen), freeze3: n.freezeTicks[3] / Math.max(1, n.freezeTicks.reduce((sum, ticks) => sum + ticks, 0)) };
  });
  const out = {};
  for (const key of Object.keys(rows[0])) {
    const mean = rows.reduce((sum, row) => sum + row[key], 0) / seeds;
    out[key] = { mean, error: 2 * Math.sqrt(rows.reduce((sum, row) => sum + (row[key] - mean) ** 2, 0) / Math.max(1, seeds - 1) / seeds), each: rows.map((row) => row[key]) };
  }
  return out;
}
const always = [{ id: 'always' }];
const skill = (skillId, conditions = always) => ({ conditions, action: { id: 'use_skill', params: { skillId } } });
const frozen3 = { id: 'foe_has_status', params: { status: 'freeze', stacks: 3 } };
const isSkill = (line, id) => line.action.params?.skillId === id;
const PAGES = {
  /** Blink Strike waits while the sure critical is on: casting it starts the held blow over. */
  ambush: (lines) => lines.map((line) => (isSkill(line, 'blinkstrike') ? skill('blinkstrike', [{ id: 'self_missing_status', params: { status: 'ambush' } }]) : line)),
  noSteal: (lines) => lines.filter((line) => !isSkill(line, 'steal')),
  /** Ice Bolt and nothing else: no Fire Ball in between, no walking up to the foe to hit it with the staff. */
  iceOnly: (lines) => lines.filter((line) => !isSkill(line, 'fire_ball') && line.action.id !== 'attack'),
  /** Fire Ball only on 3 Freeze. */
  strictMelt: (lines) => PAGES.iceOnly(lines).flatMap((line) => (isSkill(line, 'ice_bolt') ? [skill('fire_ball', [frozen3]), line] : [line])),
};

/** The same fight many times, always starting fresh. */
function runFight({ name, level, ranks, foes, sp = true, page, tweak, fights = 40 }) {
  const snapshot = snapshotFor(name, level, ranks ? {} : masteryFor(name.split(':')[0], level), ranks);
  applyTweak(snapshot, tweak);
  let lines = gambitFor(snapshot, level, sp, true);
  if (page) lines = PAGES[page](lines).map((line, index) => ({ ...line, priority: index + 1 }));
  const { n, see } = watcher(); let wins = 0, ticks = 0;
  for (let index = 0; index < fights; index++) {
    const inventory = { [`pot_hp_${potions(level)}`]: 99, [`pot_sp_${potions(level)}`]: 99, antidote: 99, deadly_poison: 99 };
    const result = s.simulateBattleV2Solo(snapshot, monsters[foes[0]], lines, `fight:${index}`, { statusEffectDefs, monsterSkillDefs, itemDefinitions: items, inventory, ...(foes[1] ? { raidMonsterDefinition: monsters[foes[1]] } : {}) });
    wins += result.outcome === 'win'; ticks += result.durationTicks; see(result, monsters[foes[0]]);
  }
  const { freezeTicks, ...counts } = n;
  return { wins, fights, seconds: ticks / 2 / fights, ...Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, key === 'maxFreeze' ? value : value / fights])), freeze3: freezeTicks[3] / Math.max(1, freezeTicks.reduce((sum, value) => sum + value, 0)) };
}

// ---- Sections: [title, jobs, columns, note]. A job is { label, kind, ...what runHunt or runFight takes } ----
const ICE = { fire_ball: 5, fire_blast: 1, ice_bolt: 5 };
/** What each level can afford with Blink. */
const KITE = { 35: { fire_ball: 5, fire_blast: 5, ice_bolt: 2, blink: 1 }, 37: { fire_ball: 5, fire_blast: 5, ice_bolt: 3, blink: 1 }, 40: { fire_ball: 5, fire_blast: 5, ice_bolt: 3, blink: 2 }, 45: { fire_ball: 5, fire_blast: 5, ice_bolt: 4, blink: 2 } };
const VANISH = (rank) => ({ double_strike: 5, blinkstrike: 5, ...(rank ? { shadow_step: rank } : {}) });
const BEFORE = { 24: 16380, 37: 30029, 45: 31542, 50: 24953 }; // Dagger's XP/h before these trees (commit c572ac26), 64 h each, ±400
const fight = (label, level, foes, ranks, more) => ({ kind: 'fight', label, name: 'staff:ice', level, foes: foes.map((id) => `mon_${id}`), ranks, ...more });
const ice = (label, level, map, ranks, more) => ({ label, name: 'staff:ice', level, map, options: { ranks }, ...more });
const FREEZE_PAGES = [[undefined, 'alternating'], ['strictMelt', 'Fire Ball on 3 stacks'], ['iceOnly', 'no Fire Ball']];
const SECTIONS = {
  staff: () => [
    ['Staff, solo hunting', [
      ice('ice 37 Caetê 3', 37, 'caete_3', { ...ICE, frost_heart: 3 }), ice('ice 37 Caetê 3, no Frost Heart', 37, 'caete_3', ICE),
      ice('fire 37 Caetê 3', 37, 'caete_3', { fire_ball: 5, fire_blast: 5, blink: 2, fire_wall: 2 }),
      ice('ice 49 Kwaiouá 7', 49, 'kwaioua_forest_7', { ...ICE, frost_heart: 5 }), ice('ice 49 Kwaiouá 7, Blizzard 4', 49, 'kwaioua_forest_7', { ...ICE, frost_heart: 5, blizzard: 4 }),
    ], ['xp', 'deaths', 'potions', 'fights'], 'Prototype: ice 37 23k and 5 deaths, fire 37 14k and 12 deaths, 49 from 25k to 30k with Blizzard.'],
    ['Staff 45, one fight against two foes', [['rootboundbrute', 'rootboundbrute'], ['flamingtreant', 'kwaiouaranger'], ['kwaiouaranger', 'venomviper']].flatMap((foes) => [0, 4].map((blizzard) =>
      fight(`${foes.join(' + ')}, Blizzard ${blizzard}`, 45, foes, { ...ICE, frost_heart: 5, ...(blizzard ? { blizzard } : {}) }))), ['wins', 'seconds', 'blasts'], 'Prototype: 37 -> 17 s, 92 -> 57 s, 55 -> 52 s.'],
  ],
  dagger: () => [['Dagger, solo hunting', [24, 37, 45, 50].flatMap((level) => ['assassin', 'thief'].flatMap((path) => [true, false].map((sp) =>
    ({ label: `${path} ${level}, ${sp ? 'SP potions' : 'no SP potions'}`, name: `dagger:${path}`, level, options: { sp }, against: BEFORE[level] })))),
  ['xp', 'share', 'deaths', 'potions', 'poisons'], 'share: XP/h against the Dagger before these trees; wanted 85% to 125% at 24, 37 and 45.']],
  steal: () => [['Steal: NPC gold per hour of everything looted, before potions', [24, 37, 45, 50].flatMap((level) => ['noSteal', undefined].map((page) =>
    ({ label: `${level}, ${page ? 'line off' : 'Steal'}`, name: 'dagger:thief', level, page, options: { sp: true } }))), ['gold', 'stolen', 'tries', 'thefts', 'xp'], 'Wanted: at most 10% more gold than with the line off.']],
  shadow: () => [
    ['Shadow Step: how often the sure critical lapses, per rank', [37, 50].flatMap((level) => [1, 2, 3, 4, 5].flatMap((rank) => [undefined, 'ambush'].map((page) =>
      ({ label: `${level} rank ${rank}, ${page ? 'Blink Strike waits for it' : 'Blink Strike always'}`, name: 'dagger:assassin', level, page, options: { sp: true, ranks: VANISH(rank) } })))), ['steps', 'struck', 'lapsed', 'lapsedShare', 'xp', 'deaths']],
    ['Shadow Step against foes 10 levels above, potions unlimited', [[21, ['unicorn']], [28, ['flamingtreant']], [31, ['moonleafarcanist', 'moonleafarcanist']], [35, ['mirageStalker', 'mirageStalker']], [35, ['arcanewisp', 'arcanewisp']]].flatMap(([level, foes]) =>
      [0, 5].map((rank) => fight(`${level} against ${foes.join(' + ')}, rank ${rank}`, level, foes, VANISH(rank), { name: 'dagger:assassin', fights: 200 }))), ['wins', 'fights', 'seconds'], 'Where rank 0 wins none, rank 5 must win none.'],
  ],
  freeze: () => [
    ["Ice Bolt's Freeze, solo hunting", [[37, 'caete_3', 3], [45, 'kwaioua_forest_4', 5]].flatMap(([level, map, frost_heart]) => [[{ ...ICE, frost_heart }, 'ice'], [KITE[level], 'ice and Blink']].flatMap(([ranks, label]) => FREEZE_PAGES.map(([page, use]) =>
      ice(`${level} ${label}, ${use}`, level, map, ranks, { page })))), ['xp', 'deaths', 'maxFreeze', 'freeze3', 'fireBalls', 'melted', 'fights', 'meleeBlows'], 'freeze3: share of the fight with 3 stacks on the foe. melted: stacks spent by Fire Ball.'],
    ["Ice Bolt's Freeze against one melee foe, the last four 10 levels above", [[37, 'mirageStalker'], [45, 'sacredforestguardian'], [35, 'mirageStalker'], [35, 'arcanewisp'], [40, 'sacredforestguardian'], [45, 'aramaianwarden']].flatMap(([level, foe]) =>
      [[{ ...ICE, frost_heart: { 35: 2, 37: 3, 40: 4, 45: 5 }[level] }, 'ice'], [KITE[level], 'ice and Blink']].flatMap(([ranks, label]) => FREEZE_PAGES.map(([page, use]) =>
        fight(`${level} against ${foe}, ${label}, ${use}`, level, [foe], ranks, { page })))), ['wins', 'seconds', 'blows', 'taken', 'freeze3', 'melted']],
  ],
};

if (require.main !== module) module.exports = { runHunt, runFight, PAGES };
else if (process.argv[2] === '--child') process.on('message', (job) => process.send(job.kind === 'fight' ? runFight(job) : runHunt(job)));
else main().catch((error) => { console.error(error); process.exit(1); });

async function main() {
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SECTIONS);
  for (const name of names) if (!SECTIONS[name]) throw new Error(`Unknown section "${name}". Use: ${Object.keys(SECTIONS).join(', ')}`);
  const tables = names.flatMap((name) => SECTIONS[name]());
  const queue = tables.flatMap(([, jobs]) => jobs);
  const results = new Map();
  await Promise.all(Array.from({ length: 6 }, () => new Promise((resolve, reject) => {
    const child = fork(__filename, ['--child']); let job;
    const next = () => { job = queue.shift(); if (job) child.send(job); else { child.disconnect(); resolve(); } };
    child.on('message', (result) => { results.set(job, result); next(); }); child.on('exit', (code) => code && reject(new Error('A measuring process failed'))); next();
  })));
  const text = (value) => (Math.abs(value) >= 100 ? String(Math.round(value)) : value.toFixed(2));
  for (const [title, jobs, columns, note] of tables) {
    console.log(`\n${title}${jobs[0].kind === 'fight' ? ' (per fight)' : ' (per hour)'}`); if (note) console.log(note);
    console.table(Object.fromEntries(jobs.map((job) => {
      const row = results.get(job);
      const cell = (key) => {
        if (key === 'share') return `${Math.round(100 * row.xp.mean / job.against)}%`;
        if (key === 'lapsedShare') return `${Math.round(100 * row.lapsed.mean / (row.lapsed.mean + row.struck.mean))}%`;
        return typeof row[key] === 'number' ? text(row[key]) : `${text(row[key].mean)} ±${text(row[key].error)}`;
      };
      return [job.label, Object.fromEntries(columns.map((key) => [key, cell(key)]))];
    })));
  }
}
