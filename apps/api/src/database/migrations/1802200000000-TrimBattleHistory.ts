import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Deletes the finished battles nobody can open any more: past the 30 newest each character's Battle Logs lists.
 * Forward-only, and what goes does not come back. It runs after the Bestiary was seeded from these same battles.
 * The same rule the API applies after each fight (`battle-history-trim.ts`), here for everyone at once, those who no
 * longer play included. Anything that ended within the hour stays: gathering and regeneration look back at it.
 */
export class TrimBattleHistory1802200000000 implements MigrationInterface {
  name = 'TrimBattleHistory1802200000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DELETE FROM battle_queue_entries WHERE id IN (
        SELECT id FROM (
          SELECT id, "endAt", row_number() OVER (PARTITION BY "characterId", "cancelledAt" IS NULL AND "cancellationReason" IS NULL ORDER BY "startAt" DESC) AS place
            FROM battle_queue_entries WHERE resolved
        ) old WHERE old.place > 30 AND old."endAt" < clock_timestamp() - interval '1 hour')`);
    await runner.query(`
      DELETE FROM shared_battle_participants p USING (
        SELECT q."battleId", q."characterId", b."endAt", row_number() OVER (PARTITION BY q."characterId" ORDER BY b."startAt" DESC) AS place
          FROM shared_battle_participants q JOIN shared_battles b ON b.id = q."battleId" WHERE b.state IN ('resolved', 'fled')
      ) old WHERE p."battleId" = old."battleId" AND p."characterId" = old."characterId" AND old.place > 30 AND old."endAt" < clock_timestamp() - interval '1 hour'`);
    // A party battle goes with the last of its participants.
    await runner.query(`
      DELETE FROM shared_battles b WHERE b.state IN ('resolved', 'fled') AND b."endAt" < clock_timestamp() - interval '1 hour'
         AND NOT EXISTS (SELECT 1 FROM shared_battle_participants p WHERE p."battleId" = b.id)`);
  }

  async down(): Promise<void> {
    throw new Error('TrimBattleHistory1802200000000 is forward-only');
  }
}
