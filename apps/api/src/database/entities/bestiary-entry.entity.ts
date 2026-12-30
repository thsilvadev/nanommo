import { Column, Entity, PrimaryColumn } from 'typeorm';

/** What a character knows of a monster: a row once they fought, and its kills up to the last unlock. */
@Entity('bestiary_entries')
export class BestiaryEntry {
  @PrimaryColumn('uuid') characterId!: string;
  @PrimaryColumn('varchar') monsterId!: string;
  @Column({ type: 'smallint', default: 0 }) kills!: number;
  @Column({ type: 'timestamptz', default: () => 'clock_timestamp()' }) firstSeenAt!: Date;
}
