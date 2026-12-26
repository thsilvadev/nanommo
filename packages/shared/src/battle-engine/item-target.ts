/**
 * Who a gambit `use_item` line uses its item on. Shared by the engine, the
 * server-side gambit validator and the gambit editor.
 *
 * The conditions (one, or two joined by AND) pick the subject:
 *   Self:  → Use item (Self)
 *   Ally:  → Use item (Ally) on the ally that met the condition, or Use item (Self)
 *   Foe:   → Use item (Foe) on the foe that met the condition, or Use item (Self)
 * Fairy in a Bottle: only Self: Status = KO → Use item (Self).
 * Sapupema Leaf Tea (revives an ally): only Ally: Status = KO → Use item (Ally).
 * A KO ally only takes a revive item (anything else would never fire).
 * Any other consumable may be used on a foe and applies its normal effect there.
 * An offensive one (`effect.foeOnly`, Deadly Poison) only on a foe.
 *
 * Lines saved before `target` existed keep their old behaviour (`legacyItemTarget`).
 */
export type GambitItemTarget = 'self' | 'ally' | 'foe';
export const GAMBIT_ITEM_TARGETS: readonly GambitItemTarget[] = ['self', 'ally', 'foe'];

export const conditionScopeOf = (conditionId: string | null | undefined): GambitItemTarget => {
  const id = String(conditionId ?? '');
  return id.startsWith('foe_') ? 'foe' : id.startsWith('ally_') ? 'ally' : 'self';
};

/** Targets offered for a condition scope (the subject's own side first). */
export function itemTargetsForScope(scope: GambitItemTarget): GambitItemTarget[] {
  return scope === 'ally' ? ['ally', 'self'] : scope === 'foe' ? ['foe', 'self'] : ['self'];
}

const REVIVE_SELF = 'revive_full_cleanse';
const REVIVE_ALLY = new Set(['revive_ally', 'revive_half']);

/** The pre-`target` rule: revive items by kind, then an ally condition, else self. */
export function legacyItemTarget(conditionIds: string[], effectType: string | null | undefined): GambitItemTarget {
  if (effectType && REVIVE_ALLY.has(effectType)) return 'ally';
  if (effectType === REVIVE_SELF) return 'self';
  return conditionIds.some((id) => String(id ?? '').startsWith('ally_')) ? 'ally' : 'self';
}

export const isKoCondition = (condition: { id?: string; status?: string; params?: Record<string, unknown> } | null | undefined, scope: GambitItemTarget) =>
  condition?.id === `${scope}_has_status` && String(condition?.params?.['status'] ?? condition?.status ?? '').toLowerCase() === 'ko';

/**
 * Why `item` cannot be used on `target` by a line with `condition`, or null when it can.
 * `item` is the catalogue entry (only its effect type and `type` are read).
 */
export function itemTargetError(
  target: GambitItemTarget,
  condition: { id?: string; status?: string; params?: Record<string, unknown> } | null | undefined,
  item: { type?: string; effect?: { type?: string; foeOnly?: unknown } } | null | undefined,
): string | null {
  const scope = conditionScopeOf(condition?.id);
  if (!itemTargetsForScope(scope).includes(target)) return `Use item (${label(target)}) is not available for a ${label(scope)} condition`;
  const effectType = item?.effect?.type;
  if (item?.effect?.foeOnly && target !== 'foe') return 'This item can only be used on a foe';
  if (isKoCondition(condition, 'self') && effectType !== REVIVE_SELF) return 'Self: Status = KO can only use Fairy in a Bottle';
  if (effectType === REVIVE_SELF && !(target === 'self' && isKoCondition(condition, 'self'))) return 'Fairy in a Bottle can only be used as Self: Status = KO → Use item (Self)';
  if (effectType && REVIVE_ALLY.has(effectType) && !(target === 'ally' && isKoCondition(condition, 'ally'))) return 'This item can only be used as Ally: Status = KO → Use item (Ally)';
  if (target === 'ally' && isKoCondition(condition, 'ally') && !(effectType && REVIVE_ALLY.has(effectType))) return 'Only a revive item can be used on a KO ally';
  if (target === 'foe' && (item?.type === 'food' || effectType === 'food_buff')) return 'Food cannot be used on a foe';
  return null;
}

type ScopedCondition = Parameters<typeof itemTargetError>[1];

/** The side a line is about: its first Ally or Foe condition, else Self. */
export const lineScopeOf = (conditions: ReadonlyArray<{ id?: string } | null | undefined>): GambitItemTarget =>
  conditions.map((condition) => conditionScopeOf(condition?.id)).find((scope) => scope !== 'self') ?? 'self';

/** Conditions that order the candidates instead of filtering them; a line takes only one. */
export const isSelectorCondition = (conditionId: string | null | undefined): boolean => /_(lowest|highest|nearest|furthest)/.test(String(conditionId ?? ''));

/**
 * Who a skill is for in this line. One with `targets` (Null Rune, Time Rune) asks: `params.target` answers, 'ally' being someone else.
 * A line without an answer goes to the side of its conditions, or to the first of `targets`.
 */
export function skillTargetOf(skill: { target?: string; targets?: readonly string[] } | null | undefined, asked: unknown, conditions: ReadonlyArray<{ id?: string } | null | undefined>): string | undefined {
  if (!skill?.targets?.length) return skill?.target;
  const answer = skill.targets.includes(String(asked)) ? String(asked) : lineScopeOf(conditions);
  return skill.targets.includes(answer) ? answer : skill.targets[0];
}

/**
 * The side a line's action lands on, or undefined while that is not known (no skill chosen yet).
 * `itemTarget` is the use_item target; `skillTarget` who the use_skill skill is for (`skillTargetOf`).
 */
export function lineTargetSide(actionId: string | undefined, conditions: ReadonlyArray<{ id?: string } | null | undefined>,
  { itemTarget, skillTarget }: { itemTarget?: string; skillTarget?: string }): GambitItemTarget | undefined {
  if (actionId === 'attack') return 'foe';
  const side = actionId === 'use_item' ? itemTarget : actionId === 'use_skill' ? (skillTarget === 'any' ? lineScopeOf(conditions) : skillTarget === 'party' ? 'self' : skillTarget) : undefined;
  return side as GambitItemTarget | undefined;
}

/**
 * A skill's catalogue target against the sides a line's conditions look at: 'any' takes any, 'party' (Savior's Martyr) one's own.
 * 'self' (Blood Rage) takes any too, like Use item (Self): an ally or a foe may be the reason, and it always lands on the caster.
 * The other way round stays refused: "Self: HP > 50% -> Fire Ball" does not say which foe.
 */
export const skillFitsScopes = (skillTarget: string | undefined, scopes: readonly string[]): boolean =>
  !skillTarget || skillTarget === 'any' || skillTarget === 'self' || (skillTarget === 'party' ? scopes.some((scope) => scope !== 'foe') : scopes.includes(skillTarget));

/** Effect type of the skill that keeps the soul of a foe that falls (Necromastery). */
export const CAPTURE_SOUL = 'capture_soul';
/** Skills that act on the fallen, and on whose side: a revive (Life Blow) and a soul kept (Necromastery). */
const KO_SKILL_SCOPES: Readonly<Record<string, 'ally' | 'foe' | undefined>> = { revive_skill: 'ally', [CAPTURE_SOUL]: 'foe' };

/** The KO rule of the revive items, for the skills that act on the fallen: only a line with that side's Status = KO can use one. */
export function koSkillError(conditions: ReadonlyArray<ScopedCondition>, skill: { name?: string; effect?: { type?: string } } | null | undefined): string | null {
  const type = String(skill?.effect?.type ?? '');
  const scope = KO_SKILL_SCOPES[type];
  if (!scope || conditions.some((condition) => isKoCondition(condition, scope))) return null;
  return `${skill!.name} can only be used as ${label(scope)}: Status = KO`;
}

/** `itemTargetError` for a whole line: a KO condition rules, else the condition on the item's side. */
export function itemTargetErrorFor(target: GambitItemTarget, conditions: ReadonlyArray<ScopedCondition>, item: Parameters<typeof itemTargetError>[2]): string | null {
  const governing = conditions.find((c) => isKoCondition(c, 'self'))
    ?? (target === 'foe' ? undefined : conditions.find((c) => isKoCondition(c, 'ally')))
    ?? conditions.find((c) => conditionScopeOf(c?.id) === target)
    ?? conditions.find((c) => conditionScopeOf(c?.id) !== 'self')
    ?? conditions[0];
  return itemTargetError(target, governing, item);
}

const label = (t: GambitItemTarget) => (t === 'self' ? 'Self' : t === 'ally' ? 'Ally' : 'Foe');

/** No item brings anyone back in a tournament fight: these are not on offer there. */
const TOURNAMENT_BANNED_ITEMS = new Set(['fairy_in_a_bottle', 'super_tonic_sapupema_tea']);
export const isBannedFromTournament = (itemId: string): boolean => TOURNAMENT_BANNED_ITEMS.has(itemId);
