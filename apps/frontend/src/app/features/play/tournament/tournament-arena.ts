import { portraitEquipment, portraitHandTypes, portraitRefinement } from '../character-portrait';
import { projectArenaBattle } from '../arena/arena-actions';
import { arenaLook, type SharedActorLook } from '../arena/arena-battle';
import type { ArenaFrameInput } from '../arena/arena-runtime';
import type { ArenaActorDef, ArenaBattle, ArenaCell, ArenaEvent, ArenaTeam } from '../arena/arena.types';

interface TournamentArenaActor {
  id: string; team: ArenaTeam; name: string; position: ArenaCell; selectedEmblem?: string | null;
  hp: number; maxHp: number; sp: number; maxSp: number;
  moveSpeed?: number; basicAttackDamageType?: string; equippedWeaponTypes?: string[];
  passives?: string[];
}

export interface TournamentArenaMatch {
  id: string; startedAt: string; deadline: string; endsAt?: string; tickDurationMs?: number;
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
}

export function tournamentArena(
  match: TournamentArenaMatch,
  fighters: FighterLook[],
  item: (id: string) => { weaponType?: string } | undefined,
): TournamentArena {
  const fighterById = new Map(fighters.map(fighter => [fighter.id, fighter]));
  const weapons = new Map<string, string[]>();
  const actors = match.actors.map((actor): ArenaActorDef => {
    const fighter = fighterById.get(actor.id);
    const gear = fighter?.gear ?? [];
    const handTypes = portraitHandTypes(gear, item);
    const look = fighter?.look ? arenaLook({
      ...fighter.look, equipment: portraitEquipment(gear), refinement: portraitRefinement(gear),
    }, { handTypes: () => handTypes }) : null;
    weapons.set(actor.id, actor.equippedWeaponTypes ?? [handTypes.main, handTypes.off].filter(type => type !== null));
    return {
      id: actor.id, team: actor.team, name: actor.name, kind: 'character', monsterId: null, look, selectedEmblem: actor.selectedEmblem,
      start: actor.position, hp: actor.hp, maxHp: actor.maxHp, sp: actor.sp, maxSp: actor.maxSp,
      moveSpeed: actor.moveSpeed ?? null,
      passives: actor.passives,
      attackStyle: actor.basicAttackDamageType === 'ranged' || handTypes.main === 'bow' || handTypes.off === 'bow' ? 'bow' : 'melee',
    };
  });
  return {
    weapons, visuals: new Map(actors.map(actor => [actor.id, actor])),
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
  return {
    region: 'green_grounds', visuals: arena.visuals, battleElapsedMs: Math.max(0, nowMs - arena.battle.startAtMs),
    scene: { phase: 'battle', battleId: arena.battle.id, scroll: 0, fade: 0, hud: true, origin: 0, frame },
  };
}
