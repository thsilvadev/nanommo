import { CAPTURE_SOUL } from './item-target';

/** A monster above the ordinary ones (`rank` in monsters.json). A raid companion is an ordinary one. */
export type MonsterRank = 'miniboss' | 'boss';

/**
 * What each rank does not suffer, and what only half reaches. The one place that says it: whatever pushes, pulls, steals,
 * keeps a soul or gives a status asks here.
 * `immune`: status ids, effect types of skills, and the two ways of being moved ('push', 'pull').
 * `halfDuration`: status ids. `halfDamage`: skill ids.
 */
const MINIBOSS_IMMUNE = ['time_rune', CAPTURE_SOUL, 'steal', 'pickpocket', 'push', 'pull'];
const RANKS: Record<MonsterRank, { immune: readonly string[]; halfDuration: readonly string[]; halfDamage: readonly string[] }> = {
  miniboss: { immune: MINIBOSS_IMMUNE, halfDuration: [], halfDamage: [] },
  boss: { immune: [...MINIBOSS_IMMUNE, 'stun', 'root', 'silence', 'disarm', 'provoked'], halfDuration: ['slow', 'heavy_slow', 'freeze', 'blind'], halfDamage: ['execute'] },
};
type Ranked = { rank?: MonsterRank };

export const isImmune = (target: Ranked, effect: string): boolean => !!target.rank && RANKS[target.rank].immune.includes(effect);
/** The share of its duration a status keeps on this target (rounded up to a tick). */
export const durationFactor = (target: Ranked, status: string): 1 | 0.5 => (target.rank && RANKS[target.rank].halfDuration.includes(status) ? 0.5 : 1);
/** The share of its damage a skill does to this target. */
export const damageFactor = (target: Ranked, skillId: string): 1 | 0.5 => (target.rank && RANKS[target.rank].halfDamage.includes(skillId) ? 0.5 : 1);
