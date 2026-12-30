import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Bestiary's own kill counter (0 to 5). Forward-only.
 * Seeded once from the finished battles that still exist, so nobody starts from zero; from here on the game never
 * reads the battle history for it, and that history is trimmed.
 */
export class Bestiary1802100000000 implements MigrationInterface {
  name = 'Bestiary1802100000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE bestiary_entries (
      "characterId" uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      "monsterId" varchar NOT NULL,
      kills smallint NOT NULL DEFAULT 0 CHECK (kills BETWEEN 0 AND 5),
      "firstSeenAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      PRIMARY KEY ("characterId", "monsterId")
    )`);
    await runner.query(`
      WITH solo AS (
        SELECT "characterId", "monsterId", log #>> '{header,raidMonsterId}' AS raid, log #> '{header,escaped}' AS escaped,
               (outcome = 'win' AND "cancellationReason" IS NULL) AS won, "startAt"
          FROM battle_queue_entries WHERE resolved
      ), faced AS (
        SELECT "characterId", "monsterId", (won AND NOT coalesce(escaped ? 'monster', false)) AS killed, "startAt" FROM solo
        UNION ALL
        SELECT "characterId", raid, (won AND NOT coalesce(escaped ? 'raid', false)), "startAt" FROM solo WHERE raid IS NOT NULL
        UNION ALL
        SELECT p."characterId", a ->> 'definitionId',
               (b.state = 'resolved' AND b.log ->> 'outcome' = 'win' AND NOT coalesce(b.log -> 'escapedActorIds' ? (a ->> 'id'), false)), b."startAt"
          FROM shared_battles b
          JOIN shared_battle_participants p ON p."battleId" = b.id
          CROSS JOIN LATERAL jsonb_array_elements(b.snapshot -> 'actors') a
         WHERE b.state IN ('resolved', 'fled') AND a ->> 'kind' = 'monster'
      )
      INSERT INTO bestiary_entries ("characterId", "monsterId", kills, "firstSeenAt")
      SELECT f."characterId", f."monsterId", least(5, count(*) FILTER (WHERE f.killed)), min(f."startAt")
        FROM faced f JOIN characters c ON c.id = f."characterId"
       WHERE f."monsterId" IS NOT NULL
       GROUP BY 1, 2`);
  }

  async down(): Promise<void> {
    throw new Error('Bestiary1802100000000 is forward-only');
  }
}
