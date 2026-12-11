# S8: Sierra Village, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Sierra around a real town square:
- the Green Grounds meadow floor;
- a screen-aligned square paved with creamy herringbone blocks;
- pastel-roofed houses facing the square;
- the church to the north, the bar to the south-west, the garden with the Oracle to the north-east, Uncle Phillip's bistro to the south-east, and Loren with the mailbox to the north-west;
- the well and bell in the centre, bunting, flower boxes, clotheslines, wheat fields with a windmill, and a stream with a wooden bridge.

**Architecture:**
- The arena's meadow shader becomes a shared scenery module, used by both the arena (unchanged) and a new town ground pattern `meadow`.
- The square is its own plane, with a tiled procedural herringbone texture.
- New furniture obstacle kinds (tables, benches, garden beds, an open shed, water) and decor kinds (windmill, wheat, coop, bridge, bunting, clothesline).
- Houses gain `roofColor` and `front`.
- The tavern and church `building` styles (from S6) get furnished.
- The layout itself is data in `town_scenes.json`, written in screen coordinates through `townScreenToWorld` in a generator script, so it can be reviewed and changed.

**Tech Stack:** three.js (GLSL `onBeforeCompile`), the shared town package, Node scripts and contract tests.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §8; reference `docs/superpowers/specs/assets/2026-12-11-cidades-vivas/ref-sierra-piso-praca.png`

## Global Constraints

- Preconditions: S5 and S6 are merged.
- **Screen directions** (spec §2.1). The square is **screen-aligned**: its edges point to the screen cardinal directions and its corners to the diagonals. It is centred on the town centre (36,36), about **26 m** a side on screen (tune it).
- Zones (user):
  - **North:** the church (`building` style `church`, door `angleDeg: 45`, facing the square). Father Marcelus stands **outside** on the church steps; he gives no quest.
  - **South-west:** the bar (`building` style `tavern`, door facing screen-down). **Cecília is inside** (she gives a quest). **Storage is outside** on the terrace. Many tables with chairs in that part of the square.
  - **North-east:** a small garden with traditional square benches and flowers. The Oracle is there.
  - **South-east:** Uncle Phillip, with different tables and chairs: round, **with tablecloths**.
  - **North-west:** Loren (forge under an open shed) and the Mailbox.
  - **William** wanders (S5).
- Houses: every **front faces the square**, every house a **different pastel roof colour**. Palette: `#e8cf7a`, `#d98c7f`, `#9cc79a`, `#8fb3d9`, `#b59ad1`, `#e8a96b`, `#7fc4bf`, `#d9a3bd`, with no colour repeated on neighbours. Houses on the square's screen-south side are ≤ **4.5 m** tall, and the S5 fade covers them.
- Extras the user chose: (a) the well with its bell in the centre of the square, keeping the bell animation; (b) bunting across the square; (c) flower boxes on windows and clotheslines between houses; (d) wheat fields and a windmill outside the square; (e) a stream with a wooden bridge.
- Paving: creamy pastel herringbone blocks, tones `#efe3c8` / `#e6d6b4` / `#d9c7a1` with fine joints.
- Floor outside the square: the Green Grounds meadow (`apps/frontend/public/assets/arena/green_grounds/ground.webp` plus the `meadow` dry patches `{ dry: '#caa44e', cover: 0.33, scale: 9 }` from `arena-scenery.ts`), inside the square's surroundings and in the skirt, with dirt paths to the exits.
- **The Smashing Spree runs in Sierra**: `placeVases` must still fit **500** vases at spacing 1.2 (`town_events.json`) for any seed. Otherwise it throws at event start.
- The arena must stay pixel-identical after the meadow extraction.
- A chicken coop prop goes outside the square, in the skirt, behind a fence, for S11. Record its position in the commit message.
- `debug-logs/` is never committed. Stage files by path.

## Review Focus

- **Smashing Spree with the new furniture:** `placeVases` must succeed for 20 different seeds with the new Sierra. The test lives in Task 6.
- **Clicking Cecília from the terrace** while the bar is closed does nothing, but "Talk to:" still opens her (S6 behaviour). Clicking **Storage on the terrace** always works. Task 6 prints `self:` at the bar door and on the terrace.
- **Tables and benches** are obstacles: wanderers must not walk through them, and POIs must not sit on them. The validator catches blocked POIs; the test lives in Task 6.
- **The bridge:** a click on the far bank must route over the bridge, not fail. The test lives in Task 6 (`nav.path` crosses the bridge cells).
- **Herringbone shimmer** at the max zoom-out (aliasing on the paver texture): mipmaps and anisotropy must be set. Checked in Task 3 with the `max_*` prints.

---

### Task 1: Shared kinds and fields for Sierra

**Files:**
- Modify: `packages/shared/src/town/town-scene.types.ts`, `town-nav.ts` (default radii), `town-scene-validate.ts`
- Test: `apps/api/test/town-decor-validate.test.js` (extend), `apps/api/test/town-scenes-catalog.test.js`

**Interfaces:**
- Produces:
  - `TOWN_OBSTACLE_KINDS` gains:
    - `'table_set'`: a circle, `r` default 1.3, a table with chairs, `variant: 'tavern' | 'bistro'` (bistro means a round table with a checkered cloth);
    - `'bench'`: a rect;
    - `'garden_bed'`: a rect, low, with flowers;
    - `'shed'`: a rect open forge roof on 4 posts; its footprint blocks;
    - `'water'`: a rect that blocks and renders a water surface.
  - `TownObstacle` gains `variant?: string`, `roofColor?: string` (houses and buildings), `front?: 'n'|'s'|'e'|'w'` (houses: the local side carrying the door and windows, same convention as `stairs`) and `flowerBoxes?: boolean`.
  - `TownSceneDef.ground` gains `square?: { cx: number; cz: number; side: number; rot: number; pattern: 'herringbone'; tones: [string, string, string] }` and `paths?: { points: [number, number][]; width: number; color: string }[]`, and the pattern union gains `'meadow'`.
  - `TOWN_DECOR_KINDS` gains `windmill`, `wheat`, `coop`, `bridge`, `bunting`, `clothesline`.
  - Inside-square decor allowed kinds gain `bunting`, `clothesline` and `bridge`: thin or overhead, they never hide the town.
- Validator:
  - `variant` values are known per kind;
  - `ground.square.side > 0` and the square lies inside the town;
  - `roofColor` is a hex colour;
  - `front` is one of n/s/e/w.

- [ ] **Step 1: Write the failing tests.** The new kinds are accepted. A bad variant is rejected. A `square` with `side: 0` is rejected. A `table_set` blocks its circle in `TownNav`, and `water` blocks its rect.
- [ ] **Step 2:** Build shared and run `node apps/api/test/town-decor-validate.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run the same test plus `node apps/api/test/town-scenes-catalog.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/ apps/api/test/town-decor-validate.test.js apps/api/test/town-scenes-catalog.test.js
git commit -m "feat(town): tipos de mobiliário, praça pavimentada e campos de Sierra"
```

### Task 2: Meadow shader shared between arena and town

**Files:**
- Create: `apps/frontend/src/app/shared/scenery/meadow-shader.ts`. Move the meadow GLSL (`meadowHash`, `meadowNoise`, `meadowFbm`, the dry-patch mix and dapple) and the uniform setup out of `terrainShader` in `apps/frontend/src/app/features/play/arena/arena-scenery.ts` **unchanged**.
- Modify: `arena-scenery.ts` (uses it)
- Modify: `apps/frontend/src/app/features/play/town-scene/town-world.ts`. Pattern `meadow`: the ground and the skirt use the tiled `green_grounds/ground.webp` (`RepeatWrapping`, one tile about every 4 m, as in the arena) with `applyMeadow(material, { dry, cover, scale })`, sampling world xz.

**Interfaces:**
- Produces: `applyMeadow(material: THREE.Material, meadow: { dry: string; cover: number; scale: number }, opts?: { worldSpace: true }): void`. It sets `customProgramCacheKey` without colliding with the arena keys.

- [ ] **Step 1:** Take arena "before" prints: `node tools/arena-assets/preview/shoot-arena.mjs debug-logs/cidades-vivas/s08/arena-before walk_green_grounds`.
- [ ] **Step 2:** Do the move, then run `cd apps/frontend && npx ng test --include='**/arena/**/*.spec.ts' --watch=false`. Expected: PASS.
- [ ] **Step 3:** Take "after" prints and compare with `compare -metric AE`. Expected: 0, or explain any difference.
- [ ] **Step 4:** Add the town `meadow` pattern, plus a spec in `town-world.spec.ts`: a def with `pattern:'meadow'` builds a ground whose material program cache key contains `meadow`.
- [ ] **Step 5:** Run `npx ng test --include='**/town-world.spec.ts' --watch=false`. Expected: PASS.
- [ ] **Step 6: Commit**

```bash
git add apps/frontend/src/app/shared/scenery/meadow-shader.ts apps/frontend/src/app/features/play/arena/arena-scenery.ts apps/frontend/src/app/features/play/town-scene/town-world.ts apps/frontend/src/app/features/play/town-scene/town-world.spec.ts
git commit -m "feat(scenery): campina do Green Grounds compartilhada com as cidades"
```

### Task 3: Herringbone square and dirt paths

**Files:**
- Create: `apps/frontend/src/app/features/play/town-scene/town-paving.ts` (+ spec)
- Modify: `town-world.ts` (adds the square mesh and the paths when present)

**Interfaces:**
- Produces:

```ts
/** 512² tileable herringbone canvas: blocks 2:1, tones picked per block by Mulberry32(seed), 1px joints darker by ~12%, subtle per-block noise. */
export function herringboneTexture(tones: [string, string, string], seed: string): THREE.CanvasTexture; // RepeatWrapping, anisotropy = renderer max (set by caller), mipmaps on
export function buildSquare(square: NonNullable<TownSceneDef['ground']['square']>): THREE.Mesh; // plane at y=0.02, polygonOffset, rotated by `rot`, UV repeat so one block ≈ 0.4 m × 0.2 m, receives shadow
export function buildPaths(paths: NonNullable<TownSceneDef['ground']['paths']>): THREE.Mesh; // ribbon strips at y=0.015, soft edges via alpha gradient texture
```

- [ ] **Step 1: Write the failing spec**
  - `herringboneTexture` gives the same pixels for the same seed (hash the canvas data).
  - `buildSquare` gives a mesh whose world bounding box matches `side` and `rot`: its 4 corners lie at the screen-aligned positions given by `townScreenToWorld(±side/2, ±side/2)`.
  - The texture has `wrapS = RepeatWrapping`.
- [ ] **Step 2:** `npx ng test --include='**/town-paving.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement. The runtime sets `texture.anisotropy = renderer.capabilities.getMaxAnisotropy()` after building.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-paving.ts apps/frontend/src/app/features/play/town-scene/town-paving.spec.ts apps/frontend/src/app/features/play/town-scene/town-world.ts apps/frontend/src/app/features/play/town-scene/town-runtime.ts
git commit -m "feat(town): piso de blocos em espinha de peixe e caminhos de terra"
```

### Task 4: Furniture, house fronts and the new decor meshes

**Files:**
- Modify: `apps/frontend/src/app/features/play/town-scene/town-world.ts`
  - `table_set` with two variants: `tavern` is a square wooden table with 4 stools and a mug; `bistro` is a round table with a red/white checkered cloth and 2–3 chairs.
  - `bench`: a wooden seat and back on iron legs.
  - `garden_bed`: a low stone border and mixed flowers, reusing `flowers`/`sprout` geometry.
  - `shed`: 4 posts and a sloped plank roof (fadeable).
  - `water`: an animated surface using the existing `waterTexture`.
  - `house`: honours `roofColor`, puts the door and windows on `front`, and adds `flowerBoxes` under the front windows.
- Modify: `apps/frontend/src/app/shared/scenery/scenery-geometry.ts`. Add the decor kinds:
  - `windmill`: tower, cap and 4 sails. The sails rotate through an animator driven by the shared clock.
  - `wheat`: dense golden tufts, instanced.
  - `coop`: a small hen house with a fence ring.
  - `bridge`: an arched plank deck with rails.
  - `bunting`: a catenary rope with triangular flags in pastel tones.
  - `clothesline`: two posts, a rope and 4–6 cloths.
- Test: `town-world.spec.ts`, `town-decor.spec.ts`

- [ ] **Step 1: Write the failing spec**
  - Every new kind builds a non-empty group.
  - A house with `roofColor: '#8fb3d9'` has a roof material of that colour.
  - A house with `front: 's'` has its door mesh on local +z.
  - `table_set` variants differ: the bistro has a mesh with the checkered texture.
  - The windmill sail rotation is the same for the same clock.
- [ ] **Step 2:** `npx ng test --include='**/town-world.spec.ts' --include='**/town-decor.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep the flat-shaded, low-poly look. Check the triangle cost per kind and keep instanced kinds light: wheat ≤ 40 triangles per tuft.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-world.ts apps/frontend/src/app/shared/scenery/scenery-geometry.ts apps/frontend/src/app/features/play/town-scene/town-world.spec.ts apps/frontend/src/app/features/play/town-scene/town-decor.spec.ts
git commit -m "feat(town): mesas, bancos, canteiros, telheiro, água, moinho e varais"
```

### Task 5: Furnishing the tavern and the church

**Files:**
- Modify: `apps/frontend/src/app/features/play/town-scene/town-buildings.ts`
  - `tavern`: half-timbered walls; a big counter with stools, barrels and a shelf of bottles inside; a wide window or serving hatch on the face toward the square (visual only); a hanging sign with a mug over the door.
  - `church`: stone walls; a bell tower on the screen-north side, so it never hides the square; stained-glass windows (emissive, coloured); pews, an altar and candles inside; wide steps in front of the door.
- Test: `town-buildings.spec.ts`

- [ ] **Step 1: Write the failing spec**
  - The church's bell tower centroid is on the screen-north side of the building centre (`townWorldToScreen` sy smaller).
  - The tavern has interior meshes tagged `part: 'interior'` (counter, barrels).
  - Both have `wall-front` meshes containing the door.
- [ ] **Step 2:** `npx ng test --include='**/town-buildings.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-buildings.ts apps/frontend/src/app/features/play/town-scene/town-buildings.spec.ts
git commit -m "feat(town): bar e igreja mobiliados"
```

### Task 6: The Sierra layout

**Files:**
- Create: `scripts/town-layouts/sierra.mjs`. It writes the `map_town` entry of `town_scenes.json` from screen-space data through `townScreenToWorld`, imported from `packages/shared/dist`. Keep the existing lighting, and keep the fog unless the prints ask for a change.
- Modify: `town_scenes.json` (generated), then sync the mirror
- Create: `apps/api/test/town-sierra-layout.test.js`

Layout, in screen offsets from the centre (sx right, sy down, metres). Tune from prints:
- **Square:** `side 26`, `rot` = `TOWN_SCREEN_ALIGNED_ROT`, the herringbone tones above.
- **Well:** stays at the centre, (36,36) unchanged, with the bell.
- **Bunting:** 4 strands from the well's top to the square's corners, plus 2 across.
- **Church:** a `building`, centred at sy ≈ -21, wide about 12 on screen; its steps reach the square's north edge.
- **Bar:** a `building` at about (sx -17, sy +12), door facing screen-down. Terrace tables `table_set` (`tavern`, ×6–8) fill the square's south-west quadrant, at least 2.2 m apart. `cecilia` goes inside with `interior`. `storage` stands on the terrace near the bar's square-side window.
- **Garden:** the north-east quadrant gets 2 `garden_bed` and 4 `bench`. The `oracle` stands among them.
- **Bistro:** the south-east quadrant gets Uncle Phillip's counter (his `NPC_VISUALS` props) and 4–5 `table_set` (`bistro`).
- **Loren:** the north-west quadrant gets the forge `shed`. `blacksmith_loren` stands under it, with the `mailbox` beside it.
- **Houses:** 8–10 `house` around the square outside these zones, each with `front` toward the square, a distinct `roofColor` from the palette, and `flowerBoxes: true`. The screen-south row is ≤ 4.5 m tall.
- **Paths:** dirt paths from the square's 4 edge midpoints to the town's exits.
- **Stream:** two `water` rects crossing the screen-west corner of the walkable square, leaving a 3 m gap where a `bridge` decor prop sits, so the crossing is walkable. The stream continues into the skirt as decor water (a `water` decor or flat water props).
- **Skirt** (`decor.skirt`, `extent 64`, meadow ground):
  - zones `wheat`: 2–3 fields on the screen-east and screen-south-east;
  - a `windmill` prop on a field's edge;
  - a sparse `tree` ring far out;
  - the `coop` prop with a fence ring in the skirt, screen north-east;
  - `clothesline` props between pairs of back-row houses.
- **POIs:** at least 16, including the terrace, the garden benches, the bistro, the forge, the bridge, the well (4 sides) and 1–2 inside the church at a low weight. Every NPC has a POI within 3 m.
- `spawn`: on the screen-south path, at the square's edge.

- [ ] **Step 1: Write the failing test** (`node apps/api/test/town-sierra-layout.test.js`). It asserts:
  - the square's corners map to screen-aligned positions;
  - the church is north (screen sy < square top), the bar south-west, the garden north-east, the bistro south-east, Loren north-west, by `townWorldToScreen` of their centres;
  - `cecilia` has `interior` and `storage` doesn't;
  - every house has a unique `roofColor` among its nearest 2 neighbours and a `front` whose normal points toward the square centre (dot > 0.5);
  - `placeVases(def, nav, seed, cfg)` from `apps/api/dist/.../smashing-spree.logic.js` succeeds for 20 seeds, with 500 vases;
  - `nav.path` from the spawn to a point beyond the stream crosses the bridge gap;
  - `validateTownScenes` reports no errors.
- [ ] **Step 2:** Run `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/town-sierra-layout.test.js`. Expected: FAIL.
- [ ] **Step 3:** Write `scripts/town-layouts/sierra.mjs`, run it, then `node scripts/sync-frontend-data.js`.
- [ ] **Step 4:** Run the test plus `node scripts/validate-town-scenes.js`, `node apps/api/test/town-scenes-catalog.test.js`, `node apps/api/test/town-event-service.test.js` and `node apps/api/test/town-building.test.js`. Expected: PASS.
- [ ] **Step 5:** Take prints: `node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s08 map_town default max_n max_s max_e max_w close self:<bar door> self:<terrace> self:<behind a south-row house> --stress=80`. Read them. Expected:
  - the square reads as a real place;
  - houses face it, with pastel roofs;
  - the bar opens at the door with Cecília inside;
  - Storage is visible on the terrace;
  - the south-row house fades over the self character;
  - no flat background;
  - no shimmer on the paving at max zoom.
- [ ] **Step 6:** Iterate the layout script until Step 5 passes.
- [ ] **Step 7:** Measure with `?townPerf=1` (0 and 200) and append to `docs/validation/2026-12-town-perf.md`. If it's over budget, lower the wheat density and the table count first.
- [ ] **Step 8:** Write `STATUS.md`, `ARCHITECTURE.md` (Sierra layout from a generator script in screen space; the meadow shader shared with the arena) and `ENGINEERING_NOTES.md` (edit `scripts/town-layouts/sierra.mjs`, not the JSON, for Sierra; the Smashing Spree needs 500 vases to fit).
- [ ] **Step 9: Commit**

```bash
git add scripts/town-layouts/sierra.mjs town_scenes.json apps/frontend/public/data/town_scenes.json apps/api/test/town-sierra-layout.test.js docs/validation/2026-12-town-perf.md STATUS.md ARCHITECTURE.md ENGINEERING_NOTES.md
git commit -m "feat(town): Sierra com praça, igreja, bar, jardim, bistrô e forja"
```
