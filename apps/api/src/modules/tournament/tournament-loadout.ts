import { BadRequestException } from '@nestjs/common';
import { ensureLineIds } from '../gambit/gambit-line-ids';
import { addEssenceStats, addGrantedSkills, isBannedFromTournament, essenceSnapshot, BattleActor, BattleEngine, Mulberry32, effectiveFoodStatValue, applyAttributeBonuses, calculateWorldMoveSpeed, sumAttributeBonuses, masteryPassiveAttributeBonuses, resolveRankScaledSkill, skillGates, basicAttackForWeapons } from '@nanommo/shared';
import { DataService } from '../data/data.service';
import { essenceDefinitions, wornEssences } from '../equipment/worn-essences';
import { reservedAttributePoints, tournamentAttributes, TournamentAttributes } from './tournament-attributes';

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
  /** Slot and item of the gear at the draw, shown to opponents during the preparation; never updated. */
  showcaseGear?: Array<{ slot: string; itemId: string }>;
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
export const BOT_WEAPONS = ['equip_knife', 'equip_sword_t1', 'equip_greatsword_t1', 'equip_bow_t1', 'equip_staff_t1', 'equip_rod_t1'];
/** Bots wear only the base Scholar's Tunic (the weakest tunic in the catalogue), with no rolled attribute. */
export const BOT_BODY_ITEM = 'equip_body_magic_t1';

export function botGear(botIndex: number): TournamentGear[] {
  return [
    { id: 'bot-weapon', itemId: BOT_WEAPONS[botIndex % BOT_WEAPONS.length], slot: 'mainHand' },
    { id: 'bot-body', itemId: BOT_BODY_ITEM, slot: 'body' },
  ];
}
const percentBelow50 = { comparator: 'lt', unit: 'percent', value: 50 };
/** Skill lines of the default page, per weapon, in priority order; a line only when its skill is learned. */
const WEAPON_SKILL_LINES: Record<string, Array<{ condition: any; skillId: string }>> = {
  dagger: [{ condition: { id: 'foe_furthest' }, skillId: 'blinkstrike' }],
  sword: [{ condition: { id: 'foe_nearest' }, skillId: 'power_strike' }],
  greatsword: [{ condition: { id: 'foe_nearest' }, skillId: 'heavy_swing' }],
  bow: [{ condition: { id: 'foe_nearest' }, skillId: 'violent_shot' }],
  staff: [{ condition: { id: 'foe_nearest' }, skillId: 'fire_blast' }, { condition: { id: 'foe_nearest' }, skillId: 'fire_ball' }],
  rod: [{ condition: { id: 'ally_hp', params: percentBelow50 }, skillId: 'light_of_heaven' }, { condition: { id: 'foe_nearest' }, skillId: 'wisp_flow' }],
};

/** Potions, the weapon's learned skills, then attack the nearest foe. */
export function defaultTournamentGambits(category: string | undefined, ranks: Record<string, number>): any[] {
  const lines = [
    ...['hp', 'sp'].map((resource, index) => ({
      conditions: [{ id: 'self_' + resource, params: { ...percentBelow50 } }], action: { id: 'use_item', params: { itemId: DEFAULT_COURTESY[index] } },
    })),
    ...(WEAPON_SKILL_LINES[category ?? ''] ?? []).filter(line => (ranks[line.skillId] ?? 0) >= 1).map(line => ({
      conditions: [structuredClone(line.condition)], action: { id: 'use_skill', params: { skillId: line.skillId } },
    })),
    { conditions: [{ id: 'foe_nearest' }], action: { id: 'attack' } },
  ];
  return lines.map((line, index) => ({ priority: index + 1, ...line, enabled: true }));
}
export const DEFAULT_TOURNAMENT_GAMBITS = defaultTournamentGambits(undefined, {});

/** The lines a fighter locks with: its page, or the fallback, always carrying stable line ids. */
export function lockGambitLines(pageLines: any[] | null | undefined, fallback: () => any[]): any[] {
  return ensureLineIds(pageLines ?? fallback()).lines;
}

/** Lines minus their ids, to compare content when ids are freshly generated. */
export function withoutLineIds(lines: any[]): any[] {
  return (lines ?? []).map(({ id: _id, ...rest }: any) => rest);
}

/** The default page for a fighter: its main-hand weapon's category and that category's rolled Mastery. */
export function fighterDefaultGambits(data: DataService, gear: TournamentGear[], mastery: TournamentMastery[]): any[] {
  const main = gear.find(item => item.slot === 'mainHand');
  const category = main ? data.getItemById(main.itemId)?.weaponType : undefined;
  return defaultTournamentGambits(category, mastery.find(row => row.category === category)?.ranks ?? {});
}

/**
 * A player's Grind Mastery, read with the grind battle snapshot's rule (BattleService.buildSkillAvailability):
 * only skills still in the category's tree count, rank = max(0, floor(number)); ranks below 1 are left out.
 */
export function grindTournamentMastery(data: DataService, rows: Array<{ weaponType: string; level: number; skillRanks?: Record<string, unknown> }>): TournamentMastery[] {
  return rows.map(row => {
    const ranks: Record<string, number> = {};
    for (const skill of data.getSkillsForWeapon(row.weaponType)) {
      const rank = Math.max(0, Math.floor(Number(row.skillRanks?.[skill.id] ?? 0)));
      if (rank >= 1) ranks[skill.id] = rank;
    }
    return { category: row.weaponType, level: Number(row.level ?? 0), ranks };
  });
}

/**
 * Seeded Mastery for bots, which have no grind. Points go only to passives and to the skills of the weapon's
 * default page; another skill on the way to one of the page's takes just the ranks its gate asks for. A passive
 * behind a skill the page never uses (Rally) is left alone: bots could spend all they have and not reach it.
 */
export function rollTournamentMastery(data: DataService, category: string, level: number, seed: string): TournamentMastery {
  const ranks: Record<string, number> = {};
  const rng = new Mulberry32(seed);
  const nodes = data.getSkillsForWeapon(category).filter(node => !node.hidden && !node.deprecated);
  const page = new Set((WEAPON_SKILL_LINES[category] ?? []).map(line => line.skillId));
  const isUseful = (node: any): boolean => page.has(node.id) || (node.kind === 'passive' &&
    skillGates(node).every(gate => nodes.some(parent => parent.id === gate.skillId && isUseful(parent))));
  const useful = nodes.filter(isUseful);
  const limits = new Map<string, number>(useful.map(node => [node.id, Number(node.maxRank ?? 5)]));
  const open = (node: any): void => {
    for (const gate of skillGates(node)) {
      limits.set(gate.skillId, Math.max(limits.get(gate.skillId) ?? 0, gate.rank));
      open(nodes.find(parent => parent.id === gate.skillId) ?? {});
    }
  };
  useful.forEach(open);
  for (let spent = 0; spent < level; spent++) {
    const eligible = nodes.filter(node =>
      (ranks[node.id] ?? 0) < (limits.get(node.id) ?? 0) &&
      skillGates(node).every(gate => (ranks[gate.skillId] ?? 0) >= gate.rank));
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
    if (item?.type !== 'consumable' || !Object.hasOwn(counts, category ?? '') || isBannedFromTournament(id)) {
      throw new BadRequestException('Consumable unavailable in tournament');
    }
    if (++counts[category] > (category === 'potions' ? 2 : 1)) throw new BadRequestException('Courtesy limit exceeded');
    inventory[id] = (inventory[id] ?? 0) + (category === 'potions' ? 4 : 1);
  }
  return inventory;
}

/**
 * What a STORED pick may still hold. An item that left the tournament since then is dropped. One saved while the Antidote still counted as a potion, may hold two tonics:
 * the Antidote gives way.
 * A choice the player is saving now is never filtered; courtesyInventory refuses it.
 */
export function storedCourtesy(data: DataService, selections: string[]): string[] {
  if ((selections ?? []).some(isBannedFromTournament)) selections = selections.filter(id => !isBannedFromTournament(id));
  const tonics = (selections ?? []).filter(id => data.getItemById(id)?.alchemyCategory === 'tonics');
  if (tonics.length <= 1 || !tonics.includes('antidote')) return selections;
  // With another tonic picked the Antidote goes; two Antidotes keep one.
  const keep = tonics.every(id => id === 'antidote') ? selections.indexOf('antidote') : -1;
  return selections.filter((id, index) => id !== 'antidote' || index === keep);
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

/** Rolled attributes of each piece, as guaranteed points of the 490 pool (fixed bonuses are zeroed in the tournament). */
export function gearInfluence(gear: TournamentGear[]): Partial<TournamentAttributes> {
  const bonuses: Partial<TournamentAttributes> = {};
  for (const item of gear) {
    const bonus = item.instanceData?.rolledAttribute?.toLowerCase();
    if (['str', 'agi', 'dex', 'vit', 'int', 'luk'].includes(bonus)) {
      // Whole points only, and a bad row (NaN, Infinity, "abc") counts 0: one broken item must not 500 the public view.
      const rolled = Math.floor(Number(item.instanceData?.rolledValue ?? 0));
      bonuses[bonus] = (bonuses[bonus] ?? 0) + (Number.isFinite(rolled) ? Math.max(0, rolled) : 0);
    }
  }
  return Object.fromEntries(Object.entries(reservedAttributePoints(bonuses)).filter(([, value]) => value > 0));
}

export function tournamentActor(data: DataService, fighter: TournamentFighter, seed: string): BattleActor {
  const skillDefs: Record<string, any> = {};
  const masteryEquipment = [];
  for (const gear of fighter.gear) {
    const item = data.getItemById(gear.itemId);
    if (!item?.weaponType || !['mainHand', 'offHand'].includes(gear.slot)) continue;
    masteryEquipment.push({ slot: gear.slot as 'mainHand' | 'offHand', category: item.weaponType, twoHanded: item.twoHanded === true });
    const mastery = fighter.mastery.find(row => row.category === item.weaponType);
    for (const skill of data.getSkillsForWeapon(item.weaponType)) {
      const rank = mastery?.ranks[skill.id] ?? 0;
      if (rank) skillDefs[skill.id] = { ...skill, masteryRank: rank };
    }
  }
  const essence = wornEssences(data, fighter.gear), essenceStats = {};
  addGrantedSkills(skillDefs, essence, essenceDefinitions(data).skill);
  for (const skill of Object.values(skillDefs)) {
    if (skill.kind === 'active') Object.assign(skill, resolveRankScaledSkill(skill, skill.masteryRank, skillDefs.stored_essence?.masteryRank ?? 0));
  }
  fighter.attributes = tournamentAttributes(gearInfluence(fighter.gear), seed);
  const attributes = applyAttributeBonuses(fighter.attributes, sumAttributeBonuses(masteryPassiveAttributeBonuses(skillDefs)));
  // The pieces' own numbers and their refinement stay out of the tournament; what an essence gives counts, stats included.
  addEssenceStats(essenceStats, essence.stats);
  const stats = BattleEngine.calculateDerivedStats(99, attributes, essenceStats);
  const weapons = masteryEquipment.map(item => item.category);
  return {
    id: fighter.id, name: fighter.name, kind: 'character', team: 'a', position: { row: 0, column: 0 },
    snapshot: {
      ...attributes, ...stats, level: 99, hp: stats.maxHp, sp: stats.maxSp,
      moveSpeed: calculateWorldMoveSpeed({ level: 99 }, [{ fixedStats: { moveSpd: essence.stats.moveSpeed } }], [], [], 0), equippedWeaponTypes: weapons, masteryEquipment, skillDefs,
      skills: Object.fromEntries(Object.entries(skillDefs).filter(([, skill]) => skill.kind === 'active')),
      ...basicAttackForWeapons(weapons),
      ...essenceSnapshot(essence),
      ...courtesyDiet(data, fighter.diet ?? defaultCourtesyDiet(data)),
    },
    gambits: fighter.gambits, inventory: courtesyInventory(data, storedCourtesy(data, fighter.courtesy)),
  };
}
