#!/usr/bin/env node
// Minutes of chained hunting to reach each level, per weapon, on the real battle engine and current catalogues.
//   node scripts/measure-progression.js [--every-level] [weapon[:path] ...]      (needs `pnpm --filter @nanommo/shared build`)
//   node scripts/measure-progression.js --at LEVEL [--full] [build ...]   XP per hour of every build, with SP potions, against the median and the design
//   node scripts/measure-progression.js --gold [build ...]                gold per hour of the physical weapons, with SP potions and without
// Also prints the character level at which each weapon's Mastery reaches 5, 10, 15 and 20.
// A build is weapon[:path][+offhand[:path]], such as sword:execute+shield:attack; a path is a way down a branching tree (PATHS below).
// --at uses the Mastery a player has at that level (MASTERY_AT below); --full gives 20 in both hands. SEEDS=6 HOURS=3 are its defaults.
// MEASURE_DAMAGE=1: 80% of the attribute points in STR (or INT) and 20% in VIT, instead of the mixed BUILDS.
// Assumes: recommended map, HP potion at 40%, unlimited potions, on-time shop gear without rolls, always fed.
// MEASURE_REALISTIC=1: statuses last between fights and the Gambit uses Antidotes. MEASURE_SEED=x: another draw.
// MEASURE_SP_POTIONS=1: every weapon drinks SP potions below 30%, not only Staff and Rod.
// Leaves out: travel, gathering, cooking, party, raids. About 1 minute for the six weapons, one process each.
const path = require('node:path');
const os = require('node:os');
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
// MEASURE_TWEAK='{"power_strike":{"cooldownTicks":24,"effect":{"flatPerRank":45}}}' tries numbers before they are in the catalogue, in every measuring script.
for (const [id, { effect, ...rest }] of Object.entries(JSON.parse(process.env.MEASURE_TWEAK ?? '{}'))) { Object.assign(skills[id], rest); Object.assign(skills[id].effect, effect); }
const monsterSkillDefs = byId(trees.monsterSkills);
const statusEffectDefs = byId(json('status_effects.json').statusEffects);
const ESSENCE_DEFS = { item: (id) => items[id], skill: (id) => s.essenceSkillDefinition(trees, id) };
const curve = json('char_xp_curve.json');
const vendor = json('npc_vendor.json');
const stock = Object.fromEntries(vendor.sellStock.map((row) => [row.itemId, row.price]));
/** What the vendor pays: his share of the base price, never above that share of what he sells it for. */
const itemPrice = (id) => { const share = vendor.buyRatePercent / 100, pay = Math.floor(Number(items[id]?.marketBasePrice ?? items[id]?.sellPriceToVendor ?? 0) * share); return stock[id] ? Math.min(pay, Math.floor(stock[id] * share)) : pay; };
const poolPrice = (() => { const pool = Object.values(items).filter((item) => ['consumable', 'food'].includes(item.type)); return pool.reduce((sum, item) => sum + itemPrice(item.id), 0) / pool.length; })();
const globalDrops = json('global_item_drops.json').drops;
/** NPC gold one kill is worth on average: averages, not rolls, so a rare drop does not blur the comparison. */
const dropGold = (monster) => (monster.drops ?? []).reduce((sum, row) => sum + row.chance * (row.itemId === s.CONSUMABLE_POOL_SENTINEL ? poolPrice : itemPrice(row.itemId)), 0)
  + globalDrops.reduce((sum, row) => sum + Math.min(row.maxChancePercent, row.baseChancePercent + (monster.level - row.baseMonsterLevel) * row.perLevelIncreasePercent) / 100 * itemPrice(row.itemId), 0);
/** What a used item costs: the vendor's price; for one he does not sell, what he would have paid for it. */
const itemCost = (id) => stock[id] ?? itemPrice(id);
const xpToNext = (level) => curve.find((row) => row.level === level).xpToNext;

const BUILDS = {
  dagger: { off: 'dagger', split: { str: 0.45, agi: 0.35, vit: 0.2 } },
  sword: { off: 'shield', split: { str: 0.5, agi: 0.2, vit: 0.3 } },
  greatsword: { split: { str: 0.55, agi: 0.15, vit: 0.3 } },
  bow: { split: { str: 0.4, dex: 0.3, agi: 0.1, vit: 0.2 } },
  staff: { split: { int: 0.6, dex: 0.25, vit: 0.15 }, caster: true },
  rod: { off: 'rune', split: { int: 0.55, dex: 0.2, vit: 0.25 }, caster: true },
};
// Ranks in the order a player buys them. Every path spends 20 points; what comes last is what Mastery 16 to 20 adds.
const PATHS = {
  dagger: {
    assassin: [['double_strike', 5], ['blinkstrike', 3], ['shadow_step', 3], ['venom_blade', 5], ['blinkstrike', 5], ['shadow_step', 5]],
    blink: [['double_strike', 5], ['blinkstrike', 5], ['shadow_step', 3], ['venom_blade', 5], ['shadow_step', 5]],
    thief: [['double_strike', 5], ['blinkstrike', 3], ['steal', 4], ['shadow_step', 3], ['blinkstrike', 5], ['shadow_step', 5], ['throatchaser', 3]],
  },
  staff: {
    ice: [['fire_ball', 5], ['fire_blast', 1], ['ice_bolt', 5], ['frost_heart', 5], ['blizzard', 4]],
    fire: [['fire_ball', 5], ['fire_blast', 5], ['blink', 2], ['fire_wall', 4], ['ice_bolt', 4]],
  },
  rod: {
    necromancer: [['light_of_heaven', 5], ['wisp_flow', 5], ['madness', 3], ['necromastery', 2], ['necromancer', 3], ['madness', 5]],
    healer: [['light_of_heaven', 5], ['wisp_flow', 3], ['dispel', 2], ['saviors_martyr', 2], ['life_blow', 5], ['wisp_flow', 5], ['saviors_martyr', 3]],
    light: [['light_of_heaven', 5], ['wisp_flow', 5]], // the tree before the branches
  },
  sword: {
    execute: [['swordsmanship', 5], ['power_strike', 5], ['sunder', 3], ['execute', 4], ['rally', 3]],
    rupture: [['swordsmanship', 5], ['power_strike', 5], ['riposte', 3], ['rupture', 5], ['riposte', 4], ['sunder', 1]],
    before: [['swordsmanship', 5], ['power_strike', 5]], // the tree before the branches
  },
  greatsword: {
    whirlwind: [['brutality', 5], ['heavy_swing', 5], ['whirlwind', 5], ['blood_rage', 3], ['last_stand', 2]],
    earthbreaker: [['brutality', 5], ['heavy_swing', 5], ['whirlwind', 5], ['earthbreaker', 4], ['blood_rage', 1]],
    reaper: [['brutality', 5], ['heavy_swing', 5], ['blood_rage', 3], ['last_stand', 2], ['reaper', 4], ['blood_rage', 4]],
    before: [['brutality', 5], ['heavy_swing', 5]],
  },
  bow: {
    rain: [['fearless_focus', 5], ['violent_shot', 3], ['concentration', 2], ['arrow_rain', 5], ['pinning_shot', 3], ['hunters_mark', 2]],
    piercing: [['fearless_focus', 5], ['violent_shot', 3], ['pinning_shot', 3], ['hunters_mark', 2], ['piercing_shot', 5], ['pinning_shot', 4], ['hunters_mark', 3]],
    before: [['fearless_focus', 5], ['violent_shot', 5]],
  },
  shield: {
    attack: [['shield_bash', 5], ['war_cry', 3], ['shield_charge', 3], ['shield_throw', 5], ['shield_charge', 5], ['war_cry', 5]],
    guard: [['shield_bash', 5], ['war_cry', 3], ['provoke', 3], ['guardian_link', 4], ['bulwark', 3], ['war_cry', 5]],
    before: [['shield_bash', 5], ['war_cry', 5]],
  },
  rune: {
    barrier: [['arcane_dynamo', 5], ['magic_barrier', 5]],
    null: [['arcane_dynamo', 5], ['magic_barrier', 3], ['null_rune', 3], ['mana_burn', 4], ['magic_barrier', 5], ['elemental_infusion', 3]],
    overload: [['arcane_dynamo', 5], ['magic_barrier', 3], ['elemental_infusion', 3], ['overload', 4], ['magic_barrier', 5], ['time_rune', 3]],
    time: [['arcane_dynamo', 5], ['magic_barrier', 5], ['time_rune', 5], ['elemental_infusion', 3]],
  },
};
// A path that asks for other attributes and clothes than its weapon's.
/** MEASURE_DAMAGE=1: whoever plays for XP alone, 80% in the attribute of the damage and 20% VIT, instead of the mixed splits of BUILDS. */
const damageSplit = ({ caster }) => ({ [caster ? 'int' : 'str']: 0.8, vit: 0.2 });
const VARIANTS = { 'bow:piercing': { split: { int: 0.55, dex: 0.3, vit: 0.15 }, caster: true } };
/** `weapon[:path][+offhand[:path]]`, as sword:execute+rune:overload. Without a path, the first of its weapon. */
const splitName = (name) => {
  const [[weapon, path], [off, offPath] = []] = name.split('+').map((part) => part.split(':'));
  const first = (category) => Object.keys(PATHS[category] ?? {})[0];
  const build = { ...BUILDS[weapon], ...VARIANTS[`${weapon}:${path ?? first(weapon)}`] };
  if (process.env.MEASURE_DAMAGE) build.split = damageSplit(build);
  const hand = off ?? build.off;
  return { weapon, path: path ?? first(weapon), build: { ...build, off: hand }, offPath: offPath ?? first(hand) };
};
const known = (name) => { const { weapon, path, build, offPath } = splitName(name); return !!BUILDS[weapon] && !!PATHS[weapon][path] && (!build.off || (!!PATHS[build.off]?.[offPath] && items[`equip_${weapon}_t3`].allowedOffHandTypes?.includes(build.off) === true)); };
// The route of 2026-12-25, by the north. MEASURE_SOUTH=1 hunts Gods Bridge and Iporá from 18 to 26 instead: better for the Bow, whose arrows the Needleback dodges.
const MAP_BY_LEVEL = [[45, 'kwaioua_forest_4'], [42, 'kwaioua_forest_7'], [39, 'caete_3'], [36, 'caete_5'], [33, 'kwaioua_forest_6'], [30, 'caete_4'],
  [27, 'kwaioua_forest_0'],
  ...(process.env.MEASURE_SOUTH ? [[23, 'ipora_beach_1'], [20, 'ipora_beach_0'], [18, 'gods_bridge']] : [[24, 'wastelands_2'], [21, 'wastelands_1'], [18, 'wastelands_0']]), [13, 'menace_hills_3'],
  [10, 'menace_hills_0'], [8, 'green_grounds_4'], [5, 'green_grounds_1'], [1, 'green_grounds_0']];
const mapFor = (level) => maps[`map_${MAP_BY_LEVEL.find(([from]) => level >= from)[1]}`];
// What a player really wears: T1 from the shop, T2 drops from 18 on, T3 from 35 on (level requirements 18 / 35).
const tier = (level) => (level >= 35 ? 3 : level >= 18 ? 2 : 1);
const potions = (level) => (level < 13 ? 'small' : level < 30 ? 'medium' : 'large');

/** What this many points buy on the way down a path. */
function ranksFor(category, points, path) {
  const ranks = {};
  for (const [id, upTo] of PATHS[category][path]) {
    const spent = Math.min(points, upTo - (ranks[id] ?? 0));
    for (const gate of s.skillGates(skills[id])) if (spent > 0 && !(ranks[gate.skillId] >= gate.rank)) throw new Error(`${id} needs ${gate.skillId} ${gate.rank}`);
    if (spent > 0) { ranks[id] = (ranks[id] ?? 0) + spent; points -= spent; }
  }
  return ranks;
}

/** `chosenRanks` replaces what the Mastery would have bought. `essences`: ids of the essences in the worn pieces. */
function snapshotFor(name, level, mastery, chosenRanks, essences = []) {
  const { weapon, path, build: { off, split, caster }, offPath } = splitName(name);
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
  const ranks = { ...chosenRanks };
  if (!chosenRanks) for (const [category, way] of [[weapon, path], ...(off && off !== weapon ? [[off, offPath]] : [])]) Object.assign(ranks, ranksFor(category, s.masteryLevelForXp(mastery[category] ?? 0), way));
  const essence = s.resolveEssences([{ item: { id: 'worn' }, instanceData: { essences } }], ESSENCE_DEFS);
  s.addEssenceStats(equipment, essence.stats);
  attributes.str += 6 * (ranks.brutality ?? 0);
  const derived = s.BattleEngine.calculateDerivedStats(level, attributes, equipment);
  const skillDefs = Object.fromEntries(Object.entries(ranks).map(([id, rank]) => [id, { ...s.resolveRankScaledSkill(skills[id], rank), masteryRank: rank }]));
  s.addGrantedSkills(skillDefs, essence, ESSENCE_DEFS.skill);
  for (const { id, level: granted } of essence.skills) if (skillDefs[id] && granted > (ranks[id] ?? 0)) { ranks[id] = granted; skillDefs[id] = { ...s.resolveRankScaledSkill(skillDefs[id], granted), masteryRank: granted }; }
  const hands = [{ slot: 'mainHand', category: weapon, twoHanded: !off }, ...(off ? [{ slot: 'offHand', category: off, twoHanded: false }] : [])];
  const moveSpeed = 50 + level + (tier(level) === 3 ? 30 : tier(level) === 2 ? 15 : level >= 3 ? 10 : 0) + (essence.stats.moveSpeed ?? 0);
  const bow = weapon === 'bow';
  return { elementalRulesVersion: 1, ...derived, ...attributes, hp: derived.maxHp, sp: derived.maxSp, moveSpeed, moveSpeedBase: moveSpeed, characterId: 'c', characterName: 'c',
    // Staff and Rod: MEASURE_MAGIC_BASIC=1 reproduces the rule before the 2026-12 foundation.
    basicAttackDamageType: bow ? 'ranged' : caster && process.env.MEASURE_MAGIC_BASIC ? 'magic' : 'melee', basicAttackRange: bow ? 8 : 0, combatStyle: bow || caster ? 'ranged' : 'melee',
    skillDefs, skills: ranks, equippedWeaponTypes: hands.map((hand) => hand.category), masteryEquipment: hands,
    hpRegenPerTenTicks: derived.hpRegenPerTenTicks + 4, spRegenPerTenTicks: derived.spRegenPerTenTicks + 1, ...s.essenceSnapshot(essence) };
}

// Bought once in minutes, or fuel of their own: they do not set when to drink.
const RARE = ['concentration', 'magic_barrier', 'null_rune', 'fire_blast', 'blizzard'];
/** When the page drinks SP: below 30%, or below what its dearest usual skill costs if that is more (a fighter's 148 SP at 45). */
const spLine = (snapshot) => Math.max(30, Math.min(80, Math.ceil(100 * Math.max(0, ...Object.entries(snapshot.skillDefs).filter(([id]) => !RARE.includes(id)).map(([, skill]) => Number(skill.spCost ?? 0))) / snapshot.maxSp)));
/** The cheapest SP potion that fills the bar from there; the one of the level if none does. */
const spPotion = (snapshot, level) => { const wanted = snapshot.maxSp * (1 - spLine(snapshot) / 100); const sizes = ['small', 'medium', 'large']; const own = sizes.indexOf(potions(level)); return `pot_sp_${sizes.slice(0, own).find((size) => items[`pot_sp_${size}`].effect.amount >= wanted) ?? sizes[own]}`; };

/** One page for every build: a line only exists when its skill was bought. `sp`: SP potions, see spLine. */
function gambitFor(snapshot, level, sp, antidote) {
  const below = (id, value) => [{ id, params: { comparator: 'lt', unit: 'percent', value } }];
  const use = (kind) => ({ id: 'use_item', params: { itemId: kind === 'sp' ? spPotion(snapshot, level) : `pot_hp_${potions(level)}` } });
  const lines = [{ conditions: below('self_hp', 40), action: use('hp') }];
  if (antidote) lines.push({ conditions: [{ id: 'self_has_status', params: { status: 'poison' } }], action: { id: 'use_item', params: { itemId: 'antidote' } } });
  if (snapshot.skills.light_of_heaven) lines.push({ conditions: below('self_hp', 50), action: { id: 'use_skill', target: 'self', params: { skillId: 'light_of_heaven', target: 'self' } } });
  if (sp) lines.push({ conditions: below('self_sp', spLine(snapshot)), action: use('sp') });
  const always = [{ id: 'always' }];
  const inRange = (value) => [{ id: 'foe_in_range', params: { value } }];
  const cast = (skillId, conditions, target, skillRank) => { if (snapshot.skills[skillId] >= (skillRank ?? 1)) lines.push({ conditions, action: { id: 'use_skill', ...(target ? { target } : {}), params: { skillId, ...(target ? { target } : {}), ...(skillRank ? { skillRank } : {}) } } }); };
  const missing = (who, status) => [{ id: `${who}_missing_status`, params: { status } }];
  cast('essence_regenerate', below('self_hp', 50), 'self');
  cast('essence_magic_reflection', always, 'self');
  cast('essence_moonhush', [{ id: 'foe_casting' }]);
  cast('essence_sting', [{ id: 'self_missing_status', params: { status: 'tip_of_pain' } }], 'self');
  cast('essence_enraged_strike', always);
  cast('essence_ground_slam', inRange(0));
  cast('venom_blade', always, 'self');
  cast('steal', always);
  cast('shadow_step', below('self_hp', 40), 'self'); // the HP potion above it is on cooldown
  cast('throatchaser', [{ id: 'foe_casting' }]);
  cast('frost_heart', below('self_hp', 35), 'self');
  cast('blink', inRange(0), 'self');
  cast('fire_wall', inRange(1)); cast('fire_wall', inRange(0));
  cast('blizzard', inRange(0));
  cast('necromastery', [{ id: 'foe_has_status', params: { status: 'ko' } }]);
  cast('necromancer', always, 'self');
  cast('madness', always, 'self');
  cast('bulwark', [{ id: 'self_has_status', params: { status: 'stun' } }], 'self'); // alone, its other uses are for a party
  cast('null_rune', [{ id: 'foe_casting' }], 'self');
  if (snapshot.maxSp >= 400) cast('magic_barrier', missing('self', 'magic_barrier'), 'self'); // 250 SP: a fighter's bar does not hold it
  cast('concentration', missing('self', 'concentrated'), 'self');
  cast('blood_rage', missing('self', 'blood_rage'), 'self');
  // The basic attacks of the caster hardly count: an element is for who strikes with its weapon.
  if (snapshot.atk > snapshot.matk) for (const [rank, weak] of [[1, 'fire'], [2, 'water'], [3, 'earth'], [4, 'wind']]) cast('elemental_infusion', [{ id: 'foe_element_weak', params: { element: weak } }], 'self', rank);
  cast('execute', below('foe_hp', 20));
  cast('hunters_mark', [...missing('foe', 'hunters_mark'), { id: 'foe_hp', params: { comparator: 'gt', unit: 'percent', value: 50 } }]);
  cast('sunder', [...missing('foe', 'sunder'), { id: 'foe_hp', params: { comparator: 'gt', unit: 'percent', value: 50 } }]);
  cast('time_rune', always, 'self');
  cast('riposte', inRange(0), 'self');
  cast('reaper', below('foe_hp', 30));
  cast('rupture', [{ id: 'foe_has_status', params: { status: 'bleed', stacks: 3 } }]);
  cast('whirlwind', inRange(0));
  cast('earthbreaker', inRange(0));
  cast('overload', always, 'self');
  for (const skillId of ['shield_charge', 'shield_throw', 'arrow_rain', 'pinning_shot', 'piercing_shot', 'mana_burn']) cast(skillId, always);
  cast('ice_bolt', always); // its short cooldown lets one Fire Ball in between
  for (const skillId of ['power_strike', 'heavy_swing', 'blinkstrike', 'wisp_flow', 'fire_ball']) cast(skillId, always);
  lines.push({ conditions: [{ id: 'always' }], action: { id: 'attack' } });
  return lines.map((line, index) => ({ ...line, priority: index + 1 }));
}

/**
 * Rates per hour while hunting at a fixed level. `carry` takes statuses (poison, Antidote Ward) into the next fight, as the queue does.
 * `sp`: SP potions (casters always). `ranks`: instead of what the Mastery buys. `essences`: worn ones. `page(lines)` may rewrite the Gambit.
 * `tweak(snapshot)` tries a number before it is in the catalogue. `onFight(result, monster)` sees every fight.
 */
function hunt(weapon, level, hours, mastery, seed, { map = mapFor(level), antidote = false, carry = false, sp: spPotions = !!splitName(weapon).build.caster, ranks, essences, page, tweak, onFight } = {}) {
  const rng = new s.Mulberry32(seed);
  const base = snapshotFor(weapon, level, mastery, ranks, essences);
  tweak?.(base);
  const lines = gambitFor(base, level, spPotions, antidote);
  const gambit = page ? page(lines).map((line, index) => ({ ...line, priority: index + 1 })) : lines;
  const total = map.monsters.reduce((sum, row) => sum + row.presenceRate, 0);
  const gained = {};
  let time = 0, xp = 0, deaths = 0, used = 0, poisons = 0, antidotes = 0, escapes = 0, fights = 0, loot = 0, spent = 0, spUsed = 0, hp = base.maxHp, sp = base.maxSp, cooldowns = {}, statuses = [];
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
    const inventory = { [`pot_hp_${potions(level)}`]: 99, [spPotion(base, level)]: 99 };
    if (antidote) inventory.antidote = 99;
    if (base.skills.venom_blade) inventory.deadly_poison = 99;
    const result = s.simulateBattleV2Solo(snapshot, monster, gambit, `${seed}:${fight}`, { statusEffectDefs, monsterSkillDefs, itemDefinitions: items, inventory, monsterById: (id) => monsters[id] });
    time += result.durationTicks / 2;
    cooldowns = result.cooldownsAfter;
    for (const row of result.itemsConsumed) { spent += row.quantity * itemCost(row.itemId); if (row.itemId.startsWith('pot_sp')) spUsed += row.quantity; if (row.itemId === 'antidote') antidotes += row.quantity; else if (row.itemId === 'deadly_poison') poisons += row.quantity; else used += row.quantity; }
    const awards = s.calculateMasteryXpAwards({ header: { characterSnapshot: snapshot }, events: result.log.events }, { twoHandedAction: 2, oneHandedAction: 1, shieldOnHit: 1, runeOnHit: 1 });
    for (const [key, value] of Object.entries(awards)) gained[key] = (gained[key] ?? 0) + value;
    onFight?.(result, monster);
    if (result.outcome === 'win') {
      if (result.log.header.escaped?.includes('monster')) escapes++; // an escape pays nothing
      else { xp += s.resolveXpGain(monster, 'win', level); loot += dropGold(monster); }
      hp = result.hpAfter; sp = result.spAfter;
      if (carry) statuses = s.persistStatusEffectsAtCheckpoint(result.statusEffectsAfter ?? [], Math.max(0, result.durationTicks - 1), startMs + Math.max(1, result.durationTicks) * 500, 500);
    }
    else { deaths++; time += 60; hp = base.maxHp; sp = base.maxSp; }
  }
  const h = time / 3600;
  return { xp: xp / h, deaths: deaths / h, potions: used / h, poisons: poisons / h, antidotes: antidotes / h, escapes: escapes / h, fights: fights / h, loot: loot / h, spent: spent / h, gold: (loot - spent) / h, spPotions: spUsed / h, mastery: Object.fromEntries(Object.entries(gained).map(([key, value]) => [key, value / h])) };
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
      for (const [key, value] of Object.entries(rate.mastery)) mastery[key] = s.addMasteryXp(mastery[key] ?? 0, value * spent);
    }
    minutes[level + 1] = Math.round(hours * 60);
    onLevel?.(level + 1, mastery);
  }
  return minutes;
}

const OPTIONS = {
  ...(process.env.MEASURE_REALISTIC ? { carry: true, antidote: true } : {}), // statuses last between fights and the Gambit uses Antidotes
  ...(process.env.MEASURE_SP_POTIONS ? { sp: true } : {}),
};

const MASTERY_STEPS = [5, 10, 15, 20];

// ---- --at and --gold: every build at one level ----
/**
 * Mastery a player has on reaching 30, 37, 45 and 50, from this script with SP potions (2026-12-24): [mixed attributes, MEASURE_DAMAGE].
 * One hand earns half of what two do, so a Dagger with something else in the other hand trails the pair. `melee` and `rod`: the Shield or Rune beside them.
 */
const LEVELS = [30, 37, 45, 50];
const MASTERY_AT = {
  daggers: [[12, 14, 16, 20], [9, 11, 13, 17]], dagger: [[8, 9, 11, 14], [7, 9, 11, 14]], sword: [[8, 9, 10, 14], [7, 8, 10, 12]], greatsword: [[10, 12, 13, 16], [9, 11, 12, 15]],
  bow: [[12, 14, 16, 20], [10, 11, 13, 17]], staff: [[11, 12, 15, 20], [9, 11, 14, 18]], rod: [[11, 13, 16, 20], [11, 12, 16, 20]],
  melee: [[9, 10, 11, 13], [9, 10, 11, 13]], 'beside a rod': [[12, 13, 15, 19], [11, 12, 15, 19]],
};
const ALL = ['dagger:assassin', 'dagger:blink', 'dagger:thief', 'dagger:blink+shield:attack', 'dagger:blink+rune:overload', 'sword:before+shield:before', 'sword:before+shield:attack', 'sword:execute+shield:before', 'sword:rupture+shield:before', 'sword:execute+shield:attack', 'sword:rupture+shield:attack', 'sword:execute+rune:overload',
  'greatsword:before', 'greatsword:whirlwind', 'greatsword:earthbreaker', 'greatsword:reaper', 'bow:before', 'bow:rain', 'bow:piercing', 'staff:ice', 'staff:fire', 'rod:healer', 'rod:necromancer', 'rod:necromancer+rune:overload', 'rod:necromancer+shield:attack'];
/** What the design of 2026-12-23 measured: 45, Kwaiouá 7, full tree, SP potions. */
const DESIGN = { 'bow:rain': 25000, 'bow:piercing': 31000, 'sword:before+shield:before': 38000, 'sword:rupture+shield:before': 45000, 'sword:execute+shield:before': 46000, 'sword:before+shield:attack': 48000, 'greatsword:before': 31000, 'greatsword:whirlwind': 42000, 'greatsword:reaper': 45000, 'rod:necromancer': 14000 };
const SEEDS = Number(process.env.SEEDS || 6), HOURS = Number(process.env.HOURS || 3);
/** Mastery XP of a build at a level, or `points` in both hands. */
function masteryAt(level, name, points) {
  const { weapon, build: { off } } = splitName(name), own = (row) => MASTERY_AT[row][process.env.MEASURE_DAMAGE ? 1 : 0][LEVELS.indexOf(level)];
  const levels = { [weapon]: own(off === 'dagger' && weapon === 'dagger' ? 'daggers' : weapon), ...(off && off !== weapon ? { [off]: off === 'dagger' ? own('dagger') : own(weapon === 'rod' ? 'beside a rod' : 'melee') } : {}) };
  return Object.fromEntries(Object.entries(levels).map(([id, level]) => [id, s.MASTERY_LEVEL_XP_THRESHOLDS[points ?? level]]));
}
/** Mean of a number over the seeds, and two standard errors of it. */
const summary = (rows, key) => { const mean = rows.reduce((sum, row) => sum + row[key], 0) / rows.length; return { mean, error: 2 * Math.sqrt(rows.reduce((sum, row) => sum + (row[key] - mean) ** 2, 0) / Math.max(1, rows.length - 1) / rows.length) }; };
const cell = ({ mean, error }) => (Math.abs(mean) >= 100 ? `${Math.round(mean)} ±${Math.round(error)}` : `${mean.toFixed(1)} ±${error.toFixed(1)}`);
const median = (values) => { const sorted = [...values].sort((a, b) => a - b); const mid = sorted.length >> 1; return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2; };
/** Runs every job in worker processes of `file` (started with --job; two cores stay free) and gives the results in order. */
function runJobs(file, jobs) {
  const queue = jobs.map((job, index) => ({ job, index })), results = [];
  return Promise.all(Array.from({ length: Math.min(queue.length, Math.max(1, os.cpus().length - 3)) }, () => new Promise((resolve, reject) => {
    const child = fork(file, ['--job']); let index;
    const next = () => { const entry = queue.shift(); if (entry) { index = entry.index; child.send(entry.job); } else { child.disconnect(); resolve(); } };
    child.on('message', (result) => { results[index] = result; next(); }); child.on('exit', (code) => code && reject(new Error('A measuring process failed'))); next();
  }))).then(() => results);
}
const huntJob = ({ name, level, map, points, sp, seed }) => hunt(name, level, HOURS, masteryAt(level, name, points), `at:${level}:${seed}`, { carry: true, antidote: true, sp, ...(map ? { map: maps[`map_${map}`] } : {}) });
async function huntAll(cases) {
  const rows = await runJobs(__filename, cases.flatMap((row) => Array.from({ length: SEEDS }, (_, seed) => ({ ...row, seed }))));
  return cases.map((row, index) => ({ ...row, rates: rows.slice(index * SEEDS, (index + 1) * SEEDS) }));
}
/** The best build of each weapon, by XP. */
const bestOf = (rows) => { const best = {}; for (const row of rows) { const { weapon } = splitName(row.name), xp = summary(row.rates, 'xp').mean; if (!(best[weapon]?.xp >= xp)) best[weapon] = { xp, name: row.name }; } return best; };
async function reportAt(level, names, points) {
  if (!LEVELS.includes(level)) throw new Error(`--at knows the Mastery at ${LEVELS.join(', ')}`);
  const map = level === 45 ? 'kwaioua_forest_7' : undefined;
  const rows = await huntAll(names.map((name) => ({ name, level, map, points, sp: true })));
  const best = bestOf(rows), middle = median(Object.values(best).map((row) => row.xp));
  console.log(`Level ${level}, ${(map ? maps[`map_${map}`] : mapFor(level)).name}, alone, SP potions, attributes ${process.env.MEASURE_DAMAGE ? '80% damage, 20% VIT' : 'mixed (see BUILDS)'}, statuses carried between fights, ${SEEDS} seeds of ${HOURS} h (± two standard errors).`);
  console.log(`Mastery ${points ? `${points} in both hands` : `of that level (column)`}. Best build of each weapon: median ${Math.round(middle)} XP/h`);
  console.table(Object.fromEntries(rows.map(({ name, rates }) => { const xp = summary(rates, 'xp');
    return [name, { best: best[splitName(name).weapon].name === name ? 'best' : '', Mastery: Object.values(masteryAt(level, name, points)).map((value) => s.masteryLevelForXp(value)).join(' + '), 'XP/h': cell(xp), 'of the median': `${Math.round(100 * xp.mean / middle)}%`, ...(points && level === 45 && !process.env.MEASURE_DAMAGE ? { design: DESIGN[name] ?? '', 'against it': DESIGN[name] ? `${Math.round(100 * xp.mean / DESIGN[name] - 100)}%` : '' } : {}), 'deaths/h': cell(summary(rates, 'deaths')), 'potions/h': cell(summary(rates, 'potions')), 'SP potions/h': cell(summary(rates, 'spPotions')) }]; })));
}
async function reportGold(names) {
  const rows = await huntAll([30, 37, 45, 50].flatMap((level) => names.flatMap((name) => [true, false].map((sp) => ({ name, level, sp })))));
  console.log(`Gold per hour: what the vendor pays for the loot (average drops), less potions, antidotes and poison at his price. Recommended map, Mastery of the level, attributes ${process.env.MEASURE_DAMAGE ? '80% damage, 20% VIT' : 'mixed (see BUILDS)'}, food left out. ${SEEDS} seeds of ${HOURS} h.`);
  const table = {};
  for (let index = 0; index < rows.length; index += 2) {
    const [drinks, dry] = rows.slice(index, index + 2); const at = (row, key) => summary(row.rates, key);
    table[`${drinks.level} ${drinks.name}`] = { 'gold/h with SP potions': cell(at(drinks, 'gold')), without: cell(at(dry, 'gold')), 'loot/h with': Math.round(at(drinks, 'loot').mean), 'spent/h with': Math.round(at(drinks, 'spent').mean), 'SP potions/h': cell(at(drinks, 'spPotions')), 'XP/h with': Math.round(at(drinks, 'xp').mean), 'XP/h without': Math.round(at(dry, 'xp').mean) };
  }
  console.table(table);
}

if (require.main !== module) module.exports = { BUILDS, items, maps, monsters, statusEffectDefs, monsterSkillDefs, shared: s, snapshotFor, gambitFor, hunt, measure, potions, tier, itemPrice, dropGold, masteryAt, splitName, runJobs, summary, cell };
else if (process.argv[2] === '--job') process.on('message', (job) => process.send(huntJob(job)));
else if (process.argv[2] === '--child') {
  const reached = {}; // Mastery level -> character level
  const { weapon } = splitName(process.argv[3]);
  const minutes = measure(process.argv[3], process.argv[4], { ...OPTIONS, onLevel: (level, mastery) => { for (const step of MASTERY_STEPS) if (s.masteryLevelForXp(mastery[weapon] ?? 0) >= step) reached[step] ??= level; } });
  process.send({ minutes, reached }); process.disconnect();
}
else {
  const args = process.argv.slice(2);
  const everyLevel = args.includes('--every-level'), at = args.indexOf('--at'), gold = args.includes('--gold'), full = args.includes('--full') ? s.MASTERY_LEVEL_CAP : undefined;
  const atLevel = at < 0 ? undefined : Number(args.splice(at, 2)[1]);
  const named = args.filter((arg) => !['--every-level', '--gold', '--full'].includes(arg));
  const weapons = named.length ? named : Object.keys(BUILDS);
  const levels = everyLevel ? Array.from({ length: 49 }, (_, index) => index + 2) : [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
  for (const weapon of weapons) if (!known(weapon)) { console.error(`Unknown weapon "${weapon}". Use: ${Object.keys(BUILDS).flatMap((id) => [id, ...Object.keys(PATHS[id] ?? {}).map((path) => `${id}:${path}`)]).join(', ')}`); process.exit(1); }
  const report = atLevel ? reportAt(atLevel, named.length ? named : ALL, full) : gold ? reportGold(named.length ? named : ['dagger:assassin', 'sword:execute+shield:attack', 'greatsword:whirlwind', 'bow:rain']) : null;
  if (report) report.catch((error) => { console.error(error); process.exit(1); });
  else Promise.all(weapons.map((weapon) => new Promise((resolve, reject) => {
    const child = fork(__filename, ['--child', weapon, process.env.MEASURE_SEED ?? '']);
    child.on('message', resolve); child.on('exit', (code) => code && reject(new Error(`${weapon} failed`)));
  }))).then((results) => {
    console.table(Object.fromEntries(levels.map((level) => [`L${level}`, { ...Object.fromEntries(weapons.map((weapon, i) => [weapon, results[i].minutes[level]])), median: Math.round(median(results.map((row) => row.minutes[level]))) }])));
    console.log('Character level at which the Mastery is reached');
    console.table(Object.fromEntries(MASTERY_STEPS.map((step) => [`Mastery ${step}`, Object.fromEntries(weapons.map((weapon, i) => [weapon, results[i].reached[step] ?? '50+']))])));
  }).catch((error) => { console.error(error); process.exit(1); });
}
