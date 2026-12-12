# Proposal

## Why

Players asked for structures with an inside: the Outpost tower must become much wider with an interior that opens when you walk to its door (spec `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §2.3, §5.3 and §7). Kwaiouá's Pajé hut (S7) and later towns reuse the same system, so the building, its navigation and its reveal are shared, not Outpost-specific.

## What Changes

- **`building` obstacle kind** in `town_scenes.json`: `id`, `shape` (`rect` with `w`/`d`/`rot`, or `round` with `r`), `wallHeight`, `wallThickness` (default 0.5), `door { angleDeg, width }`, `style` (`tower`, `church`, `tavern`, `oca`, `house`) and `roofColor`.
- **Navigation:** `TownNav` (shared by the API and the client) blocks only the wall band (outer footprint + clearance down to the inner footprint − clearance), with a gap at the door; the interior is ordinary walkable ground. Smashing Spree vase cells exclude building interiors.
- **Validator:** a door must face screen-south (outward normal · (1,1)/√2 ≥ 0.707); every building needs an interior cell reachable from spawn; an NPC standing in a building needs `npcSpots.<id>.interior`; only quest givers (`quests.json` `giverNpcId`) may be interior NPCs, and `storage` never.
- **Meshes by style** (frontend): the `tower` style is a hollow three-tier shell with an arched door, a plank floor, a decorative spiral stair, barrels and crates, and a brazier with one shadowless warm point light.
- **Reveal:** when your own character is within 4 m of the door centre or inside the interior, the roof and camera-facing walls dither to ~0.15 (S5 dither, ~200 ms); they close beyond 4.5 m (hysteresis). Other characters never trigger it. A building whose interior holds your character on the first frame starts open.
- **Picking:** while a building is closed, its interior NPCs are not pickable in the scene and a click passes through a hidden shell; the "Talk to:" selector still opens any NPC.
- **Outpost:** the old `tower` (r 4) becomes `outpost_tower` (round, r 6.5, `wallHeight` 90, door at 45°). Storage stands outside, to the screen-right of the door; Mailbox and Father Marcelus outside on the left; three low-weight wander POIs inside; a `decor` skirt (dirt → sparse field, `extent` 64), a sparse ring of tufts, rocks, stumps and dead trees, and camp props outside the square (one palisade line, two tents, a cart) from three new procedural decor kinds (`palisade`, `tent`, `cart`).

## Impact

- Shared: `TownObstacle` building fields, `town-building.ts`, `TownNav` wall band, validator rules, `TOWN_DECOR_KINDS` (+ `palisade`, `tent`, `cart`).
- API: `DataService` passes quest givers to the validator; `smashing-spree.logic.ts` skips interior cells. No endpoint, protocol or schema change. No migration.
- Data: `town_scenes.json` (+ mirror), Outpost only.
- Frontend: `town-buildings.ts`, `town-interiors.ts`, `town-world.ts`, `town-runtime.ts` (reveal, `forceOpenBuilding`, interior-aware pick), `shared/scenery/scenery-geometry.ts` (camp kinds; the arena does not use them).
- Archive order: after `town-scenes-v2-foundation`.
