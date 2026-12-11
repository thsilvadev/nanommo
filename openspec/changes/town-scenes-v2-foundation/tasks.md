# Tasks

## 1. Data and validation

- [x] 1.1 `TownDecor` types, decor kinds, wanderer ids, screen helpers and validator rules (`town-decor-validate.test.js`, `town-scenes-catalog.test.js`).
- [x] 1.2 William removed from `npcSpots` and `npc_william` POIs; a wanderer with an `npcSpot` fails validation.
- [x] 1.3 Aramaia `decor.skirt` (`extent` 64), mirror synced.

## 2. Scenery

- [x] 2.1 Procedural geometries shared between arena and town (`shared/scenery/`); arena prints identical before/after.
- [x] 2.2 Instanced decor and the ground skirt; no decor shadows; shadow box = square + 8 m with decor; a town without decor unchanged (`town-decor.spec.ts`).

## 3. Fade, William, draw cap

- [x] 3.1 Dithered occlusion fade, only for your own character (`town-fade.spec.ts`, `town-runtime.spec.ts`).
- [x] 3.2 William wanders from `npcIds`; the click opens his menu and sends `{x, z}` 1.6 m short of him (`town-runtime.spec.ts`, `town-scene.component.spec.ts`, `town-roster.test.js`).
- [x] 3.3 Draw cap per device tier, LOD shadow / frozen pose, stress roster and perf overlay (`town-draw-cap.spec.ts`, `town-character.spec.ts`).

## 4. Proof

- [x] 4.1 Reproducible prints harness; Aramaia at max zoom at the 4 corners, 16:9 and 21:9, without the flat background.
- [x] 4.2 Perf table per town with 0 and 200 characters (`docs/validation/2026-12-town-perf.md`).
