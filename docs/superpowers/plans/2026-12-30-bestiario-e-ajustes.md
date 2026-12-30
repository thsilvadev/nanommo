# Bestiary and board round Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, natively, task by task.

**Goal:** Deliver the approved design of 2026-12-30 on branch `worktree-bestiario-e-ajustes`.

**Architecture:** Engine rules are versioned (`movementRulesVersion: 3`) so stored battles replay as written. The Bestiary is its own
Nest module written to by both battle settlements. Catalogue text is localized once, in `CatalogService`, so every screen reads the player's language.

**Tech Stack:** NestJS, TypeORM, Angular 18, three.js, node:assert scripts.

**Spec:** docs/superpowers/specs/2026-12-30-bestiario-e-ajustes-design.md

## Global Constraints
- Migrations are written, never run. No push, no deploy.
- Root JSON is the source; mirror with `node scripts/sync-frontend-data.js`.
- Changes to future combat go through `runFutureCombatMutation`.
- pt-BR sentences are whole and spoken; the English text is the key.
- Component CSS stays under the 6 kB budget.

## Review Focus
- A retried battle job must not count a kill twice.
- The kill cap must hold when one battle has several of the same monster.
- Searching with accents or capitals must find the same monsters.
- A target sealed in a corner by bodies must still be reached.
- A socket snapshot arriving before the equip answer must not hide the piece.

### Task 1: Engine — first reach and bodies
Files: `battle.service.ts` (combatStyle), `actors.ts`, `group-simulator.ts`, `targeting.ts`, `grid.ts`, `solo-adapter.ts`, `types/group-battle.ts`, `tournament.service.ts`, `shared-battle.service.ts`; test `apps/api/test/fallen-bodies.test.js`, `first-reach.test.js`
Produces: `occupiedCells(states, self, rules): GridPosition[]`, `findWalk(from,to,living,bodies,range)`
- [ ] Failing tests: walker goes around a body; sealed corner is still reached; escaped and servants free the cell; version 2 input is unchanged; melee first line + ranged later starts melee.
- [ ] Implement; run every engine test. Commit.

### Task 2: Concentration 50/65/80 — `skill_trees.json`, `bow-tree.test.js`. Commit.

### Task 3: Bestiary backend
Files: entity `bestiary-entry.entity.ts`, migration `1802100000000-Bestiary.ts`, `modules/bestiary/*`, both settlements; test `bestiary.test.js`
Produces: `BestiaryService.record(manager, characterId, {monsterId, killed}[])`, `GET /bestiary -> { entries: { monsterId, kills }[] }`
- [ ] Failing tests on cap, seen only, no query after five, flee; implement; commit.

### Task 4: Battle history of 30 — `battle.service.ts` limit, trim after settlement, party rows; test `battle-history-trim.test.js`. Commit.

### Task 5: Equipment desync — snapshots carry equipment; `game.store.ts` keeps an equipment revision; store spec. Commit.

### Task 6: Inventory of 80 and Storage move/sort — `account-expansions.ts`, `inventory.service.ts`, controllers; tests. Commit.

### Task 7: Push by type — `notifications.service.ts`, controller, party and social invitations; test. Commit.

### Task 8: Frontend layout — inventory shapes, character panel, windows, mailbox, storage, craft notice, settings. Commit.

### Task 9: Sounds — trims, gains, crit and miss. Commit.

### Task 10: Level-up effect — portrait, arena, town. Commit.

### Task 11: Bestiary page, lore, tooltip stats, monster hint. Commit.

### Task 12: Portuguese — catalogue locales, CatalogService, templates, API errors, layout check, copy review. Commit.

### Task 13: Docs, whole test sweep, production build, screenshots, fresh review. Commit.
