/** One status per soul (Necromastery), the oldest first: `monsterId` and `monsterLevel` say whose. It never runs out. */
export const SOUL_STATUS = 'necromastering';

/** How many souls these statuses hold. */
export function soulCount(statuses: unknown): number {
  return Array.isArray(statuses) ? statuses.filter((status: any) => (status?.type ?? status?.id) === SOUL_STATUS).length : 0;
}
