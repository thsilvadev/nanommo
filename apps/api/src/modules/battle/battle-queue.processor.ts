import { Processor, Process, OnQueueCompleted, OnQueueFailed } from '@nestjs/bull';
import { Job } from 'bull';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { BattleService, dodgeMessageStands } from './battle.service';
import { CharacterService } from '../character/character.service';
import { BattleQueueGateService } from './battle-queue-gate.service';
import { IdleJournalService } from '../chat/chat-history.service';
import { getBattleRuntimeConfig } from '../../config/battle-runtime.config';

const BATTLE_RUNTIME = getBattleRuntimeConfig();

/**
 * BattleQueueProcessor - Handles delayed battle resolution via BullMQ
 * Scheduled jobs fire at battle.endAt timestamps and resolve outcomes
 */
@Processor('battle-queue')
@Injectable()
export class BattleQueueProcessor {
  private readonly logger = new Logger(BattleQueueProcessor.name);

  constructor(
    private battleService: BattleService,
    private characterService: CharacterService,
    private readonly queueGate: BattleQueueGateService,
    private readonly idleJournal: IdleJournalService,
  ) {}

  /**
   * Process 'resolve-battle' job
   * Runs when battle endAt timestamp is reached
   */
  @Process({ name: 'resolve-battle', concurrency: BATTLE_RUNTIME.battleResolveConcurrency })
  async resolveBattle(job: Job<{ battleId: string }>) {
    const { battleId } = job.data;
    const handlerStartedAt = Date.now();
    let scheduledLagMs = 0;

    try {
      await this.queueGate.assertReadyForProcessing();
      const scheduledBattle = await this.battleService.getBattleById(battleId);
      const scheduledEndAt = scheduledBattle?.endAt?.getTime?.() ?? Number.NaN;
      scheduledLagMs = Number.isFinite(scheduledEndAt) ? Math.max(0, handlerStartedAt - scheduledEndAt) : 0;
      this.logger.log(`[battle-job] resolve-start jobId=${job.id} battleId=${battleId} attempt=${Number(job.attemptsMade ?? 0) + 1}/${Number(job.opts.attempts ?? 1)} scheduledLagMs=${scheduledLagMs} tickDurationMs=${Number(scheduledBattle?.tickDurationMs ?? 0)}`);

      // Resolve the battle (apply XP, gold, drops, level-ups, death handling).
      // A duplicate delivery is a successful no-op; do not race the winning
      // caller's post-commit queue rebuild with a second top-up.
      const resolvedByThisCall = await this.battleService.resolveBattle(battleId);
      if (!resolvedByThisCall) {
        this.logger.log(`[battle-job] resolve-skipped jobId=${job.id} battleId=${battleId} reason=already-resolved-or-claimed`);
        return { success: true, battleId, skipped: true };
      }

      // After resolution, fetch the resolved battle to get character ID
      const battle = await this.battleService.getBattleById(battleId);
      if (!battle) {
        this.logger.warn(`Battle ${battleId} not found after resolution`);
        return;
      }

      const character = await this.characterService.getCharacterById(
        battle.characterId,
      );

      if (character && character.status === 'grinding' && character.currentMapId && !character.pendingMapTransition) {
        // Get current queue depth
        const queue = await this.battleService.getBattleQueue(
          battle.characterId,
          100, // Fetch more to get accurate depth
        );

        const unresolvedCount = queue.filter((b: any) => !b.resolved).length;

        // If queue depth < 5, queue more battles
        if (unresolvedCount < 5) {
          this.logger.debug(
            `Queue depth ${unresolvedCount} < 5, generating new battles for character ${character.id}`,
          );
          await this.battleService.queueBattles(battle.characterId, 5);
        }
      }

      this.logger.log(`[battle-job] resolve-finished jobId=${job.id} battleId=${battleId} characterId=${battle.characterId} scheduledLagMs=${scheduledLagMs} handlerDurationMs=${Date.now() - handlerStartedAt}`);
      return { success: true, battleId };
    } catch (error) {
      // A battle row can legitimately be gone by the time its job fires: SPEC
      // §7.6 deletes the rest of the chain on death, and the §7.5 boot recovery
      // pass cleans up after a crash. There is nothing to retry in that case, and
      // retrying only produces noise plus a delayed `failed` job.
      if (error instanceof NotFoundException) {
        this.logger.debug(`Battle ${battleId} no longer exists - discarding job`);
        return { success: true, battleId, discarded: true };
      }

      this.logger.error(
        `[battle-job] resolve-error jobId=${job.id} battleId=${battleId} attempt=${Number(job.attemptsMade ?? 0) + 1}/${Number(job.opts.attempts ?? 1)} error=${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      // Throw to trigger retry
      throw error;
    }
  }


  /**
   * Process 'queue-battles' job
   * Generates 5 new battles for a character
   * Used on initial map entry or periodic top-up
   */
  @Process({ name: 'queue-battles', concurrency: BATTLE_RUNTIME.battleQueueConcurrency })
  async queueBattles(job: Job<{ characterId: string }>) {
    const { characterId } = job.data;
    const handlerStartedAt = Date.now();

    try {
      await this.queueGate.assertReadyForProcessing();
      const character = await this.characterService.getCharacterById(characterId);
      const queueable = character?.status === 'grinding' && !!character.currentMapId && !character.pendingMapTransition;
      if (!queueable) {
        this.logger.log(`[battle-job] queue-battles-skipped characterId=${characterId} status=${String(character?.status ?? 'missing')} map=${String(character?.currentMapId ?? '')} hasPendingTransition=${!!character?.pendingMapTransition}`);
        return { success: true, characterId, skipped: true, reason: 'Character is not eligible to queue Grind battles' };
      }
      this.logger.log(`[battle-job] queue-battles-start jobId=${job.id} characterId=${characterId} map=${String(character.currentMapId)} attempt=${Number(job.attemptsMade ?? 0) + 1}/${Number(job.opts.attempts ?? 1)}`);

      const before = await this.battleService.getBattleQueue(characterId, 100);
      await this.battleService.queueBattles(characterId, 5);
      const after = await this.battleService.getBattleQueue(characterId, 100);

      this.logger.log(`[battle-job] queue-battles-finished jobId=${job.id} characterId=${characterId} depthBefore=${before.length} depthAfter=${after.length} handlerDurationMs=${Date.now() - handlerStartedAt}`);
      return { success: true, characterId };
    } catch (error) {
      this.logger.error(
        `Failed to queue battles for character ${characterId}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      throw error;
    }
  }

  /** Tell the player that a raider joined, when that battle starts. */
  @Process({ name: 'idle-journal-raid', concurrency: BATTLE_RUNTIME.worldActivityConcurrency })
  async publishRaidJournal(job: Job<{ battleId: string }>) {
    await this.queueGate.assertReadyForProcessing();
    const announced = await this.battleService.announceSoloRaid(job.data.battleId);
    return { success: true, skipped: !announced };
  }

  /** Publish a pre-combat Gathering/Travel journal event when its projected encounter interval arrives. */
  @Process({ name: 'idle-journal-precombat', concurrency: BATTLE_RUNTIME.worldActivityConcurrency })
  async publishPreCombatJournal(job: Job<{
    characterId: string;
    mapId: string;
    monsterId: string;
    monsterName: string;
    aggressive: boolean;
    key: string;
    occurredAt: string;
    activityKind: 'gathering' | 'travel';
  }>) {
    await this.queueGate.assertReadyForProcessing();
    const event = job.data;
    const character = await this.characterService.getCharacterById(event.characterId);
    const stillInSameActivity = !!character && character.status === 'grinding' && character.currentMapId === event.mapId && (
      event.activityKind === 'travel'
        ? !!character.travelIntent
        : !character.travelIntent && character.lastGrindStance === 'gathering'
    );
    if (!stillInSameActivity) {
      this.logger.debug(`Discarded stale pre-combat Journal event ${event.key}: Character activity changed`);
      return { success: true, skipped: true };
    }
    if (event.activityKind !== 'travel' && !dodgeMessageStands(event.key, character.encounterCycle)) return { success: true, skipped: true };

    if (event.aggressive) await this.idleJournal.dodged(event.characterId, event.monsterName, event.key);
    else await this.idleJournal.passed(event.characterId, event.monsterName, event.key);
    this.logger.debug(`Published pre-combat Journal event key=${event.key} occurredAt=${event.occurredAt}`);
    return { success: true, skipped: false };
  }

  /**
   * Job completed handler - for logging/events
   */
  @OnQueueCompleted()
  onCompleted(job: Job) {
    if (!this.shouldTraceJob(job.name)) return;
    this.logger.log(`[queue-job] completed jobId=${job.id} name=${job.name} attemptsMade=${Number(job.attemptsMade ?? 0)} data=${this.jobContext(job)}`);
  }

  /** Bull queue event hooks are decorators; plain methods named onFailed/onCompleted are never called automatically. */
  @OnQueueFailed()
  onFailed(job: Job, err: Error) {
    if (!this.shouldTraceJob(job.name)) return;
    this.logger.error(`[queue-job] failed jobId=${job.id} name=${job.name} attemptsMade=${Number(job.attemptsMade ?? 0)} maxAttempts=${Number(job.opts.attempts ?? 1)} data=${this.jobContext(job)} error=${err?.message ?? 'Unknown error'}`, err?.stack);
  }

  private shouldTraceJob(name: string): boolean {
    return ['resolve-battle', 'queue-battles', 'advance-travel', 'advance-stationary-activity', 'attempt-flee', 'resume-world-activities'].includes(name);
  }

  private jobContext(job: Job): string {
    const data = job.data ?? {};
    const fields = ['characterId', 'battleId', 'generation', 'scheduleVersion', 'cycleIndex', 'resumeAfterFlee', 'requestedAt'];
    return fields.filter((key) => data[key] !== undefined).map((key) => `${key}=${String(data[key])}`).join(',');
  }
}
