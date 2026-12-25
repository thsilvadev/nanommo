import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Mastery goes to level 20 with new trees: XP moves to the new curve (same level, same share of the way to the next
 * one), every allocated point comes back and the players are told by letter. Run with every API/Bull consumer stopped.
 *
 * The XP conversion must happen exactly once, so a marker row (not the XP itself) says whether it did: running this again
 * changes nothing. TypeORM runs it in one transaction, so the marker exists only if everything else went through.
 */
export class MasteryTwentyReset1801800000000 implements MigrationInterface {
  name = 'MasteryTwentyReset1801800000000';

  async up(runner: QueryRunner): Promise<void> {
    // Statement by statement, a failure after the marker would leave the XP on the old curve and block the retry.
    if (!runner.isTransactionActive) throw new Error('MasteryTwentyReset must run inside a transaction');
    // Whoever still holds a row (a forgotten API) makes this fail in half a minute instead of hanging the maintenance.
    await runner.query(`SET LOCAL lock_timeout = '30s'`);

    await runner.query(`CREATE TABLE IF NOT EXISTS one_time_changes (
      name varchar(64) PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const marked = await runner.query(`INSERT INTO one_time_changes (name) VALUES ('mastery_twenty_reset') ON CONFLICT DO NOTHING RETURNING name`);
    if (!marked.length) return;

    // The letter goes to who had points spent; the mailbox has no translation, so it carries both languages.
    await runner.query(`INSERT INTO mail_messages ("recipientCharacterId", "recipientName", "senderName", subject, body, "createdAt", "expiresAt", "sourceKey")
      SELECT c.id, c.name, 'Idle Lords', 'The skill trees grew / As árvores de skills cresceram',
        E'The skill trees grew. Your points came back: spend them again.\\n\\nAs árvores de skills cresceram. Seus pontos voltaram: distribua de novo.',
        now(), now() + interval '30 days', 'mastery-twenty-reset:' || c.id
      FROM characters c
      WHERE EXISTS (SELECT 1 FROM weapon_proficiencies p WHERE p."characterId" = c.id AND (p."spentSkillPoints" > 0 OR p."skillRanks" <> '{}'::jsonb))
      ON CONFLICT ("sourceKey") DO NOTHING`);

    // rebaseMasteryXp (packages/shared, mastery-rewards.ts) in literal numbers, one row per level of the old curve:
    // where the level began and its length, then the same two in the new curve. XP past the old level 10 is dropped.
    await runner.query(`UPDATE weapon_proficiencies p
      SET level = band.level,
        xp = band.new_start + COALESCE((GREATEST(p.xp, 0) - band.old_start) * band.new_span / band.old_span, 0),
        "skillRanks" = '{}'::jsonb,
        "spentSkillPoints" = 0
      FROM (VALUES
        (0,      0,   50,    0,   50),
        (1,     50,  150,   50,  150),
        (2,    200,  300,  200,  300),
        (3,    500,  525,  500,  525),
        (4,   1025,  862, 1025,  862),
        (5,   1887, 1368, 1887,  900),
        (6,   3255, 2127, 2787, 1050),
        (7,   5382, 3265, 3837, 1200),
        (8,   8647, 4972, 5037, 1400),
        (9,  13619, 7533, 6437, 1600),
        (10, 21152, NULL, 8037, NULL)
      ) AS band (level, old_start, old_span, new_start, new_span)
      WHERE GREATEST(p.xp, 0) >= band.old_start
        AND (band.old_span IS NULL OR GREATEST(p.xp, 0) < band.old_start + band.old_span)`);

    // Every fight still to come was simulated with the old ranks and trees. Started fights and the history stay;
    // API startup drops the orphaned jobs and fills the queues again. Party fights are created already started.
    await runner.query(`DELETE FROM battle_queue_entries WHERE resolved = false AND "startAt" > CURRENT_TIMESTAMP`);

    // The last fight of a map, read each time a queue is built. A plain CREATE INDEX: consumers are stopped, and
    // CONCURRENTLY cannot run in this transaction.
    await runner.query(`CREATE INDEX IF NOT EXISTS "IDX_battle_queue_entries_character_map_start" ON battle_queue_entries ("characterId", "mapId", "startAt")`);
  }

  async down(): Promise<void> {
    throw new Error('MasteryTwentyReset is irreversible: the old allocations and the old XP are not kept. Restore the backup instead');
  }
}
