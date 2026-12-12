import { EntityManager } from 'typeorm';

/** Temporary pre-alpha/alpha grant, claimed once inside character creation's transaction. */
export async function grantIntroTokens(manager: EntityManager, userId: string): Promise<void> {
  await manager.query(`UPDATE "users" SET "soul_tokens" = "soul_tokens" + 1000, "intro_tokens_granted" = true WHERE id = $1 AND NOT "intro_tokens_granted"`, [userId]);
}
