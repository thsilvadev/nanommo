/**
 * Gambit line ids are private: a player may know which of THEIR OWN lines fired, never another actor's.
 * The engine writes `payload.gambitLineId` on every deciding actor's events; anything that leaves the server for a
 * viewer passes through here first.
 */
type LineEvent = { actorId?: string; payload?: Record<string, unknown> };

export interface OwnGambitDecision { tick: number; action: string; gambitLineId: string }

/** Removes `payload.gambitLineId` from every event whose actor isn't `ownerActorId` (all events when null). Never mutates. */
export function stripGambitLineIds<E extends LineEvent>(events: E[], ownerActorId: string | null): E[] {
  return events.map(event => {
    if (!event.payload || !('gambitLineId' in event.payload)) return event;
    if (ownerActorId !== null && event.actorId === ownerActorId) return event;
    const { gambitLineId: _removed, ...payload } = event.payload;
    return { ...event, payload };
  });
}

/** The line ids the actor's own decisions fired, in log order. */
export function ownGambitDecisions(events: Array<{ tick: number; actorId?: string; action: string; payload?: Record<string, unknown> }>, actorId: string): OwnGambitDecision[] {
  const decisions: OwnGambitDecision[] = [];
  for (const event of events) {
    const id = event.payload?.['gambitLineId'];
    if (event.actorId === actorId && typeof id === 'string') decisions.push({ tick: event.tick, action: event.action, gambitLineId: id });
  }
  return decisions;
}

/** The viewer's private slice of a tournament match: their locked lines and decisions. Only for a fighter that is a match actor. */
export function tournamentOwn(
  matchActors: Array<{ id: string }>,
  fighters: Array<{ id: string; gambits?: unknown }>,
  viewerId: string,
  windowEvents: Array<{ tick: number; actorId?: string; action: string; payload?: Record<string, unknown> }>,
) {
  const fighter = fighters.find(f => f.id === viewerId);
  if (!fighter || !matchActors.some(actor => actor.id === viewerId)) return undefined;
  return { actorId: viewerId, lines: fighter.gambits, decisions: ownGambitDecisions(windowEvents, viewerId) };
}
