import { crowdSwells, swellLevel } from '../arena/stadium/stadium-crowd-cues';
import { visibleEssence, type EssenceItem } from '@nanommo/shared';
import { portraitEquipment, portraitHandTypes, portraitRefinement } from '../character-portrait';
import { projectArenaBattle } from '../arena/arena-actions';
import { tournamentBombs } from '../arena/vfx/vfx-projection';
import { arenaLook, type SharedActorLook } from '../arena/arena-battle';
import type { ArenaFrameInput } from '../arena/arena-runtime';
import type { ArenaActorDef, ArenaBattle, ArenaCell, ArenaEvent, ArenaTeam } from '../arena/arena.types';

interface TournamentArenaActor {
  id: string; team: ArenaTeam; name: string; position: ArenaCell; selectedEmblem?: string | null;
  hp: number; maxHp: number; sp: number; maxSp: number;
  moveSpeed?: number; slowShare?: number; basicAttackDamageType?: string; equippedWeaponTypes?: string[];
  passives?: string[];
}

export interface TournamentArenaMatch {
  id: string; startedAt: string; deadline: string; endsAt?: string; tickDurationMs?: number;
  /** The two teams' colour names (e.g. 'red'): the stands wear and cheer for them. */
  sideA?: string; sideB?: string;
  actors: TournamentArenaActor[]; events: ArenaEvent[];
}

interface FighterLook {
  id: string;
  gear?: Array<{ slot: string; itemId: string; instanceData?: unknown }>;
  look?: SharedActorLook;
}

export interface TournamentArena {
  battle: ArenaBattle;
  visuals: Map<string, ArenaActorDef>;
  weapons: Map<string, string[]>;
  /** The two teams' colours (hex), when the match names them. */
  teams: [string, string] | null;
  /** When each side's fans cheer, ms into the battle (seeded by the match). */
  swells: Array<{ atMs: number; side: 'a' | 'b' }>;
}

/** The team colours of the tournament UI (styles.css `[data-team]`), for the stands. */
export const TEAM_HEX: Record<string, string> = {
  yellow: '#dfbd58', green: '#76a877', white: '#c5beb0', black: '#1a1a1a', purple: '#ac86cb',
  brown: '#a87855', blue: '#79a8ca', red: '#c16859', 'idle-lords': '#e3a85a',
};

export function tournamentArena(
  match: TournamentArenaMatch,
  fighters: FighterLook[],
  item: (id: string) => { weaponType?: string } & EssenceItem | undefined,
): TournamentArena {
  const fighterById = new Map(fighters.map(fighter => [fighter.id, fighter]));
  const weapons = new Map<string, string[]>();
  const actors = match.actors.map((actor): ArenaActorDef => {
    const fighter = fighterById.get(actor.id);
    const gear = fighter?.gear ?? [];
    const handTypes = portraitHandTypes(gear, item);
    const look = fighter?.look ? arenaLook({
      ...fighter.look, equipment: portraitEquipment(gear), refinement: portraitRefinement(gear), essence: visibleEssence(gear, item),
    }, { handTypes: () => handTypes }) : null;
    weapons.set(actor.id, actor.equippedWeaponTypes ?? [handTypes.main, handTypes.off].filter(type => type !== null));
    return {
      id: actor.id, team: actor.team, name: actor.name, kind: 'character', monsterId: null, look, selectedEmblem: actor.selectedEmblem,
      start: actor.position, hp: actor.hp, maxHp: actor.maxHp, sp: actor.sp, maxSp: actor.maxSp,
      moveSpeed: actor.moveSpeed ?? null, ...(actor.slowShare ? { slowShare: actor.slowShare } : {}),
      passives: actor.passives,
      attackStyle: actor.basicAttackDamageType === 'ranged' || handTypes.main === 'bow' || handTypes.off === 'bow' ? 'bow' : 'melee',
    };
  });
  const startAtMs = Date.parse(match.startedAt), endAtMs = Date.parse(match.endsAt ?? match.deadline);
  const teamA = match.sideA ? TEAM_HEX[match.sideA] : undefined, teamB = match.sideB ? TEAM_HEX[match.sideB] : undefined;
  return {
    weapons, visuals: new Map(actors.map(actor => [actor.id, actor])),
    teams: teamA && teamB ? [teamA, teamB] : null,
    swells: crowdSwells(match.id, Math.max(0, endAtMs - startAtMs)),
    battle: {
      id: match.id, startAtMs: Date.parse(match.startedAt), endAtMs: Date.parse(match.endsAt ?? match.deadline),
      tickMs: match.tickDurationMs ?? 500, selfId: '', mapId: '', tournament: true, outcome: null, flee: null,
      actors, events: match.events,
    },
  };
}

/** Draw the combat phase directly: neither team is the spectator's party. */
export function tournamentFrame(arena: TournamentArena, events: ArenaEvent[], nowMs: number, feedbackAfter = -Infinity): ArenaFrameInput {
  if (arena.battle.events !== events) arena.battle = { ...arena.battle, events };
  const frame = projectArenaBattle(arena.battle, nowMs);
  frame.feedback = frame.feedback.filter(feedback => feedback.atMs > feedbackAfter);
  const elapsed = Math.max(0, nowMs - arena.battle.startAtMs);
  return {
    region: 'green_grounds', visuals: arena.visuals, battleElapsedMs: elapsed,
    crowd: arena.teams ? { teams: arena.teams, swellA: swellLevel(arena.swells, elapsed, 'a'), swellB: swellLevel(arena.swells, elapsed, 'b') } : undefined,
    scene: { phase: 'battle', battleId: arena.battle.id, scroll: 0, fade: 0, hud: true, origin: 0, frame },
    battle: arena.battle,
  };
}

/** The viewer's own gambit decisions in a match, `${tick}|${action}` → the line that fired (sent only to that viewer). */
export type OwnDecisions = ReadonlyMap<string, string>;
export const ownDecisionKey = (tick: number, action: string): string => `${tick}|${action}`;

/**
 * Writes the viewer's own decisions into their events' `payload.gambitLineId` (the published log carries nobody's),
 * so the gambit cards light the line that really fired. Other actors' events are never touched. Returns `events`
 * itself when nothing changes, so the scene keeps the same battle.
 */
export function mergeOwnDecisions(events: ArenaEvent[], actorId: string, own: OwnDecisions): ArenaEvent[] {
  if (!own.size) return events;
  let merged: ArenaEvent[] | null = null;
  events.forEach((event, index) => {
    if (event.actorId !== actorId || event.payload?.['gambitLineId']) return;
    const lineId = own.get(ownDecisionKey(event.tick, event.action));
    if (!lineId) return;
    merged ??= [...events];
    merged[index] = { ...event, payload: { ...event.payload, gambitLineId: lineId } };
  });
  return merged ?? events;
}

/**
 * The stadium after the match, while the result shows: the scene's clock runs on (see TournamentPlayback.sceneNow),
 * everyone still standing rests in Idle (no swing, cast or stun held from the last moment), the fallen stay down,
 * the light stays where the match ended and the winners' fans keep cheering until the next match's pre-battle.
 */
export function tournamentAfterMatch(input: ArenaFrameInput, arena: TournamentArena, winner: 'a' | 'b' | null | undefined): ArenaFrameInput {
  const frame = input.scene.frame;
  const actors = frame.actors.map(actor => actor.deadAtMs !== null ? actor : { ...actor, anim: { base: 'Idle' as const }, cast: null, moving: null });
  return {
    ...input,
    battleElapsedMs: Math.max(0, arena.battle.endAtMs - arena.battle.startAtMs),
    crowd: input.crowd && winner ? { ...input.crowd, swellA: winner === 'a' ? 1 : 0, swellB: winner === 'b' ? 1 : 0 } : input.crowd,
    scene: { ...input.scene, frame: { ...frame, actors, vfx: [], feedback: [] } },
  };
}

/**
 * How many bombs from the stands have their fuse burning at `nowMs`: landed, not yet blown up, the match not over (a
 * bomb the end of the match defused stops there, like its picture). The fuse sound follows this count.
 */
export function burningBombs(battle: ArenaBattle, nowMs: number): number {
  if (nowMs >= battle.endAtMs) return 0;
  const at = (tick: number) => battle.startAtMs + tick * battle.tickMs;
  return tournamentBombs(battle).filter(bomb => at(bomb.landTick) <= nowMs && nowMs < at(bomb.untilTick)).length;
}

/**
 * The bombs from the stands blowing up in (afterMs, nowMs], as events for the sound and the crowd: one
 * `tournament_bomb_blast` per bomb (actor 'stadium'), whoever it hits, none for a bomb the end of the match defused.
 */
export function dueBombBlasts(battle: ArenaBattle, afterMs: number, nowMs: number): ArenaEvent[] {
  return tournamentBombs(battle)
    .filter(bomb => bomb.blasts)
    .map(bomb => ({ bomb, atMs: battle.startAtMs + bomb.explodesAtTick * battle.tickMs }))
    .filter(({ atMs }) => atMs > afterMs && atMs <= nowMs)
    .map(({ bomb }) => ({ tick: bomb.explodesAtTick, actorId: 'stadium', targetIds: [], action: 'tournament_bomb_blast', payload: { type: 'action', bombId: bomb.bombId, cell: { ...bomb.cell } } }));
}
