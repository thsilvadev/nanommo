import { BadRequestException } from '@nestjs/common';
import { BattleActor, BattleEngine, Mulberry32, effectiveFoodStatValue, applyAttributeBonuses, calculateWorldMoveSpeed, sumAttributeBonuses, masteryPassiveAttributeBonuses, resolveRankScaledSkill } from '@nanommo/shared';
import { DataService } from '../data/data.service';
import { tournamentAttributes, TournamentAttributes } from './tournament-attributes';

export interface TournamentMastery { category: string; level: number; ranks: Record<string, number> }
export interface TournamentGear { id: string; slot: string; itemId: string; instanceData?: any }
export interface TournamentFighter {
  id: string;
  name: string;
  kind: 'player' | 'bot';
  team: string;
  level: number;
  mastery: TournamentMastery[];
  gear: TournamentGear[];
  courtesy: string[];
  /** Courtesy Diet: three distinct foods, active at ★★★ for the whole battle. */
  diet?: string[];
  gambits: any[];
  locked: boolean;
  configured?: boolean;
  onlineAtDraw?: boolean;
  look?: unknown;
  selectedEmblem?: string | null;
  attributes?: TournamentAttributes;
  actor?: BattleActor;
}
export const DEFAULT_COURTESY = ['pot_hp_large', 'pot_sp_large'];
export const DEFAULT_TOURNAMENT_GAMBITS = [
  ...['hp', 'sp'].map((resource, index) => ({
    priority: index + 1, conditions: [{ id: 'self_' + resource, params: { comparator: 'lt', unit: 'percent', value: 50 } }],
    action: { id: 'use_item', params: { itemId: DEFAULT_COURTESY[index] } }, enabled: true,
  })),
  { priority: 3, conditions: [{ id: 'foe_nearest' }], action: { id: 'attack' }, enabled: true },
];

export function rollTournamentMastery(data: DataService, category: string, level: number, seed: string): TournamentMastery {
  const ranks: Record<string, number> = {};
  const rng = new Mulberry32(seed);
  const nodes = data.getSkillsForWeapon(category).filter(node => !node.hidden && !node.deprecated);
  const first = nodes.find(node => node.node === 1);
  for (let spent = 0; spent < level; spent++) {
    const eligible = nodes.filter(node =>
      (ranks[node.id] ?? 0) < Number(node.maxRank ?? 5) &&
      (node.node === 1 || (ranks[first?.id] ?? 0) >= 5) &&
      (!node.prerequisite || (ranks[node.prerequisite.skillId] ?? 0) >= node.prerequisite.rank));
    if (!eligible.length) break;
    const picked = rng.pick(eligible);
    ranks[picked.id] = (ranks[picked.id] ?? 0) + 1;
  }
  return { category, level, ranks };
}

export function courtesyInventory(data: DataService, selections: string[]): Record<string, number> {
  const counts = { potions: 0, tonics: 0, super_tonics: 0 };
  const inventory: Record<string, number> = {};
  for (const id of selections) {
    const item = data.getItemById(id);
    const category = item?.alchemyCategory ?? (id.startsWith('pot_') ? 'potions' : undefined);
    if (item?.type !== 'consumable' || !Object.hasOwn(counts, category ?? '') || /fairy/i.test(id)) {
      throw new BadRequestException('Consumable unavailable in tournament');
    }
    if (++counts[category] > (category === 'potions' ? 2 : 1)) throw new BadRequestException('Courtesy limit exceeded');
    inventory[id] = (inventory[id] ?? 0) + (category === 'potions' ? 4 : 1);
  }
  return inventory;
}

/** Foods a fighter may pick for the courtesy Diet: every catalogue food. */
export function tournamentFoods(data: DataService): any[] {
  return (Object.values(data.getItems() ?? {}) as any[]).flat().filter(item => item?.type === 'food' && item.effect?.type === 'food_buff');
}

/** Without a saved choice: the three foods with the most total regeneration (ties by id). */
export function defaultCourtesyDiet(data: DataService): string[] {
  const total = (item: any) => Number(item.effect.hpRegenPerTenTicks ?? 0) + Number(item.effect.spRegenPerTenTicks ?? 0);
  return tournamentFoods(data).sort((a, b) => total(b) - total(a) || (a.id < b.id ? -1 : 1)).slice(0, 3).map(item => item.id);
}

export const COURTESY_DIET_LEVEL = 3;
/** Long enough to outlast any tournament battle, including extreme sudden death. */
const COURTESY_DIET_TICKS = 1_000_000;

/** Validate a courtesy Diet (up to three distinct foods) and turn it into the battle snapshot's food state. */
export function courtesyDiet(data: DataService, selections: string[]) {
  if (!Array.isArray(selections) || selections.length > 3 || new Set(selections).size !== selections.length) {
    throw new BadRequestException('Invalid courtesy Diet');
  }
  const foods = new Map(tournamentFoods(data).map(item => [item.id, item]));
  const foodBuffs = selections.map(id => {
    const item = foods.get(id);
    if (!item) throw new BadRequestException('Food unavailable in tournament');
    return {
      itemId: id, remainingTicks: COURTESY_DIET_TICKS,
      hpRegenPerTenTicks: effectiveFoodStatValue(Number(item.effect.hpRegenPerTenTicks ?? 0), COURTESY_DIET_LEVEL),
      spRegenPerTenTicks: effectiveFoodStatValue(Number(item.effect.spRegenPerTenTicks ?? 0), COURTESY_DIET_LEVEL),
    };
  });
  return {
    foodBuffs,
    dietLevelByFood: Object.fromEntries(selections.map(id => [id, COURTESY_DIET_LEVEL])),
    foodDigestRemainingTicksByItem: Object.fromEntries(selections.map(id => [id, COURTESY_DIET_TICKS])),
  };
}

export function tournamentActor(data: DataService, fighter: TournamentFighter, seed: string): BattleActor {
  const guaranteed: Partial<TournamentAttributes> = {};
  const skillDefs: Record<string, any> = {};
  const masteryEquipment = [];
  for (const gear of fighter.gear) {
    const bonus = gear.instanceData?.rolledAttribute?.toLowerCase();
    if (['str', 'agi', 'dex', 'vit', 'int', 'luk'].includes(bonus)) {
      guaranteed[bonus] = (guaranteed[bonus] ?? 0) + Math.max(0, Number(gear.instanceData?.rolledValue ?? 0));
    }
    const item = data.getItemById(gear.itemId);
    if (!item?.weaponType || !['mainHand', 'offHand'].includes(gear.slot)) continue;
    masteryEquipment.push({ slot: gear.slot as 'mainHand' | 'offHand', category: item.weaponType, twoHanded: item.twoHanded === true });
    const mastery = fighter.mastery.find(row => row.category === item.weaponType);
    for (const skill of data.getSkillsForWeapon(item.weaponType)) {
      const rank = mastery?.ranks[skill.id] ?? 0;
      if (rank) skillDefs[skill.id] = { ...skill, masteryRank: rank };
    }
  }
  for (const skill of Object.values(skillDefs)) {
    if (skill.kind === 'active') Object.assign(skill, resolveRankScaledSkill(skill, skill.masteryRank, skillDefs.stored_essence?.masteryRank ?? 0));
  }
  fighter.attributes = tournamentAttributes(guaranteed, seed);
  const attributes = applyAttributeBonuses(fighter.attributes, sumAttributeBonuses(masteryPassiveAttributeBonuses(skillDefs)));
  const stats = BattleEngine.calculateDerivedStats(99, attributes, {});
  const weapons = masteryEquipment.map(item => item.category);
  return {
    id: fighter.id, name: fighter.name, kind: 'character', team: 'a', position: { row: 0, column: 0 },
    snapshot: {
      ...attributes, ...stats, level: 99, hp: stats.maxHp, sp: stats.maxSp,
      moveSpeed: calculateWorldMoveSpeed({ level: 99 }, [], [], [], 0), equippedWeaponTypes: weapons, masteryEquipment, skillDefs,
      skills: Object.fromEntries(Object.entries(skillDefs).filter(([, skill]) => skill.kind === 'active')),
      basicAttackDamageType: weapons.includes('bow') ? 'ranged' : weapons.some(weapon => weapon === 'rod' || weapon === 'staff') ? 'magic' : 'melee',
      basicAttackRange: weapons.includes('bow') ? 8 : 0,
      ...courtesyDiet(data, fighter.diet ?? defaultCourtesyDiet(data)),
    },
    gambits: fighter.gambits, inventory: courtesyInventory(data, fighter.courtesy),
  };
}
