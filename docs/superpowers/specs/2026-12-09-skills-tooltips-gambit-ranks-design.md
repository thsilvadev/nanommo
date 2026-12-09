# Skills, tooltips and selectable Gambit ranks

Status: approved by the user and implemented in three ordered commits; see docs/validation/2026-12-09-skills-tooltips-ranks.md.

## Intent and delivery

Deliver three ordered commits: (1) Staff/Rod balance, Rod-only allocation reset and missing-skill warning; (2) comparative tooltips and shared width limits; (3) selectable active-skill ranks in Gambits. Preserve existing work and keep migrations unexecuted. No deployment.

## 1. Balance and Rod reset

- Fire Ball: base cast 6 → 10 ticks (3 → 5 seconds).
- Fire Blast: base cast 12 → 16 ticks (6 → 8 seconds).
- Light Wisp (`wisp_flow`): base cast 4 → 12 ticks (2 → 6 seconds); raw damage becomes half Magic Attack plus 20 per active rank, removing the current-SP bonus. Keep its stable ID and existing cost/cooldown.
- Light of Heaven: base cast 10 → 8 ticks (5 → 4 seconds); SP cost 30 per rank; cooldown zero for every rank. Remove the existing rank-specific cooldown override, which otherwise takes precedence.
- Rod node 1: Light of Heaven, maximum rank 5, no prerequisite. Rod node 2: Light Wisp, maximum rank 5, requiring Light of Heaven rank 5.
- CTR reduces effective cast duration; use seconds for player-facing time. One tick is 0.5 seconds.
- Preserve Light of Heaven's current healing: 50 per active rank plus 1% of the target's maximum HP for each complete 20 Magic Attack of the caster. Cap actual recovery at missing HP. Shadow targets receive this amount as pure damage.
- One new forward-only TypeORM data migration sets `skillRanks = {}` and `spentSkillPoints = 0` only where `weaponType = 'rod'`. Preserve row identity, level, XP and every other category. TypeORM migration tracking prevents repeat resets; never put this reset in application startup.
- Keep saved Gambit actions. Show an explicit warning when their skill is no longer learned; the combat evaluator skips those actions. Other legal lines remain usable.
- Preserve existing immutable battle replays. Light Wisp's new coefficients must be stored in new skill snapshots, with legacy defaults for old snapshots; changing a hard-coded formula for all histories would change old outcomes. Audit both the V2 executor used for new solo/group encounters and the legacy executor used for old histories.
- During rollout, rebuild only unstarted affected encounters through the existing authoritative queue/reconciliation boundary, accounting for both solo and shared encounters. Started battles retain their original inputs. SQL resetting mastery alone does not refresh queues. Document the concrete operator sequence before deployment; do not silently discard retained jobs or award results twice.

## 2. Comparative tooltips

Chosen approach: structured comparative cards, inspired by the supplied Dota references, using the existing game palette. A compact current-rank-only card was considered; the user chose comparative values to support allocation decisions.

Shared order:
1. Name and selected rank / maximum rank.
2. Active/passive, target, damage/healing role and element where relevant.
3. A short natural-language description of the action.
4. Effect values across ranks, highlighting the selected rank; distinguish pending allocations from committed ranks. At rank zero, keep all values visible without implying the skill is learned.
5. Resource row, consistently ordered: SP, cooldown, base cast time, range. Use small local SVG/CSS icons: blue square for SP, clock for cooldown, cast symbol, green expanding arc for range. Icons also have accessible text. Show zero cooldown explicitly; omit inapplicable passive metrics.
6. Prerequisites and special rules.

Use natural language, not code or `floor()` notation. Examples:
- Light Wisp: “Deals Holy magic damage equal to half your Magic Attack, plus 20 / 40 / 60 / 80 / 100.”
- Light of Heaven: “Restores 50 / 100 / 150 / 200 / 250 HP, plus 1% of the target's maximum HP for every complete 20 Magic Attack you have.” State that healing is limited to missing HP; omit the Shadow interaction from displayed tooltip copy.

Use human-readable names such as Magic Attack rather than internal field names. Separate effect explanations from resource metadata; avoid repeating SP/cast/cooldown in prose. Compare rank-dependent proc chances, durations and costs as appropriate for every player skill. Tooltips describe deterministic base effects, not predicted target-specific final damage. Apply existing English/Portuguese localization conventions.

Apply a common desktop width bounded by `clamp(280px, 15vw, 360px)` and available viewport space. This is a proposed implementation choice: strict 15vw would be about 194px at the supplied viewport. Reconcile item/crafting/status overrides with the shared cap. Preserve item comparisons, refinement content, keyboard focus, Escape dismissal and viewport-aware placement. Narrow viewports must wrap, remain on-screen and allow long content to be read.

## 3. Selectable skill rank in Gambits

Chosen approach: a combined skill-and-rank option, e.g. `Light of Heaven lv 1`, `Light of Heaven lv 2`. A separate level selector adds another field to each already dense line. Enumerate only active skills and ranks 1 through the character's learned rank; retain existing target restrictions.

Store `skillId` and integer `skillRank` in the action's JSON params. No schema migration is needed for these JSON fields. Accept the existing nested and inline parameter shapes. Validate ownership, active skill identity and learned-rank limits on the server, including deferred combat intents at application time.

The selected rank controls the action's cost, damage/heal, proc chance, duration, cooldown and other rank-dependent behavior. It does not replace learned mastery globally or weaken unrelated passives. Resolve the selected definition before mana legality checks and again consistently for cast resolution. Pending casts retain the chosen rank. Two lines using the same skill at different ranks must not mutate each other's definitions.

Cooldown remains keyed by skill ID across ranks; choosing another rank cannot bypass it. The player must afford the selected rank. Never silently substitute another rank. Unlearned/unavailable actions show a warning and are skipped, allowing normal Gambit fallthrough.

Compatibility decision proposed by implementer: actions saved before this feature, without `skillRank`, retain the current maximum-learned-rank behavior. Explicit new choices stay pinned even if the character learns more ranks. If a later reset leaves an explicit rank unavailable, keep its saved value and label, warn, and skip until corrected or relearned. Keep monster actions and historical inputs without rank metadata compatible. Include used rank in new cast/action events so history can identify it.

## Verification and constraints

Use focused meaningful tests for Rod-only migration scope, preserved XP/levels, zero cooldown override removal, Light Wisp new versus historical snapshot behavior, rank-specific costs/effects, insufficient-mana fallthrough, shared cooldown, two independent rank choices and invalid API requests. Build shared before consumers; run API/frontend builds and relevant existing regressions. Review tooltip layout at desktop and narrow widths if a browser is available; otherwise report visual verification limits explicitly. Do not claim screenshots or tests that were not performed.

Document startup implications of a pending migration: the API startup gate requires migration application before normal consumers can resume. Migration execution and production rollout require a later explicit operator action.
