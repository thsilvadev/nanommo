import type { CombatantSnapshot } from '../battle-engine';
import type { StatusEffectDefinition } from './index';

export type ActorId = string;
export type TeamId = 'a' | 'b';
export type BattleActorKind = 'character' | 'monster' | 'pet';
export interface GridPosition { row: number; column: number }
export interface GroupGambitCondition { id?: string; type?: string; params?: Record<string, string | number>; [key: string]: string | number | Record<string, string | number> | undefined }
export interface GroupGambitAction { id?: string; type?: string; params?: Record<string, string | number>; skillId?: string; skillRank?: number; itemId?: string; /** Monster `flee` action: ticks between deciding and leaving. */ prepareTicks?: number }
export interface GroupGambitLine { id?: string; priority?: number; conditions?: GroupGambitCondition[]; condition?: GroupGambitCondition; action: GroupGambitAction }
export type GroupGambitPage = { lines: GroupGambitLine[] } | GroupGambitLine[] | null;
/** Catalog effects are data only; no executable callbacks can enter a snapshot. */
export interface CombatEffectDefinition {
  type?: string; amount?: number; hpAmount?: number; spAmount?: number;
  hpPercent?: number; spPercent?: number; flatPerRank?: number; atkMultiplier?: number;
  multiplierPerRank?: boolean; damagePerRank?: number; applyStatus?: string; status?: string;
  /** cure_status: status granted to the target after the cure, for `durationSeconds`. */
  grantStatus?: string;
  statusChance?: number; statusDurationTicks?: number; statusDurationTicksByRank?: number[];
  statusChanceByRank?: number[];
  /** Item that can only be thrown at a foe. */
  foeOnly?: boolean;
  /** The skill is skipped without this item in the bag, and spends one. */
  requiresItemId?: string;
  /** `weapon_poison`: chance per landed basic attack, and the poison it leaves. */
  procChance?: number; damagePerTickByRank?: number[]; damageIntervalTicks?: number; poisonDurationTicks?: number;
  /** `steal`: chance by rank, plus `bonusChance` per `moveSpeedPerBonus` Move Speed over the target, up to `maxChance`. */
  chanceByRank?: number[]; moveSpeedPerBonus?: number; bonusChance?: number; maxChance?: number;
  /** Area skills: every other living foe within this Chebyshev distance of the centre takes the same damage. */
  areaRadius?: number;
  /** Centre of `areaRadius`: the caster (default) or the cell the target stood on when hit. */
  areaCenter?: 'caster' | 'target';
  /** Who the skill's status can land on: the main target (default) or everyone the area hits, each with its own roll. */
  areaStatus?: 'target' | 'all';
  /** Damage: against a target with `consumeStacks` of this status, times `consumeMultiplier`, and the status is spent. */
  consumeStatus?: string; consumeStacks?: number; consumeMultiplier?: number;
  /** `ground_wall`: how long it stands, and how far it throws a foe back. Its damage: `matkMultiplier` and `flatPerRank`. */
  durationTicksByRank?: number[]; pushCells?: number;
  /**
   * `channel`: for `durationTicks` its caster only holds an area on the ground (`areaRadius` around `areaCenter`, fixed).
   * Every `intervalTicks` it deals `matkMultiplier` and `flatPerRank` to the foes in it; `groundStatus` is on whoever stands there.
   */
  intervalTicks?: number; groundStatus?: string;
  /** `reveal`: every foe this close to the caster (grid distance) loses its `revealable` statuses. */
  radius?: number;
  /** The skill's cooldown only starts when the status it gives its caster ends. */
  cooldownFromEnd?: boolean;
  durationTicks?: number; durationSeconds?: number; targetDistance?: number;
  /** Fixed poison damage per interval; absent: half the caster's MATK. */
  damagePerTick?: number;
  healPercentMaxHp?: number; healFlat?: number; absorbPerRank?: number; defBonusPerRank?: number;
  matkScaleDenominator?: number; burnChance?: number; burnIntervalTicks?: number; burnDurationTicks?: number;
  hpRegenPerTenTicks?: number; spRegenPerTenTicks?: number; defBonus?: number; mdefPercentBonus?: number;
  attackSpeedMultiplier?: number; castTimeReductionMultiplier?: number;
  [key: string]: string | number | boolean | number[] | undefined;
}
/** A passive monster skill's answer to a blow, as data. It never fires from another reaction, a damage tick, a reflect or a splash. */
export interface MonsterReaction {
  /** 'basic_hit': its owner lands a basic attack. 'damaged': its owner takes a blow or a skill's direct damage. */
  trigger: 'basic_hit' | 'damaged'; chance: number; cooldownTicks?: number;
  /** Grid distance to the other unit when the blow landed; adjacent = 1. */
  minDistance?: number; maxDistance?: number;
  damageType?: 'physical'; applyStatus?: string; damagePerTick?: number; durationTicks?: number; damageIntervalTicks?: number;
  /** Drags the other unit to the nearest free cell beside the owner. */
  pull?: true;
}
export interface CombatSkillDefinition {
  id?: string; /** 'any': the line's condition scope picks self, an ally or a foe. */ target?: 'self' | 'ally' | 'foe' | 'any'; damageType?: string; element?: string;
  ranged?: boolean; maxRange?: number; baseCastTicks?: number; spCost?: number; cooldownTicks?: number;
  masteryRank?: number; effect?: CombatEffectDefinition; effects?: CombatEffectDefinition[]; reaction?: MonsterReaction;
}
export interface CombatItemDefinition { id?: string; type: string; alchemyCategory?: string; cooldownInSeconds?: number; cooldownSeconds?: number; maxStack?:number; effect?: CombatEffectDefinition }
export interface BattleDefinitionsV2 { items?: Record<string, CombatItemDefinition>; skills?: Record<string, CombatSkillDefinition>; statuses?: Record<string, Partial<StatusEffectDefinition>> }
export interface StealEntry { itemId: string; weight: number }
export interface BattleActor {
  /** What Steal can take from this monster, frozen with the encounter. */
  stealTable?: StealEntry[];
  id: ActorId; kind: BattleActorKind; team: TeamId; position: GridPosition;
  snapshot: CombatantSnapshot; gambits: GroupGambitPage; inventory: Record<string, number>;
  name?: string; definitionId?: string; encounterRole?: 'principal'|'raid'; orderIndex?: number; principalActorId?: ActorId;
  attackIntervalTicks?: number; damageTakenMultiplier?: Record<string, number>;
  weaponCategoryDamageTakenMultiplier?: Record<string, number>;
}
export interface BattleInputV2 { /** 1: sudden death at 300 s with lightning; 2: sudden death at 240 s with bombs from the stands. */ tournamentRulesVersion?: 1 | 2; balanceRulesVersion?: 1; elementalRulesVersion?: 0 | 1; /** 1: the movement gauge does not bank past one step while an actor stands still (absent: legacy inputs, replayed as generated). */ movementRulesVersion?: 0 | 1; /** 1: a character's legal use_item resolves on its next free tick instead of waiting for the Cast gauge (absent: legacy inputs, replayed as generated). */ itemRulesVersion?: 0 | 1; /** 1: Blink Strike lands behind/sides/front/diagonals or misses; stun, silence and push interrupt a pending cast (absent: legacy inputs, replayed as generated). */ skillRulesVersion?: 0 | 1; version: 2; seed: string; tickDurationMs: 500; actors: BattleActor[]; definitions: BattleDefinitionsV2; maxTicks?: number; regenTickOffset?: number }
/** Cells of the grid under an effect of `ownerId`, until `expiresAtTick` (its fall does not end it). `ground_start` / `ground_end` tell the arena. */
export interface GroundArea { id: number; skillId: string; cells: GridPosition[]; expiresAtTick: number; ownerId: ActorId; team: TeamId }
export interface PendingCastV2 { action: GroupGambitAction; targetId: ActorId; resolvesAtTick: number; startedAtTick: number; /** Gambit line that started the cast (log-only). */ lineId?: string; /** Of that line, when the skill is a channel. */ linePriority?: number }
export type ChannelEndCause = 'done'|'stun'|'silence'|'displaced'|'gambit'|'death';
/** A skill being held: the caster does nothing else until `endsAtTick`, or until something ends it (a Gambit line above `linePriority` too). */
export interface ChannelV2 { skillId: string; center: GridPosition; startedAtTick: number; endsAtTick: number; linePriority: number; /** Its area on the ground. */ groundId: number }
export interface BattleActorState extends Omit<CombatantSnapshot, 'position'> {
  id: ActorId; name: string; kind: BattleActorKind; team: TeamId; position: GridPosition;
  inventory: Record<string, number>; targetId?: ActorId;
  attackGauge: number; attackPreparationStartsAtTick?: number; castGauge: number; movementGauge: number; pendingCast: PendingCastV2 | null;
  channel?: ChannelV2 | null;
  itemsConsumed: Array<{ itemId: string; quantity: number }>;
  stealTable?: StealEntry[];
  /** Already stolen from: once per monster, whoever it was. */
  robbed?: boolean;
  /** What this actor stole; its own only if the fight is won and it survives. */
  stolenItems?: string[];
  /** Escape being prepared (monsters with a `flee` line). */
  fleeing?: { resolvesAtTick: number } | null; fleeAttempted?: boolean; escaped?: boolean;
}
export type ActorEventPayload =
  /** `target_lost` (targetIds: who vanished) uses it too. */
  | { type:'target'; previousTargetId?: ActorId }
  | { type:'move'; from:GridPosition; to:GridPosition; reason:'approach'|'blinkstrike'|'push'|'revive'|'pull'|'retreat'|'blink'|'knockback'; /** Skill that pulled or threw back (reasons 'pull' and 'knockback'). */ sourceSkillId?:string; /** Id of the gambit line that asked for this approach. */ gambitLineId?: string }
  | { type:'action'; cooldown?:{key:string;durationTicks:number}; skillId?:string; skillRank?:number; itemId?:string; damage?:number; damageType?:string; damageComponents?:number[]; hit?:boolean; crit?:boolean; /** The target takes no damage now (Frost Heart). */ immune?:true; /** The effect on the ground that dealt it (`ground_start`). */ groundId?:number; healAmount?:number; spGain?:number; spSpent?:number; statusApplied?:string; reason?:'blink_blocked'; /** Tournament rules v2 bombs (`tournament_bomb_land` / `tournament_bomb_explode`). */ bombId?:number; cell?:GridPosition; explodesAtTick?:number; /** Id of the gambit line that chose this attack / skill / item. */ gambitLineId?:string }
  | { type:'status'; statusId:string; damage?:number; sourceSkillId?:string; sourceActor?:'character'|'monster'; damageType?:string; element?:string; passiveProc?:boolean; /** status_expire: a foe ended it. */ revealed?:true; /** status_expire: the cooldown that starts now. */ cooldown?:{key:string;durationTicks:number} }
  | { type:'ground'; groundId:number; skillId:string; skillRank?:number; /** ground_start. */ cells?:GridPosition[]; expiresAtTick?:number }
  | { type:'cast'; skillId:string; skillRank?:number; resolvesAtTick:number; gambitLineId?:string }
  | { type:'cast_interrupted'; skillId:string; cause:'stun'|'silence'|'displaced' }
  /** channel_start (center, endsAtTick), channel_end (cause). Its blasts are `splash` events with the `groundId`. */
  | { type:'channel'; skillId:string; skillRank?:number; groundId:number; center?:GridPosition; endsAtTick?:number; cause?:ChannelEndCause; gambitLineId?:string }
  /** flee_start (resolvesAtTick), flee_cancel (cause), flee_fail / flee_success (chancePercent). */
  | { type:'flee'; resolvesAtTick?:number; cause?:'stun'|'silence'|'displaced'; chancePercent?:number }
  | { type:'regen'; hpGain:number; spGain:number }
  | { type:'lifecycle'; reason:'damage'|'status'|'revive'|'stalemate' };
export interface BattleActorProjection { hp:number; sp:number; position:GridPosition; statusEffects:NonNullable<CombatantSnapshot['statusEffects']>; targetId?:ActorId }
export interface ActorEvent { actorStates?:Record<ActorId,BattleActorProjection>; tick: number; actorId: ActorId; targetIds: ActorId[]; action: string; payload: ActorEventPayload }
export interface BattleResultV2 { version:2; outcome:'win'|'loss'; events:ActorEvent[]; actorsAfter:Record<ActorId,BattleActorState>; durationTicks:number; ended:boolean; termination:'victory'|'defeat'|'stalemate'|'checkpoint'|'limit'; /** Monsters that got away: they pay nothing. */ escapedActorIds?:string[] }
export type PendingActionStatus = 'pending'|'applied'|'failed'|'cancelled';
export interface PendingActionDto { id:string; kind:string; status:PendingActionStatus; message?:string }
export interface PartyDto { id:string; kind:'manual'|'auto'; leaderCharacterId:string; mapId:string; revision:number; members:Array<{characterId:string;name:string;orderIndex:number;pendingLeave:boolean}> }
