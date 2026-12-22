import { secondsToBattleTicks } from '@nanommo/shared';
import { ownGambitDecisions, stripGambitLineIds, type OwnGambitDecision } from '../battle/gambit-line-privacy';

/**
 * How far ahead of the battle clock the match is revealed. The whole match is simulated before it starts; revealing
 * it a little ahead lets a spectator ride out a few seconds of network loss without the arena stopping, at the cost of
 * the end being readable (in DevTools) at most this long before it is shown.
 */
export const TOURNAMENT_LOOKAHEAD_SECONDS = 10;
export const TOURNAMENT_LOOKAHEAD_TICKS = secondsToBattleTicks(TOURNAMENT_LOOKAHEAD_SECONDS);
/** Redis channel the gateway relays to the `tournament` room as `tournament:live`. */
export const TOURNAMENT_LIVE_CHANNEL = 'gateway:tournament:live';

/** The last tick of a playing match a spectator may know: the battle clock plus the lookahead, never past the end. */
export function publishedThrough(elapsedTicks: number, durationTicks: number): number {
  return Math.min(durationTicks, Math.max(-1, elapsedTicks) + TOURNAMENT_LOOKAHEAD_TICKS);
}

type LiveEvent = { tick: number; actorId?: string; action?: string; payload?: Record<string, unknown> };
/** `changed`: the tournament or its match changed phase (refetch the view). `events`: the next slice of the log. */
export type TournamentLiveMessage =
  | { kind: 'changed'; tournamentId: string | null; phase: string | null; matchId: string | null; matchPhase: string | null }
  | { kind: 'events'; matchId: string; from: number; through: number; events: LiveEvent[] }
  /** One fighter's own decisions: relayed to that character's room only, never to the `tournament` room. */
  | { kind: 'own_decisions'; matchId: string; characterId: string; from: number; through: number; decisions: OwnGambitDecision[] };

type StateRow = {
  cup_id: string; cup_phase: string; match_id: string | null; match_phase: string | null;
  started_at: Date | null; now: Date;
};
type MatchRow = { result: { durationTicks: number; events: LiveEvent[] } | null; tick_ms: number | string | null; actors?: Array<{ id: string }> | null };

const STATE = `SELECT t.id AS cup_id, t.phase AS cup_phase, m.id AS match_id, m.phase AS match_phase, m.started_at,
    clock_timestamp() AS now
  FROM tournaments t
  LEFT JOIN LATERAL (SELECT id, phase, started_at FROM tournament_matches WHERE tournament_id=t.id ORDER BY ordinal DESC LIMIT 1) m ON true
  WHERE t.phase <> 'completed' LIMIT 1`;
const MATCH = `SELECT result, input->'tickDurationMs' AS tick_ms, input->'actors' AS actors FROM tournament_matches WHERE id=$1`;

/**
 * Streams the playing match to every spectator at once (one read per second, whatever the audience), instead of each
 * spectator polling the log. Each slice says where it starts (`from`), so a client that missed one asks the view again.
 */
export class TournamentLiveFeed {
  private signature: string | null = null;
  private match: { id: string; events: LiveEvent[]; actorIds: string[]; durationTicks: number; tickMs: number; sentThrough: number } | null = null;

  constructor(private readonly query: (sql: string, params?: unknown[]) => Promise<any[]>,
    private readonly publish: (message: TournamentLiveMessage) => Promise<unknown>) {}

  async step(): Promise<void> {
    const row: StateRow | undefined = (await this.query(STATE))[0];
    const signature = row ? [row.cup_id, row.cup_phase, row.match_id, row.match_phase].join('|') : '';
    if (signature !== this.signature) {
      // The first step after a restart also announces: a client that kept its page open refetches once.
      this.signature = signature;
      await this.publish({ kind: 'changed', tournamentId: row?.cup_id ?? null, phase: row?.cup_phase ?? null,
        matchId: row?.match_id ?? null, matchPhase: row?.match_phase ?? null });
    }
    if (!row?.match_id || row.match_phase !== 'playing' || !row.started_at) { this.match = null; return; }
    if (this.match?.id !== row.match_id) {
      const loaded: MatchRow | undefined = (await this.query(MATCH, [row.match_id]))[0];
      const tickMs = Number(loaded?.tick_ms);
      if (!loaded?.result || !Number.isFinite(tickMs) || tickMs <= 0) return;
      this.match = { id: row.match_id, events: loaded.result.events, actorIds: (loaded.actors ?? []).map(actor => actor.id), durationTicks: loaded.result.durationTicks, tickMs, sentThrough: -1 };
    }
    const match = this.match;
    const elapsed = Math.min(match.durationTicks, Math.floor((new Date(row.now).getTime() - new Date(row.started_at).getTime()) / match.tickMs));
    const through = publishedThrough(elapsed, match.durationTicks);
    if (through <= match.sentThrough) return;
    const from = match.sentThrough;
    const events = match.events.filter(event => event.tick > from && event.tick <= through);
    await this.publish({ kind: 'events', matchId: match.id, from, through, events: stripGambitLineIds(events, null) });
    for (const characterId of match.actorIds) {
      const decisions = ownGambitDecisions(events as Array<LiveEvent & { action: string }>, characterId);
      if (decisions.length) await this.publish({ kind: 'own_decisions', matchId: match.id, characterId, from, through, decisions });
    }
    match.sentThrough = through;
  }
}
