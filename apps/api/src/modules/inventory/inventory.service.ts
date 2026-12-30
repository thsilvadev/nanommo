import { getAccountCapacities } from '../character/account-capacity';
import { pendingCraftsFit, projectedGrant } from './crafting-reservation';
import { isDeepStrictEqual } from 'node:util';
import { instanceNpcPayment, consumableCooldownKey } from '@nanommo/shared';
import { Injectable, BadRequestException, NotFoundException, Logger, Optional } from '@nestjs/common';
import { IdleJournalService } from '../chat/chat-history.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, EntityManager } from 'typeorm';
import { InventoryItem } from '../../database/entities/inventory-item.entity';
import { Character } from '../../database/entities/character.entity';
import { BattleQueueEntry } from '../../database/entities/battle-queue-entry.entity';
import { DataService } from '../data/data.service';
import { effectiveFoodStatValue } from '@nanommo/shared';

export type DietEntry = { itemId: string; consumedAt: string; digestUntil: string; dietLevel: number };
export type DietLevelState = Record<string, { level: number; lastDigestUntil: string }>;

// A deliberate drag-merge may consolidate price history. Equipment stats, quest
// ownership and other instance-specific properties must still match exactly.
const NPC_PRICE_METADATA = new Set(['origin', 'craftedRecipeId', 'craftedByProfession', 'npcSellValueAtCraft', 'npcSellValueCap']);

function nonPriceMetadata(metadata: Record<string, unknown> | null | undefined) {
  return Object.fromEntries(Object.entries(metadata ?? {}).filter(([key]) => !NPC_PRICE_METADATA.has(key)));
}

/** Canonicalize legacy duplicate entries without changing inventory or digestion eligibility. */
export function normalizeDietState(
  currentDiet: DietEntry[] | null | undefined,
  currentLevels: DietLevelState | null | undefined = {},
): { diet: DietEntry[]; dietLevels: DietLevelState } {
  const levels = currentLevels ?? {};
  const source = Array.isArray(currentDiet) ? currentDiet : [];
  const byId = new Map<string, DietEntry>();
  for (const raw of source) {
    if (!raw?.itemId) continue;
    const old = byId.get(raw.itemId);
    const oldTime = old ? Date.parse(old.consumedAt) || 0 : -1;
    const newTime = Date.parse(raw.consumedAt) || 0;
    const maxLevel = Math.max(0, Math.min(3, Number(raw.dietLevel ?? 0)), old?.dietLevel ?? 0);
    const latestDigest = [raw.digestUntil, old?.digestUntil].filter(Boolean).sort((a, b) => (Date.parse(b) || 0) - (Date.parse(a) || 0))[0] ?? raw.digestUntil;
    if (!old || newTime >= oldTime) byId.set(raw.itemId, { ...raw, digestUntil: latestDigest, dietLevel: maxLevel });
    else { old.dietLevel = maxLevel; old.digestUntil = latestDigest; }
  }
  const diet = [...byId.values()].sort((a, b) => (Date.parse(a.consumedAt) || 0) - (Date.parse(b.consumedAt) || 0)).slice(-3);
  const retained = new Set(diet.map((entry) => entry.itemId));
  const dietLevels: DietLevelState = {};
  for (const [id, state] of Object.entries(levels)) {
    const digest = state?.lastDigestUntil;
    if (digest) dietLevels[id] = { level: retained.has(id) ? Math.max(0, Math.min(3, Number(state.level ?? 0))) : 0, lastDigestUntil: digest };
  }
  for (const entry of diet) {
    const prior = dietLevels[entry.itemId];
    const digest = [entry.digestUntil, prior?.lastDigestUntil].filter(Boolean).sort((a,b) => (Date.parse(b)||0)-(Date.parse(a)||0))[0] ?? entry.digestUntil;
    entry.digestUntil = digest;
    entry.dietLevel = Math.max(0, Math.min(3, Number(entry.dietLevel ?? 0), 3), Number(prior?.level ?? 0));
    dietLevels[entry.itemId] = { level: entry.dietLevel, lastDigestUntil: digest };
  }
  return { diet, dietLevels };
}

export function buildDietStateAfterFoodConsumption(
  currentDiet: DietEntry[], itemId: string, consumedAt: string, digestUntil: string,
  currentLevels: DietLevelState = {},
): { diet: DietEntry[]; dietLevels: DietLevelState; nextLevel: number } {
  const normalized = normalizeDietState(currentDiet, currentLevels);
  const retainedEntry = normalized.diet.find((entry) => entry.itemId === itemId);
  const nextLevel = retainedEntry ? Math.min(3, Math.max(0, Number(retainedEntry.dietLevel ?? 0)) + 1) : 0;
  let entries = normalized.diet.slice();
  if (entries.length === 3) {
    const evicted = entries.shift()!;
    if (evicted.itemId !== itemId) normalized.dietLevels[evicted.itemId] = {
      level: 0,
      ...(normalized.dietLevels[evicted.itemId]?.lastDigestUntil ? { lastDigestUntil: normalized.dietLevels[evicted.itemId].lastDigestUntil } : { lastDigestUntil: evicted.digestUntil }),
    };
  }
  entries = entries.filter((entry) => entry.itemId !== itemId);
  entries.push({ itemId, consumedAt, digestUntil, dietLevel: nextLevel });
  const next = normalizeDietState(entries, {
    ...normalized.dietLevels,
    [itemId]: { level: nextLevel, lastDigestUntil: digestUntil },
  });
  // Consumption is authoritative for this item's digestion boundary.
  next.dietLevels[itemId] = { level: nextLevel, lastDigestUntil: digestUntil };
  const selected = next.diet.find((entry) => entry.itemId === itemId);
  if (selected) selected.digestUntil = digestUntil;
  return { ...next, nextLevel };
}

function assertDrinkingLevel(item: { type?: string; levelReq?: number }, level: number): void {
  if (item.type === 'consumable' && level < Number(item.levelReq ?? 1)) {
    throw new BadRequestException(`You can drink this from level ${item.levelReq}.`);
  }
}

/** The largest bag an account can have: a longer order is not a real one. */
const MAX_SORTED_ROWS = 80;

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    @InjectRepository(InventoryItem)
    private readonly inventoryItemRepo: Repository<InventoryItem>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    private readonly dataService: DataService,
    @Optional() private readonly idleJournal?: IdleJournalService,
  ) {}

  /**
   * Get all inventory items for a character
   */
  async getInventory(characterId: string): Promise<InventoryItem[]> {
    return this.inventoryItemRepo.find({
      where: { characterId, location: 'inventory' },
      order: { slotIndex: 'ASC' },
    });
  }

  /**
   * Get all warehouse items for a character
   */
  async getWarehouse(characterId: string): Promise<InventoryItem[]> {
    await this.assertTownStorageAccess(characterId);
    return this.inventoryItemRepo.find({
      where: { characterId, location: 'warehouse' },
      order: { slotIndex: 'ASC' },
    });
  }

  /**
   * Get inventory item count for a specific item
   */
  async assertTownStorageAccess(characterId: string): Promise<void> {
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character) throw new NotFoundException('Character not found');
    const map = this.dataService.getMapById(character.currentMapId);
    if (map?.type !== 'town' || character.status !== 'town' || character.pendingMapTransition !== null || character.travelIntent != null) throw new BadRequestException('Warehouse is only available while settled in Town');
  }

  async getItemCount(characterId: string, itemId: string, manager?: EntityManager): Promise<number> {
    const repo = manager?.getRepository(InventoryItem) ?? this.inventoryItemRepo;
    const stacks = await repo.find({
      where: { characterId, itemId, location: 'inventory' },
    });
    return stacks.reduce((total, stack) => total + Math.max(0, Number(stack.quantity) || 0), 0);
  }

  /**
   * Move one persisted inventory row into a visual slot, merging compatible stacks.
   * Character is locked first so this layout revision is ordered with battle snapshots.
   */
  async moveItemToSlot(
    characterId: string,
    inventoryItemId: string,
    targetSlotIndex: number,
    location: 'inventory' | 'warehouse' = 'inventory',
  ): Promise<{ items: InventoryItem[]; stateVersion: number; lastSeenAt: Date }> {
    if (!Number.isInteger(targetSlotIndex) || targetSlotIndex < 0) {
      throw new BadRequestException('Invalid target slot');
    }

    return this.inventoryItemRepo.manager.transaction(async (manager) => {
      const characterRepo = manager.getRepository(Character);
      const character = await characterRepo.findOne({
        where: { id: characterId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!character) throw new NotFoundException('Character not found');
      const maxSlots = (await getAccountCapacities(manager, characterId))[location];
      if (targetSlotIndex >= maxSlots) throw new BadRequestException(`Target slot must be between 0 and ${maxSlots - 1}`);

      const repo = manager.getRepository(InventoryItem);
      const rows = await repo.find({
        where: { characterId, location },
        order: { slotIndex: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const source = rows.find((row) => row.id === inventoryItemId);
      if (!source) throw new NotFoundException('Inventory item not found');

      if (source.slotIndex !== targetSlotIndex) {
        const sourceSlotIndex = source.slotIndex;
        const target = rows.find((row) => row.slotIndex === targetSlotIndex);
        if (!target) {
          source.slotIndex = targetSlotIndex;
          await repo.save(source);
        } else {
          const definition = target.itemId === source.itemId ? this.dataService.getItemById(source.itemId) : null;
          const maxStack = Number(definition?.maxStack ?? 1);
          const sameStackableItem = definition?.stackable === true && maxStack > 1;
          const sameInstance = target.itemId === source.itemId && isDeepStrictEqual(target.instanceData ?? null, source.instanceData ?? null);
          const sameProperties = sameStackableItem && !definition.questOnly &&
            isDeepStrictEqual(nonPriceMetadata(target.instanceData), nonPriceMetadata(source.instanceData));
          if (sameStackableItem && (sameInstance || sameProperties)) {
            const room = Math.max(0, Math.floor(maxStack) - Number(target.quantity));
            const transfer = Math.min(room, Number(source.quantity));
            if (transfer > 0) {
              if (!sameInstance) {
                const sourcePrice = instanceNpcPayment(this.dataService, source.itemId, source.instanceData);
                const targetPrice = instanceNpcPayment(this.dataService, target.itemId, target.instanceData);
                const price = Math.min(sourcePrice, targetPrice);
                const metadata = sourcePrice < targetPrice || (target.instanceData == null && source.instanceData != null)
                  ? source.instanceData : target.instanceData;
                const mergedData = sourcePrice === targetPrice ? metadata ?? null
                  : { ...(metadata ?? {}), npcSellValueCap: price };
                const projected = rows.map(row => {
                  if (row.id === target.id) return { ...row, instanceData: mergedData, quantity: row.quantity + transfer };
                  if (row.id === source.id) return { ...row, quantity: row.quantity - transfer };
                  return row;
                }).filter(row => row.quantity > 0);
                if (location === 'inventory' && !pendingCraftsFit(this.dataService, projected, character, maxSlots)) {
                  throw new BadRequestException('Inventory space is reserved for your active crafting session');
                }
                target.instanceData = mergedData;
              }
              target.quantity = Number(target.quantity) + transfer;
              source.quantity = Number(source.quantity) - transfer;
              await repo.save(target);
              if (source.quantity === 0) await repo.remove(source);
              else await repo.save(source);
            }
          } else {
            // Use a guaranteed-free transient index to respect the unique slot constraint.
            source.slotIndex = Math.max(maxSlots, ...rows.map((row) => row.slotIndex + 1));
            await repo.save(source);
            target.slotIndex = sourceSlotIndex;
            await repo.save(target);
            source.slotIndex = targetSlotIndex;
            await repo.save(source);
          }
        }
        character.lastSeenAt = new Date();
        const savedCharacter = await characterRepo.save(character);
        character.stateVersion = savedCharacter.stateVersion;
        character.lastSeenAt = savedCharacter.lastSeenAt;
      }

      return {
        items: await repo.find({
          where: { characterId, location },
          order: { slotIndex: 'ASC' },
        }),
        stateVersion: character.stateVersion,
        lastSeenAt: character.lastSeenAt,
      };
    });
  }

  private async loadStackSplit(characterId: string, inventoryItemId: string, quantity: number, manager: EntityManager, expectedItemId?: string) {
    if (typeof inventoryItemId !== 'string' || !inventoryItemId) throw new BadRequestException('Inventory stack is required');
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new BadRequestException('Split quantity must be a positive integer');
    const characterRepo = manager.getRepository(Character);
    const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
    if (!character) throw new NotFoundException('Character not found');
    const repo = manager.getRepository(InventoryItem);
    const rows = await repo.find({ where: { characterId, location: 'inventory' }, order: { slotIndex: 'ASC' }, lock: { mode: 'pessimistic_write' } });
    const source = rows.find(row => row.id === inventoryItemId);
    if (!source || (expectedItemId !== undefined && source.itemId !== expectedItemId)) {
      throw new NotFoundException('Inventory stack not found; reload and retry');
    }
    const definition = this.dataService.getItemById(source.itemId);
    if (definition?.questOnly === true) throw new BadRequestException('Quest-only items cannot be split');
    if (definition?.stackable !== true || Number(definition.maxStack ?? 1) <= 1 || Number(source.quantity) <= 1) {
      throw new BadRequestException('This item cannot be split');
    }
    if (quantity >= Number(source.quantity)) throw new BadRequestException(`Split quantity must be between 1 and ${Number(source.quantity) - 1}`);
    const used = new Set(rows.map(row => Number(row.slotIndex)));
    const capacity = (await getAccountCapacities(manager, characterId)).inventory;
    const freeSlot = Array.from({ length: capacity }, (_, index) => index).find(index => !used.has(index));
    if (rows.length >= capacity || freeSlot === undefined) throw new BadRequestException('Inventory is full; free a slot before splitting a stack');

    const projected = rows.map(row => ({ ...row, quantity: row.id === source.id ? row.quantity - quantity : row.quantity }));
    projected.push({ ...source, id: 'split-projection', quantity, slotIndex: freeSlot });
    if (!pendingCraftsFit(this.dataService, projected, character, capacity)) throw new BadRequestException('Inventory space is reserved for your active crafting session');
    return { characterRepo, character, repo, source, freeSlot };
  }

  async validateQueuedSplit(characterId: string, inventoryItemId: string, quantity: number, manager: EntityManager) {
    const { source } = await this.loadStackSplit(characterId, inventoryItemId, quantity, manager);
    return { inventoryItemId: source.id, itemId: source.itemId, quantity };
  }

  async recordSplitFailure(characterId: string, reason: string, dedupeKey?: string): Promise<void> {
    await this.idleJournal?.record(characterId, `Inventory split failed: ${reason}`, dedupeKey, 'error');
  }

  /** Split a stack into a new free inventory slot inside the current action transaction. */
  async splitStack(characterId: string, inventoryItemId: string, quantity: number, manager?: EntityManager, expectedItemId?: string): Promise<{ items: InventoryItem[]; stateVersion: number; lastSeenAt: Date }> {
    const apply = async (tx: EntityManager) => {
      const { characterRepo, character, repo, source, freeSlot } = await this.loadStackSplit(characterId, inventoryItemId, quantity, tx, expectedItemId);
      source.quantity = Number(source.quantity) - quantity;
      await repo.save(source);
      await repo.save(repo.create({
        characterId, location: 'inventory', slotIndex: freeSlot, itemId: source.itemId, quantity,
        ...(source.instanceData == null ? {} : { instanceData: source.instanceData }),
      }));
      character.lastSeenAt = new Date();
      const savedCharacter = await characterRepo.save(character);
      return {
        items: await repo.find({ where: { characterId, location: 'inventory' }, order: { slotIndex: 'ASC' } }),
        stateVersion: savedCharacter.stateVersion,
        lastSeenAt: savedCharacter.lastSeenAt,
      };
    };
    if (manager) return apply(manager);
    try {
      return await this.inventoryItemRepo.manager.transaction(apply);
    } catch (error) {
      await this.recordSplitFailure(characterId, error instanceof Error ? error.message : 'Unknown validation error');
      throw error;
    }
  }

  /** Up-front checks for a discard queued behind a party battle; discardStack re-checks everything when it runs. */
  async validateQueuedDiscard(characterId: string, inventoryItemId: string, manager: EntityManager): Promise<{ inventoryItemId: string; itemId: string }> {
    if (!inventoryItemId) throw new BadRequestException('Inventory stack is required');
    const row = await manager.getRepository(InventoryItem).findOne({ where: { id: inventoryItemId, characterId, location: 'inventory' } });
    if (!row) throw new NotFoundException('Inventory stack not found; reload and retry');
    if (this.dataService.getItemById(row.itemId)?.questOnly === true) throw new BadRequestException('Quest-only items cannot be discarded');
    return { inventoryItemId, itemId: row.itemId };
  }

  /**
   * Permanently destroy one whole inventory stack (drag-to-ground discard). The row is
   * deleted, never moved anywhere, so the items leave the game. Ownership is part of the
   * lookup predicate (404 for foreign rows) and Cooking/Crafting reservations still hold.
   */
  async discardStack(characterId: string, inventoryItemId: string, manager?: EntityManager): Promise<{ items: InventoryItem[]; stateVersion: number; lastSeenAt: Date; itemId: string; quantity: number }> {
    if (!inventoryItemId) throw new BadRequestException('Inventory stack is required');
    const apply = async (tx: EntityManager) => {
      const characterRepo = tx.getRepository(Character);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const sharedBattle = await tx.query('SELECT 1 FROM active_battle_participants WHERE "characterId"=$1 LIMIT 1', [characterId]);
      if (sharedBattle.length) throw new BadRequestException('Items are reserved during a shared battle');
      const repo = tx.getRepository(InventoryItem);
      const rows = await repo.find({ where: { characterId, location: 'inventory' }, lock: { mode: 'pessimistic_write' } });
      const source = rows.find(row => row.id === inventoryItemId);
      if (!source) throw new NotFoundException('Inventory stack not found; reload and retry');
      if (this.dataService.getItemById(source.itemId)?.questOnly === true) throw new BadRequestException('Quest-only items cannot be discarded');
      const reserved = [character.cookingSession, character.craftingSession].flatMap(session => session?.ingredients ?? []).filter((row: any) => row.itemId === source.itemId).reduce((sum: number, row: any) => sum + Number(row.quantity), 0);
      const owned = rows.filter(row => row.itemId === source.itemId).reduce((sum, row) => sum + Number(row.quantity), 0);
      if (reserved > 0 && owned - Number(source.quantity) < reserved) throw new BadRequestException('Items are reserved for your active Cooking session');
      const itemId = source.itemId;
      const quantity = Number(source.quantity);
      await repo.remove(source);
      character.lastSeenAt = new Date();
      const savedCharacter = await characterRepo.save(character);
      return {
        items: await repo.find({ where: { characterId, location: 'inventory' }, order: { slotIndex: 'ASC' } }),
        stateVersion: savedCharacter.stateVersion,
        lastSeenAt: savedCharacter.lastSeenAt,
        itemId,
        quantity,
      };
    };
    const result = manager ? await apply(manager) : await this.inventoryItemRepo.manager.transaction(apply);
    const name = String(this.dataService.getItemById(result.itemId)?.name ?? result.itemId);
    await this.idleJournal?.record(characterId, `Discarded ${name} x${result.quantity}`);
    return result;
  }

  /**
   * Persist the complete inventory order supplied by the client. The submitted IDs
   * must exactly match the current inventory to prevent stale requests from losing rows.
   * Slots are staged above the last one before compact indexes are assigned.
   */
  async sortInventory(
    characterId: string,
    orderedItemIds: string[],
    location: 'inventory' | 'warehouse' = 'inventory',
  ): Promise<{ items: InventoryItem[]; stateVersion: number; lastSeenAt: Date }> {
    if (!Array.isArray(orderedItemIds) || orderedItemIds.length > MAX_SORTED_ROWS
      || orderedItemIds.some((id) => typeof id !== 'string' || !id)
      || new Set(orderedItemIds).size !== orderedItemIds.length) {
      throw new BadRequestException('Invalid inventory order');
    }

    return this.inventoryItemRepo.manager.transaction(async (manager) => {
      const characterRepo = manager.getRepository(Character);
      const character = await characterRepo.findOne({
        where: { id: characterId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!character) throw new NotFoundException('Character not found');

      const repo = manager.getRepository(InventoryItem);
      const rows = await repo.find({
        where: { characterId, location },
        order: { slotIndex: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const capacity = (await getAccountCapacities(manager, characterId))[location];
      if (orderedItemIds.length > capacity) throw new BadRequestException('Invalid inventory order');
      const rowById = new Map(rows.map((row) => [row.id, row]));
      if (orderedItemIds.length !== rows.length || rows.some((row) => !orderedItemIds.includes(row.id))
        || orderedItemIds.some((id) => !rowById.has(id))) {
        throw new BadRequestException('Inventory changed; reload and retry sorting');
      }

      const alreadyCompact = orderedItemIds.every((id, index) => {
        const row = rowById.get(id);
        return row?.slotIndex === index;
      });

      if (!alreadyCompact) {
        const offset = Math.max(capacity, ...rows.map(row => Number(row.slotIndex) + 1));
        for (const row of rows) row.slotIndex += offset;
        await repo.save(rows);

        orderedItemIds.forEach((id, index) => {
          const row = rowById.get(id)!;
          row.slotIndex = index;
        });
        await repo.save(orderedItemIds.map((id) => rowById.get(id)!));

        character.lastSeenAt = new Date();
        const savedCharacter = await characterRepo.save(character);
        character.stateVersion = savedCharacter.stateVersion;
        character.lastSeenAt = savedCharacter.lastSeenAt;
      }

      return {
        items: await repo.find({
          where: { characterId, location },
          order: { slotIndex: 'ASC' },
        }),
        stateVersion: character.stateVersion,
        lastSeenAt: character.lastSeenAt,
      };
    });
  }

  /**
   * Check if location has free slots
   */
  private async getFreeSlots(
    characterId: string,
    location: 'inventory' | 'warehouse',
    manager?: EntityManager,
  ): Promise<number> {
    const repo = manager?.getRepository(InventoryItem) ?? this.inventoryItemRepo;
    const limits = await getAccountCapacities(manager ?? this.inventoryItemRepo.manager, characterId);
    const maxSlots = limits[location];
    const usedSlots = await repo.count({
      where: { characterId, location },
    });
    return maxSlots - usedSlots;
  }

  /**
   * Get next available slot index
   */
  private async getNextSlot(
    characterId: string,
    location: 'inventory' | 'warehouse',
    manager?: EntityManager,
  ): Promise<number> {
    const repo = manager?.getRepository(InventoryItem) ?? this.inventoryItemRepo;
    const limits = await getAccountCapacities(manager ?? this.inventoryItemRepo.manager, characterId);
    const maxSlots = limits[location];
    const items = await repo.find({
      where: { characterId, location },
      order: { slotIndex: 'ASC' },
    });

    const usedSlots = new Set(items.map((i) => i.slotIndex));
    for (let i = 0; i < maxSlots; i++) {
      if (!usedSlots.has(i)) {
        return i;
      }
    }

    throw new BadRequestException('No available slots');
  }

  /**
   * Add item(s) only to the explicitly requested location.
   */
  async addItem(
    characterId: string,
    itemId: string,
    quantity: number,
    location: 'inventory' | 'warehouse' = 'inventory',
    instanceData?: any,
    manager?: EntityManager,
    allowCookingReservation = false,
  ): Promise<InventoryItem> {
    if (!manager) return this.inventoryItemRepo.manager.transaction(async tx => {
      const character = await tx.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const result = await this.addItem(characterId, itemId, quantity, location, instanceData, tx, allowCookingReservation);
      await this.rememberKnownItem(characterId, itemId, tx);
      return result;
    });
    if (location !== 'inventory') throw new BadRequestException('Warehouse items can only be created by an explicit Storage transfer');
    if (!Number.isInteger(quantity) || quantity <= 0) throw new BadRequestException('Quantity must be a positive integer');
    const inventoryRepo = manager?.getRepository(InventoryItem) ?? this.inventoryItemRepo;
    const item = this.dataService.getItemById(itemId);
    if (!item) throw new NotFoundException(`Item ${itemId} not found`);
    if (!allowCookingReservation) {
      const character = await (manager?.getRepository(Character) ?? this.characterRepo).findOne({ where: { id: characterId }, lock: manager ? { mode: 'pessimistic_write' } : undefined });
      const session = character?.cookingSession ?? character?.craftingSession;
      if (session) {
        const rows = await inventoryRepo.find({ where: { characterId, location: 'inventory' } });
        const capacity = (await getAccountCapacities(manager ?? this.inventoryItemRepo.manager, characterId)).inventory;
        const projected = projectedGrant(rows, item, quantity, instanceData, capacity);
        if (!projected || !pendingCraftsFit(this.dataService, projected, character, capacity)) throw new BadRequestException('Inventory space is reserved for your active crafting session');
      }
    }

    let remaining = quantity;
    let lastItem: InventoryItem;

    // Try to add to existing stack if stackable
    if (item.stackable && item.maxStack && item.maxStack > 1) {
      const existingStacks = await inventoryRepo.find({
        where: { characterId, location, itemId },
      });

      for (const stack of existingStacks.filter(row => JSON.stringify(row.instanceData ?? null) === JSON.stringify(instanceData ?? null))) {
        const space = item.maxStack - stack.quantity;
        if (space > 0) {
          const toAdd = Math.min(remaining, space);
          stack.quantity += toAdd;
          lastItem = await inventoryRepo.save(stack);
          remaining -= toAdd;

          if (remaining === 0) {
            await this.markItemKnown(characterId, itemId, manager);
            return lastItem;
          }
        }
      }
    }

    // Try to create new slot for remaining quantity
    if (remaining > 0) {
      const freeSlots = await this.getFreeSlots(characterId, location, manager);

      if (freeSlots === 0) {
        throw new BadRequestException(location === 'inventory' ? 'Inventory is full' : 'Warehouse is full');
      }

      // Split remaining into stacks if needed
      while (remaining > 0) {
        const slot = await this.getNextSlot(characterId, location, manager);
        const stackSize = item.stackable
          ? Math.min(remaining, item.maxStack || remaining)
          : 1;

        const newItem = inventoryRepo.create({
          characterId,
          location,
          slotIndex: slot,
          itemId,
          quantity: stackSize,
          instanceData: instanceData || null,
        });

        lastItem = await inventoryRepo.save(newItem);
        remaining -= stackSize;

        if (remaining === 0) {
          await this.markItemKnown(characterId, itemId, manager);
          return lastItem;
        }
      }
    }

    // All items added successfully
    if (remaining === 0) {
      // If lastItem was set during stacking or creation, return it
      if (lastItem) {
        await this.markItemKnown(characterId, itemId, manager);
        return lastItem;
      }
      // Fallback: fetch the most recently added item
      const recentItem = await inventoryRepo.findOne({
        where: { characterId, itemId, location },
        order: { slotIndex: 'DESC' },
      });
      if (recentItem) {
        return recentItem;
      }
    }

    // Error: couldn't add all items
    throw new BadRequestException(
      `Failed to add item: remaining=${remaining}, lastItem=${lastItem ? 'exists' : 'undefined'}`,
    );
  }

  /**
   * Make an item known (Gambit item options) inside the caller's transaction: one SQL append, so no
   * Character entity is loaded or saved here (a stale save could not undo it, and it cannot undo another).
   * For grants made in a transaction by a caller that does not update its own loaded Character.
   */
  async rememberKnownItem(characterId: string, itemId: string, manager: EntityManager): Promise<void> {
    await manager.query(
      `UPDATE characters SET "knownItemIds" = "knownItemIds" || jsonb_build_array($2::text) WHERE id = $1 AND NOT ("knownItemIds" ? $2)`,
      [characterId, itemId],
    );
  }

  /**
   * First successful item grant makes the catalogue entry known for Gambits.
   * Battle transactions update their already-loaded Character instance in
   * BattleService instead, preventing a stale entity save from overwriting it.
   */
  private async markItemKnown(characterId: string, itemId: string, manager?: EntityManager): Promise<void> {
    if (manager) return;
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character) return;
    const known = Array.isArray(character.knownItemIds) ? character.knownItemIds : [];
    if (known.includes(itemId)) return;
    character.knownItemIds = [...known, itemId];
    await this.characterRepo.save(character);
  }

  /**
   * Remove item(s) from inventory
   */
  async removeItem(
    characterId: string,
    itemId: string,
    quantity: number,
    manager?: EntityManager,
    allowCookingReservation = false,
    inventoryItemId?: string,
  ): Promise<void> {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new BadRequestException('Quantity must be a positive integer');
    if (this.dataService.getItemById(itemId)?.questOnly === true) throw new BadRequestException('Quest-only items cannot be removed');
    const inventoryRepo = manager?.getRepository(InventoryItem) ?? this.inventoryItemRepo;
    if (!allowCookingReservation) {
      const character = await (manager?.getRepository(Character) ?? this.characterRepo).findOne({ where: { id: characterId }, lock: manager ? { mode: 'pessimistic_write' } : undefined });
      const reserved = [character?.cookingSession, character?.craftingSession].flatMap(session => session?.ingredients ?? []).filter((row: any) => row.itemId === itemId).reduce((sum: number, row: any) => sum + Number(row.quantity), 0);
      const owned = await inventoryRepo.find({ where: { characterId, itemId, location: 'inventory' } });
      if (reserved > 0 && owned.reduce((sum, row) => sum + Number(row.quantity), 0) - quantity < reserved) throw new BadRequestException('Items are reserved for your active Cooking session');
    }
    let remaining = quantity;

    // Find and remove from stacks
    const items = await inventoryRepo.find({
      where: { characterId, itemId, location: 'inventory', ...(inventoryItemId ? { id: inventoryItemId } : {}) },
      order: { slotIndex: 'ASC' },
    });

    if (items.reduce((sum, row) => sum + Number(row.quantity), 0) < quantity) throw new BadRequestException('Insufficient item quantity');

    for (const item of items) {
      if (remaining === 0) break;

      const toRemove = Math.min(remaining, item.quantity);
      item.quantity -= toRemove;
      remaining -= toRemove;

      if (item.quantity <= 0) {
        await inventoryRepo.remove(item);
      } else {
        await inventoryRepo.save(item);
      }
    }

    if (remaining > 0) {
      throw new BadRequestException('Insufficient item quantity');
    }
  }

  /**
   * Move item between inventory and warehouse
   */
  async transferItem(
    characterId: string, itemId: string, quantity: number,
    fromLocation: 'inventory' | 'warehouse', toLocation: 'inventory' | 'warehouse',
  ): Promise<InventoryItem> {
    return this.inventoryItemRepo.manager.transaction(async manager => {
      const characterRepo = manager.getRepository(Character);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const map = this.dataService.getMapById(character.currentMapId);
      if (map?.type !== 'town' || character.status !== 'town' || character.pendingMapTransition !== null || character.travelIntent != null) throw new BadRequestException('Warehouse is only available while settled in Town');
      const repo = manager.getRepository(InventoryItem);
      if (fromLocation === 'inventory' && (character.cookingSession || character.craftingSession)) {
        const reserved = [character.cookingSession, character.craftingSession].flatMap(session => session?.ingredients ?? []).filter((row: any) => row.itemId === itemId).reduce((sum: number, row: any) => sum + Number(row.quantity), 0);
        const ownedRows = await repo.find({ where: { characterId, itemId, location: 'inventory' } });
        if (ownedRows.reduce((sum, row) => sum + Number(row.quantity), 0) - quantity < reserved) throw new BadRequestException('Items are reserved for your active Cooking session');
      }
      const candidates = await repo.find({ where: { characterId, itemId, location: fromLocation }, order: { slotIndex: 'ASC' }, lock: { mode: 'pessimistic_write' } });
      const matching = candidates.filter(row => Number(row.quantity) === quantity);
      if (matching.length !== 1) throw new BadRequestException(matching.length > 1 ? 'Ambiguous source stack; use the row-ID transfer endpoint' : 'Transfer must move one complete stack; reload and retry');
      return this.transferLockedRow(manager, matching[0], toLocation);
    });
  }

  async transferInventoryRow(characterId: string, sourceRowId: string, fromLocation: 'inventory' | 'warehouse', toLocation: 'inventory' | 'warehouse'): Promise<InventoryItem> {
    if (fromLocation === toLocation) throw new BadRequestException('Source and destination must be different');
    return this.inventoryItemRepo.manager.transaction(async manager => {
      const characterRepo = manager.getRepository(Character);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const map = this.dataService.getMapById(character.currentMapId);
      if (map?.type !== 'town' || character.status !== 'town' || character.pendingMapTransition !== null || character.travelIntent != null) throw new BadRequestException('Warehouse is only available while settled in Town');
      const repo = manager.getRepository(InventoryItem);
      const source = await repo.findOne({ where: { id: sourceRowId, characterId, location: fromLocation }, lock: { mode: 'pessimistic_write' } });
      if (!source) throw new NotFoundException('Source stack not found at expected location');
      if (fromLocation === 'inventory' && (character.cookingSession || character.craftingSession)) {
        const reserved = [character.cookingSession, character.craftingSession].flatMap(session => session?.ingredients ?? []).filter((row: any) => row.itemId === source.itemId).reduce((sum: number, row: any) => sum + Number(row.quantity), 0);
        const ownedRows = await repo.find({ where: { characterId, itemId: source.itemId, location: 'inventory' } });
        if (ownedRows.reduce((sum, row) => sum + Number(row.quantity), 0) - Number(source.quantity) < reserved) throw new BadRequestException('Items are reserved for your active Cooking session');
      }
      return this.transferLockedRow(manager, source, toLocation);
    });
  }

  private async transferLockedRow(manager: EntityManager, source: InventoryItem, toLocation: 'inventory' | 'warehouse'): Promise<InventoryItem> {
    const repo = manager.getRepository(InventoryItem);
    const item = this.dataService.getItemById(source.itemId);
    if (!item) throw new NotFoundException('Item definition not found');
    if (item.questOnly === true && toLocation === 'warehouse') throw new BadRequestException('Quest-only items cannot be stored in the Warehouse');
    const stackable = item.stackable === true && Number(item.maxStack ?? 1) > 1;
    const maxStack = Math.max(1, Math.floor(Number(item.maxStack ?? 1)));
    if (!Number.isInteger(Number(source.quantity)) || Number(source.quantity) < 1 || (!stackable && Number(source.quantity) !== 1) || (stackable && Number(source.quantity) > maxStack)) {
      throw new BadRequestException('Source stack violates the item stacking rules');
    }
    const limits = await getAccountCapacities(manager, source.characterId);
    const maxSlots = limits[toLocation];
    if (!Number.isInteger(Number(source.slotIndex)) || source.slotIndex < 0 || source.slotIndex >= limits[source.location as 'inventory' | 'warehouse']) {
      throw new BadRequestException('Source stack has an invalid slot index; reload and retry');
    }
    const destRows = await repo.find({ where: { characterId: source.characterId, location: toLocation }, order: { slotIndex: 'ASC' }, lock: { mode: 'pessimistic_write' } });
    const used = new Set<number>();
    for (const row of destRows) {
      const index = Number(row.slotIndex);
      if (!Number.isInteger(index) || index < 0 || index >= maxSlots || used.has(index)) {
        throw new BadRequestException('Destination slot layout is invalid; reload and retry');
      }
      used.add(index);
    }
    const character = await manager.getRepository(Character).findOne({ where: { id: source.characterId }, lock: { mode: 'pessimistic_write' } });
    if (character?.cookingSession || character?.craftingSession) {
      const inventoryRows = await repo.find({ where: { characterId: source.characterId, location: 'inventory' } });
      const projected = toLocation === 'inventory' ? projectedGrant(inventoryRows, item, source.quantity, source.instanceData, limits.inventory) : inventoryRows.filter(row => row.id !== source.id);
      if (!projected || !pendingCraftsFit(this.dataService, projected, character, limits.inventory)) throw new BadRequestException('Inventory space is reserved for your active crafting session');
    }
    if (stackable) {
      const merge = destRows.find(row => row.itemId === source.itemId && JSON.stringify(row.instanceData ?? null) === JSON.stringify(source.instanceData ?? null) && Number(row.quantity) >= 1 && Number(row.quantity) + Number(source.quantity) <= maxStack);
      if (merge) { merge.quantity += source.quantity; await repo.save(merge); await repo.remove(source); return merge; }
    }
    const slot = Array.from({ length: maxSlots }, (_, i) => i).find(i => !used.has(i));
    if (slot === undefined) throw new BadRequestException(toLocation === 'inventory' ? 'Inventory is full' : 'Warehouse is full');
    source.location = toLocation; source.slotIndex = slot;
    return repo.save(source);
  }

  async transferToWarehouse(characterId: string, itemId: string, quantity: number): Promise<InventoryItem> {
    return this.transferItem(characterId, itemId, quantity, 'inventory', 'warehouse');
  }

  async transferFromWarehouse(characterId: string, itemId: string, quantity: number): Promise<InventoryItem> {
    return this.transferItem(characterId, itemId, quantity, 'warehouse', 'inventory');
  }

  async consumeFood(characterId: string, itemId: string, manager?: EntityManager, consumeInventory = true, journal = true, nowMs?: number, inventoryItemId?: string): Promise<Character> {
    const item = this.dataService.getItemById(itemId);
    if (!item || item.type !== 'food' || item.effect?.type !== 'food_buff') {
      throw new BadRequestException('Item is not a food');
    }

    const apply = async (tx: EntityManager): Promise<Character> => {
      const characterRepo = tx.getRepository(Character);
      const inventoryRepo = tx.getRepository(InventoryItem);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');

      let stack: InventoryItem | undefined;
      if (consumeInventory) {
        const stacks = await inventoryRepo.find({
          where: { characterId, itemId, location: 'inventory', ...(inventoryItemId ? { id: inventoryItemId } : {}) },
          order: { slotIndex: 'ASC' },
          lock: { mode: 'pessimistic_write' },
        });
        stack = stacks.find((row) => row.quantity > 0);
        if (!stack) throw new BadRequestException('Insufficient item quantity');
      }

      const now = nowMs ?? Date.now();
      const normalizedDiet = normalizeDietState(character.diet, character.dietLevels);
      const diet = normalizedDiet.diet;
      character.diet = normalizedDiet.diet;
      character.dietLevels = normalizedDiet.dietLevels;
      const previousDigestUntil = Date.parse(character.dietLevels?.[itemId]?.lastDigestUntil ?? '') || 0;
      if (previousDigestUntil > now) throw new BadRequestException('Food is still digesting');

      const consumedAt = new Date(now).toISOString();
      const digestUntil = new Date(now + Number(item.effect?.durationSeconds ?? 0) * 1000).toISOString();
      const dietState = buildDietStateAfterFoodConsumption(diet, itemId, consumedAt, digestUntil, character.dietLevels);

      if (stack) {
        stack.quantity -= 1;
        if (stack.quantity <= 0) await inventoryRepo.remove(stack);
        else await inventoryRepo.save(stack);
      }

      character.diet = dietState.diet;
      character.dietLevels = dietState.dietLevels;
      character.activeFoodBuff = {
        itemId,
        hpRegenPerTenTicks: effectiveFoodStatValue(item.effect?.hpRegenPerTenTicks, dietState.nextLevel),
        spRegenPerTenTicks: effectiveFoodStatValue(item.effect?.spRegenPerTenTicks, dietState.nextLevel),
        expiresAt: digestUntil,
      };
      character.lastSeenAt = new Date(now);
      return characterRepo.save(character);
    };

    if (manager) return apply(manager);

    const queryRunner = this.characterRepo.manager.connection.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const saved = await apply(queryRunner.manager);
      await queryRunner.commitTransaction();
      if (journal && this.idleJournal) {
        await this.idleJournal.ate(characterId, String(item.name ?? itemId), `manual-food:${characterId}:${itemId}:${saved.lastSeenAt?.getTime() ?? Date.now()}`);
      }
      return saved;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /** Read-only request-time checks. Eligibility is checked again when the intent executes. */
  async validateQueuedConsumable(characterId: string, itemId: string, manager: EntityManager, now: number, inventoryItemId?: string): Promise<void> {
    const item = this.dataService.getItemById(itemId);
    if (!item || !['consumable','food'].includes(item.type)) throw new BadRequestException('Item is not a usable item');
    const character = await manager.getRepository(Character).findOne({where:{id:characterId}});
    if (!character) throw new NotFoundException('Character not found');
    if (inventoryItemId) {
      const row = await manager.getRepository(InventoryItem).findOneBy({ id: inventoryItemId, characterId, itemId, location: 'inventory' });
      if (!row || row.quantity <= 0) throw new BadRequestException('Inventory stack not found; reload and retry');
    } else if (await this.getItemCount(characterId, itemId, manager) <= 0) {
      throw new BadRequestException('Insufficient item quantity');
    }
    assertDrinkingLevel(item, character.level);
    const effect = item.effect ?? {};
    if (item.type==='food' && effect.type==='food_buff') {
      const levels = normalizeDietState(character.diet,character.dietLevels).dietLevels;
      if (Date.parse(levels[itemId]?.lastDigestUntil ?? '')>now) throw new BadRequestException('Food is still digesting');
      const pending = await manager.query(`SELECT 1 FROM character_action_intents WHERE "characterId"=$1 AND status='pending' AND kind='use_item' AND payload->>'itemId'=$2 LIMIT 1`,[characterId,itemId]);
      if (pending.length) throw new BadRequestException('This food is already queued');
      return;
    }
    if (effect.foeOnly) throw new BadRequestException('This item can only be used on a foe, through a Gambit');
    if (effect.type==='revive_ally') throw new BadRequestException('This item requires a KO ally selected by a Gambit');
    if (effect.type==='revive_full_cleanse') throw new BadRequestException('This item can only be triggered by the Upon Death Gambit condition');
    const key=consumableCooldownKey(item,itemId);
    if (Date.parse(String(character.consumableCooldowns?.[key]??''))>now) throw new BadRequestException('Item is on cooldown');
  }

  async useConsumable(characterId: string, itemId: string, manager?: EntityManager, nowMs?: number, inventoryItemId?: string): Promise<{ character: Character; itemId: string }> {
    const item = this.dataService.getItemById(itemId);
    if (!item || !['consumable', 'food'].includes(item.type)) {
      throw new BadRequestException('Item is not a usable item');
    }

    const apply = async (tx: EntityManager) => {
      const characterRepo = tx.getRepository(Character);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');

      const now = nowMs ?? Date.now();
      const startedBattle = await tx.getRepository(BattleQueueEntry).createQueryBuilder('battle')
        .where('battle."characterId" = :characterId', { characterId })
        .andWhere('battle."resolved" = false')
        .andWhere('battle."startAt" <= :now', { now: new Date(now) })
        .getOne();
      if (startedBattle) {
        throw new BadRequestException('Consumables can only be used outside battle');
      }

      const count = await this.getItemCount(characterId, itemId, tx);
      if (count <= 0) throw new BadRequestException('Insufficient item quantity');
      assertDrinkingLevel(item, character.level);

      const effect = item.effect ?? {};
      if (item.type === 'food' && effect.type === 'food_buff') {
        // Keep all existing diet/digestion/streak/reservation validation in the
        // canonical consumeFood transaction; do not add a second food cooldown.
        const updated = await this.consumeFood(characterId, itemId, tx, true, false, now, inventoryItemId);
        return { character: updated, itemId, usedFood: true };
      }

      const effectType = String(effect.type ?? '');
      if (effect.foeOnly) throw new BadRequestException('This item can only be used on a foe, through a Gambit');
      if (effectType === 'revive_ally') throw new BadRequestException('This item requires a KO ally selected by a Gambit');
      if (effectType === 'revive_full_cleanse') throw new BadRequestException('This item can only be triggered by the Upon Death Gambit condition');
      const sharedKey = consumableCooldownKey(item, itemId);
      const categoryCooldown = ({ 'item:super_tonic': 60, 'item:potion': 10, 'item:tonic': 30 } as Record<string, number>)[sharedKey];
      const configuredCooldown = Number(item.cooldownInSeconds ?? item.cooldownSeconds ?? categoryCooldown ?? 0);
      // Outside a category, an item with no cooldown configured has no key.
      const cooldownKey = categoryCooldown !== undefined || configuredCooldown > 0 ? sharedKey : null;
      const cooldowns = { ...(character.consumableCooldowns ?? {}) };
      if (cooldownKey) {
        const expiresAt = Date.parse(String(cooldowns[cooldownKey] ?? ''));
        if (Number.isFinite(expiresAt) && expiresAt > now) {
          const secondsRemaining = Math.ceil((expiresAt - now) / 1000);
          throw new BadRequestException(`Item is on cooldown (${secondsRemaining}s remaining)`);
        }
      }

      character.lastSeenAt = new Date(now);
      if (effectType === 'heal_hp') {
        const derived = await this.getDerivedStatsForCharacter(character, tx);
        character.hpCurrent = Math.min(derived.maxHp, Number(character.hpCurrent) + Number(effect.amount ?? 0));
      } else if (effectType === 'heal_sp') {
        const derived = await this.getDerivedStatsForCharacter(character, tx);
        character.spCurrent = Math.min(derived.maxSp, Number(character.spCurrent) + Number(effect.amount ?? 0));
      } else if (effectType === 'heal_hp_sp') {
        const derived = await this.getDerivedStatsForCharacter(character, tx);
        character.hpCurrent = Math.min(derived.maxHp, Number(character.hpCurrent) + Number(effect.hpAmount ?? 0));
        character.spCurrent = Math.min(derived.maxSp, Number(character.spCurrent) + Number(effect.spAmount ?? 0));
      } else if (effectType === 'apply_status' && effect.status) {
        const statusId = String(effect.status);
        const durationMs = Math.max(1, Number(effect.durationSeconds ?? 0)) * 1000;
        const statusInstance: any = { type: statusId, sourceSkillId: itemId, sourceActor: 'character', expiresAt: new Date(now + durationMs).toISOString() };
        for (const key of ['defBonus', 'mdefBonus', 'attackSpeedMultiplier', 'castTimeReductionMultiplier']) if (effect[key] !== undefined) statusInstance[key] = Number(effect[key]);
        character.statusEffects = [...(character.statusEffects ?? []).filter((status: any) => (status.type ?? status.id) !== statusId), statusInstance];
      } else if (effectType === 'cure_status' && effect.status) {
        character.statusEffects = (character.statusEffects ?? []).filter((status: any) => (status.type ?? status.id) !== effect.status);
        if (effect.grantStatus) {
          const statusId = String(effect.grantStatus);
          const expiresAt = new Date(now + Number(effect.durationSeconds) * 1000).toISOString();
          character.statusEffects = [...character.statusEffects.filter((status: any) => (status.type ?? status.id) !== statusId), { type: statusId, sourceSkillId: itemId, sourceActor: 'character', expiresAt }];
        }
      }

      // Persist absolute deadlines so the cooldown keeps elapsing outside battle
      // and can seed the next immutable battle snapshot if combat starts early.
      if (cooldownKey && configuredCooldown > 0) {
        for (const [key, until] of Object.entries(cooldowns)) {
          const timestamp = Date.parse(String(until));
          if (!Number.isFinite(timestamp) || timestamp <= now) delete cooldowns[key];
        }
        cooldowns[cooldownKey] = new Date(now + configuredCooldown * 1000).toISOString();
        character.consumableCooldowns = cooldowns;
      }

      await this.removeItem(characterId, itemId, 1, tx, false, inventoryItemId);
      const saved = await characterRepo.save(character);
      return { character: saved, itemId, usedFood: false };
    };
    const result = manager ? await apply(manager) : await this.characterRepo.manager.transaction(apply);

    if (!manager && result.usedFood && this.idleJournal) {
      await this.idleJournal.ate(characterId, String(item.name ?? itemId), `manual-food:${characterId}:${itemId}:${result.character.lastSeenAt?.getTime() ?? Date.now()}`);
    }
    return { character: result.character, itemId: result.itemId };
  }

  private async getDerivedStatsForCharacter(character: Character, manager: EntityManager = this.characterRepo.manager): Promise<{ maxHp: number; maxSp: number }> {
    const { BattleEngine } = await import('@nanommo/shared');
    const equipped = await this.dataService.getItems() && await manager.getRepository('equipped_items').find({ where: { characterId: character.id } });
    let maxHp = 0;
    let maxSp = 0;
    for (const row of equipped as any[]) {
      const item = this.dataService.getItemById(row.itemId);
      maxHp += Number(item?.fixedStats?.maxHp ?? 0);
      maxSp += Number(item?.fixedStats?.maxSp ?? 0);
    }
    const stats = BattleEngine.calculateDerivedStats(character.level, {
      str: character.str, agi: character.agi, dex: character.dex, vit: character.vit, int: character.int, luk: character.luk,
    }, { maxHp, maxSp });
    return { maxHp: stats.maxHp, maxSp: stats.maxSp };
  }

  /**
   * Target of a cheat: the character with that exact name (GM commands), or the
   * most recently updated character (the legacy dev URLs, which pass no name).
   */
  private async cheatTarget(repo: Repository<Character>, characterName?: string): Promise<Character> {
    const name = characterName?.trim();
    const [candidate] = name
      ? await repo.find({ where: { name }, take: 1 })
      : await repo.find({ order: { updatedAt: 'DESC' }, take: 1 });
    if (!candidate) throw new NotFoundException(name ? `Character ${name} not found` : 'Character not found');
    return candidate;
  }

  /** TEMP DEV CHEAT — remove after Diet/food QA is complete. */
  async grantAllFoodsCheat(quantity = 10, characterName?: string) {
    const candidate = await this.cheatTarget(this.characterRepo, characterName);

    const character = await this.characterRepo.findOne({ where: { id: candidate.id } });
    if (!character) throw new NotFoundException('Character not found');
    const itemCatalog = this.dataService.getItems();
    const consumables = Array.isArray(itemCatalog) ? itemCatalog : itemCatalog?.consumables ?? [];
    const foods = consumables.filter((item: any) => item?.type === 'food' && item?.effect?.type === 'food_buff');
    const granted = [];
    for (const food of foods) {
      const result = await this.addItem(character.id, food.id, quantity, 'inventory');
      granted.push({ itemId: food.id, quantity, slotIndex: result.slotIndex });
    }
    return { characterId: character.id, quantity, foods: granted };
  }

  /** GM `/grant-item`: one of any catalogue item in the bag of the character with that exact name. */
  async grantItemCheat(itemId: string, characterName: string): Promise<{ characterId: string; name: string; itemName: string }> {
    const item = this.dataService.getItemById(itemId);
    if (!item) throw new NotFoundException(`Item ${itemId} not found`);
    const matches = await this.characterRepo.find({ where: { name: characterName }, take: 2 });
    if (!matches.length) throw new NotFoundException(`Character ${characterName} not found`);
    if (matches.length > 1) throw new BadRequestException('Character name is ambiguous; no data was changed');
    const [character] = matches;
    await this.characterRepo.manager.transaction(async (manager) => {
      await this.addItem(character.id, itemId, 1, 'inventory', undefined, manager);
      await this.rememberKnownItem(character.id, itemId, manager);
      // The open game ignores a snapshot that is not newer than its own.
      await manager.query('UPDATE characters SET "stateVersion" = "stateVersion" + 1 WHERE id = $1', [character.id]);
    });
    return { characterId: character.id, name: character.name, itemName: item.name };
  }

  /**
   * TEMP DEV CHEAT — puts equipment at a refinement level in the inventory, to test the 3D
   * refinement shimmer (+10/+11 silver, +12 gold). Target: the character with that exact name
   * (required: "most recently updated" is usually someone else's idle character).
   */
  async grantEquipmentCheat(itemIds: string[], refine: number, characterName?: string) {
    if (!itemIds.length) throw new BadRequestException('Pass ?item=<itemId>[,<itemId>...]');
    if (!Number.isInteger(refine) || refine < 0 || refine > 12) throw new BadRequestException('refine must be an integer from 0 to 12');
    for (const id of itemIds) {
      const item = this.dataService.getItemById(id);
      if (!item) throw new NotFoundException(`Item ${id} not found`);
      if (item.type !== 'equipment') throw new BadRequestException(`Item ${id} is not equipment`);
    }
    const name = characterName?.trim();
    if (!name) throw new BadRequestException('Pass &character=<exact character name>');
    const [character] = await this.characterRepo.find({ where: { name }, take: 1 });
    if (!character) throw new NotFoundException('Character not found');
    const granted = [];
    for (const itemId of itemIds) {
      const row = await this.addItem(character.id, itemId, 1, 'inventory', refine ? { refinementLevel: refine } : undefined);
      granted.push({ itemId, refinementLevel: refine, slotIndex: row.slotIndex });
    }
    this.logger.warn(`GRANT EQUIP cheat: characterId=${character.id} name=${character.name} items=${itemIds.join(',')} refine=${refine}`);
    return { characterId: character.id, name: character.name, granted };
  }

  /**
   * Strip baked food `use_item` events out of a character's unresolved battles.
   *
   * The events live inside `battle_queue_entries.log`, frozen when the battle was
   * queued. `BattleService.applyResolvedFoodState` replays them on every resolve,
   * so a diet cheat would be undone by the next resolve. Reached through
   * `manager.getRepository(<table>)` to avoid depending on BattleService, which
   * already imports this module.
   *
   * TEMP DEV CHEAT — remove after Diet/food QA is complete.
   */
  private async stripQueuedFoodEvents(manager: EntityManager, characterId: string): Promise<number> {
    const queueRepo = manager.getRepository('battle_queue_entries');
    const pending = await queueRepo.find({ where: { characterId, resolved: false } });
    let stripped = 0;
    for (const entry of pending) {
      const events = Array.isArray(entry.log?.events) ? entry.log.events : [];
      const kept = events.filter((event: any) => {
        if (event?.action !== 'use_item') return true;
        return this.dataService.getItemById(event.itemId)?.effect?.type !== 'food_buff';
      });
      if (kept.length === events.length) continue;
      stripped += events.length - kept.length;
      entry.log = { ...(entry.log ?? {}), events: kept };
      await queueRepo.save(entry);
    }
    return stripped;
  }

  /** TEMP DEV CHEAT — remove after Diet/food QA is complete. */
  async resetDietCheat(characterName?: string) {
    const character = await this.characterRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(Character);
      const candidate = await this.cheatTarget(repo, characterName);

      const character = await repo.findOne({
        where: { id: candidate.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!character) throw new NotFoundException('Character not found');

      this.logger.warn(
        `RESET DIET cheat target: characterId=${character.id} name=${character.name} status=${character.status} currentMapId=${character.currentMapId ?? 'null'} dietCount=${Array.isArray(character.diet) ? character.diet.length : 0} activeFoodBuff=${character.activeFoodBuff ? 'present' : 'null'}`,
      );

      const now = new Date().toISOString();
      const diet = Array.isArray(character.diet)
        ? character.diet.map((entry) => ({ ...entry, digestUntil: now }))
        : [];

      // This QA cheat is intentionally non-destructive: it only finishes digestion.
      // Retained slots and their diet levels are the state being tested by
      // /upgrade-diet and subsequent food consumption.
      character.diet = diet;
      character.activeFoodBuff = null;
      character.lastSeenAt = new Date();
      const strippedFoodEvents = await this.stripQueuedFoodEvents(manager, character.id);
      const saved = await repo.save(character);
      return { saved, strippedFoodEvents };
    });

    return {
      characterId: character.saved.id,
      hungry: true,
      autoFeed: character.saved.autoFeed,
      diet: character.saved.diet,
      dietLevels: character.saved.dietLevels,
      activeFoodBuff: character.saved.activeFoodBuff,
      strippedFoodEvents: character.strippedFoodEvents,
    };
  }

  /** TEMP DEV CHEAT — remove after Diet/food QA is complete. */
  async upgradeDietCheat(characterName?: string) {
    const character = await this.characterRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(Character);
      const candidate = await this.cheatTarget(repo, characterName);

      const character = await repo.findOne({
        where: { id: candidate.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!character) throw new NotFoundException('Character not found');

      const diet = Array.isArray(character.diet) ? character.diet.map((entry) => ({ ...entry })) : [];
      this.logger.warn(
        `UPGRADE DIET cheat target: characterId=${character.id} name=${character.name} status=${character.status} dietCount=${diet.length}`,
      );

      const dietLevels = { ...(character.dietLevels ?? {}) };
      for (const entry of diet) {
        const currentLevel = Math.max(0, Math.min(3, Number(entry.dietLevel ?? 0)));
        const nextLevel = Math.min(3, currentLevel + 1);
        entry.dietLevel = nextLevel;

        const mastery = dietLevels[entry.itemId];
        const masteryLevel = Math.max(0, Math.min(3, Number(mastery?.level ?? 0)));
        dietLevels[entry.itemId] = {
          level: Math.min(3, Math.max(masteryLevel, nextLevel)),
          lastDigestUntil: mastery?.lastDigestUntil ?? entry.digestUntil,
        };
      }

      character.diet = diet;
      character.dietLevels = dietLevels;
      character.lastSeenAt = new Date();
      const strippedFoodEvents = await this.stripQueuedFoodEvents(manager, character.id);
      const saved = await repo.save(character);
      return { saved, strippedFoodEvents };
    });

    return {
      characterId: character.saved.id,
      diet: character.saved.diet,
      dietLevels: character.saved.dietLevels,
      activeFoodBuff: character.saved.activeFoodBuff,
      strippedFoodEvents: character.strippedFoodEvents,
    };
  }

  /** Preflight an entire battle drop before any inventory stack is mutated. */
  async canFitInventoryDrop(characterId: string, itemId: string, quantity: number, manager: EntityManager): Promise<boolean> {
    if (!Number.isInteger(quantity) || quantity <= 0) return false;
    const item = this.dataService.getItemById(itemId);
    if (!item) return false;
    const repo = manager.getRepository(InventoryItem);
    const rows = await repo.find({ where: { characterId, location: 'inventory' }, order: { slotIndex: 'ASC' }, lock: { mode: 'pessimistic_write' } });
    const freeSlots = Math.max(0, (await getAccountCapacities(manager, characterId)).inventory - rows.length);
    if (!item.stackable || Number(item.maxStack ?? 1) <= 1) return quantity <= freeSlots;
    let remaining = quantity;
    const maxStack = Number(item.maxStack);
    for (const row of rows) {
      if (row.itemId !== itemId || row.instanceData != null) continue;
      remaining -= Math.max(0, maxStack - Number(row.quantity));
      if (remaining <= 0) return true;
    }
    return Math.ceil(remaining / maxStack) <= freeSlots;
  }

  /**
   * Process battle drops into inventory
   */
  async processBattleDrops(
    characterId: string,
    drops: Array<{ itemId: string; quantity: number }>,
  ): Promise<InventoryItem[]> {
    const results: InventoryItem[] = [];

    for (const drop of drops) {
      try {
        const result = await this.addItem(characterId, drop.itemId, drop.quantity);
        results.push(result);
        this.logger.debug(
          `Added ${drop.quantity}x ${drop.itemId} to character ${characterId} inventory`,
        );
      } catch (error) {
        this.logger.warn(
          `Failed to add drop ${drop.itemId} to character ${characterId}: ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
        // Continue processing other drops even if one fails
      }
    }

    return results;
  }
}
