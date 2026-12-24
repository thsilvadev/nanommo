/** One elemental contract for combat, equipment projections and comparisons. */
export const ELEMENTS = ['earth', 'water', 'fire', 'wind', 'holy', 'shadow'] as const;
export type Element = 'neutral' | typeof ELEMENTS[number];
export type ElementalResistances = Record<typeof ELEMENTS[number], number>;
export function normalizeElement(value: unknown): Element {
  const element = String(value ?? 'neutral').toLowerCase();
  if (element === 'light') return 'holy';
  if (element === 'ice') return 'water';
  if (element === 'lightning') return 'wind';
  return (ELEMENTS as readonly string[]).includes(element) ? element as Element : 'neutral';
}
const ADVANTAGE: Partial<Record<Element, Element>> = { fire: 'earth', earth: 'wind', wind: 'water', water: 'fire', holy: 'shadow', shadow: 'holy' };
export function elementalMultiplier(damageElement: unknown, targetAffinity: unknown): number {
  const damage = normalizeElement(damageElement), target = normalizeElement(targetAffinity);
  if (damage === 'neutral' || target === 'neutral') return 1;
  if (damage === target) return 0.5;
  if (ADVANTAGE[damage] === target) return 1.5;
  if (ADVANTAGE[target] === damage) return 0.75;
  return 1;
}
/** Positive resistance reduces damage; negative resistance is vulnerability. */
export function elementalResistances(affinity: unknown): ElementalResistances {
  return Object.fromEntries(ELEMENTS.map(element => [element, (1 - elementalMultiplier(element, affinity)) * 100])) as ElementalResistances;
}
export function itemAffinity(definition: any): Element {
  return normalizeElement(definition?.fixedStats?.elementalAffinity ?? definition?.fixedStats?.elementalImmunity);
}
export function equipmentAffinity(rows: readonly { slot?: string; definition?: any; instanceData?: any }[]): Element {
  const boots = rows.find(row => (row.slot ?? row.definition?.slot) === 'shoes');
  return itemAffinity(boots?.definition);
}
/** Only Elemental Infusion gives one of these to a weapon; Holy and Shadow may come from elsewhere. Shoes give the body its own. */
const INFUSION_ELEMENTS: readonly Element[] = ['fire', 'water', 'earth', 'wind'];
export const INFUSION_SKILL = 'elemental_infusion';
/** Whatever else in the catalogues would put one of them on a weapon: no errors, or the API does not start. */
export function weaponElementErrors(items: any, skillTrees: any, statuses: any): string[] {
  const errors: string[] = [];
  const reserved = (values: unknown[]) => values.flat().some(value => INFUSION_ELEMENTS.includes(normalizeElement(value)));
  const infusing = new Set((Array.isArray(statuses) ? statuses : statuses?.statusEffects ?? []).filter((status: any) => status.infusesWeapon === true).map((status: any) => status.id));
  /** An effect or a reaction that puts an infusing status on someone. */
  const infuses = (effect: any) => !!effect && (infusing.has(effect.applyStatus) || infusing.has(effect.status)) && reserved([effect.element, effect.elementByRank]);
  for (const item of Object.values(items ?? {}).filter(Array.isArray).flat() as any[]) {
    if ((item?.weaponType && reserved([weaponElement(item)])) || infuses(item?.effect) || reserved([item?.essence?.element, item?.essence?.weaponElement]) || item?.essence?.skill?.id === INFUSION_SKILL) errors.push(`item ${item.id} gives a weapon element that only ${INFUSION_SKILL} may give`);
  }
  for (const skill of [...Object.values(skillTrees?.trees ?? {}).flat(), ...(skillTrees?.monsterSkills ?? []), ...(skillTrees?.essenceSkills ?? [])] as any[]) {
    if (skill?.id !== INFUSION_SKILL && [skill?.effect, ...(skill?.effects ?? []), skill?.reaction, ...(skill?.byRank ?? [])].some(infuses)) errors.push(`skill ${skill.id} gives a weapon element that only ${INFUSION_SKILL} may give`);
  }
  return errors;
}
/** Instance enchantments override catalogue elements. An enchantment never changes defense. */
export function weaponElement(definition: any, instanceData?: any): Element {
  return normalizeElement(instanceData?.enchantedElement ?? instanceData?.element ?? definition?.element ?? definition?.fixedStats?.element);
}
export interface BasicAttackElement { slot: 'mainHand' | 'offHand'; element: Element; attack: number }
/** The existing combined strike keeps one hit/crit roll; secondary ATK carries its own element. */
export function basicAttackElementMultiplier(source: { atk: number; element?: unknown; basicAttackElement?: unknown; basicAttackElements?: BasicAttackElement[] }, target: { element?: unknown }): number {
  const { primary, secondary, secondaryShare } = basicAttackElements(source);
  return elementalMultiplier(primary, target.element) * (1 - secondaryShare)
    + elementalMultiplier(secondary, target.element) * secondaryShare;
}
function basicAttackElements(source: { atk: number; element?: unknown; basicAttackElement?: unknown; basicAttackElements?: BasicAttackElement[] }): { primary: unknown; secondary: unknown; secondaryShare: number } {
  const hands = source.basicAttackElements ?? [];
  const primary = hands.find(hand => hand.slot === 'mainHand');
  const secondary = hands.find(hand => hand.slot === 'offHand');
  return { primary: primary?.element ?? source.basicAttackElement ?? source.element, secondary: secondary?.element,
    secondaryShare: secondary ? Math.min(1, Math.max(0, secondary.attack) / Math.max(1, source.atk)) : 0 };
}
/** How much of a basic attack is of this element, 0 to 1 (each hand brings its own). */
export function basicAttackElementShare(source: Parameters<typeof basicAttackElementMultiplier>[0], element: Element): number {
  const { primary, secondary, secondaryShare } = basicAttackElements(source);
  return (normalizeElement(primary) === element ? 1 - secondaryShare : 0) + (normalizeElement(secondary) === element ? secondaryShare : 0);
}

/** Resolve catalogue/instance weapon elements once when building an immutable encounter snapshot. */
export function equipmentElementSnapshot(rows: readonly { slot?: string; definition?: any; instanceData?: any }[]): { element: Element; basicAttackElement: Element; basicAttackElements: BasicAttackElement[] } {
  const hands = rows.flatMap(row => {
    const item = row.definition;
    if (!item?.weaponType || !['mainHand', 'offHand'].includes(String(row.slot)) || ['shield', 'rune'].includes(item.weaponType)) return [];
    const rolled = row.instanceData?.rolledStat === 'atk' ? Math.max(0, Number(row.instanceData.rolledStatValue ?? 0)) : 0;
    const attack = Math.max(0, Number(item.fixedStats?.atk ?? 0)) + rolled;
    return [{ slot: row.slot as BasicAttackElement['slot'], element: weaponElement(item, row.instanceData), attack: row.slot === 'offHand' ? Math.floor(Math.max(0, Number(item.fixedStats?.atk ?? 0)) / 2) + Math.floor(rolled / 2) : attack }];
  });
  return { element: equipmentAffinity(rows), basicAttackElement: hands.find(hand => hand.slot === 'mainHand')?.element ?? 'neutral', basicAttackElements: hands };
}
