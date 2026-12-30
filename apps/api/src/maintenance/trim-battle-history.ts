import { AppDataSource } from '../database/data-source';
import { trimBattleHistory } from '../modules/battle/battle-history-trim';

/**
 * Operator command: trims the battle history of every character, those who no longer play included (the API trims
 * whoever fights). Only counts unless CONFIRM_TRIM_BATTLE_HISTORY=1. Take a backup first: what goes does not come back.
 */
async function main(): Promise<void> {
  await AppDataSource.initialize();
  try {
    const count = async () => (await AppDataSource.query(`SELECT (SELECT count(*)::int FROM battle_queue_entries WHERE resolved) AS solo, (SELECT count(*)::int FROM shared_battles) AS party`))[0];
    const before = await count();
    console.log(`[TrimBattleHistory] finished battles stored: ${before.solo} solo, ${before.party} party.`);
    if (process.env.CONFIRM_TRIM_BATTLE_HISTORY !== '1') { console.log('[TrimBattleHistory] nothing deleted. Set CONFIRM_TRIM_BATTLE_HISTORY=1 to trim.'); return; }
    for (const { id } of await AppDataSource.query('SELECT id FROM characters ORDER BY id')) await trimBattleHistory(AppDataSource.manager, id);
    const after = await count();
    console.log(`[TrimBattleHistory] left: ${after.solo} solo, ${after.party} party.`);
  } finally { await AppDataSource.destroy(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
