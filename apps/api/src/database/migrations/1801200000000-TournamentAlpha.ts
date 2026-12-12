import { MigrationInterface, QueryRunner } from 'typeorm';

export class TournamentAlpha1801200000000 implements MigrationInterface {
  name = 'TournamentAlpha1801200000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE tournaments (
      id uuid PRIMARY KEY,
      seed text NOT NULL,
      phase text NOT NULL CHECK (phase IN ('preparation','match','celebration','completed')),
      deadline timestamptz NOT NULL,
      roster jsonb NOT NULL,
      defending jsonb,
      champion jsonb,
      prize bigint NOT NULL DEFAULT 0 CHECK (prize >= 0)
    )`);
    await runner.query(`CREATE UNIQUE INDEX tournament_one_active ON tournaments ((1)) WHERE phase <> 'completed'`);
    await runner.query(`CREATE TABLE tournament_matches (
      id uuid PRIMARY KEY,
      tournament_id uuid NOT NULL REFERENCES tournaments (id),
      ordinal smallint NOT NULL CHECK (ordinal BETWEEN 0 AND 7),
      team_a text NOT NULL,
      team_b text NOT NULL CHECK (team_a <> team_b),
      phase text NOT NULL CHECK (phase IN ('betting','simulating','playing','result','cancelled')),
      deadline timestamptz NOT NULL,
      started_at timestamptz,
      input jsonb NOT NULL,
      result jsonb,
      winner text CHECK (winner IN ('a','b')),
      rake_bps smallint NOT NULL CHECK (rake_bps BETWEEN 0 AND 10000),
      settled_at timestamptz,
      UNIQUE (tournament_id, ordinal)
    )`);
    await runner.query(`ALTER TABLE tournament_matches ADD COLUMN attempts smallint NOT NULL DEFAULT 0`);
    await runner.query(`CREATE TABLE tournament_notices (
      id text PRIMARY KEY, character_id uuid NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
      pt text NOT NULL, en text NOT NULL, expires_at timestamptz NOT NULL, claimed_at timestamptz
    )`);
    await runner.query(`CREATE TABLE tournament_wagers (
      id uuid PRIMARY KEY,
      match_id uuid NOT NULL REFERENCES tournament_matches (id),
      character_id uuid REFERENCES characters (id) ON DELETE SET NULL,
      side text NOT NULL CHECK (side IN ('a','b')),
      amount integer NOT NULL CHECK (amount > 0),
      payout bigint CHECK (payout >= 0),
      UNIQUE (match_id, character_id)
    )`);
  }

  async down(): Promise<void> {
    throw new Error('Tournament migration is forward-only');
  }
}
