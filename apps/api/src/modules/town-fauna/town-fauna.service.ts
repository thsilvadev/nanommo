import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { randomBytes } from 'crypto';
import { Redis } from 'ioredis';
import { Mulberry32, TownNav } from '@nanommo/shared';
import type { TownFaunaDef, TownFaunaLeg, TownFaunaSpecies } from '@nanommo/shared';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { DataService } from '../data/data.service';
import { TOWN_EVENTS_CHANNEL, TownRosterService } from '../presence/town-roster.service';
import { FaunaHolders } from './fauna-holders';
import { FaunaBrain, FaunaState, initialFaunaState } from './brains/brain.types';
import { chickenBrain } from './brains/chicken.brain';
import { dogBrain } from './brains/dog.brain';
import { catBrain } from './brains/cat.brain';
import { macawBrain } from './brains/macaw.brain';
import { monkeyBrain } from './brains/monkey.brain';

export const FAUNA_TICK_MS = 500;
export const FAUNA_LOCK_PX = 2000;
/**
 * The owner re-sends every animal's current leg this often (`town:fauna:snapshot`), so a
 * client that missed a `town:fauna` delta (a reconnect, a room move) is right again within it.
 */
export const FAUNA_HEARTBEAT_MS = 1000;
export { FAUNA_HOLDER_TTL_MS } from './fauna-holders';

const stateKey = (mapId: string) => `town:fauna:${mapId}`;
const lockKey = (mapId: string) => `town:fauna:lock:${mapId}`;
/** Clicks waiting for the town owner's next tick: animalId → first clicker (HSETNX). */
const clicksKey = (mapId: string) => `town:fauna:clicks:${mapId}`;
const ONLINE_SET = 'players:online';
/** One accepted click per character this often. */
export const FAUNA_CLICK_GAP_MS = 1000;
/** A click nobody applied (its town stopped ticking) is dropped after this long. */
const FAUNA_CLICK_TTL_MS = 2000;
/** Species that react to a click (the others are not clickable at all). */
const CLICKABLE: ReadonlySet<TownFaunaSpecies> = new Set(['monkey']);

export const FAUNA_BRAINS: Partial<Record<TownFaunaSpecies, FaunaBrain>> = {
  chicken: chickenBrain,
  dog: dogBrain,
  cat: catBrain,
  macaw: macawBrain,
  monkey: monkeyBrain,
};

/** An animal that has not decided anything yet: standing at home, rev 0 (any real leg replaces it). */
export function homeLeg(animal: TownFaunaDef): TownFaunaLeg {
  const at = { x: animal.home.x, z: animal.home.z };
  return { animalId: animal.id, species: animal.species, rev: 0, from: at, to: { ...at }, startAt: 0, endAt: 0, gait: 'idle', sound: null, followId: null };
}

export interface TownFaunaSnapshot { mapId: string; serverNow: number; legs: TownFaunaLeg[] }

/**
 * Server-driven town animals (cidades vivas §10.1). Every FAUNA_TICK_MS it
 * ticks each town that has fauna and at least one online character. One
 * instance owns a town at a time (Redis lock, renewed every tick); the brains
 * are pure functions; every new leg goes out on the town socket as `town:fauna`.
 */
@Injectable()
export class TownFaunaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TownFaunaService.name);
  /** This instance's lock token. */
  readonly owner = randomBytes(8).toString('hex');
  timer: ReturnType<typeof setInterval> | null = null;
  private ticking = false;
  private readonly navs = new Map<string, TownNav>();
  private readonly holders: FaunaHolders;
  /** When this instance last sent each town's heartbeat. */
  private readonly lastHeartbeatAt = new Map<string, number>();
  /** Last accepted click per character (rate limit; size-capped like the roster's lastMoveAt). */
  private readonly lastClickAt = new Map<string, number>();

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly dataService: DataService,
    private readonly townRoster: TownRosterService,
    @InjectDataSource() dataSource: DataSource,
  ) {
    this.holders = new FaunaHolders((sql, params) => dataSource.query(sql, params));
  }

  onModuleInit(): void {
    this.timer = setInterval(() => { void this.tickAll(); }, FAUNA_TICK_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Every town with fauna; overlapping ticks are skipped, errors are logged and never stop the loop. */
  async tickAll(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const now = Date.now();
      for (const mapId of this.dataService.getTownSceneMapIds()) {
        if (!this.dataService.getTownScene(mapId)?.fauna?.length) continue;
        try {
          await this.tickTown(mapId, now);
        } catch (err) {
          this.logger.warn(`fauna tick failed for ${mapId}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  /** Lock → load states → each brain → save → publish the new legs. Nothing at all without an online character. */
  async tickTown(mapId: string, now: number): Promise<void> {
    const def = this.dataService.getTownScene(mapId);
    if (!def?.fauna?.length) return;
    // The loop runs while anyone is online in the town (a sleeper still watches);
    // the brains only react to the awake, on-the-ground ones.
    const { anyOnline, players } = await this.townRoster.onlinePoses(mapId, now);
    if (!anyOnline) return;
    if (!(await this.claim(mapId))) return;
    const nav = this.nav(mapId, def);
    const stored = await this.redis.hgetall(stateKey(mapId));
    // Clicks may have been taken by any instance: the owner drains them here, under the lock.
    const clicks = await this.redis.hgetall(clicksKey(mapId));
    const clicked = Object.keys(clicks);
    if (clicked.length) await this.redis.hdel(clicksKey(mapId), ...clicked);
    const onlineIds = players.map(p => p.id);
    const legs: TownFaunaLeg[] = [];
    for (const animal of def.fauna) {
      const brain = FAUNA_BRAINS[animal.species];
      if (!brain) continue;
      const state = this.parse(stored[animal.id]) ?? initialFaunaState();
      const holderId = animal.follows ? await this.holders.top(mapId, animal.follows.itemId, onlineIds, now) : null;
      const next = brain(state, {
        now, def, nav, animal, players, holderId, clickedBy: clicks[animal.id] ?? null,
        rng: new Mulberry32(`${animal.id}:${state.decision}`),
      });
      legs.push(next.leg ?? homeLeg(animal));
      if (next === state) continue;
      await this.redis.hset(stateKey(mapId), animal.id, JSON.stringify(next));
      if (next.leg && next.leg !== state.leg) {
        await this.redis.publish(TOWN_EVENTS_CHANNEL, JSON.stringify({ kind: 'town', event: 'town:fauna', mapId, leg: next.leg }));
      }
    }
    // Heartbeat: the whole town's legs once a second, after this tick's deltas.
    if (now - (this.lastHeartbeatAt.get(mapId) ?? -Infinity) >= FAUNA_HEARTBEAT_MS) {
      this.lastHeartbeatAt.set(mapId, now);
      await this.redis.publish(TOWN_EVENTS_CHANNEL, JSON.stringify({ kind: 'town', event: 'town:fauna:snapshot', mapId, serverNow: now, legs }));
    }
  }

  /**
   * `town:faunaClick`: an online character clicked an animal of the town they
   * are in. Only the monkey reacts (it flees; the chicken only reacts to players walking up to it); the click
   * waits in Redis for the town owner's next tick (two clicks before it make
   * one reaction). Returns whether the click was accepted; ignored clicks are silent.
   */
  async click(characterId: string, animalId: string): Promise<boolean> {
    if (typeof animalId !== 'string' || !animalId) return false;
    const now = Date.now();
    if (now - (this.lastClickAt.get(characterId) ?? -Infinity) < FAUNA_CLICK_GAP_MS) return false;
    const pose = await this.townRoster.poseOf(characterId);
    if (!pose) return false;
    const animal = this.dataService.getTownScene(pose.mapId)?.fauna?.find(a => a.id === animalId);
    if (!animal || !CLICKABLE.has(animal.species)) return false;
    if ((await this.redis.sismember(ONLINE_SET, characterId)) !== 1) return false;
    this.lastClickAt.set(characterId, now);
    if (this.lastClickAt.size > 10_000) this.lastClickAt.clear();
    await this.redis.hsetnx(clicksKey(pose.mapId), animalId, characterId);
    await this.redis.pexpire(clicksKey(pose.mapId), FAUNA_CLICK_TTL_MS);
    return true;
  }

  /** The current leg of every animal of a town, for a client joining mid-leg. */
  async snapshot(mapId: string): Promise<TownFaunaSnapshot> {
    const serverNow = Date.now();
    const def = this.dataService.getTownScene(mapId);
    if (!def?.fauna?.length) return { mapId, serverNow, legs: [] };
    const stored = await this.redis.hgetall(stateKey(mapId));
    // An animal that never decided yet still stands at home: it is never missing from a snapshot.
    const legs = def.fauna.map(a => this.parse(stored[a.id])?.leg ?? homeLeg(a));
    return { mapId, serverNow, legs };
  }

  /** Takes the town's lock, or renews it when this instance already holds it. */
  private async claim(mapId: string): Promise<boolean> {
    const key = lockKey(mapId);
    if ((await this.redis.set(key, this.owner, 'PX', FAUNA_LOCK_PX, 'NX')) === 'OK') return true;
    if ((await this.redis.get(key)) !== this.owner) return false;
    await this.redis.set(key, this.owner, 'PX', FAUNA_LOCK_PX);
    return true;
  }

  private parse(raw: string | null | undefined): FaunaState | null {
    if (!raw) return null;
    try {
      const s = JSON.parse(raw) as FaunaState;
      return Number.isFinite(s?.decision) ? s : null;
    } catch {
      return null;
    }
  }

  private nav(mapId: string, def: NonNullable<ReturnType<DataService['getTownScene']>>): TownNav {
    let nav = this.navs.get(mapId);
    if (!nav) { nav = new TownNav(def); this.navs.set(mapId, nav); }
    return nav;
  }
}
