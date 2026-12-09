import { MigrationInterface, QueryRunner } from 'typeorm';

/** One-time Rod respec after reversing its prerequisite chain. */
export class ResetRodMasteryRanks1800900000000 implements MigrationInterface {
  name = 'ResetRodMasteryRanks1800900000000';
  async up(queryRunner: QueryRunner): Promise<void> {
    // Consumers must be stopped. Existing startup reconciliation removes the
    // orphaned delayed jobs and rebuilds these unstarted chains from current data.
    // Preserve every started encounter and all resolved history.
    await queryRunner.query(`DELETE FROM battle_queue_entries WHERE resolved = false AND "startAt" > CURRENT_TIMESTAMP AND "characterId" IN (
      SELECT "characterId" FROM battle_queue_entries WHERE resolved = false AND "startAt" > CURRENT_TIMESTAMP
      AND (log #> '{header,characterSnapshot,skillDefs}') ?| ARRAY['fire_ball','fire_blast','wisp_flow','light_of_heaven']
    )`);
    await queryRunner.query(`UPDATE weapon_proficiencies SET "skillRanks" = '{}'::jsonb, "spentSkillPoints" = 0 WHERE "weaponType" = 'rod'`);
  }
  async down(): Promise<void> {
    throw new Error('Rod allocation reset is intentionally irreversible; mastery XP and levels were preserved');
  }
}
