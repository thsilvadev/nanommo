# S5: Town foundation (decor, occlusion fade, wandering William, 200-character budget, Aramaia), implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the reusable base every later town session stands on:
- a `decor` catalogue section, drawn with instancing, that fills the whole view around the walkable square;
- a dithered fade for obstacles between the camera and your own character;
- William walking like a player in every town he's in;
- a measured 200-character budget with a mobile cap.

Aramaia is the first town to ship with it.

**Architecture:**
- **Shared** (`packages/shared/src/town/`) gets the decor types, screen↔world helpers, wanderer NPC ids and validator rules. The API ignores decor for navigation.
- **Frontend** gets these pieces:
  - the arena's procedural prop geometries move into `shared/scenery/`, so arena and town use one implementation;
  - `town-decor.ts` turns `def.decor` into a skirt ground plane plus one `InstancedMesh` per kind;
  - `town-fade.ts` patches materials with a Bayer dither and drives the fade from the camera and the self position;
  - the runtime adds wanderer NPCs as clock-driven walkers.

**Tech Stack:** three.js, Angular 18, TypeScript shared package, Node contract tests.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §2, §5

## Global Constraints

- Directions are **screen** directions (spec §2.1): north is world `(-x,-z)`, south `(+x,+z)`, west `(-x,+z)`, east `(+x,-z)`. The camera yaw is 45°, the pitch 55°, the FOV 30°, and the distance runs 18..70 (`town-camera.ts`).
- The walkable area stays the 72×72 catalogue square. Decor is **visual only**: it is never in `TownNav`, POIs or vases, and the API never reads it.
- The skirt `extent` is ≥ **64** m on every side. Prove it with prints at max zoom with the target at each of the 4 corners, in 16:9 and 21:9.
- Budget: scenery ≤ ~400k triangles; **one** shadow-casting light (1024 map); point lights cast no shadow; scenery draw calls ≤ ~150. Target 60 fps with 0 characters and ≥ 30 fps with 200 on the dev machine (desktop). On mobile or a weak GPU, an automatic cap on drawn characters.
- Fade: dithering (`alphaTest`-style discard with a 4×4 Bayer matrix), **not** `transparent: true`. Target ~0.25 opacity over ~200 ms. Only **your own** character triggers it.
- William (`william`) walks with `town-wander.ts` in every town where he's an NPC. Clicking him still opens his menu at once (`npcSelected`), and the server is unchanged.
- Catalogue edits go to root `town_scenes.json` only, followed by `node scripts/sync-frontend-data.js`. `apps/api/test/town-scenes-catalog.test.js` asserts mirror parity.
- Every catalogue change must pass `validateTownScenes` (API boot), so run `node scripts/validate-*.js` if a town validator script exists, and `node apps/api/test/town-scenes-catalog.test.js`.
- `debug-logs/` is gitignored: prints are for review, never `git add` them. Perf tables go to `docs/validation/`.
- Shared working tree: stage files by path. Build shared before API tests: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`.

## Review Focus

- **The arena must look identical** after the geometry extraction. Compare before/after prints of green_grounds, kwaioua_forest and caete in `debug-logs/cidades-vivas/s05/arena-*`. Task 2 owns this.
- **Clicking William while he walks:** the pick must follow his moving body, and the client must send an `approach` move (not `{npcId}`, because the server's `npcSpots` no longer has him). The tests live in Task 6.
- A **town with no `decor`** (any town not yet migrated) must render exactly as before. The test lives in Task 4.
- **Self inside a fading house**, then walking out: the fade must recover. A non-self character behind a house must not trigger any fade. The tests live in Task 5.
- **Map view → town view** switching (`setActive`) with 200 characters: no leak. Instanced meshes are disposed with the world. The test lives in Task 4 (dispose counts).

---

### Task 1: Shared decor types, screen helpers, wanderers and validator

**Files:**
- Create: `packages/shared/src/town/town-screen.ts`
- Modify: `packages/shared/src/town/town-scene.types.ts`, `packages/shared/src/town/town-scene-validate.ts`, `packages/shared/src/town/index.ts`
- Modify: `apps/api/test/town-scenes-catalog.test.js`
- Create: `apps/api/test/town-decor-validate.test.js`

**Interfaces:**
- Produces:

```ts
// town-screen.ts (screen-relative layout helpers; centre = (w/2, h/2))
export const TOWN_SCREEN_YAW_DEG = 45;
/** Screen offset (right = +sx, down = +sy, world units) from the town centre → world (x, z). */
export function townScreenToWorld(def: Pick<TownSceneDef,'size'>, sx: number, sy: number): { x: number; z: number };
export function townWorldToScreen(def: Pick<TownSceneDef,'size'>, x: number, z: number): { sx: number; sy: number };
/** Rotation (deg, catalogue `rot`) that aligns a rectangle's local x with screen-right. */
export const TOWN_SCREEN_ALIGNED_ROT = 45; // verify sign against TownNav.toLocal in the test

// town-scene.types.ts
export const TOWN_WANDERER_NPC_IDS = ['william'] as const;
export type TownDecorKind = string; // validated against TOWN_DECOR_KINDS (frontend-owned list mirrored here)
export const TOWN_DECOR_KINDS: readonly string[]; // start: 'tree','trunk','bigleaf','sprout','bush','fern','shrub','tuft','flowers','stump','deadtree','mossrock','rock','crag','fence','snow','puddle','peak','hill','knoll','column','wall','arch'
export interface TownDecorScatter { kind: string; density: number /* per m² */; scale: [number, number]; minGap: number; tint?: string }
export interface TownDecorZone { id: string; shape: { poly: [number, number][] } | { ring: { inner: number; outer: number } }; seed: string; scatter: TownDecorScatter[] }
export interface TownDecorProp { kind: string; x: number; z: number; rot?: number; scale?: number; tint?: string }
export interface TownDecor {
  skirt: { extent: number; ground: TownSceneDef['ground']; fadeTo: string };
  zones?: TownDecorZone[];
  props?: TownDecorProp[];
}
// TownSceneDef gains: decor?: TownDecor
```

`ring` means a band measured outward from the square's edge, in metres (inner 0 = the border).

Validator rules, added to `validateTownScenes`:
- (a) Wanderer NPC ids need **no** `npcSpot` and must **not** have one.
- (b) If `decor` is present: `skirt.extent ≥ 64`; the ground uses the same checks as `ground`; zone polys have ≥ 3 points; `density` is in (0, 0.2]; `scale[0] ≤ scale[1]`; every `kind` is in `TOWN_DECOR_KINDS`.
- (c) A decor prop or zone point **inside** the square `[0,w]×[0,h]` is allowed only for low kinds (`sprout`, `tuft`, `flowers`, `fern`, `puddle`, `snow`), so the town is never hidden.

- [ ] **Step 1: Write the failing tests**
  - `townWorldToScreen(townScreenToWorld(def, sx, sy))` round-trips.
  - The screen top `(0, -d)` maps toward world `(0,0)`: `x` and `z` both decrease. Screen right maps toward world `(72,0)`.
  - A rect with `rot: TOWN_SCREEN_ALIGNED_ROT`, `w: 10`, `d: 2` centred at the town centre blocks cells along the screen-horizontal line, checked through `TownNav.blocked`.
  - The validator accepts a town with `william` in `maps.json npcIds` and no spot. It rejects a spot for `william`, `extent: 40`, an unknown decor kind, and a `trunk` prop at `(36,36)`.
  - In `town-scenes-catalog.test.js`, the existing NPC-spot assertions skip wanderers.
- [ ] **Step 2:** Build shared and run `node apps/api/test/town-decor-validate.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run `node apps/api/test/town-decor-validate.test.js && node apps/api/test/town-scenes-catalog.test.js && node apps/api/test/town-wander.test.js`. Expected: PASS. The catalogue still has William spots: in this task rule (a) is only the lenient half, so wanderers **need no** spot. The strict half, where wanderers **must not** have a spot, is added in Task 6 together with the catalogue edit that removes them. Drop the "rejects a spot for `william`" assertion here and add it in Task 6.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/ apps/api/test/town-decor-validate.test.js apps/api/test/town-scenes-catalog.test.js
git commit -m "feat(town): tipos de decor, helpers de tela e regras do validador"
```

### Task 2: Extract the scenery geometries from the arena

**Files:**
- Create: `apps/frontend/src/app/shared/scenery/scenery-geometry.ts`. Move `geometryOf(kind)` and its private helpers (`shade`, `shadeRgb`, `lumpy`, `paint`, `palmGeometry`, `bigleafGeometry`, `sproutGeometry`, `columnGeometry`, `hillGeometry`, `knollGeometry`, `ruinStone`, `boxes`, `archGeometry`, `wallGeometry`, `blossomGeometry`, `reachOf`, `trunkGeometry`, `treeGeometry`, `fenceGeometry`, `loadModelGeometries`) out of `apps/frontend/src/app/features/play/arena/arena-props.ts` **unchanged**.
- Modify: `arena-props.ts` (imports them), and `arena-prop-layout.ts` if `ArenaPropKind` must move. Re-export it as `SceneryKind` from the new module and keep `ArenaPropKind` as an alias.
- Test: the existing arena specs (`apps/frontend/src/app/features/play/arena/*.spec.ts`), unchanged and passing.

**Interfaces:**
- Produces: `sceneryGeometry(kind: SceneryKind): THREE.BufferGeometry` (cached per kind, never disposed, the same contract as today), `loadSceneryModels(): Promise<Map<SceneryKind, THREE.BufferGeometry>>`, and `sceneryReach(geometry): number`.

- [ ] **Step 1:** Take "before" prints: `node tools/arena-assets/preview/shoot-arena.mjs debug-logs/cidades-vivas/s05/arena-before walk_green_grounds walk_kwaioua_forest walk_caete orbit_caete_l` (needs Chromium, `CHROMIUM=/path` if not `/snap/bin/chromium`, and a built shared package).
- [ ] **Step 2:** Move the code: a pure move plus imports, with no logic changes.
- [ ] **Step 3:** `cd apps/frontend && npx ng test --include='**/arena/**/*.spec.ts' --watch=false && npx tsc -p tsconfig.spec.json --noEmit`. Expected: PASS.
- [ ] **Step 4:** Take "after" prints with the same command into `debug-logs/cidades-vivas/s05/arena-after/` and compare them pixel-for-pixel, for example with a small sharp script or ImageMagick `compare -metric AE`. Expected: 0 differing pixels, or explain any non-zero count.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/shared/scenery/ apps/frontend/src/app/features/play/arena/arena-props.ts apps/frontend/src/app/features/play/arena/arena-prop-layout.ts
git commit -m "refactor(scenery): geometrias procedurais compartilhadas entre arena e cidade"
```

### Task 3: Town screenshot harness

Every later town session proves its work with prints, and there is no town harness today; only the arena has one.

**Files:**
- Create: `tools/town-assets/preview/shoot-town.mjs` and `tools/town-assets/preview/town-entry.ts`, modelled on `tools/arena-assets/preview/shoot-arena.mjs` and `arena-entry.ts`: esbuild bundle, a tiny static server over `apps/frontend/public` + `apps/frontend/assets`, and Playwright Chromium.
- Create: `tools/town-assets/README.md`

**Interfaces:**
- Produces: CLI `node tools/town-assets/preview/shoot-town.mjs <out-dir> <mapId> [shot…] [--stress=N] [--aspect=16:9|21:9] [--now=<epoch ms>]`. Shots:
  - `default`: spawn, distance 40;
  - `max_n`, `max_s`, `max_e`, `max_w`: distance 70, target at the screen corner of the square;
  - `close`: close-up level 1 at the spawn;
  - `self:<x>,<z>`: a self character placed there, to check fades and interiors.

  `--now` fixes the clock, so shots are reproducible. The entry builds a `TownRuntime` with the real `town_scenes.json` and a synthetic roster: the self plus `--stress` entries.

- [ ] **Step 1:** Implement, then run `node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s05/town-before map_town default max_n max_s max_e max_w close`. Expected: 6 PNGs. Look at them with the Read tool; this is the "before" record for Sierra.
- [ ] **Step 2:** Run the same command for the other four towns, so every town has a before set.
- [ ] **Step 3: Commit**

```bash
git add tools/town-assets/
git commit -m "tools(town): prints reproduzíveis das cidades"
```

### Task 4: Decor builder (skirt ground and instanced scatter)

**Files:**
- Create: `apps/frontend/src/app/features/play/town-scene/town-decor.ts` (+ `town-decor.spec.ts`)
- Modify: `apps/frontend/src/app/features/play/town-scene/town-world.ts`. `buildTownWorld` calls `buildTownDecor(def)` when `def.decor` exists, adds its group, includes it in `update`/`dispose`, and widens the shadow camera only as far as the walkable square plus 8 m (decor far away gets no shadow).

**Interfaces:**
- Consumes: `TownDecor` (Task 1), `sceneryGeometry`/`loadSceneryModels` (Task 2).
- Produces:

```ts
export interface DecorInstance { kind: string; x: number; z: number; rotY: number; scale: number; tint: string | null }
/** Pure + deterministic: same def → same list (Mulberry32 per zone seed). Honors density, minGap (Poisson-ish rejection), zone shape, and never places inside the walkable square except low kinds. */
export function decorLayout(def: TownSceneDef): DecorInstance[];
export interface TownDecorBuilt { group: THREE.Group; triangles: number; drawCalls: number; dispose(): void }
export function buildTownDecor(def: TownSceneDef): TownDecorBuilt;
/** Ground colour at world (x,z): playable texture inside, skirt colour outside, lerping to fadeTo with distance from the square edge. */
export function skirtColorAt(def: TownSceneDef, x: number, z: number): string;
```

The skirt is a single plane from `-extent` to `size + extent`. It uses a canvas texture that keeps the existing ground texture inside the square (reuse `groundCanvasTexture`) and paints the skirt ground with a radial or edge-distance gradient to `fadeTo` outside. Alternatively, keep the current inner plane and add a ring plane slightly below (`y = -0.01`) to avoid z-fighting; pick one and note why in the code.

- [ ] **Step 1: Write the failing spec**
  - `decorLayout` twice gives deep-equal output.
  - It honours `minGap` (no two same-zone instances closer than `minGap`).
  - No `trunk` instance falls inside `[0,72]²`.
  - A `ring {inner:0, outer:64}` zone puts all instances within 64 m of the square.
  - A def without `decor` makes `buildTownWorld` produce the same child names as before.
  - `buildTownDecor` gives `drawCalls ≤ number of distinct kinds + 1`.
  - `dispose()` disposes every geometry and material it created, counted with spies, and never the shared cached scenery geometries.
- [ ] **Step 2:** `npx ng test --include='**/town-decor.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement. Use one `InstancedMesh` per kind with `instanceColor` for tints and `vertexColors` materials (as `ArenaProps` does). Fog applies.
- [ ] **Step 4:** Run the spec plus `town-runtime.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-decor.ts apps/frontend/src/app/features/play/town-scene/town-decor.spec.ts apps/frontend/src/app/features/play/town-scene/town-world.ts
git commit -m "feat(town): decor instanciado e chão contínuo além do quadrado"
```

### Task 5: Occlusion fade with dithering

**Files:**
- Create: `apps/frontend/src/app/features/play/town-scene/town-fade.ts` (+ `town-fade.spec.ts`)
- Modify: `town-world.ts`. Obstacles of kinds `house`, `hut`, `tower`, `pillar`, `pyramid_wall`, `balcony`, `tree`, `tall_tree` (and later `building`) are registered as fadeable, with their world `Box3` and their mesh materials.
- Modify: `town-runtime.ts`. `tick()` calls `fader.update(camera.position, selfPose, dtMs)`. Keep the existing close-up obstacle hiding (`applyCloseUp`) and make the two coexist: close-up hides, the fader dims.

**Interfaces:**
- Produces:

```ts
/** Patches a material once (onBeforeCompile) with a `uFade` uniform (1 = opaque … 0 = gone) discarded by a 4×4 Bayer threshold in screen space. Idempotent. */
export function makeFadeable(material: THREE.Material): { uniform: { value: number } };
/** Pure: indices of boxes hit by the segment camera → (target + up to head height 1.8). */
export function occludingBoxes(camera: THREE.Vector3, target: THREE.Vector3, boxes: THREE.Box3[]): number[];
export class TownFader {
  constructor(entries: Array<{ box: THREE.Box3; materials: THREE.Material[] }>);
  /** Self pose or null; eases each entry's uFade toward 0.25 (hit) or 1 (clear) with a ~200 ms time constant. */
  update(camera: THREE.Vector3, self: { x: number; z: number } | null, dtMs: number): void;
  fadeOf(index: number): number; // tests
}
```

Materials shared between obstacles must be **cloned per fadeable obstacle**: today `town-world` caches materials by colour, so fading one house would fade all of them. Clone only for fadeable kinds.

- [ ] **Step 1: Write the failing spec**
  - With the camera at the TOWN_TO_CAMERA direction × 40 from the self position, and a box straddling the segment, `occludingBoxes` returns `[0]`. A box behind the self position returns `[]`.
  - `TownFader.update` called repeatedly with the self behind box 0 brings `fadeOf(0)` to ≈ 0.25 within ~1 s of dt. With the self moved away it returns to ≈ 1.
  - `null` self leaves every fade at 1.
  - Two houses that had the same colour fade independently.
- [ ] **Step 2:** `npx ng test --include='**/town-fade.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement. The shader chunk: after `#include <clipping_planes_fragment>`, add `if (uFade < 0.999 && bayer4(gl_FragCoord.xy) > uFade) discard;`. Shadows keep coming from the full mesh.
- [ ] **Step 4:** Run the spec plus `town-runtime.spec.ts` and `npc-occlusion.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-fade.ts apps/frontend/src/app/features/play/town-scene/town-fade.spec.ts apps/frontend/src/app/features/play/town-scene/town-world.ts apps/frontend/src/app/features/play/town-scene/town-runtime.ts
git commit -m "feat(town): construções na frente do seu personagem ficam translúcidas"
```

### Task 6: William walks

**Files:**
- Modify: `town-runtime.ts`. The constructor, for each id in `TOWN_WANDERER_NPC_IDS` present in the town's npc names (`init.npcNames`), builds a `TownCharacter` with `npc: true` and an entry from `factory.npcEntry(id, name)` with `seed = mulberry32Seed('npc:' + id + ':' + def.mapId)`. Each frame it poses that character with `positionAt(def, nav, entry, now)`, as players are posed in `tick()`. Ground props from `NPC_VISUALS[id].props` are **not** placed for wanderers. Body costumes, such as the backpack, stay.
- Modify: `town-scene.component.ts`. On an NPC pick of a wanderer, emit `npcSelected` (unchanged) and send `town.moveTo({ approach: { x, z, distance: 1.6 } })` with the wanderer's current world position from `runtime.worldPositionOf('npc', id)`, instead of `{ npcId }`.
- Modify: `town_scenes.json`. Remove the `william` entries from `npcSpots` and the `npc_william` POIs in every town (Sierra/`map_town`, Outpost, Aramaia, Caelum). Run `node scripts/sync-frontend-data.js`.
- Modify: `npc-occlusion.spec.ts` (skip wanderers).
- Test: `town-runtime.spec.ts`; `apps/api/test/town-scenes-catalog.test.js` (no william spot anywhere); `apps/api/test/town-roster.test.js` (a move `{ npcId: 'william' }` still gets `UNKNOWN_NPC`, documenting that the client must not send it).

**Interfaces:**
- Consumes: `TOWN_WANDERER_NPC_IDS` (Task 1), `positionAt`, `mulberry32Seed`.
- Produces: `TownRuntime.worldPositionOf('npc', 'william')` returns his live position.

- [ ] **Step 1: Write the failing tests**
  - In a town def that lists William, after advancing the clock by `TOWN_LEG_MS`, William's position differs from where he was before.
  - Two runtimes with the same def and clock place him in the same position (deterministic).
  - `pick` at his screen position returns `{kind:'npc', id:'william'}`.
  - The component click on William sends an `approach` move.
  - The catalogue test asserts no `william` spot.
- [ ] **Step 2:** Run the frontend specs (`town-runtime`, `town-scene.component`) and the API tests. Expected: FAIL.
- [ ] **Step 3:** Implement, including the catalogue edit, the mirror sync, and the strict validator half (a wanderer **with** a spot is an error), with its assertion added to `apps/api/test/town-decor-validate.test.js`.
- [ ] **Step 4:** Rebuild shared/API and run the frontend specs, `node apps/api/test/town-scenes-catalog.test.js`, `node apps/api/test/town-roster.test.js` and `node apps/api/test/town-decor-validate.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add town_scenes.json apps/frontend/public/data/town_scenes.json apps/frontend/src/app/features/play/town-scene/ apps/api/test/town-scenes-catalog.test.js apps/api/test/town-roster.test.js
git commit -m "feat(town): William anda pela cidade como os jogadores"
```

### Task 7: 200-character stress scene, mobile cap and measurements

**Files:**
- Create: `apps/frontend/src/app/features/play/town-scene/town-draw-cap.ts` (+ spec)
- Create: `apps/frontend/src/app/features/play/town-scene/town-stress.ts`. Dev-only: when `!environment.production` and the URL has `?townStress=<n>`, it feeds `n` synthetic roster entries with seeded appearances and random equipment from the catalogue.
- Create: `apps/frontend/src/app/features/play/town-scene/town-perf.ts`. Dev-only overlay toggled by `?townPerf=1`: fps (1 s average), `renderer.info.render.calls`, `renderer.info.render.triangles`, and drawn/total characters.
- Modify: `town-runtime.ts` (applies the cap in `setCharacters`/`tick`, and hooks the stress feed and the perf overlay)

**Interfaces:**
- Produces:

```ts
export type TownDeviceTier = 'desktop' | 'mobile';
export function townDeviceTier(win?: Window): TownDeviceTier; // mobile when (pointer: coarse) and max(screen) < 1100, or navigator.hardwareConcurrency <= 4 and deviceMemory <= 4
export const TOWN_DRAW_CAP: Record<TownDeviceTier, number> = { desktop: 200, mobile: 60 };
/** Ids to draw: self always; then party, then nearest to the camera target, then nearest to self; at most cap. */
export function drawnCharacterIds(entries: TownRosterEntry[], selfId: string | null, positions: Map<string, {x:number;z:number}>, camTarget: {x:number;z:number}, cap: number, partyIds?: Set<string>): Set<string>;
```

Re-evaluate the drawn set at most every 1 s, not every frame. Hide undrawn characters (`visible = false`, no mixer update); don't dispose them, so they come back instantly.

- [ ] **Step 1: Write the failing spec.** The self is always included even when it's the farthest. With a cap of 3 and 10 entries, the result is the self plus the 2 nearest to the camera target. The result is deterministic for the same inputs.
- [ ] **Step 2:** `npx ng test --include='**/town-draw-cap.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement the cap, the stress feed and the overlay.
- [ ] **Step 4:** Run the spec. Expected: PASS.
- [ ] **Step 5: Measure.** Run the dev server and, for each town (Sierra, Caelum, Kwaiouá, Aramaia, Outpost), open it with `?townStress=0&townPerf=1` and then `?townStress=200&townPerf=1`, at the default zoom and at max zoom. Record fps, calls and triangles in a table in `docs/validation/2026-12-town-perf.md`. This file is versioned; `debug-logs/` is gitignored.
- [ ] **Step 6: Decide.** If any town is below 30 fps with 200 on desktop, extend the existing low LOD: characters outside the frustum or beyond `LOD_DISTANCE` already step at 10 Hz. Add "no shadow cast for low-LOD characters" and "frozen pose beyond 2× LOD_DISTANCE", then re-measure. Record the before and after numbers.
- [ ] **Step 7: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-draw-cap.* apps/frontend/src/app/features/play/town-scene/town-stress.ts apps/frontend/src/app/features/play/town-scene/town-perf.ts apps/frontend/src/app/features/play/town-scene/town-runtime.ts apps/frontend/src/app/features/play/town-scene/town-character.ts docs/validation/2026-12-town-perf.md
git commit -m "perf(town): cena de estresse com 200, limite no celular e medições"
```

### Task 8: Aramaia skirt, prints and docs

**Files:**
- Modify: `town_scenes.json` (`map_aramaia_city` gains `decor.skirt` only). `extent: 64`. Its `ground` is a darker variant of Aramaia's `stone` ground (`base #5e5242`, `accent #4a4034`), and `fadeTo` is the Aramaia fog colour. No zones or props (spec §5.5). Then sync the mirror.
- Modify: `ARCHITECTURE.md`. Add a dated entry "Town scenes v2 foundation": decor is visual-only and instanced; skirt ≥ 64 m; dithered fade only for self; wanderer NPCs are clock-driven on the client and clicks send `approach`; draw cap per device tier; measured numbers.
- Modify: `ENGINEERING_NOTES.md`. Two traps: materials cached by colour in `town-world` must be cloned before fading; a wanderer must never be sent as `{npcId}` to `town:move`.
- Modify: `STATUS.md`.
- Create: `openspec/changes/town-scenes-v2-foundation/` (proposal, tasks, and a spec delta to the `town-living-scene` capability: decor, the fade, wandering William, the draw cap). Validate it with `pnpm exec openspec validate town-scenes-v2-foundation --strict`.

- [ ] **Step 1:** Edit the catalogue, sync the mirror, rebuild shared/API, and run `node apps/api/test/town-scenes-catalog.test.js && node apps/api/test/town-decor-validate.test.js`. Expected: PASS.
- [ ] **Step 2:** Take prints of Aramaia at the default zoom, at max zoom at each of the 4 corners, and in the close-up, in 16:9 and 21:9, with `node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s05/aramaia map_aramaia_city default max_n max_s max_e max_w close`, and again with `--aspect=21:9`. Read every print. Expected: no flat background colour visible anywhere.
- [ ] **Step 3:** Run the full town spec set: `npx ng test --include='**/town-scene/**/*.spec.ts' --watch=false`. Expected: PASS.
- [ ] **Step 4:** Write the docs and validate the openspec change.
- [ ] **Step 5: Commit**

```bash
git add town_scenes.json apps/frontend/public/data/town_scenes.json ARCHITECTURE.md ENGINEERING_NOTES.md STATUS.md openspec/changes/town-scenes-v2-foundation
git commit -m "feat(town): Aramaia sem fundo vazio; documentação da base das cidades"
```
