export interface MasteryXpPolicy {
  twoHandedAction: number;
  oneHandedAction: number;
  shieldOnHit: number;
  runeOnHit: number;
}

export type MasteryXpAward = Record<string, number>;

/** Current Mastery level cap. */
export const MASTERY_LEVEL_CAP = 20;

/** Cumulative XP to reach each level; index is the Mastery level. */
export const MASTERY_LEVEL_XP_THRESHOLDS: readonly number[] = [0, 50, 200, 500, 1025, 1887, 2787, 3837, 5037, 6437, 8037,
  9887, 11937, 14237, 16787, 19587, 22637, 25987, 29637, 33637, 37987];

/** The curve used while the cap was 10; only rebaseMasteryXp reads it. */
const CAP_10_XP_THRESHOLDS = [0, 50, 200, 500, 1025, 1887, 3255, 5382, 8647, 13619, 21152];

/** Add a reward to the stored XP; at the cap a Mastery earns nothing more. */
export function addMasteryXp(xp: number, amount: number): number {
  return Math.min(MASTERY_LEVEL_XP_THRESHOLDS[MASTERY_LEVEL_CAP], Number(xp) + Number(amount));
}

/**
 * Convert XP stored under the cap-10 curve: same level, same share of the way to the next one.
 * XP beyond the old level 10 is dropped. For a one-off migration: applying it twice is wrong.
 */
export function rebaseMasteryXp(oldXp: number): number {
  const total = Math.max(0, Math.floor(Number(oldXp) || 0));
  const oldCap = CAP_10_XP_THRESHOLDS.length - 1;
  if (total >= CAP_10_XP_THRESHOLDS[oldCap]) return MASTERY_LEVEL_XP_THRESHOLDS[oldCap];
  const level = CAP_10_XP_THRESHOLDS.findIndex((threshold) => threshold > total) - 1;
  const oldSpan = CAP_10_XP_THRESHOLDS[level + 1] - CAP_10_XP_THRESHOLDS[level];
  const newSpan = MASTERY_LEVEL_XP_THRESHOLDS[level + 1] - MASTERY_LEVEL_XP_THRESHOLDS[level];
  return MASTERY_LEVEL_XP_THRESHOLDS[level] + Math.floor((total - CAP_10_XP_THRESHOLDS[level]) * newSpan / oldSpan);
}

/** Derive the authoritative level from cumulative XP; Mastery is capped at MASTERY_LEVEL_CAP. */
export function masteryLevelForXp(xp: number): number {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 0;
  for (let i = 1; i < MASTERY_LEVEL_XP_THRESHOLDS.length; i++) {
    if (total < MASTERY_LEVEL_XP_THRESHOLDS[i]) break;
    level = i;
  }
  return Math.min(MASTERY_LEVEL_CAP, level);
}

export interface MasteryXpProgress {
  totalXp: number;
  level: number;
  xpIntoLevel: number;
  xpToNextLevel: number;
  nextLevelAtXp: number | null;
}

/** Canonical UI projection from cumulative XP; progress is relative to the current level. */
export function masteryProgressForXp(xp: number): MasteryXpProgress {
  const totalXp = Math.max(0, Math.floor(Number(xp) || 0));
  const level = masteryLevelForXp(totalXp);
  const currentThreshold = MASTERY_LEVEL_XP_THRESHOLDS[level];
  const nextLevelAtXp = level >= MASTERY_LEVEL_CAP ? null : MASTERY_LEVEL_XP_THRESHOLDS[level + 1];
  return {
    totalXp,
    level,
    xpIntoLevel: Math.max(0, totalXp - currentThreshold),
    xpToNextLevel: nextLevelAtXp === null ? 0 : nextLevelAtXp - currentThreshold,
    nextLevelAtXp,
  };
}

/** Skill points are derived from earned level, never trusted from a stale stored level. */
export function availableMasterySkillPoints(levelValue: number, spentValue: number): number {
  const level = Math.max(0, Math.min(MASTERY_LEVEL_CAP, Math.floor(Number(levelValue) || 0)));
  const spent = Math.max(0, Math.floor(Number(spentValue) || 0));
  return Math.max(0, level - spent);
}

/** Resolve rank-dependent active-skill costs and cooldowns at snapshot time. */
export function resolveRankScaledSkill(definition: any, rankValue: number, storedEssenceRank = 0): any {
  const resolved = { ...definition };
  const rank = Math.max(1, Math.floor(Number(rankValue) || 1));
  let baseSpCost = Number(resolved.spCost ?? 0);
  if (Array.isArray(resolved.spCostByRank)) {
    baseSpCost = Number(resolved.spCostByRank[Math.min(rank, resolved.spCostByRank.length) - 1] ?? baseSpCost);
  } else if (Number.isFinite(Number(resolved.spCostPerRank))) {
    baseSpCost = Number(resolved.spCostPerRank) * rank;
  }
  resolved.baseSpCost = Math.max(0, Math.floor(baseSpCost));
  const essenceRank = Math.max(0, Math.floor(Number(storedEssenceRank) || 0));
  resolved.spCost = resolved.baseSpCost > 0 && essenceRank > 0
    ? Math.max(1, Math.floor(resolved.baseSpCost * (1 - 0.05 * essenceRank)))
    : resolved.baseSpCost;
  if (Array.isArray(resolved.cooldownTicksByRank)) {
    resolved.cooldownTicks = Number(resolved.cooldownTicksByRank[Math.min(rank, resolved.cooldownTicksByRank.length) - 1]
      ?? resolved.cooldownTicks ?? 0);
  }
  if (Array.isArray(resolved.baseCastTicksByRank)) {
    resolved.baseCastTicks = Number(resolved.baseCastTicksByRank[Math.min(rank, resolved.baseCastTicksByRank.length) - 1]
      ?? resolved.baseCastTicks ?? 0);
  }
  return resolved;
}

/** Calculate deterministic rewards solely from the immutable battle log. */
export function calculateMasteryXpAwards(log: any, policy: MasteryXpPolicy): MasteryXpAward {
  const awards: MasteryXpAward = {};
  const equipment = log?.header?.characterSnapshot?.masteryEquipment;
  if (!Array.isArray(equipment)) return awards;
  const add = (category: string, amount: number) => {
    if (amount > 0) awards[category] = (awards[category] ?? 0) + amount;
  };
  // A raid's second monster is labelled 'raid' in solo logs; both are foes.
  const isFoe = (side: unknown) => side === 'monster' || side === 'raid';
  // A monster that got away teaches nothing; if all of them did, the whole fight pays nothing.
  const escaped: unknown[] = log?.header?.escaped ?? [];
  if (escaped.includes('monster') && (!log.header.raidMonsterId || escaped.includes('raid'))) return awards;
  for (const event of log?.events ?? []) {
    if (escaped.includes(event.actor) || escaped.includes(event.target)) continue;
    const successfulBasicAttack = event.action === 'attack' && isFoe(event.target) && event.hit === true;
    // The simulator records an active skill event only after its SP/cooldown and
    // execution checks have succeeded. Active skills can target self (heals/buffs)
    // as well as the enemy, and must still count as one offensive Mastery action.
    const executedActiveSkill = event.action === 'use_skill' && event.hit !== false;
    if (event.actor === 'character' && (successfulBasicAttack || executedActiveSkill)) {
      for (const hand of equipment) {
        // Shield and Rune are defensive Mastery categories, not offensive weapons.
        if (hand.category === 'shield' || hand.category === 'rune') continue;
        add(hand.category, hand.twoHanded ? policy.twoHandedAction : policy.oneHandedAction);
      }
    }
    if (isFoe(event.actor) && event.target === 'character' && event.hit === true &&
      (event.action === 'attack' || event.action === 'use_skill')) {
      for (const hand of equipment) {
        if (hand.category === 'shield') add('shield', policy.shieldOnHit);
        if (hand.category === 'rune') add('rune', policy.runeOnHit);
      }
    }
  }
  return awards;
}

/** Reuse the established per-character policy with actor-identified V2 events. */
export function calculateGroupMasteryXpAwards(
  input: import('../types/group-battle').BattleInputV2,
  result: Pick<import('../types/group-battle').BattleResultV2,'events'|'escapedActorIds'>,
  policy: MasteryXpPolicy,
): Record<string, MasteryXpAward> {
  const teams=new Map(input.actors.map(actor=>[actor.id,actor.team]));
  const escaped=new Set(result.escapedActorIds??[]);
  const nothingKilled=escaped.size>0&&input.actors.filter(actor=>actor.kind==='monster').every(actor=>escaped.has(actor.id));
  return Object.fromEntries(input.actors.filter(actor=>actor.kind==='character').map(actor=>{
    const events=result.events.flatMap(event=>{
      if(event.payload.type!=='action'||!['attack','use_skill'].includes(event.action))return [];
      if(nothingKilled||escaped.has(event.actorId)||event.targetIds.some(id=>escaped.has(id)))return [];
      if(event.actorId===actor.id)return [{actor:'character',target:event.targetIds.some(id=>teams.get(id)!==actor.team)?'monster':'character',action:event.action,hit:event.payload.hit}];
      if(event.targetIds.includes(actor.id)&&teams.get(event.actorId)!==actor.team)return [{actor:'monster',target:'character',action:event.action,hit:event.payload.hit}];
      return [];
    });
    return [actor.id,calculateMasteryXpAwards({header:{characterSnapshot:actor.snapshot},events},policy)];
  }));
}
