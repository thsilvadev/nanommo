# Tournament spectacle — design

Date: 2026-12-15 · Status: draft for approval · Base: `develop` @ 0e717542

## Intent

The tournament arena and the Idle Tournament flow already work and the user is happy with them. The goal now is to make a match **more beautiful and more fun to watch**: a camera that directs the fight, a crowd that reacts, characters that talk, a day-to-night clock, skill sounds, and a preparation screen that shows off the 40 fighters. Along the way: fix bots that never use skills, a visual glitch before the fade-to-black, two battle-engine rules (Blink Strike landing, cast interruption), and small betting/header UI gaps.

Success: a match feels like a broadcast — something worth leaving open to watch — and every class visibly plays its role (mages cast, daggers blink).

## Goals (user's numbered requests → package)

| # | Request | Package |
|---|---------|---------|
| 7 | Bots use their weapon skills (default gambit per weapon) | A |
| 8 | Arena must not flash before the fade-to-black | A |
| 10 | Tournament preparation lasts 200 s | A |
| 4 | Bet buttons in the colour of their team | A |
| 5 | Bettor names + amounts listed under each team in the betting window | A |
| 14 | Soul Tokens (ST) shown in the tournament top bar | A |
| 12 | Blink Strike landing rules | B |
| 13 | Casts interrupted by stun, silence or displacement | B |
| 1 | Cinematic automatic camera (angles, sweeps, close-ups) | C |
| 3 | Characters speak in speech bubbles (skills, items, quips), i18n | C |
| 9 | Day → sunset (90 s) → night with torches lit (120 s) | C |
| 2 | Crowd reactions (cheer on crit, boo on miss, gasp on AoE, roar on KO, random team cheers) | D |
| 6 | Skill sounds | D |
| 11a | Greatsword held with two hands, dragged at the waist, rising diagonal slash | E |
| 11b | Preparation showcase: 40 fighters in the empty lower corners, 5 s each, with "pre-fight" animations | E |

Packages ship in order A → E, each on its own branch, **merged into local `develop` at the end — never pushed** (user's decision). A and B are independent of each other and could swap.

## Non-goals

- No AI-generated crowd chants ("Blue team! Blue team!") for now — user chose ready-made sounds only. Chatterbox (MIT, pt-BR, fits the 6 GB GPU) is the recorded future path.
- No Mixamo or paid animation packs.
- No change to battle balance beyond the two rules in package B (no damage/SP/cooldown tuning).
- Bubbles, camera, crowd and night are spectator presentation; they never feed back into simulation.

## Anti-goals (would be a failure even if it "works")

- Anything client-side that changes battle outcomes, or uses `Math.random()` in the shared engine.
- A camera that cuts so often it's disorienting, or that overrides the viewer's manual `follow` choice.
- Crowd or bubbles spamming: every hit producing a sound or a line.
- Breaking grind battles: package B changes the shared engine and applies to grind **and** tournament (user confirmed), so it must keep determinism and the existing replay/queue contracts.

## Constraints (from the codebase)

- Server authority + determinism (Mulberry32, 500 ms ticks). The client animates from events/timestamps.
- Changes that alter future combat go through `BattleService.runFutureCombatMutation()` where applicable; an engine rule change affects already-queued grind battles only when they are regenerated — acceptable, no migration of queued rows.
- New/changed skill behaviour ships its VFX recipe in `vfx-recipes.ts` in the same change (`scripts/validate-visual-effects.js`).
- i18n is `LocaleService.t()` with an inline English-keyed `TRANSLATIONS` record (pt-BR/en-US).
- Free assets only; non-CC0 assets go in `UNLICENSED_ASSETS_README.txt`, CC-BY in `CREDITS.md`.
- Docs in step: `STATUS.md` entry per package, `ARCHITECTURE.md` decision for engine rules, `ENGINEERING_NOTES.md` for new traps. Migrations written, not run.
- Disk is tight (~14 GB free after deleting `apps/frontend/.angular`).

## Approaches considered

**Crowd audio.** (a) CC0 recordings (Freesound/Kenney) for cheer/boo/gasp/roar/bed **+** locally generated team chants with Chatterbox layered into a crowd; (b) CC0 recordings only. **User picked (b) for now.**

**Two-handed greatsword.** (a) Off-hand two-bone IK in code over the existing clips plus a procedural attack; (b) Mixamo "Great Sword" pack retargeted (licence forbids redistributing raw files; test-only); (c) the single CC-BY Sketchfab idle (no walk/attack). **User picked (a)**, with their own pose (below).

**Preparation showcase animations.** (a) Unused clips already in UAL1 (`Idle_Torch_Loop`, `Fixing_Kneeling`, `Spell_Simple_Enter`/`Idle_Loop`, `Idle_Talking_Loop`) **+** procedural additive layers for the rest; (b) only procedural; (c) paid UAL2 Source. **User picked (a).**

Everything else had one sensible way given the existing code (noted per section).

---

## Package A — fixes and betting UI

### A1. Default gambits per weapon (bots and unconfigured players) — #7
Root cause: every bot (and any player who never configured) gets `DEFAULT_TOURNAMENT_GAMBITS` (`apps/api/src/modules/tournament/tournament-loadout.ts:29`), which is potions → `attack`. Bots do learn skills (10 mastery points: node 1 to rank 5, then node 2 to rank 5) but nothing calls `use_skill`.

Replace with `defaultTournamentGambits(weaponCategory, ranks)`: potions first (unchanged), then weapon lines, then `foe_nearest → attack`. A `use_skill` line is emitted only for skills the actor actually has at rank ≥ 1 (players' mastery is rolled, so they may lack node 2). Condition/action shapes must match `gambit_catalog.json` and `targeting.ts` (`{id:'use_skill', params:{skillId}}`).

| Weapon | Lines after potions (priority order) |
|--------|--------------------------------------|
| dagger | `foe_furthest → blinkstrike` (**user's rule**), then attack |
| sword | `foe_nearest → power_strike`, then attack |
| greatsword | `foe_nearest → heavy_swing`, then attack |
| bow | `foe_nearest → violent_shot`, then attack |
| staff | `foe_nearest → fire_blast`, `foe_nearest → fire_ball`, then attack |
| rod | `ally_hp < 50% → light_of_heaven`, `foe_nearest → wisp_flow`, then attack |

Only the dagger line was specified by the user; the rest are my calls (simplest "use your skill when you can" pages). The engine already skips lines on cooldown / without SP, so ordering is enough. Applies at every use of `DEFAULT_TOURNAMENT_GAMBITS` (`tournament.service.ts:132`, `:214`, `:399`, `:434`). Shield/rune off-hands and multi-mastery players: builder's call (main-hand weapon decides). Unit test per weapon in `apps/api/test/` asserting a simulated bot emits its skill.

### A2. No arena before the black — #8
Today the curtain (`tournament-battle-intro.component.ts`) is created with the arena and its keyframe starts at opacity 0, so the stadium shows for ~1.5 s before going black. Change: the curtain is **fully opaque from its first frame** and covers the screen the moment the betting/bracket layout is left (including the `simulating` gap), then fades from black into the arena, then "Battle!". If the poll arrives late (the existing >4.5 s skip), skip straight to the arena without any flash.

### A3. Preparation 200 s — #10
`tournament.service.ts:139` `300_000 → 200_000`; bots still auto-lock 5 s in (`:198`, `<= 295_000 → <= 195_000`). Hoist into a named constant. Update any contract test that pins 300 s.

### A4. Team-coloured bet buttons — #4
Each side's bet button uses its team colour from `TOURNAMENT_COLORS` (`tournament-bracket.ts:1`), with readable text contrast (dark text on yellow/white, light on black/brown/purple…). Disabled/hover states derived from the same colour.

### A5. Bettors list — #5
Server: the `match` payload of `GET /tournament` gains `bettors: { [side]: Array<{ name: string; amount: number }> }` from `tournament_wagers` joined to `characters`, sorted by amount desc, available during betting and after. The synthetic house stake (`HOUSE_BET_ST`) appears as a localized "House" row when present. Client: under each team's bet button, a compact list "Name — 1,200 ST", scrolling if long. No migration expected (read-only query); add an index only if the query plan needs one (write the migration, don't run it).

### A6. ST in the tournament header — #14
The main game top bar already shows Soul Tokens (`play.component.html:19`); the tournament header (`tournament.component.html:5-32`) doesn't. Add the same `resource soul-token` chip (icon + `soulTokens | number`) next to the settings menu, fed by `character.character()` which the tournament already patches on balance changes.

---

## Package B — battle-engine rules (grind and tournament)

Both rules live in the shared engine (`packages/shared/src/battle-engine/group-simulator.ts`, plus `index.ts` if the 1v1 path duplicates the logic — builder checks which simulators run grind vs tournament and applies to all). Determinism preserved; new tests in `apps/api/test/` (node assertion scripts) and/or shared tests.

### B1. Blink Strike landing — #12
Today: paths to the nearest free cell adjacent to the target and teleports there. Damage is a guaranteed physical hit equal to an attack (that *is* the "true strike"; no follow-up buff — user confirmed, unchanged).

New landing order, relative to the line from the caster to the target ("front" = the target's cell neighbour facing the caster):
1. **behind** the target (opposite the caster)
2. **left** side, then **right** side (perpendicular)
3. **front**
4. any free **diagonal** — my call for a deterministic order: back-left, back-right, front-left, front-right
5. none free (or off-grid) → **Blink Strike fails like a Miss**: SP and cooldown are spent, no teleport, no damage. Recorded as a `use_skill` event with `hit:false` (and a `reason:'blink_blocked'`) so the client shows "Miss".

"Left/right" and diagonals are computed on the 10×10 grid from the caster→target direction snapped to the nearest of 8 directions (builder decides the exact snapping; must be deterministic and documented). Cells must be in bounds and unoccupied by a living unit. Client `arena-positions.ts` keeps the dash VFX; a failed blink plays the cast and a Miss number only.

### B2. Cast interruption — #13
Today nothing interrupts a cast: stun pauses it, silence only blocks new casts, push/knockback ignore it.

New rule: if a unit with a `pendingCast` is **stunned, silenced, or displaced by someone else** (`physical_push`, knockback or any forced move) before the cast resolves, the cast is **cancelled**:
- `pendingCast` cleared, event `cast_interrupted` recorded (`{skillId, cause:'stun'|'silence'|'displaced'}`).
- **No SP and no cooldown spent** (both are only charged at resolution today, `group-simulator.ts:138` — keep it that way).
- The unit re-evaluates its gambits on its next free tick and restarts the cast from zero if the same line still wins (silence will block it until it ends).
- Applies to players, bots and monsters alike.

Client: the cast bar breaks with an "Interrupted!" floating label (en/pt), animation drops out of CastLoop. Battle log line localized. VFX recipe entry if needed for the validator.

Docs: `ARCHITECTURE.md` decision entry ("casts are interruptible"), `SPEC.md` combat rules updated.

---

## Package C — spectator presentation in the arena

Tournament arena only unless stated (the grind arena shares components; nothing here should change grind visuals unless trivially shared, e.g. bubble component).

### C1. Cinematic camera — #1
Built on top of the existing auto mode (`arena-camera.ts`, heat-weighted hotspot). Manual `follow` mode is untouched and always wins.

A **shot director** picks shots from the event stream:
- *Wide* — whole fight (default, and after any close-up).
- *Orbit sweep* — slow yaw around the ring centre, 4–6 s, used during calm stretches.
- *Close-up* — 1.5–2.5 s tight framing on: crits, kills, big skills (`fire_blast`, `heavy_swing` AoE, `light_of_heaven`), a blink landing, a cast interruption.
- *Low angle* — on AoE impacts.

Manual input (my call): in `auto` mode, any viewer zoom/yaw/pitch input pauses the director for 10 s, then it eases back; `follow` mode always wins and disables the director.

Rules (my calls): minimum hold 3 s between cuts except for kills; at most one close-up per ~6 s; smooth eases (no hard cuts except kill close-ups); shot choice seeded by `matchId + tick` so all spectators see the same direction. Camera is clamped to never clip the stadium geometry.

### C2. Speech bubbles — #3
DOM overlay like the floating numbers (`arena-scene.component.ts`, projected head anchors). A bubble appears above a character with a short line, 1.8–2.5 s, fades.

Triggers: `cast_start` / `use_skill` (skill line, e.g. "Mighty Fire Blast… come destroy my enemies!"), `use_item` ("Aaah! Mega-elixir!"), occasionally on a crit or kill ("Take that!"), on low HP ("Not yet!"), on interrupted cast ("My spell!").

Anti-spam (my calls): per-character cooldown ~6 s, at most 2 bubbles on screen, skill/item lines always win over quips; line chosen deterministically from a pool (seeded by event index) so viewers see the same line. **Approval gate (user):** before implementing bubbles, send the user a table of every line → skill / item / trigger (en + pt) for approval.

**Chat speech (user's request):** when a fighter's owner sends a message in the global chat during their match, their character — if alive — says it in a bubble. It is never replaced or interrupted by other lines (that character's skill/quip bubbles are suppressed while it shows); it disappears early only if the character dies. Duration: user asked for 6 s; proposed refinement pending user confirmation: 6 s minimum, +1 s per 15 characters beyond 70, capped at 10 s, text cut at 120 characters with "…". Every client maps the chat sender's character id to a fighter in the current match and shows it on receipt (chat moderation already applies). Bubble is visually distinct (chat style) from skill lines.

Lines live in a new catalogue keyed by skill/item id plus generic pools, each with en/pt text resolved through `LocaleService`. Builder writes ~3 lines per active skill, ~2 per consumable family, ~10 generic quips.

### C3. Day → night with torches — #9
Driven by battle time from `TournamentPlayback.now()` relative to `startedAt` (so it matches the replay clock, not wall time):
- 0–90 s: current noon lighting.
- 90–120 s: sun lowers and warms (orange→red), intensity falls, sky dome gradient goes to dusk, crowd/props take on warm tint, fog darkens.
- ≥ 120 s: night — moonlight blue directional, low hemisphere, stars on the dome; **torches light up** (flame ignites over ~0.5 s each, staggered).

Torches are new props around the ring (and at the gate). Performance budget (my call): flames are emissive meshes + additive flicker sprites for every torch, but at most 4 real `PointLight`s (no shadows) shared across them. Night must stay readable: names, HP bars and VFX keep full contrast.

---

## Package D — audio

**Approval gate (user):** before wiring any sound, collect the candidate files in one folder and send the user its path to approve or decline each file.

### D1. Crowd reactions — #2
CC0 recordings (Freesound with the CC0 filter verified per file, Kenney), trimmed and normalised into `apps/frontend/public/assets/sounds/crowd/`, played via `game-audio.service.ts`:
- constant crowd bed (low volume loop) while a match plays;
- **cheer** on crit, **boo / "aww"** on a miss, **"ooh"/gasp** on AoE skills, **roar** on a KO, applause on victory;
- every 15–30 s a random **team cheer swell**, alternating sides at random. My call: at each match change the stands are re-dressed so ~35% of spectators wear side A's colour and ~35% side B's (scattered, both stands; the rest keep the neutral palette, Idle Lords included), by updating the instanced colour attribute in `stadium-crowd.ts`; a swell makes that side's fans jump/wave. No spoken chants (non-goal).

Rate limiting so reactions overlap gracefully (one reaction per ~1.2 s, KO always plays). Respects the existing volume/mute settings. Licences recorded in `CREDITS.md`/`UNLICENSED_ASSETS_README.txt` as needed. Gasp/"aww" may need cutting from a larger CC0 "sports crowd" file.

### D2. Skill sounds — #6
One cast sound (on `cast_start`, optional short loop for long casts) and one impact sound (on resolution) per active skill, from CC0 packs (Kenney RPG Audio / Impact Sounds, OpenGameArt CC0 RPG pack, Freesound CC0; any non-CC0 pack — e.g. Lentikula's itch.io spell impacts — only after checking its licence and tracking it). Mapped by skill id next to the existing per-weapon hit sounds. Plays wherever the existing battle hit sounds play (tournament, and grind if it already plays hit sounds there). Interrupted cast stops the loop and plays a short "fizzle".

---

## Package E — characters

### E1. Two-handed greatsword — #11a
User's pose, applied wherever the character rig shows an equipped greatsword (arena, tournament, character portrait, town):
- **Idle and walk:** both hands on the hilt at the waist, on the side **opposite the dominant hand** (right-handed → left hip; left-handed → right hip; `Character.dominantHand`, bots default to right). Blade hangs down and back, **tip dragging on the ground**.
- **Attack:** a **rising diagonal slash** — from the low dragging position up and across the body — replacing `Sword_Attack` for the greatsword only, keeping the existing attack timing so damage numbers stay in sync.

Implementation (approach a): weapon held by the dominant `hand_*` with a new greatsword grip pose; analytic two-bone IK on the other arm (`upperarm → lowerarm → hand`) to a second grip point on the hilt, with a pole vector and a blend weight (on for idle/walk/attack, off during hit/death). Arm/spine pose for the waist hold and the rising slash authored as procedural additive tracks over the existing clips. Blade-tip ground contact kept by a small pitch correction against the ground plane (no physics). Risk: elbow clipping the torso during the slash → small `spine_03` twist.

### E2. Preparation showcase — #11b
During tournament preparation, the two empty boxes beside the chat (lower-left and lower-right, ~198 px tall) each host a small three.js stage:
- left: the 20 fighters of the first 4 teams; right: the 20 of the last 4 (bracket order);
- both boxes run at the same time, one fighter per box at a time, **10 s each** (20 × 10 s = the 200 s preparation, **user's decision**); name, team colour and weapon icon under the model; cross-fade between fighters;
- a "pre-fight" animation chosen by weapon:
  - sword/dagger/greatsword: inspecting the blade (procedural wrist roll, head follows) or sharpening (`Fixing_Kneeling` + IK hand sliding along the blade);
  - staff/rod: "warming up" the staff (`Spell_Simple_Enter` → `Idle_Loop` + glow VFX on the staff tip);
  - bow: checking the string (left arm out, right hand plucks via IK);
  - fallback/variety: stretching (sine spine/shoulder twist), `Idle_Torch_Loop` holding the weapon up.

Weapon shown (**user's decision**): preparation keeps builds secret, so for other teams the showcase uses the fighter's `main` mastery category with a generic weapon of that type (no server/payload change); own team uses the real equipped weapon. A player who switches weapons during preparation may show the old type — accepted.

Uses the existing character viewer (three.js loaded on demand), one renderer per box, paused when the tab is hidden or the boxes are off-screen. If the 9th "Idle Lords" team is present in a title defence, it is not part of the 40 (my call; showcase only the drawn fighters). Hidden on narrow layouts where the boxes don't exist.

---

## Left to the builder

- Exact camera easing curves, shot weights and clamps.
- Exact bubble/quip texts (en + pt) within the rules above.
- Torch count and positions; sky/sun colour keys.
- Specific CC0 files chosen (with licence verified per file) and their loudness normalisation.
- Grid direction snapping for Blink Strike (documented + tested).
- Which simulator(s) need the engine changes and how tests are split between `packages/shared` and `apps/api/test`.
- Procedural keyframes for greatsword and showcase poses.
