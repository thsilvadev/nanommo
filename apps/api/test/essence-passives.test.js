// Direct-execution Node test: `node apps/api/test/essence-passives.test.js` (after building shared and api).
// The passive monster essences: what each one gives, how it reaches the sheet and the snapshot, and what it does in a fight.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const S = require(path.join(root, 'packages/shared/dist'));
const { BattleEngine, simulateBattleV2, resolveEssences } = S;

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
const trees = read('skill_trees.json'), items = read('items.json');
const treeSkills = byId(Object.values(trees.trees).flat()), monsterSkills = byId(trees.monsterSkills), essenceSkills = byId(trees.essenceSkills);
const statuses = byId(read('status_effects.json').statusEffects);
const monsters = byId(read('monsters.json').monsters);
const essences = byId(items.essences);
const defs = { item: (id) => essences[id], skill: (id) => essenceSkills[id] };

const tests = [];
const test = (name, run) => tests.push([name, run]);

// ---- helpers ----------------------------------------------------------------------
/** A loadout from essence names, one per piece, at the catalogue's level or another one. */
const worn = (...names) => {
  const level = typeof names.at(-1) === 'number' ? names.pop() : null;
  const at = level ? { ...defs, item: (id) => essences[id] && { ...essences[id], essence: { ...essences[id].essence, skill: { ...essences[id].essence.skill, level } } } } : defs;
  return resolveEssences(names.map((name) => ({ item: { id: `piece_${name}` }, instanceData: { essences: [`essence_${name}`] } })), at);
};
/** The same loadout with every chance at 1, or another number: a scenario made certain. */
const certain = (essence, chance = 1) => ({ ...essence, reactions: essence.reactions.map((r) => ({ ...r, chance })) });
const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 1000, maxSp: 1000, atk: 100, matk: 100, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 150, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const bow = { basicAttackDamageType: 'ranged', basicAttackRange: 8, combatStyle: 'ranged' };
const line = (action, condition = { id: 'always' }) => ({ priority: 1, conditions: [condition], action });
const attack = { lines: [line({ id: 'attack' })] }, idle = { lines: [] };
const cast = (skillId, condition) => ({ lines: [line({ id: 'use_skill', params: { skillId } }, condition)] });
const know = (...list) => { const known = byId(list); return { skills: known, skillDefs: known }; };
const unit = (id, team, column, o = {}, gambits = idle, row = 5) => ({ id, name: id, kind: 'character', team, position: { row, column }, gambits, inventory: {}, snapshot: stats(o) });
const hero = (column, o, gambits, row) => unit('c', 'a', column, o, gambits, row);
const foe = (column, o, gambits, row) => unit('f', 'b', column, o, gambits, row);
const monster = (definitionId, column, o = {}, gambits = [], id = 'm') => ({ ...unit(id, 'b', column, { passiveSkills: monsters[definitionId].passiveSkills ?? [], ...o }), definitionId, kind: 'monster', gambits, attackIntervalTicks: 4 });
const monsterAttack = [{ condition: { type: 'always' }, action: { type: 'attack' } }];
const fight = (actors, { seed = 's', maxTicks = 100, ...more } = {}) => simulateBattleV2({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { skills: monsterSkills, statuses }, actors, ...more,
});
const events = (result, action, test = () => true) => result.events.filter((e) => e.action === action && test(e));
const applied = (result, id, target) => events(result, 'status_apply', (e) => e.payload.statusId === id && (!target || e.targetIds[0] === target));
const hits = (result, actor) => events(result, 'attack', (e) => e.actorId === actor && e.payload.hit);
const reflects = (result) => events(result, 'reflect');
const statusOf = (result, actor, id) => result.events.flatMap((e) => (e.actorStates[actor].statusEffects ?? []).filter((s) => s.type === id));
/** A skill that only leaves a status, always. */
const curse = (id, status, ticks) => ({ id, name: id, kind: 'active', target: 'foe', ranged: true, maxRange: 9, damageType: 'physical', spCost: 1, cooldownTicks: 40, baseCastTicks: 1, effect: { type: 'physical_damage', atkMultiplier: 0, applyStatus: status, statusChance: 1, statusDurationTicks: ticks } });
const bolt = (o = {}) => ({ id: 'bolt', name: 'Bolt', kind: 'active', target: 'foe', ranged: true, maxRange: 9, damageType: 'magical', spCost: 1, cooldownTicks: 4, baseCastTicks: 1, effect: { type: 'magic_damage', matkMultiplier: 1 }, ...o });

// ---- the loadout ------------------------------------------------------------------
test('the plain essences: every stat, cut and flag', () => {
  const plain = {
    slime: { damageTaken: { magic: 0.92, melee: 1.05 } },
    fieldbat: { stats: { moveSpeed: 6 } },
    thornsprout: { stats: { moveSpeed: -8 }, flags: ['rooted'] },
    mudcrawler: { flags: ['halfSlow'] },
    gravelhorn: { damageTaken: { melee: 0.92, ranged: 0.92, magic: 1.05 } },
    mudflatcrocodile: { stats: { atk: 20, attackSpeed: -10 } },
    sandscorpion: { stats: { def: 6 } },
    ridgebreaker: { damageTaken: { melee: 0.94 } },
    saltfangcrab: { stats: { def: 6 }, damageTaken: { fire: 0.8 } },
    kwaiouaranger: { flags: ['rangePlusOne'] },
    giantmantis: { stats: { evasion: 8 } },
    aramaianwarden: { stats: { def: 10 }, flags: ['revealAdjacent'] },
  };
  for (const [name, want] of Object.entries(plain)) assert.deepEqual(worn(name), { stats: {}, damageTaken: {}, flags: [], reactions: [], skills: [], ...want }, name);
});

test('two equal essences count once, different ones add up, and the order of the pieces does not matter', () => {
  assert.deepEqual(worn('sandscorpion', 'sandscorpion').stats, { def: 6 });
  assert.deepEqual(worn('sandscorpion', 'saltfangcrab', 'aramaianwarden').stats, { def: 22 });
  assert.ok(Math.abs(worn('slime', 'gravelhorn', 'ridgebreaker').damageTaken.melee - 1.05 * 0.92 * 0.94) < 1e-12, 'cuts multiply');
  assert.equal(worn('giantspider', 'giantspider').reactions.length, 1);
  const a = worn('giantspider', 'brokensentinel', 'rootboundbrute'), b = worn('rootboundbrute', 'giantspider', 'brokensentinel');
  assert.deepEqual(a, b);
  assert.deepEqual(a.skills[0], { id: 'essence_physical_reflection', level: 1, sourceItemId: 'piece_brokensentinel' });
  // One piece may hold two.
  const both = resolveEssences([{ item: { id: 'p' }, instanceData: { essences: ['essence_slime', 'essence_giantspider', 'gone'] } }], defs);
  assert.deepEqual([both.damageTaken.magic, both.reactions.length], [0.92, 1]);
});

test('every passive of the catalogue has its levels, with the numbers of the spec', () => {
  const levels = (id, key) => essenceSkills[`essence_${id}`].byRank.map((rank) => rank[key]);
  assert.deepEqual(levels('lifesteal', 'healPercent'), [5, 10, 15]);
  assert.deepEqual(levels('channel', 'matkBonus'), [10, 15, 20]);
  assert.deepEqual(levels('flaming_pound', 'chance'), [0.1, 0.2, 0.3]);
  assert.deepEqual(essenceSkills.essence_opening_spear.byRank, [{ damageMultiplier: 2, chance: 0.5, stacks: 1 }, { damageMultiplier: 3, stacks: 3 }, { damageMultiplier: 4, stacks: 5 }]);
  assert.deepEqual(levels('greater_poison', 'chance'), [0.05, 0.1, 0.15]);
  assert.deepEqual(levels('silk_snare', 'chance'), [0.2, 0.3, 0.4]);
  assert.deepEqual(levels('physical_reflection', 'reflectPercent'), [30, 40, 50]);
  assert.deepEqual(levels('spines', 'returnDefPercent'), [20, 30, 40]);
  assert.deepEqual(levels('rage', 'durationTicks'), [10, 20, 30]);
  for (const skill of trees.essenceSkills.filter((s) => s.kind === 'passive')) {
    assert.ok(skill.description && skill.descriptionPt, `${skill.id} says what it does`);
    assert.ok(!/—/.test(skill.description + skill.descriptionPt));
  }
  // The wearer's poison is the Viper's, only rarer.
  const { chance: _a, ...viper } = monsterSkills.monster_skill_greater_poison.reaction;
  assert.deepEqual(essenceSkills.essence_greater_poison.reaction, viper);
  assert.deepEqual(S.validateEssences(items, Object.values(monsters), trees), []);
  const broken = structuredClone(trees); broken.essenceSkills.find((s) => s.id === 'essence_spines').byRank.pop();
  assert.ok(S.validateEssences(items, Object.values(monsters), broken).some((e) => e.includes('essence_spines needs')), 'a passive with a missing level stops the API');
});

// ---- sheet, snapshot, tournament -----------------------------------------------------
const wearing = (...names) => names.map((name, i) => ({ slot: ['head', 'body', 'shoes', 'offHand', 'rune'][i], itemId: `piece_${i}`, instanceData: { essences: [`essence_${name}`] } }));
const dataService = {
  getItemById: (id) => id.startsWith('piece_') ? { id, name: id, type: 'equipment', slot: 'head', fixedStats: { def: 1 } } : essences[id],
  getSkillTrees: () => trees, getSkillsForWeapon: () => [], getStatusEffects: () => Object.values(statuses),
};
test('stats reach the sheet and the fight once, in both places the same', async () => {
  const { EquipmentService } = require('../dist/apps/api/src/modules/equipment/equipment.service');
  const { CharacterService } = require('../dist/apps/api/src/modules/character/character.service');
  const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
  const rows = [...wearing('sandscorpion', 'aramaianwarden', 'giantmantis', 'mudflatcrocodile')];
  const equipment = Object.assign(Object.create(EquipmentService.prototype), { dataService, equippedItemRepo: { find: async () => rows }, getEquipment: async () => rows });
  const totals = await equipment.calculateEquipmentStats('hero');
  const sheet = Object.assign(Object.create(CharacterService.prototype), { dataService }).buildEquipmentStats(rows);
  for (const from of [totals, sheet]) assert.deepEqual([from.def, from.weaponFixedAtk, from.evasionModifier, from.attackSpeedModifier], [4 + 6 + 10, 20, 8, -10]);
  const character = { id: 'hero', name: 'Hero', level: 31, str: 5, agi: 5, dex: 5, vit: 8, int: 5, luk: 5, diet: [], dietLevels: {}, statusEffects: [], activeTempBuffs: [], consumableCooldowns: {} };
  const loadout = { equipmentStats: totals, skills: {}, skillDefs: {}, weaponTypes: [], masteryEquipment: [], movementEquipment: S.movementEquipment(rows, defsOf()), essence: resolveEssences(rows, defsOf()) };
  const snapshot = await Object.create(BattleService.prototype).buildCharacterSnapshot(character, 100, 100, Date.now(), [], loadout, {});
  const derived = BattleEngine.calculateDerivedStats(31, character, totals);
  for (const key of ['atk', 'def', 'evasion', 'attackSpeed']) assert.equal(snapshot[key], derived[key], key);
  assert.deepEqual(snapshot.essence, loadout.essence);
  const bare = await Object.create(BattleService.prototype).buildCharacterSnapshot(character, 100, 100, Date.now(), [], { ...loadout, essence: resolveEssences([], defs) }, {});
  assert.ok(!('essence' in bare), 'no essence worn, no new field');
});
const defsOf = () => ({ item: dataService.getItemById, skill: defs.skill });

test('Move Speed and half slows count in travel, not only in the fight', () => {
  const until = new Date(Date.now() + 60000).toISOString();
  const speed = (names, slows = []) => S.calculateWorldMoveSpeed({ level: 10 }, S.movementEquipment(wearing(...names), defsOf()), [], slows);
  const base = speed([]);
  assert.equal(speed(['fieldbat']), base + 6);
  assert.equal(speed(['thornsprout']), base - 8);
  assert.equal(speed(['fieldbat', 'fieldbat']), base + 6, 'once');
  const slow = [{ type: 'slow', moveSpeedPenalty: 40, expiresAt: until }];
  const lost = base - speed([], slow);
  assert.ok(lost > 0);
  assert.equal(base - speed(['mudcrawler'], slow), lost / 2);
});

test('the tournament: the pieces are equal for all, what the essences give counts', () => {
  const { tournamentActor } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
  const { DataService } = require('../dist/apps/api/src/modules/data/data.service');
  const real = Object.create(DataService.prototype);
  const data = Object.assign(real, { getItemById: (id) => dataService.getItemById(id) ?? undefined, getSkillTrees: () => trees, getSkillsForWeapon: () => [], getConsumables: () => items.consumables, getItems: () => items });
  const fighter = (gear) => ({ id: 'x', name: 'x', kind: 'player', team: 'a', level: 99, mastery: [], gear: gear.map((g) => ({ id: g.slot, ...g })), gambits: [], courtesy: [], diet: [] });
  const plain = tournamentActor(data, fighter([]), 'seed').snapshot;
  // The seeded attributes depend on the pieces, so compare with the same pieces without essences.
  const rows = wearing('sandscorpion', 'fieldbat', 'rootboundbrute');
  const without = tournamentActor(data, fighter(rows.map((r) => ({ ...r, instanceData: {} }))), 'seed').snapshot;
  const withThem = tournamentActor(data, fighter(rows), 'seed').snapshot;
  assert.ok(!('essence' in plain) && !('essence' in without));
  assert.deepEqual([withThem.def - without.def, withThem.moveSpeed - without.moveSpeed], [6, 6]);
  assert.deepEqual(withThem.essence.reactions.map((r) => r.skillId), ['essence_rage']);
});

// ---- damage taken --------------------------------------------------------------------
const first = (result, actor) => hits(result, actor)[0].payload.damage;
const pairs = (seeds, one) => Array.from({ length: seeds }, (_, seed) => one(`d:${seed}`));
/** The same blow with and without the essence: same draws, so only the cut differs. */
const taken = (essence, striker, extra = {}, defender = {}) => pairs(8, (seed) => {
  const run = (e) => first(fight([hero(4, { atk: 10000, matk: 10000, ...striker }, attack), foe(5, { ...(e ? { essence: e } : {}), ...defender })], { seed, maxTicks: 40, ...extra }), 'c');
  return run(essence) / run(null);
});
const about = (list, want, note) => list.forEach((x) => assert.ok(Math.abs(x - want) < 0.001, `${note}: ${x} is not ${want}`));
test('Gravelhorn cuts melee and ranged by 8% and adds 5% to magic; Slime and Ridgebreaker', () => {
  about(taken(worn('gravelhorn'), {}), 0.92, 'melee');
  about(taken(worn('gravelhorn'), bow), 0.92, 'ranged');
  about(taken(worn('gravelhorn'), { basicAttackDamageType: 'magic' }), 1.05, 'magic');
  about(taken(worn('slime'), { basicAttackDamageType: 'magic' }), 0.92, 'magic');
  about(taken(worn('slime'), {}), 1.05, 'melee');
  about(taken(worn('ridgebreaker'), {}), 0.94, 'melee');
  about(taken(worn('ridgebreaker'), bow), 1, 'ranged');
  about(taken(worn('gravelhorn', 'ridgebreaker'), {}), 0.92 * 0.94, 'two pieces');
});
test('the cuts multiply with what already exists', () => {
  const run = (o, essence) => pairs(4, (seed) => first(fight([hero(4, { atk: 10000 }, attack), { ...foe(5, essence ? { essence } : {}), ...o }], { seed, maxTicks: 40 }), 'c'));
  const base = run({}), both = run({ damageTakenMultiplier: { melee: 0.5 } }, worn('gravelhorn'));
  both.forEach((x, i) => assert.ok(Math.abs(x / base[i] - 0.46) < 0.001));
});
test('Saltfang Crab cuts Fire by 20%: blows, skills and Burn', () => {
  const crab = worn('saltfangcrab');
  about(taken(crab, {}), 1, 'neutral');
  about(taken(crab, { basicAttackElement: 'fire' }), 0.8, 'a Fire blow');
  about(taken(crab, { atk: 10000, basicAttackElements: [{ slot: 'mainHand', element: 'fire', attack: 5000 }, { slot: 'offHand', element: 'neutral', attack: 5000 }] }), 0.9, 'half of it is Fire');
  const burn = bolt({ element: 'fire', cooldownTicks: 500, effect: { type: 'magic_damage', matkMultiplier: 1, applyStatus: 'burn', statusChance: 1 } });
  const run = (essence) => fight([hero(4, { matk: 10000, ...know(burn) }, cast('bolt')), foe(5, essence ? { essence } : {})], { maxTicks: 60 });
  const skill = (r) => events(r, 'use_skill')[0].payload.damage, tick = (r) => events(r, 'status_tick')[0].payload.damage;
  const a = run(null), b = run(crab);
  about([skill(b) / skill(a), tick(b) / tick(a)], 0.8, 'skill and Burn');
  about([tick(run(worn('saltfangcrab', 'gravelhorn'))) / tick(a)], 0.84, 'Burn is Fire and magic: both count');
});
test('a cut never touches pure damage', () => {
  const bleed = { type: 'bleed', sourceActorId: 'c', damagePerTick: 100, damageIntervalTicks: 10, nextDamageAtTick: 10, damageType: 'pure' };
  const result = fight([hero(0), foe(9, { essence: { ...worn('gravelhorn'), damageTaken: { melee: 0.1, ranged: 0.1, magic: 0.1, fire: 0.1 } }, statusEffects: [bleed] })], { maxTicks: 30 });
  assert.equal(events(result, 'status_tick')[0].payload.damage, 100);
});

// ---- flags -----------------------------------------------------------------------------
test('Mudcrawler halves what a slow takes from the movement, never the attack speed', () => {
  const steps = (essence, status) => events(fight([hero(0, { canMove: true, moveSpeed: 100, moveSpeedBase: 100, ...(essence ? { essence } : {}), statusEffects: status ? [status] : [] }, attack), foe(9)], { maxTicks: 25 }), 'move');
  const heavy = { type: 'heavy_slow', sourceActorId: 'f', moveSpeedPenalty: 70 }, half = { type: 'x', sourceActorId: 'f', moveSpeedPenalty: 35 };
  const ticks = (list) => list.map((e) => e.tick);
  assert.deepEqual(ticks(steps(worn('mudcrawler'), heavy)), ticks(steps(null, half)));
  assert.ok(steps(worn('mudcrawler'), heavy).length > steps(null, heavy).length);
  const swings = (essence) => hits(fight([hero(4, { ...(essence ? { essence } : {}), statusEffects: [1, 2, 3].map(() => ({ type: 'sticky_mud', sourceActorId: 'f' })) }, attack), foe(5)], { maxTicks: 100 }), 'c').map((e) => e.tick);
  assert.deepEqual(swings(worn('mudcrawler')), swings(null));
  // A flee compares the same speeds.
  assert.equal(S.slowedMoveSpeed(100, [heavy], statuses, S.slowShare(worn('mudcrawler'))), 65);
  assert.equal(S.slowedMoveSpeed(100, [heavy], statuses), 30);
});
test('Thornsprout: nobody pushes, pulls or knocks its wearer', () => {
  const rooted = worn('thornsprout');
  const moved = (actors, more) => events(fight(actors, { maxTicks: 60, ...more }), 'move', (e) => ['pull', 'push', 'knockback'].includes(e.payload.reason)).length;
  const spider = { passiveSkills: [], essence: certain(worn('giantspider')) };
  const pulled = (o) => moved([hero(0, { ...bow, ...o }, attack), foe(8, spider)]);
  assert.deepEqual([pulled({}), pulled({ essence: rooted })], [1, 0]);
  const learn = (id, rank) => { const def = { ...treeSkills[id], masteryRank: rank }; return { ...def, ...S.resolveRankScaledSkill(def, rank, 0) }; };
  const wall = learn('fire_wall', 5);
  const crossing = (o) => moved([hero(1, { ...know(wall), matk: 10 }, cast('fire_wall')), foe(9, { canMove: true, moveSpeed: 200, moveSpeedBase: 200, ...o }, attack)], { maxTicks: 120 });
  assert.ok(crossing({}) > 0, 'Fire Wall knocks back');
  assert.equal(crossing({ essence: rooted }), 0);
});
test('Aramaian Warden: an invisible foe in the next cell appears, one further away does not', () => {
  const hidden = { type: 'invisible', sourceActorId: 'f', expiresAtTick: 1000 };
  const seen = (column, essence) => { const r = fight([hero(4, essence ? { essence } : {}, attack), foe(column, { statusEffects: [hidden] }), unit('g', 'b', 3)], { maxTicks: 10 }); return !r.actorsAfter.f.statusEffects.some((s) => s.type === 'invisible'); };
  assert.deepEqual([seen(5, worn('aramaianwarden')), seen(6, worn('aramaianwarden')), seen(5, null)], [true, false, false]);
});
test('Kwaiouá Ranger: one more cell for what is ranged, nothing for melee', () => {
  const ranger = worn('kwaiouaranger');
  const reached = (o, column, gambits = attack) => { const r = fight([hero(0, o, gambits), foe(column)], { maxTicks: 60 }); return hits(r, 'c').length + events(r, 'use_skill').length > 0; };
  const short = { ...bow, basicAttackRange: 4 };
  assert.deepEqual([reached(short, 5), reached(short, 6), reached({ ...short, essence: ranger }, 6), reached({ ...short, essence: ranger }, 7)], [true, false, true, false]);
  assert.deepEqual([reached({}, 1), reached({ essence: ranger }, 2)], [true, false]);
  const near = (o) => ({ ...know(bolt({ maxRange: 3, ...o })) });
  const far = (skill, essence, column) => reached({ ...near(skill), ...(essence ? { essence } : {}) }, column, cast('bolt'));
  const edge = [1, 2, 3, 4, 5, 6, 7].filter((c) => far({}, null, c)).at(-1);
  assert.deepEqual([far({}, ranger, edge + 1), far({}, ranger, edge + 2)], [true, false]);
  const touch = [1, 2, 3, 4].filter((c) => far({ ranged: false, maxRange: undefined }, null, c)).at(-1);
  assert.equal(far({ ranged: false, maxRange: undefined }, ranger, touch + 1), false);
  const input = hero(0, { ...know(bolt({ maxRange: 3 })), essence: ranger }); fight([input, foe(5)], { maxTicks: 4 });
  assert.equal(input.snapshot.skillDefs.bolt.maxRange, 3, 'the snapshot is not changed');
});

// ---- Lifesteal ---------------------------------------------------------------------------
test('Lifesteal: 5% of a basic hit, rounded down, a killing blow included; never above max HP, on a miss or by a skill', () => {
  const steal = (o = {}, target = {}, gambits = attack, more) => fight([hero(4, { hp: 5000, essence: worn('giantmosquito'), ...o }, gambits), foe(5, target)], { maxTicks: 60, ...more });
  const result = steal({ atk: 777 });
  const heals = events(result, 'lifesteal');
  assert.equal(heals.length, hits(result, 'c').length);
  hits(result, 'c').forEach((hit, i) => assert.equal(heals[i].payload.healAmount, Math.floor(hit.payload.damage * 0.05)));
  assert.equal(result.actorsAfter.c.hp, 5000 + heals.reduce((n, e) => n + e.payload.healAmount, 0));
  const kill = steal({ atk: 5000 }, { hp: 1000, maxHp: 1000 });
  assert.equal(events(kill, 'lifesteal').length, 1, 'the killing blow heals');
  const dealt = hits(kill, 'c')[0].payload.damage;
  assert.equal(events(kill, 'lifesteal')[0].payload.healAmount, Math.floor(dealt * 0.05));
  assert.equal(steal({ hp: 99999, maxHp: 100000, atk: 10000 }).actorsAfter.c.hp, 100000);
  assert.equal(events(steal({ hp: 100000 }), 'lifesteal').length, 0, 'full HP: nothing to say');
  assert.equal(events(steal({ accuracy: -10000 }, { evasion: 100000 }), 'lifesteal').length, events(steal({ accuracy: -10000 }, { evasion: 100000 }), 'attack', (e) => e.payload.hit).length, 'a miss heals nothing');
  assert.equal(events(steal({}, { statusEffects: [{ type: 'frost_heart', sourceActorId: 'f', expiresAtTick: 1000 }] }), 'lifesteal').length, 0, 'an immune foe gives nothing');
  assert.equal(events(steal(know(bolt()), {}, cast('bolt')), 'lifesteal').length, 0, 'a skill is not a basic attack');
});
test('Lifesteal before a reflection: the heal comes first', () => {
  const mirror = { type: 'physical_reflection', sourceActorId: 'f', reflectPercent: 100, expiresAtTick: 1000 };
  const result = fight([hero(4, { hp: 1000, atk: 2000, essence: worn('giantmosquito') }, attack), foe(5, { statusEffects: [mirror] })], { maxTicks: 60 });
  assert.deepEqual(result.events.filter((e) => ['attack', 'lifesteal', 'reflect', 'ko'].includes(e.action)).map((e) => e.action), ['attack', 'lifesteal', 'reflect', 'ko'], 'the returned blow still kills');
});
test('the Giant Carapanã heals 10%', () => {
  const result = fight([hero(4), monster('mon_giantmosquito', 5, { hp: 1000, atk: 500 }, monsterAttack)], { maxTicks: 60 });
  const heals = events(result, 'lifesteal');
  assert.ok(heals.length > 1);
  hits(result, 'm').forEach((hit, i) => assert.equal(heals[i].payload.healAmount, Math.floor(hit.payload.damage * 0.1)));
});

// ---- Opening Spear -------------------------------------------------------------------------
const spear = worn('sacredforestguardian');
test('Opening Spear 2: three times the damage and 3 Bleeds on the first hit on each foe', () => {
  const run = (essence) => fight([hero(4, { atk: 1000, ...(essence ? { essence } : {}) }, attack), foe(5)], { maxTicks: 100 });
  const plain = hits(run(null), 'c'), result = run(spear), strong = hits(result, 'c');
  assert.ok(Math.abs(strong[0].payload.damage / plain[0].payload.damage - 3) < 0.01);
  assert.equal(strong[1].payload.damage, plain[1].payload.damage, 'the second is an ordinary one');
  assert.deepEqual([strong[0].payload.procSkillId, strong[1].payload.procSkillId], ['essence_opening_spear', undefined]);
  assert.equal(applied(result, 'bleed').length, 3);
  const at = strong[0].tick, ticks = events(result, 'status_tick');
  assert.deepEqual([...new Set(ticks.map((e) => e.tick - at))], [10, 20, 30, 40, 50, 60]);
  assert.equal(ticks.length, 18);
  assert.ok(ticks.every((e) => e.payload.damage === 10));
});
test('Opening Spear: a miss and an immune foe do not spend it; each foe, raider and wearer has its own', () => {
  // The foe dodges at first: the first hit, whenever it comes, is the strong one.
  let missed = 0;
  for (let seed = 0; seed < 30; seed++) {
    const all = events(fight([hero(4, { accuracy: 60, essence: spear }, attack), foe(5, { evasion: 60 })], { seed: `miss:${seed}`, maxTicks: 160 }), 'attack');
    const landed = all.findIndex((e) => e.payload.hit); if (landed < 1) continue;
    missed++; assert.equal(all[landed].payload.procSkillId, 'essence_opening_spear');
    assert.equal(all.filter((e) => e.payload.procSkillId).length, 1);
  }
  assert.ok(missed > 0);
  const frozen = hits(fight([hero(4, { essence: spear }, attack), foe(5, { statusEffects: [{ type: 'frost_heart', sourceActorId: 'f', expiresAtTick: 40 }] })], { maxTicks: 100 }), 'c');
  assert.ok(frozen[0].payload.immune && !frozen[0].payload.procSkillId);
  assert.ok(frozen.find((e) => !e.payload.immune).payload.procSkillId);
  const weak = { hp: 50, maxHp: 50 };
  const result = fight([hero(4, { atk: 1000, ...bow, essence: spear }, attack), unit('r1', 'b', 5, weak), unit('r2', 'b', 6, weak), { ...monster('mon_bandit', 7, weak, [], 'raid'), encounterRole: 'raider' }], { maxTicks: 200 });
  assert.deepEqual(hits(result, 'c').map((e) => e.payload.procSkillId), ['essence_opening_spear', 'essence_opening_spear', 'essence_opening_spear']);
  const two = fight([hero(4, { essence: spear }, attack), unit('d', 'a', 6, { essence: spear }, attack), foe(5)], { maxTicks: 100 });
  for (const id of ['c', 'd']) assert.deepEqual(hits(two, id).map((e) => !!e.payload.procSkillId).slice(0, 2), [true, false]);
  assert.equal(applied(two, 'bleed').length, 5, 'Bleeds of everybody share the five places');
});
test('Opening Spear: a skill neither uses nor gets it, and a foe that comes back was already opened', () => {
  const both = { lines: [line({ id: 'use_skill', params: { skillId: 'bolt' } }), { ...line({ id: 'attack' }), priority: 2 }] };
  const run = (essence) => fight([hero(4, { ...(essence ? { essence } : {}), ...know(bolt({ cooldownTicks: 20 })) }, both), foe(5)], { maxTicks: 60 });
  const skill = run(spear);
  assert.equal(events(skill, 'use_skill')[0].payload.damage, events(run(null), 'use_skill')[0].payload.damage);
  assert.ok(hits(skill, 'c')[0].payload.procSkillId, 'still there for the first basic attack');
  const feather = items.consumables.find((x) => JSON.stringify(x).includes('"revive_ally"'));
  const medic = unit('h', 'b', 7, {}, { lines: [{ priority: 1, conditions: [{ id: 'ally_has_status', params: { status: 'ko' } }], action: { id: 'use_item', params: { itemId: feather.id } } }] });
  medic.inventory = { [feather.id]: 1 };
  const back = fight([hero(4, { atk: 1000, essence: spear }, attack), foe(5, { hp: 200, maxHp: 2000 }), medic], { maxTicks: 200, definitions: { items: { [feather.id]: feather }, skills: monsterSkills, statuses } });
  const at = events(back, 'revive')[0]?.tick;
  assert.ok(at, 'the foe came back');
  const again = hits(back, 'c').filter((e) => e.tick > at && e.targetIds[0] === 'f');
  assert.ok(again.length && again.every((e) => !e.payload.procSkillId));
});
test('Opening Spear with a sure critical and with Double Strike', () => {
  const ambush = { type: 'ambush', sourceActorId: 'c', expiresAtTick: 1000 };
  const one = (o) => hits(fight([hero(4, { atk: 1000, ...o }, attack), foe(5)], { maxTicks: 40 }), 'c')[0].payload;
  const crit = one({ statusEffects: [ambush] }), both = one({ statusEffects: [ambush], essence: spear });
  assert.ok(crit.crit && both.crit);
  assert.ok(Math.abs(both.damage / crit.damage - 3) < 0.01, 'the critical and the opening multiply');
  const twice = { equippedWeaponTypes: ['dagger', 'dagger'], masteryEquipment: [{ slot: 'mainHand', category: 'dagger', twoHanded: false }, { slot: 'offHand', category: 'dagger', twoHanded: false }], skillDefs: { double_strike: { ...treeSkills.double_strike, masteryRank: 10 } } };
  const usual = one(twice).damageComponents, opened = one({ ...twice, essence: spear }).damageComponents;
  assert.ok(Math.abs(opened[0] / usual[0] - 3) < 0.01);
  assert.equal(opened[1], usual[1], 'only the first of the two blows');
});
test('Opening Spear 1 and 3: half the time one Bleed, and five for sure', () => {
  let bled = 0; const one = worn('sacredforestguardian', 1);
  for (let seed = 0; seed < 300; seed++) bled += applied(fight([hero(4, { essence: one }, attack), foe(5)], { seed: `half:${seed}`, maxTicks: 14 }), 'bleed').length;
  assert.ok(Math.abs(bled / 300 - 0.5) < 0.08, `${bled}/300`);
  assert.equal(applied(fight([hero(4, { essence: worn('sacredforestguardian', 3) }, attack), foe(5)], { maxTicks: 30 }), 'bleed').length, 5);
});

// ---- Flaming Pound ---------------------------------------------------------------------------
test('Flaming Pound 1: 10% of the hits, Burn from the higher of ATK and MATK, and Heavy Slow', () => {
  const treant = worn('flamingtreant'); let landed = 0, burned = 0;
  for (let seed = 0; seed < 60; seed++) { const r = fight([hero(4, { essence: treant }, attack), foe(5)], { seed: `pound:${seed}`, maxTicks: 300 }); landed += hits(r, 'c').length; burned += applied(r, 'burn').length; assert.equal(applied(r, 'burn').length, applied(r, 'heavy_slow').length); }
  assert.ok(Math.abs(burned / landed - 0.1) < 0.03, `${burned}/${landed}`);
  const tick = (o) => { const r = fight([hero(4, { ...o, essence: certain(treant) }, attack), foe(5)], { maxTicks: 40 }); return statusOf(r, 'f', 'burn')[0].damagePerTick; };
  assert.deepEqual([tick({ atk: 1000, matk: 10 }), tick({ atk: 10, matk: 1000 })], [200, 200]);
  const burn = statusOf(fight([hero(4, { essence: certain(treant) }, attack), foe(5)], { maxTicks: 40 }), 'f', 'burn')[0];
  assert.equal(burn.expiresAtTick - burn.appliedAtTick, 50);
  assert.ok(!('burnPower' in burn));
});

// ---- Channel -----------------------------------------------------------------------------------
test('Channel 1: +10 MATK for each enemy skill aimed at you, up to 5, for 40 ticks, and your skills use it', () => {
  const channel = worn('unicorn');
  const run = (o = {}) => fight([hero(0, { essence: channel, ...o }), foe(5, know(bolt()), cast('bolt'))], { maxTicks: 60 });
  const prowess = statusOf(run(), 'c', 'magic_prowess');
  assert.ok(prowess.length && prowess.every((s) => s.matkBonus === 10 && s.expiresAtTick - s.appliedAtTick === 40));
  assert.equal(Math.max(...run().events.map((e) => e.actorStates.c.statusEffects.filter((s) => s.type === 'magic_prowess').length)), 5);
  assert.equal(applied(fight([hero(4, { essence: channel }), foe(5, {}, attack)]), 'magic_prowess').length, 0, 'a basic attack does not count');
  const buff = { type: 'magic_prowess', sourceActorId: 'c', matkBonus: 100, expiresAtTick: 1000 };
  const mine = (statusEffects) => events(fight([hero(0, { ...know(bolt()), statusEffects }, cast('bolt')), foe(5)], { maxTicks: 20 }), 'use_skill')[0].payload.damage;
  assert.ok(Math.abs(mine([buff]) / mine([]) - 2) < 0.02, 'MATK 100 + 100');
});

test('the recharge of a passive essence goes on into the next fight, and the screens can show it', async () => {
  const brute = worn('rootboundbrute');
  const run = (o = {}, maxTicks = 40) => fight([hero(4, { atk: 1, essence: brute, ...o }, idle), foe(5, know(disarm()), cast('curse'))], { maxTicks });
  const first = run(), rage = applied(first, 'rage', 'c')[0], left = first.actorsAfter.c.cooldowns['skill:essence_rage'];
  assert.ok(left > 0 && left <= 120 - 30);
  // Between two fights the character keeps a date, and the next snapshot turns it back into ticks.
  const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
  const at = Date.now(), character = { id: 'hero', name: 'Hero', level: 31, str: 5, agi: 5, dex: 5, vit: 8, int: 5, luk: 5, diet: [], dietLevels: {}, statusEffects: [], activeTempBuffs: [], consumableCooldowns: { 'skill:essence_rage': new Date(at + left * 500).toISOString() } };
  const loadout = { equipmentStats: {}, skills: {}, skillDefs: {}, weaponTypes: [], masteryEquipment: [], movementEquipment: [], essence: brute };
  const snapshot = await Object.create(BattleService.prototype).buildCharacterSnapshot(character, 100, 100, at, [], loadout, {});
  assert.equal(snapshot.cooldowns['skill:essence_rage'], left + 1);
  const second = applied(run({ cooldowns: snapshot.cooldowns }, 200), 'rage', 'c');
  assert.ok(second.length >= 1 && second[0].tick >= left, 'not before the 60 seconds are over');
  // On screen: the total, and what started it.
  assert.equal(S.combatCooldownDurations(snapshot)['skill:essence_rage'], 120);
  assert.deepEqual(S.essenceCooldown(snapshot, rage), { key: 'skill:essence_rage', durationTicks: 120 });
  assert.equal(S.essenceCooldown(snapshot, applied(first, 'disarm', 'c')[0]), undefined);
  // The party's view says it without sending the essences.
  const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
  const slow = { ...brute, flags: ['halfSlow'] };
  const row = { id: 'b', revision: 1, snapshot: { actors: [{ id: 'c', kind: 'character', team: 'a', name: 'c', snapshot: stats({ essence: slow, moveSpeed: 77, cooldowns: { 'skill:essence_rage': 9 } }) }] }, log: { actorsAfter: {}, events: first.events, durationTicks: 40 } };
  const view = await Object.assign(Object.create(SharedBattleService.prototype), { db: { query: async (sql) => sql.includes('FROM shared_battles') ? [row] : [] } }).publicBattle('c');
  const seen = view.snapshot.actors[0].snapshot;
  assert.deepEqual([seen.moveSpeed, seen.slowShare, seen.cooldowns, seen.cooldownDurations, seen.essence], [77, 0.5, { 'skill:essence_rage': 9 }, { 'skill:essence_rage': 120 }, undefined]);
  assert.deepEqual(view.log.events.find((e) => e.action === 'status_apply' && e.payload.statusId === 'rage').payload.cooldown, { key: 'skill:essence_rage', durationTicks: 120 });
});

// ---- Greater Poison, Silk Snare --------------------------------------------------------------------
test('Greater Poison 1: 5% of the physical hits from the next cell, of a wearer already poisoning or not', () => {
  const viper = worn('venomviper'); let landed = 0, poisoned = 0;
  for (let seed = 0; seed < 80; seed++) { const r = fight([hero(4, { essence: viper }), foe(5, {}, attack)], { seed: `venom:${seed}`, maxTicks: 150 }); const before = r.events.findIndex((e) => e.payload.statusId === 'poison'); landed += r.events.slice(0, before < 0 ? undefined : before).filter((e) => e.action === 'attack').length; poisoned += before < 0 ? 0 : 1; }
  assert.ok(Math.abs(poisoned / landed - 0.05) < 0.025, `${poisoned}/${landed}`);
  const run = (column, o, start = []) => fight([hero(4, { essence: certain(viper) }), foe(column, { ...o, statusEffects: start }, attack)], { maxTicks: 40 });
  assert.ok(applied(run(5), 'poison', 'f').length);
  assert.equal(applied(run(7, bow), 'poison').length, 0, 'not from afar');
  assert.equal(applied(run(5, { basicAttackDamageType: 'magic' }), 'poison').length, 0, 'not magic');
  const blade = (damagePerTick) => [{ type: 'poison', sourceActorId: 'c', sourceSkillId: 'venom_blade', damagePerTick, damageIntervalTicks: 10, nextDamageAtTick: 1000, damageType: 'magic', expiresAtTick: 1000 }];
  assert.equal(run(5, {}, blade(200)).actorsAfter.f.statusEffects.find((s) => s.type === 'poison').damagePerTick, 200, 'a stronger Venom Blade stays');
  assert.equal(run(5, {}, blade(20)).actorsAfter.f.statusEffects.find((s) => s.type === 'poison').damagePerTick, 95, 'a weaker one gives way');
});
test('Silk Snare 1: 20% from 2 cells or more, at most once in 20 ticks', () => {
  const spider = worn('giantspider'); let landed = 0, pulled = 0;
  const pulls = (r) => events(r, 'move', (e) => e.payload.reason === 'pull');
  for (let seed = 0; seed < 200; seed++) { const r = fight([hero(0, { essence: spider }), foe(8, bow, attack)], { seed: `silk:${seed}`, maxTicks: 100 }); const i = r.events.findIndex((e) => e.payload.reason === 'pull'); landed += r.events.slice(0, i < 0 ? undefined : i).filter((e) => e.action === 'attack').length; pulled += i < 0 ? 0 : 1; }
  assert.ok(Math.abs(pulled / landed - 0.2) < 0.05, `${pulled}/${landed}`);
  const sure = { essence: certain(spider) };
  const [pull] = pulls(fight([hero(0, sure), foe(8, bow, attack)], { maxTicks: 40 }));
  assert.deepEqual([pull.actorId, pull.targetIds, pull.payload.to, pull.payload.sourceSkillId], ['c', ['f'], { row: 5, column: 1 }, 'essence_silk_snare']);
  assert.equal(pulls(fight([hero(0, sure), foe(1, {}, attack)], { maxTicks: 40 })).length, 0);
  const three = pulls(fight([hero(0, sure), ...[2, 5, 8].map((row) => unit(`f${row}`, 'b', 8, bow, attack, row))], { maxTicks: 120 })).map((e) => e.tick);
  assert.equal(three.length, 3); assert.ok(three[1] - three[0] >= 20 && three[2] - three[1] >= 20);
  assert.equal(pulls(fight([hero(0, sure), foe(8, { ...bow, essence: worn('thornsprout') }, attack)], { maxTicks: 60 })).length, 0, 'a rooted attacker stays');
  // An attacker that went invisible after the blow left cannot be pulled, and neither can one that died.
  const gone = fight([hero(0, sure), foe(8, { ...bow, statusEffects: [{ type: 'invisible', sourceActorId: 'f', expiresAtTick: 1000 }] }, attack), unit('g', 'b', 9, {}, attack)], { maxTicks: 30 });
  assert.equal(pulls(gone).filter((e) => e.targetIds[0] === 'f').length, 0);
});

// ---- Spines -----------------------------------------------------------------------------------------
test('Spines 1: 20% of the current DEF back for each melee basic hit, pure, rounded down', () => {
  const thorns = worn('needlebackstalker');
  const run = (o = {}, attacker = {}, gambits = attack, column = 5) => fight([hero(4, { def: 47, essence: thorns, ...o }), foe(column, { def: 90, mdefPercent: 90, ...attacker }, gambits)], { maxTicks: 60 });
  const result = run();
  assert.equal(reflects(result).length, hits(result, 'f').length);
  assert.ok(reflects(result).every((e) => e.payload.damage === 9 && e.payload.damageType === 'pure' && e.payload.skillId === 'essence_spines' && e.targetIds[0] === 'f'));
  const buffed = run({ statusEffects: [{ type: 'x', sourceActorId: 'c', defBonus: 53, expiresAtTick: 1000 }] });
  assert.equal(reflects(buffed)[0].payload.damage, 20, 'the DEF of the moment');
  assert.equal(reflects(run({}, bow, attack, 7)).length, 0, 'ranged');
  assert.equal(reflects(run({}, bow)).length, 0, 'a bow in the next cell is still ranged');
  assert.equal(reflects(run({}, { basicAttackDamageType: 'magic' })).length, 0, 'magic');
  assert.equal(reflects(run({}, know(bolt({ damageType: 'physical', effect: { type: 'physical_damage', atkMultiplier: 1 } })), cast('bolt'))).length, 0, 'a skill');
  assert.equal(reflects(run({ def: 4 })).length, 0, 'less than 1');
  assert.ok(events(run({ def: 100000 }, { hp: 10, maxHp: 10 }), 'ko', (e) => e.actorId === 'f').length, 'it can kill');
  const needleback = fight([hero(4, {}, attack), monster('mon_needlebackstalker', 5, { def: 50 })], { maxTicks: 40 });
  assert.ok(reflects(needleback).length && reflects(needleback).every((e) => e.payload.damage === 10 && e.payload.skillId === 'monster_skill_spines'));
});
test('two units with Spines and Physical Reflection end the fight: nothing returned comes back', () => {
  const mirror = { type: 'physical_reflection', sourceActorId: 'x', reflectPercent: 50, expiresAtTick: 10000 };
  const both = { def: 50, atk: 200, essence: worn('needlebackstalker'), statusEffects: [mirror] };
  const result = fight([hero(4, both, attack), foe(5, both, attack)], { maxTicks: 60 });
  const blows = hits(result, 'c').length + hits(result, 'f').length;
  assert.equal(reflects(result).length, blows * 2, 'one of each for each blow');
  // Killed on the last tick by what came back: the side that hit loses.
  const last = fight([hero(4, { atk: 500, hp: 5, maxHp: 5 }, attack), foe(5, { hp: 100000, essence: worn('needlebackstalker'), def: 50 })], { maxTicks: 60 });
  assert.equal(last.actorsAfter.c.hp, 0);
});

// ---- Rage, Physical Reflection --------------------------------------------------------------------------
const disarm = (o = {}) => ({ ...curse('curse', 'disarm', 30), ...o });
test('Rage 1: a Disarm is cleared at once and gives 10 ticks of Rage, once in 120 ticks', () => {
  const brute = worn('rootboundbrute');
  const run = (o = {}, skill = disarm()) => fight([hero(4, { atk: 1000, essence: brute, ...o }, attack), foe(5, know(skill), cast('curse'))], { maxTicks: 200 });
  const result = run(), rages = applied(result, 'rage', 'c'), disarms = applied(result, 'disarm', 'c');
  assert.ok(disarms.length >= 3);
  assert.equal(rages[0].tick, disarms[0].tick);
  assert.ok(!rages[0].actorStates.c.statusEffects.some((s) => s.type === 'disarm'));
  const rage = statusOf(result, 'c', 'rage')[0];
  assert.deepEqual([rage.expiresAtTick - rage.appliedAtTick, rage.atkBonus, rage.attackSpeedMultiplier], [10, 20, 2]);
  assert.ok(disarms[1].actorStates.c.statusEffects.some((s) => s.type === 'disarm'), 'the second one holds');
  for (let i = 1; i < rages.length; i++) assert.ok(rages[i].tick - rages[i - 1].tick >= 120);
  const others = run({}, curse('curse', 'silence', 30));
  assert.equal(applied(others, 'rage').length, 0, 'only a Disarm');
  // A Disarm that never lands (a ward) gives nothing.
  const ward = Object.values(statuses).find((s) => s.blocksStatuses?.includes('disarm'));
  if (ward) assert.equal(applied(run({ statusEffects: [{ type: ward.id, sourceActorId: 'c', expiresAtTick: 1000 }] }), 'rage').length, 0, 'refused');
});
test('Physical Reflection 1: 30% for 30 ticks when disarmed, silenced or blinded; the Broken Sentinel too', () => {
  for (const status of ['disarm', 'silence', 'blind']) {
    const wearer = fight([hero(4, { essence: worn('brokensentinel') }), foe(5, know(curse('curse', status, 30)), { lines: [line({ id: 'use_skill', params: { skillId: 'curse' } }), { ...line({ id: 'attack' }), priority: 2 }] })], { maxTicks: 60 });
    const mirror = statusOf(wearer, 'c', 'physical_reflection')[0];
    assert.deepEqual([mirror.reflectPercent, mirror.expiresAtTick - mirror.appliedAtTick], [30, 30], status);
    assert.ok(reflects(wearer).length, 'and it returns');
    const sentinel = fight([hero(4, know(curse('curse', status, 30)), cast('curse')), monster('mon_brokensentinel', 5)], { maxTicks: 20 });
    assert.equal(applied(sentinel, 'physical_reflection', 'm').length, 1, `Sentinel, ${status}`);
  }
  assert.equal(applied(fight([hero(4, { essence: worn('brokensentinel') }), foe(5, know(curse('curse', 'stun', 6)), cast('curse'))], { maxTicks: 30 }), 'physical_reflection').length, 0);
  // Frozen before the passive existed: only Disarm.
  const old = (status) => applied(fight([hero(4, know(curse('curse', status, 30)), cast('curse')), monster('mon_brokensentinel', 5, { passiveSkills: [] })], { maxTicks: 20 }), 'physical_reflection').length;
  assert.deepEqual([old('disarm'), old('silence'), old('blind')], [1, 0, 0]);
});
test('Rage and Physical Reflection worn together both answer the same Disarm', () => {
  const result = fight([hero(4, { essence: worn('rootboundbrute', 'brokensentinel') }), foe(5, know(disarm()), cast('curse'))], { maxTicks: 20 });
  assert.deepEqual([applied(result, 'rage').length, applied(result, 'physical_reflection').length], [1, 1]);
  assert.ok(!result.actorsAfter.c.statusEffects.some((s) => s.type === 'disarm'));
});

// ---- texts, and nothing else changed ----------------------------------------------------------------------
test('the three monsters say what they do', () => {
  assert.deepEqual(['mon_giantmosquito', 'mon_needlebackstalker', 'mon_brokensentinel'].map((id) => monsters[id].passiveSkills), [['monster_skill_lifesteal'], ['monster_skill_spines'], ['monster_skill_physical_reflection']]);
  assert.match(monsterSkills.monster_skill_lifesteal.description, /10%/); assert.match(monsterSkills.monster_skill_lifesteal.descriptionPt, /10%/);
  assert.match(monsterSkills.monster_skill_spines.description, /20%/); assert.match(monsterSkills.monster_skill_spines.descriptionPt, /20%/);
  assert.match(monsterSkills.monster_skill_physical_reflection.description, /disarmed, silenced or blinded/);
  assert.match(monsterSkills.monster_skill_physical_reflection.descriptionPt, /desarmado, silenciado ou cegado/);
  for (const file of ['skill_trees.json', 'monsters.json']) assert.deepEqual(read(`apps/frontend/public/data/${file}`), read(file));
});
test('no essence worn: the same events as before, 50 seeds each in solo, party and tournament', () => {
  // The inputs and hashes were frozen with the engine of the commit before the essences.
  const golden = read('apps/api/test/fixtures/essence-free-battles.json');
  for (const [mode, battles] of Object.entries(golden.battles)) {
    const hash = crypto.createHash('sha256');
    for (let seed = 0; seed < 50; seed++) {
      const r = simulateBattleV2({ ...golden.base, seed: `golden:${mode}:${seed}`, maxTicks: 1500, ...(mode === 'tournament' ? { tournamentRulesVersion: 2 } : {}), actors: S.placeBattleActors(battles[seed % battles.length].map((key) => golden.actors[key])) });
      hash.update(JSON.stringify([r.events, r.actorsAfter, r.durationTicks, r.termination]));
    }
    assert.equal(hash.digest('hex').slice(0, 16), golden.hashes[mode], mode);
  }
});

(async () => {
  let failed = 0;
  for (const [name, run] of tests) try { await run(); } catch (error) { failed++; console.error(`FAIL ${name}\n`, error.stack.split('\n').slice(0, 9).join('\n')); }
  console.log(`essence-passives: ${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
