// Violent Shot stuns for one tick whoever it hits, moved or not: casts and escapes end even at the edge of the row.
// Run: pnpm --filter @nanommo/shared build && node apps/api/test/violent-shot-interrupts.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { simulateBattleV2, simulateBattleV2Solo } = require(path.join(root, 'packages/shared/dist'));
const read = (file) => require(path.join(root, file));
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((s) => [s.id, s]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((m) => [m.id, m]));
const shot = { ...read('skill_trees.json').trees.bow.find((s) => s.id === 'violent_shot'), masteryRank: 1 };
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const line = (priority, id, action) => ({ priority, conditions: [{ id }], action });

{ // the real solo fight: the shot kept for the escape always ends it, at the edge (Ranger) or not (Bandit)
  const archer = {
    characterId: 'c', characterName: 'Archer', level: 35, hp: 3000, maxHp: 3000, sp: 2000, maxSp: 2000, atk: 110, matk: 10, def: 60, mdefPercent: 0, accuracy: 250,
    evasion: 5, critChance: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 20, agi: 20, dex: 30, luk: 5, attackSpeed: 150, moveSpeed: 90, basicAttackDamageType: 'ranged',
    basicAttackRange: 8, combatStyle: 'ranged', equippedWeaponTypes: ['bow'], skillDefs: { violent_shot: shot }, skills: { violent_shot: shot },
  };
  const page = [line(1, 'foe_casting', use('violent_shot')), line(2, 'always', { id: 'attack' })];
  for (const id of ['mon_kwaiouaranger', 'mon_bandit']) {
    for (let i = 0; i < 40; i++) {
      const { v2Result } = simulateBattleV2Solo(archer, monsters[id], page, `s${i}`, { statusEffectDefs: statuses });
      const flee = v2Result.events.filter((e) => e.action.startsWith('flee_')).map((e) => e.action);
      assert.deepEqual(flee, ['flee_start', 'flee_cancel'], `${id} s${i}`);
    }
  }
}

const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 1000, maxSp: 1000, atk: 20, matk: 20, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0, agi: 10, dex: 10,
  vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0, basicAttackDamageType: 'melee',
  basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 150, statusEffects: [], passiveSkills: [], skillDefs: {}, masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const own = (...defs) => ({ skills: Object.fromEntries(defs.map((d) => [d.id, 1])), skillDefs: Object.fromEntries(defs.map((d) => [d.id, d])) });
const spell = { id: 'spell', target: 'foe', ranged: true, maxRange: 9, baseCastTicks: 30, spCost: 0, cooldownTicks: 0, damageType: 'magical', effect: { type: 'magic_damage' } };
const instant = { ...shot, baseCastTicks: 4, cooldownTicks: 999 };
const fight = (foe, column = 9) => simulateBattleV2({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 2, itemRulesVersion: 1, skillRulesVersion: 1, seed: 's', tickDurationMs: 500, maxTicks: 40,
  definitions: { skills: {}, statuses }, actors: [
    { id: 'c', kind: 'character', team: 'a', position: { row: 5, column: 0 }, snapshot: stats({ ...own(instant), equippedWeaponTypes: ['bow'] }), gambits: { lines: [line(1, 'always', use('violent_shot'))] }, inventory: {} },
    { id: 'm', kind: 'character', team: 'b', position: { row: 5, column }, snapshot: stats(foe), gambits: { lines: [line(1, 'always', use('spell'))] }, inventory: {} },
  ],
});
const stunEnd = (result) => result.events.find((e) => e.action === 'status_apply' && e.payload.statusId === 'stun')?.actorStates.m.statusEffects.find((s) => s.type === 'stun').expiresAtTick;

{ // a cast ends with nowhere to be pushed; the stun lasts one tick
  const result = fight(own(spell));
  const hit = result.events.find((e) => e.action === 'use_skill' && e.actorId === 'c');
  assert.ok(result.events.some((e) => e.action === 'cast_interrupted' && e.actorId === 'm'), 'cast interrupted at the wall');
  assert.ok(!result.events.some((e) => e.action === 'move' && e.payload.reason === 'push'));
  assert.equal(stunEnd(result), hit.tick + 1);
}
{ // a longer stun already there is not cut short
  const result = fight({ statusEffects: [{ type: 'stun', appliedAtTick: 0, expiresAtTick: 30 }] });
  const hit = result.events.find((e) => e.action === 'use_skill' && e.actorId === 'c');
  assert.ok(hit.payload.damage > 0);
  assert.equal(hit.actorStates.m.statusEffects.find((s) => s.type === 'stun').expiresAtTick, 30);
}
{ // fights frozen with the old skill are replayed as they were
  const { miniStunTicks, ...effect } = instant.effect;
  assert.equal(miniStunTicks, 1);
  const before = { ...instant, effect };
  Object.assign(instant, before);
  assert.equal(stunEnd(fight(own(spell))), undefined);
}
console.log('violent-shot-interrupts: escapes, casts at the wall, longer stuns and frozen skills passed');
