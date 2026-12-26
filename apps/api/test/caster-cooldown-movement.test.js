const assert = require('node:assert/strict');
const { replayBattleV2 } = require('../../../packages/shared/dist');
const fireBall = require('../../../skill_trees.json').trees.staff.find(skill => skill.id === 'fire_ball');
const stats = {
  level: 33, hp: 390, maxHp: 390, sp: 1000, maxSp: 1000,
  atk: 10, matk: 20, def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0,
  hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 5, dex: 5,
  attackSpeed: 400, moveSpeed: 200, basicAttackRange: 0,
};
function battle(extraLines = [], skill = fireBall) {
  return {
    version: 2, tickDurationMs: 500, seed: 'caster-cooldown-movement', definitions: {},
    actors: [
      { id: 'mage', kind: 'character', team: 'a', position: { row: 5, column: 0 },
        snapshot: { ...stats, skills: { [skill.id]: true }, skillDefs: { [skill.id]: skill } },
        inventory: {}, gambits: { lines: [
          { priority: 1, conditions: [{ id: 'foe_nearest' }], action: { id: 'use_skill', skillId: skill.id } },
          ...extraLines,
        ] } },
      { id: 'monster', kind: 'monster', team: 'b', position: { row: 5, column: 9 },
        snapshot: { ...stats, hp: 10000, maxHp: 10000, moveSpeed: 0 }, inventory: {}, gambits: { lines: [] } },
    ],
  };
}
const mageEvents = result => result.events.filter(event => event.actorId === 'mage');
const onlySpells = mageEvents(replayBattleV2(battle(), 30));
assert(onlySpells.filter(event => event.action === 'use_skill').length >= 2, 'fixture must exercise multiple casts and cooldown gaps');
assert.deepEqual(onlySpells.filter(event => event.action === 'move'), [], 'a spell-only mage must wait in place during cooldown');
assert(!onlySpells.some(event => event.action === 'attack'));

const disabledAttack = { priority: 2, enabled: false, conditions: [{ id: 'always' }], action: { id: 'attack' } };
assert(!mageEvents(replayBattleV2(battle([disabledAttack]), 30)).some(event => event.action === 'move'), 'disabled attacks cannot authorize movement');
const conditionalAttack = { priority: 2, conditions: [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 20 } }], action: { id: 'attack' } };
assert(!mageEvents(replayBattleV2(battle([conditionalAttack]), 30)).some(event => event.action === 'move'), 'an unmatched attack condition cannot authorize movement');

const attack = { priority: 2, conditions: [{ id: 'always' }], action: { id: 'attack' } };
const withAttack = mageEvents(replayBattleV2(battle([attack]), 14));
assert(withAttack.some(event => event.action === 'move'), 'under the old rules a valid melee attack approaches during the skill cooldown');
const shortRange = mageEvents(replayBattleV2(battle([], { ...fireBall, maxRange: 3 }), 2));
assert(shortRange.some(event => event.action === 'move'), 'an out-of-range spell still approaches without an attack gambit');
assert(!shortRange.some(event => event.action === 'cast_start'), 'movement must bring the spell into range before casting');

const ranged = battle([attack]);
ranged.actors[0].snapshot.basicAttackRange = 8;
ranged.actors[0].snapshot.basicAttackDamageType = 'ranged';
assert(!mageEvents(replayBattleV2(ranged, 30)).some(event => event.action === 'move'), 'a ranged attack already in range must not approach');
// ---- movementRulesVersion 2: a character walks to its basic attack only if the blow lands before a spell is back.
const skills = Object.values(require('../../../skill_trees.json').trees).flat();
const skillOf = id => skills.find(skill => skill.id === id);
const v2 = (input, change = () => {}) => { input.movementRulesVersion = 2; change(input); return input; };
const moves = events => events.filter(event => event.action === 'move').length;
const swift = input => { input.actors[0].snapshot.castTimeReduction = 50; };
for (const id of ['wisp_flow', 'ice_bolt', 'fire_ball']) {
  const skill = { ...skillOf(id), requiresWeaponEquipped: undefined };
  const range = Number(skill.maxRange);
  const near = input => { swift(input); input.actors[1].position.column = range; };
  const old = mageEvents(replayBattleV2(((input) => { near(input); return input; })(battle([attack], skill)), 60));
  assert(moves(old) > 0, `${id}: a battle frozen with the old rules replays as it was`);
  const now = mageEvents(replayBattleV2(v2(battle([attack], skill), near), 60));
  assert(now.filter(event => event.action === 'use_skill').length >= 3, `${id}: keeps casting`);
  assert.equal(moves(now), 0, `${id}: 1 second is not enough to get there, so it waits`);
}
{ // Fire Blast, 25 s away: the whole walk and the blow, without turning back.
  const skill = { ...skillOf('fire_blast'), requiresWeaponEquipped: undefined };
  const events = mageEvents(replayBattleV2(v2(battle([attack], skill), swift), 60));
  const cast = events.findIndex(event => event.action === 'use_skill'), blow = events.findIndex(event => event.action === 'attack');
  assert(cast >= 0 && blow > cast, 'it gets there and hits');
  assert(events.slice(cast, blow).filter(event => event.action === 'move').length >= 8 && !events.slice(cast, blow).some(event => event.action === 'cast_start'));
}
{ // Close and quick enough to hit within the second: it goes.
  const quick = v2(battle([attack]), input => { swift(input); input.actors[0].snapshot.attackSpeed = 1e6; input.actors[1].position.column = 2; });
  const events = mageEvents(replayBattleV2(quick, 30));
  assert.equal(moves(events), 1); assert(events.some(event => event.action === 'attack'));
}
{ // The spell will not be back: no SP for it, or not learned. Nothing to wait for.
  const dry = mageEvents(replayBattleV2(v2(battle([attack]), input => { swift(input); input.actors[0].snapshot.sp = 12; }), 60));
  assert(dry.some(event => event.action === 'use_skill') && dry.some(event => event.action === 'attack'), 'out of SP, it goes and hits');
  const unknown = mageEvents(replayBattleV2(v2(battle([attack]), input => { input.actors[0].snapshot.skills = {}; }), 40));
  assert(unknown.some(event => event.action === 'attack'));
}
{ // An Attack line above the spell does not wait for it.
  const first = mageEvents(replayBattleV2(v2(battle([{ ...attack, priority: 0 }]), swift), 40));
  assert(moves(first) > 0);
}
{ // Monsters are not touched by it.
  const run = version => { const input = battle([], skillOf('ice_bolt')); input.movementRulesVersion = version;
    const [mage, foe] = input.actors; Object.assign(foe, { gambits: { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_skill', skillId: 'ice_bolt' } }, attack] } });
    Object.assign(foe.snapshot, { moveSpeed: 200, skills: { ice_bolt: true }, skillDefs: { ice_bolt: { ...skillOf('ice_bolt'), requiresWeaponEquipped: undefined } } });
    mage.gambits.lines = []; return replayBattleV2(input, 60).events; };
  assert.deepEqual(run(2), run(1));
}
console.log('caster-cooldown-movement: spell-only/disabled/conditional idle, valid melee approach, spell range and ranged attack passed');
