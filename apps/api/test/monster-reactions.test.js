// Direct-execution Node test: `node apps/api/test/monster-reactions.test.js` (after building shared).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { BattleEngine, simulateBattleV2 } = require(path.join(root, 'packages/shared/dist/battle-engine'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const catalogSkills = Object.fromEntries(read('skill_trees.json').monsterSkills.map((skill) => [skill.id, skill]));
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((monster) => [monster.id, monster]));

const MUD = 'monster_skill_sticky_mud', SNARE = 'monster_skill_silk_snare', VENOM = 'monster_skill_greater_poison';
const SNARE_KEY = `skill:${SNARE}`;

const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 100, maxSp: 100, atk: 20, matk: 20, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 150, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const bow = { basicAttackDamageType: 'ranged', basicAttackRange: 9, combatStyle: 'ranged' };
const staff = { basicAttackDamageType: 'magic' };
const attackLines = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
const castLines = (skillId) => ({ lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId } } }] });
const hero = (column, o = {}, gambits = attackLines, id = 'c', row = 5) => ({ id, kind: 'character', team: 'a', position: { row, column }, snapshot: stats(o), gambits, inventory: {} });
const monster = (definitionId, column, o = {}, gambits = [], id = 'm', row = 5) => ({
  id, definitionId, kind: 'monster', team: 'b', position: { row, column }, gambits, inventory: {}, attackIntervalTicks: 2,
  snapshot: stats({ passiveSkills: monsters[definitionId]?.passiveSkills ?? [], ...o }),
});
const monsterAttack = [{ condition: { type: 'always' }, action: { type: 'attack' } }];
/** The catalogue skills, with a reaction overridden (a chance of 1 makes a scenario certain). */
const skills = (overrides = {}) => Object.fromEntries(Object.entries(catalogSkills).map(([id, skill]) => [id, overrides[id] ? { ...skill, reaction: { ...skill.reaction, ...overrides[id] } } : skill]));
const fight = (actors, { seed = 's', maxTicks = 200, defs = skills(), statusDefs = statuses, extraSkills = {} } = {}) => simulateBattleV2({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { skills: { ...defs, ...extraSkills }, statuses: statusDefs }, actors,
});
const applied = (result, statusId) => result.events.filter((e) => e.action === 'status_apply' && e.payload.statusId === statusId);
const pulls = (result) => result.events.filter((e) => e.action === 'move' && e.payload.reason === 'pull');
const distance = (a, b) => Math.max(Math.abs(a.row - b.row), Math.abs(a.column - b.column));

// ---- catalogue ------------------------------------------------------------------
assert.deepEqual(catalogSkills[MUD].reaction, { trigger: 'basic_hit', chance: 0.5, applyStatus: 'sticky_mud', durationTicks: 20 });
assert.deepEqual(catalogSkills[SNARE].reaction, { trigger: 'damaged', chance: 0.2, cooldownTicks: 20, minDistance: 2, pull: true });
const venom = catalogSkills[VENOM].reaction;
assert.deepEqual({ ...venom, damagePerTick: undefined }, { trigger: 'damaged', chance: 0.15, maxDistance: 1, damageType: 'physical', applyStatus: 'poison', damagePerTick: undefined, durationTicks: 60, damageIntervalTicks: 10 });
// The numbers come from measurement; the two texts must say the one in use.
for (const text of [catalogSkills[VENOM].description, catalogSkills[VENOM].descriptionPt]) assert.ok(text.includes(` ${venom.damagePerTick} `), `${venom.damagePerTick} in: ${text}`);
assert.equal(statuses.sticky_mud.attackSpeedPenaltyPerStack, 10);
assert.equal(statuses.sticky_mud.maxStacks, 5);
assert.deepEqual([monsters.mon_mudcrawler.passiveSkills, monsters.mon_giantspider.passiveSkills, monsters.mon_venomviper.passiveSkills], [[MUD], [SNARE], [VENOM]]);
assert.ok(!JSON.stringify(monsters.mon_venomviper.gambit).includes('poison_sting'), 'the viper no longer casts Poison Sting');
assert.ok(catalogSkills.monster_skill_silk_prey && catalogSkills.monster_skill_poison_sting, 'the old definitions stay for replays');

// ---- Sticky Mud -------------------------------------------------------------------
const crawl = (seed, options = {}) => fight([hero(4, {}, { lines: [] }), monster('mon_mudcrawler', 5, {}, monsterAttack)], { seed, ...options });
{
  let hits = 0, mud = 0;
  for (let seed = 0; seed < 40; seed++) {
    // One stack lasts 20 ticks: attacks 14 ticks apart never reach the cap, so every hit rolls.
    const result = fight([hero(4, {}, { lines: [] }), { ...monster('mon_mudcrawler', 5, {}, monsterAttack), attackIntervalTicks: 14 }], { seed: `mud:${seed}`, maxTicks: 280 });
    hits += result.events.filter((e) => e.action === 'attack' && e.payload.hit).length;
    mud += applied(result, 'sticky_mud').length;
  }
  assert.ok(Math.abs(mud / hits - 0.5) < 0.05, `50% of the hits, got ${mud}/${hits}`);
  const result = crawl('cap', { defs: skills({ [MUD]: { chance: 1 } }) });
  const stacks = result.events.map((e) => e.actorStates.c.statusEffects.filter((s) => s.type === 'sticky_mud'));
  assert.equal(Math.max(...stacks.map((s) => s.length)), 5, 'never above 5 stacks');
  assert.ok(stacks.flat().every((s) => s.expiresAtTick - s.appliedAtTick === 20), 'each stack lasts 10 s');
  assert.equal(applied(result, 'sticky_mud')[0].payload.sourceSkillId, MUD);
  // The penalty is real: a muddy hero attacks less often.
  const swings = (chance) => fight([hero(4), monster('mon_mudcrawler', 5, {}, monsterAttack)], { maxTicks: 400, defs: skills({ [MUD]: { chance } }) })
    .events.filter((e) => e.action === 'attack' && e.actorId === 'c').length;
  assert.ok(swings(1) < swings(0), 'Attack Speed is reduced');
}

// ---- Silk Snare -------------------------------------------------------------------
const certain = { defs: skills({ [SNARE]: { chance: 1 } }) };
{
  const result = fight([hero(0, bow), monster('mon_giantspider', 9)], { ...certain, maxTicks: 60 });
  assert.equal(pulls(result).length, 1, 'once beside her there is nothing left to pull');
  const [pull] = pulls(result);
  assert.deepEqual([pull.actorId, pull.targetIds], ['m', ['c']]);
  assert.deepEqual([pull.payload.from, pull.payload.to], [{ row: 5, column: 0 }, { row: 5, column: 8 }], 'nearest free cell beside the spider');
  assert.equal(pull.payload.sourceSkillId, SNARE);
  assert.deepEqual(result.actorsAfter.c.position, { row: 5, column: 8 });
  const taken = fight([hero(0, bow), monster('mon_giantspider', 9), hero(8, {}, { lines: [] }, 'idle')], { ...certain, maxTicks: 30 });
  assert.deepEqual(pulls(taken)[0].payload.to, { row: 6, column: 8 }, 'an occupied cell is skipped, ties resolved in a fixed order');
  // At the edge of the grid and in a corner.
  const corner = fight([hero(0, bow), monster('mon_giantspider', 9, {}, [], 'm', 0)], { ...certain, maxTicks: 30 });
  assert.equal(distance(pulls(corner)[0].payload.to, { row: 0, column: 9 }), 1);
}
{
  // No free cell: nothing happens and the cooldown is not spent.
  const ring = [[4, 8], [4, 9], [6, 8], [6, 9], [5, 8], [4, 7], [5, 7], [6, 7]];
  const wall = ring.map(([row, column], i) => hero(column, {}, { lines: [] }, `w${i}`, row));
  const result = fight([hero(0, bow), monster('mon_giantspider', 9), ...wall], { ...certain, maxTicks: 40 });
  assert.ok(result.events.some((e) => e.action === 'attack' && e.targetIds[0] === 'm'), 'the spider is hit');
  assert.equal(pulls(result).length, 0);
  assert.ok(!result.actorsAfter.m.cooldowns[SNARE_KEY], 'cooldown not spent');
}
{
  // At most once every 10 s: a hero who walks back out is pulled again only after the cooldown.
  const heroes = [hero(0, bow, attackLines, 'c', 5), hero(0, bow, attackLines, 'd', 3), hero(0, bow, attackLines, 'e', 7)];
  const result = fight([...heroes, monster('mon_giantspider', 9)], { ...certain, maxTicks: 120 });
  const ticks = pulls(result).map((e) => e.tick);
  assert.equal(ticks.length, 3, 'each of the three is pulled once');
  assert.ok(ticks[1] - ticks[0] >= 20 && ticks[2] - ticks[1] >= 20, `20 ticks apart, got ${ticks}`);
}
{
  // A melee attacker is never pulled; a hit from 1 away never counts.
  assert.equal(pulls(fight([hero(8), monster('mon_giantspider', 9)], certain)).length, 0);
  // Poison skills and the old web are gone from the new spider: no Web Pack.
  assert.equal(applied(fight([hero(8, {}, { lines: [] }), monster('mon_giantspider', 9, {}, monsterAttack)]), 'web_pack').length, 0);
  // A skill's direct damage pulls too.
  const bolt = { target: 'foe', ranged: true, maxRange: 9, damageType: 'magical', baseCastTicks: 2, spCost: 1, cooldownTicks: 40, effect: { dmgMult: 1 } };
  const caster = fight([hero(0, { skills: { bolt }, skillDefs: { bolt } }, castLines('bolt')), monster('mon_giantspider', 9)], { ...certain, maxTicks: 30, extraSkills: { bolt } });
  assert.equal(pulls(caster).length, 1);
}
{
  let chances = 0, pulled = 0;
  for (let seed = 0; seed < 300; seed++) {
    const result = fight([hero(0, bow), monster('mon_giantspider', 9)], { seed: `silk:${seed}`, maxTicks: 100 });
    const first = result.events.findIndex((e) => e.action === 'move' && e.payload.reason === 'pull');
    chances += result.events.slice(0, first < 0 ? undefined : first).filter((e) => e.action === 'attack' && e.payload.hit).length;
    pulled += first < 0 ? 0 : 1;
  }
  assert.ok(Math.abs(pulled / chances - 0.2) < 0.04, `20% of the hits, got ${pulled}/${chances}`);
}

// ---- Greater Poison ----------------------------------------------------------------
const venomous = { defs: skills({ [VENOM]: { chance: 1 } }) };
const viperFight = (heroOverrides, column = 8, options = venomous) => fight([hero(column, heroOverrides), monster('mon_venomviper', 9)], options);
{
  const result = viperFight({}, 8, { ...venomous, maxTicks: 80 });
  const [first] = applied(result, 'poison');
  assert.deepEqual([first.actorId, first.targetIds[0], first.payload.sourceSkillId], ['m', 'c', VENOM]);
  const ticks = result.events.filter((e) => e.action === 'status_tick' && e.tick <= first.tick + 60);
  assert.deepEqual(ticks.map((e) => e.tick - first.tick), [10, 20, 30, 40, 50, 60], '6 hits');
  assert.deepEqual([...new Set(ticks.map((e) => e.payload.damage))], [venom.damagePerTick]);
  assert.equal(applied(viperFight({ statusEffects: [{ type: 'antidote_ward', appliedAtTick: 0, expiresAtTick: 1000 }] }), 'poison').length, 0, 'the ward keeps it off');
  assert.equal(applied(viperFight(staff), 'poison').length, 0, 'magic damage never triggers');
  assert.equal(applied(viperFight(bow, 3), 'poison').length, 0, 'a hit from range never triggers');
  assert.ok(applied(viperFight(bow), 'poison').length > 0, 'an adjacent physical arrow does');
  let hits = 0, poisoned = 0;
  for (let seed = 0; seed < 300; seed++) {
    const run = viperFight({}, 8, { seed: `venom:${seed}`, maxTicks: 100 });
    const first = run.events.findIndex((e) => e.action === 'status_apply' && e.payload.statusId === 'poison');
    hits += run.events.slice(0, first < 0 ? undefined : first).filter((e) => e.action === 'attack' && e.payload.hit).length;
    poisoned += first < 0 ? 0 : 1;
  }
  assert.ok(Math.abs(poisoned / hits - 0.15) < 0.03, `15% of the hits, got ${poisoned}/${hits}`);
}

// ---- what never triggers a reaction --------------------------------------------------
{
  // Poison ticking on the viper.
  const carried = { type: 'poison', appliedAtTick: 0, expiresAtTick: 60, nextDamageAtTick: 10, damageIntervalTicks: 10, damagePerTick: 5, damageType: 'magic', sourceActorId: 'c' };
  const ticking = fight([hero(8, {}, { lines: [] }), monster('mon_venomviper', 9, { statusEffects: [carried] })], venomous);
  assert.ok(ticking.events.some((e) => e.action === 'status_tick'));
  assert.equal(applied(ticking, 'poison').length, 0);
  // Reflected damage: the viper's blows bounce back on it.
  const mirror = { type: 'physical_reflection', appliedAtTick: 0, expiresAtTick: 1000, reflectPercent: 30 };
  const reflected = fight([hero(8, { statusEffects: [mirror] }, { lines: [] }), monster('mon_venomviper', 9, {}, monsterAttack)], venomous);
  assert.ok(reflected.events.some((e) => e.action === 'reflect'));
  assert.equal(applied(reflected, 'poison').length, 0);
  // Area splash: only the main target is "hit".
  const swing = { target: 'foe', damageType: 'physical', baseCastTicks: 0, spCost: 0, cooldownTicks: 10, effect: { type: 'physical_damage', areaRadius: 1 } };
  const splashed = fight([hero(8, { skills: { swing }, skillDefs: { swing } }, castLines('swing')), monster('blocker', 9, {}, [], 'a0'), monster('mon_venomviper', 9, {}, [], 'z', 4)], { ...venomous, extraSkills: { swing } });
  assert.ok(splashed.events.some((e) => e.action === 'use_skill' && e.targetIds[0] === 'a0'), 'the blocker is the main target');
  assert.ok(splashed.events.some((e) => e.action === 'splash' && e.targetIds[0] === 'z'), 'the viper is only splashed');
  assert.equal(applied(splashed, 'poison').length, 0);
  // A lethal blow does not react.
  assert.equal(applied(viperFight({ atk: 1000000 }), 'poison').length, 0);
}

// ---- an input frozen before this change --------------------------------------------
{
  const frozen = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/monster-reactions-frozen-input.json'), 'utf8'));
  const result = simulateBattleV2(frozen);
  assert.ok(applied(result, 'web_pack').length && applied(result, 'poison').length, 'Silk Prey and Poison Sting still act');
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(result.events)).digest('hex'), '58629a2bcc4248e0d2821f5f3bb9ecb738ab1811f66ec1a1eb277b8be420750e', 'same events as before reactions existed');
}
console.log('monster-reactions: passed');
