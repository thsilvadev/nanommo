import type { CombatantSnapshot } from '../battle-engine';
import type { StatusEffectDefinition } from './index';
import type { MonsterRank } from '../battle-engine/ranks';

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
  /** `physical_damage`, `channel` with ATK, a status that returns damage, and a heal of a share of the max HP: their number at each rank. */
  atkMultiplierByRank?: number[]; reflectPercentByRank?: number[]; healPercentMaxHpByRank?: number[];
  /** `revive_skill`: the share of its max HP the KO ally comes back with. */
  hpPercentByRank?: number[];
  /** `tip_of_pain`: how long the blow it empowers disarms. */
  disarmTicksByRank?: number[];
  /** `self_status_buff` with an aura: the points of MDEF every foe of its caster loses while it lasts. */
  foesMdefPenaltyByRank?: number[];
  /** `capture_soul`, and what a status gives its owner: points of MATK. */
  matkBonus?: number;
  /** Item that can only be thrown at a foe. */
  foeOnly?: boolean;
  /** The skill is skipped without this item in the bag, and spends one. */
  requiresItemId?: string;
  /** `weapon_poison`: chance per landed basic attack, and the poison it leaves. */
  procChance?: number; damagePerTickByRank?: number[]; damageIntervalTicks?: number; poisonDurationTicks?: number;
  /** `steal`: chance by rank, plus `bonusChance` per `moveSpeedPerBonus` Move Speed over the target, up to `maxChance`. */
  chanceByRank?: number[]; moveSpeedPerBonus?: number; bonusChance?: number; maxChance?: number;
  /** `steal`: only from a target below this share of its HP; the line is skipped otherwise. `physical_damage`: used all the same, for nothing. */
  targetHpBelowPercent?: number;
  /** Area skills: every other living foe within this Chebyshev distance of the centre takes the same damage. */
  areaRadius?: number;
  /** Centre of `areaRadius`: the caster (default) or the cell the target stood on when hit. */
  areaCenter?: 'caster' | 'target';
  /** Who the skill's status can land on: the main target (default) or everyone the area hits, each with its own roll. */
  areaStatus?: 'target' | 'all';
  /** Damage: each stack of this status on the target adds `consumeBonusPerStack` (0.1: +10%), and they are all spent. */
  consumeStatus?: string; consumeBonusPerStack?: number;
  /** Violent Shot: ticks of Stun on whoever takes the hit, moved or not. */ miniStunTicks?: number;
  /** Or the stacks are the whole blow: this share of ATK for each one, and the line is skipped without any. */
  atkMultiplierPerStackByRank?: number[];
  /** `ground_wall`, a full barrier to foes: how long it stands, and how far it throws a foe back. Its damage: `matkMultiplier` and `flatPerRank`. With neither it is just solid, and foes walk around it. */
  durationTicksByRank?: number[]; pushCells?: number;
  /**
   * `channel`: for `durationTicks` its caster only holds an area on the ground (`areaRadius` around `areaCenter`, fixed).
   * Every `intervalTicks` it deals `matkMultiplier` and `flatPerRank` (`atkMultiplierByRank` when its damage is physical) to the foes in it;
   * `groundStatus` is on whoever stands there, `applyStatus` on the caster until it ends.
   */
  intervalTicks?: number; groundStatus?: string;
  /** `projectile`: `matkMultiplierByRank` of its caster's MATK, and this share more for each cell it crossed before the hit. */
  matkMultiplierByRank?: number[]; bonusPerCell?: number;
  /** What a status gives (`apply_status`, `party_buff`), at each rank: points of DEX and AGI, a share more of the damage taken, and points of DEF it takes. */
  dexBonusByRank?: number[]; agiBonusByRank?: number[]; damageTakenBonusByRank?: number[]; defPenaltyByRank?: number[];
  /** `self_status_buff`: how much more its owner's blows do with no HP left; the share of HP it lost gives the share of this. */
  lowHpDamageBonusByRank?: number[];
  /** `physical_damage`: a blow that brings its target down heals this share of the caster's max HP. */
  killHealPercent?: number;
  /** Damage: this share of its caster's DEF of that moment (gear, refinement and statuses) on top of the rest. */
  defMultiplierByRank?: number[];
  /** What a status gives: points of DEF, and the share of its owner's damage that goes to whoever gave it. */
  defBonusByRank?: number[]; shareByRank?: number[];
  /** `mana_burn`: the SP it takes, at most; its damage is what it took. `time_rune`: ticks off each running skill recharge. */
  burnSpByRank?: number[]; cutTicksByRank?: number[];
  /** What a status gives: the element of its owner's weapon (`infusesWeapon`), and a share more of damage for its next damaging skill (Overload). */
  elementByRank?: string[]; bonusByRank?: number[];
  /** Skipped while its target still has the status it gives. */
  skipWhileOn?: boolean;
  /** A skill for allies that its caster cannot use on itself. */
  othersOnly?: boolean;
  /** `self_status_buff`: what it takes off its caster first. */
  cureStatuses?: string[];
  /** `rally_passive`: the Attack Speed `applyStatus` gives the party. */
  attackSpeedMultiplierByRank?: number[];
  /** `reveal`, `party_buff`: every foe this close to the caster (grid distance) loses its `revealable` statuses. */
  radius?: number;
  /** The skill's cooldown only starts when the status it gives its caster ends. */
  cooldownFromEnd?: boolean;
  durationTicks?: number; durationSeconds?: number; targetDistance?: number;
  /** Fixed poison damage per interval; absent: half the caster's MATK. */
  damagePerTick?: number;
  healPercentMaxHp?: number; healFlat?: number; absorbPerRank?: number; defBonusPerRank?: number;
  matkScaleDenominator?: number; burnChance?: number; burnIntervalTicks?: number; burnDurationTicks?: number;
  hpRegenPerTenTicks?: number; spRegenPerTenTicks?: number; defBonus?: number; mdefBonus?: number; /** Only in definitions saved before the absolute MDEF. */ mdefPercentBonus?: number;
  attackSpeedMultiplier?: number; castTimeReductionMultiplier?: number;
  [key: string]: string | number | boolean | number[] | string[] | undefined;
}
/**
 * A passive skill as data: a monster's (`reaction` of its skill) or a worn essence's (`essence.reactions` of the snapshot).
 * It never fires from another reaction, a damage tick, a reflect or a splash.
 */
export interface MonsterReaction {
  /**
   * 'basic_hit': its owner lands a basic attack. 'damaged': its owner takes a blow or a skill's direct damage. Neither on a killing blow.
   * 'opening': the first basic attack its owner lands on each foe: `stacks` of `applyStatus`.
   * 'drain': its owner's basic attack did damage, a killing one included: heals `healPercent` of it.
   * 'skill_aimed': a foe's skill was aimed at its owner. 'afflicted': one of `statuses` landed on its owner. Both give the owner `applyStatus`.
   */
  trigger: 'basic_hit' | 'damaged' | 'opening' | 'drain' | 'skill_aimed' | 'afflicted';
  /** Absent: always. */
  chance?: number; cooldownTicks?: number;
  stacks?: number; healPercent?: number; statuses?: string[];
  /** 'afflicted': the status that set it off is gone at once. */
  cure?: true;
  /** Only a basic attack of this kind. */
  basicStyle?: 'melee';
  /** The other unit takes this share of the owner's DEF of this moment, as pure damage. */
  returnDefPercent?: number;
  /** A second status, with the same roll. */
  alsoApplyStatus?: string;
  /** The Burn comes from the higher of ATK and MATK, not always from MATK. */
  burnPower?: 'highest';
  /** What the status its owner gets carries. */
  atkBonus?: number; matkBonus?: number; attackSpeedMultiplier?: number; reflectPercent?: number;
  /** Grid distance to the other unit when the blow landed; adjacent = 1. */
  minDistance?: number; maxDistance?: number;
  damageType?: 'physical'; applyStatus?: string; damagePerTick?: number; durationTicks?: number; damageIntervalTicks?: number;
  /** Drags the other unit to the nearest free cell beside the owner. */
  pull?: true;
}
export interface CombatSkillDefinition {
  id?: string; /** 'any': the line's condition scope picks self, an ally or a foe. 'party': cast on oneself for the whole team. */ target?: 'self' | 'ally' | 'foe' | 'any' | 'party'; /** With 'any': the line itself says which of these (`params.target`); 'ally' is then someone else (`skillTargetOf`). */ targets?: Array<'self' | 'ally' | 'foe'>; damageType?: string; element?: string;
  ranged?: boolean; maxRange?: number; baseCastTicks?: number; spCost?: number; cooldownTicks?: number;
  /** Once in each fight, whatever the cooldown; an interrupted cast does not count. */
  oncePerBattle?: boolean;
  masteryRank?: number; effect?: CombatEffectDefinition; effects?: CombatEffectDefinition[]; reaction?: MonsterReaction;
}
export interface CombatItemDefinition { id?: string; type: string; alchemyCategory?: string; cooldownInSeconds?: number; cooldownSeconds?: number; maxStack?:number; effect?: CombatEffectDefinition }
export interface BattleDefinitionsV2 { items?: Record<string, CombatItemDefinition>; skills?: Record<string, CombatSkillDefinition>; statuses?: Record<string, Partial<StatusEffectDefinition>>; /** What each monster is like as a servant, by its catalogue id (`servantTemplates`). */ servants?: Record<string, ServantTemplate> }
export interface StealEntry { itemId: string; weight: number }
export interface BattleActor {
  /** What Steal can take from this monster, frozen with the encounter. */
  stealTable?: StealEntry[];
  id: ActorId; kind: BattleActorKind; team: TeamId; position: GridPosition;
  snapshot: CombatantSnapshot; gambits: GroupGambitPage; inventory: Record<string, number>;
  name?: string; definitionId?: string; encounterRole?: 'principal'|'raid'; orderIndex?: number; principalActorId?: ActorId;
  attackIntervalTicks?: number; damageTakenMultiplier?: Record<string, number>;
  /** A monster above the ordinary ones, from the catalogue: `ranks.ts` says what it is immune to. */
  rank?: MonsterRank;
  /** Who raised it from a soul: it leaves none. No input lists its servants: the engine brings each one in from its owner's `servant` status. */
  servantOf?: ActorId;
  weaponCategoryDamageTakenMultiplier?: Record<string, number>;
}
/** A servant before it has an owner and a place. */
export type ServantTemplate = Pick<BattleActor, 'name' | 'definitionId' | 'snapshot' | 'gambits' | 'attackIntervalTicks' | 'damageTakenMultiplier' | 'weaponCategoryDamageTakenMultiplier'>;
export interface BattleInputV2 { /** 1: sudden death at 300 s with lightning; 2: sudden death at 240 s with bombs from the stands. */ tournamentRulesVersion?: 1 | 2; balanceRulesVersion?: 1; elementalRulesVersion?: 0 | 1; /** 1: the movement gauge does not bank past one step while an actor stands still 2: also, a character walks to its basic attack only if the blow lands before a spell written above it is back 3: also, the body of the fallen keeps its cell until they are brought back (absent: legacy inputs, replayed as generated). */ movementRulesVersion?: 0 | 1 | 2 | 3; /** 1: a character's legal use_item resolves on its next free tick instead of waiting for the Cast gauge (absent: legacy inputs, replayed as generated). */ itemRulesVersion?: 0 | 1; /** 1: Blink Strike lands behind/sides/front/diagonals or misses; stun, silence and push interrupt a pending cast (absent: legacy inputs, replayed as generated). */ skillRulesVersion?: 0 | 1; version: 2; seed: string; tickDurationMs: 500; actors: BattleActor[]; definitions: BattleDefinitionsV2; maxTicks?: number; regenTickOffset?: number; /** Grind: when this many ticks have passed, the living monsters flee, for sure (absent: never; tournaments and older fights). */ foesFleeAtTick?: number }
/** Cells of the grid under an effect of `ownerId`, until `expiresAtTick` (its fall does not end it). `ground_start` / `ground_end` tell the arena. */
export interface GroundArea { id: number; skillId: string; cells: GridPosition[]; expiresAtTick: number; ownerId: ActorId; team: TeamId }
/**
 * Something on its way over the grid: on `cells[0]` at `nextCellTick`, then one cell each tick until the last. Every foe of `team`
 * on its cell is hit, once each. It goes on when its owner falls and ends with the fight. `projectile_start` / `projectile_end` tell the arena.
 */
export interface Projectile { id: number; skillId: string; cells: GridPosition[]; nextCellTick: number; ownerId: ActorId; team: TeamId; hitIds: ActorId[] }
export interface PendingCastV2 { action: GroupGambitAction; targetId: ActorId; resolvesAtTick: number; startedAtTick: number; /** Gambit line that started the cast (log-only). */ lineId?: string }
export type ChannelEndCause = 'done'|'stun'|'silence'|'displaced'|'death';
/** A skill being held: the caster does nothing else, and its Gambit is not read, until `endsAtTick` or until something ends it. */
export interface ChannelV2 { skillId: string; center: GridPosition; startedAtTick: number; endsAtTick: number; /** Its area on the ground. */ groundId: number; /** Overload is on its blasts: once it ends, its caster is overheated. */ overloaded?: true }
export interface BattleActorState extends Omit<CombatantSnapshot, 'position'> {
  id: ActorId; name: string; kind: BattleActorKind; team: TeamId; position: GridPosition;
  inventory: Record<string, number>; targetId?: ActorId;
  attackGauge: number; attackPreparationStartsAtTick?: number; castGauge: number; movementGauge: number; pendingCast: PendingCastV2 | null;
  channel?: ChannelV2 | null;
  itemsConsumed: Array<{ itemId: string; quantity: number }>;
  /** It fell and its body keeps the cell (movementRulesVersion 3). */
  body?: true;
  /** See `BattleActor.rank`. */
  rank?: MonsterRank;
  stealTable?: StealEntry[];
  /** Already stolen from: once per monster, whoever it was. */
  robbed?: boolean;
  /** What this actor stole; its own whenever it ends the fight alive, won or not. */
  stolenItems?: string[];
  /** Foes whose first basic hit from this actor already landed ('opening' passives). */
  opened?: ActorId[];
  /** Its `oncePerBattle` skills, and its Last Stand, already used in this fight. */
  spentSkills?: string[];
  /** Escape being prepared (monsters with a `flee` line). */
  fleeing?: { resolvesAtTick: number } | null; fleeAttempted?: boolean; escaped?: boolean;
  /** A servant, and whose. It is nobody's friend: only its foes can choose it, and it keeps no team standing. */
  servantOf?: ActorId;
}
export type ActorEventPayload =
  /** `target_lost` (targetIds: who vanished) uses it too. */
  | { type:'target'; previousTargetId?: ActorId }
  | { type:'move'; from:GridPosition; to:GridPosition; reason:'approach'|'blinkstrike'|'push'|'revive'|'pull'|'retreat'|'blink'|'knockback'|'charge'|/** A walker trades places with this body (targetIds): there was no free cell to stand on. */'shove'; /** Skill that pulled or threw back (reasons 'pull' and 'knockback'). */ sourceSkillId?:string; /** Id of the gambit line that asked for this approach. */ gambitLineId?: string }
  | { type:'action'; cooldown?:{key:string;durationTicks:number}; skillId?:string; skillRank?:number; itemId?:string; damage?:number; damageType?:string; damageComponents?:number[]; /** How much of `damage` went to whoever guards the target (Guardian Link): a `damage_shared` event follows, from the target to that one. */ shared?:number; hit?:boolean; crit?:boolean; /** The target takes no damage now (Frost Heart). */ immune?:true; /** attack: the passive that made this blow special (Opening Spear). */ procSkillId?:string; /** The effect on the ground that dealt it (`ground_start`). */ groundId?:number; /** What flew into the target (`projectile_start`). */ projectileId?:number; healAmount?:number; spGain?:number; spSpent?:number; /** SP the target lost (Mana Burn). */ spBurned?:number; /** The element this skill put on its caster's weapon. */ infusedElement?:string; /** What is left, in ticks, of each recharge of the target that was cut (Time Rune). */ cooldownsCut?:Record<string,number>; statusApplied?:string; /** `no_effect`: no skill has any effect on the target now (Whirlwind); `immune` comes with it. */ reason?:'blink_blocked'|'too_healthy'|'no_effect'; /** attack: Riposte met it. No miss: nothing of it happened, and the `reflect` after it is its own damage. */ parried?:true; /** use_skill answering something that happened (a soul kept as a foe falls): outside every gauge, so it ends no cast and is no blow. */ reaction?:true; /** Tournament rules v2 bombs (`tournament_bomb_land` / `tournament_bomb_explode`). */ bombId?:number; cell?:GridPosition; explodesAtTick?:number; /** Id of the gambit line that chose this attack / skill / item. */ gambitLineId?:string }
  | { type:'status'; statusId:string; damage?:number; sourceSkillId?:string; sourceActor?:'character'|'monster'; damageType?:string; element?:string; passiveProc?:boolean; /** status_expire: a foe ended it. */ revealed?:true; /** status_expire: a newer one took its place (a soul when all are held). */ replaced?:true; /** status_expire: the cooldown that starts now. */ cooldown?:{key:string;durationTicks:number} }
  | { type:'ground'; groundId:number; skillId:string; skillRank?:number; /** ground_start. */ cells?:GridPosition[]; expiresAtTick?:number }
  /** projectile_start (from, cells, nextCellTick), projectile_end. Its hits are `splash` events with the `projectileId`. */
  | { type:'projectile'; projectileId:number; skillId:string; skillRank?:number; from?:GridPosition; cells?:GridPosition[]; nextCellTick?:number }
  | { type:'cast'; skillId:string; skillRank?:number; resolvesAtTick:number; gambitLineId?:string }
  | { type:'cast_interrupted'; skillId:string; cause:'stun'|'silence'|'displaced' }
  /** channel_start (center, endsAtTick), channel_end (cause). Its blasts are `splash` events with the `groundId`. */
  | { type:'channel'; skillId:string; skillRank?:number; groundId:number; center?:GridPosition; endsAtTick?:number; cause?:ChannelEndCause; gambitLineId?:string }
  /** flee_start (resolvesAtTick), flee_cancel (cause), flee_fail / flee_success (chancePercent; cause 'root': held by roots, so 0). */
  | { type:'flee'; resolvesAtTick?:number; cause?:'stun'|'silence'|'displaced'|'root'; chancePercent?:number }
  /** `immune`: what the actor tried on the target and its rank does not suffer (a status id, 'push' or 'pull'). */
  | { type:'immune'; effect:string; sourceSkillId?:string }
  | { type:'regen'; hpGain:number; spGain:number }
  /** `servant_join`: a servant (the actor) comes in beside its owner (the target), at the start or as it is raised. Its fall is a `ko`. */
  | { type:'servant'; monsterId:string; name:string; maxHp:number; maxSp:number; moveSpeed:number }
  | { type:'lifecycle'; reason:'damage'|'status'|'revive'|'stalemate' };
export interface BattleActorProjection { hp:number; sp:number; position:GridPosition; statusEffects:NonNullable<CombatantSnapshot['statusEffects']>; targetId?:ActorId }
export interface ActorEvent { actorStates?:Record<ActorId,BattleActorProjection>; tick: number; actorId: ActorId; targetIds: ActorId[]; action: string; payload: ActorEventPayload }
export interface BattleResultV2 { version:2; outcome:'win'|'loss'; events:ActorEvent[]; actorsAfter:Record<ActorId,BattleActorState>; durationTicks:number; ended:boolean; termination:'victory'|'defeat'|'stalemate'|'checkpoint'|'limit'; /** Monsters that got away: they pay nothing. */ escapedActorIds?:string[] }
export type PendingActionStatus = 'pending'|'applied'|'failed'|'cancelled';
export interface PendingActionDto { id:string; kind:string; status:PendingActionStatus; message?:string }
export interface PartyDto { id:string; kind:'manual'|'auto'; leaderCharacterId:string; mapId:string; revision:number; members:Array<{characterId:string;name:string;orderIndex:number;pendingLeave:boolean}> }
