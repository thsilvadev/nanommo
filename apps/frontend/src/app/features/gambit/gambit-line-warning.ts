import type { GambitLine } from '../../core/game.models';

export interface GambitWarningContext {
  skills: any[];
  items: any[];
  mastery: Array<{ weaponType: string; skillRanks: Record<string, number> }>;
  equippedWeaponTypes: string[];
  /** Present in tournament matches: only these courtesy consumables are usable. */
  tournament?: { items: string[] };
  /** Item quantities in the bag; when given, a use_item line on an empty item warns. */
  stock?: Record<string, number>;
  /** Character level: a potion above it is skipped by the server. */
  level?: number;
  /** Localizer for the English warning texts (pt entries in LocaleService); without it they stay English. */
  t?: (en: string) => string;
}

const SKILL_RANK_TEXT = 'The selected rank of this skill has not been learned. The Gambit is skipped until it is available.';
const EQUIPMENT_TEXT = 'This Gambit will not run because the required weapon is not equipped.';
const OUT_OF_STOCK_TEXT = 'This item is out of stock. The Gambit is skipped until you have more.';

function learnedRank(skill: any, ctx: GambitWarningContext): number {
  return Number(ctx.mastery.find(row => row.weaponType === skill?.category)?.skillRanks?.[skill?.id] ?? 0);
}

function skillUnavailable(line: any, ctx: GambitWarningContext): boolean {
  if (line?.action?.id !== 'use_skill') return false;
  const id = line.action.params?.skillId ?? line.action.skillId;
  if (!id) return false;
  const skill = ctx.skills.find((s: any) => s.id === id);
  const learned = learnedRank(skill, ctx);
  const rank = line.action.params?.skillRank ?? line.action.skillRank;
  return !skill || learned < 1 || (rank !== undefined && (!Number.isInteger(rank) || rank < 1 || rank > learned));
}

function skillEquipmentMissing(line: any, ctx: GambitWarningContext): boolean {
  if (line?.action?.id !== 'use_skill') return false;
  const skillId = line.action.params?.skillId ?? line.action.skillId;
  const skill = ctx.skills.find((row: any) => row.id === skillId);
  if (!skill || skill.kind !== 'active') return false;
  const ranks = ctx.mastery.find(row => row.weaponType === skill.category)?.skillRanks ?? {};
  if (Number(ranks[skill.id] ?? 0) < 1) return false;
  const required = String(skill.requiresWeaponEquipped ?? skill.category);
  return !ctx.equippedWeaponTypes.includes(required);
}

/** Warning text for a gambit line, or '' when it can run. */
export function gambitLineWarning(line: GambitLine, ctx: GambitWarningContext): string {
  const l: any = line;
  if (ctx.tournament && l.enabled === false) return '';
  const action = l.action;
  const isItem = (action?.id ?? action?.type) === 'use_item';
  const itemId = isItem ? (action.params?.itemId ?? action.itemId) : undefined;
  if (ctx.tournament && isItem && !ctx.tournament.items.includes(itemId)) {
    const itemName = ctx.items.find(item => item.id === itemId)?.name ?? itemId;
    return itemName ? `Selecione ${itemName} nos consumíveis de cortesia ou altere esta ação.` : 'Escolha um consumível de cortesia para esta ação.';
  }
  const t = ctx.t ?? ((x: string) => x);
  if (skillUnavailable(l, ctx)) return t(SKILL_RANK_TEXT);
  if (skillEquipmentMissing(l, ctx)) return t(EQUIPMENT_TEXT);
  const levelReq = isItem && !ctx.tournament ? Number(ctx.items.find(item => item.id === itemId)?.levelReq ?? 0) : 0;
  if (ctx.level !== undefined && levelReq > ctx.level) return t(`You can drink this from level ${levelReq}.`);
  if (ctx.stock && isItem && itemId && Number(ctx.stock[itemId] ?? 0) <= 0) return t(OUT_OF_STOCK_TEXT);
  // A skill that spends an item (Venom Blade and its Deadly Poison) is skipped without it.
  const skillId = action?.params?.skillId ?? action?.skillId;
  const spends = (action?.id ?? action?.type) === 'use_skill' ? ctx.skills.find((s: any) => s.id === skillId)?.effect?.requiresItemId : undefined;
  if (ctx.stock && spends && Number(ctx.stock[spends] ?? 0) <= 0) return t(OUT_OF_STOCK_TEXT);
  return '';
}
