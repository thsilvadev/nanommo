import { Controller, Get, Post, Put, Delete, UseGuards, Request, Body, Param, Query, NotFoundException } from '@nestjs/common';
import { MarketService } from './market.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Character } from '../../database/entities/character.entity';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ShopTitleDto } from './dto/shop-title.dto';

@Controller('market')
@UseGuards(JwtAuthGuard)
export class MarketController {
  constructor(
    private readonly marketService: MarketService,
    @InjectRepository(Character) private readonly characterRepo: Repository<Character>,
  ) {}

  private async resolveCharacterId(req: any): Promise<string> {
    const userId = String(req?.user?.userId ?? '');
    if (!userId) throw new NotFoundException('Authenticated account was not found');
    const character = await this.characterRepo.findOne({ where: { userId } });
    if (!character) throw new NotFoundException('Character not found');
    return character.id;
  }

  @Get('listings')
  async searchListings(@Query() query: { query?: string; type?: string; tier?: string; minPrice?: string; maxPrice?: string; sort?: string; page?: string; pageSize?: string; sellerCharacterId?: string }) {
    return this.marketService.searchListings(query);
  }

  /** The player's shop title ("lojinha"), shown over their head in town while they have a listing. */
  @Get('shop-title')
  async getShopTitle(@Request() req: any) {
    return this.marketService.getShopTitle(await this.resolveCharacterId(req));
  }

  /** Set the shop title; an empty title removes it. */
  @Put('shop-title')
  async setShopTitle(@Request() req: any, @Body() body: ShopTitleDto) {
    return this.marketService.setShopTitle(await this.resolveCharacterId(req), body?.title);
  }

  @Get('suggestion/:itemId')
  async getPriceSuggestion(@Request() req: any, @Param('itemId') itemId: string) {
    return this.marketService.getPriceSuggestion(await this.resolveCharacterId(req), itemId);
  }

  /**
   * Get all active orders for an item
   */
  @Get('orders/:itemId')
  async getMarketOrders(@Param('itemId') itemId: string) {
    return this.marketService.getMarketOrders(itemId);
  }

  /**
   * Get sell orders (lowest asks) for an item
   */
  @Get('orders/:itemId/sell')
  async getSellOrders(@Param('itemId') itemId: string) {
    return this.marketService.getSellOrders(itemId);
  }

  /**
   * Get price history for an item
   */
  @Get('history/:itemId')
  async getPriceHistory(@Param('itemId') itemId: string, @Query('days') days: number = 7) {
    return this.marketService.getPriceHistory(itemId, days);
  }

  /**
   * Get character's active orders
   */
  @Get('my-orders')
  async getCharacterOrders(@Request() req: any) {
    const characterId = await this.resolveCharacterId(req);
    return this.marketService.getCharacterOrders(characterId);
  }

  /**
   * Get character's completed deals
   */
  @Get('my-deals')
  async getCharacterDeals(@Request() req: any) {
    const characterId = await this.resolveCharacterId(req);
    return this.marketService.getCharacterDeals(characterId);
  }

  /**
   * Place a sell order
   */
  @Post('orders/sell')
  async placeSellOrder(
    @Request() req: any,
    @Body() body: { itemId: string; quantity: number; pricePerUnit: number; inventoryItemId?: string; itemInstanceData?: any },
  ) {
    const characterId = await this.resolveCharacterId(req);
    return this.marketService.placeSellOrder(
      characterId,
      body.itemId,
      body.quantity,
      body.pricePerUnit,
      body.itemInstanceData,
      body.inventoryItemId,
    );
  }


  /** Purchase part or all of an active sell listing. */
  @Post('orders/:orderId/purchase')
  async purchaseOrder(
    @Request() req: any,
    @Param('orderId') orderId: string,
    @Body() body: { quantity: number },
  ) {
    return this.marketService.purchaseOrder(await this.resolveCharacterId(req), orderId, body.quantity);
  }

  /**
   * Cancel an order
   */
  @Delete('orders/:orderId')
  async cancelOrder(@Request() req: any, @Param('orderId') orderId: string) {
    const characterId = await this.resolveCharacterId(req);
    await this.marketService.cancelOrder(orderId, characterId);
    return { success: true };
  }
}
