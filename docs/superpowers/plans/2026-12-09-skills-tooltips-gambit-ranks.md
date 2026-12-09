# Skills, Tooltips and Gambit Ranks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement task-by-task in this session. Steps use checkbox syntax for tracking.

**Goal:** Deliver the approved balance changes, readable comparative tooltips, and selectable Gambit skill ranks in three separate commits.

**Architecture:** Keep balance in canonical catalogue snapshots and rank selection in action params. Use one shared per-action definition resolver for legality and execution; retain the existing tooltip overlay and authoritative combat mutation boundary.

**Tech Stack:** TypeScript, Angular, NestJS, TypeORM/PostgreSQL, deterministic shared combat engine.

**Spec:** `docs/superpowers/specs/2026-12-09-skills-tooltips-gambit-ranks-design.md`

## Global Constraints

- Three ordered commits; preserve unrelated work.
- Only Rod allocations reset; preserve all mastery levels and XP.
- One tick is 0.5 seconds; CTR reduces effective casting time.
- Stable skill IDs; preserve historical snapshots and replay outcomes.
- Natural-language descriptions; comparative rank values; localized and accessible tooltips.
- No migrations executed, live database mutations, push or deployment.

## Review Focus

- Old Light Wisp histories must still use their stored/legacy formula.
- A reset leaves saved Gambit lines intact, visible and warned.
- Selecting rank 1 must permit casting when rank 5 is unaffordable.
- Rank changes cannot bypass a skill's cooldown or mutate another line's definition.
- Narrow tooltips, long item comparisons and rank-zero previews must remain readable.

### Task 1: Balance and reset — commit 1

**Files:** `skill_trees.json`, frontend mirror, `packages/shared/src/battle-engine/group-simulator.ts`, legacy compatibility as needed, new migration under `apps/api/src/database/migrations/`, Gambit editor TS/HTML, queue rollout documentation, focused API/shared tests, consolidated spec and STATUS.

- [x] Add focused tests for Rod-only reset SQL with a QueryRunner fixture, the four exact cast durations, rank costs, zero cooldown at every rank and new/old Light Wisp snapshot outcomes.
- [x] Run the focused tests before implementation and record the expected failures.
- [x] Update the canonical skills with design values and snapshot-owned Light Wisp coefficients, synchronizing the frontend mirror with the established script.
- [x] Apply coefficient-driven damage in the active executor while preserving old-input defaults and legacy replay behavior.
- [x] Add the one-time Rod-only migration; verify level, XP and other categories are not updated.
- [x] Extend Gambit warning logic to distinguish missing learned rank from missing equipment, preserving saved actions.
- [x] Trace solo/shared queue recovery and document the concrete stopped-consumer rollout/rebuild sequence; if a missing invalidation hook is required, implement it through the existing authoritative boundary with focused coverage for started versus future entries.
- [x] Build shared/API/frontend, run focused regressions and diff hygiene; document outcomes and commit only Task 1 files and its docs.

### Task 2: Comparative tooltips — commit 2

**Files:** new focused tooltip presentation helper/component, `apps/frontend/src/app/features/character/character-page.component.ts` and `.html`, `apps/frontend/src/styles.css`, `apps/frontend/src/app/features/play/tooltip-position.directive.ts` where needed, affected skill tooltip callers, locale resources, focused tooltip specs, STATUS.

**Interfaces:** A presentation model contains title, rank, role/target/element, prose, comparative effects, resource metrics and prerequisites. It consumes catalog definitions and authoritative character stats; it never predicts combat outcomes.

- [x] Map every player skill effect to natural-language comparative content, including healing, damage, buffs, proc rates and passives; remove duplicated resource prose from presentation.
- [x] Implement the structured card and small accessible SVG/CSS metric icons in the approved order. Show cooldown zero and seconds for time.
- [x] Unify skill tooltip content across its existing entry points; retain monster-specific descriptions where player mastery does not apply.
- [x] Apply the shared responsive width and wrapping rules; reconcile crafting/item/status overrides and long-content access.
- [x] Add meaningful presentation regressions for healing visibility, natural-language formulas, rank-zero/pending/committed highlights, and zero cooldown visibility.
- [x] Run focused frontend checks/build and inspect desktop/narrow layouts where tools allow; report actual visual coverage, update docs and commit only Task 2 changes.

### Task 3: Per-action skill rank — commit 3

**Files:** new shared action-skill resolution helper, shared exports/types, `mastery-rewards.ts`, `index.ts`, `group-simulator.ts`, `targeting.ts` as needed, Gambit catalogue/mirror, API Gambit and combat-intent validation, Gambit editor TS/HTML/models, battle event/history types/formatters, focused API/shared/frontend tests and docs.

**Interfaces:** A shared action resolver consumes the learned skill definition, selected `skillRank` and learned passive modifiers and returns an independent rank-resolved definition or an unavailable result. Missing rank preserves the legacy learned-rank definition. Snapshot data retains the unresolved rank-scaling inputs required by the resolver.

- [x] Add tests for rank 1 versus learned rank 5 costs/effects, cheap-rank mana legality and fallback, integer/range/ownership validation, legacy missing rank, and cooldown sharing.
- [x] Add regression cases for two same-skill lines at different ranks, pending cast rank, reset/unavailable rank warnings, monster actions, and unchanged legacy histories.
- [x] Implement shared action-specific resolution without mutating learned definitions. Feed it into both legality and effect execution, including pending casts and supported legacy entry points.
- [x] Preserve rank-scaled cost inputs and passive discounts in snapshots, using selected active rank without downgrading unrelated passive ranks.
- [x] Validate explicit ranks against character mastery on page writes and deferred intent application; reject invalid writes before queue invalidation. Persist params in existing JSON.
- [x] Render combined `Skill name lv X` choices and serialize explicit skill ID/rank; retain unavailable saved choices visibly and warn. Preserve legacy absent-rank behavior until an explicit choice is made.
- [x] Include actual rank in new cast/action events and their history labels without changing old-event interpretation.
- [x] Run focused regressions, shared/API/frontend builds and diff hygiene; update specs/STATUS and create the third commit.

## Review and execution

Review the proposed design and plan before implementation as required by the invoked Superpowers workflow. Native execution in this chat is proposed; no additional delegation is required for implementation. Do not create a fourth product commit by mixing these tasks or sweep unrelated changes into commits.

Execution completed in the current chat. Detailed verification, review corrections and existing suite failures: `docs/validation/2026-12-09-skills-tooltips-ranks.md`.
