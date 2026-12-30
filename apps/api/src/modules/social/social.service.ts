import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { DataService } from '../data/data.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OnlinePresenceService } from '../presence/online-presence.service';
import { DirectMessenger } from './direct-messenger';
import { POPUP_SECONDS, PopupLockService } from './popup-lock.service';

export const MAX_FRIENDS = 100;
export const MAX_BLOCKS = 200;

export interface PlayerRef { characterId: string; name: string }
export interface FriendView extends PlayerRef { level: number; weaponType: string | null; online: boolean; mapId: string | null }
export interface FriendRequestView { id: string; name: string; expiresAt: string }
export interface SocialOverview { friends: FriendView[]; request: FriendRequestView | null }

/** The data source, or the transaction already open: a second connection inside one could starve the pool. */
type Queries = { query(sql: string, parameters?: unknown[]): Promise<any> };

/** A refusal the client puts in words: its code is also the message, for the chat socket. */
export function socialError(code: string): BadRequestException {
  return new BadRequestException({ code, message: code });
}

/** Friends and blocked players. Whoever is blocked is never told: they only find the other one busy, or offline. */
@Injectable()
export class SocialService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly popups: PopupLockService,
    private readonly messenger: DirectMessenger,
    private readonly online: OnlinePresenceService,
    private readonly data: DataService,
    private readonly notifications?: NotificationsService,
  ) {}

  async characterOf(userId: string): Promise<string | null> {
    return (await this.db.query('SELECT id FROM characters WHERE "userId" = $1', [userId]))[0]?.id ?? null;
  }

  async isOnline(id: string): Promise<boolean> {
    return (await this.online.onlineAmong([id])).has(id);
  }

  /** By name, in any case. Two names may differ only in case: the one written exactly wins. */
  async findByName(name: string): Promise<PlayerRef> {
    const wanted = String(name ?? '').trim();
    const [row] = await this.db.query('SELECT id AS "characterId", name FROM characters WHERE lower(name) = lower($1) ORDER BY (name = $1) DESC, name LIMIT 1', [wanted]);
    if (!row) throw socialError('CHARACTER_NOT_FOUND');
    return row;
  }

  // ---- blocks ----

  async block(me: string, name: string): Promise<PlayerRef[]> {
    const target = await this.findByName(name);
    if (target.characterId === me) throw socialError('CANNOT_BLOCK_SELF');
    const { requests, invites } = await this.locked([me, target.characterId], async manager => {
      const pair = [me, target.characterId];
      const [known] = await manager.query('SELECT 1 FROM character_blocks WHERE "blockerId" = $1 AND "blockedId" = $2', pair);
      if (!known) {
        const [{ count }] = await manager.query('SELECT count(*)::int AS count FROM character_blocks WHERE "blockerId" = $1', [me]);
        if (count >= MAX_BLOCKS) throw socialError('BLOCK_LIST_FULL');
        await manager.query('INSERT INTO character_blocks ("blockerId", "blockedId") VALUES ($1, $2)', pair);
      }
      const requests = await manager.query(`WITH gone AS (DELETE FROM friendships WHERE ${PAIR} RETURNING id, status, "addresseeId") SELECT * FROM gone`, pair);
      const invites = await manager.query(`WITH gone AS (UPDATE party_invites SET status = 'cancelled', revision = revision + 1
        WHERE status IN ('offered', 'accepted') AND (("inviterId" = $1 AND "candidateId" = $2) OR ("inviterId" = $2 AND "candidateId" = $1)) RETURNING id) SELECT id FROM gone`, pair);
      return { requests, invites };
    });
    // An invitation of theirs on the screen goes away with them.
    for (const { id: ref } of [...requests, ...invites]) for (const id of [me, target.characterId]) await this.popups.release(id, ref);
    if (invites.length) await this.messenger.send([me, target.characterId], 'party:updated', { refresh: true });
    // The other one hears of it only when something of theirs goes: a friend in the list, my request on their screen.
    // Any other event would tell them they were blocked.
    const theirs = requests.some((row: { status: string; addresseeId: string }) => row.status === 'accepted' || row.addresseeId === target.characterId);
    await this.messenger.send(theirs ? [me, target.characterId] : [me], 'social:changed', {});
    return this.blocks(me);
  }

  async unblock(me: string, characterId: string): Promise<PlayerRef[]> {
    await this.db.query('DELETE FROM character_blocks WHERE "blockerId" = $1 AND "blockedId" = $2', [me, characterId]);
    await this.messenger.send([me], 'social:changed', {});
    return this.blocks(me);
  }

  async blocks(me: string): Promise<PlayerRef[]> {
    return this.db.query('SELECT c.id AS "characterId", c.name FROM character_blocks b JOIN characters c ON c.id = b."blockedId" WHERE b."blockerId" = $1 ORDER BY lower(c.name)', [me]);
  }

  async hasBlocked(blocker: string, blocked: string, db: Queries = this.db): Promise<boolean> {
    return (await db.query('SELECT 1 FROM character_blocks WHERE "blockerId" = $1 AND "blockedId" = $2', [blocker, blocked])).length > 0;
  }

  /** Whoever blocked `id`: nothing it writes reaches them. */
  async blockersOf(id: string): Promise<string[]> {
    return (await this.db.query('SELECT "blockerId" AS id FROM character_blocks WHERE "blockedId" = $1', [id])).map((row: { id: string }) => row.id);
  }

  async blockedBy(id: string): Promise<Set<string>> {
    return new Set((await this.db.query('SELECT "blockedId" AS id FROM character_blocks WHERE "blockerId" = $1', [id])).map((row: { id: string }) => row.id));
  }

  /** Pairs among `ids` where one blocked the other, as `a|b` in both orders. */
  async blockedPairs(ids: string[], db: Queries = this.db): Promise<Set<string>> {
    const rows = await db.query('SELECT "blockerId" AS a, "blockedId" AS b FROM character_blocks WHERE "blockerId" = ANY($1::uuid[]) AND "blockedId" = ANY($1::uuid[])', [ids]);
    return new Set(rows.flatMap(({ a, b }: { a: string; b: string }) => [`${a}|${b}`, `${b}|${a}`]));
  }

  /**
   * May `me` put something on `target`'s screen? A player who was blocked only reads that the other one is busy; a player
   * who blocked is told to unblock first.
   */
  async assertCanReach(me: string, target: string, db: Queries = this.db): Promise<void> {
    if (await this.hasBlocked(me, target, db)) throw socialError('UNBLOCK_FIRST');
    if (await this.hasBlocked(target, me, db)) throw socialError('TARGET_BUSY');
  }

  // ---- friends ----

  async overview(me: string): Promise<SocialOverview> {
    const [request] = await this.db.query(`SELECT f.id, c.name, f."expiresAt" FROM friendships f JOIN characters c ON c.id = f."requesterId"
      WHERE f."addresseeId" = $1 AND f.status = 'pending' AND f."expiresAt" > clock_timestamp() ORDER BY f."createdAt" LIMIT 1`, [me]);
    return { friends: await this.friends(me), request: request ? { ...request, expiresAt: new Date(request.expiresAt).toISOString() } : null };
  }

  async friends(me: string): Promise<FriendView[]> {
    const rows = await this.db.query(`SELECT c.id, c.name, c.level, c."currentMapId", e."itemId" AS weapon
      FROM friendships f JOIN characters c ON c.id = CASE WHEN f."requesterId" = $1 THEN f."addresseeId" ELSE f."requesterId" END
      LEFT JOIN equipped_items e ON e."characterId" = c.id AND e.slot = 'mainHand'
      WHERE f.status = 'accepted' AND (f."requesterId" = $1 OR f."addresseeId" = $1) ORDER BY lower(c.name)`, [me]);
    const online = await this.online.onlineAmong(rows.map((row: { id: string }) => row.id));
    return rows.map((row: any) => ({
      characterId: row.id, name: row.name, level: Number(row.level), online: online.has(row.id), mapId: row.currentMapId ?? null,
      weaponType: row.weapon ? this.data.getItemById(row.weapon)?.weaponType ?? null : null,
    }));
  }

  async requestFriend(me: string, name: string): Promise<SocialOverview> {
    const target = await this.findByName(name);
    const them = target.characterId;
    if (them === me) throw socialError('CANNOT_FRIEND_SELF');
    const id = randomUUID();
    let claimed = false;
    try {
      const outcome = await this.locked([me, them], async manager => {
        const pair = [me, them];
        await manager.query(`DELETE FROM friendships WHERE ${PAIR} AND status = 'pending' AND "expiresAt" <= clock_timestamp()`, pair);
        const [known] = await manager.query(`SELECT id, "requesterId", status FROM friendships WHERE ${PAIR}`, pair);
        if (known?.status === 'accepted') throw socialError('ALREADY_FRIENDS');
        await this.assertRoom(manager, [me, them]);
        // Both asked: that is a yes.
        if (known && known.requesterId === them) { await this.befriend(manager, known.id); return { accepted: known.id as string }; }
        if (!(await this.online.onlineAmong([them])).has(them)) throw socialError('TARGET_OFFLINE');
        await this.assertCanReach(me, them, manager);
        claimed = await this.popups.claim(them, id);
        if (!claimed) throw socialError('TARGET_BUSY');
        const [{ name: myName }] = await manager.query('SELECT name FROM characters WHERE id = $1', [me]);
        const expiresAt = new Date(Date.now() + POPUP_SECONDS * 1000);
        await manager.query(`INSERT INTO friendships (id, "requesterId", "addresseeId", status, "expiresAt") VALUES ($1, $2, $3, 'pending', $4)`, [id, me, them, expiresAt]);
        return { request: { id, name: myName, expiresAt: expiresAt.toISOString() } };
      });
      if (outcome.accepted) {
        await this.popups.release(me, outcome.accepted);
        await this.messenger.send([me, them], 'social:changed', {});
      } else {
        const request = outcome.request!;
        await this.messenger.send([them], 'social:friendRequest', request);
        void this.notifications?.notify(them, { kind: 'friend_request', target: 'play',
          title: { 'pt-BR': 'Pedido de amizade', 'en-US': 'Friend request' },
          body: { 'pt-BR': `${request.name} quer adicionar você à lista de amigos.`, 'en-US': `${request.name} wants to be your friend.` } }, { id, expiresAt: Date.parse(request.expiresAt) });
      }
    } catch (error) {
      if (claimed) await this.popups.release(them, id);
      throw error;
    }
    return this.overview(me);
  }

  async answerFriend(me: string, id: string, accept: boolean): Promise<SocialOverview> {
    const [request] = await this.db.query('SELECT "requesterId" FROM friendships WHERE id = $1 AND "addresseeId" = $2', [id, me]);
    try {
      if (!request) throw socialError('REQUEST_EXPIRED');
      const [{ name }] = await this.db.query('SELECT name FROM characters WHERE id = $1', [me]);
      await this.locked([me, request.requesterId], async manager => {
        const [live] = await manager.query(`SELECT status, "expiresAt" > clock_timestamp() AS fresh FROM friendships WHERE id = $1`, [id]);
        if (live?.status === 'accepted') return;
        if (!live?.fresh) throw socialError('REQUEST_EXPIRED');
        if (!accept) { await manager.query('DELETE FROM friendships WHERE id = $1', [id]); return; }
        await this.assertRoom(manager, [me, request.requesterId]);
        await this.befriend(manager, id);
      });
      await this.messenger.send([request.requesterId], 'social:changed', { answer: accept ? 'accepted' : 'declined', name });
      await this.messenger.send([me], 'social:changed', {});
    } finally {
      await this.popups.release(me, id);
    }
    return this.overview(me);
  }

  async removeFriend(me: string, characterId: string): Promise<SocialOverview> {
    const gone = await this.db.query(`WITH gone AS (DELETE FROM friendships WHERE ${PAIR} AND status = 'accepted' RETURNING id) SELECT id FROM gone`, [me, characterId]);
    if (gone.length) await this.messenger.send([me, characterId], 'social:changed', {});
    return this.overview(me);
  }

  private async befriend(manager: EntityManager, id: string): Promise<void> {
    await manager.query(`UPDATE friendships SET status = 'accepted', "createdAt" = clock_timestamp() WHERE id = $1`, [id]);
  }

  private async assertRoom(manager: EntityManager, ids: string[]): Promise<void> {
    for (const id of ids) {
      const [{ count }] = await manager.query(`SELECT count(*)::int AS count FROM friendships WHERE status = 'accepted' AND ("requesterId" = $1 OR "addresseeId" = $1)`, [id]);
      if (count >= MAX_FRIENDS) throw socialError('FRIEND_LIST_FULL');
    }
  }

  /** One change at a time for the characters involved, so the limits and the pair hold with everybody clicking at once. */
  private async locked<T>(ids: string[], work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.db.transaction(async manager => {
      for (const id of [...ids].sort()) await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`social:${id}`]);
      return work(manager);
    });
  }
}

const PAIR = '(("requesterId" = $1 AND "addresseeId" = $2) OR ("requesterId" = $2 AND "addresseeId" = $1))';
