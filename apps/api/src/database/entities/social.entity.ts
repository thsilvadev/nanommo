import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

// Written with SQL by SocialService; the migration owns the foreign keys and the one-row-per-pair index.
@Entity('character_blocks')
@Check(`"blockerId"<>"blockedId"`)
export class CharacterBlock {
  @PrimaryColumn('uuid') blockerId!: string;
  @Index('character_blocks_blocked')
  @PrimaryColumn('uuid') blockedId!: string;
  @Column({ type: 'timestamptz', default: () => 'clock_timestamp()' }) createdAt!: Date;
}

@Entity('friendships')
@Check(`status IN ('pending','accepted')`)
@Check(`"requesterId"<>"addresseeId"`)
export class Friendship {
  @PrimaryColumn('uuid') id!: string;
  @Index('friendships_requester')
  @Column('uuid') requesterId!: string;
  @Index('friendships_addressee')
  @Column('uuid') addresseeId!: string;
  @Column('varchar') status!: 'pending' | 'accepted';
  @Column('timestamptz') expiresAt!: Date;
  @Column({ type: 'timestamptz', default: () => 'clock_timestamp()' }) createdAt!: Date;
}
