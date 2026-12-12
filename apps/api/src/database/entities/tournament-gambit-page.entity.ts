import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { Character } from './character.entity';

@Entity('tournament_gambit_pages')
export class TournamentGambitPage {
  @PrimaryColumn({ type: 'uuid' })
  characterId!: string;

  @OneToOne(() => Character, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'characterId' })
  character?: Character;

  @Column({ type: 'jsonb', default: '[]' })
  lines!: any[];
}
