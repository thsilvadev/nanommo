import { GmTeleportModeService } from '../gm/gm-teleport-mode.service';
import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { forwardRef, Inject } from '@nestjs/common';
import { In, Repository } from 'typeorm';
import { MapKillCounter, BattleQueueEntry, Character, User } from '../../database/entities';
import { DataService } from '../data/data.service';
import { BattleService } from '../battle/battle.service';
import { MapPresenceService } from '../presence/map-presence.service';
import { TownRosterService } from '../presence/town-roster.service';
import { secretSeed } from '../../config/reward-draw';
import { teleportDestinations } from '@nanommo/shared';
import { TOWN_MAP_ID, dismissServant, movementEquipment, findCardinalRoute, findSavedTownWaypointIndex, isInstantTownExitEdge, calculateWorldMoveSpeed, calculateTravelDurationSeconds, accrueTravelSegmentProgress, deterministicIntInclusive, calculateGatheringDurationSeconds, gatheringLevelForXp, rollRaidMonsterId, Mulberry32 } from '@nanommo/shared';
import { essenceDefinitions } from '../equipment/worn-essences';
import { rollPreCombatDodge } from '../battle/raid';
import { EquipmentService } from '../equipment/equipment.service';
import { InventoryService } from '../inventory/inventory.service';
import { IdleJournalService } from '../chat/chat-history.service';
import { QuestService } from '../quests/quest.service';

const FAST_TRAVEL_SECONDS = 10;
const TOWN_GUARD_HUNGER_MESSAGE = 'Town Guard: You are hungry! Eat something or go cleanse your sins for a change.';

/**
 * The battle a travel / stance change must wait for, and every battle it must not delete. All entries
 * whose start has passed are kept (their client has drawn them start): the last to end is the one that
 * matters. Picking the first started one by order chose a battle that had ended but was not resolved yet
 * (its Bull job is late), and deleted the battle actually running: the arena kept playing it as a ghost
 * while the panel moved on (2026-11-26).
 */
/** Deleted queue rows (see startedBattlesOf): logged to debug a battle that vanished. */
const queueDeleteLogger = new Logger('MapService');

export function startedBattlesOf<T extends { startAt: Date; endAt: Date }>(unresolved: T[], now: number): { started: T[]; active: T | undefined } {
  const started = unresolved.filter(entry => entry.startAt.getTime() <= now);
  const active = started.reduce<T | undefined>((last, entry) => (!last || entry.endAt.getTime() > last.endAt.getTime() ? entry : last), undefined);
  return { started, active };
}

@Injectable()
export class MapService {
  private readonly logger = new Logger(MapService.name);

  constructor(
    @InjectQueue('battle-queue') private readonly bullQueue: Queue,
    @InjectRepository(MapKillCounter)
    private readonly mapKillCounterRepo: Repository<MapKillCounter>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly dataService: DataService,
    @Inject(forwardRef(() => BattleService)) private readonly battleService: BattleService,
    private readonly equipmentService: EquipmentService,
    private readonly inventoryService: InventoryService,
    private readonly mapPresenceService: MapPresenceService,
    private readonly idleJournal: IdleJournalService,
    private readonly questService: QuestService,
    private readonly townRoster: TownRosterService,
    private readonly gmTeleportMode: GmTeleportModeService,
  ) {}

  /**
   * Get all available maps
   */
  async getMaps(): Promise<any[]> {
    // Map topology and monster-presence weights have their own canonical catalogue.
    return this.dataService.getMaps();
  }

  async gmTeleportEnabled(userId: string, characterId: string): Promise<boolean> {
    return this.gmTeleportMode.enabled(userId, characterId);
  }

  /** Privileged arrival bypasses discovery/travel gates, never destination validity or server authority. */
  async gmTeleport(userId: string, characterId: string, mapId: string): Promise<any> {
    await this.gmTeleportMode.assertEnabled(userId, characterId);
    const map = this.dataService.getMapById(mapId);
    if (!map || map.isClickable === false || !['town', 'grind'].includes(String(map.type))) throw new BadRequestException('Map not found');
    const party = this.battleService.partyCoordinator();
    if (!party) throw new BadRequestException('Party authority unavailable');
    // Party serialization acquires the same advisory authority used by solo queue writers,
    // plus every shared participant's lock. Do not nest the solo session lock around it.
    const result = await party.serialized([characterId], async ctx => {
      await this.gmTeleportMode.assertEnabled(userId, characterId, ctx.manager);
      const character = ctx.characters.find(c => c.id === characterId);
      if (!character || character.userId !== userId) throw new NotFoundException('Character not found');
      const previousMapId = character.currentMapId;
      const previousLocations = new Map(ctx.characters.map(c => [c.id, c.currentMapId]));
      const previousJobIds = [character.travelIntent?.scheduledJobId, (character.gatheringCycle as any)?.scheduledJobId].filter(Boolean).map(String);
      await party.prepareGmTeleport(ctx, characterId);
      const queueRepo = ctx.manager.getRepository(BattleQueueEntry);
      const unresolved = await queueRepo.find({ where: { characterId, resolved: false } });
      const cancelledBattleIds = unresolved.map(entry => entry.id);
      if (cancelledBattleIds.length) await queueRepo.delete({ id: In(cancelledBattleIds), resolved: false });
      await this.battleService.cancelPendingEncounterSearch(characterId, ctx.manager);
      character.currentMapId = map.id;
      character.status = map.type === 'town' ? 'town' : 'grinding';
      if (map.type === 'town') dismissServant(character);
      character.travelIntent = null;
      character.pendingMapTransition = null;
      character.fleeNextAttemptAt = null;
      character.fleeAttemptIndex = 0;
      character.discoveredMapIds = [...new Set([...(character.discoveredMapIds ?? [TOWN_MAP_ID]), map.id])];
      character.gatheringCycle = { progress: 0, cycleIndex: Number(character.gatheringCycle?.cycleIndex ?? 0) + 1, varianceSeconds: null, lastUpdatedAt: new Date(ctx.now).toISOString() };
      character.encounterCycle = { cycleIndex: Number(character.encounterCycle?.cycleIndex ?? 0) + 1, nextAt: null };
      character.lastSeenAt = new Date(ctx.now);
      await ctx.manager.getRepository(Character).save(character);
      const companionTransitions = ctx.characters.filter(c => c.id !== characterId && c.currentMapId !== previousLocations.get(c.id))
        .map(c => ({ characterId: c.id, previousMapId: previousLocations.get(c.id) }));
      return { previousMapId, previousJobIds, cancelledBattleIds, companionTransitions };
    });
    for (const jobId of result.previousJobIds) await this.removeJob(jobId);
    if (result.cancelledBattleIds.length) await this.battleService.removeBattleQueueJobs(result.cancelledBattleIds);
    for (const transition of [{ characterId, previousMapId: result.previousMapId }, ...result.companionTransitions]) {
      try { await this.mapPresenceService.syncCharacter(transition.characterId, transition.previousMapId); }
      catch (error) { this.logger.warn(`Map presence sync failed after GM teleport for ${transition.characterId}: ${error instanceof Error ? error.message : String(error)}`); }
    }
    // Resume existing activity workers after arrival; synchronous encounter projection
    // could auto-feed/return a hungry character before the teleport response is hydrated.
    if (map.type === 'grind') await this.scheduleStationaryActivity(characterId);
    await this.battleService.publishQueueUpdated(characterId);
    return { deferred: false, destinationMapId: map.id, currentMapId: map.id };
  }

  /** Request travel to a revealed map. Location/presence change only when a route segment commits. */
  async enterMap(characterId: string, mapId: string, requestedAt?: string): Promise<any> {
    const party=this.battleService.partyCoordinator?.();
    if(party&&await party.member(characterId)){
      const traveler = await this.characterRepo.findOneBy({id:characterId});
      const state = traveler?.savedTownMapId === mapId && traveler.currentMapId !== mapId
        ? await party.teleport(characterId)
        : await party.travel(characterId,mapId);
      const character=await this.characterRepo.findOneBy({id:characterId});
      return {success:true,...state,character:this.mapCharacterState(character!)};
    }
    const intentAt = Number.isFinite(Date.parse(String(requestedAt ?? '')))
      ? new Date(String(requestedAt)).toISOString() : new Date().toISOString();
    // Settle all non-battle stationary time before turning on Traveling. The activity
    // updater subtracts any active battle interval and persists the exact pause point.
    // A destination change during an existing route is already paused, so this is a no-op.
    const beforeTravel = await this.characterRepo.findOne({ where: { id: characterId } });
    if (beforeTravel?.status === 'grinding' && !beforeTravel.travelIntent &&
      this.dataService.getMapById(beforeTravel.currentMapId)?.type === 'grind') {
      await this.advanceStationaryActivity(characterId);
    }
    let result: any;
    try {
      result = await this.battleService.withCharacterQueueLock(characterId, async () => this.characterRepo.manager.transaction(async manager => {
      const characterRepo = manager.getRepository(Character);
      const queueRepo = manager.getRepository(BattleQueueEntry);
      const userRepo = manager.getRepository(User);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const map: any = this.dataService.getMapById(mapId);
      if (!map || map.isClickable === false || !['town', 'grind'].includes(String(map.type))) throw new BadRequestException('Map not found');
      if (map.type === 'grind') {
        const user = await userRepo.findOne({ where: { id: character.userId } });
        if (user?.emailVerified !== true) throw new BadRequestException('EMAIL_NOT_VERIFIED');
      }
      const storedDiscovered = Array.isArray(character.discoveredMapIds) ? character.discoveredMapIds : [TOWN_MAP_ID];
      const persistedDiscovered = character.currentMapId === TOWN_MAP_ID && storedDiscovered.every(id => id === TOWN_MAP_ID || id === 'map_green_grounds_4')
        ? storedDiscovered.filter(id => id !== 'map_green_grounds_4') : storedDiscovered;
      const discovered = Array.from(new Set([...persistedDiscovered, character.currentMapId || TOWN_MAP_ID]));
      const knownMaps = discovered.map(id => this.dataService.getMapById(id)).filter(Boolean);
      const revealed = knownMaps.some((known: any) => Math.abs(Number(known.coordinates.x) - Number(map.coordinates.x)) + Math.abs(Number(known.coordinates.y) - Number(map.coordinates.y)) <= 1);
      if (!revealed && mapId !== character.savedTownMapId) throw new BadRequestException('Map has not been revealed');
      // Hunger blocks leaving Town for any destination, not only Grind maps.
      // Keep this scoped to Town so a hungry character on a Grind map can still return to safety.
      if (character.status === 'town' && mapId !== character.currentMapId) {
        const expiry = character.activeFoodBuff?.expiresAt ? Date.parse(String(character.activeFoodBuff.expiresAt)) : 0;
        const dietExpiry = (Array.isArray(character.diet) ? character.diet : []).reduce((max, row: any) => Math.max(max, Date.parse(String(row.digestUntil ?? '')) || 0), 0);
        if (Math.max(expiry, dietExpiry) <= Date.now()) throw new BadRequestException(TOWN_GUARD_HUNGER_MESSAGE);
      }

      const now = Date.now();
      const unresolved = await queueRepo.find({ where: { characterId, resolved: false }, order: { sequenceIndex: 'ASC' } });
      const { started, active } = startedBattlesOf(unresolved, now);
      const previousMapId = character.currentMapId;
      const cancelledBattleIds = unresolved.filter(entry => !started.includes(entry)).map(entry => entry.id);
      if (cancelledBattleIds.length) queueDeleteLogger.log(`[queue-delete] travel request characterId=${characterId} deleted=${cancelledBattleIds.join(',')} kept=${started.map(entry => entry.id).join(',') || '-'}`);
      if (cancelledBattleIds.length) await queueRepo.delete({ id: In(cancelledBattleIds), resolved: false });
      const oldIntent = character.travelIntent ?? null;
      const previousJobId = oldIntent?.scheduledJobId as string | undefined;

      // Clicking the authoritative current map cancels travel without moving/rewinding location.
      if (mapId === character.currentMapId && mapId !== character.savedTownMapId) {
        character.travelIntent = null;
        character.pendingMapTransition = null;
        character.fleeNextAttemptAt = null;
        character.fleeAttemptIndex = 0;
        character.gatheringCycle = { ...(character.gatheringCycle ?? {}), lastUpdatedAt: new Date(now).toISOString() };
        character.status = map.type === 'town' ? 'town' : 'grinding';
        character.lastSeenAt = new Date();
        await characterRepo.save(character);
        return { mode: 'cancel', previousMapId, destinationMapId: mapId, character, cancelledBattleIds, previousJobId, activeBattleEndAt: active?.endAt?.getTime() };
      }

      const savedTownTeleport = mapId === character.savedTownMapId;
      const route = savedTownTeleport ? [this.dataService.getMapById(character.currentMapId), map] : findCardinalRoute(this.dataService.getMaps(), character.currentMapId, mapId);
      if (!route.length || route.some(node => !node || node.isClickable === false)) throw new BadRequestException('No canonical route to the selected map');
      // If the shortest route crosses the saved Town before reaching its final
      // destination, use that waypoint as a one-time teleport and then route onward.
      const savedTownWaypointIndex = savedTownTeleport ? -1 : findSavedTownWaypointIndex(route as any[], character.savedTownMapId);
      const routeViaSavedTown = savedTownWaypointIndex > 0;
      const nextMapId = routeViaSavedTown ? String(character.savedTownMapId) : (route.length > 1 ? route[1].id : mapId);
      const preserveSegment = !savedTownTeleport && !routeViaSavedTown && oldIntent?.kind === 'route' && oldIntent.nextMapId === nextMapId;
      const oldLastAt = Date.parse(String(oldIntent?.lastAccruedAt ?? now));
      const oldDuration = Number(oldIntent?.lastDurationSeconds);
      const accruedSinceLastPulse = preserveSegment && !active && oldIntent?.waitingForBattle !== true && Number.isFinite(oldLastAt) && Number.isFinite(oldDuration) && oldDuration > 0
        ? Math.max(0, (now - oldLastAt) / 1000 / oldDuration) : 0;
      const oldProgress = preserveSegment
        ? Math.max(0, Math.min(0.999999, Number(oldIntent.segmentProgress ?? 0) + accruedSinceLastPulse)) : 0;
      const generation = Math.max(0, Number(oldIntent?.generation ?? 0)) + 1;
      const newIntent: any = {
        kind: savedTownTeleport ? 'saved-town-teleport' : routeViaSavedTown ? 'saved-town-route-teleport' : 'route',
        destinationMapId: mapId,
        routeMapIds: routeViaSavedTown ? [] : route.map(node => node.id),
        segmentIndex: 0,
        nextMapId: savedTownTeleport ? mapId : nextMapId,
        ...(routeViaSavedTown ? { waypointMapId: character.savedTownMapId, viaSavedTownWaypoint: true } : {}),
        segmentProgress: oldProgress,
        lastAccruedAt: active ? new Date(Math.max(now, active.endAt.getTime())).toISOString() : new Date(now).toISOString(),
        requestedAt: intentAt,
        generation,
        scheduleVersion: 0,
        fleeRequested: !!active && active.endAt.getTime() > now,
        waitingForBattle: !!active,
        // A destination change cannot reset a parallel FLEE retry stream or deadline.
        fleeAttemptIndex: active && oldIntent?.fleeRequested === true ? Math.max(0, Number(oldIntent.fleeAttemptIndex ?? 0)) : 0,
        ...(active && oldIntent?.fleeRequested === true && oldIntent.fleeNextAttemptAt ? { fleeNextAttemptAt: oldIntent.fleeNextAttemptAt } : {}),
        ...(active && active.endAt.getTime() > now && oldIntent?.fleeRequested === true ? { fleeBattleId: oldIntent.fleeBattleId ?? active.id } : (active && active.endAt.getTime() > now ? { fleeBattleId: active.id } : {})),
        ...(savedTownTeleport ? { teleportAfterBattle: !!active } : {}),
      };
      if (savedTownTeleport || routeViaSavedTown) {
        newIntent.lastDurationSeconds = FAST_TRAVEL_SECONDS;
        if (oldIntent?.kind === newIntent.kind && oldIntent.destinationMapId === mapId) {
          newIntent.segmentProgress = oldIntent.segmentProgress ?? 0;
          if (!active) newIntent.lastAccruedAt = oldIntent.lastAccruedAt ?? newIntent.lastAccruedAt;
        }
      }
      character.travelIntent = newIntent;
      character.pendingMapTransition = null; // Legacy deferred transitions may never override this intent.
      character.gatheringCycle = { ...(character.gatheringCycle ?? {}), lastUpdatedAt: new Date(now).toISOString() };
      character.lastSeenAt = new Date();
      await characterRepo.save(character);

      if (active) {
        const scheduled = this.nextTravelSchedule(characterId, newIntent);
        newIntent.scheduleVersion = scheduled.scheduleVersion;
        newIntent.scheduledJobId = scheduled.jobId;
        await characterRepo.save(character);
        return { mode: 'deferred', previousMapId, destinationMapId: mapId, character, cancelledBattleIds, previousJobId, activeBattleId: active.id, activeBattleEndAt: active.endAt.getTime(), scheduled };
      }
      return { mode: 'travel', previousMapId, destinationMapId: mapId, character, cancelledBattleIds, previousJobId };
      }));
    } catch (error) {
      if (error instanceof BadRequestException && error.message === TOWN_GUARD_HUNGER_MESSAGE &&
          beforeTravel?.status === 'town' && mapId !== beforeTravel.currentMapId) {
        await this.idleJournal.townGuardHungry(characterId, `town-guard-hungry:${Date.now()}`);
      }
      throw error;
    }

    if (result.previousJobId) await this.removeJob(String(result.previousJobId));
    if (result.cancelledBattleIds?.length) await this.battleService.removeBattleQueueJobs(result.cancelledBattleIds);
    if (result.mode === 'deferred' && result.scheduled) {
      if (result.activeBattleId && result.character.travelIntent?.fleeRequested) {
        const persistedRetryAt = Date.parse(String(result.character.travelIntent.fleeNextAttemptAt ?? ''));
        const firstEligibleDelay = Number.isFinite(persistedRetryAt) ? Math.max(0, persistedRetryAt - Date.now()) : 1000;
        await this.bullQueue.add('attempt-flee', { characterId, battleId: result.activeBattleId, generation: Number(result.character.travelIntent.generation) }, { jobId: `flee-${result.activeBattleId}-g${Number(result.character.travelIntent.generation)}-${Number(result.character.travelIntent.fleeAttemptIndex ?? 0)}-${Math.floor(Date.now()/1000)}`, delay: firstEligibleDelay, removeOnComplete: true, attempts: 5, backoff: { type: 'exponential', delay: 1000 } });
      }
      await this.enqueueTravelSchedule(characterId, result.character.travelIntent, Math.max(250, Number(result.activeBattleEndAt ?? Date.now()) - Date.now() + 250));
    } else if (result.mode === 'travel') {
      await this.advanceTravel(characterId, Number(result.character.travelIntent?.generation));
    } else if (result.mode === 'cancel') {
      if (result.character.status === 'grinding' && !result.character.travelIntent && !result.activeBattleEndAt) await this.battleService.queueBattles(characterId, 5);
      if (result.character.status === 'grinding') await this.scheduleStationaryActivity(characterId);
    }
    if (result.mode === 'travel' || result.mode === 'deferred' || result.mode === 'cancel') {
      // Travel invalidates any old pre-simulated encounters; publish the authoritative queue immediately.
      await this.battleService.publishQueueUpdated(characterId);
    }
    // Town scene: starting a trip leaves the town roster; cancelling one in town rejoins it.
    // null = before this call the character was not a visible town entry (it was travelling or about to).
    try { await this.townRoster.syncCharacter(characterId, null); }
    catch (error) { this.logger.warn(`Town roster sync failed after travel for ${characterId}: ${error instanceof Error ? error.message : String(error)}`); }
    const fresh = await this.characterRepo.findOne({ where: { id: characterId } });
    this.logger.debug(`Character ${characterId} ${result.mode === 'cancel' ? 'cancelled travel at' : 'requested travel to'} ${result.destinationMapId}`);
    return {
      deferred: result.mode === 'deferred',
      superseded: false,
      battleId: null,
      destinationMapId: result.destinationMapId,
      character: fresh ? this.mapCharacterState(fresh) : this.mapCharacterState(result.character),
    };
  }

  private mapCharacterState(character: Character): any {
    return {
      id: character.id, status: character.status, currentMapId: character.currentMapId,
      updatedAt: character.updatedAt, stateVersion: character.stateVersion,
      pendingMapTransition: character.pendingMapTransition ?? null, savedTownMapId: character.savedTownMapId ?? null,
      discoveredMapIds: character.discoveredMapIds ?? [TOWN_MAP_ID], lastGrindStance: character.lastGrindStance ?? 'hunting',
      travelIntent: character.travelIntent ?? null, gatheringLevel: Number(character.gatheringLevel ?? 1), gatheringXp: Math.max(0, Number(character.gatheringXp ?? 0)),
      gatheringCycle: character.gatheringCycle ?? { progress: 0, cycleIndex: 0, varianceSeconds: null, lastUpdatedAt: null },
      encounterCycle: character.encounterCycle ?? { cycleIndex: 0, nextAt: null },
      fleeAttemptIndex: Number(character.fleeAttemptIndex ?? 0), fleeNextAttemptAt: character.fleeNextAttemptAt ?? null,
    };
  }

  private nextTravelSchedule(characterId: string, intent: any): { scheduleVersion: number; jobId: string } {
    const scheduleVersion = Math.max(0, Number(intent.scheduleVersion ?? 0)) + 1;
    return { scheduleVersion, jobId: `travel-${characterId}-${Number(intent.generation ?? 0)}-${scheduleVersion}` };
  }

  private async enqueueTravelSchedule(characterId: string, intent: any, delayMs: number): Promise<void> {
    if (!intent) return;
    if (!intent.scheduledJobId) {
      this.logger.warn(`[travel-job] enqueue-skipped characterId=${characterId} reason=missing-scheduledJobId generation=${Number(intent.generation ?? 0)} scheduleVersion=${Number(intent.scheduleVersion ?? 0)}`);
      return;
    }
    const jobId = String(intent.scheduledJobId);
    const delay = Math.max(0, Math.ceil(delayMs));
    await this.bullQueue.add('advance-travel', {
      characterId, generation: Number(intent.generation), scheduleVersion: Number(intent.scheduleVersion),
    }, {
      jobId, delay,
      removeOnComplete: true, removeOnFail: false,
      attempts: 5, backoff: { type: 'exponential', delay: 1000 },
    });
    this.logger.log(`[travel-job] enqueued jobId=${jobId} characterId=${characterId} generation=${Number(intent.generation)} scheduleVersion=${Number(intent.scheduleVersion)} delayMs=${delay} destination=${String(intent.destinationMapId ?? '')} segmentIndex=${Number(intent.segmentIndex ?? 0)} nextMap=${String(intent.nextMapId ?? '')} progress=${Number(intent.segmentProgress ?? 0).toFixed(4)} waitingForBattle=${intent.waitingForBattle === true}`);
  }

  private async removeJob(jobId: string): Promise<void> {
    try {
      const job = await this.bullQueue.getJob(jobId);
      if (job && await job.getState() !== 'active') {
        await job.remove();
        this.logger.log(`[world-job] removed jobId=${jobId} name=${job.name}`);
      } else if (job) {
        this.logger.warn(`[world-job] removal-skipped-active jobId=${jobId} name=${job.name}`);
      }
    } catch (error) {
      this.logger.warn(`[world-job] remove-failed jobId=${jobId} error=${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Advance exactly one authoritative route segment. Bull jobs are hints; persisted intent and locks decide. */
  async advanceTravel(characterId: string, expectedGeneration?: number, expectedScheduleVersion?: number): Promise<void> {
    const party=this.battleService.partyCoordinator?.();
    if(party&&await party.member(characterId))return;
    this.logger.log(`[travel-job] advance-start characterId=${characterId} expectedGeneration=${expectedGeneration ?? 'any'} expectedScheduleVersion=${expectedScheduleVersion ?? 'any'}`);
    const result = await this.battleService.withCharacterQueueLock(characterId, async () => this.characterRepo.manager.transaction(async manager => {
      const characterRepo = manager.getRepository(Character);
      const queueRepo = manager.getRepository(BattleQueueEntry);
      const character = await characterRepo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character?.travelIntent) return { kind: 'stale' as const, reason: character ? 'missing-travel-intent' : 'character-missing', currentMapId: character?.currentMapId ?? null };
      const intent: any = character.travelIntent;
      if (expectedGeneration !== undefined && Number(intent.generation) !== expectedGeneration) return { kind: 'stale' as const, reason: 'generation-mismatch', currentGeneration: Number(intent.generation), currentScheduleVersion: Number(intent.scheduleVersion ?? 0), currentMapId: character.currentMapId, destinationMapId: intent.destinationMapId };
      if (expectedScheduleVersion !== undefined && Number(intent.scheduleVersion) !== expectedScheduleVersion) return { kind: 'stale' as const, reason: 'schedule-version-mismatch', currentGeneration: Number(intent.generation), currentScheduleVersion: Number(intent.scheduleVersion ?? 0), currentMapId: character.currentMapId, destinationMapId: intent.destinationMapId };
      const now = Date.now();
      const unresolved = await queueRepo.find({ where: { characterId, resolved: false }, order: { startAt: 'ASC', sequenceIndex: 'ASC' } });
      const startedBattle = startedBattlesOf(unresolved, now).active;
      if (startedBattle) {
        // Travel and encounters resume only after the immutable battle's full interval.
        const priorAccruedAt = Date.parse(String(intent.lastAccruedAt ?? ''));
        const encounterStartAt = startedBattle.startAt.getTime();
        const priorDuration = Number(intent.lastDurationSeconds);
        if (Number.isFinite(priorAccruedAt) && priorAccruedAt < encounterStartAt && Number.isFinite(priorDuration) && priorDuration > 0) {
          // Apply only the non-battle interval before the actual encounter start.
          const accrued = accrueTravelSegmentProgress(Number(intent.segmentProgress ?? 0), priorAccruedAt, encounterStartAt, priorDuration);
          intent.segmentProgress = accrued.progress;
        }
        intent.lastAccruedAt = new Date(startedBattle.endAt.getTime()).toISOString();
        intent.waitingForBattle = true;
        if (intent.pausedBattleId !== startedBattle.id) {
          intent.pausedBattleId = startedBattle.id;
          if (intent.fleeRequested === true) intent.fleeBattleId = startedBattle.id;
          const cycle: any = { cycleIndex: 0, nextAt: null, ...(character.encounterCycle ?? {}) };
      const population = Math.max(1, await this.mapPresenceService.countActiveGrinders(character.currentMapId));
          const delaySeconds = deterministicIntInclusive(`${character.id}:${character.currentMapId}:${cycle.cycleIndex}:search-delay`, 2, 6) + population;
          cycle.cycleIndex = Number(cycle.cycleIndex ?? 0) + 1;
          cycle.nextAt = new Date(startedBattle.endAt.getTime() + delaySeconds * 1000).toISOString();
          character.encounterCycle = cycle;
        }
        const scheduled = this.nextTravelSchedule(characterId, intent);
        intent.scheduleVersion = scheduled.scheduleVersion;
        intent.scheduledJobId = scheduled.jobId;
        character.travelIntent = intent;
        await characterRepo.save(character);
        return { kind: 'wait' as const, reason: 'started-battle', battleId: startedBattle.id, battleEndAt: startedBattle.endAt.toISOString(), currentMapId: character.currentMapId, intent: { ...intent }, delayMs: Math.max(500, startedBattle.endAt.getTime() - now + 250) };
      }

      if (intent.speedMutationPending === true) {
        // A speed/stat/equipment mutation is rebasing the stored fill rate. Do not
        // accrue under either rate until its post-mutation transaction clears the flag.
        const scheduled = this.nextTravelSchedule(characterId, intent);
        intent.scheduleVersion = scheduled.scheduleVersion;
        intent.scheduledJobId = scheduled.jobId;
        character.travelIntent = intent;
        await characterRepo.save(character);
        return { kind: 'wait' as const, reason: 'speed-mutation-pending', currentMapId: character.currentMapId, intent: { ...intent }, delayMs: 500 };
      }

      const previousMapId = character.currentMapId;
      const previouslyPausedBattleId = String(intent.pausedBattleId ?? intent.fleeBattleId ?? '');
      intent.waitingForBattle = false;
      intent.pausedBattleId = null;
      if (previouslyPausedBattleId && !unresolved.some(entry => entry.id === previouslyPausedBattleId)) {
        // Normal battle resolution won before FLEE. Do not let the old retry target
        // a future encounter; its own pre-combat roll establishes a new retry window.
        intent.fleeRequested = false;
        intent.fleeBattleId = null;
        intent.fleeNextAttemptAt = null;
        character.fleeNextAttemptAt = null;
      }

      if (intent.kind === 'saved-town-teleport' || intent.kind === 'saved-town-route-teleport') {
        const lastAccruedAt = Date.parse(String(intent.lastAccruedAt ?? ''));
        const start = Number.isFinite(lastAccruedAt) ? lastAccruedAt : now;
        const progress = accrueTravelSegmentProgress(Number(intent.segmentProgress ?? 0), start, now, FAST_TRAVEL_SECONDS);
        if (progress.progress < 1) {
          intent.segmentProgress = progress.progress;
          intent.lastAccruedAt = new Date(Math.max(start, now)).toISOString();
          intent.lastDurationSeconds = FAST_TRAVEL_SECONDS;
          const scheduled = this.nextTravelSchedule(characterId, intent);
          intent.scheduleVersion = scheduled.scheduleVersion;
          intent.scheduledJobId = scheduled.jobId;
          character.travelIntent = intent;
          await characterRepo.save(character);
          return { kind: 'wait' as const, reason: 'teleport-in-progress', currentMapId: previousMapId,
            intent: { ...intent }, delayMs: Math.ceil(Math.max(0, start - now) + (1 - progress.progress) * FAST_TRAVEL_SECONDS * 1000) };
        }
      }

      if (intent.kind === 'saved-town-route-teleport') {
        const waypointId = String(intent.waypointMapId ?? character.savedTownMapId ?? '');
        const waypoint = this.dataService.getMapById(waypointId);
        const target = this.dataService.getMapById(String(intent.destinationMapId ?? ''));
        const continuedRoute = target
          ? findCardinalRoute(this.dataService.getMaps(), waypointId, target.id)
          : [];
        if (!waypoint || waypoint.type !== 'town' || waypoint.id !== character.savedTownMapId ||
            !target || target.isClickable === false || !continuedRoute.length) {
          character.travelIntent = null;
          character.pendingMapTransition = null;
          character.status = this.dataService.getMapById(character.currentMapId)?.type === 'town' ? 'town' : 'grinding';
          await characterRepo.save(character);
          return { kind: 'cancelled' as const, previousMapId };
        }

        // This special intent has exactly one waypoint. Commit the teleport atomically,
        // then replace it with a normal route from the saved Town to the original target.
        character.currentMapId = waypoint.id;
        dismissServant(character);
        character.discoveredMapIds = Array.from(new Set([...(character.discoveredMapIds ?? [TOWN_MAP_ID]), waypoint.id]));
        character.pendingMapTransition = null;
        character.gatheringCycle = {
          ...(character.gatheringCycle ?? {}),
          progress: 0,
          cycleIndex: Number(character.gatheringCycle?.cycleIndex ?? 0) + 1,
          varianceSeconds: null,
          lastUpdatedAt: new Date(now).toISOString(),
        };
        character.encounterCycle = {
          ...(character.encounterCycle ?? {}),
          cycleIndex: Math.max(0, Number(character.encounterCycle?.cycleIndex ?? 0)) + 1,
          nextAt: null,
        };
        character.fleeNextAttemptAt = null;
        character.fleeAttemptIndex = 0;
        const continuedRouteIds = continuedRoute.map(node => node.id);
        const finished = waypoint.id === target.id || continuedRouteIds.length <= 1;
        intent.kind = 'route';
        intent.routeMapIds = continuedRouteIds;
        intent.segmentIndex = 0;
        intent.nextMapId = continuedRouteIds[1] ?? null;
        intent.segmentProgress = 0;
        intent.lastAccruedAt = new Date(now).toISOString();
        intent.lastDurationSeconds = null;
        intent.speedPaused = false;
        intent.waitingForBattle = false;
        intent.pausedBattleId = null;
        intent.fleeRequested = false;
        intent.fleeBattleId = null;
        intent.fleeNextAttemptAt = null;
        character.status = finished ? (waypoint.type === 'town' ? 'town' : 'grinding') : 'grinding';
        character.travelIntent = finished ? null : intent;
        character.lastSeenAt = new Date(now);
        const cancelledBattleIds = unresolved.map(entry => entry.id);
        if (cancelledBattleIds.length) queueDeleteLogger.log(`[queue-delete] route commit characterId=${characterId} deleted=${cancelledBattleIds.join(',')} startedAmongThem=${unresolved.filter(entry => entry.startAt.getTime() <= now).map(entry => entry.id).join(',') || '-'}`);
        if (cancelledBattleIds.length) await queueRepo.delete({ id: In(cancelledBattleIds), resolved: false });
        await characterRepo.save(character);
        return {
          kind: 'committed' as const,
          previousMapId,
          currentMapId: waypoint.id,
          finished,
          continue: !finished,
          status: character.status,
          intent: character.travelIntent,
          cancelledBattleIds,
        };
      }

      // World encounters are selected only after the current map's persisted search deadline.
      // The cycle/roll seed is independent from the combat simulation's RNG stream.
      const currentNode = this.dataService.getMapById(character.currentMapId);
      const encounterRouteIds = Array.isArray(intent.routeMapIds) ? intent.routeMapIds.map(String) : [];
      const encounterSegmentIndex = Math.max(0, Math.floor(Number(intent.segmentIndex ?? 0)));
      const encounterNextNode = this.dataService.getMapById(String(encounterRouteIds[encounterSegmentIndex + 1] ?? ''));
      const currentEdgeIsInstant = isInstantTownExitEdge(currentNode, encounterNextNode);
      if (intent.kind === 'route' && currentNode?.type === 'grind' && !currentEdgeIsInstant) {
        const cycle: any = { cycleIndex: 0, nextAt: null, ...(character.encounterCycle ?? {}) };
        let nextAt = Date.parse(String(cycle.nextAt ?? ''));
        if (!Number.isFinite(nextAt)) {
      const population = Math.max(1, await this.mapPresenceService.countActiveGrinders(character.currentMapId));
          const delay = deterministicIntInclusive(`${character.id}:${character.currentMapId}:${cycle.cycleIndex}:search-delay`, 2, 6) + population;
          const enteredAt = Date.parse(String(intent.lastAccruedAt ?? now));
          const searchBaseAt = Number.isFinite(enteredAt) ? Math.min(now, enteredAt) : now;
          nextAt = searchBaseAt + delay * 1000;
          cycle.nextAt = new Date(nextAt).toISOString();
          character.encounterCycle = cycle;
        }
        const lastAccruedAt = Date.parse(String(intent.lastAccruedAt ?? now));
        const lastDuration = Number(intent.lastDurationSeconds);
        const segmentProgress = Math.max(0, Math.min(1, Number(intent.segmentProgress ?? 0)));
        const expectedSegmentCompletionAt = Number.isFinite(lastAccruedAt) && Number.isFinite(lastDuration) && lastDuration > 0
          ? lastAccruedAt + (1 - segmentProgress) * lastDuration * 1000 : Number.POSITIVE_INFINITY;
        // If a late search deadline falls after the segment's historical arrival,
        // commit that arrival first rather than fighting on a map already left.
        if (Number.isFinite(nextAt) && nextAt <= now && !(Number.isFinite(expectedSegmentCompletionAt) && nextAt > expectedSegmentCompletionAt)) {
          const monsters = this.dataService.getMonstersInMap(character.currentMapId);
          if (monsters.length) {
            const encounterSeed = `${character.id}:${character.currentMapId}:${Number(cycle.cycleIndex ?? 0)}:world-encounter`;
            const monster: any = new Mulberry32(encounterSeed).weightedPick(monsters);
      const population = Math.max(1, await this.mapPresenceService.countActiveGrinders(character.currentMapId));
            const delay = deterministicIntInclusive(`${character.id}:${character.currentMapId}:${cycle.cycleIndex}:search-delay`, 2, 6) + population;
            const encounterAt = nextAt;
            cycle.cycleIndex = Number(cycle.cycleIndex ?? 0) + 1;
            cycle.nextAt = new Date(encounterAt + delay * 1000).toISOString();
            character.encounterCycle = cycle;
            const monsterDef = this.dataService.getMonsterById(monster.id);
            const mapEntry = this.dataService.getMapById(character.currentMapId)?.monsters?.find((row: any) => row.monsterId === monster.id);
            const raidMonsterId = rollRaidMonsterId(mapEntry?.raid?.candidates, `${encounterSeed}:raid`);
            const raidMonster = raidMonsterId ? this.dataService.getMonsterById(raidMonsterId) : null;
            const foes = [monsterDef, ...(raidMonster ? [raidMonster] : [])];
            let noticed: any = monsterDef;
            let avoid = !foes.some((foe: any) => foe?.isAggressive);
            if (!avoid) {
              const equipmentRows = await this.equipmentService.getEquipment(characterId);
              const gear = movementEquipment(equipmentRows, essenceDefinitions(this.dataService));
              // calculateWorldMoveSpeed already includes active status penalties; do not subtract them again.
              const worldSpeed = calculateWorldMoveSpeed(character, gear, character.activeTempBuffs ?? [], character.statusEffects ?? []);
              const dodge = rollPreCombatDodge(foes, worldSpeed, Number(character.luk ?? 5), `${character.id}:${character.currentMapId}:${cycle.cycleIndex - 1}:pre-combat-flee`);
              avoid = dodge.avoided;
              noticed = dodge.noticed;
            }
            if (avoid) {
              // Traveling performs its encounter roll here (not through queueBattles),
              // so enqueue the same delayed personal Journal event used by Gathering.
              // Keep the encounter boundary as the event timestamp even during offline catch-up.
              const journalEvent = {
                characterId,
                mapId: String(character.currentMapId),
                monsterId: String(noticed?.id ?? monster.id),
                monsterName: String(noticed?.name ?? monster.id),
                aggressive: noticed?.isAggressive === true,
                key: `travel-precombat:${character.currentMapId}:${Number(cycle.cycleIndex ?? 1) - 1}:${monster.id}`,
                occurredAt: new Date(nextAt).toISOString(),
                activityKind: 'travel' as const,
              };
              const scheduled = this.nextTravelSchedule(characterId, intent);
              intent.scheduleVersion = scheduled.scheduleVersion;
              intent.scheduledJobId = scheduled.jobId;
              character.travelIntent = intent;
              await characterRepo.save(character);
              return { kind: 'avoided' as const, currentMapId: character.currentMapId, intent: { ...intent }, journalEvent, delayMs: 0 };
            }
            if (!avoid) {
              // Preserve the movement accumulated up to the persisted encounter
              // boundary, not up to the time this delayed/recovered job happened
              // to run. From this boundary onward, travel is frozen until the
              // newly queued battle resolves or FLEE succeeds.
              const encounterLastAtRaw = Date.parse(String(intent.lastAccruedAt ?? now));
              const encounterLastAt = Number.isFinite(encounterLastAtRaw) ? encounterLastAtRaw : now;
              const beforeEncounter = accrueTravelSegmentProgress(
                segmentProgress, encounterLastAt, nextAt, lastDuration,
              );
              intent.segmentProgress = Math.max(0, Math.min(0.999999, beforeEncounter.progress));
              intent.lastAccruedAt = new Date(nextAt).toISOString();
              intent.waitingForBattle = true;
              intent.fleeRequested = true;
              intent.fleeAttemptIndex = 1; // the failed pre-combat roll is attempt zero
              intent.fleeBattleId = null; // BattleQueueService assigns the concrete ID after this transaction.
              character.fleeAttemptIndex = Math.max(Number(character.fleeAttemptIndex ?? 0), 1);
              character.fleeNextAttemptAt = new Date(now + 10_000);
              intent.fleeNextAttemptAt = character.fleeNextAttemptAt.toISOString();
              character.travelIntent = intent;
              await characterRepo.save(character);
              return { kind: 'encounter' as const, previousMapId, currentMapId: character.currentMapId, monsterId: String(monster.id), raidMonsterId, intent: { ...intent } };
            }
          }
        }
      }

      if (intent.kind === 'saved-town-teleport') {
        const destination = this.dataService.getMapById(String(intent.destinationMapId));
        if (!destination || destination.type !== 'town' || destination.id !== character.savedTownMapId) {
          character.travelIntent = null; character.pendingMapTransition = null; await characterRepo.save(character);
          return { kind: 'cancelled' as const, previousMapId };
        }
        character.currentMapId = destination.id;
        character.discoveredMapIds = Array.from(new Set([...(character.discoveredMapIds ?? [TOWN_MAP_ID]), destination.id]));
        character.status = 'town'; character.travelIntent = null; character.pendingMapTransition = null;
        dismissServant(character);
        character.encounterCycle = { ...(character.encounterCycle ?? {}), cycleIndex: Math.max(0, Number(character.encounterCycle?.cycleIndex ?? 0)) + 1, nextAt: null };
        character.gatheringCycle = { ...(character.gatheringCycle ?? {}), progress: 0, cycleIndex: Number(character.gatheringCycle?.cycleIndex ?? 0) + 1, varianceSeconds: null, lastUpdatedAt: new Date(now).toISOString() };
        character.lastSeenAt = new Date(now);
        await characterRepo.save(character);
        const futureRows = unresolved.map(entry => entry.id);
        if (futureRows.length) await queueRepo.delete({ id: In(futureRows), resolved: false });
        return { kind: 'committed' as const, previousMapId, currentMapId: destination.id, finished: true, cancelledBattleIds: futureRows, status: character.status };
      }

      let routeIds: string[] = Array.isArray(intent.routeMapIds) ? intent.routeMapIds.map(String) : [];
      if (!routeIds.length || routeIds[Number(intent.segmentIndex ?? 0)] !== character.currentMapId || intent.kind === 'legacy-transition') {
        const route = findCardinalRoute(this.dataService.getMaps(), character.currentMapId, String(intent.destinationMapId));
        if (!route.length) {
          character.travelIntent = null; character.pendingMapTransition = null; await characterRepo.save(character);
          return { kind: 'cancelled' as const, previousMapId };
        }
        routeIds = route.map(node => node.id); intent.kind = 'route'; intent.segmentIndex = 0; intent.segmentProgress = 0;
      }
      const segmentIndex = Math.max(0, Math.floor(Number(intent.segmentIndex ?? 0)));
      const nextMapId = routeIds[segmentIndex + 1];
      if (!nextMapId || character.currentMapId === intent.destinationMapId) {
        character.travelIntent = null; character.pendingMapTransition = null; character.status = this.dataService.getMapById(character.currentMapId)?.type === 'town' ? 'town' : 'grinding';
        await characterRepo.save(character);
        return { kind: 'finished' as const, previousMapId, currentMapId: character.currentMapId, status: character.status };
      }
      const source = this.dataService.getMapById(character.currentMapId);
      const destination = this.dataService.getMapById(nextMapId);
      if (!source || !destination || destination.isClickable === false) {
        character.travelIntent = null; character.pendingMapTransition = null; await characterRepo.save(character);
        return { kind: 'cancelled' as const, previousMapId };
      }

      if (isInstantTownExitEdge(source, destination)) {
        character.currentMapId = destination.id;
        if (destination.type === 'town') dismissServant(character);
        character.discoveredMapIds = Array.from(new Set([...(character.discoveredMapIds ?? [TOWN_MAP_ID]), destination.id]));
        const finished = destination.id === intent.destinationMapId;
        character.status = destination.type === 'town' && finished ? 'town' : 'grinding';
        intent.routeMapIds = routeIds; intent.segmentIndex = segmentIndex + 1; intent.nextMapId = routeIds[segmentIndex + 2] ?? null;
        intent.segmentProgress = 0;
        // Instant edges have no elapsed travel time; preserve the prior historical boundary.
        intent.lastAccruedAt = String(intent.lastAccruedAt ?? new Date(now).toISOString());
        const followingNode = this.dataService.getMapById(String(routeIds[segmentIndex + 2] ?? ''));
        if (followingNode && !isInstantTownExitEdge(destination, followingNode)) {
          const equipmentRows = await this.equipmentService.getEquipment(characterId);
          const gear = movementEquipment(equipmentRows, essenceDefinitions(this.dataService));
          const nextSpeed = calculateWorldMoveSpeed(character, gear, character.activeTempBuffs ?? [], character.statusEffects ?? []);
          intent.lastDurationSeconds = nextSpeed > 0
            ? calculateTravelDurationSeconds(nextSpeed, Number(destination.mapLength ?? (destination.type === 'town' ? 0 : 25))) : null;
          intent.speedPaused = nextSpeed <= 0;
        } else { intent.lastDurationSeconds = null; intent.speedPaused = false; }
        character.gatheringCycle = { ...(character.gatheringCycle ?? {}), progress: 0, cycleIndex: Number(character.gatheringCycle?.cycleIndex ?? 0) + 1, varianceSeconds: null, lastUpdatedAt: new Date(now).toISOString() };
        character.encounterCycle = { ...(character.encounterCycle ?? {}), cycleIndex: Math.max(0, Number(character.encounterCycle?.cycleIndex ?? 0)) + 1, nextAt: null };
        if (finished) { character.travelIntent = null; character.pendingMapTransition = null; }
        else character.travelIntent = intent;
        character.lastSeenAt = new Date(now);
        await characterRepo.save(character);
        return { kind: 'committed' as const, previousMapId, currentMapId: destination.id, finished, continue: !finished, status: character.status, intent: character.travelIntent };
      }

      const equipmentRows = await this.equipmentService.getEquipment(characterId);
      const gear = movementEquipment(equipmentRows, essenceDefinitions(this.dataService));
      const speed = calculateWorldMoveSpeed(character, gear, character.activeTempBuffs ?? [], character.statusEffects ?? []);
      const durationSeconds = calculateTravelDurationSeconds(speed, Number(source.mapLength ?? (source.type === 'town' ? 0 : 25)));
      const lastAtRaw = Date.parse(String(intent.lastAccruedAt ?? now));
      const lastAt = Number.isFinite(lastAtRaw) ? lastAtRaw : now;
      const progress = Math.max(0, Math.min(1, Number(intent.segmentProgress ?? 0)));
      const previousDuration = Number(intent.lastDurationSeconds ?? durationSeconds);
      const accrual = accrueTravelSegmentProgress(progress, lastAt, now, previousDuration);
      intent.lastDurationSeconds = Number.isFinite(durationSeconds) ? durationSeconds : null;
      intent.speedPaused = speed <= 0;
      intent.routeMapIds = routeIds; intent.segmentIndex = segmentIndex; intent.nextMapId = nextMapId;
      if (accrual.completed) {
        character.currentMapId = destination.id;
        // Passing through is arriving too.
        if (destination.type === 'town') dismissServant(character);
        character.discoveredMapIds = Array.from(new Set([...(character.discoveredMapIds ?? [TOWN_MAP_ID]), destination.id]));
        intent.segmentIndex = segmentIndex + 1; intent.nextMapId = routeIds[segmentIndex + 2] ?? null;
        intent.segmentProgress = 0;
        const segmentCompletedAt = accrual.completedAt ?? now;
        intent.lastAccruedAt = new Date(segmentCompletedAt).toISOString();
        const followingNode = this.dataService.getMapById(String(routeIds[segmentIndex + 2] ?? ''));
        if (followingNode && !isInstantTownExitEdge(destination, followingNode)) {
          const followingEquipment = await this.equipmentService.getEquipment(characterId);
          const followingGear = movementEquipment(followingEquipment, essenceDefinitions(this.dataService));
          const followingSpeed = calculateWorldMoveSpeed(character, followingGear, character.activeTempBuffs ?? [], character.statusEffects ?? []);
          intent.lastDurationSeconds = followingSpeed > 0
            ? calculateTravelDurationSeconds(followingSpeed, Number(destination.mapLength ?? (destination.type === 'town' ? 0 : 25))) : null;
          intent.speedPaused = followingSpeed <= 0;
        } else { intent.lastDurationSeconds = null; intent.speedPaused = false; }
        character.gatheringCycle = { ...(character.gatheringCycle ?? {}), progress: 0, cycleIndex: Number(character.gatheringCycle?.cycleIndex ?? 0) + 1, varianceSeconds: null, lastUpdatedAt: new Date(now).toISOString() };
        character.encounterCycle = { ...(character.encounterCycle ?? {}), cycleIndex: Math.max(0, Number(character.encounterCycle?.cycleIndex ?? 0)) + 1, nextAt: null };
        const finished = destination.id === intent.destinationMapId || !intent.nextMapId;
        character.status = destination.type === 'town' && finished ? 'town' : 'grinding';
        character.travelIntent = finished ? null : intent;
        character.pendingMapTransition = null; character.lastSeenAt = new Date(now);
        await characterRepo.save(character);
        return { kind: 'committed' as const, previousMapId, currentMapId: destination.id, finished, continue: !finished, status: character.status, intent: character.travelIntent };
      }
      intent.segmentProgress = accrual.progress; intent.lastAccruedAt = new Date(now).toISOString();
      const scheduled = this.nextTravelSchedule(characterId, intent);
      intent.scheduleVersion = scheduled.scheduleVersion; intent.scheduledJobId = scheduled.jobId;
      character.travelIntent = intent;
      await characterRepo.save(character);
      const delayMs = 1000;
      return { kind: 'wait' as const, currentMapId: character.currentMapId, reason: 'segment-in-progress', intent: { ...intent }, delayMs };
    }));

    const trace: any = result;
    const traceIntent: any = trace.intent;
    const traceFields = `characterId=${characterId} kind=${trace.kind} reason=${String(trace.reason ?? 'none')} generation=${Number(traceIntent?.generation ?? trace.currentGeneration ?? expectedGeneration ?? 0)} scheduleVersion=${Number(traceIntent?.scheduleVersion ?? trace.currentScheduleVersion ?? expectedScheduleVersion ?? 0)} currentMap=${String(trace.currentMapId ?? traceIntent?.currentMapId ?? '')} destination=${String(traceIntent?.destinationMapId ?? trace.destinationMapId ?? '')} nextMap=${String(traceIntent?.nextMapId ?? '')} segmentIndex=${Number(traceIntent?.segmentIndex ?? 0)} progress=${Number(traceIntent?.segmentProgress ?? 0).toFixed(4)} battleId=${String(trace.battleId ?? '')} battleEndAt=${String(trace.battleEndAt ?? '')} delayMs=${Number(trace.delayMs ?? 0)}`;
    if (result.kind === 'stale') {
      this.logger.warn(`[travel-job] advance-stale ${traceFields}`);
      return;
    }
    if (result.kind === 'wait' && trace.battleEndAt && Date.parse(String(trace.battleEndAt)) <= Date.now()) {
      this.logger.warn(`[travel-job] waiting-on-expired-battle ${traceFields} hint=unresolved battle row remains after its endAt`);
    } else {
      this.logger.log(`[travel-job] advance-result ${traceFields}`);
    }
    if (result.kind === 'encounter') {
      this.logger.log(`[travel-job] encounter-triggered characterId=${characterId} monsterId=${result.monsterId} generation=${Number(result.intent.generation ?? 0)} map=${String(result.previousMapId ?? '')}`);
      const battle = await this.battleService.queueTravelEncounter(characterId, result.monsterId, result.raidMonsterId);
      if (battle) {
        this.logger.log(`[travel-job] encounter-battle-queued characterId=${characterId} battleId=${battle.id} startAt=${battle.startAt.toISOString()} endAt=${battle.endAt.toISOString()} generation=${Number(result.intent.generation ?? 0)}`);
        // The failed pre-combat roll counts as attempt zero. The route resumes only after
        // battle resolution unless the independent retry succeeds and cancels this entry.
        const fresh = await this.characterRepo.findOne({ where: { id: characterId } });
        const intent: any = fresh?.travelIntent;
        if (intent) {
          intent.lastAccruedAt = battle.endAt.toISOString();
          intent.waitingForBattle = true;
          intent.fleeBattleId = battle.id;
          const scheduled = this.nextTravelSchedule(characterId, intent);
          intent.scheduleVersion = scheduled.scheduleVersion; intent.scheduledJobId = scheduled.jobId;
          const cycle: any = { cycleIndex: 0, nextAt: null, ...(fresh?.encounterCycle ?? {}) };
          const population = Math.max(1, await this.mapPresenceService.countActiveGrinders(String(fresh?.currentMapId ?? '')));
          const nextSearchSeconds = deterministicIntInclusive(`${characterId}:${fresh?.currentMapId}:${cycle.cycleIndex}:search-delay`, 2, 6) + population;
          cycle.cycleIndex = Number(cycle.cycleIndex ?? 0) + 1;
          cycle.nextAt = new Date(battle.endAt.getTime() + nextSearchSeconds * 1000).toISOString();
          await this.characterRepo.update({ id: characterId }, { travelIntent: intent, encounterCycle: cycle });
          await this.enqueueTravelSchedule(characterId, intent, Math.max(500, battle.endAt.getTime() - Date.now() + 250));
          await this.bullQueue.add('attempt-flee', { characterId, battleId: battle.id, generation: Number(intent.generation) }, { jobId: `flee-${battle.id}-g${Number(intent.generation)}-1-${Math.floor(Date.now()/1000)}`, delay: Math.max(0, Number(fresh?.fleeNextAttemptAt ? new Date(fresh.fleeNextAttemptAt).getTime() - Date.now() : 10_000)), removeOnComplete: true, attempts: 5, backoff: { type: 'exponential', delay: 1000 } });
          // queueTravelEncounter published before waitingForBattle was persisted; resend the paused route.
          await this.publishTravelSnapshot(characterId);
        }
      } else {
        await this.advanceTravel(characterId, Number(result.intent.generation));
      }
      return;
    }
    if (result.kind === 'avoided') {
      const event = result.journalEvent;
      const safeKey = event.key.replace(/[^a-zA-Z0-9_-]/g, '-');
      const dueAt = Date.parse(event.occurredAt);
      await this.bullQueue.add('idle-journal-precombat', event, {
        jobId: `journal-precombat-${characterId}-${safeKey}`,
        delay: Math.max(0, dueAt - Date.now()),
        removeOnComplete: true,
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
      });
      await this.enqueueTravelSchedule(characterId, result.intent, result.delayMs);
      return;
    }
    if (result.kind === 'wait') { await this.enqueueTravelSchedule(characterId, result.intent, result.delayMs); return; }
    if ('cancelledBattleIds' in result && result.cancelledBattleIds?.length) await this.battleService.removeBattleQueueJobs(result.cancelledBattleIds);
    const mapChanged = 'previousMapId' in result && !!result.previousMapId && !!result.currentMapId && result.previousMapId !== result.currentMapId;
    if (mapChanged) {
      try { await this.mapPresenceService.syncCharacter(characterId, result.previousMapId); }
      catch (error) { this.logger.warn(`Map presence sync failed during travel for ${characterId}: ${error instanceof Error ? error.message : String(error)}`); }
    } else if (result.kind === 'finished' || result.kind === 'cancelled' || (result.kind === 'committed' && !result.continue)) {
      // A trip that ends on the map it started from (the saved-town teleport asked inside that town):
      // starting it left the town roster, and no map presence sync will bring the character back.
      try { await this.townRoster.syncCharacter(characterId, null); }
      catch (error) { this.logger.warn(`Town roster sync failed after travel for ${characterId}: ${error instanceof Error ? error.message : String(error)}`); }
    }
    if (result.kind === 'committed' && result.continue && result.intent) {
      await this.publishTravelSnapshot(characterId);
      await this.advanceTravel(characterId, Number(result.intent.generation));
      return;
    }
    if (result.kind === 'committed' && result.finished && result.status === 'grinding') await this.scheduleStationaryActivity(characterId);
    if ((result.kind === 'finished' || (result.kind === 'committed' && result.finished)) && result.status === 'grinding') {
      await this.battleService.queueBattles(characterId, 5);
      await this.scheduleStationaryActivity(characterId);
    }
    if (result.kind === 'committed' || result.kind === 'finished' || result.kind === 'cancelled') await this.publishTravelSnapshot(characterId);
  }

  /**
   * Push the authoritative Character (battle:queueUpdated with characterAfter) after a travel
   * state change the client cannot extrapolate: segment commit, arrival, cancel, encounter pause.
   * The client used to learn these by polling GET /characters every second, which tripped the
   * per-route throttler and locked it out for a full minute. In-progress ticks are not pushed:
   * the client extrapolates progress from lastAccruedAt/lastDurationSeconds. Best effort: the
   * step is already committed, so a failure must not throw into Bull and retry it.
   */
  private async publishTravelSnapshot(characterId: string): Promise<void> {
    try { await this.battleService.publishQueueUpdated(characterId); }
    catch (error) { this.logger.warn(`[travel-job] travel snapshot publication failed characterId=${characterId} error=${error instanceof Error ? error.message : String(error)}`); }
  }

  /** Restart durable travel/Gathering work when Redis jobs were lost or legacy transitions were migrated. */
  async recoverPendingActivities(): Promise<{ travel: number; gathering: number; flee: number }> {
    const characters = await this.characterRepo.find({ select: ['id', 'status', 'currentMapId', 'travelIntent', 'gatheringCycle', 'fleeNextAttemptAt', 'fleeAttemptIndex'] });
    let travel = 0, gathering = 0, flee = 0;
    for (const character of characters) {
      const intent: any = character.travelIntent;
      if (intent) {
        const jobId = String(intent.scheduledJobId ?? '');
        const currentJob = jobId ? await this.bullQueue.getJob(jobId).catch(() => null) : null;
        const currentState = currentJob ? await currentJob.getState().catch(() => 'missing') : 'missing';
        if (!currentJob || !['waiting', 'delayed', 'active', 'paused'].includes(String(currentState))) {
          this.logger.warn(`[activity-recovery] travel-job-rearm characterId=${character.id} jobId=${jobId || 'missing'} state=${String(currentState)} generation=${Number(intent.generation ?? 0)} scheduleVersion=${Number(intent.scheduleVersion ?? 0)} currentMap=${String(character.currentMapId ?? '')} destination=${String(intent.destinationMapId ?? '')}`);
          if (currentJob && currentState === 'failed') await currentJob.remove().catch(() => undefined);
          try { await this.advanceTravel(character.id, Number(intent.generation)); travel += 1; }
          catch (error) { this.logger.warn(`Travel recovery failed for ${character.id}: ${error instanceof Error ? error.message : String(error)}`); }
        }
        if (intent.fleeRequested === true) {
          const active = await this.characterRepo.manager.getRepository(BattleQueueEntry).find({ where: { characterId: character.id, resolved: false }, order: { startAt: 'ASC' } });
          const now = Date.now();
          const battle = active.find(entry => entry.startAt.getTime() <= now && entry.endAt.getTime() > now);
          if (battle) {
            const jobs = await this.bullQueue.getJobs(['waiting', 'delayed', 'active', 'paused']).catch(() => [] as any[]);
            const existing = jobs.some(job => job.name === 'attempt-flee' && job.data?.characterId === character.id && job.data?.battleId === battle.id && Number(job.data?.generation) === Number(intent.generation));
            if (!existing) {
              const due = character.fleeNextAttemptAt ? new Date(character.fleeNextAttemptAt).getTime() : now + 1000;
              const dueAt = Math.max(now, Number.isFinite(due) ? due : now + 1000);
              await this.bullQueue.add('attempt-flee', { characterId: character.id, battleId: battle.id, generation: Number(intent.generation) }, {
                jobId: `flee-recovery-${battle.id}-g${Number(intent.generation)}-${Math.floor(dueAt/1000)}`,
                delay: Math.max(0, dueAt-now), removeOnComplete: true, attempts: 5, backoff: { type: 'exponential', delay: 1000 },
              });
              flee += 1;
            }
          }
        }
      } else if (character.status === 'grinding' && this.dataService.getMapById(character.currentMapId)?.type === 'grind') {
        const cycle: any = character.gatheringCycle ?? {};
        const jobId = String(cycle.scheduledJobId ?? '');
        const job = jobId ? await this.bullQueue.getJob(jobId).catch(() => null) : null;
        const state = job ? await job.getState().catch(() => 'missing') : 'missing';
        if (!job || !['waiting', 'delayed', 'active', 'paused'].includes(String(state))) {
          this.logger.warn(`[activity-recovery] gathering-job-rearm characterId=${character.id} jobId=${jobId || 'missing'} state=${String(state)} cycleIndex=${Number(cycle.cycleIndex ?? 0)} currentMap=${String(character.currentMapId ?? '')}`);
          if (job && state === 'failed') await job.remove().catch(() => undefined);
          try { await this.scheduleStationaryActivity(character.id, 1000); gathering += 1; }
          catch (error) { this.logger.warn(`Gathering recovery failed for ${character.id}: ${error instanceof Error ? error.message : String(error)}`); }
        }
      }
    }
    return { travel, gathering, flee };
  }

  async resumeTravel(characterId: string): Promise<void> {
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (character?.travelIntent) await this.advanceTravel(characterId, Number(character.travelIntent.generation));
  }

  async setStance(characterId: string, stance: 'hunting' | 'gathering'): Promise<any> {
    const party=this.battleService.partyCoordinator?.();
    if(party&&await party.member(characterId)){await party.setStance(characterId,stance);return this.mapCharacterState((await this.characterRepo.findOneBy({id:characterId}))!);}
    if (!['hunting', 'gathering'].includes(stance)) throw new BadRequestException('Invalid stationary stance');
    const result = await this.battleService.withCharacterQueueLock(characterId, async () => this.characterRepo.manager.transaction(async manager => {
      const repo = manager.getRepository(Character); const queueRepo = manager.getRepository(BattleQueueEntry);
      const character = await repo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const oldIntent = character.travelIntent; const previousJobId = oldIntent?.scheduledJobId;
      const stanceChanged = character.lastGrindStance !== stance;
      character.lastGrindStance = stance; character.travelIntent = null; character.pendingMapTransition = null; character.fleeNextAttemptAt = null; character.fleeAttemptIndex = 0;
      const pauseAt = new Date();
      if (oldIntent) character.gatheringCycle = { ...(character.gatheringCycle ?? {}), lastUpdatedAt: pauseAt.toISOString() };
      const map = this.dataService.getMapById(character.currentMapId);
      character.status = map?.type === 'town' ? 'town' : 'grinding';
      const unresolved = await queueRepo.find({ where: { characterId, resolved: false }, order: { startAt: 'ASC' } });
      const now = Date.now(); const { started, active } = startedBattlesOf(unresolved, now);
      const cancelledBattleIds = unresolved.filter(entry => !started.includes(entry)).map(entry => entry.id);
      if (cancelledBattleIds.length) queueDeleteLogger.log(`[queue-delete] stance change characterId=${characterId} deleted=${cancelledBattleIds.join(',')} kept=${started.map(entry => entry.id).join(',') || '-'}`);
      if (cancelledBattleIds.length) await queueRepo.delete({ id: In(cancelledBattleIds), resolved: false });
      // Gathering can project many avoided candidates before its next actual fight.
      // Reusing that reservation makes Hunting wait minutes despite rebuilding its queue.
      // Same-stance clicks and started battles retain their immutable search identity.
      if (stanceChanged && !active) await this.battleService.cancelPendingEncounterSearch(characterId, manager);
      await repo.save(character);
      return { character, previousJobId, cancelledBattleIds, hasActiveBattle: !!active };
    }));
    if (result.previousJobId) await this.removeJob(String(result.previousJobId));
    if (result.cancelledBattleIds.length) await this.battleService.removeBattleQueueJobs(result.cancelledBattleIds);
    if (!result.hasActiveBattle && result.character.status === 'grinding') await this.battleService.queueBattles(characterId, 5);
    else await this.battleService.publishQueueUpdated(characterId);
    if (result.character.status === 'grinding') await this.scheduleStationaryActivity(characterId);
    const fresh = await this.characterRepo.findOne({ where: { id: characterId } });
    return fresh ? this.mapCharacterState(fresh) : this.mapCharacterState(result.character);
  }

  private async scheduleStationaryActivity(characterId: string, delayMs = 10_000): Promise<void> {
    await this.battleService.withCharacterQueueLock(characterId, async () => {
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character || character.status !== 'grinding' || character.travelIntent || this.dataService.getMapById(character.currentMapId)?.type !== 'grind') return;
    const cycle: any = character.gatheringCycle ?? { progress: 0, cycleIndex: 0, varianceSeconds: null, lastUpdatedAt: new Date().toISOString() };
    const jobId = `activity-${characterId}-${Number(cycle.cycleIndex ?? 0)}-${Math.floor(Date.now()/1000)}`;
    cycle.scheduledJobId = jobId;
    character.gatheringCycle = cycle;
    await this.characterRepo.update({ id: characterId }, { gatheringCycle: cycle });
    const delay = Math.max(0, Math.ceil(delayMs));
    await this.bullQueue.add('advance-stationary-activity', { characterId, cycleIndex: Number(cycle.cycleIndex ?? 0) }, { jobId, delay, removeOnComplete: true, attempts: 5, backoff: { type: 'exponential', delay: 1000 } });
    this.logger.log(`[gathering-job] enqueued jobId=${jobId} characterId=${characterId} cycleIndex=${Number(cycle.cycleIndex ?? 0)} map=${String(character.currentMapId)} delayMs=${delay}`);
    });
  }

  /** Accrue collection using persisted non-battle time, excluding every overlapping battle interval. */
  async advanceStationaryActivity(characterId: string, expectedCycleIndex?: number): Promise<void> {
    const result = await this.battleService.withCharacterQueueLock(characterId, async () => this.characterRepo.manager.transaction(async manager => {
      const repo = manager.getRepository(Character); const queueRepo = manager.getRepository(BattleQueueEntry);
      const character = await repo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) return { kind: 'stale' as const, reason: 'character-missing' };
      const currentMapType = this.dataService.getMapById(character.currentMapId)?.type;
      if (character.status !== 'grinding' || character.travelIntent || currentMapType !== 'grind') return { kind: 'stale' as const, reason: 'character-not-gathering', status: character.status, mapId: character.currentMapId, mapType: currentMapType, hasTravelIntent: !!character.travelIntent, cycleIndex: Number(character.gatheringCycle?.cycleIndex ?? 0) };
      const cycle: any = { progress: 0, cycleIndex: 0, varianceSeconds: null, lastUpdatedAt: new Date().toISOString(), ...(character.gatheringCycle ?? {}) };
      if (expectedCycleIndex !== undefined && Number(cycle.cycleIndex) !== expectedCycleIndex) return { kind: 'stale' as const, reason: 'cycle-index-mismatch', expectedCycleIndex, cycleIndex: Number(cycle.cycleIndex), mapId: character.currentMapId };
      const now = Date.now();
      const lastAtRaw = Date.parse(String(cycle.lastUpdatedAt ?? now));
      const startAt = Number.isFinite(lastAtRaw) ? Math.min(now, lastAtRaw) : now;
      const fights = await queueRepo.createQueryBuilder('battle')
        .where('battle."characterId" = :characterId', { characterId })
        .andWhere('battle."startAt" < :now AND battle."endAt" > :startAt', { now: new Date(now), startAt: new Date(startAt) })
        .orderBy('battle."startAt"', 'ASC').getMany();
      const sharedFights=await manager.query(`SELECT b."startAt",b."endAt",b.state FROM shared_battles b JOIN shared_battle_participants p ON p."battleId"=b.id WHERE p."characterId"=$1 AND b."endAt">$2 AND b."startAt"<$3`,[characterId,new Date(startAt),new Date(now)]);
      fights.push(...sharedFights as any[]);fights.sort((a,b)=>a.startAt.getTime()-b.startAt.getTime());
      const population = Math.max(1, await this.mapPresenceService.countActiveGrinders(character.currentMapId));
      const map = this.dataService.getMapById(character.currentMapId);
      const variance = cycle.varianceSeconds === null || cycle.varianceSeconds === undefined
        ? deterministicIntInclusive(`${character.id}:${character.currentMapId}:${cycle.cycleIndex}:gathering`, 0, 5)
        : Math.max(0, Math.min(5, Number(cycle.varianceSeconds)));
      cycle.varianceSeconds = variance;
      let cursor = startAt;
      let availableSeconds = 0;
      for (const battle of fights) {
        const from = Math.max(cursor, battle.startAt.getTime());
        // Successful FLEE truncates the actual occupied combat interval. Its immutable
        // scheduled endAt remains untouched for audit/replay and must not suppress
        // Gathering for the rest of a battle that was already cancelled.
        const cancelledAt = battle.cancellationReason === 'flee' && battle.cancelledAt
          ? battle.cancelledAt.getTime() : Number.POSITIVE_INFINITY;
        const effectiveBattleEndAt = Math.min(battle.endAt.getTime(), cancelledAt);
        const to = Math.min(now, effectiveBattleEndAt);
        if (from > cursor) availableSeconds += Math.max(0, from - cursor) / 1000;
        cursor = Math.max(cursor, to);
      }
      if (cursor < now) availableSeconds += (now - cursor) / 1000;
      let progress = Math.max(0, Math.min(0.999999999, Number(cycle.progress ?? 0)));
      let granted = 0;
      const grantedJournalRows: Array<{ itemId: string; cycleIndex: number }> = [];
      const initialCycleIndex = Math.max(0, Number(cycle.cycleIndex ?? 0));
      let cycleIndex = initialCycleIndex;
      let remainingSeconds = availableSeconds;
      // Catch up in timestamp order. If a cycle's inventory grant cannot fit, that material is simply skipped.
      while (remainingSeconds > 0) {
        const duration = calculateGatheringDurationSeconds(Number(map.mapLength ?? 25), population, Number(character.gatheringLevel ?? 1), `${character.id}:${character.currentMapId}:${cycleIndex}:gathering`);
        const requiredSeconds = Math.max(0, (1 - progress) * duration);
        if (remainingSeconds + 1e-9 < requiredSeconds) { progress += remainingSeconds / duration; remainingSeconds = 0; break; }
        remainingSeconds -= requiredSeconds;
        // Independent data-driven quest bonus rolls run for this persisted cycle and share
        // the same transaction without changing the ordinary Gathering selection/output.
        await this.questService.applyGatheringBonuses(manager, character, String(character.currentMapId), cycleIndex);
        if (Array.isArray(map.gatheringPool) && map.gatheringPool.length) {
          const roll = deterministicIntInclusive(secretSeed('gathering', `${character.id}:${character.currentMapId}:${cycleIndex}:material`), 1, 100);
          let total = 0; let selected: any = null;
          for (const entry of map.gatheringPool) { total += Number(entry.weight); if (roll <= total) { selected = entry; break; } }
          if (selected && await this.inventoryService.canFitInventoryDrop(characterId, String(selected.itemId), 1, manager)) {
            await this.inventoryService.addItem(characterId, String(selected.itemId), 1, 'inventory', undefined, manager);
            if (!(character.knownItemIds ?? []).includes(String(selected.itemId))) character.knownItemIds = [...(character.knownItemIds ?? []), String(selected.itemId)];
            // XP belongs to an actual inventory award, not merely a completed timer.
            // This is inside the same transaction as the item insert so failed grants
            // cannot advance progression. A level-up affects the following catch-up cycle.
            character.gatheringXp = Math.max(0, Number(character.gatheringXp ?? 0)) + 30;
            character.gatheringLevel = gatheringLevelForXp(character.gatheringXp);
            grantedJournalRows.push({ itemId: String(selected.itemId), cycleIndex });
            granted += 1;
          }
        }
        cycleIndex += 1; progress = 0; cycle.varianceSeconds = null;
        // Avoid unbounded catch-up if a malformed persisted timestamp spans many years.
        if (cycleIndex > Number(cycle.cycleIndex ?? 0) + 1000) { remainingSeconds = 0; }
      }
      cycle.progress = progress;
      cycle.cycleIndex = cycleIndex;
      cycle.lastUpdatedAt = new Date(now).toISOString();
      character.gatheringCycle = cycle;
      await repo.save(character);
      return { kind: 'updated' as const, initialCycleIndex, cycleIndex, completedCycles: cycleIndex - initialCycleIndex, granted, availableSeconds, grantedJournalRows, mapId: String(character.currentMapId), hasProgress: progress > 0 };
    }));
    if (result.kind === 'stale') {
      this.logger.warn(`[gathering-job] advance-stale characterId=${characterId} expectedCycleIndex=${expectedCycleIndex ?? 'any'} reason=${result.reason} cycleIndex=${Number((result as any).cycleIndex ?? -1)} map=${String((result as any).mapId ?? '')} status=${String((result as any).status ?? '')} hasTravelIntent=${Boolean((result as any).hasTravelIntent)}`);
      return;
    }
    this.logger.log(`[gathering-job] advance-result characterId=${characterId} kind=updated initialCycleIndex=${result.initialCycleIndex} finalCycleIndex=${result.cycleIndex} completedCycles=${result.completedCycles} expectedCycleIndex=${expectedCycleIndex ?? 'any'} granted=${result.granted} availableSeconds=${result.availableSeconds.toFixed(2)} map=${result.mapId} hasProgress=${result.hasProgress}`);
    if (result.kind === 'updated') {
      await this.scheduleStationaryActivity(characterId, 10_000);
      // A round that ends with nothing (full bag) starts the bar over too: without this it stays full on the screen.
      if (result.granted > 0) await this.battleService.publishQueueUpdated(characterId, 'gather');
      else if (result.completedCycles > 0) await this.battleService.publishQueueUpdated(characterId);
      await this.battleService.publishItemsObtained(characterId, result.grantedJournalRows.map((row) => ({ itemId: row.itemId, quantity: 1 })), 'gather');
      const mapName = String(this.dataService.getMapById(result.mapId)?.name ?? result.mapId);
      for (const awarded of result.grantedJournalRows) {
        const itemName = String(this.dataService.getItemById(awarded.itemId)?.name ?? awarded.itemId);
        await this.idleJournal.gathered(characterId, 1, itemName, mapName, `gather:${result.mapId}:${awarded.cycleIndex}`);
      }
    }
  }

  /** Save the exact Town map the character is settled in as their teleport waypoint. */
  /**
   * The Teleporter's stone: from the town she stands in to one of her destinations, for gold. The price and the trips
   * come from the catalogue; the character pays and arrives in one transaction, so nobody pays without travelling.
   */
  async teleportBetweenTowns(characterId: string, destinationMapId: string): Promise<{ currentMapId: string; goldSpent: number }> {
    const party = this.battleService.partyCoordinator();
    if (!party) throw new BadRequestException('Party authority unavailable');
    const { previousMapId, goldSpent } = await party.serialized([characterId], async ctx => {
      const character = ctx.characters.find(c => c.id === characterId);
      if (!character) throw new NotFoundException('Character not found');
      const refuse = (code: string): never => { throw new BadRequestException({ code, message: code }); };
      const from: any = this.dataService.getMapById(character.currentMapId);
      if (from?.type !== 'town' || character.status !== 'town' || character.pendingMapTransition != null || character.travelIntent != null) refuse('TELEPORT_PLACE');
      const npc = (this.dataService.getNpcCatalog()?.npcs ?? []).find((row: any) => row.types?.includes('teleport') && from.npcIds?.includes(row.id));
      if (!npc) refuse('TELEPORT_PLACE');
      if (!teleportDestinations(npc, from.id).includes(destinationMapId)) refuse('TELEPORT_ROUTE');
      // Only back to where the character has already been, on foot the first time.
      if (!(character.discoveredMapIds ?? [TOWN_MAP_ID]).includes(destinationMapId)) refuse('TELEPORT_UNVISITED');
      const price = Number(npc.teleport.price);
      if (Number(character.gold) < price) refuse('TELEPORT_GOLD');
      // She sends one person at a time: whoever is in a party, of either kind, leaves it, and it goes on without them.
      if (ctx.members.some(member => member.characterId === characterId)) await party.leaveForTrip(ctx, characterId);
      character.gold = Number(character.gold) - price;
      character.currentMapId = destinationMapId;
      character.lastSeenAt = new Date(ctx.now);
      await ctx.manager.getRepository(Character).save(character);
      return { previousMapId: from.id as string, goldSpent: price };
    });
    // The gold is spent by now: a failed presence update must not look like a refusal.
    try { await this.mapPresenceService.syncCharacter(characterId, previousMapId); }
    catch (error) { this.logger.warn(`Map presence sync failed after a town teleport for ${characterId}: ${error instanceof Error ? error.message : String(error)}`); }
    return { currentMapId: destinationMapId, goldSpent };
  }

  async saveCurrentTown(characterId: string): Promise<{ savedTownMapId: string }> {
    return this.battleService.withCharacterQueueLock(characterId, () => this.characterRepo.manager.transaction(async manager => {
      const repo = manager.getRepository(Character);
      const character = await repo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      if (this.dataService.getMapById(character.currentMapId)?.type !== 'town' || character.status !== 'town' || (character.pendingMapTransition != null || character.travelIntent != null)) {
        throw new BadRequestException('Save here is only available while settled in a Town');
      }
      character.savedTownMapId = character.currentMapId;
      await repo.save(character);
      return { savedTownMapId: character.currentMapId };
    }));
  }

  async leaveMap(characterId: string): Promise<any> {
    const character=await this.characterRepo.findOne({where:{id:characterId}});
    if(!character) throw new NotFoundException('Character not found');
    if(this.dataService.getMapById(character.currentMapId)?.type==='town') return {deferred:false,character:{id:character.id,status:'town',currentMapId:character.currentMapId,lastSeenAt:character.lastSeenAt}};
    return this.enterMap(characterId,TOWN_MAP_ID);
  }

  /**
   * Get kill counter for a character on a map
   */
  async getKillCounter(characterId: string, mapId: string): Promise<MapKillCounter | null> {
    return this.mapKillCounterRepo.findOne({
      where: { characterId, mapId },
    });
  }

  /**
   * Get recommended maps for a character's level
   */
  async getRecommendedMaps(characterId: string): Promise<any[]> {
    const character = await this.characterRepo.findOne({
      where: { id: characterId },
    });
    if (!character) throw new NotFoundException('Character not found');

    return (await this.getMaps()).filter(map => map.type === 'grind' && map.id !== TOWN_MAP_ID)
      .filter(map => Number(map.recommendedLevel ?? 1) <= Number(character.level) + 5)
      .sort((a,b)=>Math.abs(Number(a.recommendedLevel??1)-character.level)-Math.abs(Number(b.recommendedLevel??1)-character.level)).slice(0,5);
  }

  async incrementKillCounter(characterId: string, monsterId: string): Promise<number> {
    // TODO: Implement counter increment
    // - Find or create counter entry
    // - Increment count
    // - Return updated count
    throw new Error('Not implemented');
  }

  /**
   * Get map details with encounter rates
   */
  async getMapDetails(mapId: string): Promise<any> {
    // TODO: Return detailed map info with monster pool
    throw new Error('Not implemented');
  }

  /**
   * Validate character level for map
   */
  async validateMapAccess(characterId: string, mapId: string): Promise<{ allowed: boolean; reason?: string }> {
    // TODO: Check level/quest requirements
    throw new Error('Not implemented');
  }
}
