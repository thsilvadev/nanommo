import type { BattleActor, BattleActorState, BattleDefinitionsV2, GroupGambitLine, ServantTemplate } from '../types/group-battle';
import type { CombatantSnapshot } from './index';
import { BattleEngine } from './index';
import { activeGambitLines } from './active-gambits';
import { SOUL_STATUS } from './souls';

/**
 * Necromancer's servant. In a fight it is one more actor of its owner's team (`servantOf`), that nobody of the team can
 * choose or be saved by. Between fights it is only a status of its owner, with the monster, its HP and its deadline.
 */
export const SERVANT_STATUS = 'servant';
/** Effect type of the skill that raises it. */
export const SUMMON_SERVANT = 'summon_servant';
/** What it keeps of the monster's HP, ATK, MATK, DEF and MDEF. */
export const SERVANT_STAT_SHARE = 0.4;
/** The soul of a monster more than this many levels above its owner raises nothing. */
export const SERVANT_LEVELS_ABOVE = 5;

const typeOf = (status: any): string => String(status?.type ?? status?.id ?? '');

/** The monster as any fight starts it, with `share` of its HP, ATK, MATK, DEF and MDEF (rounded down, at least 1 HP). */
export function servantSnapshot(monster: any, share: number): CombatantSnapshot {
  const whole = BattleEngine.buildMonsterSnapshot(monster);
  const part = (value: number) => Math.floor(value * share);
  const hp = Math.max(1, part(whole.maxHp));
  return { ...whole, hp, maxHp: hp, atk: part(whole.atk), matk: part(whole.matk), def: part(whole.def), ...(whole.mdef === undefined ? { mdefPercent: part(whole.mdefPercent ?? 0) } : { mdef: part(whole.mdef) }) };
}

/** Everything a fight needs to put it on the field. Of its Gambit, what it fights with: it neither flees nor uses items. */
export function servantTemplate(monster: any): ServantTemplate {
  const page = monster.gambit ?? monster.gambits ?? [];
  return {
    name: monster.name ?? monster.id, definitionId: monster.id, snapshot: servantSnapshot(monster, SERVANT_STAT_SHARE),
    gambits: activeGambitLines(page).filter((line: GroupGambitLine) => ['attack', 'use_skill'].includes(String(line.action?.id ?? line.action?.type))),
    attackIntervalTicks: Number(monster.atkSpeedTicks ?? 6), damageTakenMultiplier: monster.damageTakenMultiplier,
    weaponCategoryDamageTakenMultiplier: monster.weaponCategoryDamageTakenMultiplier,
  };
}

/**
 * The servants this fight may need, frozen with it: the ones that stand, and what a necromancer could raise (the souls
 * it holds and the monsters it is about to fight). Undefined when there is none, as in every fight without necromancers.
 */
export function servantTemplates(actors: BattleActor[], monsterById: (id: string) => any): Record<string, ServantTemplate> | undefined {
  const ids = new Set<string>();
  for (const { kind, snapshot } of actors) {
    if (kind !== 'character') continue;
    const raises = Object.values(snapshot.skillDefs ?? {}).some((skill: any) => skill?.effect?.type === SUMMON_SERVANT);
    for (const status of snapshot.statusEffects ?? []) if (typeOf(status) === SERVANT_STATUS || (raises && typeOf(status) === SOUL_STATUS)) ids.add(String(status.monsterId));
    if (raises) for (const actor of actors) if (actor.kind === 'monster') ids.add(String(actor.definitionId));
  }
  const known = [...ids].sort().flatMap((id) => { const monster = monsterById(id); return monster ? [[id, servantTemplate(monster)] as const] : []; });
  return known.length ? Object.fromEntries(known) : undefined;
}

/** The soul Necromancer spends now: the newest one its owner is allowed to raise. Undefined: none, or a servant already stands. */
export function soulToRaise(owner: BattleActorState, definitions: BattleDefinitionsV2): any {
  const statuses = owner.statusEffects ?? [];
  if (statuses.some((status) => typeOf(status) === SERVANT_STATUS)) return undefined;
  return [...statuses].reverse().find((status) => typeOf(status) === SOUL_STATUS && !!definitions.servants?.[String(status.monsterId)]
    && Number(status.monsterLevel ?? 1) <= owner.level + SERVANT_LEVELS_ABOVE);
}

/** Whoever reaches a town leaves its servant outside. The souls stay. */
export function dismissServant(owner: { statusEffects?: any[] | null }): void {
  if (owner.statusEffects?.some((status) => typeOf(status) === SERVANT_STATUS)) owner.statusEffects = owner.statusEffects.filter((status) => typeOf(status) !== SERVANT_STATUS);
}
