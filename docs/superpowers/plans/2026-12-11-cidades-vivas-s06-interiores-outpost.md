# S6: Buildings with interiors + the Outpost, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `building` obstacle kind that has walls, a door facing the camera and a walkable interior. When your character is near the door or inside, the roof and the camera-facing walls dissolve. Interior NPCs can't be clicked in the scene until the building is revealed. Then rebuild the Outpost: a broad tower you can walk into, Storage beside its door, a skirt and some camp decor.

**Architecture:**
- **Shared:** `building` geometry rules: wall ring with a door gap in `TownNav`, an interior test, a door-orientation rule, and an `interior` field on NPC spots, validated against quest givers. The API uses the same `TownNav`, so click-to-move into an interior works on both sides with no server code change beyond the validator's new input.
- **Frontend:** a builder per `style`, with meshes tagged `roof` / `wall-front` / `wall-back` / `interior`. A `TownInteriors` controller reuses S5's `makeFadeable` dither. `pick()` filters hidden interior NPCs.

**Tech Stack:** TypeScript shared package, three.js, Angular, Node contract tests.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §2.3, §5.3, §7

## Global Constraints

- Precondition: S5 is merged (`makeFadeable`, decor, screen helpers, `shoot-town.mjs`).
- **Doors face screen-south.** The door's outward normal `n` (world xz) must satisfy `n · (1,1)/√2 ≥ 0.707` (within 45° of screen-down). The validator enforces this.
- **Only quest givers may be interior NPCs** (`npcSpots.<id>.interior`): today `cecilia` and `paje_piata`, derived from `quests.json` `giverNpcId`, never hard-coded. **`storage` is never interior.** The validator enforces both rules.
- Reveal: your **own** character within **4 m** of the door centre, or inside the interior footprint. Roof and camera-facing walls dissolve to ~0.15 with the S5 dither (~200 ms). Other players' positions never trigger it.
- Click (user option b): while a building is not revealed, its interior NPCs are **not pickable** in the scene. The "Talk to:" selector still opens any NPC.
- Outpost tower: round, radius **6.5** (diameter 13; today r = 4), height ≥ **80** (the top is never on screen). Storage stands **outside**, beside the door. The Outpost has no quest NPC, so the tower interior has no NPC.
- Catalogue: edit the root file, run `node scripts/sync-frontend-data.js`, then `node scripts/validate-town-scenes.js`.
- `debug-logs/` is gitignored; never add prints. Shared working tree: stage files by path.

## Review Focus

- A player **clicks the ground inside** a closed building: the server's `nearestReachable` must route through the door and not snap outside. The test lives in Task 1.
- **Standing in the doorway** (inside the 4 m radius but outside the interior), then stepping back out: the reveal must stay stable, with no flicker at the boundary. Use hysteresis: open at ≤ 4 m, close at > 4.5 m. The test lives in Task 3.
- A player **already inside** when the scene opens (wander POI inside, or a reload): the building starts revealed on the first frame. The test lives in Task 3.
- A **Smashing Spree vase** placed by the server inside a building: the vase placement in `smashing-spree.logic.ts` uses `TownNav`, so interior cells are legal. Vases inside a closed building must still be hittable once revealed, and vases are only in Sierra. The test lives in Task 1, as an assertion that vase candidate cells exclude interiors, or a documented decision that they may include them.
- A **validator** given a door pointing screen-north, or an interior NPC who gives no quest: a clear error. The tests live in Task 1.

---

### Task 1: Shared `building` kind (navigation, interior and validator)

**Files:**
- Modify: `packages/shared/src/town/town-scene.types.ts`. Add `'building'` to `TOWN_OBSTACLE_KINDS`. Add the fields below to `TownObstacle`, and `interior?: string /* building id */` on `npcSpots` entries.
- Modify: `packages/shared/src/town/town-nav.ts` (`obstacleCovers` for buildings)
- Modify: `packages/shared/src/town/town-scene-validate.ts`. The signature becomes `validateTownScenes(catalog, mapsCatalog, opts?: { questGiverIds?: ReadonlySet<string> })`.
- Modify: `apps/api/src/modules/data/data.service.ts:65` and `scripts/validate-town-scenes.js` (pass `questGiverIds` built from `quests.json` `giverNpcId`)
- Create: `packages/shared/src/town/town-building.ts`
- Create: `apps/api/test/town-building.test.js`

**Interfaces:**
- Produces:

```ts
// TownObstacle additions (only for kind 'building')
id?: string;                       // unique within the town
shape?: 'rect' | 'round';          // rect uses w/d/rot, round uses r
wallHeight?: number;               // visible wall height (tower: total height)
wallThickness?: number;            // default 0.5
door?: { angleDeg: number; width: number }; // outward direction in world xz, degrees, 0 = +z, 90 = +x (same convention as npcSpots.facing)
style?: 'tower' | 'church' | 'tavern' | 'oca' | 'house';
roofColor?: string;

// town-building.ts
export function buildingDoorCenter(o: TownObstacle): { x: number; z: number };
export function buildingContains(o: TownObstacle, x: number, z: number): boolean; // inside the interior (inner footprint)
export function buildingDoorFacesCamera(o: TownObstacle): boolean;              // n·(1,1)/√2 ≥ 0.707
export function buildingOf(def: TownSceneDef, id: string): TownObstacle | undefined;
```

`obstacleCovers` for a building covers the **wall band** only: from the outer footprint plus clearance to the inner footprint, which is the outer minus `wallThickness`, minus clearance. The exception is the door gap, `width` wide, centred on `angleDeg`. Interior cells are free.

New validator rules:
- every building has a unique `id`, `door`, `wallHeight`, and `w/d` or `r`;
- `buildingDoorFacesCamera`;
- at least one interior cell is reachable from the spawn;
- `npcSpots.*.interior` names an existing building, the spot lies inside it, and the NPC is in `questGiverIds` and is not `storage`. When `questGiverIds` is not passed, skip only the quest rule.

- [ ] **Step 1: Write the failing test** (`node apps/api/test/town-building.test.js`), using a synthetic def with a round building r 6.5 at (36,36), door `angleDeg: 45`, width 2.4:
  - the interior centre is free and reachable from the spawn, and `nav.path(spawn → centre)` passes within 1.5 of the door centre;
  - a cell in the wall band away from the door is blocked;
  - `nearestReachable(36,36, from spawn)` returns a point inside (not outside);
  - a door with `angleDeg: 225` gives a validator error containing "door";
  - an `interior: 'tower'` on `storage` gives an error, and on `father_marcelus` with `questGiverIds={'cecilia','paje_piata'}` also gives an error; on `cecilia` it passes, given the spot is inside;
  - `smashing-spree.logic` vase candidates: read the logic and assert the documented decision. Proposed decision: exclude interior cells, so vases never spawn hidden.
- [ ] **Step 2:** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/town-building.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement, including the DataService and script call-site changes. If vases are excluded, change `smashing-spree.logic.ts` to skip cells where any building `buildingContains` them.
- [ ] **Step 4:** Rebuild and run `node apps/api/test/town-building.test.js && node apps/api/test/town-scenes-catalog.test.js && node apps/api/test/town-decor-validate.test.js && node apps/api/test/town-wander.test.js && node apps/api/test/town-event-service.test.js && node scripts/validate-town-scenes.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/ apps/api/src/modules/data/data.service.ts scripts/validate-town-scenes.js apps/api/test/town-building.test.js apps/api/src/modules/town-event/smashing-spree.logic.ts
git commit -m "feat(town): construções com interior (navegação, porta e validador)"
```

### Task 2: Building meshes by style

**Files:**
- Create: `apps/frontend/src/app/features/play/town-scene/town-buildings.ts` (+ spec)
- Modify: `apps/frontend/src/app/features/play/town-scene/town-world.ts` (`buildObstacle` delegates `kind === 'building'` to `buildBuilding`)

**Interfaces:**
- Consumes: Task 1 helpers, S5 `makeFadeable`.
- Produces:

```ts
export type BuildingPart = 'roof' | 'wall-front' | 'wall-back' | 'interior' | 'floor';
/** Every mesh gets userData.buildingId and userData.part; front = wall segments whose outward normal · (1,1)/√2 > 0 (camera side). Materials of roof/wall-front are made fadeable (cloned per building). */
export function buildBuilding(o: TownObstacle, ctx: { mat: MatFn; geo: GeoFn; own: OwnFn }): THREE.Group;
```

Styles, each built from primitives with the existing flat-shaded look:
- `tower` (Outpost): a stone cylinder shell in 3 tapering tiers like today's tower, but hollow, with the arched door on `angleDeg`, a plank floor, a decorative spiral stair along the inner wall, 3–4 barrels and crates, a brazier (emissive coals plus one `PointLight` `#ffb060`, no shadow, range 8, registered so it shares the campfire flicker). Fade only the camera-side half of the shell **above 1 m**. Below 1 m stays, so the outline reads.
- `church`, `tavern`, `oca`, `house`: shells, roofs and interiors. Their furnishing is done in S7 (oca) and S8 (church, tavern). Here they only need walls, a roof and a floor, so S7 and S8 can dress them.

- [ ] **Step 1: Write the failing spec**
  - A round tower building produces meshes with `part` set on all of them.
  - Every `wall-front` mesh's centroid lies on the camera side.
  - `roof`/`wall-front` materials expose a fade uniform.
  - Two buildings never share a fadeable material.
  - A `rect` style `house` with `rot: 45` puts its door mesh at `buildingDoorCenter`, within 0.2.
- [ ] **Step 2:** `cd apps/frontend && npx ng test --include='**/town-buildings.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-buildings.ts apps/frontend/src/app/features/play/town-scene/town-buildings.spec.ts apps/frontend/src/app/features/play/town-scene/town-world.ts
git commit -m "feat(town): malhas das construções por estilo"
```

### Task 3: Reveal controller and interior NPC picking

**Files:**
- Create: `apps/frontend/src/app/features/play/town-scene/town-interiors.ts` (+ spec)
- Modify: `apps/frontend/src/app/features/play/town-scene/town-runtime.ts`
  - The constructor creates `TownInteriors` from the world.
  - `tick()` calls `interiors.update(selfPose, dtMs)`.
  - `pick()` drops NPC hits whose `npcSpots[id].interior` building is not revealed. The ray must also stop at a closed building's shell: intersect the building meshes first, and drop any character or NPC hit farther than the first shell hit **while that building is closed**.
- Modify: `apps/frontend/src/app/features/play/town-scene/npc-occlusion.spec.ts` (interior NPCs are tested with their building forced open)

**Interfaces:**
- Produces:

```ts
export const INTERIOR_OPEN_M = 4, INTERIOR_CLOSE_M = 4.5;
export class TownInteriors {
  constructor(def: TownSceneDef, world: THREE.Object3D);
  update(self: { x: number; z: number } | null, dtMs: number): void;
  isRevealed(buildingId: string): boolean;
  /** Tests/print harness. */
  forceOpen(buildingId: string | null): void;
}
```

- [ ] **Step 1: Write the failing spec**
  - Self at 3.9 m from the door → revealed. At 4.3 m, coming from inside → still revealed (hysteresis). At 4.6 m → closed.
  - Self inside the interior → revealed.
  - `null` self → all closed.
  - The first `update` with self inside → revealed at once, with no ease from closed.
  - Runtime: an NPC with `interior` is not returned by `pick` while closed, and is returned after `forceOpen`.
  - A non-interior NPC is unaffected.
- [ ] **Step 2:** `npx ng test --include='**/town-interiors.spec.ts' --include='**/town-runtime.spec.ts' --include='**/npc-occlusion.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-interiors.ts apps/frontend/src/app/features/play/town-scene/town-interiors.spec.ts apps/frontend/src/app/features/play/town-scene/town-runtime.ts apps/frontend/src/app/features/play/town-scene/npc-occlusion.spec.ts
git commit -m "feat(town): teto some perto da porta; NPC de dentro só clicável com ele aberto"
```

### Task 4: The Outpost rebuilt

**Files:**
- Modify: `town_scenes.json` (`map_outpost`), then sync the mirror
- Modify: `apps/frontend/src/app/shared/scenery/scenery-geometry.ts` (add the decor kinds `palisade`, `tent`, `cart`, which are procedural, low-poly and vertex-coloured) and `TOWN_DECOR_KINDS` in shared
- Modify: `tools/town-assets/preview/town-entry.ts` if a shot needs `forceOpen`

Catalogue content:
- Replace `{kind:'tower', x:36, z:36, r:4, height:90}` with `{kind:'building', id:'outpost_tower', style:'tower', shape:'round', x:36, z:36, r:6.5, wallHeight:90, wallThickness:0.8, door:{angleDeg:45, width:2.4}}`.
- `storage` goes just outside the door, about 2 m to the screen-right of the door centre, facing screen-down. `mailbox` and `father_marcelus` sit near the door, outside. Every NPC keeps a POI within 3 m, as the validator demands.
- Add 2–3 low-weight POIs inside the tower, so wanderers sometimes go in.
- Existing tents and fences: keep them, moving them only if the wider tower collides.
- `decor`: `skirt` (`extent 64`, a dirt ground fading to a sparse field, `fadeTo` near the fog colour). Zones: a `ring` of `tuft`/`stump`/`rock`/`deadtree`, sparse; one palisade line plus 2 `tent` and 1 `cart` props outside the fence, "without overdoing it" (spec §7).

- [ ] **Step 1:** Edit the catalogue and the scenery kinds, then sync.
- [ ] **Step 2:** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node scripts/validate-town-scenes.js && node apps/api/test/town-scenes-catalog.test.js && node apps/api/test/town-building.test.js`. Expected: PASS. Update the Outpost-specific assertions in `town-scenes-catalog.test.js` if they pinned the old tower radius.
- [ ] **Step 3:** Take prints: `node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s06 map_outpost default max_n max_s max_e max_w close self:42,42 self:36,36 self:36,52`. These cover the door, inside, and far away (closed). Read them. Expected: no flat background anywhere; the tower opens at the door and inside; Storage is visible outside at all times; the tower top is never visible.
- [ ] **Step 4:** Measure with `?townPerf=1` (default and stress 200) and append the results to `docs/validation/2026-12-town-perf.md`.
- [ ] **Step 5:** Write the docs: an `ARCHITECTURE.md` dated entry ("Buildings with interiors": wall band in TownNav, door rule, quest-giver-only interiors, Storage never inside, reveal hysteresis, pick filtering), `ENGINEERING_NOTES.md` (the API and the client share `TownNav`, so building geometry changes are protocol changes: re-run the town API tests), and `STATUS.md`. Add an openspec delta: append to `openspec/changes/town-scenes-v2-foundation/`, or create `town-building-interiors`. Validate with `--strict`.
- [ ] **Step 6: Commit**

```bash
git add town_scenes.json apps/frontend/public/data/town_scenes.json apps/frontend/src/app/shared/scenery/scenery-geometry.ts packages/shared/src/town/town-scene.types.ts apps/api/test/town-scenes-catalog.test.js tools/town-assets/preview/town-entry.ts docs/validation/2026-12-town-perf.md ARCHITECTURE.md ENGINEERING_NOTES.md STATUS.md openspec/changes/
git commit -m "feat(town): Outpost com torre larga e interior, chão estendido"
```
