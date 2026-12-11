# Cash Shop and Emblems Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement and track these tasks.

**Goal:** Deliver account-owned wallet, expansions and emblems, a 24-hour Cash Shop, and the requested town and crafting fixes.

**Architecture:** Persist account entitlements and wallet, serialize paid mutations with existing character and item locks, expose authoritative limits to all consumers and reconcile projections. Reuse the existing appearance creator, moderation, town roster and localization systems.

**Tech Stack:** NestJS, TypeORM/PostgreSQL, Angular, shared TypeScript, Socket.IO.

**Spec:** `docs/superpowers/specs/2026-12-11-cash-shop-emblems-design.md`

## Global Constraints

No merge, deploy or live migration execution. All UI copy in Portuguese and English. Starting ST is a one-time temporary introductory grant, not recurring income. Entitlements survive character deletion. Immediate purchase effects are server-authoritative and atomic.

## Review Focus

- Simultaneous purchases cannot overspend, exceed caps or double-apply.
- Item grants concurrent with capacity purchases never duplicate or lose items.
- Deleting and recreating a character cannot reset wallet or purchases or regrant ST.
- Stale AutoParty invites cannot form a party in town or transit.
- Unauthorized appearance edits, names and emblem selections cannot be persisted.

### Task 1: Baseline and town behavior

**Files:** `packages/shared/src/town/town-wander.ts`, `apps/api/src/modules/party/party.service.ts`, related tests, craft modal files.

- [x] Establish project build and focused test baseline.
- [x] Add behavior tests for 30-second manual movement pause, AutoParty town/transit suspension and leader departure, then implement and rerun.
- [x] Keep craft session progress visible while scrolling recipe list; verify cooking and profession variants and small displays.

### Task 2: Account state and migration

**Files:** `apps/api/src/database/entities/user.entity.ts`, `character.entity.ts`, new migration, `character.service.ts`, `town.service.ts`, DTOs and tests.

- [x] Test preservation of existing balances, no repeat initial grant, recreation and Oracle spending against account wallet.
- [x] Implement forward-only migration, account ownership and atomic introductory grant, maintaining a consistent lock order; do not execute migration.
- [x] Project account balance and capacities to client and rerun focused tests.

### Task 3: Shop and capacity safety

**Files:** new shop module, shared DTOs, inventory, mail, equipment, quest, battle, town and party services, Angular navbar/shop and localization.

- [x] Test all prices, caps, failures, duplicate requests and concurrent purchases and item grants.
- [x] Implement atomic account-owned expansions, then audit and replace fixed capacity checks across all item paths and dynamic grids; enforce purchased gambit slots in all mutation paths.
- [x] Add globally accessible shop, translated confirmations and current limits; verify real-time updates and regressions.

### Task 4: Name and stylist

**Files:** shop service/controller, character service, creator components, town presence and frontend localization.

- [x] Test invalid, prohibited, existing and unchanged names, and forbidden appearance modifications; ensure no charge on failure.
- [x] Implement atomic paid rename and hair/color editing with creator preview and server-side field restrictions; refresh views and verify.

### Task 5: Emblems

**Files:** account and character entities/migration, shared projections, town roster, Character UI, grind and town nameplates, original SVG, locale catalog.

- [x] Test migration grant, ownership across recreation, equip/unequip, rejecting unowned emblems and roster updates.
- [x] Implement emblem selection and translations, pre-alpha medallion and tooltip in the specified displays; verify UI and tests.

### Task 6: Integration and delivery

**Files:** `SPEC.md`, `ARCHITECTURE.md`, `STATUS.md`, OpenSpec change and relevant engineering notes.

- [x] Run targeted tests, concurrency checks, shared/API/frontend builds and OpenSpec validation; review failures and confirm affected UI.
- [x] Document migration, decisions, exact verification and limitations; review final diff and prepare isolated branch for merge without merging.
