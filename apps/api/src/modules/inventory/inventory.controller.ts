import { Controller, Get, Post, Put, UseGuards, Request, Body, Param, Query, BadRequestException, Inject, Optional, forwardRef } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { CharacterService } from '../character/character.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BattleService } from '../battle/battle.service';
import { TownRosterService } from '../presence/town-roster.service';

@Controller('inventory')
@UseGuards(JwtAuthGuard)
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly characterService: CharacterService,
    @Inject(forwardRef(() => BattleService)) private readonly battleService: BattleService,
    @Optional() private readonly townRoster?: TownRosterService,
  ) {}

  /**
   * Get full inventory for character
   */
  @Get()
  async getInventory(@Request() req: any) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    return {
      items: await this.inventoryService.getInventory(character.id),
      stateVersion: character.stateVersion,
    };
  }

  private async getConsistentInventorySnapshot(characterId: string) {
    // Inventory and Character are changed together. Re-read until the revision is
    // stable around the inventory query so a concurrent battle/mutation cannot
    // pair new Character state with an older set of item slots.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const character = await this.characterService.getCharacterDtoById(characterId);
      if (!character) throw new BadRequestException('Character not found');
      const items = await this.inventoryService.getInventory(characterId);
      const persistedCharacter = await this.characterService.getCharacterById(characterId);
      if (persistedCharacter?.stateVersion === character.stateVersion) {
        return { items, character, stateVersion: character.stateVersion };
      }
    }
    throw new BadRequestException('Inventory changed; reload and retry');
  }

  /** Move an existing inventory item to a visual slot, swapping when occupied. */
  @Put('slot')
  async moveItemToSlot(
    @Request() req: any,
    @Body() body: { itemId: string; targetSlotIndex: number },
  ) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    await this.inventoryService.moveItemToSlot(
      character.id,
      body.itemId,
      Number(body.targetSlotIndex),
    );
    return this.getConsistentInventorySnapshot(character.id);
  }

  /** Split a stack after any active battle via the durable combat action interceptor. */
  @Put('split')
  async splitStack(
    @Request() req: any,
    @Body() body: { itemId: string; quantity: number; clientRequestId?: string },
  ) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    await this.inventoryService.splitStack(character.id, body?.itemId, body?.quantity);
    return this.getConsistentInventorySnapshot(character.id);
  }

  /** Permanently destroy one whole inventory stack (drag-to-ground discard). */
  @Post('discard')
  async discardStack(
    @Request() req: any,
    @Body() body: { itemId: string },
  ) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    const rowId = String(body?.itemId ?? '');
    // Discarding a consumable can change what future queued battles may drink.
    // runFutureCombatMutation already holds the `character:<id>` advisory lock that
    // PartyService.serialized takes, so never nest party.serialized in here: it would wait
    // on that lock from another connection forever. discardStack checks shared battles itself.
    await this.battleService.runFutureCombatMutation(character.id, () =>
      this.inventoryService.discardStack(character.id, rowId));
    return this.getConsistentInventorySnapshot(character.id);
  }

  /** Sort by item type/name and compact all items into consecutive slots. */
  @Put('sort')
  async sortInventory(
    @Request() req: any,
    @Body() body: { itemIds: string[] },
  ) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    await this.inventoryService.sortInventory(character.id, body.itemIds);
    return this.getConsistentInventorySnapshot(character.id);
  }

  /**
   * Get warehouse items for character
   */
  @Get('warehouse')
  async getWarehouse(@Request() req: any) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    return this.inventoryService.getWarehouse(character.id);
  }

  /**
   * Get count of a specific item
   */
  @Get('item/:itemId/count')
  async getItemCount(@Request() req: any, @Param('itemId') itemId: string) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    return { count: await this.inventoryService.getItemCount(character.id, itemId) };
  }

  /**
   * Remove item from inventory
   */
  @Post('remove')
  async removeItem(@Request() req: any, @Body() body: { itemId: string; quantity: number }) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    const party = this.battleService.partyCoordinator?.();
    if (party) {
      await party.serialized([character.id], async ctx => {
        const active = await ctx.manager.query('SELECT 1 FROM active_battle_participants WHERE "characterId"=$1', [character.id]);
        if (active.length) throw new BadRequestException('Items are reserved during a shared battle');
        await this.inventoryService.removeItem(character.id, body.itemId, body.quantity, ctx.manager);
      });
    } else {
      await this.inventoryService.removeItem(character.id, body.itemId, body.quantity);
    }
    return { success: true };
  }

  @Post('use')
  async useConsumable(@Request() req: any, @Body() body: { itemId: string; inventoryItemId?: string }) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    // Settle the latest completed non-battle regen tick before applying the item.
    // An active battle is detected by the service and leaves its immutable state alone.
    await this.characterService.applyOffBattleRegeneration(character.id);
    await this.battleService.runFutureCombatMutation(character.id, () =>
      this.inventoryService.useConsumable(character.id, body.itemId, undefined, undefined, body.inventoryItemId),
    );
    // Everyone in town sees the status it gave or cured. Best effort.
    void this.townRoster?.refresh(character.id).catch(() => undefined);
    const characterAfter = await this.characterService.getCharacterDtoById(character.id);
    if (!characterAfter) throw new BadRequestException('Character not found');
    return {
      character: characterAfter,
      inventory: await this.inventoryService.getInventory(character.id),
      stateVersion: characterAfter.stateVersion,
    };
  }

  /**
   * Transfer item to warehouse
   */
  @Post('to-warehouse')
  async transferToWarehouse(@Request() req: any, @Body() body: { itemId: string; quantity: number }) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    await this.inventoryService.transferToWarehouse(character.id, body.itemId, body.quantity);
    return { success: true };
  }

  /**
   * Transfer item from warehouse
   */
  @Post('from-warehouse')
  async transferFromWarehouse(@Request() req: any, @Body() body: { itemId: string; quantity: number }) {
    const userId = req.user.userId;
    const character = await this.characterService.getCharacterByUserId(userId);
    await this.inventoryService.transferFromWarehouse(character.id, body.itemId, body.quantity);
    return { success: true };
  }


}
