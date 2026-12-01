// Regression: the combat snapshot must use the same equipment-derived stats as the
// Character sheet. Production case (Whatsapp, Lv 31, VIT 8): sheet/priest max HP 470
// (344 base + 126 rolled gear HP) but every battle clamped HP to 344.
const assert = require('node:assert/strict');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { BattleEngine } = require('../../../packages/shared/dist');

const character = {
  id: 'hero', name: 'Hero', level: 31,
  str: 5, agi: 5, dex: 5, vit: 8, int: 5, luk: 5,
  hpCurrent: 470, spCurrent: 300,
  diet: [], dietLevels: {}, statusEffects: [], activeTempBuffs: [], consumableCooldowns: {},
};
const equipmentStats = {
  def: 10, mdefPercent: 5, maxHp: 126, maxSp: 30,
  weaponFixedAtk: 20, weaponFixedMatk: 40,
  accuracyModifier: 3, evasionModifier: 4, criticalChanceModifier: 2,
  attackSpeedModifier: 25, castTimeReductionModifier: 12, accuracyMultiplier: 1,
  statBonus: { STR: 0, AGI: 0, DEX: 0, VIT: 0, INT: 0, LUK: 0 },
};
const loadout = { equipmentStats, skills: {}, skillDefs: {}, weaponTypes: [], masteryEquipment: [], movementEquipment: [] };

(async () => {
  const battle = Object.create(BattleService.prototype);
  const snapshot = await battle.buildCharacterSnapshot(character, 470, 300, Date.now(), [], loadout, {});
  const sheet = BattleEngine.calculateDerivedStats(character.level, character, equipmentStats);

  assert.equal(sheet.maxHp, 470, 'fixture: sheet max HP is 470');
  assert.equal(snapshot.maxHp, 470, 'combat max HP includes gear HP');
  assert.equal(snapshot.hp, 470, 'a fully healed character enters combat at full HP');
  for (const key of ['maxHp', 'maxSp', 'evasion', 'critChance', 'attackSpeed', 'castTimeReduction', 'accuracy', 'def', 'mdefPercent', 'atk', 'matk']) {
    assert.equal(snapshot[key], sheet[key], `combat ${key} matches the Character sheet`);
  }
  console.log('combat snapshot equipment stats: gear HP/SP and all equipment modifiers reach combat');
})().catch((error) => { console.error(error); process.exitCode = 1; });
