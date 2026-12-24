import { BadRequestException } from '@nestjs/common';
import { isDeepStrictEqual } from 'util';
import { EntityManager } from 'typeorm';
import { essenceIds } from '@nanommo/shared';
import { Character } from '../../database/entities/character.entity';
import { InventoryItem } from '../../database/entities/inventory-item.entity';
import { getAccountCapacities } from '../character/account-capacity';
import type { DataService } from '../data/data.service';
import { actionsOnHold, refuse } from '../equipment/essence-socket';
import { pendingCraftsFit, projectedGrant } from '../inventory/crafting-reservation';
import type { InventoryService } from '../inventory/inventory.service';
import type { EssenceSplitDto } from './dto/essence-split.dto';

/**
 * Takes essences out of a bagged piece: the chosen one is destroyed, or the piece is and all of them come back.
 * `character` is already locked by the caller, whose transaction this runs in; every refusal comes before the first write.
 */
export async function splitEssence(manager: EntityManager, data: DataService, inventory: InventoryService, character: Character, priceByTier: Record<string, number>, seen: EssenceSplitDto) {
  const repo = manager.getRepository(InventoryItem);
  const gear = await repo.findOne({ where: { id: seen.inventoryItemId, characterId: character.id, location: 'inventory' }, lock: { mode: 'pessimistic_write' } });
  if (!gear) return refuse('ESSENCE_GEAR_NOT_FOUND');
  if (gear.itemId !== seen.itemId || !isDeepStrictEqual(gear.instanceData ?? {}, seen.instanceData ?? {})) refuse('ESSENCE_GEAR_CHANGED');
  const held = essenceIds(gear.instanceData);
  const price = Number(priceByTier[String(data.getItemById(gear.itemId)?.tier)]);
  if (!held.length || !(price > 0)) refuse('ESSENCE_SPLIT_EMPTY');
  if (Object.values(character.pendingEquipmentChanges ?? {}).some(change => change?.inventoryItemId === gear.id)) refuse('ESSENCE_GEAR_RESERVED');
  const sockets = await actionsOnHold(manager, character.id, gear);
  if (sockets.some(socket => socket.equipmentInventoryItemId === gear.id)) refuse('ESSENCE_GEAR_RESERVED');
  const lost = seen.essenceId ?? (held.length === 1 ? held[0] : '');
  if (seen.keep === 'equipment' && !held.includes(lost)) refuse('ESSENCE_SPLIT_CHOICE');
  if (Number(character.gold) < price) refuse('ESSENCE_SPLIT_GOLD');

  if (seen.keep === 'essence') {
    // All of them or none, counting the slot the piece frees. A running craft keeps the slots its output needs.
    const capacity = (await getAccountCapacities(manager, character.id)).inventory;
    let projected: any[] | null = (await repo.find({ where: { characterId: character.id, location: 'inventory' } })).filter(row => row.id !== gear.id);
    for (const id of held) projected = projected && projectedGrant(projected, data.getItemById(id), 1, null, capacity);
    if (!projected) return refuse('ESSENCE_SPLIT_ROOM');
    if (!pendingCraftsFit(data, projected, character, capacity)) throw new BadRequestException('Inventory space is reserved for your active crafting session');
    await repo.remove(gear);
    for (const id of held) await inventory.addItem(character.id, id, 1, 'inventory', undefined, manager);
  } else {
    const { essences: _all, ...rest } = gear.instanceData as Record<string, any>;
    const left = held.filter(id => id !== lost);
    const instanceData = { ...rest, ...(left.length ? { essences: left } : {}) };
    // A piece with nothing else on it is plain again, as the shop sells it.
    gear.instanceData = Object.keys(instanceData).length ? instanceData : null;
    await repo.save(gear);
  }
  character.gold = Number(character.gold) - price;
  await manager.getRepository(Character).save(character);
  return { keep: seen.keep, goldSpent: price, essences: seen.keep === 'essence' ? held : [lost] };
}
