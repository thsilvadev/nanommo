// Staff and Rod hit physically like any melee weapon; Fire Ball is softer; Light Wisp opens earlier.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/staff-rod-basic-attack.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { CharacterService } = require('../dist/apps/api/src/modules/character/character.service');
const { tournamentActor, rollTournamentMastery, defaultTournamentGambits } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
const trees = require(path.join(root, 'skill_trees.json')).trees;
const itemsJson = require(path.join(root, 'items.json'));
const items = (Array.isArray(itemsJson) ? itemsJson : Object.values(itemsJson)).flat();
const statuses = require(path.join(root, 'status_effects.json')).statusEffects;

const { basicAttackForWeapons, BattleEngine, resolveRankScaledSkill } = shared;
const fireBall = trees.staff.find(s => s.id === 'fire_ball');
const wisp = trees.rod.find(s => s.id === 'wisp_flow');

// The helper: only a bow attacks from afar.
const melee = { basicAttackDamageType: 'melee', basicAttackRange: 0 };
for (const weapons of [['staff'], ['rod'], ['rod', 'rune'], []]) assert.deepEqual(basicAttackForWeapons(weapons), melee, String(weapons));
assert.deepEqual(basicAttackForWeapons(['bow']), { basicAttackDamageType: 'ranged', basicAttackRange: 8 });

// Engine: a staff basic attack is ATK against DEF; MATK and MDEF do not matter.
const base = {
  level: 1, hp: 100000, maxHp: 100000, sp: 500, maxSp: 500, atk: 10, matk: 500, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0,
  critChance: 0, agi: 5, dex: 5, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0,
};
const hit = (foe, action = { id: 'attack' }, self = {}) => shared.replayBattleV2({
  version: 2, seed: 'staff', tickDurationMs: 500, definitions: {}, actors: [
    { id: 'a', team: 'a', kind: 'character', position: { row: 5, column: 4 }, inventory: {},
      snapshot: { ...base, ...basicAttackForWeapons(['staff']), ...self }, gambits: { lines: [{ conditions: [{ id: 'always' }], action }] } },
    { id: 'b', team: 'b', kind: 'monster', position: { row: 5, column: 5 }, inventory: {}, snapshot: { ...base, ...foe }, gambits: [] },
  ],
}, 40).events.find(e => e.actorId === 'a' && ['attack', 'use_skill'].includes(e.action)).payload.damage;
const plain = hit({});
assert.ok(plain >= 9 && plain <= 11, `ATK-sized basic attack, got ${plain}`);
assert.equal(hit({ mdefPercent: 90 }), plain, 'MDEF does not reduce it');
assert.ok(hit({ def: 100 }) < plain, 'DEF reduces it');

// A stored input that says 'magic' (queued before Staff and Rod turned physical) still replays as MATK against MDEF.
const stored = { basicAttackDamageType: 'magic' };
const magic = hit({}, undefined, stored);
assert.ok(magic >= 450 && magic <= 550, `MATK-sized basic attack, got ${magic}`);
assert.equal(hit({ def: 100 }, undefined, stored), magic, 'DEF does not reduce it');
assert.ok(hit({ mdefPercent: 50 }, undefined, stored) < magic, 'MDEF reduces it');

// Fire Ball rank 5: MATK x 0.8 + 100. Without matkMultiplier a definition keeps the old number.
const ball = { ...resolveRankScaledSkill(fireBall, 5), masteryRank: 5, baseCastTicks: 0, effect: { ...fireBall.effect, burnChance: 0 } };
const oldBall = { ...ball, effect: { type: 'magic_damage', flatPerRank: 20 } };
const raw = def => ({ type: 'magic_damage', flatPerRank: def });
const cast = (def, matk) => hit({}, { id: 'use_skill', params: { skillId: 'fire_ball' } }, { matk, skills: { fire_ball: def }, skillDefs: { fire_ball: def } });
const flat = value => ({ ...oldBall, masteryRank: 1, effect: raw(value) });
assert.equal(cast(ball, 1000), cast(flat(900), 0), 'group engine: MATK x 0.8 + 100');
assert.equal(cast(oldBall, 1000), cast(flat(1100), 0), 'group engine: old definitions are unchanged');
const solo = (def, matk) => BattleEngine.simulateBattle(
  { ...base, ...melee, combatStyle: 'ranged', matk, sp: 5000, maxSp: 5000, statusEffects: [], castTimeReduction: 0, skills: { fire_ball: def }, skillDefs: { fire_ball: def }, masteryEquipment: [] },
  { id: 'dummy', name: 'Dummy', level: 1, hp: 500, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 0, evasion: 0, critChance: 0, atkSpeedTicks: 99, gambit: [] },
  { lines: [{ conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId: 'fire_ball' } } }] },
  'staff-solo', { statusEffectDefs: {}, itemDefinitions: {} },
).log.events.find(e => e.action === 'use_skill').damage;
assert.equal(solo(ball, 1000), solo(flat(900), 0), 'solo engine: MATK x 0.8 + 100');

// The three battle paths share the helper.
for (const file of ['battle/battle.service.ts', 'party/shared-battle.service.ts', 'tournament/tournament-loadout.ts']) {
  const source = fs.readFileSync(path.join(root, 'apps/api/src/modules', file), 'utf8');
  assert.ok(!source.includes("'magic' : 'melee'"), file);
  assert.ok(source.includes('basicAttackForWeapons('), file);
}

// Light Wisp opens with one rank of Light of Heaven.
assert.deepEqual(wisp.prerequisite, { skillId: 'light_of_heaven', rank: 1 });
const data = {
  getItems: () => itemsJson, getItemById: id => items.find(item => item?.id === id),
  getSkillsForWeapon: weapon => trees[weapon] ?? [], getStatusEffects: () => statuses,
};
const allocate = (category, level, targetRanks) => {
  const row = { characterId: 'c', weaponType: category, level, xp: 0, spentSkillPoints: 0, skillRanks: {} };
  const repo = { findOne: async () => row, save: async value => value };
  const masteryRepo = { manager: { transaction: run => run({ getRepository: () => repo }) } };
  const service = new CharacterService({ findOne: async () => ({ id: 'c', userId: 'u' }) }, masteryRepo, {}, {}, {}, data,
    { runFutureCombatMutation: async (_id, run) => run() });
  return service.applyMasteryRanks('u', category, targetRanks);
};

// A Staff fighter of the tournament still walks into melee range and attacks when it has no SP for its spells.
const fighter = (id, weapon) => ({
  id, name: id, kind: 'bot', team: 'x', level: 99, locked: true, courtesy: [], mastery: [],
  gear: [{ id: id + '-w', slot: 'mainHand', itemId: weapon }], gambits: defaultTournamentGambits(undefined, {}),
});
for (const weapon of ['equip_staff_t1', 'equip_rod_t1']) {
  const actors = ['a', 'b'].map(team => ({ ...tournamentActor(data, fighter(team, weapon), 'seed:' + team), team, position: { row: 5, column: team === 'a' ? 1 : 8 } }));
  const result = shared.replayBattleV2({ version: 2, movementRulesVersion: 1, seed: weapon, tickDurationMs: 500, maxTicks: 120, definitions: {}, actors }, 120);
  assert.ok(result.events.some(e => e.action === 'move'), weapon + ' walks');
  assert.ok(result.events.some(e => e.action === 'attack' && e.payload.damage > 0), weapon + ' lands a basic attack');
}

(async () => {
  assert.deepEqual((await allocate('rod', 2, { light_of_heaven: 1, wisp_flow: 1 })).skillRanks, { light_of_heaven: 1, wisp_flow: 1 });
  assert.equal((await allocate('rod', 10, { light_of_heaven: 5, wisp_flow: 5 })).spentSkillPoints, 10);
  await assert.rejects(allocate('rod', 2, { wisp_flow: 1 }), /Prerequisite/);
  await assert.rejects(allocate('staff', 6, { fire_ball: 4, fire_blast: 1 }), /Prerequisite/);
  // Bots follow the same gate.
  const early = Array.from({ length: 40 }, (_, i) => rollTournamentMastery(data, 'rod', 3, 'bot' + i).ranks)
    .some(ranks => ranks.wisp_flow && ranks.light_of_heaven < 5);
  assert.ok(early, 'a bot can roll Light Wisp before Light of Heaven 5');
  console.log('staff-rod-basic-attack: passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
