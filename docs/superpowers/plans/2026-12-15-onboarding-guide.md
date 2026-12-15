# NanoMMO onboarding and guide implementation plan

> Use superpowers:executing-plans for inline implementation and validation.

**Goal** — Teach the first trip and explain consequential game rules where they matter.

**Architecture** — Angular signals persist first-trip completion per character. Existing UI and authoritative game updates drive contextual feedback. Shared formulas power the attribute preview.

**Stack** — Angular, TypeScript, NestJS, Three.js, Karma.

**Spec** — docs/superpowers/specs/2026-12-15-onboarding-guide-design.md

- [x] Verify a new character, repeat visits, skipped guidance, failed travel and explicit replay. Integrate a single non-modal hint with the existing City/Map control and the Green Grounds 0 tile. Add a bilingual Guide accessible in game and replace connection tips.
- [x] Add context to Hunt, Gathering, food, travel, party and Gambits. Keep market delivery guidance in the existing purchase flow. Validate the hunger interaction against the normal inventory action.
- [x] Derive attribute deltas using the shared stat calculator with the same equipment inputs as the persisted snapshot. Check fractional critical chance, accuracy penalties and the absence of unchanged rows.
- [x] Connect the existing quest discovery state to NPC markers and preserve discovery when an action has yet to be read. Verify moving NPCs, occlusion and selection.
- [x] Add Gear rules, item guarantees and local tournament decision copy. Verify the presentation against tournament attribute and betting tests.
- [x] Run targeted frontend and backend tests, production build and diff review before integrating into local develop.

Validation covered 88 frontend tests in Chromium, 10 API test files, a production frontend build and an API build. The broader city run lost its Chromium connection; the targeted run included the town-scene component and map controls.
