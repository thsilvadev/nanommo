# Spectacle D — crowd reactions and skill sounds

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline; the user forbade subagents).

**Goal:** Tournament matches get a crowd: a murmur bed, a cheer on critical hits, a roar on a kill, a surprised swell on area attacks, and a team cheer every 15–30 s, during which that team's fans in the stands jump. Ten skills and the Burn status get their own sounds, in the grind and in the tournament.

**Spec:** `docs/superpowers/specs/2026-12-15-tournament-spectacle-design.md` (D1, D2).

**Approved files:** the user chose them on 2026-12-15. The sources are in `~/Documents/Projetos/nanommo-sons-candidatos/`, outside the repo; the list is in Task 1.

## Global Constraints

- Only the approved files. Nothing for miss, team victory, announcer, casting or items.
- Burn uses one sound, whatever skill applied it (`fire_ball_C_feitico-fogo`).
- Crowd reactions play at most one per 1.2 s; a kill always plays. All sounds follow the existing volume and mute settings on the effects channel.
- The team cheer is deterministic per battle (seeded by its id): every spectator hears the same side at the same moment, and that side's fans jump.
- About 35% of the seats wear side A's colour and 35% side B's. They are re-dressed at each match; the rest keep the neutral palette.
- Assets are cut, normalised and encoded to WebM/Opus by a reproducible tool, with credits next to them (the Quendel files are CC-BY 4.0).
- The grind keeps its current rule: only the player's own character's events make sounds.
- Never push; merge into local `develop`.

## Review Focus

- A Fire Blast that burns four foes must not play the Burn sound four times in the same tick: one per tick.
- Tab hidden or tournament left mid-match: the crowd bed stops (`setTournamentEffectsActive(false)` already stops effects; the bed must stop too).
- Muting effects mid-match silences the bed at once.
- A battle shorter than 15 s: no team cheer, no crash.
- Reduced motion: the fans do not jump (the crowd time is already frozen under `calm`).

---

### Task 1: Asset tool and assets

**Files:**
- Create `tools/arena-assets/sounds/prepare-sounds.mjs` (Node + Playwright Chromium: decode → mono 48 kHz → cut → fade 120 ms → peak-normalise to −1 dBFS (crowd −3 dB) → realtime MediaRecorder `audio/webm;codecs=opus` 96 kbps).
- Create `apps/frontend/public/assets/sounds/tournament/{crowd,skills}/*.webm` and `apps/frontend/public/assets/sounds/tournament/CREDITS.md`.

**Cuts:**
- **Crowd:**
  - `bed_a` (24 s, steadiest window) ← 01-fundo A; `bed_b` ← 01-fundo B;
  - `crit_a` (3 s, loudest) ← 02 A; `crit_b` ← 02 B;
  - `ko_a` (5 s, loudest) ← 04 A; `ko_b` ← 04 B;
  - `swell_a` (7 s) ← 05 A; `swell_b` ← 05 B;
  - `aoe` (3 s) ← 06 A.
- **Skills (whole file, leading silence trimmed):**
  - power_strike, heavy_swing_whoosh, heavy_swing_impact, blinkstrike, violent_shot_release, violent_shot_hit, fire_blast_impact, fire_blast_explosion, light_of_heaven, wisp_flow, war_cry, magic_barrier, burn.

**Verify:** the tool prints duration and peak per file; every file is < 400 KB; total < 2 MB.

### Task 2: Skill sounds

**Files:** `shared/game-audio.service.ts` and `shared/game-audio.service.spec.ts`.
- Add `SKILL_SOUNDS: Record<string, Array<{ sound: SoundName; delayMs: number }>>`:
  - heavy_swing: whoosh at 0, then impact at +120 ms;
  - violent_shot: release at 0, then hit at +250 ms;
  - fire_blast: impact at 0, then explosion at +90 ms;
  - all other skills: a single sound at 0.
- An own (grind) or tournament `use_skill` with a mapped skill plays its sounds whatever the target. War Cry and Magic Barrier target self or allies, so it is not "hit only". A blocked Blink Strike plays nothing.
  - The mapped sounds replace the old Fire Blast, Wisp Flow and Light of Heaven sounds.
  - Fire Ball keeps `fire_hit_1`.
  - A skill without a mapping keeps the weapon hit sound.
- `status_applied` burn plays `burn`, at most once per (battle, tick).
- Spec:
  - War Cry on self plays `war_cry`;
  - Heavy Swing plays whoosh, then impact after 120 ms (fake timers);
  - Burn applied to 4 targets in one tick plays once;
  - a muted effects channel plays nothing;
  - power_strike in the grind plays `power_strike`, not `sword_hit_1`.

### Task 3: Crowd cues

**Files:** create `features/play/arena/stadium/stadium-crowd-cues.ts` and its `.spec.ts`.

```ts
export type CrowdCue = 'crit' | 'ko' | 'aoe' | 'swell-a' | 'swell-b';
export class StadiumCrowdCues {
  constructor(battleId: string);
  /** Events crossing now (playback.feedback). Returns the cue to play, if any (rate-limited). */
  onEvents(events: ReadonlyArray<{ action: string; actorId: string; payload?: Record<string, unknown> }>, nowMs: number): CrowdCue | null;
}
/** Team cheers: every 15–30 s from 8 s, alternating at random, seeded by the battle. */
export function crowdSwells(battleId: string, untilMs: number): Array<{ atMs: number; side: 'a' | 'b' }>;
```

- Cue rules:
  - `ko` → ko (always plays);
  - `crit: true` on an action → crit;
  - `cast` of fire_blast or heavy_swing, or a `use_skill` of heavy_swing → aoe.
- Rate limit: 1200 ms (kills exempt).
- Spec:
  - a kill within 300 ms of a crit still plays;
  - two crits 500 ms apart → one;
  - swells are 15–30 s apart and identical for the same id;
  - none before 8 s, none in a 10 s battle.

### Task 4: Crowd audio and stands

**Files:**
- `shared/game-audio.service.ts`: `startCrowd(bed: 'a' | 'b')`, `stopCrowd()`, `playCrowd(cue)`. The bed is a looped `HTMLAudioElement` at 0.35 × effects volume; mute and volume changes apply to it live.
- `tournament/tournament.component.ts`: one `StadiumCrowdCues` per battle. The bed (`a`/`b` by battle-id parity) plays while the arena plays; swells fire from `crowdSwells` against the battle clock.
- `arena/stadium/stadium-crowd.ts`: per-seat `fan` attribute (0 neutral, 1 side A, 2 side B; ~35%/35%, hashed by seat index) and `setTeams(colorA, colorB)`, which rewrites the fans' shirt colours. Uniforms `uSwellA`/`uSwellB` (0..1) make those fans jump.
- `arena/stadium/tournament-stadium.ts`: `update(nowMs, elapsedMs, crowd?: { teams: [string, string]; swellA: number; swellB: number })`.
- `arena-runtime.ts`: `ArenaFrameInput.crowd`.
- `tournament/tournament-arena.ts`: fills `crowd` from the match sides (team hex from the existing palette) and `crowdSwells` (swell envelope rises over 0.4 s, holds 5 s, falls over 1 s).
- Spec (stadium):
  - `setTeams` colours ~35% of the seats per side;
  - a swell value of 1 on A changes only A fans' uniform.
- Spec (audio): `stopCrowd` pauses the bed; muting while the bed plays sets its volume to 0.

### Task 5: Docs, merge

- STATUS entry, ARCHITECTURE note, and a line in ENGINEERING_NOTES ("sounds: approved list + prepare-sounds.mjs; Quendel CC-BY").
- Commit, merge into local `develop`, no push.
