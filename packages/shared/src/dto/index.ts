import { Attribute } from '../types';
import type { GrantedSkill } from '../essences';
import type { AppearanceInput, CharacterAppearance, HeightBand, Sex } from '../appearance';

// Auth DTOs
export class RegisterDto {
  email!: string;
  password!: string;
}

export class LoginDto {
  identifier!: string;
  password!: string;
}

export class AuthTokenDto {
  accessToken!: string;
  refreshToken!: string;
  expiresIn!: number;
}

export class ForgotPasswordDto {
  email!: string;
}

export class ResetPasswordDto {
  token!: string;
  newPassword!: string;
}

// Character DTOs
export class CreateCharacterDto implements AppearanceInput {
  name!: string;
  dominantHand!: 'right' | 'left';
  sex!: Sex;
  heightCm!: number;
  appearance!: CharacterAppearance;
}

/** One-time appearance save for a character created before the 3D creator existed. */
export class SetCharacterAppearanceDto implements AppearanceInput {
  sex!: Sex;
  heightCm!: number;
  appearance!: CharacterAppearance;
}

export class SpendAttributePointsDto {
  attributes!: Partial<Record<Attribute, number>>;
}

export class SetAutoFeedDto {
  enabled!: boolean;
}

export class CharacterDto {
  id!: string;
  userId!: string;
  name!: string;
  dominantHand!: 'right' | 'left';
  /** Null on all four until the character has been through the 3D creator. */
  sex!: Sex | null;
  height!: HeightBand | null;
  heightCm!: number | null;
  appearance!: CharacterAppearance | null;
  knownItemIds!: string[];
  level!: number;
  xp!: number;
  xpToNext!: number;
  unspentAttributePoints!: number;
  str!: number;
  agi!: number;
  dex!: number;
  vit!: number;
  int!: number;
  luk!: number;
  attributeBonuses!: Record<string, number>;
  gold!: number;
  soulTokens!: number;
  inventoryCapacity!: number;
  warehouseCapacity!: number;
  gambitPageCapacity!: number;
  ownedEmblems!: string[];
  selectedEmblem!: string | null;
  hpCurrent!: number;
  spCurrent!: number;
  maxHp!: number;
  maxSp!: number;
  attack!: number;
  magicAttack!: number;
  defense!: number;
  elementalAffinity!: string;
  elementalResistances!: Record<string, number>;
  /** Skills from the worn essences (Mastery "Others"); the actives go on Gambit lines. */
  grantedSkills!: GrantedSkill[];
  attackSpeed!: number;
  castTimeReduction!: number;
  /** Magic damage reduction in percent (equipment, 0–100). */
  mdefPercent!: number;
  evasion!: number;
  accuracy!: number;
  attributeAccuracyModifiers?: { accuracyModifier: number; accuracyMultiplier: number };
  hpRegenPerTenTicks!: number;
  spRegenPerTenTicks!: number;
  criticalChance!: number;
  hungry!: boolean;
  foodBuffExpiresAt?: Date;
  diet!: Array<{ itemId: string; consumedAt: string; digestUntil: string; dietLevel: number }>;
  dietLevels!: Record<string, { level: number; lastDigestUntil: string }>;
  autoFeed!: boolean;
  currentMapId!: string;
  savedTownMapId!: string | null;
  lastGrindStance!: 'hunting' | 'gathering';
  travelIntent?: any | null;
  gatheringLevel!: number;
  gatheringXp!: number;
  cookingLevel!: number;
  cookingXp!: number;
  cookingSession?: any | null;
  alchemyLevel!: number;
  alchemyXp!: number;
  blacksmithLevel!: number;
  blacksmithXp!: number;
  craftingSession?: any | null;
  moveSpeed!: number;
  gatheringCycle!: any;
  encounterCycle!: any;
  fleeAttemptIndex!: number;
  fleeNextAttemptAt?: Date | null;
  pendingMapTransition?: { destinationMapId: string; reason: 'town_request' | 'map_request'; requestedAt?: string } | null;
  discoveredMapIds!: string[];
  status!: string;
  activeGambitPageId?: string;
  lastSeenAt!: Date;
  /** Public persistent status durations and effective cooldown lengths for the HUD. */
  statusEffects?: Array<{type?:string;id?:string;expiresAt?:string;stacks?:number}>;
  cooldownDurations?: Record<string, number>;
  /** Absolute cooldown deadlines keyed by item category or skill ID. */
  consumableCooldowns!: Record<string, string>;
  createdAt!: Date;
  updatedAt!: Date;
  stateVersion!: number;
}

// Gambit DTOs
export class UpdateGambitPageDto {
  title?: string;
  lines!: any[];
}

export class GambitPageDto {
  id!: string;
  characterId!: string;
  slotIndex!: number;
  title?: string;
  lines!: any[];
}

// Equipment DTOs
export class EquipItemDto {
  slot!: string;
  itemId!: string;
}

export class UnequipItemDto {
  slot!: string;
}

// Map & Battle DTOs
export class EnterMapDto {
  mapId!: string;
}

export class BattleQueueEntryDto {
  id!: string;
  sequenceIndex!: number;
  mapId!: string;
  monsterId!: string;
  startAt!: Date;
  endAt!: Date;
  outcome!: string;
}

// Market DTOs
export class PlaceMarketOrderDto {
  type!: 'sell' | 'buy';
  itemId!: string;
  quantity!: number;
  pricePerUnit!: number;
}

export class MarketOrderDto {
  id!: string;
  characterId!: string;
  type!: string;
  itemId!: string;
  quantity!: number;
  pricePerUnit!: number;
  status!: string;
  createdAt!: Date;
  expiresAt!: Date;
}

// Mail DTOs
export class MailMessageDto {
  id!: string;
  recipientCharacterId!: string;
  itemId?: string;
  quantity?: number;
  subject!: string;
  createdAt!: Date;
  expiresAt!: Date;
  collected!: boolean;
}

// Chat DTOs
export class SendChatMessageDto {
  channel!: 'global' | 'town';
  message!: string;
}

export class ChatMessageDto {
  characterId!: string;
  characterName!: string;
  channel!: string;
  message!: string;
  timestamp!: Date;
}
