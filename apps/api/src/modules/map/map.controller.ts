import { TownTeleportDto } from './dto/town-teleport.dto';
import { Controller, Get, Post, UseGuards, Request, Param, BadRequestException, Query, Body } from '@nestjs/common';
import { MapService } from './map.service';
import { CharacterService } from '../character/character.service';
import { MapPlayersService } from '../presence/map-players.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('maps')
@UseGuards(JwtAuthGuard)
export class MapController {
  constructor(
    private readonly mapService: MapService,
    private readonly characterService: CharacterService,
    private readonly mapPlayers: MapPlayersService,
  ) {}

  /**
   * Get all available maps
   */
  @Get()
  async getMaps() {
    return this.mapService.getMaps();
  }

  /**
   * Get maps recommended for character's level
   */
  @Get('recommended')
  async getRecommendedMaps(@Request() req: any) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    return this.mapService.getRecommendedMaps(character.id);
  }

  /** The other players on my map; `looks=1`: fewer, with their body and gear (the arena's passers). */
  @Get('current/players')
  async players(@Request() req: any, @Query('looks') looks?: string) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    return this.mapPlayers.around(character.id, looks === '1');
  }

  @Get('gm-teleport-mode')
  async gmTeleportMode(@Request() req: any) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    return { enabled: await this.mapService.gmTeleportEnabled(req.user.userId, character.id) };
  }

  @Post(':mapId/gm-teleport')
  async gmTeleport(@Request() req: any, @Param('mapId') mapId: string) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    const result = await this.mapService.gmTeleport(req.user.userId, character.id, mapId);
    const updatedCharacter = await this.characterService.getCharacterDtoById(character.id);
    return { success: true, ...result, currentMapId: updatedCharacter?.currentMapId ?? result.currentMapId, character: updatedCharacter };
  }

  /**
   * Enter a map
   */
  @Post(':mapId/enter')
  async enterMap(@Request() req: any, @Param('mapId') mapId: string, @Body() body: { requestedAt?: string } = {}) {
    // Check email verification FIRST (§15.1)
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    
    // Note: email verification is checked inside mapService.enterMap() before other validations
    const result = await this.mapService.enterMap(character.id, mapId, body?.requestedAt);
    return { success: true, ...result, currentMapId: result?.character?.currentMapId ?? mapId, character: result?.character ?? character.id };
  }

  /** Persist the last stationary grind stance; Traveling itself is derived from a route intent. */
  @Post('stance')
  async setStance(@Request() req: any, @Body() body: { stance?: 'hunting' | 'gathering' }) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    if (body?.stance !== 'hunting' && body?.stance !== 'gathering') throw new BadRequestException('Invalid stance');
    const updated = await this.mapService.setStance(character.id, body.stance);
    return { success: true, character: updated };
  }

  /** The Teleporter NPC: pay to jump to another town. */
  @Post('town-teleport')
  async townTeleport(@Request() req: any, @Body() body: TownTeleportDto) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    const result = await this.mapService.teleportBetweenTowns(character.id, body.destinationMapId);
    const updatedCharacter = await this.characterService.getCharacterDtoById(character.id);
    return { success: true, ...result, character: updatedCharacter };
  }

  /** Save the Town currently occupied as the character's future teleport waypoint. */
  @Post('save-town')
  async saveTown(@Request() req: any) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    const saved = await this.mapService.saveCurrentTown(character.id);
    const updatedCharacter = await this.characterService.getCharacterDtoById(character.id);
    return { success: true, ...saved, character: updatedCharacter };
  }

  /**
   * Leave current map
   */
  @Post('leave')
  async leaveMap(@Request() req: any) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    const result = await this.mapService.leaveMap(character.id);
    return { success: true, ...result };
  }

  /**
   * Get kill counter for map
   */
  @Get(':mapId/kill-counter')
  async getKillCounter(@Request() req: any, @Param('mapId') mapId: string) {
    const character = await this.characterService.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    return this.mapService.getKillCounter(character.id, mapId);
  }
}
