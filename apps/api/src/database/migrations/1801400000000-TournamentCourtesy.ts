import { MigrationInterface, QueryRunner } from 'typeorm';

export class TournamentCourtesy1801400000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE tournament_courtesy (
      character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
      courtesy jsonb NOT NULL
    )`);
    await runner.query(`INSERT INTO tournament_courtesy(character_id, courtesy)
      SELECT DISTINCT ON (c.id) c.id, fighter->'courtesy'
      FROM tournaments t CROSS JOIN LATERAL jsonb_array_elements(t.roster) fighter
      JOIN characters c ON c.id::text = fighter->>'id'
      WHERE fighter->>'kind' = 'player' AND fighter->>'configured' = 'true'
        AND jsonb_typeof(fighter->'courtesy') = 'array'
      ORDER BY c.id, t.deadline DESC, t.id`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE tournament_courtesy');
  }
}
