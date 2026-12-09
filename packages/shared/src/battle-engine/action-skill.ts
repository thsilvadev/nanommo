import { resolveRankScaledSkill } from './mastery-rewards';

/** Resolve one action without modifying the learned definition or unrelated passives. */
export function actionSkillDefinition(self: { skillDefs?: Record<string, any> }, action: any): any | null {
  const params = { ...action, ...action?.params };
  const learned = self.skillDefs?.[String(params.skillId)];
  if (!learned) return null;
  // Old snapshots/actions retain exactly their previously resolved definition.
  if (params.skillRank === undefined) return learned;
  const rank = params.skillRank;
  if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 1 || rank > Number(learned.masteryRank ?? 0)) return null;
  const resolved = resolveRankScaledSkill(
    { ...learned, spCost: learned.baseSpCost ?? learned.spCost }, rank,
    Number(self.skillDefs?.stored_essence?.masteryRank ?? 0),
  );
  return { ...resolved, masteryRank: rank };
}
