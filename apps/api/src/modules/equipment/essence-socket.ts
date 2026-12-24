import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isDeepStrictEqual } from 'util';
import { EntityManager, In } from 'typeorm';
import { essenceIds, essenceSocketError } from '@nanommo/shared';
import { Character } from '../../database/entities/character.entity';
import { InventoryItem } from '../../database/entities/inventory-item.entity';
import type { DataService } from '../data/data.service';
import type { EssenceSocketDto } from './dto/essence-socket.dto';

/** Why an essence cannot go into a piece, or come out of it: a stable code for the client and its English text. */
export const ESSENCE_REFUSALS = {
  ESSENCE_NOT_FOUND: 'That essence is no longer in your bag.',
  ESSENCE_GEAR_NOT_FOUND: 'That gear must be in your bag, unequipped.',
  ESSENCE_GEAR_CHANGED: 'That gear changed. Pick it again.',
  ESSENCE_GEAR_RESERVED: 'That gear will be equipped when the battle ends.',
  ESSENCE_GEAR_HELD: 'That gear is waiting to take an essence when the battle ends.',
  ESSENCE_TIER: 'Tier 1 gear cannot hold an essence.',
  ESSENCE_SLOT: 'This essence does not fit that gear.',
  ESSENCE_FULL: 'That gear cannot hold any more essences.',
  ESSENCE_DUPLICATE: 'That gear already holds this essence.',
  ESSENCE_SPLIT_PLACE: 'Only Dona Zefa, in Kwaiouá Taba, can pull an essence out.',
  ESSENCE_SPLIT_EMPTY: 'That gear holds no essence.',
  ESSENCE_SPLIT_CHOICE: 'Choose which essence will be destroyed.',
  ESSENCE_SPLIT_GOLD: 'You do not have enough gold.',
  ESSENCE_SPLIT_ROOM: 'There is no room in your bag for both essences. Free a slot first.',
} as const;
type Refusal = keyof typeof ESSENCE_REFUSALS;
const RULE_REFUSALS = { tier: 'ESSENCE_TIER', slot: 'ESSENCE_SLOT', full: 'ESSENCE_FULL', duplicate: 'ESSENCE_DUPLICATE' } as const;

export function refuse(code: Refusal): never {
  const body = { code, message: ESSENCE_REFUSALS[code] };
  if (code === 'ESSENCE_GEAR_CHANGED') throw new ConflictException(body);
  throw code.endsWith('_NOT_FOUND') ? new NotFoundException(body) : new BadRequestException(body);
}

/** What a socket on hold behind a party battle stores. `itemId` and `inventoryItemId` are the essence's, as in the other item actions. */
export interface QueuedEssenceSocket {
  itemId: string;
  inventoryItemId: string;
  equipmentInventoryItemId: string;
  equipmentItemId: string;
  equipmentInstanceData: any;
  /** Actions for the same piece that were already on hold: only their essences may have joined it since. */
  earlier: string[];
}

/** The two bag rows and the character, all locked and still what the player saw; the essence's rules are not checked here. */
async function lockRows(manager: EntityManager, characterId: string, seen: EssenceSocketDto) {
  const { essenceInventoryItemId: essenceRowId, equipmentInventoryItemId: gearRowId } = seen;
  const character = await manager.getRepository(Character).findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
  if (!character) throw new NotFoundException('Character not found');
  if (!isUUID(essenceRowId)) refuse('ESSENCE_NOT_FOUND');
  if (!isUUID(gearRowId)) refuse('ESSENCE_GEAR_NOT_FOUND');
  const rows = await manager.getRepository(InventoryItem).find({
    where: { id: In([essenceRowId, gearRowId]), characterId, location: 'inventory' }, order: { id: 'ASC' }, lock: { mode: 'pessimistic_write' },
  });
  const essence = rows.find(row => row.id === essenceRowId) ?? refuse('ESSENCE_NOT_FOUND');
  const gear = rows.find(row => row.id === gearRowId) ?? refuse('ESSENCE_GEAR_NOT_FOUND');
  if (essence.itemId !== seen.essenceItemId || gear.itemId !== seen.equipmentItemId || !isDeepStrictEqual(gear.instanceData ?? {}, seen.equipmentInstanceData ?? {})) refuse('ESSENCE_GEAR_CHANGED');
  if (Object.values(character.pendingEquipmentChanges ?? {}).some(change => change?.inventoryItemId === gear.id)) refuse('ESSENCE_GEAR_RESERVED');
  return { character, essence, gear };
}

function assertFits(data: DataService, essence: InventoryItem, gear: InventoryItem, essences: string[]): void {
  const error = essenceSocketError(data.getItemById(essence.itemId), data.getItemById(gear.itemId), { essences });
  if (error) refuse(RULE_REFUSALS[error]);
}

/** Item actions waiting for the battle to end; refuses a piece one of them will equip. */
export async function actionsOnHold(manager: EntityManager, characterId: string, gear: InventoryItem): Promise<Array<QueuedEssenceSocket & { id: string }>> {
  const pending: Array<{ id: string; kind: string; payload: any }> = await manager.query(
    `SELECT id,kind,payload FROM character_action_intents WHERE "characterId"=$1 AND status='pending' AND kind IN ('equip','essence_socket')`, [characterId]);
  // An equip that names no row takes the first one of that item, which may be this piece.
  if (pending.some(({ kind, payload }) => kind === 'equip' && (payload.inventoryItemId ? payload.inventoryItemId === gear.id : payload.itemId === gear.itemId))) refuse('ESSENCE_GEAR_RESERVED');
  return pending.filter(({ kind }) => kind === 'essence_socket').map(({ id, payload }) => ({ ...payload, id }));
}

/** Up-front checks for a socket queued behind a party battle; applyQueuedEssenceSocket re-checks everything when it runs. */
export async function validateQueuedEssenceSocket(manager: EntityManager, data: DataService, characterId: string, seen: EssenceSocketDto): Promise<QueuedEssenceSocket> {
  const { essence, gear } = await lockRows(manager, characterId, seen);
  const onHold = await actionsOnHold(manager, characterId, gear);
  if (onHold.filter(other => other.inventoryItemId === essence.id).length >= Number(essence.quantity)) refuse('ESSENCE_NOT_FOUND');
  const earlier = onHold.filter(other => other.equipmentInventoryItemId === gear.id);
  assertFits(data, essence, gear, [...essenceIds(gear.instanceData), ...earlier.map(other => other.itemId)]);
  return { itemId: essence.itemId, inventoryItemId: essence.id, equipmentInventoryItemId: gear.id, equipmentItemId: gear.itemId, equipmentInstanceData: gear.instanceData ?? null, earlier: earlier.map(other => other.id) };
}

async function spend(manager: EntityManager, data: DataService, { character, essence, gear }: Awaited<ReturnType<typeof lockRows>>) {
  assertFits(data, essence, gear, essenceIds(gear.instanceData));
  const repo = manager.getRepository(InventoryItem);
  const essences = [...essenceIds(gear.instanceData), essence.itemId];
  gear.instanceData = { ...(gear.instanceData ?? {}), essences };
  await repo.save(gear);
  essence.quantity = Number(essence.quantity) - 1;
  if (essence.quantity <= 0) await repo.remove(essence); else await repo.save(essence);
  // Items live in another table: without a change here stateVersion stays and the browser drops the answer.
  character.lastSeenAt = new Date();
  await manager.getRepository(Character).save(character);
  return { essenceId: essences[essences.length - 1], itemId: gear.itemId, inventoryItemId: gear.id, essences };
}

/** Puts one essence into a bagged piece, for good. Runs in the caller's transaction. */
export async function socketEssence(manager: EntityManager, data: DataService, characterId: string, seen: EssenceSocketDto) {
  const rows = await lockRows(manager, characterId, seen);
  await actionsOnHold(manager, characterId, rows.gear);
  return spend(manager, data, rows);
}

export async function applyQueuedEssenceSocket(manager: EntityManager, data: DataService, characterId: string, queued: QueuedEssenceSocket) {
  const applied: Array<{ payload: QueuedEssenceSocket }> = queued.earlier.length ? await manager.query(
    `SELECT payload FROM character_action_intents WHERE id=ANY($1::uuid[]) AND status='applied' ORDER BY sequence`, [queued.earlier]) : [];
  const equipmentInstanceData = applied.length
    ? { ...queued.equipmentInstanceData, essences: [...essenceIds(queued.equipmentInstanceData), ...applied.map(({ payload }) => payload.itemId)] }
    : queued.equipmentInstanceData;
  return spend(manager, data, await lockRows(manager, characterId, { ...queued, essenceInventoryItemId: queued.inventoryItemId, essenceItemId: queued.itemId, equipmentInstanceData }));
}
