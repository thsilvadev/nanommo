import { Controller, Post, Get, Body, UseGuards, Request, ForbiddenException, BadRequestException, Param } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request as ExpressRequest } from 'express';
import type { ExpansionKind } from './account-expansions';
import { CharacterService } from './character.service';
import { AllowWithoutAppearance } from './appearance-required.interceptor';
import { CreateCharacterDto, CharacterDto, SpendAttributePointsDto, SetAutoFeedDto, SetCharacterAppearanceDto } from '@nanommo/shared';
import { User } from '@/database/entities';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Controller('characters')
export class CharacterController {
  constructor(
    private characterService: CharacterService,
    @InjectRepository(User)
    private userRepository: Repository<User>,
  ) {}

  @AllowWithoutAppearance()
  @Post()
  @UseGuards(AuthGuard('jwt'))
  async create(@Request() req: ExpressRequest, @Body() dto: CreateCharacterDto): Promise<CharacterDto> {
    const userId = (req.user as any).userId;
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user || user.emailVerified !== true) {
      throw new ForbiddenException('Email must be verified before creating a character');
    }
    return this.characterService.createCharacter(userId, dto.name, dto.dominantHand, { sex: dto.sex, heightCm: dto.heightCm, appearance: dto.appearance });
  }

  /** One-time 3D appearance for a character that predates the creator. */
  @AllowWithoutAppearance()
  @Post('appearance')
  @UseGuards(AuthGuard('jwt'))
  async setAppearance(@Request() req: ExpressRequest, @Body() dto: SetCharacterAppearanceDto): Promise<CharacterDto> {
    return this.characterService.setAppearance((req.user as any).userId, dto);
  }

  @Get()
  @UseGuards(AuthGuard('jwt'))
  async getMyCharacter(@Request() req: ExpressRequest): Promise<CharacterDto | null> {
    return this.characterService.getCharacterDtoByUserId((req.user as any).userId);
  }

  @Post('shop/expansions')
  @UseGuards(AuthGuard('jwt'))
  async buyExpansion(@Request() req: ExpressRequest, @Body() body: { kind: ExpansionKind; requestId: string }): Promise<CharacterDto> {
    return this.characterService.buyExpansion((req.user as any).userId, body?.kind, body?.requestId);
  }

  @Post('shop/rename')
  @UseGuards(AuthGuard('jwt'))
  async buyRename(@Request() req: ExpressRequest, @Body() body: { name: string; requestId: string }): Promise<CharacterDto> {
    return this.characterService.buyRename((req.user as any).userId, body?.name, body?.requestId);
  }

  @Post('shop/stylist')
  @UseGuards(AuthGuard('jwt'))
  async buyStylist(@Request() req: ExpressRequest, @Body() body: { hair: number; hairColor: number; requestId: string }): Promise<CharacterDto> {
    const { requestId, ...input } = body ?? ({} as typeof body);
    return this.characterService.buyStylist((req.user as any).userId, input, requestId);
  }

  @Post('emblem')
  @UseGuards(AuthGuard('jwt'))
  async setEmblem(@Request() req: ExpressRequest, @Body() body: { emblem: string | null }): Promise<CharacterDto> {
    if (!body || !Object.prototype.hasOwnProperty.call(body, 'emblem')) throw new BadRequestException('Emblem selection is required');
    return this.characterService.setEmblem((req.user as any).userId, body.emblem);
  }

  @Get('weapon-proficiency')
  @UseGuards(AuthGuard('jwt'))
  async getWeaponProficiency(@Request() req: ExpressRequest) {
    return this.characterService.getWeaponProficiencyByUserId((req.user as any).userId);
  }

  @Post('mastery/apply')
  @UseGuards(AuthGuard('jwt'))
  async applyMastery(@Request() req: ExpressRequest, @Body() body: { category: string; targetRanks: Record<string, number> }) {
    if (!body || typeof body.category !== 'string' || !body.targetRanks || typeof body.targetRanks !== 'object') {
      throw new BadRequestException('category and targetRanks are required');
    }
    return this.characterService.applyMasteryRanks((req.user as any).userId, body.category, body.targetRanks);
  }


  @Post('auto-feed')
  @UseGuards(AuthGuard('jwt'))
  async setAutoFeed(@Request() req: ExpressRequest, @Body() dto: SetAutoFeedDto): Promise<CharacterDto> {
    const character = await this.characterService.getCharacterByUserId((req.user as any).userId);
    if (!character) throw new Error('Character not found');
    return this.characterService.setAutoFeed(character.id, dto.enabled === true);
  }

  @Post('attributes/spend')
  @UseGuards(AuthGuard('jwt'))
  async spendAttributes(@Request() req: ExpressRequest, @Body() dto: SpendAttributePointsDto): Promise<CharacterDto> {
    const character = await this.characterService.getCharacterByUserId((req.user as any).userId);
    if (!character) throw new Error('Character not found');
    return this.characterService.spendAttributePoints(character.id, dto.attributes);
  }
}

/** Explicit development/admin cheat, intentionally outside the /characters REST namespace. */
@Controller()
export class MasteryResetCheatController {
  constructor(private readonly characterService: CharacterService) {}

  @Post('reset-skilltree/:characterName')
  @UseGuards(AuthGuard('jwt'))
  async resetSkillTree(@Request() req: ExpressRequest, @Param('characterName') characterName: string) {
    // Opt-in: a server that forgot NODE_ENV must not offer it. GMs have /reset-skilltree in chat.
    if (process.env.NODE_ENV !== 'development') throw new ForbiddenException('Skill-tree reset is restricted to development');
    if (!characterName || characterName.trim() !== characterName) throw new BadRequestException('Provide one exact character name');
    return this.characterService.resetMasteryForCharacterName(characterName);
  }
}
