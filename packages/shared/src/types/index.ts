import { Attribute, WeaponType, DamageType, EquipmentSlot } from '../enums';

import type { CharacterAppearance } from '../appearance';
import type { VisibleEquipment, VisibleEssence, VisibleRefinement } from '../town/town-scene.types';

export * from '../enums';

// Derived Stats
export interface DerivedStats {
  maxHp: number;
  maxSp: number;
  atk: number;
  matk: number;
  def: number;
  mdef: number;
  accuracy: number;
  evasion: number;
  critChance: number;
  hpRegenPerTenTicks: number;
  spRegenPerTenTicks: number;
}

// Character snapshot for battle
export interface CharacterSnapshot {
  level: number;
  hp: number;
  sp: number;
  attributes: Record<Attribute, number>;
  stats: DerivedStats;
  equipment: EquipmentSnapshot;
  gambitPage: GambitPage | null;
  foodBuff: FoodBuff | null;
  dietLevels?: Record<string, { level: number; lastDigestUntil: string }>;
  statusEffects: StatusEffect[];
  cooldowns: Record<string, number>;
}

export interface EquipmentSnapshot {
  mainHand: EquippedItemSnapshot | null;
  offHand: EquippedItemSnapshot | null;
  [key: string]: EquippedItemSnapshot | null;
}

export interface EquippedItemSnapshot {
  id: string;
  weaponType?: WeaponType;
  damageType?: DamageType;
  statBonus?: Record<Attribute, number>;
  def?: number;
  mdef?: number;
  instanceData?: { rolledAttribute: Attribute; rolledValue: number };
}

export interface MonsterSnapshot {
  level: number;
  hp: number;
  atk: number;
  matk: number;
  def: number;
  mdef: number;
  accuracy: number;
  evasion: number;
  critChance: number;
  atkSpeedTicks: number;
  damageType: DamageType;
}

// Gambit
export interface GambitPage {
  id: string;
  characterId: string;
  slotIndex: number;
  title?: string;
  lines: GambitLine[];
}

export interface GambitLine {
  /** Stable line id; the V2 engine logs it as `gambitLineId` on the events this line chose. */
  id?: string;
  priority: number;
  /** Joined by AND. */
  conditions: [GambitCondition] | [GambitCondition, GambitCondition];
  action: GambitAction;
}

export interface GambitCondition {
  id: string;
  params?: Record<string, string | number>;
}

export interface GambitAction {
  id: string;
  params?: Record<string, string | number>;
}

// Battle
export interface BattleEvent {
  tick: number;
  actor: 'character' | 'monster';
  action: string;
  target: 'character' | 'monster';
  damage?: number;
  damageType?: DamageType;
  crit?: boolean;
  healAmount?: number;
  hpRemaining: { character: number; monster: number };
  spRemaining?: { character: number; monster: number };
}

export interface BattleLog {
  header: {
    mapId: string;
    monsterId: string;
    seedUsed: string;
    characterSnapshot: CharacterSnapshot;
    monsterSnapshot: MonsterSnapshot;
  };
  events: BattleEvent[];
  outcome: 'win' | 'loss';
  durationTicks: number;
}

export interface BattleResult {
  outcome: 'win' | 'loss';
  durationTicks: number;
  log: BattleLog;
  xpGain: number;
  goldGain: number;
  drops: { itemId: string; quantity: number }[];
  hpAfter: number;
  spAfter: number;
}

// Food buff
export interface FoodBuff {
  itemId: string;
  hpRegenPerTenTicks: number;
  spRegenPerTenTicks: number;
  expiresAt: Date;
}

// Canonical status-effect catalog row from status_effects.json.
export interface StatusEffectDefinition {
  id: string;
  name: string;
  /** Dispel takes the buffs of a foe and the debuffs of an ally; without it the status stays. */
  polarity?: 'buff' | 'debuff';
  stackable: boolean;
  statusDurationTicks: number;
  maxStacks?: number;
  moveSpeedPenalty?: number;
  moveSpeedPenaltyPerStack?: number;
  /** Percent of Move Speed, or of Attack Speed, that each stack takes. */
  moveSpeedPercentPerStack?: number;
  attackSpeedPercentPerStack?: number;
  moveSpeedMultiplier?: number;
  /** Below 1 only: a slow. What a buff multiplies is on the status its item gives. */
  attackSpeedMultiplier?: number;
  castTimeReductionMultiplier?: number;
  attackSpeedPenalty?: number;
  attackSpeedPenaltyPerStack?: number;
  matkBonusPerStack?: number;
  damagePerStack?: number;
  damageIntervalTicks?: number;
  procChancePerRank?: number;
  damageType?: 'pure' | 'status' | 'physical' | 'magic' | 'magical';
  element?: string;
  burnDamage?: 'source_matk_div_5';
  reapplication?: 'refresh';
  /** While this status is active, these statuses cannot be applied to its owner. */
  blocksStatuses?: string[];
  /** No foe can choose its owner as a target; whoever was aiming at the owner loses it. */
  untargetable?: boolean;
  /** Gambit actions its owner cannot take ('attack', 'use_skill', 'use_item', 'flee'), or 'all': then it does not walk either. */
  blocksActions?: string[] | 'all';
  /** Its owner loses no HP, whatever the source. It can still be aimed at, and the blow is spent. */
  immuneToDamage?: boolean;
  /** No skill has any effect on its owner, from foe or friend. Basic attacks, and what already ran on it, still do. */
  skillImmune?: boolean;
  /** Magic damage does nothing to its owner, basic attacks and what is given back included. */
  immuneToMagic?: boolean;
  /** No status with the polarity `debuff` lands on its owner. */
  blocksDebuffs?: boolean;
  /** The `element` this status carries is that of its owner's weapon: basic attacks strike with it, in place of any other. */
  infusesWeapon?: boolean;
  /** Its owner's HP does not go below 1. */
  undying?: boolean;
  /** Nobody else can move its owner. */
  untouchableByPush?: boolean;
  /** Move Speed 0 in the fight: its owner takes no step and never gets away. It is no slow: the map does not read it. */
  rooted?: boolean;
  /** An area blow that hits the owner, or a `reveal` effect near it, ends the status. */
  revealable?: boolean;
  /** The owner walks away from its foes instead of towards them. */
  retreat?: boolean;
  /** Gone when its owner falls, so nobody who gets up again still has it. */
  endsOnKo?: boolean;
  /** Status its owner is left with when this one ends. */
  statusOnEnd?: string;
  /** A new one with more damage per tick takes the place of the one there, with its own full duration. */
  replacedByStronger?: boolean;
  /** Never two at once, and never a weaker one over a stronger: the number of the status instance that says which is which. An equal one starts it again only with `reapplication: 'refresh'`. */
  strongestBy?: string;
  /** What cannot happen to its owner: status ids, and the two ways of being moved ('push', 'pull'). */
  immuneTo?: string[];
  /** While it lasts, its owner may only aim attacks and skills for foes at whoever gave it (`byActorId`). */
  forcesTarget?: boolean;
  /** It carries who gave it (`byActorId`) and leaves the moment that one falls. */
  tiedToSource?: boolean;
  /** With `tiedToSource`: also the moment that one can no longer be chosen by its foes. */
  endsUnseen?: boolean;
  /** A share more of any damage its owner takes that is not pure (0.15: 15% more). A skill may give its own number by rank instead. */
  damageTakenBonus?: number;
  /** Added to the owner's Accuracy while the status lasts. */
  accuracyBonus?: number;
  /** The next basic attack that lands is a critical hit, and spends the status. */
  nextBasicAttackCrit?: boolean;
}

// Runtime status instance stored in a combat snapshot.
export interface StatusEffect {
  type: string;
  appliedAtTick: number;
  expiresAtTick: number;
  sourceSkillId?: string;
  /** The periodic hit due on the expiry tick still lands (skills with a fixed damagePerTick); absent: expiry wins. */
  hitsOnExpiry?: boolean;
  /** Resolved per-instance modifiers copied from the canonical status definition. */
  moveSpeedPenalty?: number;
  attackSpeedPenalty?: number;
  matkBonus?: number;
}

// Weapon Proficiency
export interface WeaponProficiency {
  characterId: string;
  weaponType: WeaponType;
  level: number;
  xp: number;
}

// XP Curves
export interface XpCurveEntry {
  level: number;
  xpToNext: number;
  cumulativeXp: number;
  estHoursAtThisLevel: number;
  estDaysAtThisLevel: number;
}

export type NpcCapabilityType = 'vendor' | 'dialogue' | 'storage' | 'cooking' | 'mailbox' | 'alchemy' | 'blacksmith' | 'refinement' | 'respec' | 'essence_split' | 'teleport';
export interface TownNpc { id: string; name: string; location: 'town'; types: NpcCapabilityType[]; greeting?: string; monologue?: string; locales?: Record<string, Record<string, string>>; essenceSplit?: { priceByTier: Record<string, number> }; /** Two-way trips between towns, one price. */ teleport?: { price: number; routes: Array<[string, string]> }; }
/** Where a Teleporter's stone takes someone standing in `mapId`. */
export function teleportDestinations(npc: Pick<TownNpc, 'teleport'> | null | undefined, mapId: string | null | undefined): string[] {
  return (npc?.teleport?.routes ?? []).flatMap(([a, b]) => a === mapId ? [b] : b === mapId ? [a] : []);
}
export interface VendorNpc extends TownNpc { types: ['vendor']; }
export interface DialogueNpc extends TownNpc { types: ['dialogue']; }

export type QuestStatus = 'active' | 'completed' | 'abandoned' | 'expired';
export type QuestObjectiveType = 'kill_monster' | 'npc_action' | 'deliver_items' | 'gathering_bonus' | 'monster_drop';
export type QuestProfession = 'gathering' | 'cooking' | 'alchemy' | 'blacksmith';
export interface QuestItemQuantity { itemId: string; quantity: number; }
export interface QuestObjectiveDefinition { id: string; type: QuestObjectiveType; quantity?: number; monsterIds?: string[]; mapIds?: string[]; npcId?: string; items?: QuestItemQuantity[]; itemId?: string; itemQuantity?: number; chancePercent?: number; containerItem?: string; }
export interface QuestRewardDefinition { gold?: number; characterXp?: number; items?: QuestItemQuantity[]; professionXp?: Array<{ profession: QuestProfession; amount: number }>; }
export interface QuestDefinition { id: string; title: string; description: string; giverNpcId: string; turnInNpcId: string; minLevel: number; requiresCompletedQuestIds: string[]; repeatable: boolean; allowReacceptAfterAbandon: boolean; timeLimitSeconds: number | null; offerDialogue: Array<{ npcText: string; buttonText: string; acceptsQuest?: boolean }>; objectives: QuestObjectiveDefinition[]; rewards: QuestRewardDefinition; }
export interface NpcDialogueChoice { id: string; text: string; nextNodeId?: string; }
export interface NpcDialogueNode { id: string; npcText: string; choices: NpcDialogueChoice[]; }
export interface NpcDialogueState { npcId: string; nodeId: string; npcText: string; choices: NpcDialogueChoice[]; }

export interface VendorStockItem { slotIndex: number; itemId: string; quantity: number | null; infiniteStock: boolean; buyPrice: number; item: Record<string, unknown>; }
export interface VendorQuote { vendorId: string; itemId: string; buyPrice: number | null; sellPrice: number | null; stackable: boolean; maxStack: number; }
export interface VendorTransactionResponse { itemId: string; quantity: number; unitPrice: number; goldSpent?: number; goldReceived?: number; }

export * from './group-battle';

/** Another player on my map, as the "Players in map" list shows them. */
export interface MapPlayer {
  characterId: string; name: string; level: number; weaponType: string | null; online: boolean;
  /** Null when playing alone. */
  partyId: string | null; partyLeaderId: string | null; partySize: number;
  /** Body and visible gear, only when asked for (the arena's passers); null without an appearance. */
  look?: MapPlayerLook | null;
}
export interface MapPlayerLook {
  sex: string | null; heightCm: number | null; appearance: CharacterAppearance; dominantHand: 'right' | 'left';
  equipment: VisibleEquipment; refinement: VisibleRefinement | null; essence: VisibleEssence | null; souls: number;
}
export interface MapPlayersView { mapId: string | null; players: MapPlayer[] }

/** An online player on the world map: the most there are of them per map is 50. */
export interface WorldPlayer {
  characterId: string; name: string; level: number; partyId: string | null;
  /** Enough for a face. */
  look: { sex: string | null; heightCm: number | null; appearance: CharacterAppearance; dominantHand: 'right' | 'left' } | null;
}
/** `total` counts everybody, also those online past the 50; `offline` are only a number. */
export interface WorldMapPlayers { mapId: string; total: number; offline: number; online: WorldPlayer[] }
export interface WorldPlayersView { maps: WorldMapPlayers[] }
