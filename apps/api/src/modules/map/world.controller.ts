import { BadRequestException, Controller, Get, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CharacterService } from '../character/character.service';
import { WorldPlayersService } from '../presence/world-players.service';

@Controller('world')
@UseGuards(JwtAuthGuard)
export class WorldController {
  constructor(private readonly characters: CharacterService, private readonly players: WorldPlayersService) {}

  /** The players on every map I have explored. */
  @Get('players')
  async view(@Request() req: any) {
    const character = await this.characters.getCharacterByUserId(req.user.userId);
    if (!character) throw new BadRequestException('Character not found');
    return this.players.view(character.id);
  }
}
