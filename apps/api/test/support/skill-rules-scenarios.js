// Hand-built V2 battles for the skillRulesVersion 1 rules (Blink Strike landing, cast interruption).
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
const trees = require(path.join(root, 'skill_trees.json')).trees;
const statuses = require(path.join(root, 'status_effects.json')).statusEffects;

const skill = (weapon, id, rank = 5) => ({ ...trees[weapon].find(node => node.id === id), masteryRank: rank });
const line = (skillId, condition = 'foe_nearest') => ({ priority: 1, conditions: [{ id: condition }], action: { id: 'use_skill', params: { skillId } }, enabled: true });

/** A unit: `skills` are full skill definitions keyed by id; `gambits` empty = stands still forever. */
function unit(id, team, row, column, { skills = {}, gambits = [], hp = 5000, sp = 500 } = {}) {
  return {
    id, name: id, kind: 'character', team, position: { row, column },
    snapshot: { level: 99, hp, maxHp: hp, sp, maxSp: sp, atk: 50, matk: 50, def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0,
      agi: 5, dex: 0, castTimeReduction: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, skills, skillDefs: skills, moveSpeed: 50 },
    gambits, inventory: {},
  };
}
function battle(actors, { skillRulesVersion, maxTicks = 60, seed = 'skill-rules' } = {}) {
  return { version: 2, tickDurationMs: 500, seed, movementRulesVersion: 1, itemRulesVersion: 1, maxTicks,
    ...(skillRulesVersion ? { skillRulesVersion } : {}),
    definitions: { statuses: Object.fromEntries(statuses.map(s => [s.id, s])) }, actors };
}

const blinker = (row, column, overrides = {}) => unit('blinker', 'a', row, column, { skills: { blinkstrike: { ...skill('dagger', 'blinkstrike'), ...overrides } }, gambits: [line('blinkstrike')] });
/**
 * Blink scenarios: target at (5,5), blinker west at (5,2); `blocked` cells get idle allies of the blinker.
 * `blinkOverrides` replace fields of the catalogue's Blink Strike (e.g. the cast time a fixture was captured with).
 */
function blinkScenario(blocked, { blinkOverrides, ...options } = {}) {
  return battle([blinker(5, 2, blinkOverrides), unit('target', 'b', 5, 5), ...blocked.map(([row, column], i) => unit(`wall${i}`, 'a', row, column))], { maxTicks: 8, ...options });
}

const instant = (id, effect) => ({ id, kind: 'active', target: 'foe', spCost: 0, cooldownTicks: 200, baseCastTicks: 2, maxRange: 10, ranged: true, effect, masteryRank: 1 });
const mage = (row = 5, column = 5) => unit('mage', 'a', row, column, { skills: { fire_blast: skill('staff', 'fire_blast') }, gambits: [line('fire_blast')] });
/** Cast-interruption scenarios: the mage starts a 16-tick Fire Blast at tick 0; the foe's 2-tick skill lands mid-cast. */
function interruptScenario(kind, options) {
  const foeSkill = kind === 'stun' ? instant('test_stun', { type: 'apply_status', status: 'stun', durationTicks: 6 })
    : kind === 'silence' ? instant('test_silence', { type: 'apply_status', status: 'silence', durationTicks: 6 })
    : kind === 'push' ? skill('bow', 'violent_shot')
    : kind === 'blocked-push' ? skill('bow', 'violent_shot') : null;
  const foe = unit('foe', 'b', 5, kind === 'blocked-push' ? 8 : 2, { skills: { [foeSkill.id]: foeSkill }, gambits: [line(foeSkill.id)] });
  // blocked-push: mage at (5,9) on the east edge, archer west of it → no cell to push into.
  const caster = kind === 'blocked-push' ? mage(5, 9) : mage();
  return battle([caster, foe], { maxTicks: 40, ...options });
}
const strip = result => result.events.map(e => ({ tick: e.tick, actorId: e.actorId, action: e.action, targetIds: e.targetIds, payload: e.payload, actorStates: e.actorStates }));

module.exports = { unit, battle, skill, line, blinkScenario, interruptScenario, strip };
