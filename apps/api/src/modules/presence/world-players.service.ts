import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { WorldMapPlayers, WorldPlayer, WorldPlayersView } from '@nanommo/shared';
import { TOWN_MAP_ID } from '@nanommo/shared';
import { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { OnlinePresenceService } from './online-presence.service';

export const MAX_WORLD_FACES = 50;
const CACHE_SECONDS = 10;

/** Everybody on a map, the same for whoever looks: what each player may see is decided after it. */
interface MapCrowd { online: WorldPlayer[]; onlineIds: string[]; offlineIds: string[] }

/** Who is on each map a character has explored, for the world map. */
@Injectable()
export class WorldPlayersService {
  /** Reads under way: many players opening the map at once wait for the same one. */
  private readonly reading = new Map<string, Promise<MapCrowd>>();

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly online: OnlinePresenceService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  /** Whoever blocked the player is offline to them, as in a private message. Without the player and without whoever they blocked, who are not counted either. A map with nobody else is left out. */
  async view(characterId: string): Promise<WorldPlayersView> {
    const [me] = await this.db.query(`SELECT "discoveredMapIds" AS maps, ARRAY(SELECT "blockedId" FROM character_blocks WHERE "blockerId" = $1) AS blocked,
      ARRAY(SELECT "blockerId" FROM character_blocks WHERE "blockedId" = $1) AS "blockedBy" FROM characters WHERE id = $1`, [characterId]);
    if (!me) return { maps: [] };
    const hidden = new Set<string>([characterId, ...me.blocked]), seen = (id: string) => !hidden.has(id);
    const away = new Set<string>(me.blockedBy), here = (id: string) => seen(id) && !away.has(id);
    const mapIds: string[] = [...new Set<string>(me.maps ?? [TOWN_MAP_ID])];
    const crowds = await this.crowds(mapIds);
    const maps: WorldMapPlayers[] = mapIds.map((mapId, index) => {
      const crowd = crowds[index], total = crowd.offlineIds.filter(seen).length + crowd.onlineIds.filter(seen).length;
      return { mapId, total, offline: total - crowd.onlineIds.filter(here).length, online: crowd.online.filter(player => here(player.characterId)) };
    });
    return { maps: maps.filter(map => map.total) };
  }

  private async crowds(mapIds: string[]): Promise<MapCrowd[]> {
    if (!mapIds.length) return [];
    const cached = await this.redis.mget(mapIds.map(id => `world:players:${id}`));
    const missing = mapIds.filter((id, index) => !cached[index] && !this.reading.has(id));
    if (missing.length) {
      const read = this.read(missing);
      for (const id of missing) this.reading.set(id, read.then(crowds => crowds.get(id)!));
      const done = () => { for (const id of missing) this.reading.delete(id); };
      read.then(done, done);
    }
    return Promise.all(mapIds.map((id, index) => cached[index] ? JSON.parse(cached[index]!) as MapCrowd : this.reading.get(id)!));
  }

  private async read(mapIds: string[]): Promise<Map<string, MapCrowd>> {
    const online = await this.online.onlineIds();
    const rows = await this.db.query(`SELECT c.id, c."currentMapId" AS "mapId", c.name, c.level, m."partyId", c.id = ANY($2::uuid[]) AS online,
        c.sex, c."heightCm", c.appearance, c."dominantHand"
      FROM characters c LEFT JOIN party_members m ON m."characterId" = c.id
      WHERE c."currentMapId" = ANY($1) AND c."pendingMapTransition" IS NULL
      ORDER BY c.level DESC, c.name`, [mapIds, online]);
    const crowds = new Map<string, MapCrowd>(mapIds.map(id => [id, { online: [], onlineIds: [], offlineIds: [] }]));
    for (const row of rows) {
      const crowd = crowds.get(row.mapId)!;
      (row.online ? crowd.onlineIds : crowd.offlineIds).push(row.id);
      if (row.online && crowd.online.length < MAX_WORLD_FACES) crowd.online.push({
        characterId: row.id, name: row.name, level: Number(row.level), partyId: row.partyId ?? null,
        look: row.appearance ? { sex: row.sex ?? null, heightCm: row.heightCm ?? null, appearance: row.appearance, dominantHand: row.dominantHand === 'left' ? 'left' : 'right' } : null,
      });
    }
    await Promise.all([...crowds].map(([id, crowd]) => this.redis.setex(`world:players:${id}`, CACHE_SECONDS, JSON.stringify(crowd))));
    return crowds;
  }
}
