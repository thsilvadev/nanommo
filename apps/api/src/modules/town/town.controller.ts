import { Controller, Get, Post, Put, UseGuards, Request, Body, Param, NotFoundException, BadRequestException } from '@nestjs/common';
import { TownService } from './town.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CharacterService } from '../character/character.service';
import { EssenceSplitDto } from './dto/essence-split.dto';

@Controller('town')
@UseGuards(JwtAuthGuard)
export class TownController {
  constructor(
    private readonly townService: TownService,
    private readonly characterService: CharacterService,
  ) {}

  private async characterId(req: any): Promise<string> {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new NotFoundException('Character not found');
    return character.id;
  }

  @Get('vendor/catalog')
  async getVendorCatalog(@Request() req: any) { return this.townService.getVendorCatalog(await this.characterId(req)); }

  @Get('vendor/:vendorId/stock')
  async getVendorStock(@Request() req: any, @Param('vendorId') vendorId: string) { return this.townService.getVendorStock(await this.characterId(req), vendorId); }

  @Get('vendor/:vendorId/quote/:itemId')
  async getVendorQuote(@Request() req: any, @Param('vendorId') vendorId: string, @Param('itemId') itemId: string) { return this.townService.getVendorQuote(await this.characterId(req), vendorId, itemId, req.query?.sourceInventoryItemId); }

  @Post('vendor/:vendorId/buy')
  async buyFromVendor(@Request() req: any, @Param('vendorId') vendorId: string, @Body() body: { itemId: string; quantity: number }) {
    return this.townService.buyFromVendor(await this.characterId(req), vendorId, body.itemId, body.quantity);
  }

  @Post('vendor/:vendorId/sell')
  async sellToVendor(@Request() req: any, @Param('vendorId') vendorId: string, @Body() body: { itemId: string; quantity: number; sourceInventoryItemId?: string }) {
    return this.townService.sellToVendor(await this.characterId(req), vendorId, body.itemId, body.quantity, body.sourceInventoryItemId);
  }

  @Post('vendor/:vendorId/sell-stacks')
  async sellStacks(@Request() req: any, @Param('vendorId') vendorId: string, @Body() body: { stacks?: unknown; expectedGold?: unknown }) {
    const characterId = await this.characterId(req);
    const sale = await this.townService.sellStacks(characterId, vendorId, body?.stacks, body?.expectedGold);
    const snapshot = await this.townService.readSaleSnapshot(characterId).catch(() => undefined);
    return { goldReceived: sale.goldReceived, snapshot };
  }

  @Get('warehouse/contents')
  async getWarehouse(@Request() req: any) { return this.townService.getWarehouse(await this.characterId(req)); }
  @Get('warehouse/capacity')
  async getWarehouseCapacity(@Request() req: any) { return this.townService.getWarehouseCapacity(await this.characterId(req)); }
  @Post('warehouse/deposit')
  async depositToWarehouse(@Request() req: any, @Body() body: { itemId: string; quantity: number }) { return this.townService.depositToWarehouse(await this.characterId(req), body.itemId, body.quantity); }
  @Post('warehouse/withdraw')
  async withdrawFromWarehouse(@Request() req: any, @Body() body: { itemId: string; quantity: number }) { return this.townService.withdrawFromWarehouse(await this.characterId(req), body.itemId, body.quantity); }
  @Post('warehouse/transfer')
  async transferWarehouseRow(@Request() req: any, @Body() body: { rowId: string; direction: 'deposit' | 'withdraw' }) {
    if (!body?.rowId || !['deposit', 'withdraw'].includes(body.direction)) throw new BadRequestException('A source row and valid transfer direction are required');
    return this.townService.transferWarehouseRow(await this.characterId(req), body.rowId, body.direction);
  }

  /** Same as the bag: moves a row to a slot, joining equal stacks and swapping otherwise. */
  @Put('warehouse/slot')
  async moveWarehouseRow(@Request() req: any, @Body() body: { itemId: string; targetSlotIndex: number }) { return this.townService.moveWarehouseRow(await this.characterId(req), body?.itemId, Number(body?.targetSlotIndex)); }
  @Put('warehouse/sort')
  async sortWarehouse(@Request() req: any, @Body() body: { itemIds: string[] }) { return this.townService.sortWarehouse(await this.characterId(req), body?.itemIds); }

  @Get('npcs')
  async getTownNPCs(@Request() req: any) { return this.townService.getTownNPCs(await this.characterId(req)); }
  @Post('npcs/:npcId/respec')
  async respecAtOracle(@Request() req: any, @Param('npcId') npcId: string) {
    if (npcId !== 'oracle') throw new NotFoundException('Respec service not found');
    return this.townService.respecAtOracle(await this.characterId(req));
  }

  @Post('essence/split')
  async splitEssence(@Request() req: any, @Body() body: EssenceSplitDto) {
    const characterId = await this.characterId(req);
    const split = await this.townService.splitEssence(characterId, body);
    // The gold is spent by now: a failed read must not look like a refusal.
    const snapshot = await this.townService.readSaleSnapshot(characterId).catch(() => undefined);
    return { split, snapshot };
  }

  @Get('npcs/:npcId/dialogue')
  async getNpcDialogue(@Request() req: any, @Param('npcId') npcId: string) {
    return this.townService.getNpcDialogue(await this.characterId(req), npcId);
  }
  @Post('npcs/:npcId/dialogue')
  async chooseNpcDialogue(@Request() req: any, @Param('npcId') npcId: string, @Body() body: { choiceId: string; nodeId?: string }) {
    return this.townService.chooseNpcDialogue(await this.characterId(req), npcId, body.choiceId, body.nodeId);
  }
  @Post('npcs/:npcId/interact')
  async interactWithNPC(@Request() req: any, @Param('npcId') npcId: string, @Body() body: { action: string }) {
    return this.townService.interactWithNPC(await this.characterId(req), npcId, body.action);
  }
  @Get('npcs/uncle_phillip/cooking')
  async getCookingState(@Request() req: any) { return this.townService.getCookingState(await this.characterId(req)); }
  @Post('npcs/uncle_phillip/cooking/start')
  async startCooking(@Request() req: any, @Body() body: { recipeId: string; quantity?: number }) {
    if (!body || typeof body.recipeId !== 'string' || !body.recipeId) throw new BadRequestException('recipeId is required');
    return this.townService.startCooking(await this.characterId(req), body.recipeId, body.quantity ?? 1);
  }
  @Post('npcs/uncle_phillip/cooking/cancel')
  async cancelCooking(@Request() req: any, @Body() body: { sessionId?: string }) { return this.townService.cancelCooking(await this.characterId(req), body?.sessionId); }

  @Get('npcs/:npcId/:profession')
  async getProfessionState(@Request() req: any, @Param('npcId') npcId: string, @Param('profession') profession: string) {
    if (profession !== 'alchemy' && profession !== 'blacksmith') throw new BadRequestException('Unknown profession');
    return this.townService.getProfessionState(await this.characterId(req), npcId, profession);
  }
  @Post('npcs/:npcId/:profession/start')
  async startProfessionCrafting(@Request() req: any, @Param('npcId') npcId: string, @Param('profession') profession: string, @Body() body: { recipeId: string; quantity?: number }) {
    if (profession !== 'alchemy' && profession !== 'blacksmith') throw new BadRequestException('Unknown profession');
    if (!body || typeof body.recipeId !== 'string' || !body.recipeId) throw new BadRequestException('recipeId is required');
    return this.townService.startProfessionCrafting(await this.characterId(req), npcId, profession, body.recipeId, body.quantity ?? 1);
  }
  @Post('npcs/:npcId/:profession/cancel')
  async cancelProfessionCrafting(@Request() req: any, @Param('npcId') npcId: string, @Param('profession') profession: string, @Body() body: { sessionId?: string }) {
    if (profession !== 'alchemy' && profession !== 'blacksmith') throw new BadRequestException('Unknown profession');
    return this.townService.cancelProfessionCrafting(await this.characterId(req), npcId, profession, body?.sessionId);
  }

  @Get('news')
  getTownNews() { return this.townService.getTownNews(); }
}
