import { MigrationInterface, QueryRunner } from 'typeorm';

/** Friends, blocked players, items in a chat line, and the request to join a party. Forward-only. */
export class SocialGraph1802000000000 implements MigrationInterface {
  name = 'SocialGraph1802000000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE character_blocks (
      "blockerId" uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      "blockedId" uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      PRIMARY KEY ("blockerId", "blockedId"),
      CHECK ("blockerId" <> "blockedId")
    )`);
    await runner.query('CREATE INDEX character_blocks_blocked ON character_blocks ("blockedId")');
    await runner.query(`CREATE TABLE friendships (
      id uuid PRIMARY KEY,
      "requesterId" uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      "addresseeId" uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      status varchar NOT NULL CHECK (status IN ('pending', 'accepted')),
      "expiresAt" timestamptz NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      CHECK ("requesterId" <> "addresseeId")
    )`);
    // One row per pair, whoever asked.
    await runner.query('CREATE UNIQUE INDEX friendships_pair ON friendships (least("requesterId", "addresseeId"), greatest("requesterId", "addresseeId"))');
    await runner.query('CREATE INDEX friendships_requester ON friendships ("requesterId")');
    await runner.query('CREATE INDEX friendships_addressee ON friendships ("addresseeId")');
    // Players write names in any case: /pm ana reaches Ana.
    await runner.query('CREATE INDEX characters_name_lower ON characters (lower(name))');
    await runner.query('ALTER TABLE global_chat_messages ADD COLUMN items jsonb NULL');
    await runner.query('ALTER TABLE party_invites DROP CONSTRAINT party_invites_mode_check');
    await runner.query(`ALTER TABLE party_invites ADD CONSTRAINT party_invites_mode_check CHECK (mode IN ('manual', 'auto', 'request'))`);
  }

  async down(): Promise<void> {
    throw new Error('SocialGraph1802000000000 is forward-only');
  }
}
