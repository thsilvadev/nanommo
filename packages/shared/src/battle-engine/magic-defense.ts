/**
 * Magic Defense is an absolute number (`mdef`), turned into a reduction by one curve: 100 MDEF halves magic damage, and
 * no amount of it makes anyone immune. Fights saved before this rule carry a percentage (`mdefPercent`) in their frozen
 * snapshots instead, and are still read as one, so a replay never disagrees with the result that was already paid.
 */
export const MDEF_SCALE = 100;
/** What one old percentage point is worth now. The catalogue was converted with it; statuses saved before are too. */
export const MDEF_PER_OLD_PERCENT = 1.5;

export interface MagicDefender { mdef?: number; mdefPercent?: number; statusEffects?: any[] }

/** Share of a magic blow that gets through. Below zero (Madness on someone without MDEF) it hurts more, mirroring the same curve. */
export function magicDamageMultiplier(mdef: number): number {
  const points = Number(mdef) || 0;
  return points >= 0 ? MDEF_SCALE / (MDEF_SCALE + points) : 2 - MDEF_SCALE / (MDEF_SCALE - points);
}

/** The reduction the interface shows, in %, with one decimal. */
export function magicReductionPercent(mdef: number): number {
  return Math.round((1 - magicDamageMultiplier(mdef)) * 1000) / 10;
}

/** A snapshot saved before the absolute scale. */
export const hasPercentMagicDefense = (unit: MagicDefender): boolean => unit.mdef === undefined && unit.mdefPercent !== undefined;

const sum = (unit: MagicDefender, value: (status: any) => number): number => (unit.statusEffects ?? []).reduce((total, status) => total + value(status), 0);

/** Share of a magic blow this unit takes now: its own MDEF, what its statuses add and what a foe's aura takes away. */
export function magicDamageTaken(unit: MagicDefender, auraPenalty = 0): number {
  if (hasPercentMagicDefense(unit)) {
    return 1 - Math.min(100, Number(unit.mdefPercent) + sum(unit, (status) => Number(status.mdefPercentBonus ?? status.mdefBonus ?? 0)) - auraPenalty) / 100;
  }
  const bonus = sum(unit, (status) => Number(status.mdefBonus ?? Math.ceil(Number(status.mdefPercentBonus ?? 0) * MDEF_PER_OLD_PERCENT)));
  return magicDamageMultiplier(Number(unit.mdef ?? 0) + bonus - auraPenalty);
}
