import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Player shop title ("lojinha"): a short text shown as a gold bubble over the
 * character in town while they have an active Market listing. Null = no title.
 */
export class CharacterShopTitle1801000000000 implements MigrationInterface {
  name = 'CharacterShopTitle1801000000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE characters ADD COLUMN "shopTitle" varchar(40) NULL`);
  }

  async down(): Promise<void> {
    throw new Error('Character shop title migration is forward-only');
  }
}
