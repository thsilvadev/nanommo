import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TournamentGambitPage } from '../../database/entities/tournament-gambit-page.entity';
import { GambitService } from './gambit.service';

@Injectable()
export class TournamentGambitService {
  constructor(
    @InjectRepository(TournamentGambitPage) private readonly pages: Repository<TournamentGambitPage>,
    private readonly gambits: GambitService,
  ) {}

  async get(characterId: string): Promise<TournamentGambitPage> {
    const page = await this.pages.findOneBy({ characterId });
    if (!page) throw new NotFoundException('Tournament Gambit page not found');
    return page;
  }

  async update(characterId: string, lines: any[]): Promise<TournamentGambitPage> {
    const page = await this.get(characterId);
    await this.gambits.assertValidGambitPage(lines, characterId, undefined, 'catalog');
    page.lines = this.gambits.canonicalizeLines(lines);
    return this.pages.save(page);
  }
}
