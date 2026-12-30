import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BestiaryService } from './bestiary.service';

@Controller('bestiary')
@UseGuards(JwtAuthGuard)
export class BestiaryController {
  constructor(private readonly bestiary: BestiaryService) {}

  @Get() async mine(@Request() req: any) { return this.bestiary.forUser(req.user.userId); }
}
