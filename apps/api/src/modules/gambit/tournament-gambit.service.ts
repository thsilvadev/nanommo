import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TournamentGambitPage } from '../../database/entities/tournament-gambit-page.entity';
import { GambitService } from './gambit.service';
import { ensureLineIds } from './gambit-line-ids';

@Injectable()
export class TournamentGambitService {
  constructor(
    @InjectRepository(TournamentGambitPage) private readonly pages: Repository<TournamentGambitPage>,
    private readonly gambits: GambitService,
  ) {}

  async get(characterId: string): Promise<TournamentGambitPage> {
    const page = await this.pages.findOneBy({ characterId });
    if (!page) throw new NotFoundException('Tournament Gambit page not found');
    if (Array.isArray(page.lines)) {
      const { lines, changed } = ensureLineIds(page.lines);
      if (changed) {
        await GambitService.persistBackfilledIds(this.pages, 'tournament_gambit_pages', '"characterId"', page.characterId, page.lines, lines);
        page.lines = lines;
      }
    }
    return GambitService.translated(page);
  }

  async update(characterId: string, lines: any[]): Promise<TournamentGambitPage> {
    const page = await this.get(characterId);
    await this.gambits.assertValidGambitPage(lines, characterId, undefined, 'catalog', page.lines);
    page.lines = this.gambits.canonicalizeLines(lines);
    return this.pages.save(page);
  }
}
