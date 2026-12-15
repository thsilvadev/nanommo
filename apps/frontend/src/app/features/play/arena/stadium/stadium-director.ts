/**
 * The tournament's automatic camera director. It watches what the arena shows (deaths, critical hits, big casts)
 * and picks shots: the wide view between moments, slow orbit sweeps when it is calm, close-ups on a crit, a kill or
 * a big support spell, and a low angle on area spells. Picks are seeded by the battle and the shot's number, so
 * spectators of the same battle see the same direction. Pure (no three.js).
 */
import { stadiumRandom } from './stadium-layout';

export type DirectorShotKind = 'wide' | 'orbit' | 'close' | 'low';
export interface DirectorShot {
  kind: DirectorShotKind;
  /** Who the shot frames (close, low); null: the whole fight. */
  focusId: string | null;
  /** Yaw at the shot's start; orbits sweep to `yawToDeg` over the shot. */
  yawDeg: number;
  yawToDeg?: number;
  /** null: keep the viewer's pitch. */
  pitchDeg: number | null;
  zoom: number;
  startMs: number;
  untilMs: number;
  /** Jump straight to the shot (kills) instead of easing into it. */
  cut: boolean;
}
interface DirectorActor { id: string; row: number; column: number; deadAtMs: number | null; cast: { skillId: string; startedAtMs: number } | null }
interface DirectorFeedback { key: string; targetId: string; atMs: number; style: string }

/** No new cut sooner than this after the last one (kills excepted). */
const HOLD_MS = 3000;
/** At most one close or low shot this often (kills excepted). */
const CLOSE_EVERY_MS = 6000;
const PAUSE_MS = 10_000;
const LOW_SKILLS = new Set(['fire_blast', 'heavy_swing']);
const CLOSE_SKILLS = new Set(['light_of_heaven', 'magic_barrier', 'war_cry']);

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Moment = { kind: 'kill' | 'low' | 'close'; actorId: string };

export class StadiumDirector {
  private current: DirectorShot | null = null;
  private shots = 0;
  private lastCloseMs = -Infinity;
  private pausedUntil = -Infinity;
  private readonly cells = new Map<string, { row: number; column: number }>();
  private readonly dead = new Set<string>();
  private readonly casts = new Map<string, number>();
  private readonly crits = new Set<string>();
  private readonly calm: boolean;
  private readonly seed: number;

  constructor(battleId: string, options: { calm?: boolean } = {}) {
    this.calm = options.calm ?? false;
    this.seed = hash(battleId);
  }

  observe(actors: ReadonlyArray<DirectorActor>, feedback: ReadonlyArray<DirectorFeedback>, nowMs: number): void {
    let moment: Moment | null = null;
    const offer = (m: Moment) => { if (!moment || rank(m) > rank(moment)) moment = m; };
    for (const actor of actors) {
      this.cells.set(actor.id, { row: actor.row, column: actor.column });
      if (actor.deadAtMs !== null && actor.deadAtMs <= nowMs && !this.dead.has(actor.id)) { this.dead.add(actor.id); offer({ kind: 'kill', actorId: actor.id }); }
      if (actor.cast && this.casts.get(actor.id) !== actor.cast.startedAtMs && actor.cast.startedAtMs <= nowMs) {
        this.casts.set(actor.id, actor.cast.startedAtMs);
        if (LOW_SKILLS.has(actor.cast.skillId)) offer({ kind: 'low', actorId: actor.id });
        else if (CLOSE_SKILLS.has(actor.cast.skillId)) offer({ kind: 'close', actorId: actor.id });
      }
    }
    for (const entry of feedback) {
      if (entry.style !== 'critical' || entry.atMs > nowMs || this.crits.has(entry.key)) continue;
      this.crits.add(entry.key);
      offer({ kind: 'close', actorId: entry.targetId });
    }
    if (this.crits.size > 2000) this.crits.clear();
    if (nowMs < this.pausedUntil) return;
    if (!this.current) this.current = this.idle(nowMs, null);
    const m = moment as Moment | null;
    if (m && (m.kind === 'kill' || (nowMs - this.current.startMs >= HOLD_MS && nowMs - this.lastCloseMs >= CLOSE_EVERY_MS))) {
      this.current = this.moment(m, nowMs);
      this.lastCloseMs = nowMs;
    } else if (nowMs >= this.current.untilMs) {
      this.current = this.idle(nowMs, this.current.kind);
    }
  }

  /** The viewer moved the camera: let them have it for a while. */
  pause(nowMs: number, ms = PAUSE_MS): void {
    this.pausedUntil = nowMs + ms;
    this.current = null;
  }

  shot(nowMs: number): DirectorShot | null {
    return nowMs < this.pausedUntil ? null : this.current;
  }

  /** Where a fighter was last seen (kept after death, so a kill close-up does not jump). */
  focusCell(id: string): { row: number; column: number } | null {
    return this.cells.get(id) ?? null;
  }

  private next(): () => number {
    return stadiumRandom((this.seed + Math.imul(++this.shots, 7919)) >>> 0);
  }

  private idle(nowMs: number, previous: DirectorShotKind | null): DirectorShot {
    const random = this.next();
    if (previous === 'wide' && !this.calm && random() < 0.5) {
      const side = random() < 0.5 ? -1 : 1;
      return { kind: 'orbit', focusId: null, yawDeg: -35 * side, yawToDeg: 35 * side, pitchDeg: 24, zoom: 0, startMs: nowMs, untilMs: nowMs + 6000, cut: false };
    }
    return { kind: 'wide', focusId: null, yawDeg: 0, pitchDeg: null, zoom: 0, startMs: nowMs, untilMs: nowMs + 4000 + Math.floor(random() * 3000), cut: false };
  }

  private moment(m: Moment, nowMs: number): DirectorShot {
    const random = this.next();
    const side = random() < 0.5 ? -1 : 1;
    if (m.kind === 'low') return { kind: 'low', focusId: m.actorId, yawDeg: side * (10 + random() * 12), pitchDeg: 5, zoom: 0.55, startMs: nowMs, untilMs: nowMs + 2200, cut: false };
    const kill = m.kind === 'kill';
    return { kind: 'close', focusId: m.actorId, yawDeg: side * (14 + random() * 14), pitchDeg: 9, zoom: 0.85, startMs: nowMs, untilMs: nowMs + (kill ? 2400 : 2000), cut: kill };
  }
}

function rank(m: Moment): number { return m.kind === 'kill' ? 3 : m.kind === 'low' ? 2 : 1; }
