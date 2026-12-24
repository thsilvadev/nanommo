/** Monster essences (items.json `essences`): one per monster found in the world, each made for one kind of equipment. */
export const ESSENCE_SLOTS = ['weapon', 'shield', 'rune', 'head', 'body', 'shoes'] as const;
export const ESSENCE_STATS = ['atk', 'def', 'evasion', 'attackSpeed', 'moveSpeed'] as const;
export const ESSENCE_DAMAGE_KINDS = ['melee', 'ranged', 'magic', 'fire'] as const;
export const ESSENCE_FLAGS = ['rooted', 'halfSlow', 'revealAdjacent', 'rangePlusOne'] as const;

export type EssenceSlot = (typeof ESSENCE_SLOTS)[number];
export type EssenceStat = (typeof ESSENCE_STATS)[number];
export type EssenceDamageKind = (typeof ESSENCE_DAMAGE_KINDS)[number];
export type EssenceFlag = (typeof ESSENCE_FLAGS)[number];

export interface EssenceDefinition {
  monsterId: string;
  slot: EssenceSlot;
  stats?: Partial<Record<EssenceStat, number>>;
  /** Multiplier of the damage taken: 0.92 = -8%. */
  damageTaken?: Partial<Record<EssenceDamageKind, number>>;
  flags?: EssenceFlag[];
  /** A skill of `skill_trees.json` (`essenceSkills` or a weapon tree) at a fixed level. */
  skill?: { id: string; level: number };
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
