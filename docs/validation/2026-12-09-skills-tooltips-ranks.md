# Skill balance, tooltips and ranked Gambits — validation

## Passing checks

- Shared TypeScript CommonJS/ESM builds; API Nest build; frontend production build. Existing Angular component CSS-budget warnings remain.
- `rod-staff-balance.test.js`: exact casts, rank costs, zero cooldown, prerequisite reversal, coefficient-driven damage and legacy snapshots. Migration SQL recorded through an isolated QueryRunner; no database connection/migration execution.
- `gambit-skill-rank.test.js`: lower-rank SP legality/healing, invalid ranks, missing-rank compatibility, pending casts, independent same-skill choices, shared cooldown, discount applied once, immutable input and solo cast history rank.
- `gambit-skill-rank-validation.test.js`: owner-specific learned-rank limits, invalid/noninteger/string/null ranks, nested/inline params and legacy missing-rank behavior.
- `skill-tooltip-presentation.test.js`: all player skill families have natural-language effects; healing and costs compare ranks; monster-specific descriptions survive; Blinkstrike range is Any and default melee range is 1.
- Existing direct Node regressions passed: `group-battle-engine.test.js`, `elemental-replay-compatibility.test.js`, `gambit-persistence-regression.test.js`, `gambit-item-target.test.js`, `battle-queue-recovery-lifecycle.test.js`, `party-action-interceptor.test.js`, `party-intent-clock.test.js`.
- ChromeHeadless focused suite: 9/9 passed across `gambit-editor.skill-rank.spec.ts`, `skill-tooltip.component.spec.ts`, `combatant-portrait.component.spec.ts`, `gambit-editor.selector.spec.ts`, `arena-performance.spec.ts`.
- Strict OpenSpec validation for `skill-balance-tooltips-ranks`; `git diff --check`.

## Complete frontend suite

Executed all 822 tests in ChromeHeadless after the review fixes: 816 passed, 6 failed.

Five failures are existing fixture mismatches in `party-resource-refresh.spec.ts`, all throwing at the unchanged `PlayComponent.ngOnInit` because the mock lacks a service `.load()` dependency:

1. reads personal resources once after reconnect, with the battle resync also bound;
2. reads nothing for teammate regeneration notices;
3. a regeneration notice in the same burst does not cancel the read a bare event still needs;
4. applies the pushed snapshot instead of re-reading characters and inventory;
5. reloads personal snapshots after a party action and releases the subscription on exit.

Both that test file and `play.component.ts` were byte-for-byte equal to `develop`; they were not changed in this work.

The sixth failure was `arena-performance.spec.ts`: measured 0.155 against a strict threshold below 0.15 while the full suite and builds were running. The same test subsequently passed with the focused tests (9/9 overall). No timing threshold was relaxed.

The initial full run additionally exposed the intentionally changed pointer-handoff expectation and missing mocks in the new rank tests. Those were corrected and the final full run has no failures in those tests. The review also caught the initial selector in the condition block; the actual action selector now has a tested combined rank list and retains its saved selection after reset.

An additional old direct test, `gambit-sp-below.test.js`, fails on the removed `self_sp_below_percent` alias. Its `evaluateCondition` implementation is unchanged from `develop`; current editor migration uses canonical `self_sp` conditions. This unrelated legacy test was not changed.

## Review and visual scope

A fresh reviewer inspected the whole diff. Fixed findings: monster descriptions incorrectly interpreted as player formulas; selected rank dropped from solo casting events; focus departure from floating tooltips; misplaced rank selector. Focused regressions cover the fixes. No unresolved important review finding remains.

Inspected a standalone desktop tooltip preview generated from the presentation model and shared CSS. Actual Angular DOM tests verify rank highlighting, resources, option selection, pointer/focus handoff and viewport-aware placement. No logged-in game/browser session or production inspection was performed; the preview is not an end-to-end screenshot.

## Operational scope

All three commits are local on `codex/skill-balance-tooltips-ranks`. No migration executed, database mutated, branch pushed, merge or deployment performed. Follow `docs/deployment/2026-12-09-rod-balance.md` later with consumers stopped. A pending migration intentionally blocks normal API startup until the guarded migration procedure is completed.
