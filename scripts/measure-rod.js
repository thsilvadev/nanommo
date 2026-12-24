#!/usr/bin/env node
// What the Rod's two branches are worth, on the real battle engine and current catalogues.
//   node scripts/measure-rod.js [solo] [essences] [party]      (needs `pnpm --filter @nanommo/shared build`; about a minute and a half)
// solo: the full tree against the one before the branches, at 37 and 45. essences: the full set of measure-essences.js.
// party: three in Forest Ruins 0 at 56, with a healer against a third damage dealer. SEEDS=8 HOURS=8 narrows the error (± is two standard errors).
const path = require('node:path');
const { fork } = require('node:child_process');
const m = require('./measure-progression');
const { shared: s, items, maps, monsters, statusEffectDefs, monsterSkillDefs } = m;
const SEEDS = Number(process.env.SEEDS || 6), HOURS = Number(process.env.HOURS || 5);
const mastery = (level) => Object.fromEntries(Object.keys(m.BUILDS).concat('shield', 'rune').map((id) => [id, s.MASTERY_LEVEL_XP_THRESHOLDS[level]]));

const allyBelow = (value) => [{ id: 'ally_hp', params: { comparator: 'lt', unit: 'percent', value } }];
const skill = (skillId, conditions, target) => ({ conditions, action: { id: 'use_skill', target, params: { skillId, target } }, enabled: true });
function partyPage(snapshot) {
  const page = m.gambitFor(snapshot, 56, true, true);
  if (!snapshot.skills.life_blow) return page;
  return [skill('life_blow', [{ id: 'ally_has_status', params: { status: 'ko' } }], 'ally'), ...page.slice(0, 2), skill('saviors_martyr', allyBelow(50), 'ally'), skill('light_of_heaven', allyBelow(70), 'ally'), ...page.slice(2).filter((line) => line.action.params?.skillId !== 'light_of_heaven')]
    .map((line, index) => ({ ...line, priority: index + 1 }));
}

/** Three members hunting in a row. A member who falls costs the party a minute, the walk back. XP is per member. */
function runParty({ builds, level, map, seed, masteryLevel }) {
  const rng = new s.Mulberry32(seed), pool = maps[`map_${map}`].monsters, total = pool.reduce((sum, row) => sum + row.presenceRate, 0);
  const members = builds.map((name, index) => { const base = m.snapshotFor(name, level, mastery(masteryLevel)); return { id: `c${index}`, base, gambits: { lines: partyPage(base) }, hp: base.maxHp, sp: base.maxSp, cooldowns: {}, statuses: [] }; });
  const definitions = { items, skills: monsterSkillDefs, statuses: statusEffectDefs };
  let time = 0, xp = 0, deaths = 0, wipes = 0, fights = 0, used = 0, revived = 0;
  for (; time < HOURS * 3600 && fights < 3000; fights++) {
    const search = 3 + rng.next() * 4, regens = Math.floor(search / 5 + rng.next());
    time += search;
    const startMs = Math.round(time * 1000), actors = [], potions = { [`pot_hp_${m.potions(level)}`]: 99, [`pot_sp_${m.potions(level)}`]: 99, antidote: 99 };
    members.forEach((member, index) => {
      const { base } = member;
      const snapshot = { ...base, characterId: member.id, characterName: member.id, hp: Math.min(base.maxHp, member.hp + regens * base.hpRegenPerTenTicks), sp: Math.min(base.maxSp, member.sp + regens * base.spRegenPerTenTicks),
        statusEffects: s.statusEffectsForBattle(member.statuses, startMs, 500), cooldowns: Object.fromEntries(Object.entries(member.cooldowns).map(([key, ticks]) => [key, ticks - Math.round(search * 2)]).filter(([, ticks]) => ticks > 0)) };
      actors.push({ id: member.id, name: member.id, orderIndex: index, kind: 'character', team: 'a', position: { row: 0, column: 0 }, snapshot, gambits: member.gambits, inventory: { ...potions } });
      let roll = rng.next() * total;
      const def = monsters[(pool.find((row) => (roll -= row.presenceRate) < 0) ?? pool[0]).monsterId];
      actors.push({ id: `monster:${member.id}:0`, name: def.name, definitionId: def.id, ...(def.rank ? { rank: def.rank } : {}), orderIndex: index, principalActorId: member.id, encounterRole: 'principal', kind: 'monster', team: 'b', position: { row: 0, column: 9 },
        snapshot: s.BattleEngine.buildMonsterSnapshot(def), gambits: def.gambit ?? def.gambits ?? [], inventory: {}, attackIntervalTicks: Number(def.atkSpeedTicks ?? 6), damageTakenMultiplier: def.damageTakenMultiplier, weaponCategoryDamageTakenMultiplier: def.weaponCategoryDamageTakenMultiplier });
    });
    const servants = s.servantTemplates(actors, (id) => monsters[id]);
    const result = s.simulateBattleV2({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1, foesFleeAtTick: s.ENDLESS_FIGHT_TICKS, seed: `${seed}:${fights}`, tickDurationMs: 500,
      definitions: { ...definitions, ...(servants ? { servants } : {}) }, actors: s.placeBattleActors(actors) });
    time += result.durationTicks / 2;
    const alive = members.filter((member) => result.actorsAfter[member.id].hp > 0), escaped = new Set(result.escapedActorIds ?? []);
    revived += result.events.filter((event) => event.type === 'revive' || event.payload?.reason === 'revive').length;
    if (result.outcome === 'win' && alive.length) xp += actors.filter((actor) => actor.kind === 'monster' && !escaped.has(actor.id)).reduce((sum, actor) => sum + monsters[actor.definitionId].xpReward, 0) / members.length; // the share of the fallen goes to the others
    if (!alive.length) wipes++;
    if (alive.length < members.length) time += 60;
    for (const member of members) {
      const after = result.actorsAfter[member.id];
      for (const [id, count] of Object.entries(potions)) used += count - Number(after.inventory?.[id] ?? 0);
      if (after.hp <= 0) { deaths++; Object.assign(member, { hp: member.base.maxHp, sp: member.base.maxSp, cooldowns: {}, statuses: [] }); continue; }
      Object.assign(member, { hp: after.hp, sp: after.sp, cooldowns: after.cooldowns ?? {}, statuses: s.persistStatusEffectsAtCheckpoint(after.statusEffects ?? [], Math.max(0, result.durationTicks - 1), startMs + Math.max(1, result.durationTicks) * 500, 500) });
    }
  }
  const h = time / 3600;
  return { xp: xp / h, deaths: deaths / h, wipes: wipes / h, potions: used / h, fights: fights / h, revived: revived / h };
}

const PARTIES = { 'sword, bow, healer': ['sword', 'bow', 'rod:healer'], 'sword, bow, greatsword': ['sword', 'bow', 'greatsword'], 'sword, bow, dagger': ['sword', 'bow', 'dagger'], 'sword, bow, necromancer': ['sword', 'bow', 'rod:necromancer'] };
const HUNTS = [['37, Caetê 3', 37, 'caete_3'], ['45, Kwaiouá 7', 45, 'kwaioua_forest_7']];
const summary = (rows, key) => { const mean = rows.reduce((sum, row) => sum + row[key], 0) / rows.length; return { mean, error: 2 * Math.sqrt(rows.reduce((sum, row) => sum + (row[key] - mean) ** 2, 0) / Math.max(1, rows.length - 1) / rows.length) }; };
const cell = ({ mean, error }) => (mean >= 100 ? `${Math.round(mean)} ±${Math.round(error)}` : `${mean.toFixed(2)} ±${error.toFixed(2)}`);
const share = (value, base) => `${value >= base ? '+' : ''}${(100 * (value / base - 1)).toFixed(0)}%`;
const hunt = ({ weapon, level, map, essences, seed }) => m.hunt(weapon, level, HOURS, mastery(20), seed, { map: maps[`map_${map}`], carry: true, antidote: true, essences });

const SECTIONS = {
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
};

if (process.argv[2] === '--child') process.on('message', (job) => process.send(job.kind === 'party' ? runParty(job) : hunt(job)));
else main().catch((error) => { console.error(error); process.exit(1); });

async function main() {
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SECTIONS);
  for (const name of names) if (!SECTIONS[name]) throw new Error(`Unknown section "${name}". Use: ${Object.keys(SECTIONS).join(', ')}`);
  const queue = [], idle = [];
  const children = Array.from({ length: 10 }, () => { const child = fork(path.resolve(__filename), ['--child']); child.on('exit', (code) => { if (code) { console.error('A measuring process failed'); process.exit(1); } }); idle.push(child); return child; });
  const pump = () => { while (queue.length && idle.length) { const child = idle.pop(), { job, resolve } = queue.shift(); child.once('message', (result) => { idle.push(child); resolve(result); pump(); }); child.send(job); } };
  const run = (job) => Promise.all(Array.from({ length: SEEDS }, (_, index) => new Promise((resolve) => { queue.push({ job: { ...job, seed: `rod:${index}` }, resolve }); pump(); })));
  await Promise.all(names.map((name) => SECTIONS[name](run)));
  children.forEach((child) => child.disconnect());
}
