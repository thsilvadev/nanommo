import { NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

export interface AccountCapacities { inventory: number; warehouse: number; gambit: number }
/** Read in the current character-locked transaction when mutating inventory. */
export async function getAccountCapacities(manager: EntityManager, characterId: string): Promise<AccountCapacities> {
  const [row] = await manager.query(`SELECT u.inventory_extra_slots, u.warehouse_extra_slots, u.gambit_extra_pages FROM users u JOIN characters c ON c."userId"=u.id WHERE c.id=$1`, [characterId]);
  if (!row) throw new NotFoundException('Character not found');
  return { inventory: 50 + Number(row.inventory_extra_slots), warehouse: 15 + Number(row.warehouse_extra_slots), gambit: 3 + Number(row.gambit_extra_pages) };
}
