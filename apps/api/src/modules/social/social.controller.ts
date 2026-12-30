import { Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CharacterService } from '../character/character.service';
import { SocialService } from './social.service';

class NameDto { @IsString() @MinLength(1) @MaxLength(32) name!: string; }
class AnswerDto { @IsBoolean() accept!: boolean; }

@Controller('social')
@UseGuards(JwtAuthGuard)
export class SocialController {
  constructor(private readonly characters: CharacterService, private readonly social: SocialService) {}

  private async me(req: any): Promise<string> {
    const character = await this.characters.getCharacterByUserId(req.user.userId);
    if (!character) throw new NotFoundException('Character not found');
    return character.id;
  }

  @Get('friends') async friends(@Request() req: any) { return this.social.overview(await this.me(req)); }
  @Post('friends') async request(@Request() req: any, @Body() dto: NameDto) { return this.social.requestFriend(await this.me(req), dto.name); }
  @Post('friends/:id/answer') async answer(@Request() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AnswerDto) { return this.social.answerFriend(await this.me(req), id, dto.accept); }
  @Delete('friends/:id') async unfriend(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) { return this.social.removeFriend(await this.me(req), id); }

  @Get('blocks') async blocks(@Request() req: any) { return this.social.blocks(await this.me(req)); }
  @Post('blocks') async block(@Request() req: any, @Body() dto: NameDto) { return this.social.block(await this.me(req), dto.name); }
  @Delete('blocks/:id') async unblock(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) { return this.social.unblock(await this.me(req), id); }
}
