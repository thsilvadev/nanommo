import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

/** The kill that unlocks the last page. Nothing is counted past it. */
export const BESTIARY_LAST_KILL = 5;
export interface FacedMonster { monsterId: string; killed: boolean }
const REMEMBERED = 50_000;

@Injectable()
export class BestiaryService {
  /** Pairs already at the last kill: their battles cost no query. Lost on restart, and asked once more then. */
  private readonly complete = new Set<string>();

  constructor(private readonly db: DataSource) {}

  /** Runs inside the settlement's transaction, which is what keeps a redelivered battle from counting twice. */
  async record(manager: EntityManager, characterId: string, faced: FacedMonster[]): Promise<void> {
    const kills = new Map<string, number>();
    for (const { monsterId, killed } of faced) {
      if (!monsterId || this.complete.has(`${characterId}:${monsterId}`)) continue;
      kills.set(monsterId, (kills.get(monsterId) ?? 0) + (killed ? 1 : 0));
    }
    if (!kills.size) return;
    const ids = [...kills.keys()].sort();
    const rows: Array<{ monsterId: string }> = await manager.query(
      `INSERT INTO bestiary_entries AS b ("characterId", "monsterId", kills)
       SELECT $1, m.id, least(m.kills, ${BESTIARY_LAST_KILL}) FROM unnest($2::varchar[], $3::int[]) AS m(id, kills)
       ON CONFLICT ("characterId", "monsterId") DO UPDATE SET kills = least(b.kills + EXCLUDED.kills, ${BESTIARY_LAST_KILL})
         WHERE b.kills < ${BESTIARY_LAST_KILL} AND EXCLUDED.kills > 0
       RETURNING "monsterId"`,
      [characterId, ids, ids.map((id) => kills.get(id))],
    );
    // A kill that changed no row found it complete by an earlier, committed battle.
    const written = new Set(rows.map((row) => row.monsterId));
    for (const id of ids) if (kills.get(id)! > 0 && !written.has(id)) this.remember(`${characterId}:${id}`);
  }

  async forUser(userId: string): Promise<{ entries: Array<{ monsterId: string; kills: number }> }> {
    const [character] = await this.db.query('SELECT id FROM characters WHERE "userId"=$1 LIMIT 1', [userId]);
    if (!character) throw new NotFoundException('Character not found');
    return { entries: await this.db.query('SELECT "monsterId", kills FROM bestiary_entries WHERE "characterId"=$1 ORDER BY "firstSeenAt", "monsterId"', [character.id]) };
  }

  private remember(pair: string): void {
    if (this.complete.size >= REMEMBERED) this.complete.clear();
    this.complete.add(pair);
  }
}
