import type { CombatantSnapshot } from './index';
import type { CombatItemDefinition } from '../types/group-battle';
import { secondsToBattleTicks } from './time';

/** Presentation metadata only: consumption/eligibility remain owned by the executor. */
export function consumableCooldownKey(item: CombatItemDefinition | undefined, id: string): string {
  const type = String(item?.effect?.type ?? '');
  // An explicit category wins; the effect type only decides for items without one.
  const category = item?.alchemyCategory
    ?? (['revive_full_cleanse', 'revive_ally', 'revive_half'].includes(type) ? 'super_tonics'
      : ['heal_hp', 'heal_sp', 'heal_hp_sp', 'heal_status', 'cure_status'].includes(type) ? 'potions'
        : type === 'apply_status' ? 'tonics' : undefined);
  if (category === 'super_tonics') return 'item:super_tonic';
  if (category === 'potions') return 'item:potion';
  if (category === 'tonics') return 'item:tonic';
  return `item:${id}`;
}

type ActionTimerSource = Pick<CombatantSnapshot, 'skillDefs' | 'essence'>;

/** The recharge a worn essence's passive starts, read from the status or the move it caused. */
export function essenceCooldown(snapshot: Pick<CombatantSnapshot, 'essence'>, event: { action?: string; payload?: any }): { key: string; durationTicks: number } | undefined {
  if (event.action !== 'status_apply' && event.action !== 'move') return undefined;
  const reaction = snapshot.essence?.reactions?.find((row) => row.skillId === event.payload?.sourceSkillId);
  return reaction?.cooldownTicks ? { key: `skill:${reaction.skillId}`, durationTicks: reaction.cooldownTicks } : undefined;
}

export function combatCooldownDurations(snapshot: ActionTimerSource, items: Record<string, CombatItemDefinition> = {}): Record<string, number> {
  const durations: Record<string, number> = { 'item:potion': secondsToBattleTicks(10), 'item:tonic': secondsToBattleTicks(30), 'item:super_tonic': secondsToBattleTicks(60) };
  for (const [id, skill] of Object.entries(snapshot.skillDefs ?? {})) {
    const ticks = Number(skill.cooldownTicks ?? 0);
    if (ticks > 0) durations[`skill:${id}`] = ticks + 1;
  }
  for (const { skillId, cooldownTicks } of snapshot.essence?.reactions ?? []) if (cooldownTicks) durations[`skill:${skillId}`] = cooldownTicks;
  const itemTotals: Record<string, number> = {};
  for (const [id, item] of Object.entries(items)) {
    const seconds = Number(item.cooldownInSeconds ?? item.cooldownSeconds ?? 0);
    if (seconds <= 0) continue;
    // Items sharing a key: the longest one sets the total, whatever their order.
    const key = consumableCooldownKey(item, id);
    durations[key] = Math.max(itemTotals[key] ?? 0, secondsToBattleTicks(seconds));
    itemTotals[key] = durations[key];
  }
  return durations;
}
