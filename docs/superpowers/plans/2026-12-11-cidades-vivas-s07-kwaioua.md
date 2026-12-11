# S7: Kwaiouá Taba, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Kwaiouá Taba into a moonlit clearing in a dense, varied rainforest:
- white moonlight;
- a bonfire **4× bigger** whose warm light fills about 80% of the town;
- the ground darkening toward the forest;
- beautiful trees replacing the low-poly `tall_tree`;
- Pajé Piatã inside the biggest oca.

**Architecture:** This session is mostly data in `town_scenes.json`: lighting, campfire scale, decor zones, a `building` for the oca, and a new `giant_tree` obstacle kind. The code changes are a lighting preset tweak, the giant tree mesh (reusing the S5 scenery geometries), ember particles, and the `oca` building furnishing.

**Tech Stack:** three.js, shared town catalogue, Node contract tests.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §6

## Global Constraints

- Preconditions: S5 (decor, fade, harness) and S6 (`building`) are merged.
- Copied from the user's request:
  - lots of trees, a dense and diverse forest ("use your creativity and outdo yourself");
  - the ground grows **darker and darker** toward the outer reaches;
  - global light **whiter, like moonlight**;
  - the bonfire **4× the size, at the same spot** (36,36), with its own light reaching almost the whole town, so the moonlight is barely noticeable in the central 80%;
  - only the non-walkable parts stay as dark trees.
- The user's taste, from the arena iterations (memory *arena-near-layer-3d*): they like the giant buttressed *sapopema* trunks, the dark sky and the bushes near the walkable area. They dislike long thin-trunk trees ("não quero mais dessas") and trees stretched only in height; trees grow uniformly. Dense undergrowth is a forest trait, which suits this town.
- Decor diversity: at least **6** kinds in the forest band.
- Campfire light: **no shadow**. The moonlight is the single shadow caster.
- Pajé Piatã (a quest giver) stands **inside** the biggest oca (`building`, style `oca`, door `angleDeg: 45`). Storage, Mailbox, Father Marcelus and the Oracle stay outside, near the fire.
- Budget (S5): scenery ≤ ~400k triangles, measured. `debug-logs/` is never committed. Stage files by path.

## Review Focus

- **Characters near the forest edge in the dark:** the hemisphere floor of 0.4 (`town-world.ts`) must keep them readable. Check `max_*` prints with stress 50.
- The **bigger fire blocks the path**: every POI around it must move out, and the validator's reachability must still pass. The test lives in Task 3.
- **The oca door hidden behind a giant tree:** the door must be visible from the default camera. The print in Task 3 shows `self:` at the door.
- A **giant tree inside the square** hiding a walking character: the S5 fader must cover `giant_tree`, so add it to the fadeable kinds. The test lives in Task 1.
- **Embers** must not keep animating when the scene is inactive (`setActive(false)`); they run in the world `update`, which the stopped loop already skips. Confirm in the runtime spec, Task 2.

---

### Task 1: The `giant_tree` obstacle kind

**Files:**
- Modify: `packages/shared/src/town/town-scene.types.ts` (`TOWN_OBSTACLE_KINDS` gains `'giant_tree'`; it's a circle footprint with `r` = trunk radius plus buttresses, default 1.6)
- Modify: `packages/shared/src/town/town-nav.ts` (`DEFAULT_RADIUS.giant_tree = 1.6`)
- Modify: `apps/frontend/src/app/features/play/town-scene/town-world.ts` (`case 'giant_tree'`), `town-fade.ts` registration (fadeable)
- Test: `apps/frontend/src/app/features/play/town-scene/town-world.spec.ts` (create it if absent), and `apps/api/test/town-scenes-catalog.test.js` (kind accepted)

**Interfaces:**
- Produces: a `giant_tree` mesh built from `sceneryGeometry('trunk')` (the buttressed sapopema), scaled **uniformly** by `height/ARENA_TRUNK_HEIGHT_M` (30 m; exported from `arena-prop-layout.ts`, re-exported by the S5 scenery module), plus a crown of 3–5 flattened dark-green lumps (`#1f3a24`..`#2d4a2a`, varied per tree by `houseVariation`-style hashing of x,z). The crown sits high enough that the default camera sees the trunk base. Optional `variant: 0..2` changes the crown shape.

- [ ] **Step 1: Write the failing spec**
  - `buildTownWorld` with one `giant_tree` produces an `obstacle:giant_tree` group whose bounding box height is about `height` (±10%).
  - Its x/z extent equals its y extent divided by the trunk aspect: proves uniform scaling.
  - It is registered fadeable.
- [ ] **Step 2:** `npx ng test --include='**/town-world.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement the shared kind and the mesh.
- [ ] **Step 4:** Build shared and run the spec plus `node apps/api/test/town-scenes-catalog.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/ apps/frontend/src/app/features/play/town-scene/town-world.ts apps/frontend/src/app/features/play/town-scene/town-fade.ts apps/frontend/src/app/features/play/town-scene/town-world.spec.ts
git commit -m "feat(town): árvore gigante (sapopema) como obstáculo"
```

### Task 2: Moonlight, the big fire and embers

**Files:**
- Modify: `apps/frontend/src/app/features/play/town-scene/town-world.ts`
  - The `night` palette is cooler.
  - The campfire builder scales stones, logs and flames by `r` (it already reads `r`; confirm the flames scale too, not just the ring).
  - Add an ember emitter for campfires with `r ≥ 3`: 40–80 additive points rising and fading, positions a pure function of the clock, so they're deterministic.
- Create: `apps/frontend/src/app/features/play/town-scene/town-embers.ts` (+ spec)
- Test: `town-runtime.spec.ts` (inactive scene → embers don't advance)

**Interfaces:**
- Produces: `emberPositions(nowMs: number, count: number, r: number): Float32Array` (pure); a `TownEmbers` class with `update(nowMs)` and `dispose()`.

- [ ] **Step 1: Write the failing spec**
  - `emberPositions(t)` is deterministic.
  - Every ember is within `r` horizontally and rises from y≈0.5 to ≤ 6 before it recycles.
  - The count stays constant.
- [ ] **Step 2:** `npx ng test --include='**/town-embers.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-embers.ts apps/frontend/src/app/features/play/town-scene/town-embers.spec.ts apps/frontend/src/app/features/play/town-scene/town-world.ts apps/frontend/src/app/features/play/town-scene/town-runtime.spec.ts
git commit -m "feat(town): fogueira grande com brasas subindo"
```

### Task 3: The Kwaiouá catalogue

**Files:**
- Modify: `town_scenes.json` (`map_kwaioua_taba`), then sync the mirror
- Modify: `apps/frontend/src/app/features/play/town-scene/town-buildings.ts` (dress the `oca` style: a thatch dome, a low wall of vertical poles, the Pajé's table with gourds and herbs reusing his `NPC_VISUALS` props, hanging leaf bundles)

Values. These are starting points: tune them from prints and keep the reasons in the commit message.

- `lighting`:
  - `preset: 'night'`, `ambient: '#9fb2d9'`, `ambientIntensity: 0.32`;
  - moon `sun: { color: '#dfe8ff', intensity: 0.55, dir: [-0.35, -1, -0.25] }`;
  - `points: [{ x:36, z:36, color:'#ffb060', intensity: 3.2, range: 40 }]`. That's about 0.8 × the half-diagonal of 51. Raise the intensity until the central 80% reads warm and the moon only shows at the forest edge.
- `fog`: `{ color: '#06100c', near: 42, far: 105 }`.
- `ground`: grass, `base '#3f6a30'`, `accent '#335a28'`.
- `obstacles`:
  - campfire `r: 4.8` (4 × 1.2), same x/z;
  - the 34 `tall_tree` become about 14 `giant_tree` (heights 14–22, uniform scale, `r` 1.4–2) spread around the clearing ring, leaving the huts' fronts and the paths to the exits open;
  - the hut at `(29.88, 21.22)` (screen north-west of the fire) becomes `{ kind:'building', id:'oca_paje', style:'oca', shape:'round', r: 4.2, wallHeight: 2.2, door:{ angleDeg: 45, width: 2 }, x: 29.88, z: 21.22 }`, the biggest oca. If it collides, move it outward along the same bearing;
  - the other 7 huts stay `hut`.
- `npcSpots`:
  - `paje_piata` goes inside `oca_paje` with `interior: 'oca_paje'`, facing the door;
  - `father_marcelus`, currently at (36, 38.2), moves out to about 6.5 m from the fire's centre;
  - the oracle, storage and mailbox keep their positions if they're clear of the bigger fire; otherwise move them outward;
  - the 4 fire POIs move to radius ≈ 6.5.
- `decor`:
  - `skirt { extent: 64, ground: grass '#22401c'/'#1b3517', fadeTo: '#050c08' }`;
  - zone `understory`: `ring { inner: 0, outer: 10 }`, kinds `sprout`, `fern`, `bigleaf`, `flowers`, `tuft`, dense;
  - zone `forest`: `ring { inner: 6, outer: 40 }`, kinds `trunk` (scale 0.9–1.4, `minGap` 7), `tree` (dark tint, scale 1.2–1.8), `bush`, `shrub`, `mossrock`, `stump`, `bigleaf` (large, scale 1.5–2.5: the "giant leaves");
  - zone `silhouettes`: `ring { inner: 36, outer: 64 }`, `trunk` and `tree` only, sparse, lost in the fog;
  - low kinds (`sprout`, `flowers`, `fern`) are also allowed sparsely inside the square, along the hut walls;
  - add 6 explicit `props` of kind `tree` at chosen spots around the clearing edge, documented in the commit as "macaw perches" for S12.

- [ ] **Step 1:** Edit the catalogue, sync it, and run `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node scripts/validate-town-scenes.js && node apps/api/test/town-scenes-catalog.test.js && node apps/api/test/town-building.test.js`. Expected: PASS.
- [ ] **Step 2:** Take prints: `node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s07 map_kwaioua_taba default max_n max_s max_e max_w close self:33,24 --stress=50`. The `self` shot stands at the oca door. Read them and check:
  - the centre reads warm and the edges cold;
  - no flat background anywhere;
  - at least 6 visible vegetation kinds;
  - the oca opens with the Pajé inside;
  - every outside NPC is visible.
- [ ] **Step 3:** Iterate on the values until Step 2 passes. If anything looks off and the user is available, send them the prints.
- [ ] **Step 4:** Measure with `?townPerf=1` (0 and 200 characters) and append to `docs/validation/2026-12-town-perf.md`. If the town is over budget, lower `density` in `forest` first.
- [ ] **Step 5:** Write the `STATUS.md` entry and an `ARCHITECTURE.md` line (Kwaiouá: night preset, the campfire as the main light without shadow, `giant_tree`).
- [ ] **Step 6: Commit**

```bash
git add town_scenes.json apps/frontend/public/data/town_scenes.json apps/frontend/src/app/features/play/town-scene/town-buildings.ts docs/validation/2026-12-town-perf.md STATUS.md ARCHITECTURE.md
git commit -m "feat(town): Kwaiouá Taba ao luar, floresta densa e fogueira grande"
```
