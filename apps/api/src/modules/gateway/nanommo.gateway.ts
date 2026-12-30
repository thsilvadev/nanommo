import { publicErrorMessage } from '../../security/public-error';
import { securityLog } from '../../security/security-log';
import { socketFloodMeter } from '../../security/socket-flood';
import { UseInterceptors } from '@nestjs/common';
import { TownEventService, HitVaseResult } from '../town-event/town-event.service';
import { TownFaunaService } from '../town-fauna/town-fauna.service';
import { AllowWithoutAppearance, AppearanceRequiredInterceptor } from '../character/appearance-required.interceptor';
import {
  WebSocketGateway,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketServer,
  ConnectedSocket,
  MessageBody,
  WsException,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Logger, Inject, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Character } from '../../database/entities/character.entity';
import { User } from '../../database/entities/user.entity';
import { DataService } from '../data/data.service';
import { GatewayService } from './gateway.service';
import { MapService } from '../map/map.service';
import { BattleService } from '../battle/battle.service';
import { MapPresenceService } from '../presence/map-presence.service';
import { OnlinePresenceService } from '../presence/online-presence.service';
import { TownRosterService } from '../presence/town-roster.service';
import type { TownEmoteKind } from '@nanommo/shared';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { Redis } from 'ioredis';
import { randomUUID } from 'crypto';
import { DIRECT_CHANNEL } from '../social/direct-messenger';
import { TOURNAMENT_LIVE_CHANNEL } from '../tournament/tournament-live';
import { PartyService } from '../party/party.service';
import { ChatService } from '../chat/chat.service';
import { GmService, type GmCommandResult } from '../gm/gm.service';

interface AuthenticatedSocket extends Socket {
  userId?: string;
  characterId?: string;
  username?: string;
  sessionId?: string;
}

@UseInterceptors(AppearanceRequiredInterceptor)
@WebSocketGateway({
  namespace: '/game',
  // The biggest message a client sends is a chat line.
  maxHttpBufferSize: 64 * 1024,
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:4200',
    credentials: true,
  },
})
export class NanommoGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private logger = new Logger('NanommoGateway');
  private connectedSockets = new Map<string, string>(); // charId -> socketId
  private redisSubscribers = new Map<string, any>(); // channel -> redis subscriber
  private mapPresenceSubscriber: Redis | null = null;

  constructor(
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly dataService: DataService,
    private readonly jwtService: JwtService,
    private readonly gatewayService: GatewayService,
    private readonly mapService: MapService,
    private readonly battleService: BattleService,
    private readonly mapPresenceService: MapPresenceService,
    private readonly onlinePresenceService: OnlinePresenceService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly chatService: ChatService,
    private readonly townRoster: TownRosterService,
    private readonly partyService: PartyService,
    private readonly townEvents: TownEventService,
    private readonly gm: GmService,
    private readonly townFauna: TownFaunaService,
  ) {}

  afterInit(server: Server) {
    // Setup authentication middleware
    server.use(async (socket: AuthenticatedSocket, next) => {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Missing auth token'));
      }

      try {
        const payload = this.jwtService.verify(token);
        
        // Access tokens only: the refresh token (7 days) is for POST /auth/refresh.
        if (payload.type !== 'access') throw new Error('not an access token');

        // Validate sessionId exists in token
        if (!payload.sessionId) {
          return next(new Error('SESSION_INVALIDATED'));
        }

        // Fetch user to validate sessionId matches
        const user = await this.userRepo.findOne({ where: { id: payload.userId } });
        if (!user || user.activeSessionId !== payload.sessionId) {
          return next(new Error('SESSION_INVALIDATED'));
        }

        const character = await this.characterRepo.findOne({
          where: { userId: payload.userId },
        });
        if (!character) {
          return next(new Error('CHARACTER_NOT_FOUND'));
        }

        socket.userId = payload.userId;
        socket.username = character.name;
        socket.sessionId = payload.sessionId;
        socket.characterId = character.id;
        const flood = socketFloodMeter();
        // Over the limit an event is dropped, never answered: no handler runs.
        socket.use((_packet, pass) => {
          const verdict = flood();
          if (verdict === 'ok') return pass();
          if (verdict === 'first-drop') securityLog.record('socket_flood', { ip: socket.handshake.address, userId: socket.userId });
        });
        next();
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Auth failed: ${errorMessage}`);
        // An expired token is every tab left open; anything else is somebody trying.
        if (errorMessage !== 'jwt expired') securityLog.record('socket_refused', { ip: socket.handshake.address, detail: errorMessage });
        next(new Error(errorMessage === 'SESSION_INVALIDATED' ? 'SESSION_INVALIDATED' : 'Invalid token'));
      }
    });

    this.mapPresenceSubscriber = this.redis.duplicate();
    this.mapPresenceSubscriber.on('message', (channel, message) => {
      try {
        const payload = JSON.parse(message);
        if (channel === 'gateway:map:presence' && payload?.kind === 'town' && payload?.mapId) {
          // Town scene deltas share the presence channel; never re-emit them as map:presence.
          const { kind: _kind, event, ...body } = payload;
          if (event === 'town:join' || event === 'town:leave' || event === 'town:update'
            || event === 'town:event:vases' || event === 'town:event:vaseBroken' || event === 'town:event:ended'
            || event === 'town:fauna' || event === 'town:fauna:snapshot') {
            this.server.to(`map:${payload.mapId}`).emit(event, body);
          }
        } else if (channel === 'gateway:map:presence' && payload?.mapId) {
          this.server.to(`map:${payload.mapId}`).emit('map:presence', payload);
        }
        if (channel === TOURNAMENT_LIVE_CHANNEL && payload?.kind) {
          // The playing tournament match, one slice for every spectator (TournamentLiveFeed).
          if (payload.kind === 'own_decisions') {
            // A fighter's own gambit decisions: only to that character, never to the shared room.
            if (payload.characterId) this.server.to(`char:${payload.characterId}`).emit('tournament:own-decisions', payload);
          } else {
            this.server.to('tournament').emit('tournament:live', payload);
          }
        }
        if (channel === 'gateway:chat:global' && payload?.message) {
          const { exceptCharacterIds, ...row } = payload;
          const readers = this.server.to('chat:global');
          (exceptCharacterIds?.length ? readers.except(exceptCharacterIds.map((id: string) => `char:${id}`)) : readers).emit('chat:message', row);
        }
        if (channel === DIRECT_CHANNEL && Array.isArray(payload?.characterIds) && payload.characterIds.length && typeof payload.event === 'string') {
          this.server.to(payload.characterIds.map((id: string) => `char:${id}`)).emit(payload.event, payload.payload);
        }
        if (channel === 'gateway:map:transition' && payload?.characterId) {
          void this.moveToMapRoom(payload.characterId, payload.nextMapId ?? null).catch(error => {
            this.logger.warn(`Map room move failed for ${payload.characterId}: ${error instanceof Error ? error.message : String(error)}`);
          });
        }
      } catch (error) {
        // Malformed internal payloads are skipped, never silently: a swallowed TypeError here once
        // kept every Town arrival out of its map room (no map:presence, no town deltas).
        this.logger.warn(`Gateway pub/sub message on ${channel} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
    this.mapPresenceSubscriber.subscribe('gateway:map:presence', 'gateway:map:transition', 'gateway:chat:global', TOURNAMENT_LIVE_CHANNEL, DIRECT_CHANNEL);

    this.logger.log(
      `Gateway initialized on namespace ${process.env.WEBSOCKET_NAMESPACE || '/game'}`,
    );
  }

  /**
   * Puts every socket of a character (each open tab) in `map:<nextMapId>` and out of
   * any other map room, then tells them the new population. null: out of every map room.
   * Works from the character's private room, so it never depends on which socket
   * `connectedSockets` remembers.
   */
  async moveToMapRoom(characterId: string, nextMapId: string | null): Promise<void> {
    const sockets = await this.server.in(`char:${characterId}`).fetchSockets();
    for (const socket of sockets) this.placeInMapRoom(socket, nextMapId);
    if (nextMapId && sockets.length) {
      const playersOnMap = await this.mapPresenceService.getPlayersOnMap(nextMapId);
      this.server.to(`char:${characterId}`).emit('map:presence', { mapId: nextMapId, playersOnMap });
    }
  }

  /** One socket in exactly one map room (or none). */
  private placeInMapRoom(socket: { rooms: Set<string>; join(room: string): unknown; leave(room: string): unknown }, mapId: string | null): void {
    const room = mapId ? `map:${mapId}` : null;
    for (const joined of [...socket.rooms]) if (joined.startsWith('map:') && joined !== room) socket.leave(joined);
    if (room && !socket.rooms.has(room)) socket.join(room);
  }

  async handleConnection(client: AuthenticatedSocket) {
    // Nest's disconnect lifecycle drops Socket.IO's reason argument. Capture it at the source.
    client.once('disconnect', (reason: string) => {
      this.logger.log(`Character disconnected: ${client.characterId ?? 'unknown'} socketId=${client.id} reason=${reason} transport=${client.conn?.transport?.name ?? 'unknown'}`);
    });
    try {
      // Get character for this user
      const character = client.characterId
        ? await this.characterRepo.findOne({ where: { id: client.characterId } })
        : await this.characterRepo.findOne({ where: { userId: client.userId } });

      if (!character) {
        client.disconnect(true);
        this.logger.warn(
          `Connection rejected: no character for userId ${client.userId}`,
        );
        return;
      }

      client.characterId = character.id;
      this.connectedSockets.set(character.id, client.id);

      // Join private room for character
      client.join(`char:${character.id}`);

      // Reconcile this character's gameplay map presence before joining the map room.
      // The service uses the authoritative Character state; socket connectivity is not
      // itself a gameplay-presence signal.
      await this.mapPresenceService.syncCharacter(character.id, character.currentMapId ?? null);

      if (this.mapPresenceService.getActiveMapId(character)) {
        const activeMapId = this.mapPresenceService.getActiveMapId(character)!;
        client.join(`map:${activeMapId}`);
        client.emit('map:presence', {
          mapId: activeMapId,
          playersOnMap: await this.mapPresenceService.getPlayersOnMap(activeMapId),
        });
      }

      // Player messaging is Global-only. Idle Journal is emitted to char:<id>.
      client.join('chat:global');

      // Online/socket presence is separate from gameplay map presence. This service
      // will later be refreshed by the reusable heartbeat for friends/online lists.
      await this.onlinePresenceService.updateLocation(
        character.id,
        character.currentMapId || 'town',
      );
      await this.onlinePresenceService.setOnline(character.id);
      await this.broadcastConnectedUsers();

      // Town scene: coming online wakes the character; a town gets the full roster.
      // Cosmetic: a roster failure must not drop the connection.
      try {
        await this.townRoster.setOnline(character.id, true);
        const townMapId = this.townRoster.isTownPresent(character);
        if (townMapId) {
          client.emit('town:roster', await this.townSnapshot(townMapId, character.id));
          client.emit('town:fauna:snapshot', await this.townFauna.snapshot(townMapId));
        }
      } catch (error) {
        this.logger.warn(`Town roster connect failed for ${character.id}: ${error instanceof Error ? error.message : String(error)}`);
      }

      // Setup Redis subscribers for this character's events
      this.setupRedisSubscribers(character.id, client);

      this.logger.log(
        `Character connected: ${character.name} (${character.id}) from IP ${client.handshake.address}`,
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`Connection error: ${errorMessage}`);
      client.disconnect(true);
    }
  }

  /** The other sockets of the same character on this server. */
  private async openSockets(client: AuthenticatedSocket): Promise<Socket[]> {
    const sockets = await this.server.in(`char:${client.characterId}`).fetchSockets();
    return (sockets as unknown as Socket[]).filter(socket => socket.id !== client.id);
  }

  async handleDisconnect(client: AuthenticatedSocket) {
    try {
      if (client.characterId) {
        // A refresh can connect the new socket before the old one closes. The old
        // socket must then touch nothing, or the character would show as offline
        // (and asleep in town) while it is connected.
        const current = this.connectedSockets.get(client.characterId);
        if (current !== undefined && current !== client.id) return;

        // Socket disconnect is not a gameplay/map exit. A character that remains
        // grinding must continue counting in playersInMap even while offline.
        this.connectedSockets.delete(client.characterId);

        // Cleanup Redis subscribers for this character
        this.cleanupRedisSubscribers(client.characterId);

        // The game still open in another tab: the character stays online, and that tab takes the events over.
        const [open] = await this.openSockets(client);
        if (open && !this.connectedSockets.has(client.characterId)) {
          this.connectedSockets.set(client.characterId, open.id);
          this.setupRedisSubscribers(client.characterId, open);
        }
        if (this.connectedSockets.has(client.characterId)) return;

        // Remove from online set
        await this.onlinePresenceService.setOffline(client.characterId);
        await this.broadcastConnectedUsers();

        // Town scene: offline characters sleep where they stand.
        await this.townRoster.setOnline(client.characterId, false);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`Disconnect error: ${errorMessage}`);
    }
  }

  private async broadcastConnectedUsers(): Promise<void> {
    const connectedUsersOnline = await this.onlinePresenceService.getOnlineCount();
    this.server.to('chat:global').emit('chat:connectedUsers', { connectedUsersOnline });
  }

  onModuleDestroy() {
    this.mapPresenceSubscriber?.disconnect();
    this.mapPresenceSubscriber = null;
  }

  /**
   * Map:enter event — client requests to start grinding on a map
   */
  @SubscribeMessage('map:enter')
  async handleMapEnter(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { mapId: string },
  ) {
    try {
      if (!data?.mapId) throw new WsException('mapId is required');
      if (!client.characterId) throw new WsException('Character not found');

      const character = await this.characterRepo.findOne({ where: { id: client.characterId } });
      if (!character) throw new WsException('Character not found');
      const oldMapId = character.currentMapId;

      await this.mapService.enterMap(character.id, data.mapId);

      if (oldMapId && oldMapId !== data.mapId) {
        client.leave(`map:${oldMapId}`);
      }

      await this.onlinePresenceService.updateLocation(character.id, data.mapId);
      client.join(`map:${data.mapId}`);
      client.emit('map:presence', {
        mapId: data.mapId,
        playersOnMap: await this.mapPresenceService.getPlayersOnMap(data.mapId),
      });

      client.emit('map:entered', { success: true, mapId: data.mapId });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`Map enter error: ${errorMessage}`);
      throw new WsException(publicErrorMessage(error));
    }
  }

  @AllowWithoutAppearance()
  @SubscribeMessage('map:syncPresence')
  async handleMapPresenceSync(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { mapId: string },
  ) {
    if (!client.characterId || !data?.mapId) throw new WsException('mapId is required');
    const character = await this.characterRepo.findOne({ where: { id: client.characterId } });
    if (!character) throw new WsException('Character not found');

    await this.mapPresenceService.syncCharacter(character.id, data.mapId);

    const activeMapId = this.mapPresenceService.getActiveMapId(character);
    if (activeMapId === data.mapId) {
      client.join(`map:${data.mapId}`);
    } else {
      client.leave(`map:${data.mapId}`);
    }

    client.emit('map:presence', {
      mapId: data.mapId,
      playersOnMap: await this.mapPresenceService.getPlayersOnMap(data.mapId),
    });
  }

  @SubscribeMessage('map:leave')
  async handleMapLeave(@ConnectedSocket() client: AuthenticatedSocket) {
    try {
      if (!client.characterId) throw new WsException('Character not found');
      const character = await this.characterRepo.findOne({ where: { id: client.characterId } });
      if (!character) throw new WsException('Character not found');

      const oldMapId = character.currentMapId;
      await this.mapService.leaveMap(character.id);

      await this.onlinePresenceService.updateLocation(character.id, 'town');
      if (oldMapId) {
        client.leave(`map:${oldMapId}`);
      }

      client.emit('map:left', { success: true });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`Map leave error: ${errorMessage}`);
      throw new WsException(publicErrorMessage(error));
    }
  }

  /**
   * Gambit:setActivePage event
   */
  @SubscribeMessage('gambit:setActivePage')
  async handleSetActivePage(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { pageId: string },
  ) {
    try {
      const character = await this.characterRepo.findOne({
        where: { id: client.characterId },
      });

      if (!character) {
        throw new WsException('Character not found');
      }

      // Use the same ownership checks, durable ordering and battle boundary as HTTP.
      const state = await this.partyService.enqueue(character.id, randomUUID(), 'gambit_activate', { pageId: data.pageId });
      client.emit('gambit:pageSet', { success: state.intent?.status === 'applied', intent: state.intent });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`Set active page error: ${errorMessage}`);
      throw new WsException(publicErrorMessage(error));
    }
  }

  /** A line for the Global, a player (`target`) or the party. `items`: the writer's rows behind the marks in the text. */
  @SubscribeMessage('chat:send')
  async handleChatSend(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { channel: string; message: string; target?: string; items?: string[] },
  ) {
    try {
      if (!client.characterId) throw new WsException('Character not found');
      return await this.chatService.sendChatMessage(client.characterId, data?.channel, data?.message, { target: data?.target, items: data?.items });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Chat send rejected for ${client.characterId}: ${errorMessage}`);
      return { success: false, error: publicErrorMessage(error) };

    }
  }

  /** GM command typed in chat (`/start-event smashing-spree 20`); non-GMs get UNKNOWN_COMMAND. */
  @SubscribeMessage('gm:command')
  async handleGmCommand(@ConnectedSocket() client: AuthenticatedSocket, @MessageBody() body: { line?: unknown }): Promise<GmCommandResult> {
    return this.gm.execute(client.userId, client.characterId, body?.line);
  }

  /**
   * Chat:report event
   */
  @SubscribeMessage('chat:report')
  async handleChatReport(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody()
    data: { targetUserId: string; messageSnapshot: string },
  ) {
    try {
      // TODO: Store report in moderation queue
      this.logger.warn(
        `Chat report from ${client.characterId}: ${JSON.stringify(String(data?.messageSnapshot ?? '').slice(0, 300))}`,
      );
      client.emit('chat:reportAcknowledged', { success: true });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`Chat report error: ${errorMessage}`);
      throw new WsException(publicErrorMessage(error));
    }
  }

  /**
   * Ping/pong for keep-alive
   */
  /** Full town roster of the caller's current town (empty entries when not in a town scene). */
  @SubscribeMessage('town:syncRoster')
  async handleTownSyncRoster(@ConnectedSocket() client: AuthenticatedSocket) {
    if (!client.characterId) throw new WsException('Character not found');
    const character = await this.characterRepo.findOne({ where: { id: client.characterId } });
    // Join the map room BEFORE reading the snapshot: every delta after the snapshot then
    // reaches this socket (subscribe, then snapshot). This also heals a missed room move.
    const activeMapId = character ? this.mapPresenceService.getActiveMapId(character) : null;
    this.placeInMapRoom(client, activeMapId);
    if (activeMapId) client.emit('map:presence', { mapId: activeMapId, playersOnMap: await this.mapPresenceService.getPlayersOnMap(activeMapId) });
    const mapId = character ? this.townRoster.isTownPresent(character) : null;
    if (!mapId) return { mapId: null, serverNow: Date.now(), entries: [] };
    return this.townSnapshot(mapId, client.characterId);
  }

  /** Roster plus the town's live Smashing Spree (late joiners and reconnects see the current vases). */
  private async townSnapshot(mapId: string, viewerId: string) {
    const [snapshot, event, fauna] = await Promise.all([
      this.townRoster.snapshot(mapId, viewerId),
      this.townEvents.activeEvent(mapId).catch(() => null),
      this.townFauna.snapshot(mapId).then(f => f.legs).catch(() => []),
    ]);
    // `event` is reserved by Nest's IoAdapter for WsResponse routing. A live event object
    // there becomes the Socket.IO event name instead of an ack, causing "invalid payload".
    // `fauna`: every animal's current leg, so a town (re)join draws them mid-leg (town:fauna:snapshot carries the same).
    return { ...snapshot, townEvent: event, fauna };
  }

  /** Smashing Spree: break a vase (server checks presence, event, cooldown, range, first hit). */
  @SubscribeMessage('town:hitVase')
  async handleTownHitVase(@ConnectedSocket() client: AuthenticatedSocket, @MessageBody() body: { vaseId?: unknown }): Promise<HitVaseResult> {
    if (!client.characterId) throw new WsException('Character not found');
    if (typeof body?.vaseId !== 'string' || !body.vaseId) return { success: false, error: 'UNKNOWN_VASE' };
    try {
      return await this.townEvents.hitVase(client.characterId, body.vaseId);
    } catch (error) {
      this.logger.error(`town:hitVase failed for ${client.characterId}: ${error instanceof Error ? error.message : String(error)}`);
      return { success: false, error: 'NO_EVENT' };
    }
  }

  /** Clicking a town animal (only the monkey reacts: it flees, seen by everyone). Errors are logged, never thrown. */
  @SubscribeMessage('town:faunaClick')
  async handleTownFaunaClick(@ConnectedSocket() client: AuthenticatedSocket, @MessageBody() body: { animalId?: unknown }) {
    if (!client.characterId || typeof body?.animalId !== 'string') return { accepted: false };
    try {
      return { accepted: await this.townFauna.click(client.characterId, body.animalId) };
    } catch (error) {
      this.logger.warn(`town:faunaClick failed for ${client.characterId}: ${error instanceof Error ? error.message : String(error)}`);
      return { accepted: false };
    }
  }

  /**
   * A town's animals right now (the client re-asks after arriving and every few
   * seconds, so a missed `town:fauna` heals). The legs are public and cosmetic:
   * any town may be asked; errors answer no legs.
   */
  @SubscribeMessage('town:faunaSync')
  async handleTownFaunaSync(@ConnectedSocket() client: AuthenticatedSocket, @MessageBody() body: { mapId?: unknown }) {
    const none = { mapId: null, serverNow: Date.now(), legs: [] };
    if (!client.characterId || typeof body?.mapId !== 'string') return none;
    try {
      return await this.townFauna.snapshot(body.mapId);
    } catch (error) {
      this.logger.warn(`town:faunaSync failed for ${client.characterId}: ${error instanceof Error ? error.message : String(error)}`);
      return none;
    }
  }

  @SubscribeMessage('town:sleep')
  async handleTownSleep(@ConnectedSocket() client: AuthenticatedSocket) {
    if (!client.characterId) throw new WsException('Character not found');
    try {
      return { success: true, entry: await this.townRoster.sleep(client.characterId) };
    } catch (error) {
      return { success: false, error: publicErrorMessage(error) };
    }
  }

  @SubscribeMessage('town:wake')
  async handleTownWake(@ConnectedSocket() client: AuthenticatedSocket) {
    if (!client.characterId) throw new WsException('Character not found');
    try {
      return { success: true, entry: await this.townRoster.wake(client.characterId) };
    } catch (error) {
      return { success: false, error: publicErrorMessage(error) };
    }
  }

  /** Click-to-move in the town scene: `{ x, z }` (ground point) or `{ npcId }`. */
  @SubscribeMessage('town:move')
  async handleTownMove(@ConnectedSocket() client: AuthenticatedSocket, @MessageBody() body: { x?: unknown; z?: unknown; level?: unknown; npcId?: unknown; vaseId?: unknown }) {
    if (!client.characterId) throw new WsException('Character not found');
    try {
      if (typeof body?.vaseId === 'string') {
        const pose = await this.townRoster.poseOf(client.characterId);
        const vase = pose ? await this.townEvents.vasePosition(pose.mapId, body.vaseId) : null;
        if (!vase) return { success: false, error: 'UNKNOWN_VASE' };
        const distance = this.dataService.getSmashingSpreeConfig().approachDistance;
        return { success: true, entry: await this.townRoster.move(client.characterId, { approach: { x: vase.x, z: vase.z, distance } }) };
      }
      // `level`: a deck id (Caelum's wall top); absent or null = the ground.
      if (body?.level != null && typeof body.level !== 'string') return { success: false, error: 'INVALID_TARGET' };
      const target = typeof body?.npcId === 'string'
        ? { npcId: body.npcId }
        : typeof body?.level === 'string'
          ? { x: Number(body?.x), z: Number(body?.z), level: body.level }
          : { x: Number(body?.x), z: Number(body?.z) };
      return { success: true, entry: await this.townRoster.move(client.characterId, target) };
    } catch (error) {
      return { success: false, error: publicErrorMessage(error) };
    }
  }

  /** `/dance`, `/sit` (the same one again stops it). */
  @SubscribeMessage('town:emote')
  async handleTownEmote(@ConnectedSocket() client: AuthenticatedSocket, @MessageBody() body: { kind?: unknown }) {
    if (!client.characterId) throw new WsException('Character not found');
    try {
      return { success: true, entry: await this.townRoster.emote(client.characterId, body?.kind as TownEmoteKind) };
    } catch (error) {
      return { success: false, error: publicErrorMessage(error) };
    }
  }

  /** The Tournament page streams the playing match from the `tournament` room while it is open. */
  @SubscribeMessage('tournament:watch')
  async handleTournamentWatch(@ConnectedSocket() client: Socket): Promise<{ ok: true }> {
    await client.join('tournament');
    return { ok: true };
  }

  @SubscribeMessage('tournament:unwatch')
  async handleTournamentUnwatch(@ConnectedSocket() client: Socket): Promise<{ ok: true }> {
    await client.leave('tournament');
    return { ok: true };
  }

  /** Server clock sample for the client's offset estimate (ping stays a plain keep-alive). */
  @AllowWithoutAppearance()
  @SubscribeMessage('time:sync')
  async handleTimeSync(): Promise<{ serverNow: number }> {
    return { serverNow: Date.now() };
  }

  @AllowWithoutAppearance()
  @SubscribeMessage('ping')
  async handlePing(@ConnectedSocket() client: Socket): Promise<string> {
    return 'pong';
  }

  // ========== REDIS SUBSCRIPTION SETUP ==========

  /**
   * Setup Redis subscribers for a character's events
   * Listens to Redis publish channels and forwards to Socket.IO
   */
  private setupRedisSubscribers(characterId: string, socket: Socket): void {
    const channels = [
      `gateway:party:updated:${characterId}`,
      `gateway:party:invite:${characterId}`,
      `gateway:party:inviteDeclined:${characterId}`,
      `gateway:party:actionUpdated:${characterId}`,
      `gateway:battle:sharedUpdated:${characterId}`,
      `gateway:battle:resolved:${characterId}`,
      `gateway:character:leveledUp:${characterId}`,
      `gateway:character:died:${characterId}`,
      `gateway:battle:queueUpdated:${characterId}`,
      `gateway:mail:newItem:${characterId}`,
      `gateway:market:orderFilled:${characterId}`,
      `gateway:chat:journal:${characterId}`,
      `gateway:inventory:obtained:${characterId}`,
    ];

    channels.forEach((channel) => {
      const subscriber = this.redis.duplicate();

      subscriber.on('message', (_, message) => {
        const payload = JSON.parse(message);
        const eventName = channel.split(':').slice(1, -1).join(':');
        socket.emit(eventName, payload);
        this.logger.debug(`Forwarded ${eventName} to ${characterId}`);
      });

      subscriber.subscribe(channel, (err) => {
        if (err) {
          this.logger.error(`Failed to subscribe to ${channel}: ${err}`);
        }
      });

      this.redisSubscribers.set(channel, subscriber);
    });
  }

  /**
   * Cleanup Redis subscribers for a character
   */
  private cleanupRedisSubscribers(characterId: string): void {
    const channelPrefix = `gateway:`;
    const channelSuffix = `:${characterId}`;

    for (const [channel, subscriber] of this.redisSubscribers.entries()) {
      if (channel.startsWith(channelPrefix) && channel.endsWith(channelSuffix)) {
        subscriber.unsubscribe();
        subscriber.quit();
        this.redisSubscribers.delete(channel);
      }
    }
  }

  // ========== UTILITY METHODS ==========

  /**
   * Get online status of a character
   */
  isCharacterOnline(characterId: string): boolean {
    return this.connectedSockets.has(characterId);
  }

  /**
   * Get socket ID for a character (for targeted operations)
   */
  getSocketIdForCharacter(characterId: string): string | undefined {
    return this.connectedSockets.get(characterId);
  }

  /**
   * Get online player count
   */
  getOnlineCount(): number {
    return this.connectedSockets.size;
  }

  /**
   * Get list of online characters
   */
  getOnlineCharacters(): string[] {
    return Array.from(this.connectedSockets.keys());
  }
}
