import { MigrationInterface, QueryRunner } from 'typeorm';

export class TournamentGambitPage1801100000000 implements MigrationInterface {
  name = 'TournamentGambitPage1801100000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE "tournament_gambit_pages" (
      "characterId" uuid PRIMARY KEY REFERENCES "characters"("id") ON DELETE CASCADE,
      "lines" jsonb NOT NULL DEFAULT '[]'::jsonb
    )`);
    await runner.query(`INSERT INTO "tournament_gambit_pages" ("characterId", "lines")
      SELECT c."id", COALESCE(g."lines", '[]'::jsonb)
      FROM "characters" c
      LEFT JOIN "gambit_pages" g ON g."id" = c."activeGambitPageId" AND g."characterId" = c."id"`);
  }

  async down(): Promise<void> {
    throw new Error('Tournament Gambit migration is forward-only');
  }
}
