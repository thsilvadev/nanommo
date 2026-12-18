import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Battle Logs read a character's party battles through shared_battle_participants by "characterId";
 * the primary key starts with "battleId", so that lookup needs its own index. Forward-only.
 */
export class SharedBattleParticipantHistoryIndex1801700000000 implements MigrationInterface {
  name = 'SharedBattleParticipantHistoryIndex1801700000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE INDEX IF NOT EXISTS shared_battle_participants_character ON shared_battle_participants ("characterId")`);
  }

  async down(): Promise<void> {
    throw new Error('SharedBattleParticipantHistoryIndex is forward-only');
  }
}
