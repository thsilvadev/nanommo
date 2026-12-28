/** Monster essences (items.json `essences`): one per monster found in the world, each made for one kind of equipment. */
import type { MonsterReaction } from './types/group-battle';
import { effectiveItemDefinition, essenceIds } from './item-instance';

export const ESSENCE_SLOTS = ['weapon', 'shield', 'rune', 'head', 'body', 'shoes'] as const;
export const ESSENCE_STATS = ['atk', 'def', 'evasion', 'attackSpeed', 'moveSpeed'] as const;
export const ESSENCE_DAMAGE_KINDS = ['melee', 'ranged', 'magic', 'fire'] as const;
export const ESSENCE_FLAGS = ['rooted', 'halfSlow', 'revealAdjacent', 'rangePlusOne'] as const;

export const ESSENCE_COLOR = /^#[0-9a-f]{6}$/;

export type EssenceSlot = (typeof ESSENCE_SLOTS)[number];
export type EssenceStat = (typeof ESSENCE_STATS)[number];
export type EssenceDamageKind = (typeof ESSENCE_DAMAGE_KINDS)[number];
export type EssenceFlag = (typeof ESSENCE_FLAGS)[number];

export interface EssenceDefinition {
  monsterId: string;
  /** The light it gives the piece that holds it (`#rrggbb`), taken from its icon and its monster. */
  color: string;
  slot: EssenceSlot;
  stats?: Partial<Record<EssenceStat, number>>;
  /** Multiplier of the damage taken: 0.92 = -8%. */
  damageTaken?: Partial<Record<EssenceDamageKind, number>>;
  flags?: EssenceFlag[];
  /** A skill of `skill_trees.json` (`essenceSkills` or a weapon tree) at a fixed level. */
  skill?: { id: string; level: number };
}

/** A passive skill of the worn essences, resolved to its level: plain data, the engine never looks up an essence. */
export type EssenceReaction = MonsterReaction & { skillId: string };

/** What the worn essences give. Two equal essences count once. */
export interface EssenceLoadout {
  /** Already added to the character's stats and Move Speed when a snapshot is built. */
  stats: Partial<Record<EssenceStat, number>>;
  damageTaken: Partial<Record<EssenceDamageKind, number>>;
  flags: EssenceFlag[];
  reactions: EssenceReaction[];
  /** Every skill they grant, passives included. `sourceItemId`: the piece it is in. */
  skills: Array<{ id: string; level: number; sourceItemId: string }>;
}

/** A skill the worn essences grant, as the sheet lists it. */
export interface GrantedSkill { id: string; level: number; maxLevel: number; kind: 'active' | 'passive'; sourceItemId: string }

/** Where the definitions come from: an item by id, and by id a skill an essence may grant (`essenceSkills` or a weapon tree). */
export interface EssenceDefinitions { item: (id: string) => any; skill: (id: string) => any }

/** A skill of `essenceSkills` at a level: `reaction` is what every level shares, `byRank` what each one sets. */
export function essenceReaction(skill: any, level: number): EssenceReaction | null {
  return skill?.kind === 'passive' && skill.reaction ? { ...skill.reaction, ...skill.byRank?.[level - 1], skillId: skill.id } : null;
}

export function resolveEssences(equipped: ReadonlyArray<{ item: any; instanceData: any }>, defs: EssenceDefinitions): EssenceLoadout {
  const out: EssenceLoadout = { stats: {}, damageTaken: {}, flags: [], reactions: [], skills: [] };
  const pieceOf = new Map<string, string>();
  for (const { item, instanceData } of equipped) for (const id of essenceIds(instanceData)) if (!pieceOf.has(id)) pieceOf.set(id, String(item?.id ?? ''));
  // By id, whatever order the pieces came in: the same gear always gives the same battle.
  for (const id of [...pieceOf.keys()].sort()) {
    const essence: EssenceDefinition | undefined = defs.item(id)?.essence;
    if (!essence) continue;
    for (const [stat, value] of Object.entries(essence.stats ?? {}) as Array<[EssenceStat, number]>) out.stats[stat] = (out.stats[stat] ?? 0) + value;
    for (const [kind, value] of Object.entries(essence.damageTaken ?? {}) as Array<[EssenceDamageKind, number]>) out.damageTaken[kind] = (out.damageTaken[kind] ?? 1) * value;
    for (const flag of essence.flags ?? []) if (!out.flags.includes(flag)) out.flags.push(flag);
    if (!essence.skill) continue;
    out.skills.push({ ...essence.skill, sourceItemId: pieceOf.get(id)! });
    const reaction = essenceReaction(defs.skill(essence.skill.id), essence.skill.level);
    if (reaction) out.reactions.push(reaction);
  }
  return out;
}

/** The definition of a skill an essence may grant. */
export const essenceSkillDefinition = (skillTrees: any, id: string): any =>
  [...(skillTrees?.essenceSkills ?? []), ...Object.values(skillTrees?.trees ?? {}).flat() as any[]].find((skill) => skill.id === id);

/** Every skill the loadout grants, with what the sheet, the Mastery window and the Gambit need to know. */
export const grantedSkills = (essence: Pick<EssenceLoadout, 'skills'>, skill: EssenceDefinitions['skill']): GrantedSkill[] =>
  essence.skills.flatMap(({ id, level, sourceItemId }) => {
    const definition = skill(id);
    return definition ? [{ id, level, maxLevel: Number(definition.maxRank), kind: definition.kind, sourceItemId }] : [];
  });

/**
 * Adds the granted actives to the learned skills of a snapshot. They ask for no weapon category, and beside a learned
 * one the higher level is used, never the sum. Passives act by `reactions`.
 */
export function addGrantedSkills(skillDefs: Record<string, any>, essence: Pick<EssenceLoadout, 'skills'>, skill: EssenceDefinitions['skill']): void {
  for (const { id, level } of essence.skills) {
    const definition = skill(id);
    if (definition?.kind === 'active' && level > Number(skillDefs[id]?.masteryRank ?? 0)) skillDefs[id] = { ...definition, masteryRank: level };
  }
}

/** The snapshot's field; none without an essence, so nothing else changes. */
export const essenceSnapshot = (essence: EssenceLoadout | undefined): { essence?: EssenceLoadout } =>
  essence && Object.values(essence).some((part) => Object.keys(part).length > 0) ? { essence } : {};

/** Adds the stats to the equipment totals that `calculateDerivedStats` reads. Move Speed is apart (`movementEquipment`). */
export function addEssenceStats(equipment: { weaponFixedAtk?: number; def?: number; evasionModifier?: number; attackSpeedModifier?: number }, stats: EssenceLoadout['stats']): void {
  equipment.weaponFixedAtk = Number(equipment.weaponFixedAtk ?? 0) + (stats.atk ?? 0);
  equipment.def = Number(equipment.def ?? 0) + (stats.def ?? 0);
  equipment.evasionModifier = Number(equipment.evasionModifier ?? 0) + (stats.evasion ?? 0);
  equipment.attackSpeedModifier = Number(equipment.attackSpeedModifier ?? 0) + (stats.attackSpeed ?? 0);
}

/** The share of a slow that reaches its wearer. */
export const slowShare = (essence: Pick<EssenceLoadout, 'flags'> | null | undefined): number => essence?.flags.includes('halfSlow') ? 0.5 : 1;

/** The worn pieces as `calculateWorldMoveSpeed` reads them, with one more row for what the essences do to the movement. */
export function movementEquipment(rows: readonly any[], defs: EssenceDefinitions): any[] {
  const pieces = rows.map((row) => ({ ...row, definition: effectiveItemDefinition(defs.item(row.itemId), row.instanceData) }));
  const essence = resolveEssences(pieces.map((row) => ({ item: row.definition, instanceData: row.instanceData })), defs);
  const moveSpd = essence.stats.moveSpeed ?? 0, share = slowShare(essence);
  return moveSpd || share < 1 ? [...pieces, { slot: 'essence', definition: { fixedStats: { moveSpd }, slowShare: share } }] : pieces;
}

/** Ids of the essences of an items.json; an older frozen catalogue has none. */
export const essenceItemIds = (items: { essences?: any[] } | null | undefined): Set<string> => new Set((items?.essences ?? []).map((item: any) => String(item?.id)));

const numbersOf = (block: any, keys: readonly string[], valid: (value: number) => boolean): boolean =>
  !!block && typeof block === 'object' && Object.keys(block).length > 0 && Object.entries(block).every(([key, value]) => keys.includes(key) && typeof value === 'number' && Number.isFinite(value) && valid(value));

/** Every fault of the essences and of the skills they grant; empty when the API may start. */
export function validateEssences(items: any, monsters: any[], skillTrees: any): string[] {
  if (!Array.isArray(items?.essences)) return ['items.json must define an essences array'];
  if (!Array.isArray(skillTrees?.essenceSkills)) return ['skill_trees.json must define an essenceSkills array'];
  const errors: string[] = [], maxLevel = new Map<string, number>(), ids = new Set<string>(), owners = new Set<string>();
  for (const skill of Object.values(skillTrees.trees ?? {}).flat() as any[]) maxLevel.set(skill.id, Number(skill.maxRank));
  for (const skill of skillTrees.essenceSkills) {
    if (!skill?.id || !skill.name || maxLevel.has(skill.id) || !['active', 'passive'].includes(skill.kind) || !Number.isInteger(skill.maxRank) || skill.maxRank < 1) errors.push(`invalid or duplicate essence skill ${skill?.id}`);
    else if (skill.kind === 'passive' && (!skill.reaction?.trigger || !Array.isArray(skill.byRank) || skill.byRank.length !== skill.maxRank)) errors.push(`essence skill ${skill.id} needs a reaction and ${skill.maxRank} levels of numbers`);
    else if (skill.kind === 'active' && (!skill.effect?.type || Object.entries(skill.effect).some(([key, value]) => key.endsWith('ByRank') && (!Array.isArray(value) || value.length !== skill.maxRank)))) errors.push(`essence skill ${skill.id} needs an effect with ${skill.maxRank} levels of numbers`);
    else maxLevel.set(skill.id, skill.maxRank);
  }
  const monsterIds = new Set((monsters ?? []).map((monster) => monster?.id));
  for (const item of items.essences) {
    const fail = (why: string) => errors.push(`essence ${item?.id}: ${why}`), essence = item?.essence;
    if (typeof item?.id !== 'string' || !item.id.startsWith('essence_') || ids.has(item.id)) fail('invalid or duplicate id');
    ids.add(item?.id);
    if (item?.type !== 'essence' || item.stackable !== true || !Number.isInteger(item.maxStack) || item.maxStack < 1) fail('must be a stackable item of type essence');
    if (!essence) { fail('has no essence block'); continue; }
    if (!monsterIds.has(essence.monsterId)) fail(`unknown monster ${essence.monsterId}`);
    if (owners.has(essence.monsterId)) fail(`${essence.monsterId} already has an essence`);
    owners.add(essence.monsterId);
    if (!ESSENCE_COLOR.test(essence.color)) fail(`needs a color (#rrggbb), got ${essence.color}`);
    if (!ESSENCE_SLOTS.includes(essence.slot)) fail(`unknown slot ${essence.slot}`);
    if (essence.stats !== undefined && !numbersOf(essence.stats, ESSENCE_STATS, (value) => value !== 0)) fail('invalid stats');
    if (essence.damageTaken !== undefined && !numbersOf(essence.damageTaken, ESSENCE_DAMAGE_KINDS, (value) => value >= 0)) fail('invalid damageTaken');
    if (essence.flags !== undefined && (!Array.isArray(essence.flags) || !essence.flags.length || essence.flags.some((flag: any) => !ESSENCE_FLAGS.includes(flag)))) fail('invalid flags');
    if (essence.skill !== undefined) {
      const max = maxLevel.get(essence.skill?.id), level = essence.skill?.level;
      if (max === undefined) fail(`unknown skill ${essence.skill?.id}`);
      else if (!Number.isInteger(level) || level < 1 || level > max) fail(`level ${level} of ${essence.skill.id} is outside 1 to ${max}`);
    }
    if (!essence.stats && !essence.damageTaken && !essence.flags && !essence.skill) fail('does nothing');
  }
  return errors;
}
