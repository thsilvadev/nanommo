/** One status per soul (Necromastery), the oldest first: `monsterId` and `monsterLevel` say whose. It never runs out. */
export const SOUL_STATUS = 'necromastering';

/** How many souls these statuses hold. */
export function soulCount(statuses: unknown): number {
  return Array.isArray(statuses) ? statuses.filter((status: any) => (status?.type ?? status?.id) === SOUL_STATUS).length : 0;
}

/** Souls live only with the Rod in hand: whoever takes it off, or changes it for another weapon, loses them. */
export function dropSoulsWithoutRod(owner: { statusEffects?: any[] | null }, mainHandWeaponType: string | null | undefined): void {
  if (mainHandWeaponType !== 'rod' && soulCount(owner.statusEffects)) owner.statusEffects = owner.statusEffects!.filter((status) => (status?.type ?? status?.id) !== SOUL_STATUS);
}
