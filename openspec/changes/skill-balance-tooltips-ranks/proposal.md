# Change: Skill balance, comparative tooltips and selectable Gambit ranks

## Why
Staff/Rod skills require new combat values and Rod prerequisite order. Skill tooltips need consistent readable descriptions and rank comparisons. Players need to choose lower learned ranks in Gambits to trade combat power for SP efficiency.

## What Changes
- Rebalance the four Staff/Rod active skills and reset only existing Rod allocations with a one-time data migration.
- Add consistent natural-language comparative skill cards, resource icons and common responsive tooltip limits.
- Persist optional explicit skillRank in Gambit JSON and validate/use it for action cost and effects; preserve unranked legacy behavior.
- Keep historical combat inputs compatible and invalidate unstarted affected solo projections during the stopped-consumer migration/reconciliation rollout.

## Impact
Affected: canonical/frontend skill and Gambit catalogues, shared combat and solo event projection, API Gambit/deferred-intent validation, Rod mastery data migration, Angular tooltips and editor. No schema change for Gambit JSON. No migration execution or production deployment included.
