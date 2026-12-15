# NanoMMO onboarding and guide implementation plan

> Use superpowers:executing-plans for inline implementation and validation.

**Goal** — Teach the first trip and explain consequential game rules where they matter.

**Architecture** — Angular signals persist first-trip completion per character. Existing UI and authoritative game updates drive contextual feedback. Shared formulas power the attribute preview.

**Stack** — Angular, TypeScript, NestJS, Three.js, Karma.

**Spec** — docs/superpowers/specs/2026-12-15-onboarding-guide-design.md

- [ ] Verify a new character, repeat visits, skipped guidance, failed travel and explicit replay. Integrate a single non-modal hint with the existing City/Map control and the Green Grounds 0 tile. Add a bilingual Guide accessible in game and replace connection tips.
- [ ] Add context to Hunt, Gathering, food, travel, party and Gambits. Keep market delivery guidance in the existing purchase flow. Validate the hunger interaction against the normal inventory action.
- [ ] Derive attribute deltas using the shared stat calculator with the same equipment inputs as the persisted snapshot. Check fractional critical chance, accuracy penalties and the absence of unchanged rows.
- [ ] Connect the existing quest discovery state to NPC markers and preserve discovery when an action has yet to be read. Verify moving NPCs, occlusion and selection.
- [ ] Add Gear rules, item guarantees and local tournament decision copy. Verify the presentation against tournament attribute and betting tests.
- [ ] Run targeted frontend and backend tests, production build, diff review and local develop merge. Verify the merge commit in the main checkout.
