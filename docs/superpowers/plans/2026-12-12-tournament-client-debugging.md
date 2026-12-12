# Tournament client isolation and combat parity — debugging plan

> **For agentic workers:** Use superpowers:executing-plans to execute this plan task by task in a new session. Record evidence and commit each independently verified solution. Do not deploy or push without a request.

**Goal:** Isolate `/tournament` from the Play client and restore the existing Grind battle presentation and controls, while diagnosing combat timing from authoritative data.

**Architecture:** Keep the shared deterministic combat engine authoritative. Give Tournament its own authenticated route and client lifecycle, reusing the existing arena presentation layer rather than assembling a second incomplete renderer. Server Grind continues; hidden Grind/Town client renderers, loops and audio must stop.

**Tech Stack:** Angular, TypeScript, shared deterministic simulator, NestJS, PostgreSQL, existing WebGL arena and audio services.

**Spec:** `docs/superpowers/specs/2026-12-12-tournament-alpha-design.md`, supplemented by the requirements and findings below. Account-owned Soul Tokens are official; do not regress the account wallet integration.

## Requirements and evidence

- The user reports severe stutter, apparently simultaneous attacks, missing damage numbers/effects, missing mouse camera controls, broken animations, an apparently inactive archer, and Sierra Village sounds while watching Tournament.
- `/tournament` must be a top-level client destination, outside `/play`. Server-side ordinary Grind must continue. Preserve authentication, return navigation, browser notification navigation, preparation, Gambit editing and wagers.
- Reuse the Grind camera, animation, damage/effect and battle sound behavior. Do not add a live statistics/character HUD or redesign the combat engine.
- `features/play/tournament/tournament.component.ts::drawBattle` currently creates `createArenaRuntime` directly and feeds `arenaScene` with empty `selfId`/`mapId`, fixed `moveSpeed: 100`, and limited actor metadata. Compare this adapter against the Grind adapter; these are investigation targets, not all proven causes.
- `arena-scene.component.ts` owns mouse orbit/focus controls and floating feedback. Tournament bypasses that component. This is a confirmed presentation integration gap; audit other missing wiring before changing low-level rendering.
- `PlayComponent` starts `GameAudioService` from ordinary character/map state. Tournament is currently a child of Play, explaining why map audio can remain active.
- `tournamentActor()` DOES call seeded `tournamentAttributes()` for each fighter. Do not conclude that BOT stats are identical from one screenshot. Inspect the seed supplied at preparation freeze, actual frozen attributes, derived attack interval, tick quantization and events.
- There is an UNCOMMITTED selector stability fix in the originating worktree: `trackOption` and `trackBy` in the Tournament component. Preserve it, reproduce selection across polling and commit it independently if validated.
- Originating worktree: `/home/thiagopereira/.codex/worktrees/tournament-alpha/nanommo`, branch at authoring `codex/cash-tournament-integration`. Official checkout: `/home/thiagopereira/Documents/Projetos/nanommo`, `develop`. Inspect both statuses and divergence before work; do not overwrite other changes or assume remote state.

## Review focus

1. A Town-to-Tournament transition must release the Town canvas, animation loops and audio, and returning must mount exactly one of each required owner (Task 1).
2. Reloading or reconnecting midway through a fight must render current state without replaying all old sounds/floating damage (Tasks 2–3).
3. Independent random attributes may still produce equal quantized attack intervals; never fake timing offsets to make units look different (Task 4).
4. A remote participant/archer must be animated without relying on the viewer having a matching `selfId` (Tasks 2 and 4).
5. Polling, tab hide/show, context loss and repeated navigation must not accumulate timers, duplicated events, canvases or audio (Tasks 1–3 and 5).

## Task 1 — Isolate the Tournament route and measure client work

**Files:** `apps/frontend/src/app/app.routes.ts`, `features/play/play.component.{ts,html}`, `features/play/tournament/tournament.component.{ts,html,css}`, `core/game.store.ts`, `core/party.store.ts`, `core/town.store.ts`; inspect auth guards, browser notifications, `public/sw.js`, `shared/game-audio.service.ts` and all `/play/tournament` references.

- [ ] Capture a baseline using a representative 5v5 match: browser Performance trace, frame time/long tasks, active WebGL canvases, request/poll counts and lifecycle owners before/after route transitions. Keep diagnostics development-only; avoid per-frame console logging.
- [ ] Map providers and ownership: which singleton stores/sockets continue after `PlayComponent.ngOnDestroy`, which components own render loops, observers and audio. Identify necessary Tournament connections versus ordinary Grind/Town presentation work.
- [ ] Write route/lifecycle regressions: entering `/tournament` destroys the Play shell; direct authenticated load works; navigation back mounts one Play owner; repeat five times without accumulating polls/renderers. Assert actual start/stop effects, not only route string contents.
- [ ] Move the route outside Play children using the existing authentication policy. Retain minimal shared account/chat infrastructure only where needed. Make teardown/restart explicit for work currently tied to Play. Do not stop server Grind or globally disconnect a shared socket required elsewhere.
- [ ] Update navigation and notification/deep-link targets; preserve old `/play/tournament` as a redirect if required for already delivered notifications. Tournament must not require an active Town scene to initialize.
- [ ] Verify tests and repeat baseline trace. Commit `fix(tournament): isolate spectator client lifecycle`.

## Task 2 — Restore arena presentation, camera and animation parity

**Files:** `features/play/tournament/tournament.component.ts`, `features/play/arena/arena-scene.component.{ts,html,css}`, `arena-runtime.ts`, `arena.types.ts`, `arena-feedback-owner.service.ts`, `arena-actions.ts`; locate Grind battle-to-arena adapter and `shared/battle-hit-feedback.ts`.

- [ ] Capture one sanitized authoritative input/result and the corresponding Tournament API event sequence. Feed the same events to both presentation paths. Establish whether animation faults originate in event conversion, actor metadata, playback clock or rendering.
- [ ] Add regressions using melee, bow, caster, two character teams, death and skill fixtures: expected actor targets, animation action, projectile/effect and damage feedback must survive the adapter. Include characters on team B and no viewer participant.
- [ ] Reuse/extract the smallest existing arena presentation host needed by both screens. Preserve the grey square floor. Bring over mouse orbit, zoom, focus and event-to-screen feedback; do not duplicate the whole Grind component or create a second animation system.
- [ ] Audit `moveSpeed`, attack style/interval, equipment/refinement, skill metadata, current/maximum resources and identity against the authoritative snapshots and existing Grind adapter. Replace hardcoded values only with supported shared values. Avoid using HP bars/stat HUD as a substitute for damage numbers.
- [ ] Verify visuals in a real WebGL browser: damage/miss/heal/critical numbers, skills, arrows, hit reactions, death, mouse drag/zoom/focus. Include the user's archer case. Commit `fix(tournament): reuse complete arena presentation`.

## Task 3 — Tournament playback clock and audio ownership

**Files:** Tournament component/presentation host, `shared/game-audio.service.ts`, `shared/music-controller.ts`, `shared/login-music.service.ts`, existing arena feedback/audio consumers.

- [ ] Trace event tick → server start time → polling cursor → accumulated events → visual/audio playback. Check duplicate event inclusion, lost ticks, polling stalls, delayed host creation, clock offset and result boundary. Poll delivery cadence must not become attack cadence.
- [ ] Write fixtures for delayed/overlapping polls, mid-fight reload and repeated phase changes. Assert ordered once-only new feedback, current pose/position after catch-up, and no old sound burst on reconnect.
- [ ] Let Tournament explicitly own its ambience/music and battle event SFX through existing audio infrastructure. Respect current mute/volume/autoplay settings. Map ambience must stop when leaving Play; Tournament audio stops when leaving Tournament. Reuse appropriate existing battle tracks/assets; document asset choice instead of inventing an unspecified track requirement.
- [ ] Verify browser visibility pause/resume and context loss, plus live transitions preparation → betting → playing → result → next battle. Commit `fix(tournament): synchronize replay and own battle audio`.

## Task 4 — Diagnose BOT timing and archer participation at the engine boundary

**Files:** `apps/api/src/modules/tournament/{tournament-attributes,tournament-loadout,tournament.service,tournament-runner,tournament-worker}.ts`, `packages/shared/src/battle-engine/group-simulator.ts`, existing attack interval/weapon reach/Gambit implementations and group battle tests.

- [ ] For a fixed tournament seed, export per-actor ID, fighter seed, six attributes, AGI, derived attack timing, weapon, learned skills, Gambit and first ten action/move events. Compare actual BOT snapshots and timing. Keep full results private until settlement.
- [ ] Check that freeze calls use independent actor seeds, attributes are legal/frozen, allocation totals match the existing normalization, and snapshots carry the same combat fields as supported Grind character actors. Check whether all units legitimately share first-ready tick or tick-rounded cooldowns.
- [ ] Reproduce bow versus melee 5v5 with nearest-target attack Gambit. Follow the archer's range, movement, valid target, cooldown and damage events. Separate 'no attack produced' from 'attack not shown'. Include blocked/ineligible Gambit and dead target retargeting.
- [ ] Add failing deterministic regressions for confirmed defects, then make the minimal shared/adapter correction. Do not randomize presentation timing or change balance rules to disguise synchrony. If calculations are correct, retain them and record the evidence.
- [ ] Run existing tournament attributes/battle tests and group engine/parity tests plus the new case. Commit only a demonstrated combat fix, separately from rendering changes.

## Task 5 — Verification, regression evidence and handoff

- [ ] Validate the pending selector fix under multiple refreshes with newly deserialized option objects; selected gear and consumables stay selected, save survives refresh, definitive lock still works. Commit this independently.
- [ ] Run shared/API/frontend builds in dependency order, focused lifecycle/presentation/audio tests, and tournament PostgreSQL lifecycle against an isolated database. Preserve account wallet debit/refund/prize behavior. Do not point tests at production.
- [ ] In a real browser, record five navigation cycles and at least two consecutive fights with 10 characters: melee, bow and caster. Compare frame times and active owners to baseline. Confirm no hidden Town/Grind WebGL loops or ambient audio while watching Tournament and no retained Tournament loop after leaving.
- [ ] Check direct `/tournament` load, old deep link, browser notification navigation, returning to Grind, reconnect mid-match, muted audio and inactive tab. Verify server Grind continues independently.
- [ ] Record exact commands/results, performance measurements, remaining uncertainties and screenshots/trace locations in this plan. Build success alone is not proof of animation or performance correctness.
- [ ] Review diff and clean status. Keep commits per solution. If user authorizes integration, merge into official `develop` after checking its current state; do not push or deploy automatically.

## Useful commands

From the chosen worktree: `pnpm --filter @nanommo/shared build`, then `pnpm --filter @nanommo/api build`, then `pnpm --filter @nanommo/frontend build`. API focused tests use `node apps/api/test/<test-name>.test.js` against the fresh API build. `tournament-lifecycle.postgres.test.js` requires explicit `TEST_PG_SOCKET` and `TEST_PG_PORT` pointing at a disposable PostgreSQL instance. Discover frontend browser-test commands and current Chrome setup from the repository before running them.

## Completion evidence

### Scope and diagnosis

The implementation started from `887ddd79` and was rebased onto official `develop` at `05b03c81` after the combat VFX, Fire Blast and Ground Slam changes landed. The original worktree's gear-selector patch was retained as an independent commit. The later slot UI keys each equipment record by the same stable source ID.

The two user screencasts show the legacy Play side panels around the tournament and combatants clustered near the edges with little readable attack feedback. The old source projected the battle at delayed server time and passed a different clock to the renderer. An arrow could already be past its impact according to the renderer while still in flight according to the projection. The legacy route also bypassed the host that draws labels and floating numbers and owns the camera. Tournament now mounts the shared arena host, uses a single clock for the rig, field and HUD, and leaves the rest of Play unmounted. The names, life, mana and casts requested by the user are the existing overhead combat overlays. The square stage displays the same skill, consumable, status, hit and projectile VFX as Grind. Only combat effects play on the Tournament route.

A fixed seed exercised the actual preparation freeze and match-input construction. All ten frozen allocations were unique, totaled 520 across the six base attributes, and used distinct fighter seeds. Effective AGI ranged from 77 to 93 and attack preparation ranged from 10.28 to 10.92 ticks. All ten nevertheless first attacked at ticks 10, 23, 36, 49 and 62 in the mixed default-Gambit scenario. The integer tick and resolution lock explain the visible cadence. No timing offsets or balance changes were applied. In a separate bow-versus-melee 5v5, the team-B archer dealt 211 damage at tick 10, kept shooting within range, and selected another opponent at tick 76 after a KO. The illegal unlearned-skill Gambit produced no cast or attack without a legal fallback. Adding the normal lower-priority attack restored the archer's attacks. Sanitized fighter snapshots, learned skills, Gambits and initial actions are in the verification artifacts.

The replay buffers the published timeline for approximately 2.8 seconds at 500 ms ticks so the bow has time to draw before its authoritative hit. Late or overlapping polls preserve order and same-tick actions, and a depleted buffer holds the frame without repeating damage numbers. Returning to a fight uses past events for the pose, not as a queue of audio to replay. Settled results, payouts and the revised balance become visible after the last projected fall. A rare extreme sudden death restart uses the published formation and cancels any open casts. Arena models face their movement vector between cells and aim at their target's recorded cell when stationary. An existing Grind session keeps counting drops through a passive subscription without keeping its polling, battle projection or audio alive.

### Verification commands and artifact locations

The build used the installed workspace dependencies without fetching packages. From `packages/shared`, both `tsc` and `tsc -p tsconfig.esm.json` succeeded. From `apps/api`, `nest build` succeeded. From `apps/frontend`, `node ../../scripts/sync-frontend-data.js`, `node ../../scripts/validate-visual-effects.js` and `ng build` succeeded. The VFX validator covered 34 skills, 24 consumables, 22 statuses and six basic-attack definitions. The Angular build reported size-budget warnings.

The isolated PostgreSQL 16 run used a fresh Unix-socket-only cluster. `TEST_PG_SOCKET=<disposable socket dir> TEST_PG_PORT=55471 PGUSER=postgres node apps/api/test/tournament-lifecycle.postgres.test.js` covered preparation, 15 worker matches, retries, wagers, title defense, event publication and the legacy and match-scoped event cursors. The other `tournament-*.test.js` and `group-battle-*.test.js` scripts in `apps/api/test` passed in the same run.

Browser captures, DevTools traces, the local execution scripts, and the sanitized data are stored under `~/.codex/visualizations/2026/12/12/01a26944-5116-7dd1-9e87-6ee8cc16dde5/tournament/`. The baseline is `before-trace.json` and the final capture is `verified-trace.json`. The screenshots named `verified-fight.png`, `verified-damage.png`, `verified-focus.png`, `verified-match2.png` and `verified-preparation.png` show the main route states. The Chromium run used local HTTP and WebSocket fixtures driven by server-simulated events, and tested the service worker notification target separately in Node. It did not connect to the production game, send a physical push notification, or measure a hardware GPU. The context-loss fallback stops that canvas and resumes with a reload or the next fight. Background visibility was exercised by firing the browser visibility event with `document.hidden` changed. The bracket and focused fighter panels use the team colors and existing equipment images. Per-fighter portraits were left out to avoid adding concurrent model renderers.

### Final test results

The focused Chromium suite passed **332 tests**, including real WebGL, aiming across rows, VFX, replay time and audio. A general frontend run completed with **1,046 passes and seven failures**. All seven cases reproduced on unmodified `05b03c81` in separate runs. Five are the party-resource reconciliation mocks, one is the Gambit action-selector test, and one is the queued Gambit draft test. The baseline and final logs are included with the artifacts.

The final Chromium 159 run mounted one Tournament WebGL canvas and no Play, Town or Grind arena component. The baseline showed two WebGL canvases and kept Play mounted while viewing the match. Both captured 15 tournament requests during the recorded interval. The sampled rAF median was 83.3 ms in both runs. The baseline p95 was 100 ms and the final p95 was 150.1 ms with the full test suite active on the same machine. These are software-rendered traces from different builds and do not establish a hardware frame-rate improvement. The focused 600-event projection benchmark measured 0.018 ms per frame in the final run.

The browser harness passed five round trips, two consecutive 5v5 replay IDs, mouse orbit and wheel zoom, numerical keyboard focus, muted reload, the legacy deep link, context-loss fallback, and the visibility change path. It checked that the winning wallet balance arrived on screen after the final scene. It also equipped a shield, replaced it with a two-handed bow, selected a courtesy potion, crossed repeated polls, reloaded with the catalogue delayed, and completed lock-in. A separate browser check changed a Tournament Gambit to Use item (Self), selected the courtesy potion, verified the selection over multiple polls and inspected the saved request. The fixed-seed engine log supplies the archery and damage evidence independently of the visuals. The printed fixture output and screenshots can be reproduced with `REPO=… DIST=… OUT=… FIXTURE=… node browser-check.cjs`.
