import type { EntityManager } from 'typeorm';

/** Battles the Battle Logs page lists for a character. What is older is deleted. */
export const BATTLE_HISTORY_LIMIT = 30;
/** Gathering and the off-battle regeneration look back at the last fights, so a recent one stays even past the limit. */
export const BATTLE_HISTORY_MIN_AGE = '1 hour';

/**
 * Deletes the finished battles of a character past the ones its Battle Logs shows, solo and party alike. A solo battle
 * the character fled from is not listed there, so it has a limit of its own and takes no other's place.
 */
export async function trimBattleHistory(manager: EntityManager, characterId: string): Promise<void> {
  await manager.query(
    `DELETE FROM battle_queue_entries WHERE id IN (
       SELECT id FROM (SELECT id, "endAt", row_number() OVER (PARTITION BY "cancelledAt" IS NULL AND "cancellationReason" IS NULL ORDER BY "startAt" DESC) AS place
                         FROM battle_queue_entries WHERE "characterId"=$1 AND resolved) old
        WHERE old.place > ${BATTLE_HISTORY_LIMIT} AND old."endAt" < clock_timestamp() - interval '${BATTLE_HISTORY_MIN_AGE}')`, [characterId]);
  const gone: Array<{ battleId: string }> = await manager.query(
    `SELECT id AS "battleId" FROM (SELECT b.id, b."endAt" FROM shared_battle_participants p JOIN shared_battles b ON b.id = p."battleId"
                                    WHERE p."characterId"=$1 AND b.state IN ('resolved','fled')
                                    ORDER BY b."startAt" DESC OFFSET ${BATTLE_HISTORY_LIMIT}) old
      WHERE old."endAt" < clock_timestamp() - interval '${BATTLE_HISTORY_MIN_AGE}'`, [characterId]);
  if (!gone.length) return;
  const ids = gone.map((row) => row.battleId);
  await manager.query('DELETE FROM shared_battle_participants WHERE "characterId"=$1 AND "battleId"=ANY($2::uuid[])', [characterId, ids]);
  // The battle itself goes with the last of its participants.
  await manager.query(
    'DELETE FROM shared_battles b WHERE b.id=ANY($1::uuid[]) AND NOT EXISTS (SELECT 1 FROM shared_battle_participants p WHERE p."battleId"=b.id)', [ids]);
}
