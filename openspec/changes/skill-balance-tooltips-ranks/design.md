# Design

The approved product design is `docs/superpowers/specs/2026-12-09-skills-tooltips-gambit-ranks-design.md`; implementation tasks are recorded in the matching plan. Delivery uses three commits: balance/reset, comparative tooltips, ranked Gambits.

New Light Wisp coefficients are snapshot-owned, retaining legacy defaults for historical inputs. The Rod-only migration preserves other mastery categories and progression; existing recovery repairs orphaned delayed jobs after deleting only unstarted affected solo chains. Shared snapshots are created when encounters begin and remain immutable.

A shared action-specific resolver returns a separate definition for explicit skillRank, before SP legality checks and at execution. Unranked actions return their original learned definition. Skill-ID cooldown keys are shared by all ranks. API validation uses character-specific mastery and the applying transaction's manager for deferred intents.

The existing tooltip overlay hosts one Angular skill card. A pure presentation model supplies natural English/Portuguese effects and rank comparisons; monsters retain their own descriptions/multipliers. Common CSS limits width and height, and pointer/focus handoff allows long cards to be scrolled and dismissed.
