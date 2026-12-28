import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * E-mails that may create an account and enter while ACCESS_ALLOWLIST_ENABLED is on. Every account that exists when
 * this runs keeps its access. Forward-only.
 */
export class AccessAllowlist1801900000000 implements MigrationInterface {
  name = 'AccessAllowlist1801900000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE access_allowlist (
      email varchar(320) PRIMARY KEY CHECK (email = lower(btrim(email)) AND email <> ''),
      added_at timestamptz NOT NULL DEFAULT now(),
      added_by uuid NULL REFERENCES users(id) ON DELETE SET NULL
    )`);
    await runner.query('INSERT INTO access_allowlist (email) SELECT DISTINCT lower(btrim(email)) FROM users');
  }

  async down(): Promise<void> {
    throw new Error('AccessAllowlist1801900000000 is forward-only');
  }
}
