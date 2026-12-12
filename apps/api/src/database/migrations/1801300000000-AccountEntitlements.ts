import { MigrationInterface, QueryRunner } from 'typeorm';

/** Preserve existing character balances on the account and grant the pre-alpha emblem. */
export class AccountEntitlements1801300000000 implements MigrationInterface {
  name = 'AccountEntitlements1801300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Never discard authored pages or choose an arbitrary legacy balance.
    // Operators must resolve duplicates with player data preserved before retrying.
    await queryRunner.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM gambit_pages GROUP BY "characterId", "slotIndex" HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'AccountEntitlements preflight: duplicate Gambit slots; preserve and reconcile pages before retrying';
      END IF;
      IF EXISTS (SELECT 1 FROM characters GROUP BY "userId" HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'AccountEntitlements preflight: multiple characters per account; reconcile balances before retrying';
      END IF;
    END $$`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN "soul_tokens" integer NOT NULL DEFAULT 0, ADD COLUMN "intro_tokens_granted" boolean NOT NULL DEFAULT false, ADD COLUMN "inventory_extra_slots" integer NOT NULL DEFAULT 0, ADD COLUMN "warehouse_extra_slots" integer NOT NULL DEFAULT 0, ADD COLUMN "gambit_extra_pages" integer NOT NULL DEFAULT 0, ADD COLUMN "emblems" jsonb NOT NULL DEFAULT '[]'::jsonb`);
    await queryRunner.query(`ALTER TABLE "characters" ADD COLUMN "selected_emblem" varchar(64)`);
    // Refuse legacy duplicate pages rather than silently discarding player-authored rules.
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_gambit_character_slot" ON "gambit_pages" ("characterId", "slotIndex")`);
    await queryRunner.query(`CREATE TABLE "account_purchases" ("user_id" uuid NOT NULL REFERENCES "users"(id) ON DELETE CASCADE, "request_id" uuid NOT NULL, "kind" varchar(32) NOT NULL, "created_at" timestamptz NOT NULL DEFAULT now(), PRIMARY KEY ("user_id", "request_id"))`);
    // Existing accounts are not eligible for the new-account introductory grant,
    // even if their previous character was deleted before this migration.
    await queryRunner.query(`UPDATE "users" SET "intro_tokens_granted" = true`);
    await queryRunner.query(`UPDATE "users" u SET "soul_tokens" = c."soul_tokens", "emblems" = '["pre_alpha"]'::jsonb FROM "characters" c WHERE c."userId" = u.id`);
    await queryRunner.query(`UPDATE "characters" SET "selected_emblem" = 'pre_alpha'`);
    await queryRunner.query(`CREATE FUNCTION cancel_auto_invites_on_character_move() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        WITH cancelled AS (
          UPDATE party_invites SET status='cancelled', revision=revision+1
           WHERE mode='auto' AND status IN ('offered','accepted') AND ("inviterId"=NEW.id OR "candidateId"=NEW.id)
           RETURNING "inviterId", "candidateId"
        ), recipients AS (
          SELECT "inviterId" AS id FROM cancelled UNION SELECT "candidateId" FROM cancelled
        ) INSERT INTO party_outbox(id,"characterId",event,payload)
          SELECT gen_random_uuid(),id,'party:updated','{"refresh":true}'::jsonb FROM recipients;
        RETURN NEW;
      END $$`);
    await queryRunner.query(`CREATE TRIGGER cancel_auto_invites_on_character_move
      AFTER UPDATE OF "currentMapId", "travelIntent", "pendingMapTransition" ON characters
      FOR EACH ROW WHEN (OLD."currentMapId" IS DISTINCT FROM NEW."currentMapId"
        OR (OLD."travelIntent" IS NULL AND NEW."travelIntent" IS NOT NULL)
        OR (OLD."pendingMapTransition" IS NULL AND NEW."pendingMapTransition" IS NOT NULL))
      EXECUTE FUNCTION cancel_auto_invites_on_character_move()`);
  }

  async down(): Promise<void> {
    throw new Error('AccountEntitlements is forward-only; do not discard account balances or entitlements.');
  }
}
