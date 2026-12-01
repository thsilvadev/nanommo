// Regression (Whatsapp, Caetê 2): a caster with "HP < 60% -> Large Potion" above a
// damage skill sat idle at 69 HP for 13 ticks and died with potions in the bag.
// Character items used to wait for the Cast gauge (16 ticks at DEX < 20), which every
// skill cast reset to zero, while the true potion line also blocked the skill below it.
// itemRulesVersion 1: a legal character use_item resolves on the next free tick,
// limited only by its cooldown category; persisted older inputs replay as generated.
const assert = require('node:assert/strict');
const { BattleEngine, simulateBattleV2Solo } = require('../../../packages/shared/dist');
const items = Object.values(require('../../../items.json')).flat();

const potion = items.find((item) => item.id === 'pot_hp_large');
assert.ok(potion, 'fixture: pot_hp_large exists');
const derived = BattleEngine.calculateDerivedStats(31, { str: 5, agi: 5, dex: 5, vit: 8, int: 30, luk: 5 }, { maxHp: 126 });
const zap = { id: 'zap', spCost: 0, baseCastTicks: 4, ranged: true, maxRange: 8, target: 'foe', effect: { type: 'magic_damage', multiplier: 1 } };
const hero = { ...derived, hp: 470, sp: derived.maxSp, characterName: 'Hero', skills: { zap: 1 }, skillDefs: { zap }, statusEffects: [], cooldowns: {}, equippedWeaponTypes: ['rod'], elementalRulesVersion: 1 };
const brute = { id: 'mon_brute', name: 'Brute', level: 50, hp: 999999, atk: 400, def: 0, accuracy: 999, evasion: 0, atkSpeedTicks: 12, gambit: [{ condition: { type: 'always' }, action: { type: 'attack' } }] };
const page = { lines: [
  { priority: 1, conditions: [{ id: 'self_hp', params: { comparator: 'lt', value: 60, unit: 'percent' } }], action: { id: 'use_item', itemId: 'pot_hp_large' } },
  { priority: 2, conditions: [{ id: 'always' }], action: { id: 'use_skill', skillId: 'zap' } },
  { priority: 3, conditions: [{ id: 'always' }], action: { id: 'attack' } },
] };
const options = { inventory: { pot_hp_large: 10 }, itemDefinitions: { pot_hp_large: potion }, maxTicks: 120 };

const events = (result) => result.log?.events ?? [];
const potionTicks = (result) => events(result).filter((event) => event.actor === 'character' && event.action === 'use_item' && event.itemId === 'pot_hp_large').map((event) => event.tick);
const firstLowHpTick = (result) => events(result).find((event) => event.actor === 'monster' && Number(event.hpRemaining?.character) < 282)?.tick;

const result = simulateBattleV2Solo(hero, brute, page, 'potion-intent', options);
const used = potionTicks(result);
const lowTick = firstLowHpTick(result);
console.log('low-HP tick', lowTick, 'potion ticks', used.slice(0, 6), 'outcome', result.outcome, 'ticks', result.durationTicks);
assert.ok(Number.isFinite(lowTick), 'fixture: the brute drops the hero below 60%');
assert.ok(used.length > 0, 'the hero drinks a Large Potion');
// Worst case: a 4-tick zap is already being cast when HP drops; the potion follows its resolution.
assert.ok(used[0] > lowTick && used[0] - lowTick <= 6, `potion follows the HP drop promptly (drop T${lowTick}, potion T${used[0]})`);
for (let i = 1; i < used.length; i += 1) {
  assert.ok(used[i] - used[i - 1] >= 20, 'the 10 s potion cooldown still limits consecutive potions');
}
assert.equal(result.v2Input.itemRulesVersion, 1, 'new encounters persist itemRulesVersion 1');

// Persisted inputs without itemRulesVersion replay exactly as generated (Cast gauge rule).
const legacyInput = { ...result.v2Input };
delete legacyInput.itemRulesVersion;
const legacy = simulateBattleV2Solo(hero, brute, page, 'potion-intent', { ...options, persistedInput: legacyInput });
assert.deepEqual(potionTicks(legacy), [], 'legacy inputs keep the Cast gauge timing (no potion before death)');
assert.equal(legacy.outcome, 'loss');

// Super Tonics. Sapupema (revive_ally) uses the same immediate intent, so a fallen ally is
// revived on the next free tick instead of after the Cast gauge. Fairy in a Bottle
// (revive_full_cleanse) resolves inside the KO itself and is unchanged.
const { simulateBattleV2 } = require('../../../packages/shared/dist');
const unit = { level: 1, hp: 100, sp: 50, maxHp: 100, maxSp: 50, atk: 0, matk: 0, def: 0, mdefPercent: 0, accuracy: 100, evasion: 0, critChance: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 5, dex: 5, attackSpeed: 100, moveSpeed: 0 };
const tonicDefs = { items: Object.fromEntries(['super_tonic_sapupema_tea', 'fairy_in_a_bottle'].map((id) => [id, items.find((entry) => entry.id === id)])) };
const koOf = (scope) => ({ id: `${scope}_has_status`, params: { status: 'ko' } });
function party(itemRulesVersion, lines, ally) {
  const actors = [
    { id: 'a', kind: 'character', team: 'a', position: { row: 5, column: 2 }, snapshot: { ...unit }, gambits: { lines: lines.map((line, i) => ({ priority: i + 1, enabled: true, ...line })) }, inventory: { super_tonic_sapupema_tea: 3, fairy_in_a_bottle: 2 } },
    { id: 'b', kind: 'monster', team: 'b', position: { row: 5, column: 3 }, snapshot: { ...unit, hp: 100000, maxHp: 100000, atk: 60, accuracy: 999 }, gambits: { lines: [{ priority: 1, enabled: true, conditions: [{ id: 'always' }], action: { id: 'attack' } }] }, inventory: {} },
  ];
  if (ally) actors.push({ id: 'c', kind: 'character', team: 'a', position: { row: 6, column: 2 }, snapshot: { ...unit, ...ally }, gambits: { lines: [] }, inventory: {} });
  return simulateBattleV2({ version: 2, tickDurationMs: 500, seed: 'super-tonic', definitions: tonicDefs, actors, maxTicks: 160, ...(itemRulesVersion ? { itemRulesVersion } : {}) });
}
const itemTicks = (r, itemId) => r.events.filter((e) => e.actorId === 'a' && e.action === 'use_item' && e.payload?.itemId === itemId).map((e) => e.tick);
const sapupema = [{ conditions: [koOf('ally')], action: { id: 'use_item', params: { itemId: 'super_tonic_sapupema_tea', target: 'ally' } } }, { conditions: [{ id: 'always' }], action: { id: 'attack' } }];
assert.deepEqual(itemTicks(party(1, sapupema, { hp: 0 }), 'super_tonic_sapupema_tea'), [0], 'Sapupema revives the KO ally immediately');
assert.ok(itemTicks(party(0, sapupema, { hp: 0 }), 'super_tonic_sapupema_tea')[0] > 0, 'legacy input still waits for the Cast gauge');
const fairy = [{ conditions: [koOf('self')], action: { id: 'use_item', params: { itemId: 'fairy_in_a_bottle', target: 'self' } } }, { conditions: [{ id: 'always' }], action: { id: 'attack' } }];
const fairyNew = party(1, fairy), fairyOld = party(0, fairy);
assert.deepEqual(itemTicks(fairyNew, 'fairy_in_a_bottle'), itemTicks(fairyOld, 'fairy_in_a_bottle'), 'Fairy timing is unchanged');
assert.equal(itemTicks(fairyNew, 'fairy_in_a_bottle').length, 1, 'Fairy fires once on the KO; its 60 s cooldown blocks a second one');
console.log('potion immediate intent: potion and Sapupema resolve on the next free tick; Fairy unchanged; cooldowns and legacy replay preserved');
