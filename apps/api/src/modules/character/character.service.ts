import { notifyPartyProfile } from './party-profile-notification';
import { selectEmblem } from './account-emblems';
import { paidRename } from './account-paid-rename';
import { paidStylist } from './account-paid-stylist';
import { TownRosterService } from '../presence/town-roster.service';
import { purchaseExpansion, type ExpansionKind } from './account-expansions';
import { grantIntroTokens } from './account-intro-grant';
import { creditSoulTokens } from './account-wallet';
import { User } from '@/database/entities/user.entity';
import { professionLevelForXp } from '@nanommo/shared';
import { containsProhibitedLanguage } from '../moderation/language-filter';
import { equipmentAffinity, elementalResistances, combatCooldownDurations } from '@nanommo/shared';
import { Injectable, BadRequestException, NotFoundException, Logger, ConflictException, ForbiddenException, forwardRef, Inject, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Character, WeaponProficiency, GambitPage, EquippedItem, InventoryItem, BattleQueueEntry } from '@/database/entities';
import { CharacterDto, Attribute, WeaponType, BattleEngine, effectiveWeaponAttack, sumAttributeBonuses, applyAttributeBonuses, masteryPassiveAttributeBonuses, type AttributeBonuses, effectiveFoodStatValue } from '@nanommo/shared';
import { DataService } from '../data/data.service';
import { addEssenceStats, effectiveItemDefinition, movementEquipment, rolledStatValue, calculateWorldMoveSpeed } from '@nanommo/shared';
import { essenceDefinitions, grantedSkills, wornEssences } from '../equipment/worn-essences';
import { heightBandFromCm, heightAttributeAdjustment, validateAppearanceInput, type AppearanceInput, type HeightBand } from '@nanommo/shared';
import { BattleService } from '../battle/battle.service';
import { TournamentGambitPage } from '../../database/entities/tournament-gambit-page.entity';

@Injectable()
export class CharacterService {
  private readonly logger = new Logger(CharacterService.name);

  constructor(
    @InjectRepository(Character)
    private characterRepository: Repository<Character>,
    @InjectRepository(WeaponProficiency)
    private weaponProficiencyRepository: Repository<WeaponProficiency>,
    @InjectRepository(GambitPage)
    private gambitPageRepository: Repository<GambitPage>,
    @InjectRepository(EquippedItem)
    private equippedItemRepository: Repository<EquippedItem>,
    @InjectRepository(InventoryItem)
    private inventoryItemRepository: Repository<InventoryItem>,
    private dataService: DataService,
    @Inject(forwardRef(() => BattleService))
    private battleService: BattleService,
    @Optional() private readonly townRoster?: TownRosterService,
  ) {}

  async buyExpansion(userId: string, kind: ExpansionKind, requestId: string): Promise<CharacterDto> {
    const character = await this.getCharacterByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    await this.characterRepository.manager.transaction(manager => purchaseExpansion(manager, character.id, kind, requestId));
    return this.getCharacterDtoById(character.id);
  }

  async buyRename(userId: string, name: string, requestId: string): Promise<CharacterDto> {
    const character = await this.getCharacterByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    await this.characterRepository.manager.transaction(async manager => { await paidRename(manager, character.id, name, requestId); await notifyPartyProfile(manager, character.id); });
    try { await this.townRoster?.refresh(character.id); } catch (error) { this.logger.warn(`Town roster refresh failed after rename: ${error}`); }
    return this.getCharacterDtoById(character.id);
  }

  async buyStylist(userId: string, input: { hair: number; hairColor: number }, requestId: string): Promise<CharacterDto> {
    const character = await this.getCharacterByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    await this.characterRepository.manager.transaction(async manager => { await paidStylist(manager, character.id, input, requestId, this.dataService.getAppearanceCatalog()); await notifyPartyProfile(manager, character.id); });
    try { await this.townRoster?.refresh(character.id); } catch (error) { this.logger.warn(`Town roster refresh failed after stylist: ${error}`); }
    return this.getCharacterDtoById(character.id);
  }

  async setEmblem(userId: string, emblem: string | null): Promise<CharacterDto> {
    const character = await this.getCharacterByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    await this.characterRepository.manager.transaction(async manager => { await selectEmblem(manager, character.id, emblem); await notifyPartyProfile(manager, character.id); });
    try { await this.townRoster?.refresh(character.id); } catch (error) { this.logger.warn(`Town roster refresh failed after emblem change: ${error}`); }
    return this.getCharacterDtoById(character.id);
  }

  private readonly NAME_PATTERN = /^[a-zA-Z0-9]{3,16}$/;

  private validateName(name: string): void {
    if (!this.NAME_PATTERN.test(name)) {
      throw new BadRequestException('Character name must be 3-16 alphanumeric characters');
    }
  }

  private buildEquipmentStats(equipped: EquippedItem[]) {
    const equipment = {
      def: 0,
      mdefPercent: 0,
      maxHp: 0,
      maxSp: 0,
      weaponFixedAtk: 0,
      weaponFixedMatk: 0,
      accuracyModifier: 0,
      evasionModifier: 0,
      criticalChanceModifier: 0,
      attackSpeedModifier: 0,
      castTimeReductionModifier: 0,
      accuracyMultiplier: 1,
      statBonus: { STR: 0, AGI: 0, DEX: 0, VIT: 0, INT: 0, LUK: 0 },
    };
    for (const row of equipped) {
      const baseItem = this.dataService.getItemById(row.itemId);
      if (!baseItem || baseItem.type !== 'equipment') continue;
      const item = effectiveItemDefinition(baseItem, row.instanceData);
      equipment.def += Number(item.fixedStats?.def ?? 0);
      equipment.mdefPercent += Number(item.fixedStats?.mdefPercent ?? 0);
      equipment.maxHp += Number(item.fixedStats?.maxHp ?? 0);
      equipment.maxSp += Number(item.fixedStats?.maxSp ?? 0);
      if (row.slot === 'mainHand' || row.slot === 'offHand') {
        equipment.weaponFixedAtk += effectiveWeaponAttack(item, row.slot);
        if (row.slot === 'mainHand') equipment.weaponFixedMatk += Number(item.fixedStats?.matk ?? 0);
      }
      if (item.weaponType === 'bow') equipment.accuracyMultiplier *= 0.5;
      for (const [key, value] of Object.entries(item.fixedStats?.statBonus ?? {})) {
        if (key in equipment.statBonus && typeof value === 'number') (equipment.statBonus as any)[key] += value;
      }
      const rolledAttribute = row.instanceData?.rolledAttribute as keyof typeof equipment.statBonus | undefined;
      const rolledValue = Number(row.instanceData?.rolledValue ?? 0);
      if (rolledAttribute && rolledValue > 0 && rolledAttribute in equipment.statBonus) {
        (equipment.statBonus as any)[rolledAttribute] += rolledValue;
      }
      equipment.maxHp += rolledStatValue(row.instanceData, 'hp');
      equipment.maxSp += rolledStatValue(row.instanceData, 'sp');
      equipment.def += rolledStatValue(row.instanceData, 'defense');
      const rolledAtk = rolledStatValue(row.instanceData, 'atk');
      equipment.weaponFixedAtk += row.slot === 'offHand' && item.weaponType && !['shield', 'rune'].includes(String(item.weaponType)) ? Math.floor(rolledAtk / 2) : rolledAtk;
      if (row.slot === 'mainHand') equipment.weaponFixedMatk += rolledStatValue(row.instanceData, 'matk');
      equipment.accuracyModifier += rolledStatValue(row.instanceData, 'accuracy');
      equipment.evasionModifier += rolledStatValue(row.instanceData, 'evasion');
      equipment.criticalChanceModifier += rolledStatValue(row.instanceData, 'criticalPercent');
      equipment.attackSpeedModifier += rolledStatValue(row.instanceData, 'atkSpeed');
      equipment.castTimeReductionModifier += rolledStatValue(row.instanceData, 'castTimeReduction');
    }
    addEssenceStats(equipment, wornEssences(this.dataService, equipped).stats);
    equipment.mdefPercent = Math.min(100, Math.max(0, equipment.mdefPercent));
    return equipment;
  }

  /**
   * Learned skill definitions for the character's equipped weapon
   * categories — the same equipped-weapon gate BattleService applies
   * when building immutable combat snapshots.
   */
  private async buildLearnedSkillDefs(characterId: string, equipped: EquippedItem[]): Promise<Record<string, any>> {
    const weaponTypes: string[] = [];
    for (const row of equipped) {
      if (row.slot !== 'mainHand' && row.slot !== 'offHand') continue;
      const def = this.dataService.getItemById(row.itemId);
      if (def?.weaponType && !weaponTypes.includes(def.weaponType)) weaponTypes.push(def.weaponType);
    }
    if (weaponTypes.length === 0) return {};
    const proficiencyRows = await this.weaponProficiencyRepository.find({ where: { characterId } });
    const skillDefs: Record<string, any> = {};
    for (const weaponType of weaponTypes) {
      const ranks = proficiencyRows.find((row) => row.weaponType === weaponType)?.skillRanks ?? {};
      for (const skill of this.dataService.getSkillsForWeapon(weaponType)) {
        const rank = Math.max(0, Math.floor(Number(ranks[skill.id] ?? 0)));
        if (rank < 1) continue;
        skillDefs[skill.id] = { ...skill, masteryRank: rank };
      }
    }
    return skillDefs;
  }

  /**
   * The authoritative non-base attribute contribution (SPEC §17):
   * every modifier source — equipment stat bonuses plus learned
   * mastery passives — aggregated into one total bonus.
   */
  private async buildTotalAttributeBonuses(characterId: string, equipped: EquippedItem[], equipmentStatBonus: Record<string, number>): Promise<AttributeBonuses> {
    const skillDefs = await this.buildLearnedSkillDefs(characterId, equipped);
    return sumAttributeBonuses(equipmentStatBonus, masteryPassiveAttributeBonuses(skillDefs));
  }

  /**
   * Validates a client appearance payload against the catalogue and derives the
   * server-authoritative height band and its one-time STR/LUK adjustment.
   */
  private resolveAppearance(input: unknown): AppearanceInput & { height: HeightBand; adjustment: { str: number; luk: number } } {
    const errors = validateAppearanceInput(input, this.dataService.getAppearanceCatalog());
    if (errors.length) throw new BadRequestException({ message: 'Invalid character appearance', errors });
    const { sex, heightCm, appearance } = input as AppearanceInput;
    const height = heightBandFromCm(heightCm);
    return { sex, heightCm, appearance: { ...appearance }, height, adjustment: heightAttributeAdjustment(height) };
  }

  async createCharacter(userId: string, name: string, dominantHand: 'right' | 'left', appearanceInput: AppearanceInput): Promise<CharacterDto> {
    this.validateName(name);
    if (containsProhibitedLanguage(name, true)) throw new BadRequestException('PROHIBITED_CHARACTER_NAME');
    if (dominantHand !== 'right' && dominantHand !== 'left') throw new BadRequestException('dominantHand must be right or left');
    const look = this.resolveAppearance(appearanceInput);

    const savedCharacter = await this.characterRepository.manager.transaction(async manager => {
      const user = await manager.getRepository(User).findOne({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new NotFoundException('User not found');
      const characterRepository = manager.getRepository(Character);
      const equippedItemRepository = manager.getRepository(EquippedItem);
      const inventoryItemRepository = manager.getRepository(InventoryItem);
      const weaponProficiencyRepository = manager.getRepository(WeaponProficiency);
      const gambitPageRepository = manager.getRepository(GambitPage);
    const existing = await characterRepository.findOne({
      where: { userId },
    });

    if (existing) {
      throw new BadRequestException('Character already exists for this user');
    }

    const duplicateName = await characterRepository.findOne({
      where: { name },
    });

    if (duplicateName) {
      throw new ConflictException('Character name already in use');
    }

    const str = 5 + look.adjustment.str;
    const luk = 5 + look.adjustment.luk;
    const baseStats = BattleEngine.calculateDerivedStats(1, {
      str, agi: 5, dex: 5, vit: 5, int: 5, luk,
    }, {});

    const character = characterRepository.create({
      userId,
      name,
      dominantHand,
      sex: look.sex,
      height: look.height,
      heightCm: look.heightCm,
      appearance: look.appearance,
      knownItemIds: this.dataService.getNpcVendor()?.sellStock?.map((row: any) => row.itemId) ?? [],
      level: 1,
      xp: 0,
      unspentAttributePoints: 0,
      str,
      agi: 5,
      dex: 5,
      vit: 5,
      int: 5,
      luk,
      gold: 0,
      hpCurrent: baseStats.maxHp,
      spCurrent: baseStats.maxSp,
      status: 'town',
      currentMapId: 'map_town',
      savedTownMapId: 'map_town',
      discoveredMapIds: ['map_town'],
      diet: [],
      dietLevels: {},
      autoFeed: false,
      lastSeenAt: new Date(),
      regenAnchorAt: new Date(),
      resourceRegenAt: new Date(),
      consumableCooldowns: {},
    });

    const savedCharacter = await characterRepository.save(character);
    await grantIntroTokens(manager, userId);

    // Every new character starts with the canonical starter Knife equipped.
    // Dagger is one-handed and uses the semantic mainHand slot regardless of
    // the character's dominant-hand presentation preference.
    await equippedItemRepository.save(equippedItemRepository.create({
      characterId: savedCharacter.id,
      slot: 'mainHand',
      itemId: 'equip_knife',
      instanceData: null,
    }));

    await inventoryItemRepository.save([
      inventoryItemRepository.create({
        characterId: savedCharacter.id,
        location: 'inventory',
        slotIndex: 0,
        itemId: 'pot_hp_small',
        quantity: 50,
      }),
      inventoryItemRepository.create({
        characterId: savedCharacter.id,
        location: 'inventory',
        slotIndex: 1,
        itemId: 'food_bread',
        quantity: 5,
      }),
    ]);

    const weaponTypes: WeaponType[] = [
      WeaponType.SWORD,
      WeaponType.GREATSWORD,
      WeaponType.DAGGER,
      WeaponType.BOW,
      WeaponType.STAFF,
      WeaponType.ROD,
      WeaponType.SHIELD,
      'rune' as any,
    ];

    for (const weaponType of weaponTypes) {
      const proficiency = weaponProficiencyRepository.create({
        characterId: savedCharacter.id,
        weaponType,
        level: 0,
        xp: 0,
        spentSkillPoints: 0,
        skillRanks: {},
      });
      await weaponProficiencyRepository.save(proficiency);
    }

    let firstGambitPageId: string | undefined;
    for (let slotIndex = 0; slotIndex < 3 + Number(user.gambitExtraPages); slotIndex++) {
      const gambitPage = gambitPageRepository.create({
        characterId: savedCharacter.id,
        slotIndex,
        title: slotIndex === 0 ? 'Default Gambit' : `Page ${slotIndex + 1}`,
        lines: slotIndex === 0 ? [
          { priority: 1, conditions: [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 30 } }], action: { id: 'use_item', params: { itemId: 'pot_hp_small' } }, enabled: true },
          { priority: 2, conditions: [{ id: 'always' }], action: { id: 'attack' }, enabled: true },
        ] : [],
      });
      const savedGambitPage = await gambitPageRepository.save(gambitPage);
      if (slotIndex === 0) {
        firstGambitPageId = savedGambitPage.id;
        await gambitPageRepository.manager.getRepository(TournamentGambitPage).save({
          characterId: savedCharacter.id, lines: savedGambitPage.lines,
        });
      }
    }

    savedCharacter.activeGambitPageId = firstGambitPageId;
    await characterRepository.save(savedCharacter);

    return savedCharacter;
    });

    return await this.toDto(savedCharacter);
  }

  /**
   * One-time appearance save for a character created before the 3D creator.
   * The write is a single conditional UPDATE (`"appearance" IS NULL`), so a
   * retry or a second tab can never apply the height adjustment twice.
   */
  async setAppearance(userId: string, appearanceInput: AppearanceInput): Promise<CharacterDto> {
    const look = this.resolveAppearance(appearanceInput);
    const character = await this.getCharacterByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    if (character.appearance != null) throw new ConflictException('Character appearance is already set');

    await this.battleService.runFutureCombatMutation(character.id, async () => {
      // Appearance is deliberately excluded from generic ORM saves, so stale
      // Character entities cannot undo a paid stylist change. Claim it explicitly.
      const claimed = await this.characterRepository.query(`WITH claimed AS (
        UPDATE characters SET sex=$2, height=$3, "heightCm"=$4, appearance=$5::jsonb,
          str=str+$6, luk=luk+$7, "stateVersion"="stateVersion"+1
        WHERE id=$1 AND appearance IS NULL RETURNING id
      ) SELECT id FROM claimed`, [character.id, look.sex, look.height, look.heightCm, JSON.stringify(look.appearance), look.adjustment.str, look.adjustment.luk]);
      if (!claimed.length) throw new ConflictException('Character appearance is already set');
    });

    const saved = await this.getCharacterById(character.id);
    if (!saved) throw new NotFoundException('Character not found');
    return this.toDto(saved);
  }

  private async reconcileProfessionLevels(character: Character | null): Promise<Character | null> {
    if (!character) return null;
    const changes: Record<string, number> = {};
    for (const profession of ['cooking', 'alchemy', 'blacksmith']) {
      const field = profession + 'Level';
      const level = Math.max(Number((character as any)[field] ?? 1), professionLevelForXp(Number((character as any)[profession + 'Xp'] ?? 0)));
      if (level !== Number((character as any)[field] ?? 1)) { changes[field] = level; (character as any)[field] = level; }
    }
    if (Object.keys(changes).length) {
      const entries = Object.entries(changes);
      await this.characterRepository.query('UPDATE characters SET ' + entries.map(([field], i) => '"' + field.replace('Level', '_level') + '"=GREATEST("' + field.replace('Level', '_level') + '",$' + (i + 2) + ')').join(',') + ' WHERE id=$1', [character.id, ...entries.map(([, level]) => level)]);
    }
    return character;
  }

  async getCharacterByUserId(userId: string): Promise<Character | null> {
    return this.reconcileProfessionLevels(await this.characterRepository.findOne({ where: { userId } }));
  }

  async getCharacterById(characterId: string): Promise<Character | null> {
    return this.reconcileProfessionLevels(await this.characterRepository.findOne({ where: { id: characterId } }));
  }

  async getWeaponProficiencyByUserId(userId: string): Promise<Array<{ weaponType: string; level: number; xp: number; spentSkillPoints: number; skillRanks: Record<string, number> }>> {
    const character = await this.getCharacterByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    const rows = await this.weaponProficiencyRepository.find({ where: { characterId: character.id } });
    return rows.map((row) => ({ weaponType: row.weaponType, level: row.level, xp: Number(row.xp), spentSkillPoints: row.spentSkillPoints, skillRanks: row.skillRanks ?? {} }));
  }

  async applyMasteryRanks(userId: string, category: string, targetRanks: Record<string, number>): Promise<{ category: string; level: number; xp: number; spentSkillPoints: number; skillRanks: Record<string, number> }> {
    const character = await this.getCharacterByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    if (!targetRanks || typeof targetRanks !== 'object' || Array.isArray(targetRanks)) throw new BadRequestException('targetRanks must be an object');
    const skills = this.dataService.getSkillsForWeapon(category).filter((entry: any) => !entry.hidden && !entry.deprecated);
    if (!['sword','greatsword','dagger','bow','staff','rod','shield','rune'].includes(category)) throw new BadRequestException('Unknown Mastery category');
    const allowed = new Map(skills.map((skill: any) => [skill.id, skill]));
    const ranks: Record<string, number> = {};
    for (const [id, value] of Object.entries(targetRanks)) {
      const skill: any = allowed.get(id); const rank = Number(value);
      if (!skill || !Number.isInteger(rank) || rank < 0 || rank > Number(skill.maxRank ?? 5)) throw new BadRequestException(`Invalid target rank for ${id}`);
      if (rank > 0) ranks[id] = rank;
    }
    const spent = Object.values(ranks).reduce((sum, rank) => sum + rank, 0);
    return this.battleService.runFutureCombatMutation(character.id, async () => this.weaponProficiencyRepository.manager.transaction(async (manager) => {
      const repo = manager.getRepository(WeaponProficiency);
      const row = await repo.findOne({ where: { characterId: character.id, weaponType: category }, lock: { mode: 'pessimistic_write' } });
      if (!row) throw new NotFoundException('Mastery category not found');
      if (spent > Number(row.level)) throw new BadRequestException('Target ranks exceed available Mastery points');
      for (const [id, rank] of Object.entries(ranks)) {
        const skill: any = allowed.get(id);
        if (skill.prerequisite && Number(ranks[skill.prerequisite.skillId] ?? 0) < Number(skill.prerequisite.rank)) throw new BadRequestException(`Prerequisite not met for ${id}`);
      }
      row.skillRanks = ranks; row.spentSkillPoints = spent;
      const saved = await repo.save(row);
      return { category, level: saved.level, xp: Number(saved.xp), spentSkillPoints: saved.spentSkillPoints, skillRanks: saved.skillRanks ?? {} };
    }));
  }

  async resetMasteryForCharacterName(characterName: string): Promise<{ characterName: string; categoriesReset: number; preservedProgress: true }> {
    const matches = await this.characterRepository.find({ where: { name: characterName }, take: 2 });
    if (matches.length === 0) throw new NotFoundException('Character not found');
    if (matches.length > 1) throw new BadRequestException('Character name is ambiguous; no data was changed');
    const character = matches[0];
    return this.weaponProficiencyRepository.manager.transaction(async (manager) => {
      const repo = manager.getRepository(WeaponProficiency);
      const rows = await repo.find({ where: { characterId: character.id }, lock: { mode: 'pessimistic_write' } });
      const categories = ['sword', 'greatsword', 'dagger', 'bow', 'staff', 'rod', 'shield', 'rune'];
      const existing = new Set(rows.map((row) => row.weaponType));
      for (const category of categories) {
        if (existing.has(category)) continue;
        rows.push(repo.create({ characterId: character.id, weaponType: category, level: 0, xp: 0, skillRanks: {}, spentSkillPoints: 0 }));
      }
      for (const row of rows) { row.skillRanks = {}; row.spentSkillPoints = 0; }
      await repo.save(rows);
      this.logger.warn(`Mastery tree reset for ${character.name}; XP and levels preserved`);
      return { characterName: character.name, categoriesReset: rows.length, preservedProgress: true as const };
    });
  }

  /**
   * GM grant (`/give-st`): credits the account of the character with that exact name and pushes its snapshot, so an
   * open game shows the new balance at once. No relog needed: the balance lives only in the database and the credit is
   * one atomic UPDATE (see `creditSoulTokens`); there is no in-memory copy that a later save could overwrite or replay.
   */
  async grantSoulTokensForCharacterName(characterName: string, amount: number): Promise<{ characterName: string; balance: number }> {
    const matches = await this.characterRepository.find({ where: { name: characterName }, take: 2 });
    if (matches.length === 0) throw new NotFoundException('Character not found');
    if (matches.length > 1) throw new BadRequestException('Character name is ambiguous; no data was changed');
    const character = matches[0];
    const balance = await this.characterRepository.manager.transaction(async (manager) => {
      const credited = await creditSoulTokens(manager, character.userId, amount);
      await manager.query('UPDATE characters SET "stateVersion"="stateVersion"+1 WHERE id=$1', [character.id]);
      return credited;
    });
    this.logger.warn(`Soul Tokens granted by GM: ${character.name} (${character.id}) +${amount} -> ${balance}`);
    try { await this.battleService.publishQueueUpdated(character.id); }
    catch (error) { this.logger.warn(`Soul Token grant snapshot not pushed for ${character.id}: ${error instanceof Error ? error.message : String(error)}`); }
    return { characterName: character.name, balance };
  }

  async setAutoFeed(characterId: string, enabled: boolean): Promise<CharacterDto> {
    const character = await this.getCharacterById(characterId);
    if (!character) throw new NotFoundException('Character not found');
    // Switching it on is earned by cooking; a character that already has it on keeps it.
    if (enabled === true && !character.autoFeed && !(Number(character.cookingXp ?? 0) > 0)) {
      throw new ForbiddenException({ code: 'AUTO_FEED_LOCKED', message: 'Cook something first to unlock Auto Feed.' });
    }
    character.autoFeed = enabled === true;
    await this.characterRepository.save(character);
    return this.toDto(character);
  }

  async spendAttributePoints(characterId: string, attributes: Partial<Record<Attribute, number>>): Promise<CharacterDto> {
    const character = await this.getCharacterById(characterId);
    if (!character) {
      throw new NotFoundException('Character not found');
    }

    if (attributes === null || typeof attributes !== 'object' || Array.isArray(attributes)) {
      throw new BadRequestException('attributes must be an object');
    }

    const totalToSpend = Object.values(attributes).reduce((sum, val) => sum + (val ?? 0), 0);
    if (totalToSpend > character.unspentAttributePoints) {
      throw new BadRequestException('Not enough unspent attribute points');
    }

    if (attributes.str) character.str += attributes.str;
    if (attributes.agi) character.agi += attributes.agi;
    if (attributes.dex) character.dex += attributes.dex;
    if (attributes.vit) character.vit += attributes.vit;
    if (attributes.int) character.int += attributes.int;
    if (attributes.luk) character.luk += attributes.luk;

    character.unspentAttributePoints -= totalToSpend;

    const saved = await this.battleService.runFutureCombatMutation(characterId, async () => {
      return this.characterRepository.save(character);
    });
    return await this.toDto(saved);
  }

  async getCharacterDtoByUserId(userId: string): Promise<CharacterDto | null> {
    const character = await this.getCharacterByUserId(userId);
    if (!character) return null;
    const settled = await this.applyOffBattleRegeneration(character.id);
    return this.toDto(settled?.character ?? character);
  }

  async readConsistentSnapshot<T extends object>(characterId: string, read: () => Promise<T>) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const character = await this.getCharacterDtoById(characterId);
      if (!character) return undefined;
      const state = await read();
      const persisted = await this.getCharacterById(characterId);
      if (persisted?.stateVersion === character.stateVersion) {
        return { ...state, character, stateVersion: character.stateVersion };
      }
    }
    return undefined;
  }

  async getCharacterDtoById(characterId: string): Promise<CharacterDto | null> {
    const character = await this.getCharacterById(characterId);
    if (!character) return null;
    return this.toDto(character);
  }

  async getDerivedStatsForCharacter(character: Character, manager?: EntityManager): Promise<{ maxHp: number; maxSp: number }> {
    const equipped = await (manager?.getRepository(EquippedItem) ?? this.equippedItemRepository).find({ where: { characterId: character.id } });
    const equipment = this.buildEquipmentStats(equipped);
    const attributeBonuses = await this.buildTotalAttributeBonuses(character.id, equipped, equipment.statBonus);
    const attrs = applyAttributeBonuses(character, attributeBonuses);
    const derived = BattleEngine.calculateDerivedStats(character.level, attrs, equipment);
    return { maxHp: derived.maxHp, maxSp: derived.maxSp };
  }

  /** Sum every food whose own digestion window is active at the requested instant. */
  private getFoodRegenAt(character: Character, atTime: number): { hp: number; sp: number; count: number; expiresAt: number } {
    const diet = Array.isArray((character as any).diet) ? (character as any).diet : [];
    let hp = 0; let sp = 0; let count = 0; let expiresAt = 0;
    for (const entry of diet) {
      const itemExpiry = Date.parse(String(entry?.digestUntil ?? ''));
      if (!entry?.itemId || !Number.isFinite(itemExpiry) || itemExpiry <= atTime) continue;
      const definition = this.dataService.getItemById(String(entry.itemId));
      if (definition?.effect?.type !== 'food_buff') continue;
      const level = Math.max(0, Math.min(3, Number(entry.dietLevel ?? 0)));
      hp += effectiveFoodStatValue(definition.effect.hpRegenPerTenTicks, level);
      sp += effectiveFoodStatValue(definition.effect.spRegenPerTenTicks, level);
      count += 1;
      expiresAt = Math.max(expiresAt, itemExpiry);
    }
    // Older rows can have an activeFoodBuff without a corresponding Diet row.
    const legacy = (character as any).activeFoodBuff;
    const legacyExpiry = legacy?.expiresAt ? Date.parse(String(legacy.expiresAt)) : 0;
    if (count === 0 && legacy && Number.isFinite(legacyExpiry) && legacyExpiry > atTime) {
      hp = Number(legacy.hpRegenPerTenTicks ?? 0);
      sp = Number(legacy.spRegenPerTenTicks ?? 0);
      count = 1;
      expiresAt = legacyExpiry;
    }
    return { hp, sp, count, expiresAt };
  }

  /**
   * Persist resource regeneration on the global 10-tick cadence, but only for
   * time outside authoritative battle intervals. A started unresolved battle
   * freezes this writer; the next pass after resolution skips its whole interval.
   */
  async applyOffBattleRegeneration(characterId: string): Promise<{ character: Character; resourcesChanged: boolean } | null> {
    return this.battleService.withCharacterQueueLock(characterId, () => this.characterRepository.manager.transaction(async (manager) => {
      const characterRepo = manager.getRepository(Character);
      const battleRepo = manager.getRepository(BattleQueueEntry);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) return null;

      const map = this.dataService.getMapById(character.currentMapId);
      if (!['town', 'grinding'].includes(String(character.status)) || !map || !['town', 'grind'].includes(String(map.type))) {
        return { character, resourcesChanged: false };
      }

      const now = Date.now();
      // Even an overdue unresolved row is still the authoritative active battle
      // until its resolver commits. Never overwrite its immutable HP/SP result.
      const startedBattle = await battleRepo.createQueryBuilder('battle')
        .where('battle."characterId" = :characterId', { characterId })
        .andWhere('battle."resolved" = false')
        .andWhere('battle."startAt" <= :now', { now: new Date(now) })
        .getOne();
      if (startedBattle) return { character, resourcesChanged: false };
      if(this.battleService.partyCoordinator?.() && (await manager.query('SELECT 1 FROM active_battle_participants WHERE \"characterId\"=$1 LIMIT 1',[characterId])).length) return {character,resourcesChanged:false};

      const anchorAt = character.regenAnchorAt?.getTime?.() ?? character.createdAt?.getTime?.() ?? now;
      const checkpointAt = character.resourceRegenAt?.getTime?.() ?? character.lastSeenAt?.getTime?.() ?? anchorAt;
      const endPeriod = Math.floor((now - anchorAt) / 10_000);
      const firstPeriod = Math.max(1, Math.floor((checkpointAt - anchorAt) / 10_000) + 1);
      if (endPeriod < firstPeriod) return { character, resourcesChanged: false };
      const lastBoundaryAt = anchorAt + endPeriod * 10_000;
      const battles = await battleRepo.createQueryBuilder('battle')
        .where('battle."characterId" = :characterId', { characterId })
        .andWhere('battle."startAt" < :endAt AND battle."endAt" > :startAt', {
          startAt: new Date(checkpointAt), endAt: new Date(lastBoundaryAt + 1),
        })
        .orderBy('battle."startAt"', 'ASC')
        .getMany();

      if(this.battleService.partyCoordinator?.()){const shared=await manager.query(`SELECT b."startAt",b."endAt" FROM shared_battles b JOIN shared_battle_participants p ON p."battleId"=b.id WHERE p."characterId"=$1 AND b."endAt">$2 AND b."startAt"<$3`,[characterId,new Date(checkpointAt),new Date(lastBoundaryAt+1)]);battles.push(...shared);}
      const equipped = await this.equippedItemRepository.find({ where: { characterId } });
      const equipment = this.buildEquipmentStats(equipped);
      const attributeBonuses = await this.buildTotalAttributeBonuses(characterId, equipped, equipment.statBonus);
      const attrs = applyAttributeBonuses(character, attributeBonuses);
      const derived = BattleEngine.calculateDerivedStats(character.level, attrs, equipment);
      const beforeHp = Number(character.hpCurrent);
      const beforeSp = Number(character.spCurrent);
      let hp = beforeHp;
      let sp = beforeSp;

      for (let period = firstPeriod; period <= endPeriod; period += 1) {
        const boundaryAt = anchorAt + period * 10_000;
        const occupiedByBattle = battles.some((battle) => {
          const startsAt = battle.startAt.getTime();
          const fleeCancelledAt = battle.cancellationReason === 'flee' && battle.cancelledAt
            ? battle.cancelledAt.getTime() : Number.POSITIVE_INFINITY;
          const effectiveEndAt = Math.min(battle.endAt.getTime(), fleeCancelledAt);
          // The final boundary belongs to the battle too: its simulation already
          // owned that tick (and suppresses regen if it ended in a knockout).
          // Otherwise a freshly respawned 1-HP Character could regen at that same tick.
          return startsAt <= boundaryAt && boundaryAt <= effectiveEndAt;
        });
        if (occupiedByBattle) continue;
        const food = this.getFoodRegenAt(character, boundaryAt);
        hp = Math.min(derived.maxHp, hp + derived.hpRegenPerTenTicks + food.hp);
        sp = Math.min(derived.maxSp, sp + derived.spRegenPerTenTicks + food.sp);
        if (hp >= derived.maxHp && sp >= derived.maxSp && !food.count) {
          // Skip old offline history only if no later battle could have caused
          // damage inside the unprocessed period; otherwise later regen matters.
          const latestFoodExpiry = Math.max(0, ...(Array.isArray(character.diet) ? character.diet : []).map((row: any) => Date.parse(String(row?.digestUntil ?? '')) || 0));
          const laterBattle = battles.some((battle) => {
            const startsAt = battle.startAt.getTime();
            const fleeCancelledAt = battle.cancellationReason === 'flee' && battle.cancelledAt
              ? battle.cancelledAt.getTime() : Number.POSITIVE_INFINITY;
            return startsAt > boundaryAt && startsAt <= lastBoundaryAt && Math.min(battle.endAt.getTime(), fleeCancelledAt) > boundaryAt;
          });
          if (latestFoodExpiry <= boundaryAt && !laterBattle) break;
        }
      }

      character.hpCurrent = Math.max(0, Math.floor(hp));
      character.spCurrent = Math.max(0, Math.floor(sp));
      character.resourceRegenAt = new Date(lastBoundaryAt);
      if (character.activeFoodBuff?.expiresAt && Date.parse(String(character.activeFoodBuff.expiresAt)) <= now) {
        character.activeFoodBuff = null;
      }
      const saved = await characterRepo.save(character);
      const resourcesChanged = Number(saved.hpCurrent) !== beforeHp || Number(saved.spCurrent) !== beforeSp;
      if (resourcesChanged) await this.battleService.partyCoordinator?.()?.notifyResourcesChanged([characterId], manager);
      return {
        character: saved,
        resourcesChanged,
      };
    }));
  }

  /** Run every recovery pulse so off-battle regeneration is server-driven, not dependent on refreshes. */
  async regenerateOffBattleResourcesForAll(): Promise<string[]> {
    const candidates = await this.characterRepository.find({ select: ['id', 'status', 'currentMapId'] });
    const updated: string[] = [];
    for (const candidate of candidates) {
      if (!['town', 'grinding'].includes(String(candidate.status))) continue;
      const map = this.dataService.getMapById(candidate.currentMapId);
      if (!map || !['town', 'grind'].includes(String(map.type))) continue;
      try {
        const result = await this.applyOffBattleRegeneration(candidate.id);
        if (result?.resourcesChanged) updated.push(candidate.id);
      } catch (error) {
        this.logger.warn(`Off-battle regeneration failed for ${candidate.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return updated;
  }

  private async toDto(character: Character): Promise<CharacterDto> {
    if (!Array.isArray(character.diet)) character.diet = [];
    if (!character.dietLevels) character.dietLevels = {};
    const activeDiet = character.diet;
    const foodState = this.getFoodRegenAt(character, Date.now());
    const equipped = await this.equippedItemRepository.find({ where: { characterId: character.id } });
    const equipment = this.buildEquipmentStats(equipped);
    const attributeBonuses = await this.buildTotalAttributeBonuses(character.id, equipped, equipment.statBonus);
    const attrs = applyAttributeBonuses(character, attributeBonuses);
    const derived = BattleEngine.calculateDerivedStats(character.level, attrs, equipment);
    const activeCooldownKeys = Object.keys(character.consumableCooldowns ?? {}).filter(key => Date.parse(String(character.consumableCooldowns[key])) > Date.now());
    const durations = activeCooldownKeys.some(key => key.startsWith('skill:'))
      ? await this.battleService.getCombatCooldownDurations(character.id) : combatCooldownDurations({});
    const account = await this.characterRepository.manager.getRepository(User).findOneBy({ id: character.userId });
    if (!account) throw new NotFoundException('User not found');
    return {
      id: character.id,
      userId: character.userId,
      name: character.name,
      dominantHand: character.dominantHand ?? 'right',
      sex: character.sex ?? null,
      height: character.height ?? null,
      heightCm: character.heightCm ?? null,
      appearance: character.appearance ?? null,
      knownItemIds: character.knownItemIds ?? [],
      level: character.level,
      xp: character.xp,
      xpToNext: this.dataService.getXpToNextLevel(character.level),
      unspentAttributePoints: character.unspentAttributePoints,
      str: character.str,
      agi: character.agi,
      dex: character.dex,
      vit: character.vit,
      int: character.int,
      luk: character.luk,
      attributeBonuses: {
        STR: attributeBonuses.STR,
        AGI: attributeBonuses.AGI,
        DEX: attributeBonuses.DEX,
        VIT: attributeBonuses.VIT,
        INT: attributeBonuses.INT,
        LUK: attributeBonuses.LUK,
      },
      gold: Number(character.gold),
      soulTokens: Number(account.soulTokens),
      inventoryCapacity: 50 + Number(account.inventoryExtraSlots),
      warehouseCapacity: 15 + Number(account.warehouseExtraSlots),
      gambitPageCapacity: 3 + Number(account.gambitExtraPages),
      ownedEmblems: account.emblems ?? [],
      selectedEmblem: character.selectedEmblem ?? null,
      hpCurrent: character.hpCurrent,
      spCurrent: character.spCurrent,
      maxHp: derived.maxHp,
      maxSp: derived.maxSp,
      attack: derived.atk,
      magicAttack: derived.matk,
      defense: derived.def,
      mdefPercent: derived.mdefPercent,
      elementalAffinity: equipmentAffinity(equipped.map(row => ({ ...row, definition: this.dataService.getItemById(row.itemId) }))),
      elementalResistances: elementalResistances(equipmentAffinity(equipped.map(row => ({ ...row, definition: this.dataService.getItemById(row.itemId) })))),
      grantedSkills: grantedSkills(this.dataService, wornEssences(this.dataService, equipped)),
      attackSpeed: derived.attackSpeed,
      castTimeReduction: derived.castTimeReduction,
      evasion: derived.evasion,
      accuracy: derived.accuracy,
      attributeAccuracyModifiers: {
        accuracyModifier: equipment.accuracyModifier,
        accuracyMultiplier: equipment.accuracyMultiplier,
      },
      hpRegenPerTenTicks: derived.hpRegenPerTenTicks,
      spRegenPerTenTicks: derived.spRegenPerTenTicks,
      criticalChance: derived.critChance,
      hungry: foodState.count <= 0,
      foodBuffExpiresAt: foodState.expiresAt > 0 ? new Date(foodState.expiresAt) : undefined,
      diet: activeDiet,
      dietLevels: character.dietLevels ?? {},
      autoFeed: character.autoFeed === true,
      currentMapId: character.currentMapId,
      savedTownMapId: character.savedTownMapId ?? null,
      lastGrindStance: character.lastGrindStance === 'gathering' ? 'gathering' : 'hunting',
      travelIntent: character.travelIntent ?? null,
      gatheringLevel: Math.max(1, Number(character.gatheringLevel ?? 1)),
      gatheringXp: Math.max(0, Number(character.gatheringXp ?? 0)),
      cookingLevel: Math.max(1, Number(character.cookingLevel ?? 1)),
      cookingXp: Math.max(0, Number(character.cookingXp ?? 0)),
      cookingSession: character.cookingSession ?? null,
      alchemyLevel: Math.max(1, Number(character.alchemyLevel ?? 1)),
      alchemyXp: Math.max(0, Number(character.alchemyXp ?? 0)),
      blacksmithLevel: Math.max(1, Number(character.blacksmithLevel ?? 1)),
      blacksmithXp: Math.max(0, Number(character.blacksmithXp ?? 0)),
      craftingSession: character.craftingSession ?? null,
      moveSpeed: calculateWorldMoveSpeed(character, movementEquipment(equipped, essenceDefinitions(this.dataService)), character.activeTempBuffs ?? [], character.statusEffects ?? []),
      gatheringCycle: character.gatheringCycle ?? { progress: 0, cycleIndex: 0, varianceSeconds: null, lastUpdatedAt: null },
      encounterCycle: character.encounterCycle ?? { cycleIndex: 0, nextAt: null },
      fleeAttemptIndex: Math.max(0, Number(character.fleeAttemptIndex ?? 0)),
      fleeNextAttemptAt: character.fleeNextAttemptAt ?? null,
      pendingMapTransition: character.pendingMapTransition ?? null,
      discoveredMapIds: Array.isArray(character.discoveredMapIds) ? character.discoveredMapIds : ['map_town'],
      status: character.status,
      activeGambitPageId: character.activeGambitPageId || undefined,
      lastSeenAt: character.lastSeenAt,
      statusEffects: character.statusEffects ?? [],
      cooldownDurations: Object.fromEntries(Object.entries(durations).filter(([key]) => activeCooldownKeys.includes(key))),
      consumableCooldowns: Object.fromEntries(Object.entries(character.consumableCooldowns ?? {}).filter(([, until]) => {
        const timestamp = Date.parse(String(until));
        return Number.isFinite(timestamp) && timestamp > Date.now();
      })),
      createdAt: character.createdAt,
      updatedAt: character.updatedAt,
      stateVersion: character.stateVersion,
    };
  }
}
