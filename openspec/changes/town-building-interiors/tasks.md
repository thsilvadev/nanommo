# Tasks

## 1. Shared navigation and validation

- [x] 1.1 `building` kind, wall band with a door gap in `TownNav`, `buildingContains` / `buildingDoorCenter` helpers (`town-building.test.js`).
- [x] 1.2 Validator: door faces screen-south, reachable interior, interior tag, quest-giver-only interior NPCs, Storage never inside (`town-building.test.js`).
- [x] 1.3 Smashing Spree vase cells exclude building interiors (`town-building.test.js`).

## 2. Meshes

- [x] 2.1 Building meshes by style; tower shell, arched door, plank floor, spiral stair, barrels, crates and a shadowless brazier light (`town-buildings.spec.ts`).

## 3. Reveal and picking

- [x] 3.1 `TownInteriors`: own character ≤ 4 m from the door or inside opens, > 4.5 m closes; open on the first frame when already inside (`town-interiors.spec.ts`, `town-runtime.spec.ts`).
- [x] 3.2 Interior NPCs not pickable while closed; clicks pass through a hidden shell (`town-runtime.spec.ts`).

## 4. Outpost

- [x] 4.1 `outpost_tower` (r 6.5, height 90, door at 45°), Storage / Mailbox / Father Marcelus outside by the door, interior wander POIs, decor skirt, ring and camp props (`palisade`, `tent`, `cart`) (`town-scenes-catalog.test.js`, `validate-town-scenes.js`).
- [x] 4.2 Prints (door, inside, far away, max zoom at the four corners) and perf with 0 and 200 characters (`docs/validation/2026-12-town-perf.md`).
