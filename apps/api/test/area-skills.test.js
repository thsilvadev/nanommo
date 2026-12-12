// Fire Blast hits the 3x3 around its target (Burn rolls on everyone hit); Ground Slam hits the 3x3 around
// the caster (Stun only on the main target). Extra hits are `splash` events, as with Heavy Swing.
// Run: pnpm --filter @nanommo/shared build && node apps/api/test/area-skills.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const trees = require(path.join(root, 'skill_trees.json'));
const statuses = Object.fromEntries(require(path.join(root, 'status_effects.json')).statusEffects.map((s) => [s.id, s]));
const skill = (id) => ({ ...[...Object.values(trees.trees).flat(), ...trees.monsterSkills].find((s) => s.id === id), masteryRank: 1 });
const stats = (extra = {}) => ({ level: 30, hp: 50_000, maxHp: 50_000, sp: 1000, maxSp: 1000, atk: 200, matk: 200, def: 0, mdefPercent: 0, accuracy: 999, evasion: 0, critChance: 0,
  hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 1, dex: 1, attackSpeed: 1, moveSpeed: 0, canMove: false, ...extra });
const actor = (id, team, row, column, skillId) => ({ id, kind: 'character', team, position: { row, column }, name: id,
  snapshot: stats(skillId ? { skillDefs: { [skillId]: skill(skillId) }, skills: { [skillId]: skill(skillId) } } : {}), inventory: {},
  gambits: skillId ? [{ priority: 1, conditions: [{ id: 'foe_lowest_hp' }], action: { id: 'use_skill', params: { skillId } } }] : [] });
function run(skillId, seed, others, casterCell) {
  const input = { version: 2, elementalRulesVersion: 1, movementRulesVersion: 1, seed, tickDurationMs: 500, maxTicks: 30, definitions: { statuses },
    actors: [actor('hero', 'a', ...casterCell, skillId), ...others] };
  // The gambit aims at the foe with the lowest HP: 'main'.
  const main = input.actors.find((a) => a.id === 'main'); main.snapshot.hp = 40_000;
  const result = shared.simulateBattleV2(input);
  const hit = result.events.find((e) => e.action === 'use_skill' && e.actorId === 'hero');
  assert(hit, `${skillId} resolved`);
  assert.equal(hit.targetIds[0], 'main');
  const at = result.events.filter((e) => e.tick === hit.tick);
  return { result, hit, splashed: at.filter((e) => e.action === 'splash').map((e) => e.targetIds[0]).sort(),
    applied: (id) => at.filter((e) => e.action === 'status_apply' && e.payload.statusId === id).map((e) => e.targetIds[0]).sort() };
}

const blastField = () => [actor('main', 'b', 5, 6), actor('near', 'b', 6, 7), actor('far', 'b', 5, 8), actor('ally', 'a', 4, 6)];
const burned = new Set(); let spared = 0;
for (let i = 0; i < 40; i++) {
  const blast = run('fire_blast', `blast-${i}`, blastField(), [5, 1]);
  assert.deepEqual(blast.splashed, ['near'], 'only the foe in the 3x3 around the target');
  const on = blast.applied('burn'); on.forEach((id) => burned.add(id)); if (!on.includes('near')) spared++;
  assert(on.every((id) => id === 'main' || id === 'near'));
}
assert(burned.has('near') && burned.has('main'), 'Burn rolls on everyone hit');
assert(spared > 0, 'Burn is a roll for each foe, not a certainty');
const once = run('fire_blast', 'once', blastField(), [5, 1]);
assert.equal(once.hit.payload.spSpent, 100);
assert.equal(once.result.events.filter((e) => e.action === 'use_skill' && e.tick === once.hit.tick).length, 1, 'one use for cooldown and mastery');

const slam = run('monster_skill_stun', 'slam', [actor('main', 'b', 5, 5), actor('beside', 'b', 4, 4), actor('behindMain', 'b', 5, 6), actor('ally', 'a', 6, 4)], [5, 4]);
assert.deepEqual(slam.splashed, ['beside'], 'the 3x3 is around the caster, not the target');
assert.deepEqual(slam.applied('stun'), ['main'], 'Stun only on the main target');
console.log('area-skills: Fire Blast around the target (Burn on all), Ground Slam around the caster (Stun on the target only)');
