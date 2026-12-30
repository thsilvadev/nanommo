import { getAccountCapacities } from '../character/account-capacity';
import { debitSoulTokens } from '../character/account-wallet';
import { pendingCraftsFit, projectedGrant } from '../inventory/crafting-reservation';
import { recipeOutputQuantity, recipeVersion, sessionRecipeMatches } from './recipe-version';
import { professionThreshold, professionLevelForXp, professionProgressForXp } from '@nanommo/shared';
import { safeNpcSellPrice, instanceNpcPayment, craftOriginFor } from './npc-price-policy';
import { ChatService } from '../chat/chat.service';
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, EntityManager } from 'typeorm';
import { Character } from '../../database/entities/character.entity';
import { EquippedItem } from '../../database/entities/equipped-item.entity';
import { InventoryItem } from '../../database/entities/inventory-item.entity';
import { DataService } from '../data/data.service';
import { InventoryService } from '../inventory/inventory.service';
import { CharacterService } from '../character/character.service';
import { isNpcInSeason, TOWN_MAP_ID, VENDOR_TRADE_SLOTS } from '@nanommo/shared';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { createHash, randomUUID } from 'crypto';
import { isDeepStrictEqual } from 'node:util';
import { BattleService } from '../battle/battle.service';
import { refuse } from '../equipment/essence-socket';
import { splitEssence } from './essence-split';
import type { EssenceSplitDto } from './dto/essence-split.dto';

const GOLD_CAP = 1_000_000_000_000;

type VendorItem = { itemId: string; price?: number; priceFromItem?: boolean; infiniteStock?: boolean; quantity?: number };
type Vendor = { id: string; name: string; type: 'vendor'; location: 'town'; buysAnyItem: boolean; buyRatePercent: number; sellStock: VendorItem[] };

@Injectable()
export class TownService {
  constructor(
    @InjectRepository(Character) private readonly characterRepo: Repository<Character>,
    @InjectRepository(InventoryItem) private readonly inventoryRepo: Repository<InventoryItem>,
    private readonly dataService: DataService,
    private readonly inventoryService: InventoryService,
    private readonly characterService: CharacterService,
    private readonly battleService: BattleService,
    @InjectQueue('battle-queue') private readonly bullQueue: Queue,
    private readonly chatService?: ChatService,
  ) {}

  private vendor(vendorId = 'william'): Vendor {
    if (vendorId === 'william') {
      const raw = this.dataService.getNpcVendor();
      if (!raw || raw.location !== 'town') throw new NotFoundException('Vendor catalog unavailable');
      return {
        id: String(raw.id), name: String(raw.name), type: 'vendor', location: 'town',
        buysAnyItem: Boolean(raw.buysAnyItem), buyRatePercent: Number(raw.buyRatePercent ?? 0),
        sellStock: Array.isArray(raw.sellStock) ? raw.sellStock : [],
      };
    }
    const raw = this.npcCatalog().find((x: any) => x.id === vendorId && x.location === 'town' && Array.isArray(x.types) && x.types.includes('vendor'));
    if (!raw?.vendor) throw new NotFoundException('Vendor not found');
    return {
      id: String(raw.id), name: String(raw.name), type: 'vendor', location: 'town',
      buysAnyItem: Boolean(raw.vendor.buysAnyItem), buyRatePercent: Number(raw.vendor.buyRatePercent ?? 0),
      sellStock: Array.isArray(raw.vendor.sellStock) ? raw.vendor.sellStock : [],
    };
  }

  private assertPositiveInteger(quantity: number) {
    if (!Number.isInteger(quantity) || quantity <= 0) throw new BadRequestException('Quantity must be a positive integer');
  }

  private item(itemId: string): any {
    const item = this.dataService.getItemById(itemId);
    if (!item) throw new NotFoundException(`Item ${itemId} not found`);
    return item;
  }

  private buyPrice(vendor: Vendor, itemId: string): number {
    const entry = vendor.sellStock.find(x => x.itemId === itemId);
    if (!entry) throw new BadRequestException('Item is not sold by this vendor');
    const price = entry.priceFromItem ? Number(this.item(itemId).marketBasePrice ?? this.item(itemId).sellPriceToVendor ?? 0) : Number(entry.price);
    if (!Number.isSafeInteger(price) || price <= 0) throw new BadRequestException('Vendor price is invalid');
    return price;
  }

  private sellPrice(vendor: Vendor, itemId: string): number {
    if (!vendor.buysAnyItem) throw new BadRequestException('Vendor does not buy items');
    const item = this.item(itemId);
    if (item.questOnly === true) throw new BadRequestException('Quest-only items cannot be sold');
    const base = Number(item.marketBasePrice ?? item.sellPriceToVendor ?? 0);
    const rawCatalog = this.dataService.getNpcCatalog();
    const vendors = [this.dataService.getNpcVendor(), ...(rawCatalog?.npcs ?? []).map((npc: any) => npc.vendor)].filter(Boolean);
    let cheapest: number | null = null;
    for (const source of vendors) {
      for (const entry of source.sellStock ?? []) {
        if (entry.itemId !== itemId || entry.infiniteStock !== true) continue;
        const buy = Number(entry.priceFromItem ? item.marketBasePrice ?? item.sellPriceToVendor ?? 0 : entry.price);
        if (!Number.isSafeInteger(buy) || buy <= 0) throw new BadRequestException('Vendor price is invalid');
        cheapest = cheapest === null ? buy : Math.min(cheapest, buy);
      }
    }
    const price = safeNpcSellPrice(Math.floor(base * vendor.buyRatePercent / 100), cheapest);
    if (!Number.isSafeInteger(price) || price <= 0) throw new BadRequestException('Item has no valid vendor sell value');
    return price;
  }

  private instanceSellPrice(vendor: Vendor, itemId: string, metadata: any): number {
    return instanceNpcPayment(this.dataService, itemId, metadata, vendor.buyRatePercent);
  }
  private craftOrigin(recipe: any, rows: InventoryItem[]): any { return craftOriginFor(this.dataService, recipe, rows); }

  private async characterForTown(manager: EntityManager, characterId: string): Promise<Character> {
    const character = await manager.getRepository(Character).findOne({
      where: { id: characterId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!character) throw new NotFoundException('Character not found');
    if (this.dataService.getMapById(character.currentMapId)?.type !== 'town' || character.pendingMapTransition !== null || character.travelIntent != null || character.status !== 'town') throw new BadRequestException('Town transactions are only available in Town');
    return character;
  }

  private async inventoryCapacity(manager: EntityManager, characterId: string, itemId: string, quantity: number): Promise<boolean> {
    const item = this.item(itemId);
    const rows = await manager.getRepository(InventoryItem).find({ where: { characterId, location: 'inventory', itemId }, lock: { mode: 'pessimistic_write' } });
    let remaining = quantity;
    if (item.stackable) {
      for (const row of rows.filter(row => !row.instanceData)) remaining = Math.max(0, remaining - Math.max(0, Number(item.maxStack ?? remaining) - row.quantity));
    }
    if (remaining <= 0) return true;
    const used = await manager.getRepository(InventoryItem).count({ where: { characterId, location: 'inventory' } });
    const slotsNeeded = item.stackable ? Math.ceil(remaining / Number(item.maxStack ?? remaining)) : remaining;
    return used + slotsNeeded <= (await getAccountCapacities(manager, characterId)).inventory;
  }

  private async addInventoryAtomic(manager: EntityManager, characterId: string, itemId: string, quantity: number) {
    const character = await manager.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
    const capacity = (await getAccountCapacities(manager, characterId)).inventory;
    if (character?.cookingSession || character?.craftingSession) {
      const current = await manager.getRepository(InventoryItem).find({ where: { characterId, location: 'inventory' } });
      const projected = projectedGrant(current, this.item(itemId), quantity, null, capacity);
      if (!projected || !pendingCraftsFit(this.dataService, projected, character, capacity)) throw new BadRequestException('Inventory space is reserved for your active crafting session');
    }
    const item = this.item(itemId);
    let remaining = quantity;
    const repo = manager.getRepository(InventoryItem);
    const rows = await repo.find({ where: { characterId, location: 'inventory', itemId }, order: { slotIndex: 'ASC' }, lock: { mode: 'pessimistic_write' } });
    if (item.stackable) {
      for (const row of rows.filter(row => !row.instanceData)) {
        const room = Number(item.maxStack ?? 1) - row.quantity;
        if (room <= 0) continue;
        const add = Math.min(room, remaining);
        row.quantity += add;
        await repo.save(row);
        remaining -= add;
        if (remaining === 0) return;
      }
    }
    while (remaining > 0) {
      const usedRows = await repo.find({ where: { characterId, location: 'inventory' }, order: { slotIndex: 'ASC' } });
      const used = new Set(usedRows.map(x => x.slotIndex));
      const slot = Array.from({ length: capacity }, (_, i) => i).find(i => !used.has(i));
      if (slot === undefined) throw new BadRequestException('Inventory is full');
      const add = item.stackable ? Math.min(remaining, Number(item.maxStack ?? remaining)) : 1;
      await repo.save(repo.create({ characterId, location: 'inventory', slotIndex: slot, itemId, quantity: add, instanceData: null }));
      remaining -= add;
    }
  }

  private async removeInventoryAtomic(manager: EntityManager, characterId: string, itemId: string, quantity: number, sourceInventoryItemId?: string) {
    const character = await manager.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
    const reservations = [character?.cookingSession, character?.craftingSession].filter(Boolean);
    const reservation = reservations.flatMap((session: any) => session.ingredients ?? []).filter((row: any) => row.itemId === itemId).reduce((sum: number, row: any) => sum + Number(row.quantity), 0);
    const repo = manager.getRepository(InventoryItem);
    const rows = await repo.find({ where: { characterId, location: 'inventory', itemId }, order: { slotIndex: 'ASC' }, lock: { mode: 'pessimistic_write' } });
    const owned = rows.reduce((sum, row) => sum + row.quantity, 0);
    if (owned < quantity) throw new BadRequestException('Insufficient item quantity');
    if (owned - quantity < reservation) throw new BadRequestException('Items are reserved for your active crafting session');

    if (sourceInventoryItemId) {
      const source = rows.find(row => row.id === sourceInventoryItemId);
      if (!source) throw new BadRequestException('Selected inventory stack no longer exists; reload and retry');
      if (quantity > Number(source.quantity)) throw new BadRequestException('Sale quantity exceeds the selected stack');
      source.quantity -= quantity;
      if (source.quantity === 0) await repo.remove(source); else await repo.save(source);
      return;
    }

    let remaining = quantity;
    for (const row of rows) {
      const remove = Math.min(remaining, row.quantity);
      row.quantity -= remove;
      remaining -= remove;
      if (row.quantity === 0) await repo.remove(row); else await repo.save(row);
      if (remaining === 0) break;
    }
  }

  async getVendorCatalog(characterId: string) {
    return (await this.getTownNPCs(characterId)).filter((npc: any) => npc.types.includes('vendor'));
  }

  async getVendorStock(characterId: string, vendorId: string) {
    await this.assertTown(characterId);
    const v = this.vendor(vendorId);
    if (vendorId !== v.id) throw new NotFoundException('Vendor not found');
    return v.sellStock.map((entry, index) => ({
      slotIndex: index,
      itemId: entry.itemId,
      quantity: entry.infiniteStock ? null : Number(entry.quantity ?? 0),
      infiniteStock: Boolean(entry.infiniteStock),
      buyPrice: this.buyPrice(v, entry.itemId),
      item: this.item(entry.itemId),
    }));
  }

  async getVendorQuote(characterId: string, vendorId: string, itemId: string, sourceInventoryItemId?: string) {
    await this.assertTown(characterId);
    const v = this.vendor(vendorId);
    if (vendorId !== v.id) throw new NotFoundException('Vendor not found');
    const item = this.item(itemId);
    const buyEntry = v.sellStock.find(x => x.itemId === itemId);
    const source = sourceInventoryItemId ? await this.inventoryRepo.findOne({ where: { id: sourceInventoryItemId, characterId, itemId, location: 'inventory' } }) : null;
    if (sourceInventoryItemId && !source) throw new BadRequestException('Selected inventory stack no longer exists');
    return {
      vendorId: v.id,
      itemId,
      buyPrice: buyEntry ? this.buyPrice(v, itemId) : null,
      sellPrice: v.buysAnyItem && item.questOnly !== true ? this.instanceSellPrice(v, itemId, source?.instanceData) : null,
      stackable: Boolean(item.stackable),
      maxStack: Number(item.maxStack ?? 1),
    };
  }

  async buyFromVendor(characterId: string, vendorId: string, itemId: string, quantity: number) {
    this.assertPositiveInteger(quantity);
    const v = this.vendor(vendorId);
    const item = this.item(itemId);
    if (!item.stackable && quantity !== 1) throw new BadRequestException('Non-stackable items can only be bought one at a time');
    const unitPrice = this.buyPrice(v, itemId);
    const total = unitPrice * quantity;
    if (!Number.isSafeInteger(total)) throw new BadRequestException('Transaction total is invalid');

    const purchase = await this.characterRepo.manager.transaction(async manager => {
      const character = await this.characterForTown(manager, characterId);
      if (Number(character.gold) < total) throw new BadRequestException('Not enough gold');
      const stock = v.sellStock.find(x => x.itemId === itemId)!;
      if (!stock.infiniteStock && Number(stock.quantity ?? 0) < quantity) throw new BadRequestException('Not enough vendor stock');
      if (!(await this.inventoryCapacity(manager, characterId, itemId, quantity))) throw new BadRequestException('Inventory is full');
      character.gold = Number(character.gold) - total;
      await manager.getRepository(Character).save(character);
      await this.addInventoryAtomic(manager, characterId, itemId, quantity);
      return { goldSpent: total, unitPrice, quantity, itemId };
    });
    await this.battleService?.publishItemsObtained(characterId, [{ itemId, quantity }], 'vendor');
    return purchase;
  }

  async sellToVendor(characterId: string, vendorId: string, itemId: string, quantity: number, sourceInventoryItemId?: string) {
    this.assertPositiveInteger(quantity);
    const v = this.vendor(vendorId);
    const item = this.item(itemId);
    if (item.questOnly === true) throw new BadRequestException('Quest-only items cannot be sold');
    if (!item.stackable && quantity !== 1) throw new BadRequestException('Non-stackable items can only be sold one at a time');
    return this.characterRepo.manager.transaction(async manager => {
      const character = await this.characterForTown(manager, characterId);
      const rows = await manager.getRepository(InventoryItem).find({ where: { characterId, itemId, location: 'inventory' }, order: { slotIndex: 'ASC' }, lock: { mode: 'pessimistic_write' } });
      const selected = sourceInventoryItemId ? rows.filter(row => row.id === sourceInventoryItemId) : rows;
      if (sourceInventoryItemId && !selected.length) throw new BadRequestException('Selected inventory stack no longer exists; reload and retry');
      if (sourceInventoryItemId && quantity > Number(selected[0].quantity)) throw new BadRequestException('Sale quantity exceeds the selected stack');
      let remaining = quantity, total = 0;
      for (const row of selected) {
        const take = Math.min(remaining, Number(row.quantity));
        total += take * this.instanceSellPrice(v, itemId, row.instanceData);
        remaining -= take;
        if (!remaining) break;
      }
      if (remaining) throw new BadRequestException('Insufficient selected item quantity');
      if (!Number.isSafeInteger(total)) throw new BadRequestException('Transaction total is invalid');
      const unitPrice = total / quantity;
      await this.removeInventoryAtomic(manager, characterId, itemId, quantity, sourceInventoryItemId);
      character.gold = Math.min(Number(character.gold) + total, GOLD_CAP);
      await manager.getRepository(Character).save(character);
      return { goldReceived: total, unitPrice, quantity, itemId };
    });
  }

  async sellStacks(characterId: string, vendorId: string, stacks: unknown, expectedGold: unknown) {
    const validStack = (value: any): value is { id: string; itemId: string; quantity: number; instanceData?: unknown } =>
      typeof value?.id === 'string' && typeof value.itemId === 'string' && Number.isSafeInteger(value.quantity) && value.quantity > 0;
    if (!Array.isArray(stacks) || stacks.length < 1 || stacks.length > VENDOR_TRADE_SLOTS ||
        !stacks.every(validStack) || new Set(stacks.map(stack => stack.id)).size !== stacks.length) {
      throw new BadRequestException(`Select between 1 and ${VENDOR_TRADE_SLOTS} different stacks`);
    }
    const vendor = this.vendor(vendorId);
    if (!vendor.buysAnyItem) throw new BadRequestException('Vendor does not buy items');
    return this.characterRepo.manager.transaction(async manager => {
      const character = await this.characterForTown(manager, characterId);
      const map = this.dataService.getMapById(character.currentMapId);
      if (!map?.npcIds?.includes(vendor.id)) throw new BadRequestException('Vendor is unavailable in this town');
      const repo = manager.getRepository(InventoryItem);
      const rows = await repo.find({ where: { characterId, location: 'inventory' }, lock: { mode: 'pessimistic_write' } });
      const selected = stacks.map(stack => {
        const row = rows.find(candidate => candidate.id === stack.id);
        if (!row || row.itemId !== stack.itemId || Number(row.quantity) !== stack.quantity ||
            !isDeepStrictEqual(row.instanceData ?? null, stack.instanceData ?? null)) throw new BadRequestException('A selected stack changed. Review the sale and try again.');
        if (this.item(row.itemId).questOnly === true) throw new BadRequestException('Quest-only items cannot be sold');
        return row;
      });
      const selectedIds = new Set(selected.map(row => row.id));
      const remaining = rows.filter(row => !selectedIds.has(row.id));
      const reserved = [...(character.cookingSession?.ingredients ?? []), ...(character.craftingSession?.ingredients ?? [])];
      const reservedTotals = new Map<string, number>();
      for (const ingredient of reserved) {
        reservedTotals.set(ingredient.itemId, (reservedTotals.get(ingredient.itemId) ?? 0) + Number(ingredient.quantity));
      }
      for (const [itemId, quantity] of reservedTotals) {
        if (!selected.some(row => row.itemId === itemId)) continue;
        const available = remaining.filter(row => row.itemId === itemId).reduce((total, row) => total + Number(row.quantity), 0);
        if (available < quantity) throw new BadRequestException('Items are reserved for your active crafting session');
      }
      const total = selected.reduce((sum, row) => {
        const price = this.instanceSellPrice(vendor, row.itemId, row.instanceData);
        if (price <= 0) throw new BadRequestException('This vendor cannot buy this item');
        return sum + price * Number(row.quantity);
      }, 0);
      const goldReceived = Math.min(total, GOLD_CAP - Number(character.gold));
      if (!Number.isSafeInteger(total) || goldReceived !== expectedGold || goldReceived <= 0) {
        throw new BadRequestException('The sale total changed. Review the sale and try again.');
      }
      await repo.remove(selected);
      character.gold = Number(character.gold) + goldReceived;
      await manager.getRepository(Character).save(character);
      return { goldReceived };
    });
  }

  readSaleSnapshot(characterId: string) {
    return this.characterService.readConsistentSnapshot(characterId, async () => {
      const [inventory, equipment] = await Promise.all([
        this.inventoryService.getInventory(characterId),
        this.characterRepo.manager.getRepository(EquippedItem).findBy({ characterId }),
      ]);
      return { inventory, equipment };
    });
  }

  private npcCatalog() {
    const raw = this.dataService.getNpcCatalog();
    if (!raw || !Array.isArray(raw.npcs)) throw new NotFoundException('NPC catalog unavailable');
    return raw.npcs;
  }

  private npc(npcId: string): any {
    const npc = this.npcCatalog().find((x: any) => x.id === npcId && x.location === 'town');
    if (!npc) throw new NotFoundException('NPC not found');
    return npc;
  }

  private async assertTown(characterId: string): Promise<Character> {
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character) throw new NotFoundException('Character not found');
    if (this.dataService.getMapById(character.currentMapId)?.type !== 'town' || character.pendingMapTransition !== null || character.travelIntent != null || character.status !== 'town') throw new BadRequestException('NPC interactions are only available in Town');
    return character;
  }

  private npcPublic(npc: any) {
    const types = Array.isArray(npc.types) ? npc.types : [];
    return { id: npc.id, name: npc.name, locales: npc.locales ?? null, location: npc.location, types, greeting: npc.greeting ?? npc.vendor?.greeting, monologue: npc.monologue, greetingLocales: npc.locales ? Object.fromEntries(Object.entries(npc.locales).map(([locale, values]: any) => [locale, values.greeting])) : null, monologueLocales: npc.locales ? Object.fromEntries(Object.entries(npc.locales).map(([locale, values]: any) => [locale, values.monologue])) : null, ...(npc.essenceSplit ? { essenceSplit: npc.essenceSplit } : {}), ...(npc.teleport ? { teleport: npc.teleport } : {}) };
  }

  async getTownNPCs(characterId: string) {
    const character = await this.assertTown(characterId);
    const map = this.dataService.getMapById(character.currentMapId);
    const ids: string[] = Array.isArray(map?.npcIds) ? map.npcIds : (character.currentMapId === TOWN_MAP_ID ? ['william', ...this.npcCatalog().map((npc: any) => npc.id)] : []);
    return ids.filter(id => isNpcInSeason(this.npcCatalog(), id, Date.now())).map(id => {
      if (id === 'william') { const william = this.vendor(); return { id: william.id, name: william.name, locales: this.dataService.getNpcVendor()?.locales ?? null, location: william.location, types: ['vendor'], greeting: this.dataService.getNpcVendor()?.greeting, greetingLocales: this.dataService.getNpcVendor()?.locales?.greeting ?? null }; }
      const npc = this.npcCatalog().find((entry: any) => entry.id === id && entry.location === 'town');
      return npc ? this.npcPublic(npc) : null;
    }).filter(Boolean);
  }

  async respecAtOracle(characterId: string) {
    const result = await this.battleService.runFutureCombatMutation(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const character = await this.characterForTown(manager, characterId);
      const map = this.dataService.getMapById(character.currentMapId);
      if (map?.id === 'map_outpost' || !(map?.npcIds ?? []).includes('oracle')) throw new BadRequestException('The Oracle is not available in this town');
      const cost = 600;
      const attributes = ['str', 'agi', 'dex', 'vit', 'int', 'luk'] as const;
      const refunded = attributes.reduce((sum, key) => sum + Math.max(0, Number(character[key] ?? 5) - 5), 0);
      // Also what a second click finds: the row is locked, so it reads the attributes the first one reset.
      if (!refunded) throw new BadRequestException('Your attributes are already at 5.');
      await this.takeOffHeavyGear(manager, character);
      const soulTokens = await debitSoulTokens(manager, character.userId, cost);
      for (const key of attributes) character[key] = 5;
      character.unspentAttributePoints = Number(character.unspentAttributePoints ?? 0) + refunded;
      const derived = await this.characterService.getDerivedStatsForCharacter(character, manager);
      character.hpCurrent = Math.min(Number(character.hpCurrent ?? derived.maxHp), derived.maxHp);
      character.spCurrent = Math.min(Number(character.spCurrent ?? derived.maxSp), derived.maxSp);
      await manager.getRepository(Character).save(character);
      return { soulTokens, refundedAttributePoints: refunded };
    }));
    return { ...result, character: await this.characterService.getCharacterDtoById(characterId) };
  }

  /** Dona Zefa pulls the essences out of a bagged piece. Immediate, also in a party, as the refinement is: nobody fights from a town. */
  async splitEssence(characterId: string, seen: EssenceSplitDto) {
    return this.battleService.runFutureCombatMutation(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const character = await this.characterForTown(manager, characterId);
      const zefa = this.npcCatalog().find((npc: any) => npc.types?.includes('essence_split'));
      if (!zefa || !this.dataService.getMapById(character.currentMapId)?.npcIds?.includes(zefa.id)) refuse('ESSENCE_SPLIT_PLACE');
      return splitEssence(manager, this.dataService, this.inventoryService, character, zefa.essenceSplit.priceByTier, seen);
    }));
  }

  /**
   * At 5 STR nothing heavy can be put on, so a respec sends those pieces to the bag, all of them or none. A staged
   * change that would bring one in after a battle is dropped.
   */
  private async takeOffHeavyGear(manager: EntityManager, character: Character): Promise<void> {
    const heavy = (itemId: string) => Number(this.dataService.getItemById(itemId)?.strReq ?? 0) > 5;
    const wornRepo = manager.getRepository(EquippedItem);
    const worn = (await wornRepo.find({ where: { characterId: character.id } })).filter(row => heavy(row.itemId));
    const staged = Object.entries(character.pendingEquipmentChanges ?? {}).filter(([, change]) => change && heavy(change.itemId));
    // A legacy staged change has no inventory row: the record is the item.
    const toBag = [...worn, ...staged.map(([, change]) => change!).filter(change => !change.inventoryItemId)];
    if (toBag.length) {
      const rows = await manager.getRepository(InventoryItem).find({ where: { characterId: character.id, location: 'inventory' } });
      const capacity = (await getAccountCapacities(manager, character.id)).inventory;
      // A freed slot is worth one more of capacity. A running craft keeps the slots its output needs.
      const fits = (size: number) => {
        let projected: any[] = rows;
        for (const row of toBag) {
          const next = projectedGrant(projected, this.item(row.itemId), 1, row.instanceData ?? null, size);
          if (!next) return false;
          projected = next;
        }
        return pendingCraftsFit(this.dataService, projected, character, size);
      };
      let missing = 0;
      while (missing <= capacity && !fits(capacity + missing)) missing++;
      // Past the cap no freed slot helps (the craft itself cannot run): the grant below says why.
      if (missing > 0 && missing <= capacity) throw new BadRequestException(`Free ${missing} more bag ${missing === 1 ? 'slot' : 'slots'} first. Heavy gear goes to your bag when attributes reset.`);
    }
    for (const row of toBag) await this.inventoryService.addItem(character.id, row.itemId, 1, 'inventory', row.instanceData ?? undefined, manager);
    for (const row of worn) await wornRepo.delete(row.id);
    if (staged.length) {
      const dropped = new Set(staged.map(([slot]) => slot));
      const rest = Object.entries(character.pendingEquipmentChanges!).filter(([slot]) => !dropped.has(slot));
      character.pendingEquipmentChanges = (rest.length ? Object.fromEntries(rest) : null) as any;
    }
  }

  private questNode(npc: any, nodeId?: string) {
    const quest = npc.dialogue;
    if (!quest?.nodes) throw new BadRequestException('NPC does not provide dialogue');
    const id = nodeId ?? quest.entryNodeId;
    const node = quest.nodes[id];
    if (!node) throw new NotFoundException('Dialogue node not found');
    return { id, ...node };
  }

  private characterHungry(character: Character) {
    const expiry = character.activeFoodBuff?.expiresAt ? Date.parse(String(character.activeFoodBuff.expiresAt)) : 0;
    return !expiry || expiry <= Date.now();
  }

  private async choiceAvailable(choice: any, character: Character) {
    if (!choice.condition) return true;
    if (choice.condition.type === 'hungry') return this.characterHungry(character);
    if (choice.condition.type === 'not_hungry') return !this.characterHungry(character);
    if (choice.condition.type === 'has_items' || choice.condition.type === 'not_has_items') {
      const requirements = Array.isArray(choice.condition.items) ? choice.condition.items : [];
      const rows = await this.inventoryRepo.find({ where: { characterId: character.id, location: 'inventory' } });
      const hasAll = requirements.every((req: any) => rows.filter(r => r.itemId === req.itemId).reduce((n, r) => n + Number(r.quantity ?? 0), 0) >= Number(req.quantity ?? 0));
      return choice.condition.type === 'has_items' ? hasAll : !hasAll;
    }
    return false;
  }

  private async dialogueState(character: Character, npcId: string, nodeId?: string) {
    const npc = this.npc(npcId);
    if (!Array.isArray(npc.types) || !npc.types.includes('dialogue')) throw new BadRequestException('NPC does not provide dialogue');
    const node = this.questNode(npc, nodeId);
    return {
      npcId,
      nodeId: node.id,
      npcText: node.npcText, npcTextLocales: node.npcTextLocales ?? null,
      choices: (await Promise.all((node.choices ?? []).map(async (choice: any) => ({ choice, available: await this.choiceAvailable(choice, character) })))).filter(x => x.available).map(x => x.choice)
        .map((choice: any) => ({ id: choice.id, text: choice.text, textLocales: choice.textLocales ?? null, nextNodeId: choice.nextNodeId })),
    };
  }

  async getNpcDialogue(characterId: string, npcId: string) {
    const character = await this.assertTown(characterId);
    if (npcId === 'father_marcelus') {
      const derived = await this.characterService.getDerivedStatsForCharacter(character);
      character.hpCurrent = derived.maxHp;
      character.spCurrent = derived.maxSp;
      character.lastSeenAt = new Date();
      await this.characterRepo.save(character);
    }
    return this.dialogueState(character, npcId);
  }

  private async consumeFoodForNpc(manager: EntityManager, character: Character) {
    // Marcelus provides the bread directly, so it is a Diet consumption without
    // removing an inventory item. The same authoritative Diet/buff/digestion
    // implementation is used by normal inventory food consumption.
    await this.inventoryService.consumeFood(character.id, 'food_bread', manager, false);
    return 'food_bread';
  }

  async chooseNpcDialogue(characterId: string, npcId: string, choiceId: string, nodeId = 'greeting') {
    const npc = this.npc(npcId);
    if (!Array.isArray(npc.types) || !npc.types.includes('dialogue')) throw new BadRequestException('NPC does not provide dialogue');

    return this.characterRepo.manager.transaction(async manager => {
      const character = await manager.getRepository(Character).findOne({
        where: { id: characterId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!character) throw new NotFoundException('Character not found');
      if (this.dataService.getMapById(character.currentMapId)?.type !== 'town' || character.pendingMapTransition !== null || character.travelIntent != null || character.status !== 'town') throw new BadRequestException('NPC interactions are only available in Town');

      const node = this.questNode(npc, nodeId);
      const choice = (node.choices ?? []).find((x: any) => x.id === choiceId);
      if (!choice || !(await this.choiceAvailable(choice, character))) throw new BadRequestException('Dialogue choice is not available');
      // A farewell is a UI-only close action; return to the NPC greeting without
      // inventing a new dialogue line or mutating gameplay state.
      if (choice.close === true) return null;

      if (choice.effect?.type === 'eat_bread') {
        if (!this.characterHungry(character)) throw new BadRequestException('Character is not hungry');
        const consumedItemId = await this.consumeFoodForNpc(manager, character);
        return { ...(await this.dialogueState(character, npcId, choice.nextNodeId ?? 'hungry_done')), consumedItemId };
      }
      if (choice.effect?.type === 'open_profession' && ['alchemy', 'blacksmith'].includes(choice.effect.profession)) {
        return { ...(await this.dialogueState(character, npcId, node.id)), openProfession: choice.effect.profession };
      }

      return this.dialogueState(character, npcId, choice.nextNodeId ?? node.id);
    });
  }

  async interactWithNPC(characterId: string, npcId: string, action: string) {
    await this.assertTown(characterId);
    const npc = this.npc(npcId);
    if (action !== 'open') throw new BadRequestException('Unsupported NPC action');
    return { npcId: npc.id, types: npc.types, name: npc.name };
  }

  private cookingLevelForXp(xp: number): number { return professionLevelForXp(xp); }
  private cookingThreshold(level: number): number { return professionThreshold(level); }
  private cookingProgress(character: Character) { return professionProgressForXp(Number(character.cookingXp ?? 0), Number(character.cookingLevel ?? 1)); }

  private async cookingState(manager: EntityManager, character: Character) {
    const recipes = this.dataService.getCookingRecipes()?.recipes ?? [];
    const rows = await manager.getRepository(InventoryItem).find({ where: { characterId: character.id, location: 'inventory' }, order: { slotIndex: 'ASC' } });
    const capacity = (await getAccountCapacities(manager, character.id)).inventory;
    const totals = new Map<string, number>(); for (const row of rows) totals.set(row.itemId, (totals.get(row.itemId) ?? 0) + Number(row.quantity));
    const progress = this.cookingProgress(character);
    const reservedIngredients: Record<string, number> = {};
    const session = character.cookingSession ?? null;
    for (const active of [character.cookingSession, character.craftingSession].filter(Boolean) as any[]) {
      for (const req of active.ingredients ?? []) reservedIngredients[req.itemId] = Number(reservedIngredients[req.itemId] ?? 0) + Number(req.quantity);
    }
    const recipeStates = recipes.map((recipe: any) => {
      const ingredients = recipe.ingredients.map((req: any) => ({ ...req, owned: totals.get(req.itemId) ?? 0, available: Math.max(0, (totals.get(req.itemId) ?? 0) - (reservedIngredients[req.itemId] ?? 0)), item: this.item(req.itemId) }));
      const output = this.item(recipe.outputItemId);
      const hasIngredients = ingredients.every((req: any) => req.available >= Number(req.quantity));
      const maxByIngredients = ingredients.length ? Math.min(...ingredients.map((req: any) => Math.floor(req.available / Math.max(1, Number(req.quantity))))) : 0;
      const maxCookQuantity = Math.max(0, Math.min(99, maxByIngredients, this.maxReservableOutputQuantity(rows, output, recipe, capacity)));
      const canReserveOutput = this.maxReservableOutputQuantity(rows, output, recipe, capacity) > 0;
      return { ...recipe, output, ingredients, maxCookQuantity, unlocked: progress.level >= recipe.requiredLevel, hasIngredients, canReserveOutput, available: character.currentMapId === TOWN_MAP_ID && character.status === 'town' && !character.travelIntent && !character.pendingMapTransition && progress.level >= recipe.requiredLevel && maxCookQuantity >= 1 && canReserveOutput && !session && !character.craftingSession };
    });
    return { characterId: character.id, progress, recipes: recipeStates, session, otherSessionActive: !!character.craftingSession };
  }

  /** How many crafts of the recipe fit in the bag, counting the slots their ingredients free. */
  private maxReservableOutputQuantity(rows: InventoryItem[], item: any, recipe: any, capacity = 50): number {
    if (!item) return 0;
    let projected: any[] = rows.map(row => ({ ...row, quantity: Number(row.quantity) }));
    let completed = 0;
    for (; completed < 99; completed++) {
      if (recipe.ingredients.some((req: any) => projected.filter(row => row.itemId === req.itemId).reduce((sum, row) => sum + row.quantity, 0) < req.quantity)) break;
      const origin = this.craftOrigin(recipe, projected);
      for (const req of recipe.ingredients) {
        let remaining = Number(req.quantity);
        for (const row of projected.filter(row => row.itemId === req.itemId).sort((a, b) => a.slotIndex - b.slotIndex)) {
          const take = Math.min(remaining, row.quantity); row.quantity -= take; remaining -= take;
          if (!row.quantity) projected.splice(projected.indexOf(row), 1);
          if (!remaining) break;
        }
      }
      const next = projectedGrant(projected, item, recipeOutputQuantity(recipe), origin, capacity);
      if (!next) break;
      projected = next;
    }
    return completed;
  }

  private cookingJobId(characterId: string, session: any): string {
    const total = Math.max(1, Number(session.quantity ?? 1));
    const completed = Math.max(0, Number(session.completedQuantity ?? 0));
    // Preserve the original job ID for legacy/single-item sessions.
    return total > 1 ? `cooking-${characterId}-${session.id}-${completed}` : `cooking-${characterId}-${session.id}`;
  }

  private async scheduleCookingCompletion(characterId: string, session: any) {
    const delay = Math.max(0, Date.parse(session.completesAt) - Date.now());
    await this.bullQueue.add('complete-cooking', { characterId, sessionId: session.id, generation: session.generation }, { jobId: this.cookingJobId(characterId, session), delay, removeOnComplete: true, attempts: 10, backoff: { type: 'exponential', delay: 1000 } });
  }

  async getCookingState(characterId: string) {
    await this.reconcileCooking(characterId);
    // A read: it must not wait for a battle being paid, nor hold one back.
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character) throw new NotFoundException('Character not found');
    return this.cookingState(this.characterRepo.manager, character);
  }

  async startCooking(characterId: string, recipeId: string, quantity = 1) {
    if (!Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1 || Number(quantity) > 99) throw new BadRequestException('Cooking quantity must be an integer between 1 and 99');
    quantity = Number(quantity);
    const recipes = this.dataService.getCookingRecipes()?.recipes ?? [];
    const recipe = recipes.find((row: any) => row.id === recipeId);
    if (!recipe) throw new BadRequestException('Unknown Cooking recipe');
    const result = await this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const character = await this.characterForTown(manager, characterId);
      if (character.currentMapId !== TOWN_MAP_ID) throw new BadRequestException('Cooking is available only in Sierra Village');
      if (character.cookingSession || character.craftingSession) throw new BadRequestException('A crafting session is already active');
      const state = await this.cookingState(manager, character);
      const candidate = state.recipes.find((row: any) => row.id === recipeId);
      if (!candidate?.unlocked) throw new BadRequestException('Cooking level too low for this recipe');
      if (quantity > Number(candidate?.maxCookQuantity ?? 0)) throw new BadRequestException('Not enough ingredients or inventory capacity for that Cooking batch');
      const now = new Date(); const session = { id: randomUUID(), generation: randomUUID(), recipeVersion: recipeVersion(recipe), recipeId, quantity, completedQuantity: 0, startedAt: now.toISOString(), completesAt: new Date(now.getTime() + 10_000).toISOString(), ingredients: recipe.ingredients.map((req: any) => ({ itemId: req.itemId, quantity: Number(req.quantity) * quantity })), outputItemId: recipe.outputItemId };
      character.cookingSession = session; await manager.getRepository(Character).save(character);
      return { character, session };
    }));
    await this.scheduleCookingCompletion(characterId, result.session);
    return this.getCookingState(characterId);
  }

  async cancelCooking(characterId: string, sessionId?: string) {
    const now = Date.now();
    const result = await this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const character = await manager.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const session = character.cookingSession;
      if (!session) throw new BadRequestException('No active Cooking session');
      if (sessionId && session.id !== sessionId) throw new BadRequestException('Cooking session has changed');
      if (now >= Date.parse(session.completesAt)) return { complete: true, characterId, sessionId: session.id, session };
      character.cookingSession = null; await manager.getRepository(Character).save(character);
      return { complete: false, characterId, sessionId: session.id, session };
    }));
    if (result.complete) {
      // The item whose deadline has elapsed is still awarded; Cancel then releases the rest of the batch.
      await this.completeCooking(characterId, result.sessionId);
      const pending = await this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
        const character = await manager.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
        if (!character?.cookingSession || character.cookingSession.id !== result.sessionId) return null;
        const session = character.cookingSession;
        character.cookingSession = null; await manager.getRepository(Character).save(character);
        return session;
      }));
      if (pending) { const job = await this.bullQueue.getJob(this.cookingJobId(characterId, pending)); if (job) await job.remove().catch(() => undefined); }
    } else {
      const job = await this.bullQueue.getJob(this.cookingJobId(characterId, result.session)); if (job) await job.remove().catch(() => undefined);
    }
    return this.getCookingState(characterId);
  }

  async reconcileCooking(characterId?: string) {
    const characters = characterId ? [await this.characterRepo.findOne({ where: { id: characterId } })].filter(Boolean) as Character[] : await this.characterRepo.find({ where: {} });
    for (const character of characters) {
      const session = character.cookingSession;
      if (!session?.id || !session.completesAt) continue;
      const current = (this.dataService.getCookingRecipes()?.recipes ?? []).find((row: any) => row.id === session.recipeId);
      if (!sessionRecipeMatches(session, current, 'cooking')) { await this.completeCooking(character.id, session.id); continue; }
      const jobId = this.cookingJobId(character.id, session);
      const job = await this.bullQueue.getJob(jobId).catch(() => null);
      if (!job) await this.scheduleCookingCompletion(character.id, session);
      if (Date.now() >= Date.parse(session.completesAt)) await this.completeCooking(character.id, session.id);
    }
  }

  async completeCooking(characterId: string, sessionId: string) {
    const result = await this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const characterRepo = manager.getRepository(Character);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const session = character.cookingSession;
      if (!session || session.id !== sessionId) return null;
      const currentRecipe = (this.dataService.getCookingRecipes()?.recipes ?? []).find((row: any) => row.id === session.recipeId);
      if (!sessionRecipeMatches(session, currentRecipe, 'cooking')) { character.cookingSession = null; await characterRepo.save(character); return null; }
      if (Date.now() < Date.parse(session.completesAt)) return null;
      const previousLevel = Math.max(1, Number(character.cookingLevel ?? 1));
      const recipe = (this.dataService.getCookingRecipes()?.recipes ?? []).find((row: any) => row.id === session.recipeId);
      if (!recipe || recipe.outputItemId !== session.outputItemId) throw new BadRequestException('Cooking recipe changed during session');
      const invRepo = manager.getRepository(InventoryItem);
      const rows = await invRepo.find({ where: { characterId, location: 'inventory' }, lock: { mode: 'pessimistic_write' } });
      const totals = new Map<string, number>(); for (const row of rows) totals.set(row.itemId, (totals.get(row.itemId) ?? 0) + Number(row.quantity));
      for (const req of recipe.ingredients ?? []) if ((totals.get(req.itemId) ?? 0) < Number(req.quantity)) throw new BadRequestException(`Reserved ingredient missing: ${req.itemId}`);
      const origin = this.craftOrigin(recipe, rows);
      for (const req of recipe.ingredients ?? []) await this.inventoryService.removeItem(characterId, req.itemId, Number(req.quantity), manager, true);
      await this.inventoryService.addItem(characterId, session.outputItemId, recipeOutputQuantity(recipe), 'inventory', origin, manager, true);
      character.cookingXp = Number(character.cookingXp ?? 0) + Number(recipe.xpReward);
      character.cookingLevel = Math.max(Number(character.cookingLevel ?? 1), this.cookingLevelForXp(character.cookingXp));
      const totalQuantity = Math.max(1, Number(session.quantity ?? 1));
      const completedQuantity = Math.max(0, Number(session.completedQuantity ?? 0)) + 1;
      let nextSession: any = null;
      if (completedQuantity < totalQuantity) {
        const now = new Date();
        const remaining = new Map<string, number>((session.ingredients ?? []).map((req: any) => [req.itemId, Number(req.quantity)]));
        for (const req of recipe.ingredients ?? []) remaining.set(req.itemId, Math.max(0, Number(remaining.get(req.itemId) ?? 0) - Number(req.quantity)));
        session.ingredients = [...remaining.entries()].filter(([, quantity]) => quantity > 0).map(([itemId, quantity]) => ({ itemId, quantity }));
        session.completedQuantity = completedQuantity;
        session.startedAt = now.toISOString();
        session.completesAt = new Date(now.getTime() + 10_000).toISOString();
        character.cookingSession = session;
        nextSession = session;
      } else {
        character.cookingSession = null;
      }
      await characterRepo.save(character);
      return { character, nextSession, outputQuantity: recipeOutputQuantity(recipe), announcement: { name: character.name, itemId: session.outputItemId, id: session.id + ':' + completedQuantity }, levelUp: character.cookingLevel > previousLevel, previousLevel, newLevel: character.cookingLevel };
    }));
    if (result) {
      await this.chatService?.announceCraft(characterId, result.announcement.name, result.announcement.itemId, result.announcement.id);
      await this.battleService?.publishItemsObtained(characterId, [{ itemId: result.announcement.itemId, quantity: result.outputQuantity }], 'craft');
      if (result.nextSession) await this.scheduleCookingCompletion(characterId, result.nextSession);
      await this.battleService.runFutureCombatMutation(characterId, async () => undefined);
      // Each unit is committed independently; the next 10-second unit starts from this completion.
    }
    return result;
  }

  private professionFields(profession: 'alchemy' | 'blacksmith') {
    return profession === 'alchemy'
      ? { recipes: this.dataService.getAlchemyRecipes()?.recipes ?? [], levelField: 'alchemyLevel', xpField: 'alchemyXp', label: 'Alchemy' }
      : { recipes: this.dataService.getBlacksmithRecipes()?.recipes ?? [], levelField: 'blacksmithLevel', xpField: 'blacksmithXp', label: 'Blacksmith' };
  }

  private professionProgress(character: Character, profession: 'alchemy' | 'blacksmith') {
    const fields = this.professionFields(profession);
    return professionProgressForXp(Number((character as any)[fields.xpField] ?? 0), Number((character as any)[fields.levelField] ?? 1));
  }

  private assertProfessionNpc(character: Character, npcId: string, profession: 'alchemy' | 'blacksmith'): any {
    const map = this.dataService.getMapById(character.currentMapId);
    if (!map || map.type !== 'town' || character.status !== 'town' || character.travelIntent != null || character.pendingMapTransition != null) {
      throw new BadRequestException('Profession services are only available while settled in Town');
    }
    if (!(map.npcIds ?? []).includes(npcId)) throw new BadRequestException('That specialist is not present in this Town');
    const npc = this.npcCatalog().find((row: any) => row.id === npcId && row.location === 'town');
    if (!npc?.types?.includes(profession)) throw new BadRequestException('This NPC does not offer ' + profession);
    return npc;
  }

  private async professionState(manager: EntityManager, character: Character, npcId: string, profession: 'alchemy' | 'blacksmith') {
    this.assertProfessionNpc(character, npcId, profession);
    const fields = this.professionFields(profession);
    const rows = await manager.getRepository(InventoryItem).find({ where: { characterId: character.id, location: 'inventory' }, order: { slotIndex: 'ASC' } });
    const capacity = (await getAccountCapacities(manager, character.id)).inventory;
    const totals = new Map<string, number>();
    for (const row of rows) totals.set(row.itemId, (totals.get(row.itemId) ?? 0) + Number(row.quantity));
    const progress = this.professionProgress(character, profession);
    const activeSessions = [character.cookingSession, character.craftingSession].filter(Boolean) as any[];
    const reserved: Record<string, number> = {};
    for (const session of activeSessions) for (const req of session.ingredients ?? []) reserved[req.itemId] = Number(reserved[req.itemId] ?? 0) + Number(req.quantity);
    const active = character.craftingSession?.profession === profession ? character.craftingSession : null;
    const recipes = fields.recipes.map((recipe: any) => {
      const ingredients = (recipe.ingredients ?? []).map((req: any) => ({ ...req, owned: totals.get(req.itemId) ?? 0,
        available: Math.max(0, (totals.get(req.itemId) ?? 0) - Number(reserved[req.itemId] ?? 0)), item: this.item(req.itemId) }));
      const output = this.item(recipe.outputItemId);
      const hasIngredients = ingredients.every((req: any) => req.available >= Number(req.quantity));
      const canReserveOutput = this.maxReservableOutputQuantity(rows, output, recipe, capacity) > 0;
      const maxByIngredients = ingredients.length ? Math.min(...ingredients.map((req: any) => Math.floor(req.available / Math.max(1, Number(req.quantity))))) : 0;
      const maxCraftQuantity = Math.max(0, Math.min(99, maxByIngredients, this.maxReservableOutputQuantity(rows, output, recipe, capacity)));
      return { ...recipe, output, ingredients, maxCraftQuantity, unlocked: progress.level >= Number(recipe.requiredLevel), hasIngredients, canReserveOutput,
        available: recipe.availability !== 'future' && !active && !character.cookingSession && !character.craftingSession && maxCraftQuantity >= 1 && this.dataService.getMapById(character.currentMapId)?.type === 'town' && character.status === 'town' && !character.travelIntent && !character.pendingMapTransition
          && progress.level >= Number(recipe.requiredLevel) && hasIngredients && canReserveOutput };
    });
    return { characterId: character.id, npcId, profession, progress, recipes, session: active, otherSessionActive: !!character.cookingSession || !!(character.craftingSession && !active) };
  }

  async getProfessionState(characterId: string, npcId: string, profession: 'alchemy' | 'blacksmith') {
    await this.reconcileCrafting(characterId);
    return this.characterRepo.manager.transaction(async manager => {
      const character = await manager.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      return this.professionState(manager, character, npcId, profession);
    });
  }

  private async scheduleCraftingCompletion(characterId: string, session: any) {
    const delay = Math.max(0, Date.parse(session.completesAt) - Date.now());
    await this.bullQueue.add('complete-crafting', { characterId, sessionId: session.id, generation: session.generation },
      { jobId: 'crafting-' + characterId + '-' + session.id, delay, removeOnComplete: true, attempts: 10, backoff: { type: 'exponential', delay: 1000 } });
  }

  async startProfessionCrafting(characterId: string, npcId: string, profession: 'alchemy' | 'blacksmith', recipeId: string, quantity = 1) {
    quantity = Math.max(1, Math.min(99, Math.floor(Number(quantity) || 1)));
    const fields = this.professionFields(profession);
    const recipe = fields.recipes.find((row: any) => row.id === recipeId);
    if (!recipe) throw new BadRequestException('Unknown ' + fields.label + ' recipe');
    if (recipe.availability === 'future') throw new BadRequestException('This recipe is future content and is not available');
    const result = await this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const character = await this.characterForTown(manager, characterId);
      this.assertProfessionNpc(character, npcId, profession);
      if (character.cookingSession || character.craftingSession) throw new BadRequestException('A crafting session is already active');
      const state = await this.professionState(manager, character, npcId, profession);
      const candidate = state.recipes.find((row: any) => row.id === recipeId);
      if (!candidate?.unlocked) throw new BadRequestException(fields.label + ' level too low for this recipe');
      if (quantity > Number(candidate?.maxCraftQuantity ?? 0)) throw new BadRequestException('Not enough ingredients or inventory capacity for that batch');

      const now = new Date();
      const session = { id: randomUUID(), generation: randomUUID(), recipeVersion: recipeVersion(recipe), profession, npcId, recipeId, quantity, startedAt: now.toISOString(),
        completesAt: new Date(now.getTime() + 10_000).toISOString(),
        ingredients: recipe.ingredients.map((req: any) => ({ itemId: req.itemId, quantity: Number(req.quantity) * quantity })),
        outputItemId: recipe.outputItemId, outputQuantity: quantity, xpReward: Number(recipe.xpReward) * quantity };
      character.craftingSession = session; await manager.getRepository(Character).save(character);
      return { session };
    }));
    await this.scheduleCraftingCompletion(characterId, result.session);
    return this.getProfessionState(characterId, npcId, profession);
  }

  async cancelProfessionCrafting(characterId: string, npcId: string, profession: 'alchemy' | 'blacksmith', sessionId?: string) {
    const result = await this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const character = await manager.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      this.assertProfessionNpc(character, npcId, profession);
      const session = character.craftingSession;
      if (!session || session.profession !== profession) throw new BadRequestException('No active ' + this.professionFields(profession).label + ' session');
      if (sessionId && session.id !== sessionId) throw new BadRequestException('Crafting session has changed');
      if (Date.now() >= Date.parse(session.completesAt)) return { complete: true, sessionId: session.id, batchId: session.batchId ?? session.id };
      character.craftingSession = null; await manager.getRepository(Character).save(character);
      return { complete: false, sessionId: session.id };
    }));
    if (result.complete) {
      await this.completeCrafting(characterId, result.sessionId);
      const pendingId = await this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
        const character = await manager.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
        const pending = character?.craftingSession;
        if (!pending || (pending.batchId ?? pending.id) !== result.batchId) return null;
        character.craftingSession = null;
        await manager.getRepository(Character).save(character);
        return pending.id;
      }));
      if (pendingId) { const job = await this.bullQueue.getJob('crafting-' + characterId + '-' + pendingId); if (job) await job.remove().catch(() => undefined); }
    }
    else { const job = await this.bullQueue.getJob('crafting-' + characterId + '-' + result.sessionId); if (job) await job.remove().catch(() => undefined); }
    return this.getProfessionState(characterId, npcId, profession);
  }

  async reconcileCrafting(characterId?: string) {
    const characters = characterId ? [await this.characterRepo.findOne({ where: { id: characterId } })].filter(Boolean) as Character[] : await this.characterRepo.find({ where: {} });
    for (const character of characters) {
      const session = character.craftingSession;
      if (!session?.id || !session.completesAt) continue;
      const current = this.professionFields(session.profession).recipes.find((row: any) => row.id === session.recipeId);
      if (!sessionRecipeMatches(session, current, session.profession)) { await this.completeCrafting(character.id, session.id); continue; }
      const jobId = 'crafting-' + character.id + '-' + session.id;
      const job = await this.bullQueue.getJob(jobId).catch(() => null);
      if (!job) await this.scheduleCraftingCompletion(character.id, session);
      if (Date.now() >= Date.parse(session.completesAt)) await this.completeCrafting(character.id, session.id);
    }
  }

  async completeCrafting(characterId: string, sessionId: string) {
    const result = await this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const characterRepo = manager.getRepository(Character);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const session = character.craftingSession;
      if (!session || session.id !== sessionId) return null;
      const candidateRecipe = this.professionFields(session.profession).recipes.find((row: any) => row.id === session.recipeId);
      if (!sessionRecipeMatches(session, candidateRecipe, session.profession)) { character.craftingSession = null; await characterRepo.save(character); return null; }
      if (Date.now() < Date.parse(session.completesAt)) return null;
      const profession = session.profession as 'alchemy' | 'blacksmith';
      if (profession !== 'alchemy' && profession !== 'blacksmith') throw new BadRequestException('Unknown crafting profession');
      const fields = this.professionFields(profession);
      const recipe = fields.recipes.find((row: any) => row.id === session.recipeId);
      if (!recipe || recipe.outputItemId !== session.outputItemId) throw new BadRequestException('Crafting recipe changed during session');
      const invRepo = manager.getRepository(InventoryItem);
      const rows = await invRepo.find({ where: { characterId, location: 'inventory' }, lock: { mode: 'pessimistic_write' } });
      const totals = new Map<string, number>();
      for (const row of rows) totals.set(row.itemId, (totals.get(row.itemId) ?? 0) + Number(row.quantity));
      for (const req of recipe.ingredients ?? []) if ((totals.get(req.itemId) ?? 0) < Number(req.quantity)) throw new BadRequestException('Reserved ingredient missing: ' + req.itemId);
      const origin = this.craftOrigin(recipe, rows);
      for (const req of recipe.ingredients ?? []) await this.inventoryService.removeItem(characterId, req.itemId, Number(req.quantity), manager, true);
      const output = this.item(session.outputItemId);
      let instanceData: any = null;
      const roll = output.randomRollOnCraft;
      if (output.type === 'equipment' && roll?.enabled) {
        const pool: string[] = Array.isArray(roll.attributesPool) ? roll.attributesPool : [];
        if (pool.length) {
          const digest = createHash('sha256').update(session.id + ':' + session.recipeId + ':' + output.id + ':craft-roll').digest();
          const min = Math.max(1, Math.floor(Number(roll.min ?? 1))), max = Math.max(min, Math.floor(Number(roll.max ?? min)));
          instanceData = { rolledAttribute: pool[digest.readUInt32BE(0) % pool.length], rolledValue: min + digest.readUInt32BE(4) % (max - min + 1), craftedByProfession: profession, craftedRecipeId: recipe.id };
        }
      }
      await this.inventoryService.addItem(characterId, session.outputItemId, recipeOutputQuantity(recipe), 'inventory', { ...instanceData, ...origin }, manager, true);
      const knownItems = Array.isArray(character.knownItemIds) ? character.knownItemIds : [];
      if (!knownItems.includes(session.outputItemId)) character.knownItemIds = [...knownItems, session.outputItemId];
      const previousLevel = Math.max(1, Number((character as any)[fields.levelField] ?? 1));
      (character as any)[fields.xpField] = Number((character as any)[fields.xpField] ?? 0) + Number(recipe.xpReward ?? 0);
      (character as any)[fields.levelField] = Math.max(previousLevel, this.cookingLevelForXp(Number((character as any)[fields.xpField])));
      const total = Math.max(1, Number(session.quantity ?? session.outputQuantity ?? 1));
      const completedQuantity = Number(session.completedQuantity ?? 0) + 1;
      let nextSession: any = null;
      if (completedQuantity < total) {
        const now = Date.now();
        nextSession = { ...session, id: randomUUID(), batchId: session.batchId ?? session.id, completedQuantity,
          startedAt: new Date(now).toISOString(), completesAt: new Date(now + 10_000).toISOString(),
          ingredients: recipe.ingredients.map((req: any) => ({ itemId: req.itemId, quantity: Number(req.quantity) * (total - completedQuantity) })) };
      }
      character.craftingSession = nextSession; await characterRepo.save(character);
      return { nextSession, outputQuantity: recipeOutputQuantity(recipe), announcement: { name: character.name, itemId: session.outputItemId, id: session.id }, levelUp: Number((character as any)[fields.levelField]) > previousLevel };
    }));
    if (result) {
      await this.chatService?.announceCraft(characterId, result.announcement.name, result.announcement.itemId, result.announcement.id);
      await this.battleService?.publishItemsObtained(characterId, [{ itemId: result.announcement.itemId, quantity: result.outputQuantity }], 'craft');
      if (result.nextSession) await this.scheduleCraftingCompletion(characterId, result.nextSession);
      await this.battleService.runFutureCombatMutation(characterId, async () => undefined);
    }
    return result;
  }

  async getWarehouse(characterId: string): Promise<InventoryItem[]> { await this.assertTown(characterId); return this.inventoryRepo.find({ where: { characterId, location: 'warehouse' }, order: { slotIndex: 'ASC' } }); }
  async getWarehouseCapacity(characterId: string) { await this.assertTown(characterId); const used = await this.inventoryRepo.count({ where: { characterId, location: 'warehouse' } }); return { used, max: (await getAccountCapacities(this.characterRepo.manager, characterId)).warehouse }; }
  async depositToWarehouse(characterId: string, itemId: string, quantity: number) { await this.assertTown(characterId); return this.inventoryService.transferToWarehouse(characterId, itemId, quantity); }
  async withdrawFromWarehouse(characterId: string, itemId: string, quantity: number) { await this.assertTown(characterId); return this.inventoryService.transferFromWarehouse(characterId, itemId, quantity); }
  async transferWarehouseRow(characterId: string, rowId: string, direction: 'deposit' | 'withdraw') {
    await this.assertTown(characterId);
    return this.inventoryService.transferInventoryRow(characterId, rowId, direction === 'deposit' ? 'inventory' : 'warehouse', direction === 'deposit' ? 'warehouse' : 'inventory');
  }
  async moveWarehouseRow(characterId: string, rowId: string, targetSlotIndex: number): Promise<InventoryItem[]> { await this.assertTown(characterId); return (await this.inventoryService.moveItemToSlot(characterId, rowId, targetSlotIndex, 'warehouse')).items; }
  async sortWarehouse(characterId: string, rowIds: string[]): Promise<InventoryItem[]> { await this.assertTown(characterId); return (await this.inventoryService.sortInventory(characterId, rowIds, 'warehouse')).items; }
  async getTownNews() { return []; }
}
