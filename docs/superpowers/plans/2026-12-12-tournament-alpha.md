# Tournament Alpha Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for sequential implementation and verification.

**Goal:** Deliver continuous, observable and wagerable 5v5 tournaments without disrupting Grind.

**Architecture:** A tournament module owns lifecycle and immutable clone snapshots, a separate worker process simulates matches with the shared deterministic engine, and the main API owns Soul Token wagers and settlement. Persist versioned inputs, outcomes and deadlines for recovery.

**Tech Stack:** NestJS, TypeORM/PostgreSQL, Redis presence, Node worker process, Angular, shared TypeScript battle engine.

**Spec:** `docs/superpowers/specs/2026-12-12-tournament-alpha-design.md`.

## Global Constraints

- One match at a time; 500 ms battle tick; 5 minute preparation and battle limit; 60 second betting window; 10 second results; 30 second champion celebration.
- Existing characters get tournament Gambit copied from the active Grind page in migration; new characters use normal defaults.
- Never mutate original Grind equipment, inventory, Gambits, combat state or mastery through tournament simulation.
- Snapshot inputs and version messages; all wallet and lifecycle transitions are recoverable and idempotent.

## Review Focus

- Lock-in then item sale or upgrade: frozen build remains unchanged.
- Server restart during betting or payout: no lost wager or duplicate payment.
- BOT-only champions: prize carries forward, then reaches the next qualifying champions.
- Empty or invalid Gambit and early stalemate: tournament remains resolvable via sudden death.
- Reconnecting spectator or delayed worker: no future match outcome leaks during betting.

## Tasks

- [ ] **1. Contracts and persistence:** Define versioned tournament, team, participant, match, snapshot and wager contracts, entities and forward migrations. Add tournament Gambit migration and default character initialization; enforce separation from Grind. Verify migration on existing/new characters, including null active Gambit.
- [ ] **2. Selection and preparation:** Implement deterministic weighted drawing, BOT filling, defending champion reservation and early lock-in, randomized legal Mastery allocation including unspent points, equipment snapshot and independent loadout, courtesy validation, timeouts and build reveal. Verify all eligibility, source ownership, races, alerts and lock-in invariants.
- [ ] **3. Battle adapter and worker:** Adapt group battle for two character teams, seeded level-99 normalization, independent Gambits and courtesy inventory, early stalemate, alternating pure-damage sudden death and extreme sudden death. Run simulations in a separate worker process, persist events and results; test determinism, five actors per side, retry and worker failure.
- [ ] **4. Lifecycle and realtime:** Persist and recover formation, preparation, betting, battle, 10-second result and 30-second celebration. Implement bracket, first champion and subsequent frozen champion defense; deliver selection and one-minute blue chat/browser notifications. Verify repeated jobs, deadlines, reconnect and no future-event leakage.
- [ ] **5. Wagers and rewards:** Implement authoritative pool wagering with balance locking, configurable 2% rake, integer conservation, no-winner and one-sided refunds, cancellation, idempotent match settlement and champion-prize carryover. Test concurrent bets and retry/restart payout exactly once.
- [ ] **6. Player UI and rendering:** Add tournament navigation, preparation HUD (equipment incl. storage, randomized mastery, courtesy items and Gambit selector), team-only lock indicators, flashing validation, public build reveals, wager panel and match results; render 5v5 on large grey square with existing Grind camera. Validate localization and reconnect flows.
- [ ] **7. End-to-end verification and rollout:** Exercise complete tournament including second tournament title defense, selection, bets, sudden death, crash recovery and Grind isolation. Measure worker CPU/memory; update OpenSpec, operations and migration documentation; run relevant shared/API/frontend builds and targeted tests.

## Initial development — 2026-12-12

- Tournament Gambit has a separate table, ownership-scoped API, active-page migration and new-character initialization. Rank validation uses the skill catalogue for tournament pages so randomized Mastery can be represented, while Grind continues to require learned ranks.
- Deterministic helpers exist for weighted participant selection, level-99 attribute allocation and pari-mutuel pool calculations. They are not yet connected to tournament persistence, queues, wallet transactions or presentation.
- Migration was exercised against an isolated PostgreSQL instance; focused API and regression tests passed. Deployment migrations have not been run.
- Subsequent implementation connected those rules to the PostgreSQL lifecycle, simulation worker, wallet transactions and Tournament screen.

## Alpha configuration and verification

The API runs the continuous lifecycle when `TOURNAMENT_ALPHA_ENABLED=true`. Apply the two forward migrations to the target database first. `TOURNAMENT_RAKE_BPS` defaults to 200. During the alpha, each character has one immutable wager per match. Integer payouts use largest remainders and deterministic tie-breaking. A match gets three worker attempts before refunding its wagers and ending that tournament early. The defending champions and any unawarded prize carry forward.

The API uses a PostgreSQL advisory lock for progression and claims pending matches directly from PostgreSQL. The match row serves as the durable queue and records the attempt lease. Run one API instance for the alpha unless the deployment intentionally shares the same PostgreSQL and Redis. Any API instance can recover outstanding deadlines. The simulation runs in a child process with no wallet access. The spectator endpoint only streams events through the current tick and publishes the winner at settlement.

Local checks use the shared build, API build, Angular compiler, focused tournament and group-battle tests, and the tournament lifecycle integration test with an isolated PostgreSQL socket. Run `TEST_PG_SOCKET=... TEST_PG_PORT=... node apps/api/test/tournament-lifecycle.postgres.test.js` against a disposable PostgreSQL database. Browser push requires the existing VAPID setup and a granted subscription.

Verified the preparation rules, both migrations, bracket progression, 15 worker matches, title defense, interrupted simulation recovery, wager retry and result visibility in PostgreSQL. Shared, API and Angular production builds were exercised. Browser push delivery and visual inspection in a live game session remain separate environment checks.
