import { actionSkillDefinition } from './action-skill';
export { actionSkillDefinition } from './action-skill';
import { elementalMultiplier, normalizeElement, basicAttackElementMultiplier, type BasicAttackElement } from '../elements';
import { burnStatusPayload, periodicDamageAmount, periodicDamageProfile } from './elemental-status';
import { Mulberry32 } from './prng';
import type { StatusEffectDefinition } from '../types';
import type { EssenceLoadout } from '../essences';
import { secondsToBattleTicks } from './time';
import { statusSpeedMultiplier } from '../world-activity';
import { magicDamageMultiplier, magicDamageTaken } from './magic-defense';

export {
  Mulberry32,
  mulberry32Seed,
  rngForIndex,
} from './prng';
export * from './rewards';
export * from './mastery-rewards';
export * from './persistent-status';
export * from './time';
export * from './raid-name';
export * from './legacy-gambit';

/** Effective food regeneration value: Diet level adds +1 per level. */
export function effectiveFoodStatValue(catalogValue: number, dietLevel: number): number {
  const value = Number(catalogValue ?? 0);
  const level = Math.max(0, Math.min(3, Number(dietLevel ?? 0)));
  return value + level;
}

/** Normalize a catalog cast duration and apply DEX-derived Cast Time Reduction. */
export function effectiveSkillCastTicks(baseCastTicks: unknown, castTimeReduction: number): number {
  const providedBase = baseCastTicks === undefined || baseCastTicks === null ? 4 : Number(baseCastTicks);
  const normalizedBase = Number.isFinite(providedBase) ? Math.max(0, Math.floor(providedBase)) : 4;
  const ctr = Number.isFinite(Number(castTimeReduction)) ? Number(castTimeReduction) : 0;
  return Math.max(0, Math.ceil(normalizedBase - ctr / 100));
}

/**
 * A combatant snapshot as seen by the gambit evaluator.
 * Kept structural (any) on purpose: the API builds it, the engine only reads it.
 */
export interface CombatantSnapshot {
  level: number;
  hp: number;
  sp: number;
  maxHp: number;
  maxSp: number;
  atk: number;
  matk: number;
  def: number;
  /** Absolute Magic Defense (magic-defense.ts). */
  mdef?: number;
  /** Only in snapshots saved before `mdef`: a percentage. */
  mdefPercent?: number;
  accuracy: number;
  /** Only with a weapon that multiplies the Accuracy (a Bow): what it multiplied, and by how much. */
  accuracyBeforeWeaponPenalty?: number;
  accuracyMultiplier?: number;
  evasion: number;
  critChance: number;
  hpRegenPerTenTicks: number;
  spRegenPerTenTicks: number;
  /** Raw attributes retained for attribute-driven secondary mechanics. */
  agi: number;
  dex: number;
  luk?: number;
  equippedWeaponTypes?: string[];
  /** Derived Attack Speed rating (0..800 effective range); applies only to basic attacks. */
  attackSpeed?: number;
  castTimeReduction?: number;
  /** Skills currently usable (unlocked + weapon equipped) - SPEC §9.1 */
  skills?: Record<string, any>;
  /** Frozen slot/category metadata used only for transactional Mastery rewards. */
  masteryEquipment?: Array<{ slot: 'mainHand' | 'offHand'; category: string; twoHanded: boolean }>;
  /** Skill defs, needed for spCost/baseCastTicks/cooldownTicks - SPEC §9 */
  skillDefs?: Record<string, any>;
  statusEffects?: any[];
  /** Remaining ticks on the active food buff. 0/undefined = hungry. */
  foodBuffTicksRemaining?: number;
  foodBuffItemId?: string;
  foodBuffHpRegenPerTenTicks?: number;
  foodBuffSpRegenPerTenTicks?: number;
  /** Every independently digesting food contributes its regen until its own expiry. */
  foodBuffs?: Array<{ itemId: string; hpRegenPerTenTicks: number; spRegenPerTenTicks: number; remainingTicks: number }>;
  /** Remaining digestion ticks per food item; prevents repeat consumption while digesting. */
  foodDigestRemainingTicksByItem?: Record<string, number>;
  /** Persisted Diet level per food; absent means the food has never been consumed. */
  dietLevelByFood?: Record<string, number>;
  /** Ticks left per skill or item cooldown key. */
  cooldowns?: Record<string, number>;
  /**
   * Ticks left while a previously triggered action of that gauge is still
   * resolving (SPEC §7.2 baseCastTicks). Locks are per-gauge: a 2-tick melee
   * swing must not stop the cast gauge from ever firing a potion, otherwise
   * `use_item` gambits are structurally unreachable in a real fight.
   */
  attackLockTicks?: number;
  castLockTicks?: number;
  elementalRulesVersion?: 0 | 1;
  element?: string | null;
  basicAttackElement?: string;
  basicAttackElements?: BasicAttackElement[];
  passiveSkills?: string[];
  /** What the worn essences do in a fight, already resolved. Absent: none worn. */
  essence?: EssenceLoadout;
  characterName?: string;
  /** Distinguishes player-only rules such as Disarm from monster behavior. */
  isPlayerCharacter?: boolean;
  combatStyle?: 'melee' | 'ranged';
  position?: number;
  characterId?: string;
  targetId?: string;
  partyLeaderId?: string;
  partyLeaderTargetId?: string;
  elementalDamageTakenMultiplier?: Record<string, number>;
  elementalResistances?: string[];
  basicAttackDamageType?: 'melee' | 'ranged' | 'magic';
  basicAttackRange?: number;
  moveSpeedBase?: number;
  moveSpeed?: number;
  movementGauge?: number;
  movementIntent?: boolean;
  movementIntentRange?: number;
  canMove?: boolean;
}

export type GambitGaugeType = 'attack' | 'cast';

/**
 * Gambit Evaluator - Evaluates gambit conditions and actions
 * Pure function for deterministic automation (SPEC §7.3, §8)
 */
export class GambitEvaluator {
  /** Merge canonical nested params and older inline Gambit payloads. */
  private static readParams(node: any): Record<string, any> {
    if (!node) return {};
    const { id, params, ...rest } = node;
    return { ...rest, ...(params ?? {}) };
  }

  /**
   * Evaluate a single condition (SPEC §8.3)
   */
  static evaluateCondition(
    condition: any,
    self: CombatantSnapshot,
    foe: CombatantSnapshot,
    inventory: Record<string, number> = {},
  ): boolean {
    // monsters.json writes { type, value }; gambit_catalog.json writes { id, ... }
    const id = condition?.id ?? condition?.type;
    const params = GambitEvaluator.readParams(condition);

    const scope = String(id).startsWith('self_') || String(id).startsWith('ally_') ? 'self' : 'foe';
    const subject = scope === 'self' ? self : foe;
    const suffix = String(id).replace(/^(self|ally|foe)_/, '');
    const hasStatus = (unit: CombatantSnapshot, status: string) => status.toLowerCase() === 'ko'
      ? unit.hp <= 0
      : (unit.statusEffects ?? []).some((s: any) => String(s.type ?? s.id ?? '').toLowerCase() === status.toLowerCase());

    if (suffix === 'has_status') return hasStatus(subject, String(params.status ?? ''));
    if (suffix === 'missing_status') return !hasStatus(subject, String(params.status ?? ''));
    if (suffix === 'hp' || suffix === 'sp') {
      const current = Number(suffix === 'hp' ? subject.hp : subject.sp);
      const maximum = Number(suffix === 'hp' ? subject.maxHp : subject.maxSp);
      const threshold = Number(params.value);
      if (!Number.isFinite(current) || !Number.isFinite(threshold)) return false;
      const observed = params.unit === 'percent' ? (maximum > 0 ? current / maximum * 100 : NaN) : current;
      if (!Number.isFinite(observed)) return false;
      return params.comparator === 'lt' ? observed < threshold : params.comparator === 'gt' ? observed > threshold : false;
    }

    switch (id) {
      case 'always': return true;
      case 'upon_death': return self.hp <= 0; // legacy saved Gambit migration
      case 'foe_element_weak': {
        if(foe.elementalRulesVersion===0)return Number(foe.elementalDamageTakenMultiplier?.[String(params.element)])>1;
        return elementalMultiplier(params.element, foe.element) > 1;
      }
      case 'foe_in_range': {
        const selfPosition = Number(self.position);
        const foePosition = Number(foe.position);
        const requestedRange = Number(params.value);
        if (![selfPosition, foePosition, requestedRange].every(Number.isFinite)) return false;
        const emptySpacesBetween = Math.max(0, Math.abs(selfPosition - foePosition) - 1);
        return emptySpacesBetween === requestedRange;
      }
      case 'ally_targeted_by_foe': return foe.targetId === self.characterId || !foe.targetId;
      case 'ally_targeted_by_ally': return false;
      case 'ally_lowest_hp': case 'ally_lowest_def': case 'ally_lowest_mdef': return true;
      case 'foe_targeting_self': return foe.targetId ? foe.targetId === self.characterId : true;
      case 'foe_targeting_leader': return foe.partyLeaderId ? foe.targetId === foe.partyLeaderId : (foe.targetId ? foe.targetId === self.characterId : true);
      case 'foe_party_leader_target': return foe.partyLeaderTargetId ? foe.partyLeaderTargetId === foe.characterId : true;
      case 'foe_not_targeted_by_ally': return true;
      case 'foe_highest_hp': case 'foe_lowest_hp': case 'foe_highest_mp': case 'foe_lowest_mp':
      case 'foe_highest_matk': case 'foe_lowest_matk': case 'foe_highest_defense': case 'foe_highest_mdef':
      case 'foe_highest_max_hp': case 'foe_lowest_max_hp': case 'foe_highest_max_mp': case 'foe_lowest_max_mp':
      case 'foe_highest_speed': case 'foe_lowest_speed': case 'foe_furthest': case 'foe_nearest': return true;
      // Previous condition/action catalogue entries are deliberately retired.
      default: return false;
    }
  }

  /** Evaluate the single condition configured on a gambit line. */
  static evaluateConditions(
    conditions: any[],
    self: CombatantSnapshot,
    foe: CombatantSnapshot,
    inventory: Record<string, number> = {},
  ): boolean {
    if (!conditions || conditions.length === 0) return true;
    return GambitEvaluator.evaluateCondition(conditions[0], self, foe, inventory);
  }

  /**
   * Is the action currently legal? (SPEC §7.3 step 3)
   * A condition-true but illegal line is SKIPPED, not blocking (§7.3 step 4).
   */
  static isActionLegal(
    action: any,
    self: CombatantSnapshot,
    inventory: Record<string, number> = {},
    itemDefinitions: Record<string, any> = {},
  ): boolean {
    const id = action?.id;
    const params = GambitEvaluator.readParams(action);
    const cooldowns = self.cooldowns ?? {};

    switch (id) {
      case 'attack':
        return self.hp > 0 && self.maxHp > 0
          && !((self.statusEffects ?? []).some((status: any) => ['disarm', 'disarmed'].includes(String(status.type ?? status.id ?? '').toLowerCase())));

      case 'use_skill': {
        const skillId = params.skillId;
        // Silence prevents casting; Gambit skips this line and can fall through to a legal fallback.
        if ((self.statusEffects ?? []).some((status: any) => ['silence', 'silenced'].includes(String(status.type ?? status.id ?? '').toLowerCase()))) return false;
        // unlocked for the equipped weapon (SPEC §9.1)
        if (!skillId || !self.skills?.[skillId]) return false;
        // off cooldown
        if ((cooldowns[`skill:${skillId}`] ?? 0) > 0) return false;
        // enough SP
        const definition = actionSkillDefinition(self, action);
        if (!definition && params.skillRank !== undefined) return false;
        const spCost = Number(definition?.spCost ?? 0);
        if (self.sp < spCost) return false;
        const need = definition?.effect?.requiresItemId;
        if (need && !((inventory[need] ?? 0) > 0)) return false;
        // A weapon still poisoned is not poisoned again: the item would be spent for nothing.
        if (definition?.effect?.type === 'weapon_poison' && (self.statusEffects ?? []).some((status: any) => (status.type ?? status.id) === definition.effect.applyStatus)) return false;
        return true;
      }

      case 'use_item': {
        const itemId = params.itemId;
        const definition = itemDefinitions[itemId];
        if (definition?.type !== 'consumable') return false;
        if (!itemId) return false;
        if (definition.effect?.type === 'revive_full_cleanse' && self.hp > 0) return false;
        if ((inventory[itemId] ?? 0) <= 0) return false;
        if ((self.foodDigestRemainingTicksByItem?.[itemId] ?? 0) > 0) return false;
        const effectType = String(definition.effect?.type ?? '');
        const potion = definition.alchemyCategory === 'potions' || ['heal_hp', 'heal_sp', 'heal_hp_sp'].includes(effectType);
        // An explicit category wins, as in `consumableCooldownKey`: Deadly Poison applies a status and is a Super Tonic.
        const tonic = definition.alchemyCategory === 'tonics' || (!definition.alchemyCategory && effectType === 'apply_status');
        const superTonic = definition.alchemyCategory === 'super_tonics' || effectType === 'revive_full_cleanse' || effectType === 'revive_ally';
        if (superTonic && (cooldowns['item:super_tonic'] ?? 0) > 0) return false;
        if (potion && (cooldowns['item:potion'] ?? 0) > 0) return false;
        if (tonic && (cooldowns['item:tonic'] ?? 0) > 0) return false;
        if ((cooldowns[`item:${itemId}`] ?? 0) > 0) return false;
        return true;
      }

      case 'flee':
        return self.hp > 0;

      default:
        return false;
    }
  }

  /**
   * Actions reachable from each gauge fire (SPEC §7.3 step 1):
   * an Attack-gauge fire can only trigger `attack`; a Cast-gauge fire can
   * trigger `use_skill` or `use_item`.
   */
  private static readonly GAUGE_ACTIONS: Record<GambitGaugeType, string[]> = {
    attack: ['attack'],
    cast: ['use_skill', 'use_item'],
  };

  /**
   * Normalize the two gambit shapes present in this codebase into the canonical
   * one the evaluator understands:
   *  - character pages:  { lines: [{ priority, conditions: [condition], action: { id, ... } }] }
   *  - monsters.json:    [{ priority, condition: { type, value }, action: { type, ... } }]
   */
  static normalizeGambitPage(raw: any): { lines: any[] } {
    const lines = Array.isArray(raw) ? raw : Array.isArray(raw?.lines) ? raw.lines : [];

    return {
      lines: lines.map((line: any, index: number) => {
        const conditions = Array.isArray(line?.conditions)
          ? line.conditions
          : line?.condition
            ? [line.condition]
            : [];

        const action = line?.action ?? {};
        const actionId = action.id ?? action.type;

        return {
          ...(typeof line?.id === 'string' ? { id: line.id } : {}),
          priority: line?.priority ?? index + 1,
          conditions: conditions.map((c: any) => ({ ...c, id: c?.id ?? c?.type })),
          action: { ...action, id: actionId },
        };
      }),
    };
  }

  /**
   * Walk the active page top to bottom and return the first line that is both
   * condition-true AND legal for this gauge (SPEC §7.3). Returns null when the
   * combatant has nothing legal to do on this fire (it then idles).
   */
  static evaluateGambitPage(
    gambitPage: any,
    gaugeType: GambitGaugeType,
    self: CombatantSnapshot,
    foe: CombatantSnapshot,
    inventory: Record<string, number> = {},
    itemDefinitions: Record<string, any> = {},
  ): { action: any; line: any } | null {
    const lines = Array.isArray(gambitPage?.lines) ? gambitPage.lines : [];
    if (lines.length === 0) return null;

    const allowedActions = GambitEvaluator.GAUGE_ACTIONS[gaugeType] ?? [];

    // "top to bottom" == ascending priority
    const ordered = [...lines].sort(
      (a: any, b: any) => (a?.priority ?? 999) - (b?.priority ?? 999),
    );

    for (const line of ordered) {
      const action = line?.action;
      if (!action?.id || !allowedActions.includes(action.id)) continue;

      if (action.id === 'use_skill') {
        const skillId = GambitEvaluator.readParams(action).skillId;
        const target = self.skillDefs?.[skillId]?.target;
        const conditionId = String(line.conditions?.[0]?.id ?? '');
        const scope = conditionId.startsWith('foe_') ? 'foe' : conditionId.startsWith('ally_') ? 'ally' : 'self';
        const skillTarget = target;
        if (skillTarget && conditionId !== 'always' && skillTarget !== scope) continue;
      }
      const conditionsMet = GambitEvaluator.evaluateConditions(
        line.conditions,
        self,
        foe,
        inventory,
      );
      if (!conditionsMet) continue;

      // condition-true but illegal -> skip entirely, does not block (§7.3 step 4)
      if (!GambitEvaluator.isActionLegal(action, self, inventory, itemDefinitions)) continue;

      return { action, line };
    }

    return null;
  }
}

/**
 * Battle Engine - Pure deterministic combat simulator (SPEC §7)
 */
export class BattleEngine {
  static readonly BASE_CAST_TICKS = 16;
  static readonly BASIC_ATTACK_LOCK_TICKS = 2;
  static readonly POTION_COOLDOWN = 10;
  static readonly CRIT_MULTIPLIER = 1.5;
  static readonly MIN_ATTACK_GAUGE = 2;
  static readonly MIN_CAST_GAUGE = 6;
  static readonly MIN_ATTACK_DURATION_TICKS = 0;
  static readonly MAX_ATTACK_DURATION_TICKS = 16;
  static readonly MAX_ATTACK_SPEED = 800;
  static readonly DEFAULT_MONSTER_CAST_TICKS = 12;
  static readonly PHYSICAL_DEF_EFFECTIVENESS = 1.10;
  static readonly DEF_FLAT_REDUCTION_PER_POINT = 0.425;
  static readonly DEF_RELATIVE_SCALE = 250;
  static readonly MIN_PHYSICAL_DAMAGE_MULTIPLIER = 0.01;

  /** What points of AGI (Attack Speed, Evasion) and DEX (cast time, Accuracy) are worth: here, and for a status that gives some in a fight. */
  static readonly FROM_POINTS = {
    attackSpeed: (agi: number): number => Math.floor(agi * 2),
    castTimeReduction: (dex: number): number => Math.floor(dex * 2),
    evasion: (agi: number): number => Math.floor(agi / 3),
    accuracy: (dex: number): number => Math.floor(dex / 3),
  };

  /**
   * Calculate derived stats from base attributes and equipment (SPEC §5)
   */
  static calculateDerivedStats(level: number, attributes: Record<string, number>, equipment: any) {
    const str = Number(attributes['str'] ?? 5);
    const agi = Number(attributes['agi'] ?? 5);
    const dex = Number(attributes['dex'] ?? 5);
    const vit = Number(attributes['vit'] ?? 5);
    const int = Number(attributes['int'] ?? 5);
    const luk = Number(attributes['luk'] ?? 5);
    const characterLevel = Math.max(1, Math.floor(Number(level) || 1));
    const levelsAboveStart = characterLevel - 1;
    const maxHp = Math.floor(50 + vit * 18 + levelsAboveStart * 5 + Number(equipment?.maxHp ?? 0));
    const maxSp = Math.floor(20 + int * 8 + levelsAboveStart * 2 + Number(equipment?.maxSp ?? 0));
    const atk = Math.floor(str * 2 + Number(equipment?.weaponFixedAtk ?? 0));
    const matk = Math.floor(int * 2 + Number(equipment?.weaponFixedMatk ?? 0));
    const def = Math.floor(Number(equipment?.def ?? 0));
    const mdef = Math.max(0, Math.floor(Number(equipment?.mdef ?? 0)));
    const attackSpeed = 100 + BattleEngine.FROM_POINTS.attackSpeed(agi) + Number(equipment?.attackSpeedModifier ?? 0);
    const castTimeReduction = BattleEngine.FROM_POINTS.castTimeReduction(dex) + Number(equipment?.castTimeReductionModifier ?? 0);
    // Canonical Precision/Evasion scale (SPEC §5.2): starting DEX/AGI 5 => 80/100.
    const evasion = 99 + BattleEngine.FROM_POINTS.evasion(agi) + Number(equipment?.evasionModifier ?? 0);
    const accuracyBeforeWeaponPenalty = 79 + BattleEngine.FROM_POINTS.accuracy(dex) + Number(equipment?.accuracyModifier ?? 0);
    const accuracyMultiplier = Math.max(0, Number(equipment?.accuracyMultiplier ?? 1));
    const accuracy = Math.floor(accuracyBeforeWeaponPenalty * accuracyMultiplier);
    const hpRegenPerTenTicks = 1 + Math.floor(vit / 20);
    const spRegenPerTenTicks = 1 + Math.floor(int / 20);
    const critChance = 1 + Math.floor(luk * 0.3 * 10) / 10 + Number(equipment?.criticalChanceModifier ?? 0);
    return { maxHp, maxSp, atk, matk, def, mdef, accuracy, evasion, critChance,
      attackSpeed, castTimeReduction, hpRegenPerTenTicks, spRegenPerTenTicks, agi, dex, luk, level: characterLevel,
      // What it takes to work the Accuracy out again when a status gives DEX in the fight.
      ...(accuracyMultiplier !== 1 ? { accuracyBeforeWeaponPenalty, accuracyMultiplier } : {}) };
  }

  /**
   * Build the snapshot of a monster straight from monsters.json.
   * The monster's own hp/atk/def/accuracy/evasion/critChance/atkSpeedTicks are
   * the source of truth - they are NOT re-derived from generic attributes.
   */
  static buildMonsterSnapshot(monsterDefinition: any): CombatantSnapshot {
    const level = Number(monsterDefinition?.level ?? 1);
    return {
      level,
      hp: Number(monsterDefinition?.hp ?? 1),
      sp: Number(monsterDefinition?.maxSp ?? (['Venom Viper', 'Wailing Wraith'].includes(String(monsterDefinition?.name ?? '')) ? 80 : 60)),
      maxHp: Number(monsterDefinition?.hp ?? 1),
      maxSp: Number(monsterDefinition?.maxSp ?? (['Venom Viper', 'Wailing Wraith'].includes(String(monsterDefinition?.name ?? '')) ? 80 : 60)),
      atk: Number(monsterDefinition?.atk ?? 1),
      matk: Number(monsterDefinition?.matk ?? 1),
      def: Number(monsterDefinition?.def ?? 0),
      // A definition frozen before the absolute scale keeps its percentage.
      ...(monsterDefinition?.mdef === undefined && monsterDefinition?.mdefPercent !== undefined
        ? { mdefPercent: Number(monsterDefinition.mdefPercent) } : { mdef: Number(monsterDefinition?.mdef ?? 0) }),
      accuracy: Number(monsterDefinition?.accuracy ?? 50),
      evasion: Number(monsterDefinition?.evasion ?? 0),
      critChance: Number(monsterDefinition?.critChance ?? 1),
      hpRegenPerTenTicks: 0,
      spRegenPerTenTicks: Number(monsterDefinition?.spRegenPerTenTicks ?? 2),
      agi: Number(monsterDefinition?.agi ?? 0),
      dex: Number(monsterDefinition?.dex ?? 0),
      statusEffects: [...(monsterDefinition?.statusEffects ?? [])],
      element: normalizeElement(monsterDefinition?.element),
      passiveSkills: [...(monsterDefinition?.passiveSkills ?? [])],
      elementalDamageTakenMultiplier: monsterDefinition?.elementalDamageTakenMultiplier ?? {},
      elementalResistances: monsterDefinition?.elementalResistances ?? [],
      combatStyle: monsterDefinition?.combatStyle === 'ranged' ? 'ranged' : 'melee',
      basicAttackDamageType: monsterDefinition?.basicAttackDamageType ?? 'melee',
      basicAttackRange: Number(monsterDefinition?.basicAttackRange ?? 0),
      // monsters.json stores the final, hard-coded species+level Move Speed.
      // Keep the formula only as a compatibility fallback for synthetic/legacy test definitions.
      moveSpeedBase: Number(monsterDefinition?.moveSpd ?? (Number(monsterDefinition?.moveSpeedBase ?? 50) + level - 1)),
      moveSpeed: Number(monsterDefinition?.moveSpd ?? (Number(monsterDefinition?.moveSpeedBase ?? 50) + level - 1)),
      canMove: monsterDefinition?.canMove !== false,
    };
  }

  /**
   * Hybrid physical mitigation: DEF subtracts a flat component and also scales
   * with incoming damage through diminishing-return percentage mitigation.
   * Effective DEF is increased by 10% for both components.
   * Keep at least 1% of the raw hit so armor cannot fully negate physical hits.
   */
  static calculatePhysicalDamage(rawDamage: number, def: number): number {
    const raw = Math.max(0, Number(rawDamage) || 0);
    const armor = Math.max(0, Number(def) || 0) * BattleEngine.PHYSICAL_DEF_EFFECTIVENESS;
    const flatReduction = armor * BattleEngine.DEF_FLAT_REDUCTION_PER_POINT;
    const relativeReduction = raw * armor / (armor + BattleEngine.DEF_RELATIVE_SCALE);
    return Math.max(raw * BattleEngine.MIN_PHYSICAL_DAMAGE_MULTIPLIER, raw - flatReduction - relativeReduction);
  }

  /** Magic damage after mitigation by an absolute MDEF. In a fight, `magicDamageTaken` reads the whole unit. */
  static calculateMagicDamage(rawDamage: number, mdef: number): number {
    return rawDamage * magicDamageMultiplier(mdef);
  }

  /**
   * Apply the requested small variance to an already-final direct-damage value.
   * The roll is intentionally seeded and belongs after mitigation/multipliers,
   * but before the existing integer rounding and minimum-damage rule.
   * DOT ticks must not call this helper.
   */
  static applyDirectDamageVariance(finalDamage: number, rng: Mulberry32): number {
    const multiplier = 0.99 + rng.next() * 0.02;
    return finalDamage * multiplier;
  }

  /**
   * Calculate hit chance given accuracy and evasion
   */
  static calculateHitChance(accuracy: number, evasion: number): number {
    return Math.max(5, Math.min(95, 100 + accuracy - evasion));
  }

  /**
   * Attack preparation in 500 ms ticks. The 1-second resolving lock is separate
   * and is never accelerated by Attack Speed or temporary multipliers.
   * Fractional preparation remains in the gauge as continuous progress.
   */
  static attackDurationTicks(attackSpeed: number): number {
    const rawSpeed = Number(attackSpeed ?? 0);
    const effectiveSpeed = Number.isFinite(rawSpeed)
      ? Math.max(0, Math.min(BattleEngine.MAX_ATTACK_SPEED, rawSpeed))
      : 0;
    return 16 * (BattleEngine.MAX_ATTACK_SPEED - effectiveSpeed) / BattleEngine.MAX_ATTACK_SPEED;
  }

  /** Attack Speed left by a status that takes a percentage of it (`left`: 0.9 with one Freeze). What is above the cap never hides the slow. */
  static slowedAttackSpeed(attackSpeed: number, left: number): number {
    return left >= 1 ? attackSpeed : Math.max(0, Math.min(BattleEngine.MAX_ATTACK_SPEED, attackSpeed)) * left;
  }

  /** The same slow for a monster, which has an interval and no rating: the rating with that preparation loses the percentage. */
  static slowedAttackInterval(intervalTicks: number, left: number): number {
    if (left >= 1) return intervalTicks;
    const rating = Math.max(0, Math.min(BattleEngine.MAX_ATTACK_SPEED, BattleEngine.MAX_ATTACK_SPEED * (1 - intervalTicks / 16)));
    return intervalTicks + 16 * rating * (1 - left) / BattleEngine.MAX_ATTACK_SPEED;
  }

  /**
   * SPEC §7.2: castGaugeThreshold = 16 - 2 * floor(DEX * 0.05), min 6
   */
  static castGaugeThreshold(dex: number): number {
    return Math.max(
      BattleEngine.MIN_CAST_GAUGE,
      BattleEngine.BASE_CAST_TICKS - 2 * Math.floor(dex * 0.05),
    );
  }

  /**
   * Cooldown bookkeeping - all decrements happen once per tick (SPEC §7.2)
   */
  private static tickCooldowns(cooldowns: Record<string, number>): void {
    for (const key of Object.keys(cooldowns)) {
      cooldowns[key] -= 1;
      if (cooldowns[key] <= 0) delete cooldowns[key];
    }
  }

  /**
   * Simulate a single battle - pure, deterministic, no Date.now()/Math.random()
   * (SPEC §7). Every gauge fire for BOTH combatants goes through
   * GambitEvaluator.evaluateGambitPage(); nothing is hardcoded.
   *
   * @param characterSnapshot combatant state carried in from the previous battle
   * @param monsterDefinition raw monster row from monsters.json
   * @param gambitPage the character's ACTIVE GambitPage row
   * @param seed deterministic seed
   * @param options.inventory live item counts, mutated to reflect consumption
   * @param options.weaponBaseAttackTicks legacy catalog metadata, retained for compatibility
   */
  static simulateBattle(
    characterSnapshot: CombatantSnapshot,
    monsterDefinition: any,
    gambitPage: any,
    seed: string,
    options: {
      balanceRulesVersion?: 0 | 1;
      inventory?: Record<string, number>;
      /** Legacy catalog metadata. Character attack intervals now use the universal Attack Speed scale. */
      weaponBaseAttackTicks?: number;
      itemDefinitions?: Record<string, any>;
      monsterSkillDefs?: Record<string, any>;
      statusEffectDefs?: Record<string, Partial<StatusEffectDefinition>>;
      /** Absolute character timeline tick at which this battle starts. */
      regenTickOffset?: number;
      /** Stop after the complete effects of this zero-based combat tick for deterministic FLEE checkpoints. */
      stopAfterTick?: number;
    } = {},
  ): {
    outcome: 'win' | 'loss';
    durationTicks: number;
    log: any;
    hpAfter: number;
    spAfter: number;
    inventoryAfter: Record<string, number>;
    itemsConsumed: Array<{ itemId: string; quantity: number }>;
    foodBuffAfter?: { itemId: string; hpRegenPerTenTicks: number; spRegenPerTenTicks: number; remainingTicks: number };
    foodBuffsAfter: Array<{ itemId: string; hpRegenPerTenTicks: number; spRegenPerTenTicks: number; remainingTicks: number }>;
    foodDigestRemainingTicksByItem: Record<string, number>;
    statusEffectsAfter: any[];
    cooldownsAfter: Record<string, number>;
    checkpoint?: { tick: number; hp: number; sp: number; monsterHp: number; monsterSp: number; statusEffects: any[]; monsterStatusEffects: any[];
 /** Every monster of a V2 encounter, main monster first (a raid has two). */
 foes?: Array<{ actorId: string; monsterId: string | null; hp: number; statusEffects: any[] }>; cooldowns: Record<string, number>; foodBuffs: any[]; foodDigestRemainingTicksByItem: Record<string, number>; inventoryAfter: Record<string, number>; battleEnded: boolean };
  } {
    const elementalRules = characterSnapshot.elementalRulesVersion !== 0;
    const rng = new Mulberry32(seed);
    const inventory: Record<string, number> = { ...(options.inventory ?? {}) };
    const itemDefinitions: Record<string, any> = options.itemDefinitions ?? {};
    const regenTickOffset = Math.max(0, Math.floor(options.regenTickOffset ?? 0));

    // Monsters follow the exact same engine using their own gambit array (§7.3)
    const normalizedGambitPage = GambitEvaluator.normalizeGambitPage(gambitPage);
    const monsterGambitPage = GambitEvaluator.normalizeGambitPage(monsterDefinition?.gambit);
    const monsterSkillDefs: Record<string, any> = options.monsterSkillDefs ?? {};
    const statusEffectDefs: Record<string, Partial<StatusEffectDefinition>> = options.statusEffectDefs ?? {};

    const cooldowns: Record<string, number> = { ...(characterSnapshot.cooldowns ?? {}) };

    const self: CombatantSnapshot = {
      ...characterSnapshot,
      elementalRulesVersion: elementalRules ? 1 : 0,
      isPlayerCharacter: true,
      hp: Math.min(
        characterSnapshot.hp,
        characterSnapshot.maxHp,
      ),
      sp: Math.min(characterSnapshot.sp, characterSnapshot.maxSp),
      statusEffects: [...(characterSnapshot.statusEffects ?? [])],
      cooldowns,
      attackLockTicks: 0,
      castLockTicks: 0,
      foodBuffTicksRemaining: Math.max(0, Number(characterSnapshot.foodBuffTicksRemaining ?? 0)),
      foodBuffItemId: characterSnapshot.foodBuffItemId,
      foodBuffHpRegenPerTenTicks: characterSnapshot.foodBuffHpRegenPerTenTicks,
      foodBuffSpRegenPerTenTicks: characterSnapshot.foodBuffSpRegenPerTenTicks,
      foodBuffs: Array.isArray(characterSnapshot.foodBuffs)
        ? characterSnapshot.foodBuffs.map((buff: any) => ({ ...buff, remainingTicks: Math.max(0, Number(buff.remainingTicks ?? 0)) })).filter((buff: any) => buff.remainingTicks > 0)
        : (Number(characterSnapshot.foodBuffTicksRemaining ?? 0) > 0 && characterSnapshot.foodBuffItemId ? [{ itemId: String(characterSnapshot.foodBuffItemId), hpRegenPerTenTicks: Number(characterSnapshot.foodBuffHpRegenPerTenTicks ?? 0), spRegenPerTenTicks: Number(characterSnapshot.foodBuffSpRegenPerTenTicks ?? 0), remainingTicks: Number(characterSnapshot.foodBuffTicksRemaining) }] : []),
      foodDigestRemainingTicksByItem: { ...(characterSnapshot.foodDigestRemainingTicksByItem ?? {}) },
    };

    const foeCooldowns: Record<string, number> = {};

    const foe: CombatantSnapshot = {
      ...BattleEngine.buildMonsterSnapshot(monsterDefinition),
      elementalRulesVersion: elementalRules ? 1 : 0,
      isPlayerCharacter: false,
      cooldowns: foeCooldowns,
      statusEffects: [...(monsterDefinition?.statusEffects ?? [])],
      // Monster skills are all available to the monster; its own gambit decides
      // when to use one. Character skill *unlocking* (§9.1) does not apply here.
      skills: monsterSkillDefs,
      skillDefs: monsterSkillDefs,
    };

    const playerStyle = characterSnapshot.combatStyle === 'ranged' || characterSnapshot.basicAttackDamageType === 'ranged'
      ? 'ranged' : 'melee';
    self.combatStyle = playerStyle;
    self.basicAttackDamageType = characterSnapshot.basicAttackDamageType ?? 'melee';
    self.basicAttackRange = Number(characterSnapshot.basicAttackRange ?? (self.basicAttackDamageType === 'ranged' ? 6 : 0));
    self.position = playerStyle === 'melee' && foe.combatStyle === 'melee' ? 3 : 0;
    foe.position = playerStyle === 'melee' && foe.combatStyle === 'melee' ? 4 : 7;
    // Preserve the server-authoritative effective movement speed from the
    // character snapshot (equipment + active buffs); retain legacy fallback.
    self.moveSpeedBase = Math.max(0, Number(self.moveSpeedBase ?? self.moveSpeed ?? (50 + Number(self.level ?? 1))));
    self.moveSpeed = self.moveSpeedBase;
    self.movementGauge = Number(self.movementGauge ?? 0);
    self.movementIntent = false;
    foe.movementGauge = 0;
    foe.movementIntent = false;
    const distanceBetween = () => Math.max(0, Math.abs(Number(self.position) - Number(foe.position)) - 1);
    const startingPositions = { character: Number(self.position), monster: Number(foe.position) };
    const startingMoveSpeeds = { character: Number(self.moveSpeed), monster: Number(foe.moveSpeed) };
    const startingStyles = { character: self.combatStyle, monster: foe.combatStyle };
    const events: any[] = [];
    const itemsConsumed: Array<{ itemId: string; quantity: number }> = [];

    let attackGauge = 0;
    // The next positive preparation starts after the post-lock boundary. A zero-prep
    // 800-AS action can still resolve immediately at the first unlocked tick.
    let attackPreparationStartsAtTick = 0;
    let castGauge = 0;
    let monsterAttackGauge = 0;
    let pendingMonsterCast: { skillId: string; castStartedAtTick: number; resolutionTick: number } | null = null;
    let pendingCharacterCast: { skillId: string; skillRank?: number; castStartedAtTick: number; resolutionTick: number } | null = null;
    let tick = 0;
    let stoppedAtCheckpoint = false;

    const selfCastThreshold = BattleEngine.castGaugeThreshold(self.dex);
    const monsterAttackThreshold = Math.max(
      BattleEngine.MIN_ATTACK_GAUGE,
      Number(monsterDefinition?.atkSpeedTicks ?? 12),
    );

    // Status definitions own the penalty values. A stackable status contributes
    // its per-stack penalty for each active stack, bounded by its canonical cap.
    const statusAttackSpeedPenalty = (unit: CombatantSnapshot): number => {
      const counts = new Map<string, number>();
      for (const status of unit.statusEffects ?? []) {
        const id = String(status.type ?? status.id ?? '');
        if (!id) continue;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      let total = 0;
      for (const [id, rawCount] of counts) {
        const definition = statusEffectDefs[id] ?? {};
        const stackable = definition.stackable === true;
        const cap = stackable
          ? Math.max(1, Math.floor(Number(definition.maxStacks ?? 1)))
          : 1;
        const count = Math.min(rawCount, cap);
        const firstStatus = (unit.statusEffects ?? []).find(
          (status: any) => String(status.type ?? status.id ?? '') === id,
        );
        const value = Number(stackable
          ? definition.attackSpeedPenaltyPerStack ?? firstStatus?.attackSpeedPenalty ?? 0
          : definition.attackSpeedPenalty ?? firstStatus?.attackSpeedPenalty ?? 0);
        if (Number.isFinite(value) && value > 0) total += value * count;
      }
      return total;
    };
    const selfAttackDurationTicks = (): number => {
      const attackSpeedMultiplier = (self.statusEffects ?? []).reduce((value: number, status: any) => value * Math.max(1, Number(status.attackSpeedMultiplier ?? 1)), 1);
      const effectiveSpeed = Math.max(
        0,
        Math.min(
          BattleEngine.MAX_ATTACK_SPEED,
          Number(self.attackSpeed ?? (100 + Math.floor(Number(self.agi ?? 5) * 2))) - statusAttackSpeedPenalty(self),
        ),
      );
      // Temporary Attack Speed multipliers accelerate preparation only.
      return BattleEngine.attackDurationTicks(BattleEngine.slowedAttackSpeed(effectiveSpeed, statusSpeedMultiplier('attack', self.statusEffects, statusEffectDefs))) / attackSpeedMultiplier;
    };
    // Monsters retain their catalogued atkSpeedTicks baseline; the same point
    // penalty adds the equivalent fractional delay to their basic-attack gauge.
    const monsterAttackDurationTicks = (): number => {
      const rage = (foe.statusEffects ?? []).some((status: any) => statusIdOf(status) === 'rage');
      return Math.max(BattleEngine.MIN_ATTACK_DURATION_TICKS, (BattleEngine.slowedAttackInterval(monsterAttackThreshold, statusSpeedMultiplier('attack', foe.statusEffects, statusEffectDefs)) + statusAttackSpeedPenalty(foe) * 18 / BattleEngine.MAX_ATTACK_SPEED) / (rage ? 2 : 1));
    };

    const damageTakenMultiplier = monsterDefinition?.damageTakenMultiplier ?? {};
    const meleeMult = Number(damageTakenMultiplier.melee ?? 1);
    const rangedMult = Number(damageTakenMultiplier.ranged ?? 1);
    const magicMult = Number(damageTakenMultiplier.magic ?? 1);
    const elementalDamageMultiplier = (element: any): number => {
      if(elementalRules)return elementalMultiplier(element, foe.element);
      if(!element)return 1;
      return Number(monsterDefinition?.elementalDamageTakenMultiplier?.[element]??(monsterDefinition?.elementalResistances?.includes(element)?0.5:1));
    };
    const weaponCategoryMultiplier = (category: any): number => {
      const key = String(category ?? '');
      const value = Number(monsterDefinition?.weaponCategoryDamageTakenMultiplier?.[key]);
      return Number.isFinite(value) && value >= 0 ? value : 1;
    };

    // Set while a pending character cast resolves: its use_skill event records when the
    // cast began, so clients can animate the cast from the pre-computed log. Log-only.
    let resolvingCastStartedAtTick: number | null = null;
    const record = (event: any) => {
      events.push({
        ...event,
        ...(resolvingCastStartedAtTick !== null && event.actor === 'character' && event.action === 'use_skill'
          ? { castStartedAtTick: resolvingCastStartedAtTick }
          : {}),
        hpRemaining: { character: self.hp, monster: foe.hp },
        spRemaining: { character: self.sp, monster: foe.sp },
      });
    };

    const statusIdOf = (status: any) => String(status?.type ?? status?.id ?? '');
    const chanceAfterSaveButtLuck = (baseChance: number, targetLuk: number, enabled: boolean): number =>
      Math.max(0, Math.min(1, baseChance) - (enabled ? Math.min(10, Math.max(0, targetLuk)) / 100 : 0));
    const hasStatus = (unit: CombatantSnapshot, statusId: string) =>
      (unit.statusEffects ?? []).some((status: any) => statusIdOf(status) === statusId);
    const countStatus = (unit: CombatantSnapshot, statusId: string) =>
      (unit.statusEffects ?? []).filter((status: any) => statusIdOf(status) === statusId).length;

    const applyStatus = (
      target: CombatantSnapshot,
      statusId: string,
      sourceSkillId: string,
      durationTicks?: number,
      extra: Record<string, any> = {},
      appliedBy: 'character' | 'monster' = 'character',
    ): boolean => {
      const definition = statusEffectDefs[statusId] ?? {};
      if (elementalRules && statusId === 'burn') {
        extra = { ...extra, ...burnStatusPayload(appliedBy === 'monster' ? effectiveMatk(foe) : effectiveMatk(self), definition, tick) };
        durationTicks = Number(definition.statusDurationTicks ?? 50);
      }
      const current = target.statusEffects ?? [];
      const existing = current.filter((status: any) => statusIdOf(status) === statusId);
      const stackable = definition.stackable === true;
      const maxStacks = stackable ? Math.max(1, Number(definition.maxStacks ?? 1)) : 1;
      if (stackable && existing.length >= maxStacks) return false;
      if (!stackable && existing.length && definition.reapplication !== 'refresh') return false;

      const remaining = stackable || !existing.length
        ? current
        : current.filter((status: any) => statusIdOf(status) !== statusId);
      const resolvedDuration = durationTicks ?? Number(definition.statusDurationTicks ?? 0);
      const instance: Record<string, any> = {
        type: statusId,
        appliedAtTick: tick,
        sourceSkillId,
        sourceActor: appliedBy,
        ...extra,
      };
      if (resolvedDuration > 0) instance.expiresAtTick = tick + resolvedDuration;
      target.statusEffects = [...remaining, instance];
      record({
        tick,
        actor: appliedBy,
        action: existing.length && definition.reapplication === 'refresh'
          ? 'status_refreshed'
          : stackable ? 'status_stack_applied' : 'status_applied',
        status: statusId,
        target: target === self ? 'character' : 'monster',
        ...(stackable ? { stackCount: countStatus(target, statusId) } : {}),
        ...(resolvedDuration > 0 ? { durationTicks: resolvedDuration, expiresAtTick: tick + resolvedDuration } : {}),
        sourceSkillId,
        statusStackable: stackable,
        ...(sourceSkillId === 'shield_bash' ? { passiveProc: true } : {}),
      });
      if (target === foe && statusId === 'disarm' && monsterDefinition?.id === 'mon_brokensentinel') {
        applyStatus(foe, 'physical_reflection', 'monster_skill_physical_reflection', 30, { reflectPercent: 30 }, 'monster');
      }
      return true;
    };

    const tryReviveOnDeath = (): boolean => {
      if (self.hp > 0) return false;
      const choice = GambitEvaluator.evaluateGambitPage(normalizedGambitPage, 'cast', self, foe, inventory, itemDefinitions);
      if (!choice || choice.action.id !== 'use_item') return false;
      const hasUponDeathCondition = (choice.line?.conditions ?? []).some((condition: any) => ((condition.id ?? condition.type) === 'self_has_status' && String(condition.params?.status ?? condition.status ?? '').toLowerCase() === 'ko') || (condition.id ?? condition.type) === 'upon_death');
      if (!hasUponDeathCondition) return false;
      const itemId = String(choice.action.itemId ?? choice.action.params?.itemId ?? '');
      const definition = itemDefinitions[itemId];
      if (definition?.effect?.type !== 'revive_full_cleanse' || Number(inventory[itemId] ?? 0) < 1) return false;
      inventory[itemId] = Math.max(0, Number(inventory[itemId] ?? 0) - 1);
      cooldowns[`item:${itemId}`] = secondsToBattleTicks(Math.max(0, Number(definition.cooldownInSeconds ?? 60)));
      cooldowns['item:super_tonic'] = secondsToBattleTicks(Math.max(0, Number(definition.cooldownInSeconds ?? 60)));
      const existing = itemsConsumed.find((entry) => entry.itemId === itemId);
      if (existing) existing.quantity += 1; else itemsConsumed.push({ itemId, quantity: 1 });
      const cleansedStatuses = (self.statusEffects ?? []).map((status: any) => String(status.type ?? status.id ?? '')).filter(Boolean);
      self.statusEffects = [];
      self.hp = self.maxHp;
      self.sp = options.balanceRulesVersion === 0 ? self.maxSp : 0;
      self.movementIntent = false;
      self.movementIntentRange = undefined;
      self.castLockTicks = 2;
      record({ tick, actor: 'character', action: 'use_item', itemId, target: 'character', revived: true, restoredHp: self.hp, restoredSp: self.sp, cleansedStatuses });
      for (const status of cleansedStatuses) record({ tick, actor: 'character', action: 'status_ended', status, target: 'character', reason: 'fairy_revival', sourceItemId: itemId });
      return true;
    };

    const effectiveDefense = (unit: CombatantSnapshot): number =>
      Number(unit.def ?? 0) + (unit.statusEffects ?? []).reduce(
        (total: number, status: any) => total + Math.max(0, Number(status.defBonus ?? 0)),
        0,
      );
    const effectiveAttack = (unit: CombatantSnapshot): number =>
      Number(unit.atk ?? 0) + (unit.statusEffects ?? []).reduce((total: number, status: any) => total + Number(status.atkBonus ?? 0), 0);
    const effectiveMatk = (unit: CombatantSnapshot): number =>
      Number(unit.matk ?? 0) + (unit.statusEffects ?? []).reduce((total: number, status: any) => total + Number(status.matkBonus ?? 0), 0);

    const reflectMonsterDamage = (damage: number, damageType: string): void => {
      if (damage <= 0 || self.hp <= 0) return;
      const statusId = ['magic', 'magical'].includes(damageType) ? 'magic_reflection' : 'physical_reflection';
      const status = (foe.statusEffects ?? []).find((entry: any) => statusIdOf(entry) === statusId);
      if (!status) return;
      const raw = damage * Math.max(0, Number(status.reflectPercent ?? 30)) / 100;
      const mitigated = ['magic', 'magical'].includes(damageType)
        ? raw * magicDamageTaken(self)
        : BattleEngine.calculatePhysicalDamage(raw, effectiveDefense(self));
      const reflected = Math.max(0, Math.floor(mitigated));
      self.hp = Math.max(0, self.hp - reflected);
      record({ tick, actor: 'monster', action: 'damage_reflected', sourceSkillId: status.sourceSkillId, target: 'character', damage: reflected, damageType, hit: true, nonRecursive: true });
      tryReviveOnDeath();
    };

    const absorbMagicDamage = (
      target: CombatantSnapshot,
      damageType: string,
      incomingDamage: number,
    ): { damage: number; absorbed: number } => {
      if (!['magic', 'magical'].includes(damageType) || incomingDamage <= 0) {
        return { damage: Math.max(0, incomingDamage), absorbed: 0 };
      }
      const barrier = (target.statusEffects ?? []).find((status: any) => statusIdOf(status) === 'magic_barrier');
      if (!barrier) return { damage: Math.max(0, incomingDamage), absorbed: 0 };
      const remaining = Math.max(0, Number(barrier.absorbRemaining ?? 0));
      const absorbed = Math.min(remaining, incomingDamage);
      if (absorbed <= 0) return { damage: Math.max(0, incomingDamage), absorbed: 0 };
      barrier.absorbRemaining = remaining - absorbed;
      const targetLabel = target === self ? 'character' : 'monster';
      record({
        tick,
        actor: targetLabel,
        action: 'magic_barrier_absorbed',
        target: targetLabel,
        status: 'magic_barrier',
        absorbed,
        absorbRemaining: barrier.absorbRemaining,
        sourceSkillId: barrier.sourceSkillId,
      });
      if (barrier.absorbRemaining <= 0) {
        target.statusEffects = (target.statusEffects ?? []).filter((status: any) => status !== barrier);
        record({ tick, actor: targetLabel, action: 'status_ended', status: 'magic_barrier', target: targetLabel, sourceSkillId: barrier.sourceSkillId });
      }
      return { damage: Math.max(0, incomingDamage - absorbed), absorbed };
    };

    const tickDamageStatuses = (unit: CombatantSnapshot) => {
      for (const status of [...(unit.statusEffects ?? [])] as any[]) {
        const interval = Math.max(0, Number(status.damageIntervalTicks ?? 0));
        const dueAt = Number(status.nextDamageAtTick ?? Number.POSITIVE_INFINITY);
        if (interval <= 0 || tick < dueAt || Number(status.damagePerTick ?? 0) <= 0) continue;
        const rawDamage = Math.max(0, Math.floor(Number(status.damagePerTick)));
        const definition = statusEffectDefs[statusIdOf(status)] ?? {};
        const profile = periodicDamageProfile(status, definition);
        const amount = elementalRules ? periodicDamageAmount(rawDamage, status, definition, unit, magicDamageTaken(unit)) : status.damageType === 'magic' ? Math.floor(rawDamage * magicDamageTaken(unit)) : rawDamage;
        const damage = elementalRules && statusIdOf(status) === 'burn' && ['magic', 'magical'].includes(profile.damageType) ? absorbMagicDamage(unit, profile.damageType, amount).damage : amount;
        unit.hp = Math.max(0, unit.hp - damage);
        status.nextDamageAtTick = dueAt + interval;
        record({
          tick,
          actor: status.sourceActor ?? (unit === self ? 'monster' : 'character'),
          action: 'status_damage',
          status: statusIdOf(status),
          sourceSkillId: status.sourceSkillId,
          target: unit === self ? 'character' : 'monster',
          damage,
          damageType: profile.damageType,
          ignoresDefense: status.damageType === 'pure' || statusIdOf(status) === 'bleed',
          hit: true,
        });
      }
    };

    /**
     * Approach is movement intent, not an attack/cast execution. Resolve the
     * currently legal target action for each gauge every tick so a distant
     * character starts walking immediately rather than waiting for the next
     * attack/cast gauge fire. If no target action is legal, clear stale intent.
     */
    const refreshApproachIntent = (
      unit: CombatantSnapshot,
      target: CombatantSnapshot,
      page: any,
      unitInventory: Record<string, number>,
      unitItemDefinitions: Record<string, any>,
    ) => {
      const choices = [
        GambitEvaluator.evaluateGambitPage(page, 'attack', unit, target, unitInventory, unitItemDefinitions),
        GambitEvaluator.evaluateGambitPage(page, 'cast', unit, target, unitInventory, unitItemDefinitions),
      ].filter(Boolean) as Array<{ action: any; line: any }>;
      const neededRanges: number[] = [];
      let hasTargetActionInRange = false;

      for (const choice of choices) {
        const action = choice.action;
        if (action.id === 'attack') {
          const range = Math.max(0, Number(unit.basicAttackRange ?? 0));
          if (distanceBetween() <= range) hasTargetActionInRange = true;
          else neededRanges.push(range);
          continue;
        }
        if (action.id !== 'use_skill') continue;
        const skillId = String(action.skillId ?? action.params?.skillId ?? '');
        const definition: any = unit.skillDefs?.[skillId] ?? unit.skills?.[skillId] ?? {};
        const effectType = String(definition.effect?.type ?? '');
        if (definition.target === 'self' || ['self_heal', 'defense_buff', 'magic_barrier', 'arcane_dynamo_passive'].includes(effectType)) {
          continue;
        }
        // Blinkstrike is itself the approach movement and may execute at any distance.
        if (effectType === 'blinkstrike') {
          hasTargetActionInRange = true;
          continue;
        }
        const range = definition.ranged === true
          ? Math.max(0, Number(definition.maxRange ?? 7) - 1)
          : Math.max(0, Number(definition.maxRange ?? 1) - 1);
        if (distanceBetween() <= range) hasTargetActionInRange = true;
        else neededRanges.push(range);
      }

      if (hasTargetActionInRange || neededRanges.length === 0 || target.hp <= 0 || hasStatus(unit, 'stun')) {
        unit.movementIntent = false;
        unit.movementIntentRange = undefined;
        return;
      }
      unit.movementIntent = true;
      // Approach only as far as the most permissive presently legal target action needs.
      unit.movementIntentRange = Math.max(...neededRanges);
    };


    // Shared character-skill effect resolver. It runs only when an accepted cast reaches its resolution tick.
    const resolveCharacterSkill = (skillId: string, skillRank?: number): void => {
              const def = actionSkillDefinition(self, {skillId, skillRank});
              if (!def) return;
              const rank = Math.max(1, Number(def.masteryRank ?? 1));
              const effect = def.effect ?? {};
              const spCost = Math.max(0, Number(def.spCost ?? 0));
              const baseSpCost = Math.max(0, Number(def.baseSpCost ?? spCost));
              const spBeforeSkillCost = self.sp;
              self.sp = Math.max(0, self.sp - spCost);
              cooldowns['skill:' + skillId] = Number(def.cooldownTicks ?? 0) + (Number(def.cooldownTicks ?? 0) > 0 ? 1 : 0);

              const effectType = String(effect.type ?? '');
              const refundArcaneDynamo = () => {
                const passiveRank = Math.max(0, Number(self.skillDefs?.arcane_dynamo?.masteryRank ?? 0));
                if (passiveRank <= 0) return;
                const beforeRefund = self.sp;
                self.sp = Math.min(self.maxSp, self.sp + 2 * passiveRank);
                if (self.sp > beforeRefund) record({ tick, actor: 'character', action: 'sp_refund', sourceSkillId: 'arcane_dynamo', target: 'character', spRestored: self.sp - beforeRefund });
              };
              if (effectType === 'defense_buff') {
                applyStatus(self, 'war_cry_def', skillId, Number(effect.durationTicks ?? 20), {
                  defBonus: Number(effect.defBonusPerRank ?? 10) * rank,
                }, 'character');
                record({
                  tick, actor: 'character', action: 'use_skill', skillId, target: 'character',
                  damage: 0, hit: true, crit: false, spSpent: spCost, baseSpCost,
                  statusApplied: 'war_cry_def', defBonus: Number(effect.defBonusPerRank ?? 10) * rank,
                });
              } else if (effectType === 'arcane_dynamo_passive') {
                // Passive only; it does not itself create an action or consume SP.
                record({ tick, actor: 'character', action: 'use_skill', skillId, target: 'character', damage: 0, hit: true, spSpent: spCost, baseSpCost });
              } else if (effectType === 'self_heal') {
                const heal = Math.max(0, Number(effect.flatPerRank ?? 50) * rank
                  + Math.floor(self.maxHp * Math.floor(Number(self.matk ?? 0) / Math.max(1, Number(effect.matkScaleDenominator ?? 20))) / 100));
                const hpBefore = self.hp;
                self.hp = Math.min(self.maxHp, self.hp + heal);
                record({
                  tick, actor: 'character', action: 'use_skill', skillId, target: 'character',
                  healAmount: self.hp - hpBefore, hit: true, crit: false, spSpent: spCost, baseSpCost,
                });
              } else if (effectType === 'magic_barrier') {
                const absorbAmount = Math.max(0, Number(effect.absorbPerRank ?? 100) * rank);
                applyStatus(self, 'magic_barrier', skillId, Number(effect.durationTicks ?? 600), {
                  absorbRemaining: absorbAmount,
                }, 'character');
                record({
                  tick, actor: 'character', action: 'use_skill', skillId, target: 'character',
                  damage: 0, hit: true, crit: false, spSpent: spCost, baseSpCost,
                  barrierApplied: absorbAmount, durationTicks: Number(effect.durationTicks ?? 600),
                });
              } else {
                if (effectType === 'blinkstrike') {
                  const previousPosition: number = Number(self.position ?? 0);
                  const targetPosition: number = Number(foe.position ?? 0);
                  const direction: number = targetPosition > previousPosition ? 1 : -1;
                  const inFrontPosition: number = targetPosition - direction;
                  if (inFrontPosition >= 0 && inFrontPosition <= 7 && inFrontPosition !== targetPosition && previousPosition !== inFrontPosition) {
                    const distanceBefore = distanceBetween();
                    self.position = inFrontPosition;
                    self.movementIntent = false;
                    self.movementIntentRange = undefined;
                    record({
                      tick, actor: 'character', action: 'move', fromPosition: previousPosition,
                      toPosition: inFrontPosition, spacesMoved: Math.abs(inFrontPosition - previousPosition),
                      direction: inFrontPosition > previousPosition ? 'right' : 'left',
                      distanceBefore, distanceAfter: distanceBetween(), reason: 'blinkstrike',
                      sourceSkillId: skillId,
                    });
                  }
                }

                let raw = Number(self.atk ?? 0);
                if (effectType === 'physical_damage') {
                  raw = effect.multiplierPerRank === true
                    ? Number(self.atk ?? 0) * rank
                    : Number(self.atk ?? 0) * Number(effect.atkMultiplier ?? 1)
                      + Number(effect.flatPerRank ?? 0) * rank;
                } else if (effectType === 'physical_push') {
                  raw = Number(effect.damagePerRank ?? 50) * rank;
                } else if (effectType === 'magic_damage') {
                  raw = Number(self.matk ?? 0) * Number(effect.matkMultiplier ?? 1) + Number(effect.flatPerRank ?? 0) * rank;
                } else if (effectType === 'magic_damage_remaining_sp') {
                  raw = Number(self.matk ?? 0) + Number(self.sp ?? 0);
                } else if (effectType === 'magic_damage_light_wisp') {
                  raw = Number(self.matk ?? 0) + 25 * rank + Math.floor(spBeforeSkillCost / 5);
                } else if (effectType === 'blinkstrike') {
                  raw = Number(self.atk ?? 0);
                }

                const damageType = String(def.damageType ?? (effectType.startsWith('magic_') ? 'magical' : 'physical'));
                const isMagic = damageType === 'magical';
                const mitigation = damageType === 'pure' ? raw : isMagic
                  ? raw * magicDamageTaken(foe)
                  : BattleEngine.calculatePhysicalDamage(raw, effectiveDefense(foe));
                const archetypeMultiplier = isMagic ? magicMult : def.ranged === true ? rangedMult : meleeMult;
                const elementMultiplier = elementalRules && damageType === 'pure' ? 1 : elementalDamageMultiplier(def.element);
                const weaponCategory = (self.equippedWeaponTypes ?? []).find((type: string) => !['shield', 'rune'].includes(type));
                const finalDamage = mitigation * archetypeMultiplier * elementMultiplier * weaponCategoryMultiplier(weaponCategory);
                const rolledDamage = Math.max(0, Math.floor(BattleEngine.applyDirectDamageVariance(finalDamage, rng)));
                const barrierResult = absorbMagicDamage(foe, damageType, rolledDamage);
                const damage = Math.max(0, barrierResult.damage);
                foe.hp = Math.max(0, foe.hp - damage);

                record({
                  tick, actor: 'character', action: 'use_skill', skillId, target: 'monster',
                  damage, damageAbsorbed: barrierResult.absorbed || undefined, damageType,
                  crit: false, hit: true, spSpent: spCost, baseSpCost,
                  ...(effectType === 'physical_push' ? { pushDistanceTarget: Number(effect.targetDistance ?? 6) } : {}),
                });

                if (monsterDefinition?.id === 'mon_ruinsguardian' && foe.hp > 0) {
                  applyStatus(foe, 'prowess', 'monster_skill_prowess', 40, { atkBonus: 10, defBonus: 10 }, 'monster');
                }
                reflectMonsterDamage(damage, damageType);
                const appliedStatusId = String(effect.applyStatus ?? '');
                if (appliedStatusId && foe.hp > 0 && statusEffectDefs[appliedStatusId]) {
                  const statusDefinition = statusEffectDefs[appliedStatusId] ?? {};
                  const existingStatuses = (foe.statusEffects ?? []).filter(
                    (status: any) => statusIdOf(status) === appliedStatusId,
                  );
                  const stackable = statusDefinition.stackable === true;
                  const maxStacks = stackable ? Math.max(1, Math.floor(Number(statusDefinition.maxStacks ?? 1))) : 1;
                  const canApply = stackable
                    ? existingStatuses.length < maxStacks
                    : existingStatuses.length === 0 || statusDefinition.reapplication === 'refresh';
                  if (canApply) {
                    const baseStatusChance = Math.max(0, Math.min(1, Number(effect.statusChance ?? 1)));
                    const statusChance = chanceAfterSaveButtLuck(baseStatusChance, Number(foe.luk ?? 0), effect.saveButtLuck === true);
                    if (statusChance >= 1 || rng.chance(statusChance)) {
                      const durationByRank = effect.statusDurationTicksByRank;
                      const configuredDuration = Array.isArray(durationByRank)
                        ? durationByRank[Math.min(rank, durationByRank.length) - 1]
                        : effect.statusDurationTicks;
                      applyStatus(
                        foe,
                        appliedStatusId,
                        skillId,
                        configuredDuration === undefined ? undefined : Math.floor(Number(configuredDuration)),
                        {},
                        'character',
                      );
                    }
                  }
                }

                const burnChance = Math.max(0, Math.min(1, Number(effect.burnChance ?? 0)));
                if (burnChance > 0 && foe.hp > 0 && rng.chance(burnChance)) {
                  const interval=Number(effect.burnIntervalTicks??10);
                  applyStatus(foe, 'burn', skillId, elementalRules?undefined:Number(effect.burnDurationTicks??50), elementalRules?burnStatusPayload(effectiveMatk(self), statusEffectDefs.burn, tick):{damagePerTick:Math.floor(self.matk/5),damageIntervalTicks:interval,nextDamageAtTick:tick+interval}, 'character');
                }

                if (effectType === 'physical_push' && foe.hp > 0) {
                  const startingPosition = Number(foe.position ?? 0);
                  const characterPosition = Number(self.position ?? 0);
                  const awayDirection = startingPosition >= characterPosition ? 1 : -1;
                  const targetDistance = Math.max(0, Number(effect.targetDistance ?? 6));
                  const beforePushDistance = distanceBetween();
                  // Move away using the established eight-position lane. Stop at the
                  // requested empty-space distance or the lane edge, whichever comes first.
                  while (distanceBetween() < targetDistance) {
                    const nextPosition: number = Number(foe.position ?? 0) + awayDirection;
                    if (nextPosition < 0 || nextPosition > 7 || nextPosition === Number(self.position)) break;
                    foe.position = nextPosition;
                  }
                  if (Number(foe.position) !== startingPosition) {
                    record({
                      tick, actor: 'character', action: 'move', fromPosition: startingPosition,
                      toPosition: Number(foe.position), spacesMoved: Math.abs(Number(foe.position) - startingPosition),
                      direction: Number(foe.position) > startingPosition ? 'right' : 'left',
                      distanceBefore: beforePushDistance, distanceAfter: distanceBetween(),
                      reason: 'violent_shot_push', sourceSkillId: skillId,
                      blockedByLaneEdge: distanceBetween() < targetDistance,
                    });
                    const slowStatusId = String(effect.targetDebuffOnSuccessfulPush ?? '');
                    if (slowStatusId && statusEffectDefs[slowStatusId]) {
                      applyStatus(
                        foe,
                        slowStatusId,
                        skillId,
                        Math.max(1, Math.floor(Number(effect.targetDebuffDurationTicks ?? 12))),
                        { moveSpeedMultiplier: Math.max(0, Math.min(1, Number(effect.targetMoveSpeedMultiplier ?? 0.2))) },
                        'character',
                      );
                    }
                  }
                }
              }
              // Unicorn's Channel reacts once to every resolved hostile skill aimed at it.
              if (monsterDefinition?.id === 'mon_unicorn' && def.target !== 'self' && foe.hp > 0) {
                const channel = monsterSkillDefs.monster_skill_channel?.effects?.[0] ?? {};
                const duration = Math.max(1, Number(channel.durationTicks ?? 40));
                const bonus = Math.max(0, Number(channel.matkPerStack ?? 20));
                applyStatus(foe, 'magic_prowess', 'monster_skill_channel', duration, { matkBonus: bonus }, 'monster');
              }
              refundArcaneDynamo();
    };

    // There is no duration/tick cap: a battle ends only when one combatant reaches 0 HP.
    while (self.hp > 0 && foe.hp > 0) {
      // Expire timed statuses before this tick's actions. Stackable statuses report each
      // lost stack; the final lost stack uses the same explicit "ended" event as other statuses.
      for (const [unit, actor] of [[self, 'character'], [foe, 'monster']] as Array<[CombatantSnapshot, string]>) {
        const statuses = unit.statusEffects ?? [];
        const expired = statuses.filter((status: any) => Number(status.expiresAtTick ?? Infinity) <= tick);
        const remainingByStatus = new Map<string, number>();
        for (const status of statuses) {
          const statusId = String(status.type ?? status.id ?? '');
          remainingByStatus.set(statusId, (remainingByStatus.get(statusId) ?? 0) + 1);
        }
        for (const status of expired) {
          const statusId = String(status.type ?? status.id ?? '');
          const statusDef = statusEffectDefs[statusId] ?? {};
          const remainingCount = Math.max(0, (remainingByStatus.get(statusId) ?? 1) - 1);
          remainingByStatus.set(statusId, remainingCount);
          const common = {
            tick,
            actor,
            target: unit === self ? 'character' : 'monster',
            status: statusId,
            sourceSkillId: status.sourceSkillId,
            expiredAtTick: status.expiresAtTick,
            expiredAppliedAtTick: status.appliedAtTick,
            moveSpeedPenalty: Number(status.moveSpeedPenalty ?? statusDef.moveSpeedPenaltyPerStack ?? statusDef.moveSpeedPenalty ?? 0),
            attackSpeedPenalty: Number(status.attackSpeedPenalty ?? (statusDef.stackable === true ? statusDef.attackSpeedPenaltyPerStack : statusDef.attackSpeedPenalty) ?? 0),
            statusStackable: statusDef.stackable === true,
          };
          if (statusDef.stackable === true && remainingCount > 0) {
            record({ ...common, action: 'status_stack_lessened', stackCount: remainingCount });
          } else {
            record({
              ...common,
              action: 'status_ended',
              ...(statusDef.stackable === true ? { stackCount: 0 } : {}),
            });
          }
        }
        unit.statusEffects = statuses.filter((status: any) => Number(status.expiresAtTick ?? Infinity) > tick);
      }
      // Periodic damage is applied once per scheduled status tick, never as a new
      // action; it therefore cannot mint extra Mastery action XP.
      tickDamageStatuses(self);
      tryReviveOnDeath();
      tickDamageStatuses(foe);
      BattleEngine.tickCooldowns(cooldowns);
      BattleEngine.tickCooldowns(foeCooldowns);

      // Character skills use an intent/resolution state machine, not the legacy
      // Cast gauge. Pending casts are immutable once accepted and resolve before
      // this tick's monster action at their exact scheduled tick.
      let characterCastChoice: { action: any; line: any } | null = null;
      let characterSkillActsThisTick = false;
      if (pendingCharacterCast) {
        const pending = pendingCharacterCast;
        if (pending.resolutionTick <= tick) {
          pendingCharacterCast = null;
          resolvingCastStartedAtTick = pending.castStartedAtTick;
          try {
            resolveCharacterSkill(pending.skillId, pending.skillRank);
          } finally {
            resolvingCastStartedAtTick = null;
          }
        }
        // Both casting ticks and the resolution tick exclude all other
        // character actions, and Cast gauge progress pauses with the cast.
        characterSkillActsThisTick = true;
      } else {
        characterCastChoice = GambitEvaluator.evaluateGambitPage(
          normalizedGambitPage, 'cast', self, foe, inventory, itemDefinitions,
        );
        if (characterCastChoice?.action?.id === 'use_skill' && (self.castLockTicks ?? 0) <= 0) {
          const skillId = String(characterCastChoice.action.skillId ?? characterCastChoice.action.params?.skillId ?? '');
          const skillDef: any = actionSkillDefinition(self, characterCastChoice.action) ?? {};
          const effectType = String(skillDef.effect?.type ?? '');
          const selfTargetSkill = skillDef.target === 'self'
            || ['self_heal', 'defense_buff', 'magic_barrier', 'arcane_dynamo_passive'].includes(effectType);
          const blinkstrikeSkill = effectType === 'blinkstrike';
          const skillRange = skillDef.ranged === true
            ? Math.max(0, Number(skillDef.maxRange ?? 7) - 1)
            : Math.max(0, Number(skillDef.maxRange ?? 1) - 1);
          const skillOutOfRange = !selfTargetSkill && !blinkstrikeSkill && distanceBetween() > skillRange;
          if (skillOutOfRange) {
            // Approach only; no pending cast, SP payment, or cooldown begins.
            self.movementIntent = true;
            self.movementIntentRange = skillRange;
          } else {
            self.movementIntent = false;
            self.movementIntentRange = undefined;
            const effectiveTicks = effectiveSkillCastTicks(skillDef.baseCastTicks, Math.floor(Number(self.castTimeReduction ?? Number(self.dex ?? 5) * 2) * (self.statusEffects ?? []).reduce((value: number, status: any) => value * Math.max(1, Number(status.castTimeReductionMultiplier ?? 1)), 1)));
            castGauge = 0;
            characterSkillActsThisTick = true;
            if (effectiveTicks === 0) {
              resolveCharacterSkill(skillId, (characterCastChoice.action.params?.skillRank ?? characterCastChoice.action.skillRank));
            } else {
              pendingCharacterCast = {
                skillId,
                skillRank: (characterCastChoice.action.params?.skillRank ?? characterCastChoice.action.skillRank),
                castStartedAtTick: tick,
                resolutionTick: tick + effectiveTicks,
              };
            }
          }
        }
      }

      // ===== CHARACTER: ATTACK GAUGE =====
      // SPEC §7.2: while that gauge's action is resolving, the gauge is locked
      // at zero and refilling restarts once the action resolves.
      if (characterSkillActsThisTick || pendingCharacterCast) {
        // Do not let Attack resolve during a cast or on its start/resolution tick.
        attackGauge = 0;
      } else if ((self.attackLockTicks ?? 0) <= 0) {
        // Recompute every eligible tick so status application/stack loss/expiry
        // changes only future refill while preserving already-earned progress.
        // Tick N+1 is the 1-second lock; tick N+2 is the first unlocked boundary.
        // Positive preparation begins on N+3 (the first full 500 ms interval after
        // that boundary), whereas zero preparation may fire at N+2 immediately.
        const preparationTicks = selfAttackDurationTicks();
        if (preparationTicks <= 0) attackGauge = 1;
        else if (tick >= attackPreparationStartsAtTick) attackGauge += 1 / preparationTicks;
        // Avoid an extra half-second from IEEE-754 summation at exact integer refill rates.
        if (attackGauge >= 1 - 1e-12) {
          attackGauge = 0;
          const choice = GambitEvaluator.evaluateGambitPage(
            normalizedGambitPage,
            'attack',
            self,
            foe,
            inventory,
            itemDefinitions,
          );

          if (choice && choice.action.id === 'attack' && distanceBetween() > Number(self.basicAttackRange ?? 0)) {
            self.movementIntent = true;
            self.movementIntentRange = Number(self.basicAttackRange ?? 0);
          } else if (choice && choice.action.id === 'attack') {
            self.movementIntent = false;
            self.movementIntentRange = undefined;
            const distanceAtActionStart = distanceBetween();
            const fearlessSkill = self.skillDefs?.fearless_focus;
            const fearlessRank = Math.max(0, Number(fearlessSkill?.masteryRank ?? 0));
            const fearlessEffect = fearlessSkill?.effect ?? {};
            const fearlessPrecisionPerRank = Math.max(0, Number(fearlessEffect.accuracyPerRank ?? 5));
            const fearlessPrecisionPerSpace = Math.max(0, Number(fearlessEffect.accuracyPerSpace ?? 5));
            const fearlessAtkPerRank = Math.max(0, Number(fearlessEffect.atkPerRank ?? 5));
            const fearlessAtkPerSpace = Math.max(0, Number(fearlessEffect.atkPerSpace ?? 5));
            const fearlessAtkBonus = fearlessRank * fearlessAtkPerRank + distanceAtActionStart * fearlessAtkPerSpace;
            const precisionUsed = Number(self.accuracy)
              + fearlessRank * fearlessPrecisionPerRank
              + distanceAtActionStart * fearlessPrecisionPerSpace;
            const hitChance = BattleEngine.calculateHitChance(precisionUsed, foe.evasion);
            const landed = rng.chance(hitChance / 100);
            const crit = landed && rng.chance(self.critChance / 100);
            const attackType = self.basicAttackDamageType ?? 'melee';
            const baseDamage = (self.atk + fearlessAtkBonus) * (crit ? BattleEngine.CRIT_MULTIPLIER : 1);
            const daggerHands = (self.masteryEquipment ?? []).filter((hand) => hand.category === 'dagger').length;
            const doubleStrikeRank = Math.max(0, Number(self.skillDefs?.double_strike?.masteryRank ?? 0));
            const doubleStrikeChance = Math.min(1, daggerHands * doubleStrikeRank * 0.05);
            const doubleStrikeTriggered = landed && doubleStrikeRank > 0 && daggerHands > 0 && rng.chance(doubleStrikeChance);
            const componentCount = doubleStrikeTriggered ? 2 : 1;
            const damageComponents: number[] = [];
            const mitigation = attackType === 'magic'
              ? baseDamage * magicDamageTaken(foe)
              : BattleEngine.calculatePhysicalDamage(baseDamage, effectiveDefense(foe));
            const weaponCategory = (self.equippedWeaponTypes ?? []).find((type: string) => !['shield', 'rune'].includes(type));
            const finalDamage = mitigation * (attackType === 'ranged' ? rangedMult : attackType === 'magic' ? magicMult : meleeMult) * weaponCategoryMultiplier(weaponCategory) * (elementalRules ? basicAttackElementMultiplier({...self,atk:self.atk+fearlessAtkBonus}, foe) : 1);
            for (let component = 0; component < componentCount; component += 1) {
              damageComponents.push(landed
                ? Math.max(1, Math.floor(BattleEngine.applyDirectDamageVariance(finalDamage, rng)))
                : 0);
            }
            const damage = damageComponents.reduce((sum, value) => sum + value, 0);
            foe.hp = Math.max(0, foe.hp - damage);

            record({
              tick,
              actor: 'character',
              action: 'attack',
              target: 'monster',
              damage,
              ...(doubleStrikeTriggered ? { damageComponents, doubleStrikeTriggered: true } : {}),
              ...(fearlessRank > 0 ? { distanceAtActionStart, precisionUsed, fearlessAtkBonus } : {}),
              damageType: attackType,
              crit,
              hit: landed,
            });

            const swordsmanshipRank = Math.max(0, Number(self.skillDefs?.swordsmanship?.masteryRank ?? 0));
            const bleedDefinition = statusEffectDefs.bleed ?? {};
            const bleedMaxStacks = Math.max(1, Number(bleedDefinition.maxStacks ?? 5));
            const bleedIntervalTicks = Math.max(1, Number(bleedDefinition.damageIntervalTicks ?? 10));
            if (landed && swordsmanshipRank > 0 && countStatus(foe, 'bleed') < bleedMaxStacks && rng.chance(Number(bleedDefinition.procChancePerRank ?? 0.01) * swordsmanshipRank)) {
              applyStatus(
                foe,
                'bleed',
                'swordsmanship',
                undefined,
                {
                  damagePerTick: Number(bleedDefinition.damagePerStack ?? 5) * swordsmanshipRank,
                  damageIntervalTicks: bleedIntervalTicks,
                  damageType: String(bleedDefinition.damageType ?? 'pure'),
                  nextDamageAtTick: tick + bleedIntervalTicks,
                },
                'character',
              );
            }
            const arcaneDynamoRank = Math.max(0, Number(self.skillDefs?.arcane_dynamo?.masteryRank ?? 0));
            if (landed && arcaneDynamoRank > 0) {
              const beforeRefund = self.sp;
              self.sp = Math.min(self.maxSp, self.sp + 2 * arcaneDynamoRank);
              if (self.sp > beforeRefund) record({ tick, actor: 'character', action: 'sp_refund', sourceSkillId: 'arcane_dynamo', target: 'character', spRestored: self.sp - beforeRefund });
            }

            self.attackLockTicks = BattleEngine.BASIC_ATTACK_LOCK_TICKS;
            attackPreparationStartsAtTick = tick + BattleEngine.BASIC_ATTACK_LOCK_TICKS + 1;
          }
          // SPEC §7.3 step 5: no line qualifies -> wasted fire, gauge still resets
        }
      }

      // ===== CHARACTER: CAST GAUGE =====
      if (!characterSkillActsThisTick && !pendingCharacterCast && (self.castLockTicks ?? 0) <= 0) {
        castGauge += 1;
        if (castGauge >= selfCastThreshold) {
          castGauge = 0;
          // If the skill was not granted exclusive priority before Attack,
          // re-evaluate after Attack resolves: passives such as Arcane Dynamo
          // can change SP and therefore alter cast-gauge legality on this tick.
          const choice = characterCastChoice?.action?.id === 'use_skill'
            ? characterCastChoice
            : GambitEvaluator.evaluateGambitPage(
              normalizedGambitPage, 'cast', self, foe, inventory, itemDefinitions,
            );

          const selectedSkillId = choice?.action?.skillId ?? choice?.action?.params?.skillId;
          const selectedSkillDef = selectedSkillId ? (self.skillDefs?.[selectedSkillId] ?? {}) : {};
          // Ranged skill maxRange counts the target's occupied space; the lane distance API counts only empty spaces.
          const selectedSkillRange = selectedSkillDef.ranged === true
            ? Math.max(0, Number(selectedSkillDef.maxRange ?? 7) - 1)
            : Math.max(0, Number(selectedSkillDef.maxRange ?? 1) - 1);
          const selfTargetSkill = selectedSkillDef.target === 'self';
          const blinkstrikeSkill = selectedSkillDef.effect?.type === 'blinkstrike';
          const skillOutOfRange = choice?.action?.id === 'use_skill' && !selfTargetSkill && !blinkstrikeSkill && distanceBetween() > selectedSkillRange;
          if (skillOutOfRange) {
            self.movementIntent = true;
            self.movementIntentRange = selectedSkillRange;
          }
          if (choice && !skillOutOfRange && choice.action.id !== 'use_skill') {
            const action = choice.action;
            const params = (action as any);
            if (action.id === 'use_skill') { self.movementIntent = false; self.movementIntentRange = undefined; }

            if (action.id === 'use_item') {
              const itemId = params.itemId ?? params.params?.itemId;
              inventory[itemId] = Math.max(0, (inventory[itemId] ?? 0) - 1);
              const existing = itemsConsumed.find((c) => c.itemId === itemId);
              if (existing) existing.quantity += 1;
              else itemsConsumed.push({ itemId, quantity: 1 });

              // Potions share a 10-second cooldown category; Tonics share a separate 30-second category.
              const def = itemDefinitions[itemId] ?? {};
              const effectType = String(def.effect?.type ?? '');
              const isPotion = def.type === 'consumable' && ['heal_hp', 'heal_sp', 'heal_hp_sp'].includes(effectType);
              if (def.alchemyCategory === 'super_tonics') {
                cooldowns['item:super_tonic'] = secondsToBattleTicks(Number(def.cooldownInSeconds ?? def.cooldownSeconds ?? 60));
              } else if (isPotion || def.alchemyCategory === 'potions') {
                cooldowns['item:potion'] = secondsToBattleTicks(Number(def.cooldownInSeconds ?? def.cooldownSeconds ?? 10));
              } else if (def.alchemyCategory === 'tonics' || effectType === 'apply_status') {
                cooldowns['item:tonic'] = secondsToBattleTicks(Number(def.cooldownInSeconds ?? def.cooldownSeconds ?? 30));
              } else {
                const cooldownTicks = secondsToBattleTicks(Number(def.cooldownInSeconds ?? def.cooldownSeconds ?? 0));
                if (cooldownTicks > 0) cooldowns[`item:${itemId}`] = cooldownTicks;
              }

              const amount = Number(def.effect?.amount ?? 0);
              if (effectType === 'heal_hp') {
                const before = self.hp;
                self.hp = Math.min(self.maxHp, self.hp + amount);
                record({
                  tick,
                  actor: 'character',
                  action: 'use_item',
                  itemId,
                  target: 'character',
                  healAmount: self.hp - before,
                });
              } else if (effectType === 'heal_sp') {
                const before = self.sp;
                self.sp = Math.min(self.maxSp, self.sp + amount);
                record({ tick, actor: 'character', action: 'use_item', itemId, target: 'character', spGain: self.sp - before });
              } else if (effectType === 'heal_hp_sp') {
                const hpBefore = self.hp, spBefore = self.sp;
                self.hp = Math.min(self.maxHp, self.hp + Number(def.effect?.hpAmount ?? 0));
                self.sp = Math.min(self.maxSp, self.sp + Number(def.effect?.spAmount ?? 0));
                record({ tick, actor: 'character', action: 'use_item', itemId, target: 'character', healAmount: self.hp - hpBefore, spGain: self.sp - spBefore });
              } else if (effectType === 'food_buff') {
                const foodDurationTicks = secondsToBattleTicks(Math.max(0, Number(def.effect?.durationSeconds ?? 0)));
                self.foodDigestRemainingTicksByItem = {
                  ...(self.foodDigestRemainingTicksByItem ?? {}),
                  [itemId]: foodDurationTicks,
                };
                const dietLevels = self.dietLevelByFood ?? {};
                const hasConsumedBefore = Object.prototype.hasOwnProperty.call(dietLevels, itemId);
                const currentDietLevel = Math.max(0, Math.min(3, Number(dietLevels[itemId] ?? 0)));
                const nextDietLevel = hasConsumedBefore ? Math.min(3, currentDietLevel + 1) : 0;
                self.dietLevelByFood = { ...dietLevels, [itemId]: nextDietLevel };
                const newFoodBuff = {
                  itemId: String(itemId),
                  hpRegenPerTenTicks: effectiveFoodStatValue(def.effect?.hpRegenPerTenTicks, nextDietLevel),
                  spRegenPerTenTicks: effectiveFoodStatValue(def.effect?.spRegenPerTenTicks, nextDietLevel),
                  remainingTicks: foodDurationTicks,
                };
                self.foodBuffs = [...(self.foodBuffs ?? []).filter((buff: any) => buff.itemId !== itemId), newFoodBuff];
                // Keep the legacy singular fields synchronized to the most recently eaten item.
                self.foodBuffTicksRemaining = foodDurationTicks;
                self.foodBuffItemId = String(itemId);
                self.foodBuffHpRegenPerTenTicks = newFoodBuff.hpRegenPerTenTicks;
                self.foodBuffSpRegenPerTenTicks = newFoodBuff.spRegenPerTenTicks;
                record({
                  tick,
                  actor: 'character',
                  action: 'use_item',
                  itemId,
                  target: 'character',
                  foodBuffApplied: true,
                  foodBuffTicksRemaining: self.foodBuffTicksRemaining,
                });
              } else if (effectType === 'apply_status' && def.effect?.status) {
                const statusId = String(def.effect.status);
                applyStatus(self, statusId, itemId, def.effect.durationSeconds !== undefined
                  ? secondsToBattleTicks(Number(def.effect.durationSeconds))
                  : Number(statusEffectDefs[statusId]?.statusDurationTicks ?? 0), {
                  ...(def.effect.defBonus !== undefined ? { defBonus: Number(def.effect.defBonus) } : {}),
                  ...(def.effect.mdefBonus !== undefined ? { mdefBonus: Number(def.effect.mdefBonus) } : {}),
                  ...(def.effect.mdefPercentBonus !== undefined ? { mdefPercentBonus: Number(def.effect.mdefPercentBonus) } : {}),
                  ...(def.effect.attackSpeedMultiplier !== undefined ? { attackSpeedMultiplier: Number(def.effect.attackSpeedMultiplier) } : {}),
                  ...(def.effect.castTimeReductionMultiplier !== undefined ? { castTimeReductionMultiplier: Number(def.effect.castTimeReductionMultiplier) } : {}),
                });
                record({ tick, actor: 'character', action: 'use_item', itemId, target: 'character', appliedStatus: statusId, durationTicks: def.effect.durationSeconds !== undefined ? secondsToBattleTicks(Number(def.effect.durationSeconds)) : Number(statusEffectDefs[statusId]?.statusDurationTicks ?? 0) });
              } else if (effectType === 'cure_status' && def.effect?.status) {
                self.statusEffects = (self.statusEffects ?? []).filter(
                  (s: any) => (s.type ?? s.id) !== def.effect.status,
                );
                record({
                  tick,
                  actor: 'character',
                  action: 'use_item',
                  itemId,
                  target: 'character',
                  curedStatus: def.effect.status,
                });
              } else {
                record({
                  tick,
                  actor: 'character',
                  action: 'use_item',
                  itemId,
                  target: 'character',
                });
              }

              self.castLockTicks = 2;
            }
          }
          // no legal cast line -> wasted fire (§7.3 step 5)
        }
      }

      // Monster skill intent is evaluated every tick. A selected skill starts a
      // deterministic pending cast immediately; baseCastTicks describes elapsed
      // cast time, not a gauge threshold. Missing durations retain the old
      // six-tick default. An accepted cast is not replaced or interrupted.
      let monsterSkillActsThisTick = false;
      let monsterSkillToResolve: string | null = null;
      if (pendingMonsterCast) {
        monsterSkillActsThisTick = true;
        monsterAttackGauge = 0;
        if (pendingMonsterCast.resolutionTick <= tick) {
          monsterSkillToResolve = pendingMonsterCast.skillId;
          pendingMonsterCast = null;
        }
      } else if (foe.hp > 0 && self.hp > 0) {
        const monsterCastChoice = GambitEvaluator.evaluateGambitPage(
          monsterGambitPage, 'cast', foe, self, {},
        );
        const candidateId = monsterCastChoice?.action?.skillId ?? monsterCastChoice?.action?.params?.skillId;
        const candidateDef: any = candidateId ? (monsterSkillDefs[candidateId] ?? {}) : {};
        if (monsterCastChoice?.action?.id === 'use_skill' && candidateId) {
          const candidateEffect: any = candidateDef.effect ?? {};
          const selfTarget = candidateDef.target === 'self'
            || Number(candidateEffect.healPercentMaxHp ?? 0) > 0
            || candidateId === 'monster_skill_self_heal';
          const targetRange = candidateDef.ranged === true
            ? Math.max(0, Number(candidateDef.maxRange ?? 7) - 1)
            : Math.max(0, Number(candidateDef.maxRange ?? 1) - 1);
          const skillOutOfRange = hasStatus(foe, 'stun')
            || (!selfTarget && distanceBetween() > targetRange);
          if (skillOutOfRange) {
            foe.movementIntent = true;
            foe.movementIntentRange = targetRange;
          } else {
            foe.movementIntent = false;
            foe.movementIntentRange = undefined;
            const configuredDuration = candidateDef.baseCastTicks == null
              ? BattleEngine.DEFAULT_MONSTER_CAST_TICKS
              : Number(candidateDef.baseCastTicks);
            const castTicks = Number.isFinite(configuredDuration)
              ? Math.max(0, Math.floor(configuredDuration))
              : BattleEngine.DEFAULT_MONSTER_CAST_TICKS;
            monsterAttackGauge = 0;
            monsterSkillActsThisTick = true;
            if (castTicks === 0) {
              monsterSkillToResolve = String(candidateId);
            } else {
              pendingMonsterCast = {
                skillId: String(candidateId),
                castStartedAtTick: tick,
                resolutionTick: tick + castTicks,
              };
            }
          }
        } else if (monsterDefinition?.id === 'mon_arcanewisp' && monsterSkillDefs.monster_skill_magic_reflection?.kind === 'passive') {
          // Preserve the resource reaction only for old immutable battle definitions.
          const surgeCost = Number(monsterSkillDefs.monster_skill_arcane_surge?.spCost ?? 60);
          if (Number(foe.sp ?? 0) < surgeCost
            && Number(foeCooldowns['skill:monster_skill_arcane_surge'] ?? 0) <= 0
            && !hasStatus(foe, 'silence') && !hasStatus(foe, 'magic_reflection')) {
            applyStatus(foe, 'magic_reflection', 'monster_skill_magic_reflection', 30, { reflectPercent: 30 }, 'monster');
          }
        }
      }

      // ===== MONSTER: ATTACK GAUGE (its own gambit, §7.3) =====
      if (!monsterSkillActsThisTick) monsterAttackGauge += 1 / monsterAttackDurationTicks();
      if (!monsterSkillActsThisTick && monsterAttackGauge >= 1) {
        monsterAttackGauge = 0;
        const choice = GambitEvaluator.evaluateGambitPage(
          monsterGambitPage,
          'attack',
          foe,
          self,
          {},
        );

        const foeStunned = hasStatus(foe, 'stun');
        const foeDisarmed = hasStatus(foe, 'disarm');
        if (choice && choice.action.id === 'attack' && foeStunned) {
          foe.movementIntent = false;
          foe.movementIntentRange = undefined;
        } else if (choice && choice.action.id === 'attack' && distanceBetween() > Number(foe.basicAttackRange ?? 0)) {
          // Disarm prevents the strike, not movement needed to reach melee range.
          foe.movementIntent = true;
          foe.movementIntentRange = Number(foe.basicAttackRange ?? 0);
        } else if (choice && choice.action.id === 'attack' && foeDisarmed) {
          foe.movementIntent = false;
          foe.movementIntentRange = undefined;
        } else if (choice && choice.action.id === 'attack') {
          foe.movementIntent = false;
          foe.movementIntentRange = undefined;
          const landed = rng.chance(
            BattleEngine.calculateHitChance(foe.accuracy, self.evasion) / 100,
          );
          const crit = landed && rng.chance(foe.critChance / 100);
          const monsterAttackType = foe.basicAttackDamageType ?? 'melee';
          const tipOfPain = monsterAttackType !== 'magic' && hasStatus(foe, 'tip_of_pain');
          const raw = (monsterAttackType === 'magic' ? effectiveMatk(foe) : effectiveAttack(foe))
            * (crit ? BattleEngine.CRIT_MULTIPLIER : 1) * (tipOfPain ? 2 : 1);
          let finalDamage = monsterAttackType === 'magic'
            ? raw * magicDamageTaken(self)
            : BattleEngine.calculatePhysicalDamage(raw, effectiveDefense(self));
          if(elementalRules)finalDamage *= basicAttackElementMultiplier(foe, self);
          const rolledDamage = landed
            ? Math.max(1, Math.floor(BattleEngine.applyDirectDamageVariance(finalDamage, rng)))
            : 0;
          const barrierResult = absorbMagicDamage(self, monsterAttackType, rolledDamage);
          const damage = Math.max(0, barrierResult.damage);
          const distanceAtActionStart = distanceBetween();
          self.hp = Math.max(0, self.hp - damage);
          record({
            tick, actor: 'monster', action: 'attack', target: 'character',
            damage, damageAbsorbed: barrierResult.absorbed || undefined,
            damageType: monsterAttackType, crit, hit: landed, distanceAtActionStart,
            ...(tipOfPain ? { empoweredBy: 'tip_of_pain' } : {}),
          });
          tryReviveOnDeath();

          if (elementalRules && landed && self.hp > 0 && foe.passiveSkills?.includes('monster_skill_flaming_pound')) {
            const effect = monsterSkillDefs.monster_skill_flaming_pound?.effects?.[0] ?? {};
            if (rng.chance(Math.max(0, Math.min(1, Number(effect.statusChance ?? 0.2))))) {
              applyStatus(self, 'burn', 'monster_skill_flaming_pound', undefined, burnStatusPayload(effectiveMatk(foe), statusEffectDefs.burn, tick), 'monster');
            }
          }

          // Silk Prey rolls on every successful Giant Spider basic attack. Each
          // stack is a separate timed instance, capped by the status catalogue.
          if (landed && self.hp > 0 && monsterDefinition?.id === 'mon_giantspider') {
            const silkPrey = monsterSkillDefs.monster_skill_silk_prey?.effects?.[0] ?? {};
            const chance = Math.max(0, Math.min(1, Number(silkPrey.chance ?? 0.1)));
            if (rng.chance(chance)) {
              applyStatus(self, 'web_pack', 'monster_skill_silk_prey', Number(silkPrey.durationTicks ?? 20), {}, 'monster');
            }
          }

          // Tip of Pain is consumed on the very next physical basic-attack attempt,
          // even when the normal hit roll misses. Only a landed hit applies Disarm.
          if (tipOfPain) {
            foe.statusEffects = (foe.statusEffects ?? []).filter((status: any) => statusIdOf(status) !== 'tip_of_pain');
            record({ tick, actor: 'monster', action: 'status_ended', status: 'tip_of_pain', target: 'monster', sourceSkillId: 'monster_skill_sting' });
            if (landed && self.hp > 0) applyStatus(self, 'disarm', 'monster_skill_sting', 20, {}, 'monster');
          }

          const shieldBashRank = Math.max(0, Number(self.skillDefs?.shield_bash?.masteryRank ?? 0));
          if (landed && shieldBashRank > 0 && distanceAtActionStart === 0
            && foe.hp > 0 && rng.chance(Math.min(1, 0.02 * shieldBashRank))) {
            applyStatus(foe, 'stun', 'shield_bash', 10, {}, 'character');
          }
        }
      }

      // Resolve only a previously accepted monster cast whose exact resolution tick has arrived.
      if (monsterSkillToResolve) {
        const skillId = monsterSkillToResolve;
        const def: any = monsterSkillDefs[skillId] ?? {};
        foe.movementIntent = false;
        foe.movementIntentRange = undefined;
        foeCooldowns[`skill:${skillId}`] = Number(def.cooldownTicks ?? 0)
          + (Number(def.cooldownTicks ?? 0) > 0 ? 1 : 0);
        const spCost = Math.max(0, Number(def.spCost ?? 0));
        foe.sp = Math.max(0, foe.sp - spCost);
        const effect = def.effect ?? {};
        if (skillId === 'monster_skill_rage') {
          foe.statusEffects = (foe.statusEffects ?? []).filter((status: any) => {
            const statusId = String(status.type ?? status.id ?? '');
            return (statusEffectDefs[statusId] as any)?.polarity !== 'debuff';
          });
          applyStatus(foe, 'rage', skillId, Number(effect.durationTicks ?? 30), { atkBonus: Number(effect.atk ?? 20) }, 'monster');
          record({ tick, actor: 'monster', action: 'use_skill', skillId, target: 'monster', damage: 0, hit: true, spSpent: spCost });
        } else if (skillId === 'monster_skill_sting') {
          // Sting is a self-buff. It must never route through the generic damage resolver.
          applyStatus(foe, 'tip_of_pain', skillId, Number(effect.durationTicks ?? 19998), {}, 'monster');
          record({ tick, actor: 'monster', action: 'use_skill', skillId, target: 'monster', damage: 0, hit: true, spSpent: spCost });
        } else if (skillId === 'monster_skill_pickpocket') {
          const chance = chanceAfterSaveButtLuck(Number(effect.chance ?? 0.1), Number(self.luk ?? 0), effect.saveButtLuck === true);
          const eligible = Object.keys(inventory).filter((itemId) => {
            const definition = itemDefinitions[itemId];
            return Number(inventory[itemId] ?? 0) > 0 && definition?.type !== 'food' && definition?.effect?.type !== 'food_buff';
          }).sort();
          if (eligible.length > 0 && rng.chance(chance)) {
            const itemId = rng.pick(eligible);
            const definition = itemDefinitions[itemId] ?? {};
            const quantity = Math.min(Number(inventory[itemId] ?? 0), Math.max(1, Number(definition.maxStack ?? inventory[itemId])));
            inventory[itemId] = Math.max(0, Number(inventory[itemId] ?? 0) - quantity);
            const prior = itemsConsumed.find((item) => item.itemId === itemId);
            if (prior) prior.quantity += quantity; else itemsConsumed.push({ itemId, quantity });
            record({ tick, actor: 'monster', action: 'item_stolen', skillId, target: 'character', itemId, quantity, permanent: true, hit: true, spSpent: spCost });
          } else {
            record({ tick, actor: 'monster', action: 'pickpocket_failed', skillId, target: 'character', hit: true, spSpent: spCost });
          }
        }
          const healAmount = Number(
            effect.healAmount ?? (effect.healPercentMaxHp ? foe.maxHp * Number(effect.healPercentMaxHp) : 0),
          );
          if (skillId === 'monster_skill_pickpocket') {
            // Pickpocket resolves its own inventory event and does no direct damage.
          } else if (def.target === 'self' && effect.type === 'apply_status' && effect.status) {
            applyStatus(foe, String(effect.status), skillId, Number(effect.durationTicks ?? 30),
              effect.reflectPercent !== undefined ? { reflectPercent: Number(effect.reflectPercent) } : {}, 'monster');
            record({ tick, actor: 'monster', action: 'use_skill', skillId, target: 'monster', damage: 0, hit: true, spSpent: spCost });
          } else if (healAmount > 0) {
            const before = foe.hp;
            foe.hp = Math.min(foe.maxHp, foe.hp + healAmount);
            record({
              tick,
              actor: 'monster',
              action: 'use_skill',
              skillId,
              target: 'monster',
              healAmount: foe.hp - before,
            });
          } else if (skillId !== 'monster_skill_rage' && skillId !== 'monster_skill_sting') {
            // Monster active skills follow the same guaranteed-hit/no-crit contract.
            const landed = true;
            const raw =
              (String(def.damageType ?? 'physical') === 'magical' ? effectiveMatk(foe) : effectiveAttack(foe)) *
              Number(effect.dmgMult ?? 1);
            const monsterSkillDamageType = String(def.damageType ?? 'physical');
            const mitigation = monsterSkillDamageType === 'pure' ? raw : monsterSkillDamageType === 'magical'
              ? raw * magicDamageTaken(self)
              : BattleEngine.calculatePhysicalDamage(raw, effectiveDefense(self));
            const finalDamage = mitigation * (!elementalRules || monsterSkillDamageType === 'pure' ? 1 : elementalMultiplier(def.element, self.element));
            const rolledDamage = landed
              ? Math.max(1, Math.floor(BattleEngine.applyDirectDamageVariance(finalDamage, rng)))
              : 0;
            const barrierResult = absorbMagicDamage(self, monsterSkillDamageType, rolledDamage);
            const damage = Math.max(0, barrierResult.damage);
            self.hp = Math.max(0, self.hp - damage);
            record({
              tick,
              actor: 'monster',
              action: 'use_skill',
              skillId,
              target: 'character',
              damage,
              damageAbsorbed: barrierResult.absorbed || undefined,
              damageType: monsterSkillDamageType,
              hit: landed,
            });
            tryReviveOnDeath();
            if (landed && self.hp > 0 && effect.applyStatus && statusEffectDefs[String(effect.applyStatus)]) {
              const statusId = String(effect.applyStatus);
              const statusDef = statusEffectDefs[statusId] ?? {};
              const stackable = statusDef.stackable === true;
              const activeStatusEntries = (self.statusEffects ?? []).filter(
                (status: any) => String(status.type ?? status.id ?? '') === statusId,
              );
              const maxStacks = stackable
                ? Math.max(1, Math.floor(Number(statusDef.maxStacks ?? 1)))
                : 1;
              const canApply = stackable
                ? activeStatusEntries.length < maxStacks
                : activeStatusEntries.length === 0 || statusDef.reapplication === 'refresh';

              // Do not roll or consume RNG for a status that cannot be applied.
              if (canApply) {
                const baseStatusChance = Math.max(0, Math.min(1, Number(effect.statusChance ?? 1)));
                const statusChance = chanceAfterSaveButtLuck(baseStatusChance, Number(self.luk ?? 0), effect.saveButtLuck === true);
                // Preserve the seeded RNG stream for guaranteed status applications.
                const statusRollSucceeded = statusChance >= 1 || rng.chance(statusChance);
                if (statusRollSucceeded) {
                  if (!stackable && statusDef.reapplication === 'refresh') {
                    self.statusEffects = (self.statusEffects ?? []).filter(
                      (status: any) => String(status.type ?? status.id ?? '') !== statusId,
                    );
                  }
                  const durationTicks = Math.max(
                    1,
                    Math.floor(Number(statusDef.statusDurationTicks ?? 2)),
                  );
                  const moveSpeedPenalty = Math.max(0, Number(
                    stackable
                      ? statusDef.moveSpeedPenaltyPerStack ?? 0
                      : statusDef.moveSpeedPenalty ?? 0,
                  ));
                  const attackSpeedPenalty = Math.max(0, Number(
                    stackable
                      ? statusDef.attackSpeedPenaltyPerStack ?? 0
                      : statusDef.attackSpeedPenalty ?? 0,
                  ));
                  self.statusEffects = [...(self.statusEffects ?? []), {
                    type: statusId,
                    appliedAtTick: tick,
                    expiresAtTick: tick + (statusId === 'poison' ? Number(effect.durationTicks ?? 50) : statusId === 'bleed' ? Number(effect.durationTicks ?? 40) : durationTicks),
                    sourceSkillId: skillId,
                    sourceActor: 'monster',
                    moveSpeedPenalty,
                    attackSpeedPenalty,
                    ...(statusId === 'poison' ? { damagePerTick: Math.floor(Number(foe.matk ?? 0) * 0.5), damageIntervalTicks: Number(effect.damageIntervalTicks ?? 10), nextDamageAtTick: tick + Number(effect.damageIntervalTicks ?? 10), damageType: 'magic' } : {}),
                    ...(elementalRules && statusId === 'burn' ? burnStatusPayload(effectiveMatk(foe), statusDef, tick) : {}),
                    ...(statusId === 'bleed' ? { damagePerTick: Number(statusDef.damagePerStack ?? 5), damageIntervalTicks: Number(statusDef.damageIntervalTicks ?? 10), nextDamageAtTick: tick + Number(statusDef.damageIntervalTicks ?? 10), damageType: 'pure' } : {}),
                  }];
                  const stackCount = (self.statusEffects ?? []).filter(
                    (status: any) => String(status.type ?? status.id ?? '') === statusId,
                  ).length;
                  const action = stackable
                    ? (statusId === 'freeze' ? 'freeze_applied' : 'status_stack_applied')
                    : 'status_applied';
                  record({
                    tick,
                    actor: 'monster',
                    action,
                    status: statusId,
                    target: 'character',
                    ...(stackable ? { stackCount } : {}),
                    expiresAtTick: tick + durationTicks,
                    durationTicks,
                    moveSpeedPenalty,
                    attackSpeedPenalty,
                    sourceSkillId: skillId,
                    statusStackable: stackable,
                  });
                }
              }
            }
          }
        }

      // A zero-cooldown skill can begin its next cast at this resolution boundary;
      // this preserves consecutive T2/T4/T6 timings without allowing a second
      // effect to resolve on the same tick. Positive cooldowns block this chain.
      if (monsterSkillToResolve && foe.hp > 0 && self.hp > 0
        && Number(foeCooldowns[`skill:${monsterSkillToResolve}`] ?? 0) <= 0
        && !hasStatus(foe, 'stun')) {
        const nextChoice = GambitEvaluator.evaluateGambitPage(monsterGambitPage, 'cast', foe, self, {});
        const nextSkillId = nextChoice?.action?.skillId ?? nextChoice?.action?.params?.skillId;
        if (nextChoice?.action?.id === 'use_skill' && String(nextSkillId ?? '') === monsterSkillToResolve) {
          const nextDef: any = monsterSkillDefs[monsterSkillToResolve] ?? {};
          const selfTarget = nextDef.target === 'self' || Number(nextDef.effect?.healPercentMaxHp ?? 0) > 0
            || monsterSkillToResolve === 'monster_skill_self_heal';
          const range = nextDef.ranged === true
            ? Math.max(0, Number(nextDef.maxRange ?? 7) - 1)
            : Math.max(0, Number(nextDef.maxRange ?? 1) - 1);
          const durationValue = nextDef.baseCastTicks == null ? BattleEngine.DEFAULT_MONSTER_CAST_TICKS : Number(nextDef.baseCastTicks);
          const duration = Number.isFinite(durationValue) ? Math.max(0, Math.floor(durationValue)) : BattleEngine.DEFAULT_MONSTER_CAST_TICKS;
          if ((selfTarget || distanceBetween() <= range) && duration > 0) {
            pendingMonsterCast = { skillId: monsterSkillToResolve, castStartedAtTick: tick, resolutionTick: tick + duration };
          }
        }
      }

      // ===== TICK HOUSEKEEPING =====
      if ((self.attackLockTicks ?? 0) > 0) self.attackLockTicks = (self.attackLockTicks as number) - 1;
      if ((self.castLockTicks ?? 0) > 0) self.castLockTicks = (self.castLockTicks as number) - 1;
      self.foodBuffs = (self.foodBuffs ?? []).map((buff: any) => ({ ...buff, remainingTicks: Math.max(0, Number(buff.remainingTicks ?? 0) - 1) })).filter((buff: any) => buff.remainingTicks > 0);
      self.foodBuffTicksRemaining = Math.max(0, ...(self.foodBuffs ?? []).map((buff: any) => Number(buff.remainingTicks ?? 0)));
      for (const itemId of Object.keys(self.foodDigestRemainingTicksByItem ?? {})) {
        const remaining = self.foodDigestRemainingTicksByItem?.[itemId] ?? 0;
        if (remaining > 0) self.foodDigestRemainingTicksByItem![itemId] = Math.max(0, remaining - 1);
      }
      // A combatant at 0 HP is out of the fight: regen must not resurrect it
      // (otherwise a lethal hit is undone by the same tick's housekeeping).
      if (foe.hp > 0 && (tick + 1) % 20 === 0) {
        const beforeMonsterSpRegen = foe.sp;
        foe.sp = Math.min(foe.maxSp, foe.sp + Number(foe.spRegenPerTenTicks ?? 2));
        if (foe.sp > beforeMonsterSpRegen) record({ tick, actor: 'monster', action: 'sp_regen', target: 'monster', resource: 'SP', amount: foe.sp - beforeMonsterSpRegen });
      }
      if (self.hp > 0 && (regenTickOffset + tick + 1) % 20 === 0) {
        const activeFoodBuffs = (self.foodBuffs ?? []).filter((buff: any) => Number(buff.remainingTicks ?? 0) > 0);
        const foodHpRegen = activeFoodBuffs.reduce((sum: number, buff: any) => sum + Number(buff.hpRegenPerTenTicks ?? 0), 0);
        const foodSpRegen = activeFoodBuffs.reduce((sum: number, buff: any) => sum + Number(buff.spRegenPerTenTicks ?? 0), 0);
        const hpBefore = self.hp;
        const spBefore = self.sp;
        self.hp = Math.min(self.maxHp, self.hp + self.hpRegenPerTenTicks + foodHpRegen);
        self.sp = Math.min(self.maxSp, self.sp + self.spRegenPerTenTicks + foodSpRegen);
        const hpRegenerated = self.hp - hpBefore;
        const spRegenerated = self.sp - spBefore;
        if (hpRegenerated > 0) record({ tick, actor: 'character', action: 'regen', resource: 'HP', amount: hpRegenerated });
        if (spRegenerated > 0) record({ tick, actor: 'character', action: 'regen', resource: 'MP', amount: spRegenerated });
      }

      // Timed movement debuffs and deterministic post-action movement phase.
      for (const unit of [self, foe]) {
        const statuses = unit.statusEffects ?? [];
        const statusPenalty = statuses.reduce((total: number, status: any) => {
          const statusId = String(status.type ?? status.id ?? '');
          const statusDef = statusEffectDefs[statusId] ?? {};
          const penalty = Number(
            status.moveSpeedPenalty
            ?? statusDef.moveSpeedPenaltyPerStack
            ?? statusDef.moveSpeedPenalty
            ?? 0,
          );
          return total + Math.max(0, penalty);
        }, 0);
        const baseSpeed = Number(unit.moveSpeedBase ?? unit.moveSpeed ?? 0);
        const moveSpeedMultiplier = statuses.reduce((multiplier: number, status: any) => {
          const statusId = String(status.type ?? status.id ?? '');
          const statusDef = statusEffectDefs[statusId] ?? {};
          return multiplier * Math.max(0, Number(status.moveSpeedMultiplier ?? statusDef.moveSpeedMultiplier ?? 1));
        }, 1);
        unit.moveSpeed = Math.max(0, (baseSpeed - statusPenalty) * moveSpeedMultiplier * statusSpeedMultiplier('move', statuses, statusEffectDefs));
      }
      refreshApproachIntent(self, foe, normalizedGambitPage, inventory, itemDefinitions);
      refreshApproachIntent(foe, self, monsterGambitPage, {}, {});
      for (const [unit, target, actor] of [[self, foe, 'character'], [foe, self, 'monster']] as Array<[CombatantSnapshot, CombatantSnapshot, string]>) {
        if (tick > 0) unit.movementGauge = Number(unit.movementGauge ?? 0) + Number(unit.moveSpeed ?? 0);
        if (!unit.movementIntent || target.hp <= 0 || hasStatus(unit, 'stun') || unit.canMove === false) { unit.movementIntent = false; continue; }
        const range = Number(unit.movementIntentRange ?? unit.basicAttackRange ?? 0);
        if (distanceBetween() <= range) { unit.movementIntent = false; unit.movementIntentRange = undefined; continue; }
        // Resolve at most one lane space per 500 ms tick. Consume exactly one
        // 200-point movement unit and retain all overflow for subsequent ticks;
        // unlike teleport/push skills, ordinary movement never skips a space.
        if (tick > 0 && Number(unit.movementGauge) >= 200) {
          unit.movementGauge = Number(unit.movementGauge) - 200;
          const fromPosition = Number(unit.position ?? 0);
          const direction = Number(target.position ?? 0) > fromPosition ? 1 : -1;
          const toPosition = fromPosition + direction;
          if (toPosition >= 0 && toPosition <= 7 && toPosition !== Number(target.position)) {
            const distanceBefore = distanceBetween();
            unit.position = toPosition;
            record({ tick, actor, action: 'move', fromPosition, toPosition, spacesMoved: 1, direction: toPosition > fromPosition ? 'right' : 'left', distanceBefore, distanceAfter: distanceBetween(), moveSpeed: unit.moveSpeed, reason: 'approach_out_of_range_action' });
          }
        }
      }

      tick += 1;
      if (options.stopAfterTick !== undefined && tick > Math.max(0, Math.floor(options.stopAfterTick))) {
        stoppedAtCheckpoint = self.hp > 0 && foe.hp > 0;
        break;
      }
    }

    // A checkpoint is state only, not a battle result. Its placeholder outcome is never rewarded.
    const outcome: 'win' | 'loss' = foe.hp <= 0 && self.hp > 0 ? 'win' : 'loss';

    return {
      outcome,
      durationTicks: tick,
      log: {
        header: {
          balanceRulesVersion: options.balanceRulesVersion ?? 1,
          monsterId: monsterDefinition?.id ?? null,
          seedUsed: seed,
          characterSnapshot: { ...characterSnapshot, position: startingPositions.character, combatStyle: startingStyles.character, basicAttackDamageType: self.basicAttackDamageType, basicAttackRange: self.basicAttackRange, moveSpeedBase: startingMoveSpeeds.character, moveSpeed: startingMoveSpeeds.character, movementGauge: 0 },
          monsterSnapshot: { ...BattleEngine.buildMonsterSnapshot(monsterDefinition), position: startingPositions.monster, combatStyle: startingStyles.monster, basicAttackDamageType: foe.basicAttackDamageType, basicAttackRange: foe.basicAttackRange, moveSpeedBase: startingMoveSpeeds.monster, moveSpeed: startingMoveSpeeds.monster, movementGauge: 0 },
        },
        events,
        finalPositions: { character: Number(self.position), monster: Number(foe.position) },
        outcome,
        durationTicks: tick,
      },
      hpAfter: self.hp,
      spAfter: self.sp,
      inventoryAfter: inventory,
      itemsConsumed,
      foodBuffAfter: (self.foodBuffs ?? []).length > 0
        ? [...(self.foodBuffs ?? [])].sort((a: any, b: any) => Number(b.remainingTicks ?? 0) - Number(a.remainingTicks ?? 0))[0]
        : undefined,
      foodBuffsAfter: (self.foodBuffs ?? []).map((buff: any) => ({ ...buff })),
      foodDigestRemainingTicksByItem: { ...(self.foodDigestRemainingTicksByItem ?? {}) },
      statusEffectsAfter: (self.statusEffects ?? []).map((status: any) => ({ ...status })),
      cooldownsAfter: { ...cooldowns },
      checkpoint: options.stopAfterTick !== undefined ? {
        tick: Math.max(0, tick - 1), hp: self.hp, sp: self.sp, monsterHp: foe.hp, monsterSp: foe.sp,
        statusEffects: (self.statusEffects ?? []).map((status: any) => ({ ...status })),
        monsterStatusEffects: (foe.statusEffects ?? []).map((status: any) => ({ ...status })),
        cooldowns: { ...(self.cooldowns ?? {}) },
        foodBuffs: (self.foodBuffs ?? []).map((buff: any) => ({ ...buff })),
        foodDigestRemainingTicksByItem: { ...(self.foodDigestRemainingTicksByItem ?? {}) },
        inventoryAfter: { ...inventory },
        battleEnded: !stoppedAtCheckpoint,
      } : undefined,
    };
  }
}

export default BattleEngine;

export { projectStatusTimeline } from './status-timeline';
export type { ProjectedStatusStack } from './status-timeline';

export * from './grid';
export * from './actors';
export * from './targeting';
export * from './ranks';
export * from './foe-aura';
export * from './magic-defense';
export * from './souls';
export * from './worn-statuses';
export * from './servant';
export * from './group-simulator';
export * from './tournament-bombs';
export * from './encounter-composition';
export * from './group-rewards';
export * from './group-flee';
export * from './legacy-adapter';
export * from './solo-adapter';
export * from './item-target';

export * from './combat-timers';
