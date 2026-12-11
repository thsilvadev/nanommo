# Proposal

## Why

Towns end in a flat background colour at the 72×72 square's edge, tall buildings hide your own character, William stands still while every player walks, and the Town scene was never measured with the 200 characters the server can send. Later town sessions (Kwaiouá, Outpost, Sierra, Caelum) need a shared base for scenery around the square. Aramaia is the pilot: its dark ground is extended so the background never shows (spec `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §2.5 and §5).

## What Changes

- **`decor` in `town_scenes.json`** (optional per town): `skirt` (`extent` ≥ 64 m, `ground`, `fadeTo`), `zones` (polygon or ring, seeded scatter) and `props`. Visual only: never in `TownNav`, POIs or vases, and the API never reads it. Each kind is one `InstancedMesh` per town, built from the procedural scenery shared with the arena (`shared/scenery/`). Decor never casts shadows; with decor the sun's shadow camera grows only to the square + 8 m. A town without `decor` renders exactly as before. The shared validator checks the shape, `extent` ≥ 64 and refuses tall kinds inside the square.
- **Aramaia** gets only the skirt: `extent` 64, ground `#5e5242` / `#4a4034` (`stone`), `fadeTo` = its fog `#120d07`. No zones or props.
- **Occlusion fade.** Tall obstacles between the camera and your own character dither down to ~0.25 opacity in ~200 ms (4×4 Bayer discard, never `transparent: true`). Only your own character triggers it.
- **William wanders.** He has no `npcSpot` or `npc_william` POI; the client walks him with `town-wander.ts` from the seed `npc:william:<mapId>`, in every town whose `maps.json` `npcIds` lists him. Clicking him opens his menu at once and sends `town:move` with a `{x, z}` point 1.6 m short of his live position (the protocol has no `approach` form; the server is unchanged).
- **Draw cap per device tier** (`TOWN_DRAW_CAP`: desktop 200, mobile / weak GPU 60), nearest to the camera and to you first. Low-LOD characters cast no shadow and freeze their pose beyond 90 m. A dev-only stress roster (`?townStress=`) and perf overlay (`?townPerf=1`) measure it.

## Impact

- Shared: `TownDecor` types, `TOWN_DECOR_KINDS`, `TOWN_WANDERER_NPC_IDS`, screen-direction helpers, validator rules (decor shape; a wanderer must have no `npcSpot`).
- Data: `town_scenes.json` (+ mirror): William's spots and POIs removed (earlier in the branch), Aramaia `decor.skirt`.
- Frontend: `shared/scenery/` (extracted from the arena), `town-decor`, `town-world` (skirt, decor, fadeable clones, shadow box), `town-fade`, `town-runtime` (wanderers, fader, draw cap, LOD), `town-character` (LOD shadow / frozen), `town-draw-cap`, `town-stress`, `town-perf`, `town-scene.component` (`npcIds`, wanderer click).
- Tools: `tools/town-assets/preview/shoot-town.mjs` (reproducible prints, `--aspect`, `--gpu --perf`).
- API: none. No migration.
- Archive order: after `town-living-scene-3`.
