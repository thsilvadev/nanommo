const assert = require('node:assert/strict');
const path = require('node:path');
const { treeLayout, skillGates, BattleEngine, resolveRankScaledSkill } = require('../../../packages/shared/dist');
const { CharacterService } = require('../dist/apps/api/src/modules/character/character.service.js');
const { rollTournamentMastery } = require('../dist/apps/api/src/modules/tournament/tournament-loadout.js');

const root = path.resolve(__dirname, '../../..');
const trees = require(path.join(root, 'skill_trees.json')).trees;

// The diagrams of the spec: id -> [maxRank, parent, rank needed in the parent].
const SPEC = {
  dagger: {
    double_strike: [5], blinkstrike: [5, 'double_strike', 5],
    shadow_step: [5, 'blinkstrike', 3], venom_blade: [5, 'shadow_step', 3],
    steal: [4, 'blinkstrike', 3], throatchaser: [3, 'steal', 3], sand_in_the_eyes: [3, 'steal', 3],
  },
  staff: {
    fire_ball: [5], fire_blast: [5, 'fire_ball', 5],
    blink: [2, 'fire_blast', 5], fire_wall: [4, 'fire_blast', 5],
    ice_bolt: [5, 'fire_blast', 1], frost_heart: [5, 'ice_bolt', 5], blizzard: [4, 'frost_heart', 5],
  },
  // Dispel and Madness also ask for Light of Heaven 5 (`alsoRequires`): rod-healer.test.js.
  rod: {
    light_of_heaven: [5], wisp_flow: [5, 'light_of_heaven', 1],
    dispel: [2, 'wisp_flow', 3], saviors_martyr: [3, 'dispel', 2], life_blow: [5, 'saviors_martyr', 2],
    madness: [5, 'wisp_flow', 5], necromastery: [2, 'madness', 3], necromancer: [3, 'necromastery', 2],
  },
  bow: {
    fearless_focus: [5], violent_shot: [5, 'fearless_focus', 5],
    concentration: [3, 'violent_shot', 3], arrow_rain: [5, 'concentration', 2],
    pinning_shot: [4, 'violent_shot', 3], hunters_mark: [3, 'pinning_shot', 3], piercing_shot: [5, 'hunters_mark', 2],
  },
  sword: {
    swordsmanship: [5], power_strike: [5, 'swordsmanship', 5],
    riposte: [4, 'power_strike', 3], rupture: [5, 'riposte', 3],
    sunder: [4, 'power_strike', 3], execute: [4, 'sunder', 3], rally: [3, 'execute', 2],
  },
  greatsword: {
    brutality: [5], heavy_swing: [5, 'brutality', 5],
    whirlwind: [5, 'heavy_swing', 5], earthbreaker: [4, 'whirlwind', 3],
    blood_rage: [5, 'heavy_swing', 3], last_stand: [2, 'blood_rage', 3], reaper: [4, 'last_stand', 2],
  },
  shield: {
    shield_bash: [5], war_cry: [5, 'shield_bash', 5],
    provoke: [3, 'war_cry', 3], guardian_link: [4, 'provoke', 3], bulwark: [3, 'guardian_link', 3],
    shield_charge: [5, 'war_cry', 3], shield_throw: [5, 'shield_charge', 3],
  },
  rune: {
    arcane_dynamo: [5], magic_barrier: [5, 'arcane_dynamo', 5],
    null_rune: [3, 'magic_barrier', 3], mana_burn: [4, 'null_rune', 2],
    elemental_infusion: [4, 'magic_barrier', 3], overload: [4, 'elemental_infusion', 3],
    time_rune: [5, 'magic_barrier', 5],
  },
};
// Each build, in an order that respects the gates.
const BUILDS = {
  thief: ['dagger', { double_strike: 5, blinkstrike: 3, steal: 4, throatchaser: 3, sand_in_the_eyes: 3 }],
  assassin: ['dagger', { double_strike: 5, blinkstrike: 3, shadow_step: 5, venom_blade: 5 }],
  ice: ['staff', { fire_ball: 5, fire_blast: 1, ice_bolt: 5, frost_heart: 5, blizzard: 4 }],
  fire: ['staff', { fire_ball: 5, fire_blast: 5, blink: 2, fire_wall: 4 }],
  healer: ['rod', { light_of_heaven: 5, wisp_flow: 3, dispel: 2, saviors_martyr: 2, life_blow: 5 }],
  necromancer: ['rod', { light_of_heaven: 5, wisp_flow: 5, madness: 5, necromastery: 2, necromancer: 3 }],
  archer: ['bow', { fearless_focus: 5, violent_shot: 5, concentration: 3, arrow_rain: 5 }],
  magicArcher: ['bow', { fearless_focus: 5, violent_shot: 3, pinning_shot: 4, hunters_mark: 3, piercing_shot: 5 }],
  bleeder: ['sword', { swordsmanship: 5, power_strike: 5, riposte: 3, rupture: 5 }],
  executioner: ['sword', { swordsmanship: 5, power_strike: 3, sunder: 4, execute: 4, rally: 3 }],
  whirler: ['greatsword', { brutality: 5, heavy_swing: 5, whirlwind: 5, earthbreaker: 4 }],
  berserker: ['greatsword', { brutality: 5, heavy_swing: 3, blood_rage: 5, last_stand: 2, reaper: 4 }],
  protector: ['shield', { shield_bash: 5, war_cry: 3, provoke: 3, guardian_link: 4, bulwark: 3 }],
  charger: ['shield', { shield_bash: 5, war_cry: 3, shield_charge: 5, shield_throw: 5 }],
  antimage: ['rune', { arcane_dynamo: 5, magic_barrier: 3, null_rune: 3, mana_burn: 4 }],
  overloader: ['rune', { arcane_dynamo: 5, magic_barrier: 5, elemental_infusion: 4, overload: 4 }],
  timekeeper: ['rune', { arcane_dynamo: 5, magic_barrier: 5, time_rune: 5 }],
};
const COST = { thief: 18, assassin: 18, ice: 20, fire: 16, healer: 17, necromancer: 20, archer: 18, magicArcher: 20, bleeder: 18, executioner: 19, whirler: 19, berserker: 19, protector: 18, charger: 18, antimage: 15, overloader: 18, timekeeper: 15 };

function service(category) {
  const row = { characterId: 'c', weaponType: category, level: 20, xp: 0, spentSkillPoints: 0, skillRanks: {} };
  const repo = { findOne: async () => row, save: async (entity) => entity };
  const masteryRepo = { manager: { transaction: async (work) => work({ getRepository: () => repo }) } };
  const characters = { findOne: async () => ({ id: 'c', userId: 'u', level: 1 }) };
  const data = { getSkillsForWeapon: (c) => trees[c] ?? [] };
  return new CharacterService(characters, masteryRepo, {}, {}, {}, data, { runFutureCombatMutation: async (_id, work) => work() });
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the Dagger, Staff, Rod, Bow, Sword, Greatsword and Shield trees are the diagrams of the spec, 30 points each', () => {
  for (const [category, expected] of Object.entries(SPEC)) {
    const actual = Object.fromEntries(trees[category].map((s) => [s.id, s.prerequisite ? [s.maxRank, s.prerequisite.skillId, s.prerequisite.rank] : [s.maxRank]]));
    assert.deepEqual(actual, expected, category);
    assert.equal(trees[category].reduce((sum, s) => sum + s.maxRank, 0), 30, category);
    for (const s of trees[category]) {
      assert.equal(s.category, category); assert.equal(s.weaponType, category); assert.equal(s.requiresWeaponEquipped, category);
      assert(s.name && s.description, s.id);
    }
  }
});

test('the builds allocate one point at a time', async () => {
  for (const [name, [category, build]] of Object.entries(BUILDS)) {
    const svc = service(category), ranks = {};
    for (const [id, target] of Object.entries(build)) for (let rank = 1; rank <= target; rank++) {
      ranks[id] = rank;
      await svc.applyMasteryRanks('u', category, { ...ranks });
    }
    assert.equal(Object.values(ranks).reduce((a, b) => a + b, 0), COST[name], name);
  }
});

test('20 points never buy a whole tree, nor both branches in full', async () => {
  for (const [category, expected] of Object.entries(SPEC)) {
    const all = Object.fromEntries(Object.entries(expected).map(([id, [max]]) => [id, max]));
    await assert.rejects(service(category).applyMasteryRanks('u', category, all), /exceed available/);
  }
  await assert.rejects(service('dagger').applyMasteryRanks('u', 'dagger', { ...BUILDS.thief[1], ...BUILDS.assassin[1] }), /exceed available/);
  await assert.rejects(service('staff').applyMasteryRanks('u', 'staff', { ...BUILDS.fire[1], ...BUILDS.ice[1], fire_blast: 5 }), /exceed available/);
});

test('a gate is refused one rank short', async () => {
  for (const [category, expected] of Object.entries(SPEC)) for (const [id, [, parent, needed]] of Object.entries(expected)) {
    if (!parent) continue;
    const ranks = { [id]: 1 };
    let child = id;
    while (expected[child][1]) { const [, up, rank] = expected[child]; ranks[up] = up === parent && child === id ? needed - 1 : rank; child = up; }
    await assert.rejects(service(category).applyMasteryRanks('u', category, ranks), /Prerequisite not met/, id);
  }
});

test('tournament bots roll legal builds', async () => {
  const data = { getSkillsForWeapon: (c) => trees[c] ?? [] };
  // A bot never carries a Shield or a Rune.
  for (const category of Object.keys(trees).filter((c) => !['shield', 'rune'].includes(c))) for (let seed = 0; seed < 100; seed++) {
    const { ranks } = rollTournamentMastery(data, category, 10, `${category}-${seed}`);
    assert.equal(Object.values(ranks).reduce((a, b) => a + b, 0), 10);
    await service(category).applyMasteryRanks('u', category, ranks);
  }
});

test('the layout: centred root, one row per depth, no overlap, mirrored', () => {
  for (const [category, skills] of Object.entries(trees)) {
    const { nodes, edges } = treeLayout(skills);
    const at = Object.fromEntries(nodes.map((n) => [n.id, n]));
    assert.equal(nodes.length, skills.length, category);
    assert.equal(at[skills[0].id].x, 0); assert.equal(at[skills[0].id].row, 0);
    assert.equal(new Set(nodes.map((n) => `${n.x},${n.row}`)).size, nodes.length, category + ' overlaps');
    for (const n of nodes) for (const other of nodes) if (n !== other && n.row === other.row) assert(Math.abs(n.x - other.x) >= 1, `${category}: ${n.id} touches ${other.id}`);
    assert.deepEqual(edges.map((e) => [e.from, e.to, e.rank]).sort(),
      skills.flatMap((s) => skillGates(s).map((gate) => [gate.skillId, s.id, gate.rank])).sort(), category);
    for (const s of skills) if (s.prerequisite) assert.equal(at[s.id].row, at[s.prerequisite.skillId].row + 1);
  }
  const sum = (layout, row) => layout.nodes.filter((n) => n.row === row).reduce((total, n) => total + n.x, 0);
  const staff = treeLayout(trees.staff);
  for (let row = 0; row < 5; row++) assert.equal(sum(staff, row), 0, 'staff row ' + row);
  assert.equal(staff.nodes.find((n) => n.id === 'blizzard').x, 0, 'the long branch hangs in the middle');
  // Dagger's branches differ in width below row 2; the two branches themselves mirror each other.
  const dagger = treeLayout(trees.dagger);
  for (const row of [0, 1, 2]) assert.equal(sum(dagger, row), 0, 'dagger row ' + row);
  // Equal branches of equal width sum to 0 on every row.
  const skill = (id, parent) => ({ id, prerequisite: parent ? { skillId: parent, rank: 1 } : null });
  const even = treeLayout([skill('a'), skill('b', 'a'), skill('c', 'a'), skill('d', 'b'), skill('e', 'b'), skill('f', 'c'), skill('g', 'c')]);
  for (const row of [0, 1, 2]) assert.equal(sum(even, row), 0);
});

test('a learned new skill that has no effect yet does not crash a battle', () => {
  const statuses = Object.fromEntries(require(path.join(root, 'status_effects.json')).statusEffects.map((x) => [x.id, x]));
  for (const category of ['dagger', 'staff', 'rod', 'bow', 'sword', 'greatsword', 'shield', 'rune']) for (const def of trees[category]) {
    // A free passive asked for as a skill never lets the old engine's fight move on: no Gambit can hold such a line.
    if (def.id === 'arcane_dynamo') continue;
    const skill = { ...resolveRankScaledSkill(def, def.maxRank), masteryRank: def.maxRank };
    const snapshot = { characterName: 'c', level: 10, hp: 500, maxHp: 500, sp: 5000, maxSp: 5000, atk: 50, matk: 50, def: 0, mdefPercent: 0, accuracy: 500, evasion: 0, critChance: 0,
      agi: 5, dex: 5, attackSpeed: 0, castTimeReduction: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0,
      statusEffects: [], skills: { [def.id]: skill }, skillDefs: { [def.id]: skill }, masteryEquipment: [{ slot: 'mainHand', category, twoHanded: category === 'staff' }] };
    const foe = { id: 'm', name: 'm', level: 1, hp: 300, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0, atkSpeedTicks: 4, combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, moveSpeedBase: 50, gambit: [] };
    const page = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId: def.id } } }, { priority: 2, conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
    assert.doesNotThrow(() => BattleEngine.simulateBattle(snapshot, foe, page, 'seed', { statusEffectDefs: statuses, itemDefinitions: {} }), def.id);
  }
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok - ${name}`); }
    catch (error) { failed++; console.error(`not ok - ${name}\n  ${error.message}`); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
