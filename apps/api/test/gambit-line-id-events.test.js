// Gambit Cards: the V2 engine writes the id of the gambit line that chose an action onto the
// events it produced (payload.gambitLineId). Log-only: the same page without ids replays to the
// very same events, outcome and duration once the field is stripped.
// Run: pnpm --filter @nanommo/shared build && node apps/api/test/gambit-line-id-events.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const trees = require(path.join(root, 'skill_trees.json'));
const itemsJson = require(path.join(root, 'items.json'));
const statusEffectDefs = Object.fromEntries(require(path.join(root, 'status_effects.json')).statusEffects.map((s) => [s.id, s]));
const potion = Object.values(itemsJson).filter(Array.isArray).flat().find((i) => i.id === 'pot_hp_small');
const warCry = { ...Object.values(trees.trees).flat().find((s) => s.id === 'war_cry'), masteryRank: 1 };
assert.equal(potion.effect.type, 'heal_hp');
assert.equal(warCry.baseCastTicks, 4, 'War Cry has a cast time');

const character = { characterId: 'hero', characterName: 'Hero', level: 10, hp: 2000, maxHp: 2000, sp: 1000, maxSp: 1000, atk: 150, matk: 1, def: 0, mdefPercent: 0,
  accuracy: 999, evasion: 0, critChance: 0, agi: 5, dex: 5, attackSpeed: 300, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, combatStyle: 'melee',
  basicAttackDamageType: 'melee', basicAttackRange: 0, statusEffects: [], skills: { war_cry: warCry }, skillDefs: { war_cry: warCry }, masteryEquipment: [] };
// A monster that never walks and hits back; the run below moves it to the far edge, out of melee range.
const monster = { id: 'dummy', name: 'Dummy', level: 10, hp: 1500, atk: 60, matk: 0, def: 0, mdefPercent: 0, accuracy: 999, evasion: 0, critChance: 0, atkSpeedTicks: 6,
  combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, moveSpeedBase: 0, gambit: [{ priority: 1, condition: { type: 'always' }, action: { type: 'attack' } }] };
const page = [
  { id: 'L-skill', priority: 1, conditions: [{ id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }], action: { id: 'use_skill', params: { skillId: 'war_cry', skillRank: 1 } } },
  { id: 'L-potion', priority: 2, conditions: [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 99 } }], action: { id: 'use_item', params: { itemId: 'pot_hp_small', target: 'self' } } },
  { id: 'L-attack', priority: 3, conditions: [{ id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }], action: { id: 'attack' } },
];
const solo = (lines, persistedInput) => shared.simulateBattleV2Solo(character, monster, { lines }, 'gambit-line-id', { statusEffectDefs, itemDefinitions: { pot_hp_small: potion }, inventory: { pot_hp_small: 50 }, persistedInput });
// Solo deployment puts two melee actors side by side; replay the same input with them at opposite edges.
const run = (lines) => {
  const input = JSON.parse(JSON.stringify(solo(lines).v2Input));
  input.actors.find((a) => a.kind === 'character').position = { row: 5, column: 0 };
  input.actors.find((a) => a.kind === 'monster').position = { row: 5, column: 9 };
  return solo(lines, input);
};

const withIds = run(page);
const events = withIds.v2Result.events;
const mine = events.filter((e) => e.actorId === 'hero');
const of = (action) => mine.filter((e) => e.action === action);

assert(of('attack').length > 0, 'the character attacks');
for (const e of of('attack')) assert.equal(e.payload.gambitLineId, 'L-attack', `attack at tick ${e.tick}`);
assert(of('cast_start').length > 0, 'War Cry is cast');
for (const e of of('cast_start')) assert.equal(e.payload.gambitLineId, 'L-skill', `cast_start at tick ${e.tick}`);
const skillUses = of('use_skill').filter((e) => e.payload.skillId === 'war_cry');
assert(skillUses.length > 0, 'War Cry resolves');
for (const e of skillUses) assert.equal(e.payload.gambitLineId, 'L-skill', `use_skill at tick ${e.tick}`);
assert(of('use_item').length > 0, 'the potion is drunk');
for (const e of of('use_item')) assert.equal(e.payload.gambitLineId, 'L-potion', `use_item at tick ${e.tick}`);
const firstApproach = of('move').find((e) => e.payload.reason === 'approach');
assert(firstApproach, 'the character walks to the monster');
assert(['L-attack', 'L-skill'].includes(firstApproach.payload.gambitLineId), 'the approach names the line that asked for it');

assert(events.some((e) => e.actorId !== 'hero' && e.action === 'attack'), 'the monster attacks');
for (const e of events.filter((x) => x.actorId !== 'hero')) assert(!('gambitLineId' in e.payload), `monster ${e.action} at tick ${e.tick} has no line id`);
for (const e of events.filter((x) => /^status/.test(x.action) || ['splash', 'reflect', 'regen', 'sp_refund', 'target', 'ko', 'revive'].includes(x.action)))
  assert(!('gambitLineId' in e.payload), `${e.action} at tick ${e.tick} has no line id`);
for (const e of mine.filter((x) => x.action === 'move' && x.payload.reason !== 'approach')) assert(!('gambitLineId' in e.payload));
// The legacy solo view carries it on the action events it spreads.
assert(withIds.log.events.some((e) => e.actor === 'character' && e.action === 'attack' && e.gambitLineId === 'L-attack'), 'legacy log inherits it');

// Same page without ids: no line id anywhere, and otherwise the very same battle.
const withoutIds = run(page.map(({ id, ...line }) => line));
assert(!withoutIds.v2Result.events.some((e) => 'gambitLineId' in e.payload), 'lines without ids stamp nothing');
const stripped = JSON.parse(JSON.stringify(events));
for (const e of stripped) delete e.payload.gambitLineId;
assert.equal(JSON.stringify(stripped), JSON.stringify(withoutIds.v2Result.events), 'log-only: same events');
assert.equal(withIds.v2Result.outcome, withoutIds.v2Result.outcome);
assert.equal(withIds.v2Result.durationTicks, withoutIds.v2Result.durationTicks);
assert.equal(withIds.v2Result.termination, withoutIds.v2Result.termination);

console.log(`gambit-line-id-events: passed (${mine.length} character events, outcome ${withIds.v2Result.outcome} in ${withIds.v2Result.durationTicks} ticks)`);
