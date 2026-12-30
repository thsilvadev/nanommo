import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { MapPlayer, MapPlayersView } from '@nanommo/shared';
import { DataSource } from 'typeorm';
import { DataService } from '../data/data.service';
import { OnlinePresenceService } from './online-presence.service';

export const MAX_MAP_PLAYERS = 100;

/** Who else is on a character's map. Only their own map: nobody looks into another one. */
@Injectable()
export class MapPlayersService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly online: OnlinePresenceService,
    private readonly data: DataService,
  ) {}

  /** Without the player and without whoever they blocked. Between two maps there is nobody around. */
  async around(characterId: string): Promise<MapPlayersView> {
    const [me] = await this.db.query('SELECT "currentMapId" FROM characters WHERE id = $1 AND "pendingMapTransition" IS NULL', [characterId]);
    if (!me?.currentMapId) return { mapId: null, players: [] };
    const online = await this.online.onlineIds();
    const rows = await this.db.query(`SELECT c.id, c.name, c.level, c.id = ANY($3::uuid[]) AS online, e."itemId" AS weapon,
        p.id AS "partyId", p."leaderCharacterId" AS "partyLeaderId", (SELECT count(*)::int FROM party_members o WHERE o."partyId" = p.id) AS "partySize"
      FROM characters c
      LEFT JOIN equipped_items e ON e."characterId" = c.id AND e.slot = 'mainHand'
      LEFT JOIN party_members m ON m."characterId" = c.id LEFT JOIN parties p ON p.id = m."partyId"
      WHERE c."currentMapId" = $1 AND c."pendingMapTransition" IS NULL AND c.id <> $2
        AND NOT EXISTS (SELECT 1 FROM character_blocks b WHERE b."blockerId" = $2 AND b."blockedId" = c.id)
      ORDER BY online DESC, c.level DESC, c.name LIMIT ${MAX_MAP_PLAYERS}`, [me.currentMapId, characterId, online]);
    const players: MapPlayer[] = rows.map((row: any) => ({
      characterId: row.id, name: row.name, level: Number(row.level), online: row.online,
      weaponType: row.weapon ? this.data.getItemById(row.weapon)?.weaponType ?? null : null,
      partyId: row.partyId ?? null, partyLeaderId: row.partyLeaderId ?? null, partySize: row.partyId ? Number(row.partySize) : 0,
    }));
    return { mapId: me.currentMapId, players: groupsTogether(players) };
  }
}

/** Online first; in each part the members of a party side by side, placed by their strongest one. Expects them by level. */
export function groupsTogether(players: MapPlayer[]): MapPlayer[] {
  const groups = new Map<string, MapPlayer[]>();
  for (const player of players) {
    const key = `${player.online}:${player.partyId ?? player.characterId}`;
    groups.set(key, [...(groups.get(key) ?? []), player]);
  }
  return [...groups.values()].flat();
}
