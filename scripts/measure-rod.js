#!/usr/bin/env node
// What the Rod's two branches are worth, on the real battle engine and current catalogues.
//   node scripts/measure-rod.js [solo] [essences] [party] [guard] [arcanist]      (needs `pnpm --filter @nanommo/shared build`; about a minute and a half)
// solo: the full tree against the one before the branches, at 37 and 45. essences: the full set of measure-essences.js.
// party: three in Forest Ruins 0 at 56, with a healer against a third damage dealer. guard: a Staff behind a Shield that provokes, at 45.
// arcanist: a Rune user at 45 against nothing but Moonleaf Arcanists, with Null Rune in the page and without (about 50 seconds).
// SEEDS=8 HOURS=8 narrows the error (± is two standard errors).
const path = require('node:path');
const { fork } = require('node:child_process');
const m = require('./measure-progression');
const { shared: s, items, maps, monsters, statusEffectDefs, monsterSkillDefs } = m;
const SEEDS = Number(process.env.SEEDS || 6), HOURS = Number(process.env.HOURS || 5);
const mastery = (level) => Object.fromEntries(Object.keys(m.BUILDS).concat('shield', 'rune').map((id) => [id, s.MASTERY_LEVEL_XP_THRESHOLDS[level]]));

const allyBelow = (value) => [{ id: 'ally_hp', params: { comparator: 'lt', unit: 'percent', value } }];
const skill = (skillId, conditions, target) => ({ conditions, action: { id: 'use_skill', target, params: { skillId, target } }, enabled: true });
function partyPage(snapshot, level, drop = []) {
  const page = m.gambitFor(snapshot, level, true, true);
  if (snapshot.skills.provoke) { // the guard goes for whoever is on the leader, here the Staff
    page.splice(-1, 0, { conditions: [{ id: 'foe_targeting_leader' }], action: { id: 'attack' } });
    if (!drop.includes('provoke')) page.splice(2, 0, skill('provoke', [{ id: 'foe_targeting_leader' }], 'self'));
  }
  if (snapshot.skills.guardian_link && !drop.includes('guardian_link')) page.splice(2, 0, skill('guardian_link', [{ id: 'ally_missing_status', params: { status: 'guarded' } }], 'ally'));
  if (!snapshot.skills.life_blow) return page.map((line, index) => ({ ...line, priority: index + 1 }));
  return [skill('life_blow', [{ id: 'ally_has_status', params: { status: 'ko' } }], 'ally'), ...page.slice(0, 2), skill('saviors_martyr', allyBelow(50), 'ally'), skill('light_of_heaven', allyBelow(70), 'ally'), ...page.slice(2).filter((line) => line.action.params?.skillId !== 'light_of_heaven')]
    .map((line, index) => ({ ...line, priority: index + 1 }));
}

/** Two foes already beside the Staff, and the guard within reach of both. */
const CAUGHT = { c0: { row: 5, column: 1 }, c1: { row: 5, column: 3 }, foes: [{ row: 4, column: 2 }, { row: 6, column: 2 }] };
/** A party hunting in a row, one foe for each member. `drop`: skills left out of the pages. `watch`: whose share of the foes' blows is counted.
 *  A member who falls costs the party a minute, the walk back. XP is per member. */
function runParty({ builds, level, map, seed, masteryLevel, own, drop, watch, foes, caught, hours = HOURS }) {
  const rng = new s.Mulberry32(seed), pool = foes ? foes.map((monsterId) => ({ monsterId: `mon_${monsterId}`, presenceRate: 1 })) : maps[`map_${map}`].monsters, total = pool.reduce((sum, row) => sum + row.presenceRate, 0);
  const members = builds.map((name, index) => { const base = m.snapshotFor(name, level, own ? m.masteryAt(level, name) : mastery(masteryLevel)); return { id: `c${index}`, base, gambits: { lines: partyPage(base, level, drop) }, hp: base.maxHp, sp: base.maxSp, cooldowns: {}, statuses: [] }; });
  const definitions = { items, skills: monsterSkillDefs, statuses: statusEffectDefs };
  let time = 0, xp = 0, deaths = 0, wipes = 0, fights = 0, used = 0, revived = 0, aimed = 0, blows = 0, hurt = 0, watched = 0;
  for (; time < hours * 3600 && fights < 3000; fights++) {
    const search = 3 + rng.next() * 4, regens = Math.floor(search / 5 + rng.next());
    time += search;
    const startMs = Math.round(time * 1000), actors = [], bags = {};
    members.forEach((member, index) => {
      const { base } = member;
      const potions = bags[member.id] = Object.fromEntries(member.gambits.lines.filter((line) => line.action.id === 'use_item').map((line) => [line.action.params.itemId, 99])); // whatever the page drinks
      const snapshot = { ...base, partyLeaderId: 'c0', characterId: member.id, characterName: member.id, hp: Math.min(base.maxHp, member.hp + regens * base.hpRegenPerTenTicks), sp: Math.min(base.maxSp, member.sp + regens * base.spRegenPerTenTicks),
        statusEffects: s.statusEffectsForBattle(member.statuses, startMs, 500), cooldowns: Object.fromEntries(Object.entries(member.cooldowns).map(([key, ticks]) => [key, ticks - Math.round(search * 2)]).filter(([, ticks]) => ticks > 0)) };
      actors.push({ id: member.id, name: member.id, orderIndex: index, kind: 'character', team: 'a', position: { row: 0, column: 0 }, snapshot, gambits: member.gambits, inventory: { ...potions } });
      let roll = rng.next() * total;
      const def = monsters[(pool.find((row) => (roll -= row.presenceRate) < 0) ?? pool[0]).monsterId];
      actors.push({ id: `monster:${member.id}:0`, name: def.name, definitionId: def.id, ...(def.rank ? { rank: def.rank } : {}), orderIndex: index, principalActorId: member.id, encounterRole: 'principal', kind: 'monster', team: 'b', position: { row: 0, column: 9 },
        snapshot: s.BattleEngine.buildMonsterSnapshot(def), gambits: def.gambit ?? def.gambits ?? [], inventory: {}, attackIntervalTicks: Number(def.atkSpeedTicks ?? 6), damageTakenMultiplier: def.damageTakenMultiplier, weaponCategoryDamageTakenMultiplier: def.weaponCategoryDamageTakenMultiplier });
    });
    const servants = s.servantTemplates(actors, (id) => monsters[id]);
    const result = s.simulateBattleV2({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1, foesFleeAtTick: s.ENDLESS_FIGHT_TICKS, seed: `${seed}:${fights}`, tickDurationMs: 500,
      definitions: { ...definitions, ...(servants ? { servants } : {}) }, actors: caught ? actors.map((actor) => ({ ...actor, position: CAUGHT[actor.id] ?? CAUGHT.foes[actor.orderIndex] })) : s.placeBattleActors(actors) });
    time += result.durationTicks / 2;
    const alive = members.filter((member) => result.actorsAfter[member.id].hp > 0), escaped = new Set(result.escapedActorIds ?? []);
    revived += result.events.filter((event) => event.type === 'revive' || event.payload?.reason === 'revive').length;
    if (watch !== undefined) for (const event of result.events) if (event.actorId.startsWith('monster:') && ['attack', 'use_skill'].includes(event.action)) { const mine = event.targetIds[0] === `c${watch}`; if (event.targetIds[0]?.startsWith('c')) blows++; if (mine) { aimed++; hurt += Number(event.payload.damage ?? 0); } }
    if (watch !== undefined && result.actorsAfter[`c${watch}`].hp <= 0) watched++;
    if (result.outcome === 'win' && alive.length) xp += actors.filter((actor) => actor.kind === 'monster' && !escaped.has(actor.id)).reduce((sum, actor) => sum + monsters[actor.definitionId].xpReward, 0) / members.length; // the share of the fallen goes to the others
    if (!alive.length) wipes++;
    if (alive.length < members.length) time += 60;
    for (const member of members) {
      const after = result.actorsAfter[member.id];
      for (const [id, count] of Object.entries(bags[member.id])) used += count - Number(after.inventory?.[id] ?? 0);
      if (after.hp <= 0) { deaths++; Object.assign(member, { hp: member.base.maxHp, sp: member.base.maxSp, cooldowns: {}, statuses: [] }); continue; }
      Object.assign(member, { hp: after.hp, sp: after.sp, cooldowns: after.cooldowns ?? {}, statuses: s.persistStatusEffectsAtCheckpoint(after.statusEffects ?? [], Math.max(0, result.durationTicks - 1), startMs + Math.max(1, result.durationTicks) * 500, 500) });
    }
  }
  const h = time / 3600;
  return { xp: xp / h, deaths: deaths / h, wipes: wipes / h, potions: used / h, fights: fights / h, revived: revived / h, aimed: aimed / Math.max(1, blows), hurt: hurt / fights, watched: watched / h };
}

const PARTIES = { 'sword, bow, healer': ['sword', 'bow', 'rod:healer'], 'sword, bow, greatsword': ['sword', 'bow', 'greatsword'], 'sword, bow, dagger': ['sword', 'bow', 'dagger'], 'sword, bow, necromancer': ['sword', 'bow', 'rod:necromancer'] };
const HUNTS = [['37, Caetê 3', 37, 'caete_3'], ['45, Kwaiouá 7', 45, 'kwaioua_forest_7']];
const summary = (rows, key) => { const mean = rows.reduce((sum, row) => sum + row[key], 0) / rows.length; return { mean, error: 2 * Math.sqrt(rows.reduce((sum, row) => sum + (row[key] - mean) ** 2, 0) / Math.max(1, rows.length - 1) / rows.length) }; };
const cell = ({ mean, error }) => (mean >= 100 ? `${Math.round(mean)} ±${Math.round(error)}` : `${mean.toFixed(2)} ±${error.toFixed(2)}`);
const share = (value, base) => `${value >= base ? '+' : ''}${(100 * (value / base - 1)).toFixed(0)}%`;
const hunt = ({ weapon, level, map, essences, seed }) => m.hunt(weapon, level, HOURS, mastery(20), seed, { map: maps[`map_${map}`], carry: true, antidote: true, essences });

/** Moonleaf Arcanists only, one after another. `line`: the condition of the Null Rune line, or none. */
function arcanist({ weapon, points, line, seed, hours }) {
  let fights = 0, silences = 0, runes = 0, arrows = 0;
  const page = (lines) => lines.flatMap((row) => (row.action.params?.skillId !== 'null_rune' ? [row] : line ? [{ ...row, conditions: line }] : []));
  const rates = m.hunt(weapon, 45, hours, points ? mastery(points) : m.masteryAt(45, weapon), seed, { map: { monsters: [{ monsterId: 'mon_moonleafarcanist', presenceRate: 1 }] }, carry: true, antidote: true, sp: true, page,
    onFight: (result) => { fights++; for (const event of result.log.events) {
      if (event.action === 'status_apply' && event.status === 'silence' && event.actor === 'monster') silences++;
      if (event.action === 'use_skill' && event.skillId === 'null_rune') runes++;
      if (event.action === 'attack' && event.actor === 'monster') arrows += Number(event.damage ?? 0);
    } } });
  return { ...rates, silences: silences / fights, runes: runes / fights, arrows: arrows / fights };
}

const SECTIONS = {
  arcanist: async (run) => {
    const rows = {}, casting = [{ id: 'foe_casting' }], builds = ['rod:necromancer+rune:null', 'staff:fire+rune:null', 'sword:execute+rune:null', 'dagger:blink+rune:null'].filter((name) => items[`equip_${name.split(':')[0]}_t3`].allowedOffHandTypes?.includes('rune'));
    await Promise.all(builds.flatMap((weapon) => [["level's Mastery"], ['Mastery 20', 20]].flatMap(([points, full]) => [['without'], ['when it casts', casting], ['always', [{ id: 'always' }]]].map(async ([name, line]) => {
      const got = await run({ kind: 'arcanist', weapon, points: full, line, hours: Number(process.env.HOURS || 3) });
      rows[`${weapon}, ${points}, ${name}`] = { 'XP/h': cell(summary(got, 'xp')), 'deaths/h': cell(summary(got, 'deaths')), 'potions/h': cell(summary(got, 'potions')), 'silences a fight': cell(summary(got, 'silences')), 'Null Runes a fight': cell(summary(got, 'runes')), 'damage of its arrows a fight': cell(summary(got, 'arrows')) };
    }))));
    console.log('\nMoonleaf Arcanist (41) alone against a Rune user at 45: the line of Null Rune'); console.table(Object.fromEntries(Object.entries(rows).sort()));
  },
  solo: async (run) => {
    const rows = {};
    await Promise.all(HUNTS.flatMap(([name, level, map]) => ['rod:light', 'rod:necromancer', 'rod:healer'].map(async (weapon) => { const got = await run({ kind: 'hunt', weapon, level, map }); rows[`${name}, ${weapon}`] = Object.fromEntries(['xp', 'deaths', 'potions', 'fights'].map((key) => [`${key}/h`, cell(summary(got, key))])); })));
    console.log('\nAlone, full tree (rod:light: the tree before the branches)'); console.table(Object.fromEntries(Object.entries(rows).sort()));
  },
  essences: async (run) => {
    const { SETS } = require('./measure-essences'), full = SETS.rod.map((id) => `essence_${id}`), rows = {};
    await Promise.all(['rod:light', 'rod:necromancer'].map(async (weapon) => { const [none, set, wraith] = (await Promise.all([[], full, ['essence_wraith']].map((essences) => run({ kind: 'hunt', weapon, level: 45, map: 'kwaioua_forest_7', essences })))).map((got) => summary(got, 'xp')); rows[weapon] = { none: cell(none), set: cell(set), gain: share(set.mean, none.mean), 'Wraith alone': share(wraith.mean, none.mean) }; }));
    console.log('\nEssences, level 45, Kwaiouá 7 (XP per hour)'); console.table(rows);
  },
  party: async (run) => {
    const rows = {};
    await Promise.all(Object.entries(PARTIES).map(async ([name, builds]) => { const got = await run({ kind: 'party', builds, level: 56, map: 'forest_ruins_0', masteryLevel: 20 }); rows[name] = Object.fromEntries(['xp', 'deaths', 'wipes', 'revived', 'potions', 'fights'].map((key) => [`${key}/h`, cell(summary(got, key))])); }));
    console.log('\nParty of three, level 56, Forest Ruins 0, T3 gear (XP per member; each death also costs up to 2% of a level)'); console.table(Object.fromEntries(Object.keys(PARTIES).map((name) => [name, rows[name]])));
  },
  guard: async (run) => {
    const rows = {}, pair = ['staff:ice', 'sword:before+shield:guard'], cases = { 'two foes start beside the Staff': [pair, ['flamingtreant', 'rootboundbrute'], true], 'three against three': [[...pair, 'bow:rain']] };
    await Promise.all(Object.entries(cases).flatMap(([size, [builds, foes, caught]]) => [[true, "level's Mastery"], [false, 'Mastery 20']].flatMap(([own, points]) => [[['provoke', 'guardian_link'], 'neither'], [['guardian_link'], 'Provoke'], [[], 'Provoke and Guardian Link']].map(async ([drop, page]) => {
      const got = await run({ kind: 'party', builds, level: 45, map: 'kwaioua_forest_7', masteryLevel: 20, own, drop, watch: 0, foes, caught, hours: Number(process.env.HOURS || 2) });
      rows[`${size}, ${points}, ${page}`] = { 'blows aimed at the Staff': cell({ mean: 100 * summary(got, 'aimed').mean, error: 100 * summary(got, 'aimed').error }) + '%', 'damage to it per fight': cell(summary(got, 'hurt')), 'its deaths/h': cell(summary(got, 'watched')), 'XP/h each': cell(summary(got, 'xp')), 'potions/h': cell(summary(got, 'potions')) };
    }))));
    console.log('\nA Staff behind a Sword and Shield (Guard branch), level 45, Kwaiouá 7. Lines of the guard: attack whoever aims at the Staff; Provoke on the same condition; Guardian Link on an ally without it'); console.table(Object.fromEntries(Object.entries(rows).sort()));
  },
};

if (process.argv[2] === '--child') process.on('message', (job) => process.send(job.kind === 'party' ? runParty(job) : job.kind === 'arcanist' ? arcanist(job) : hunt(job)));
else main().catch((error) => { console.error(error); process.exit(1); });

async function main() {
  const names = process.argv.length > 2 ? process.argv.slice(2) : ['solo', 'essences', 'party'];
  for (const name of names) if (!SECTIONS[name]) throw new Error(`Unknown section "${name}". Use: ${Object.keys(SECTIONS).join(', ')}`);
  const queue = [], idle = [];
  const children = Array.from({ length: 10 }, () => { const child = fork(path.resolve(__filename), ['--child']); child.on('exit', (code) => { if (code) { console.error('A measuring process failed'); process.exit(1); } }); idle.push(child); return child; });
  const pump = () => { while (queue.length && idle.length) { const child = idle.pop(), { job, resolve } = queue.shift(); child.once('message', (result) => { idle.push(child); resolve(result); pump(); }); child.send(job); } };
  const run = (job) => Promise.all(Array.from({ length: SEEDS }, (_, index) => new Promise((resolve) => { queue.push({ job: { ...job, seed: `rod:${index}` }, resolve }); pump(); })));
  await Promise.all(names.map((name) => SECTIONS[name](run)));
  children.forEach((child) => child.disconnect());
}
