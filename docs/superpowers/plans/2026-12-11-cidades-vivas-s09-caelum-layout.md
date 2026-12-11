# S9: Caelum (layout, walls and outskirts), implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Caelum as a walled capital:
- very high, thick medieval walls on the two upper screen edges, and a low but wide parapet on the two lower ones;
- a broad avenue from the top of the screen to the bottom and a narrower street from left to right, crossing at a nobler fountain;
- Prontera-like houses lining both;
- outside, snow and snowy pines at the foot of a hill to the south-west, and a wasteland of barracks and black mud ponds to the south-east.

**Architecture:**
- New obstacle kinds: `city_wall` (with crenellations and corner towers), `parapet`, and `banner` (a thin pole that never hides anyone).
- Generalised paving: `ground.paved` polygons with `herringbone` or `cobble`.
- New decor kinds: `pine`, `shack`, `mudpond`.
- A `house` variant `stone`, with an optional turret.
- The layout is generated in screen space by `scripts/town-layouts/caelum.mjs`, as Sierra's is in S8.
- The walls sit **inside** the 72×72 square, so S10 can make their top walkable without the navigation or the API's move clamp ever accepting points outside the square.

**Tech Stack:** three.js, the shared town package, Node scripts and contract tests.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §9 (S9); references `docs/superpowers/specs/assets/2026-12-11-cidades-vivas/ref-caelum-prontera-*.png` (inspiration only, nothing copied)

## Global Constraints

- Preconditions: S5, S6 and S8 are merged (paving, furniture and the house `variant`/`front`/`roofColor` fields).
- Screen ↔ world (spec §2.1):
  - the screen top corner is world `(0,0)`, the bottom corner `(72,72)`, the left corner `(0,72)` and the right corner `(72,0)`;
  - the upper-left edge is `x = 0`, the upper-right edge `z = 0`, the lower-left edge `z = 72` and the lower-right edge `x = 72`.
- **High walls** (user): about **14 m** tall and **6 m** thick, with crenellations, along `x ∈ [0,6]` and `z ∈ [0,6]` (the two upper edges), with towers at the corners. They're inside the square and block navigation.
- **Low parapet** (user): ≤ **1.5 m** tall and **4 m** wide, along `x ∈ [68,72]` and `z ∈ [68,72]`, with a readable top.
- **Avenue** along the world diagonal from (0,0) to (72,72), vertical on screen, about **10 m** wide, in creamy cobblestone. **Street** from (0,72) to (72,0), about **6 m**. **Fountain** at (36,36), nobler: an octagonal basin, a statue, flower beds with a low railing round it (as in the reference), leaving the crossing passable.
- Houses line the avenue and the street, fronts toward the road, with slate-blue roofs (`#56708f`..`#6b86a6`), cream stone walls and some conical turrets. Lamps and banner posts line the avenue.
- **Outside (decor):**
  - beyond the lower-left edge (`z > 72`, screen south-west): snow ground, snow-capped pines and a hill;
  - beyond the lower-right edge (`x > 72`, screen south-east): dark earth, ruined barracks and black mud ponds;
  - beyond the upper edges: only fog, sky and distant tower tops behind the walls.
- **Caelum NPCs:** storage, mailbox, father_marcelus, whitesmith_spitz, oracle; William wanders. None gives a quest, so all stand **outside**, at sensible corners: Spitz at a corner smithy with a forge, Father Marcelus on a chapel's steps, the Oracle in a purple tent, Storage and the Mailbox near the fountain. The two current balconies are removed.
- Leave room for S10: keep the inner face of the left high wall (`x = 6`) free between z ≈ 34 and z ≈ 46. That's where the stair door goes.
- `debug-logs/` is never committed. Stage files by path.

## Review Focus

- **The high walls must never hide the city.** They're on the screen-north edges, so the camera always sees their inner face. Check `max_n` with the target at the top corner. Task 4 prints this.
- **The parapet at the bottom:** characters standing just inside it stay visible at default zoom, because it's ≤ 1.5 m. Task 4 prints `self:` near `(70,70)`.
- **The avenue crossing the fountain:** wanderers walking from the top to the bottom must find a path around the fountain beds. The test lives in Task 4 (`nav.path` from (8,8) to (66,66)).
- **Free area** after the walls take 2 × 6 m bands: `freeCellCount ≥ TOWN_MIN_FREE_CELLS`, and every POI is reachable. The test lives in Task 4.
- **Banners and lamps** must not count as occluders (add `banner` to `IGNORED` in `npc-occlusion.ts` and keep them out of the fader). The test lives in Task 1.

---

### Task 1: Shared kinds (walls, parapet, banners, generalised paving)

**Files:**
- Modify: `packages/shared/src/town/town-scene.types.ts`, `town-nav.ts`, `town-scene-validate.ts`
- Modify: `apps/frontend/src/app/features/play/town-scene/npc-occlusion.ts` (`IGNORED` gains `obstacle:banner`)
- Test: `apps/api/test/town-decor-validate.test.js`, `apps/frontend/src/app/features/play/town-scene/npc-occlusion.spec.ts`

**Interfaces:**
- Produces:
  - `TOWN_OBSTACLE_KINDS` gains `'city_wall'` (rect, `height`, optional `towers: boolean`), `'parapet'` (rect, `height ≤ 1.5`, validated) and `'banner'` (circle r 0.3, `height`, `variant` = banner colour hex).
  - `TownSceneDef.ground.paved?: { poly: [number, number][]; pattern: 'herringbone' | 'cobble'; tones: [string, string, string] }[]`. S8's `ground.square` stays valid; the frontend treats it as one `paved` herringbone entry.
  - `house.variant` gains `'stone'` and `'stone_turret'`.
  - `TOWN_DECOR_KINDS` gains `pine`, `shack`, `mudpond`.
- Validator:
  - a parapet with `height > 1.5` is an error;
  - a `paved` polygon has ≥ 3 points, all inside the town.

- [ ] **Step 1: Write the failing tests.** A parapet at 2 m is rejected. A `city_wall` rect blocks its cells. `banner` is accepted. The occlusion spec says a banner between the camera and an NPC doesn't count as hiding.
- [ ] **Step 2:** Build shared and run `node apps/api/test/town-decor-validate.test.js`, then `cd apps/frontend && npx ng test --include='**/npc-occlusion.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same commands. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/ apps/api/test/town-decor-validate.test.js apps/frontend/src/app/features/play/town-scene/npc-occlusion.ts apps/frontend/src/app/features/play/town-scene/npc-occlusion.spec.ts
git commit -m "feat(town): muralha, parapeito, estandartes e pavimento por polígono"
```

### Task 2: Wall, parapet, banner, stone house and fountain meshes

**Files:**
- Modify: `apps/frontend/src/app/features/play/town-scene/town-world.ts`
  - `city_wall`: a stone body with a slightly battered base; a walkway slab on top with crenellations (merlons every 1.6 m on the **outer** edge, a low lip on the inner edge); arrow slits; round towers at the ends when `towers`. The top slab is a separate mesh named `wall-top`, which S10 raycasts against.
  - `parapet`: a wide low wall with a capstone.
  - `banner`: a thin pole with a hanging cloth in `variant`, swaying through a clock-driven animator.
  - `house` `stone`/`stone_turret`: cream stone, slate roof, a conical turret on one corner for `stone_turret`.
  - `fountain`: redesigned as an octagonal basin, a central pedestal with a statue (a low-poly knight figure built from primitives, original), animated water, flower beds with a low railing, and a size taken from `r`.
- Modify: `apps/frontend/src/app/features/play/town-scene/town-paving.ts`. Add `cobbleTexture(tones, seed)` and `buildPaved(paved[])`, which triangulates each polygon (`THREE.ShapeUtils`), uses world-space UVs and the same anisotropy and mipmaps as S8.
- Modify: `apps/frontend/src/app/shared/scenery/scenery-geometry.ts`. Add `pine` (a snow-capped cone stack), `shack` (a ruined barrack: broken planks and a sagging roof) and `mudpond` (a glossy black irregular disc, low).
- Test: `town-world.spec.ts`, `town-paving.spec.ts`, `town-decor.spec.ts`

- [ ] **Step 1: Write the failing spec.**
  - A `city_wall` has a child named `wall-top` at y≈height.
  - Merlons sit on the outer edge: for a wall along `x∈[0,6]`, the merlon x values are < 3.
  - `buildPaved` with a diagonal band polygon covers its area, measured by the bbox and the triangle area sum.
  - `cobbleTexture` is deterministic.
  - `pine`, `shack` and `mudpond` build.
- [ ] **Step 2:** `npx ng test --include='**/town-world.spec.ts' --include='**/town-paving.spec.ts' --include='**/town-decor.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/town-world.ts apps/frontend/src/app/features/play/town-scene/town-paving.ts apps/frontend/src/app/shared/scenery/scenery-geometry.ts apps/frontend/src/app/features/play/town-scene/*.spec.ts
git commit -m "feat(town): muralhas, casas de pedra, fonte nobre e calçamento de Caelum"
```

### Task 3: The Caelum layout generator

**Files:**
- Create: `scripts/town-layouts/caelum.mjs` (same structure as `scripts/town-layouts/sierra.mjs`)
- Modify: `town_scenes.json` (`map_emperial_capital_caelum`, generated), then sync the mirror
- Create: `apps/api/test/town-caelum-layout.test.js`

Layout:
- **Walls:** `city_wall` along `x∈[0,6], z∈[0,72]` and along `z∈[0,6], x∈[6,72]`, `height 14`, `towers: true` at (3,3), (3,69), (69,3). A gatehouse block at the top corner (0,0), so the avenue ends at a monumental gate, like the reference's castle front: visual and blocking.
- **Parapet:** along `x∈[68,72]` and `z∈[68,72]`, `height 1.2`, with a gap at the bottom corner for the south gate posts.
- **Paved:**
  - an avenue polygon, 10 m wide, along the diagonal from the gatehouse to the bottom corner;
  - a street polygon, 6 m wide, from (6,72) to (72,6), clipped by the walls;
  - a round plaza of radius ≈ 11 around the fountain;
  - tones `#e9e1cf`, `#ddd3bd`, `#cfc4ab` (`cobble`).
- **Fountain:** `r ≈ 4.5` at (36,36).
- **Houses:** about 16 `house` (`stone`/`stone_turret`) on both sidewalks of the avenue and the street, set back 1.5 m from the paving, `front` toward the road, with slate roofs varied in `roofColor` from `#56708f` to `#6b86a6`.
- **Lamps and banners:** lamps every ~8 m along both sides of the avenue; banners (blue and gold `variant`s) in pairs near the fountain and at the gate.
- **NPCs:**
  - `whitesmith_spitz`: a corner smithy (`shed` + forge props) at the avenue/street corner, screen north-west quadrant;
  - `father_marcelus`: on the steps of a chapel facade (`house` `stone_turret`, no interior) in the screen north-east quadrant;
  - `oracle`: a purple `tent` in the screen south-east quadrant;
  - `storage` and `mailbox`: by the fountain plaza on the screen-south side, always in view.
  - Each gets a POI within 3 m.
- **POIs:** at least 16. Fountain (4 sides), gate, both street ends, shopfronts, and the plaza. Leave the S10 stair zone free (`x = 6`, z ∈ [34,46]).
- **spawn:** on the avenue near the bottom corner, about (62,62).
- **Decor:**
  - `skirt` (`extent 64`, a snow ground on the screen south-west half fading to dark earth on the south-east). If one skirt ground can't express both, use two `ground` overrides through zones painted into the skirt texture, or extend `skirt` with `regions`; keep the shared type change small and validated;
  - zone `snow` beyond `z>72` (`pine` dense, `snow` mounds, a `hill` with snow, `peak` far);
  - zone `waste` beyond `x>72` (`shack` ×5–7, `mudpond`, `deadtree`, `crag`);
  - a north band of `peak` silhouettes only, far, half lost in fog.
- **Lighting:** keep the current bright `day` (the user said earlier Caelum is clear midday). Fog stays light.

- [ ] **Step 1: Write the failing test.** It asserts:
  - the walls cover `x<6` and `z<6` (blocked cells), and the parapet cells are blocked;
  - the avenue paving runs along the diagonal: its polygon contains (20,20) and (52,52);
  - every NPC spot is outside the walls and reachable;
  - `nav.path(8,8 → 66,66)` exists;
  - `freeCellCount ≥ 2500`;
  - the stair zone `x∈[6,9], z∈[34,46]` is free;
  - every house front faces its nearest road (dot > 0.5);
  - `validateTownScenes` reports no errors;
  - no `balcony` remains.
- [ ] **Step 2:** Build shared and the API, then run `node apps/api/test/town-caelum-layout.test.js`. Expected: FAIL.
- [ ] **Step 3:** Write the generator, run it, then sync.
- [ ] **Step 4:** Run the test plus `node scripts/validate-town-scenes.js && node apps/api/test/town-scenes-catalog.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add scripts/town-layouts/caelum.mjs town_scenes.json apps/frontend/public/data/town_scenes.json apps/api/test/town-caelum-layout.test.js
git commit -m "feat(town): Caelum com avenida, rua, muralhas e arredores"
```

### Task 4: Prints, performance and docs

- [ ] **Step 1:** Take prints: `node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s09 map_emperial_capital_caelum default max_n max_s max_e max_w close self:70,70 self:36,36 --stress=80`, and again with `--aspect=21:9`. Read them. Expected:
  - the walls close the top and never hide the city;
  - the parapet shows the snow on the south-west and the wasteland on the south-east;
  - the avenue reads from the top to the bottom of the screen;
  - every NPC is visible;
  - no flat background.
- [ ] **Step 2:** Iterate the generator until Step 1 passes.
- [ ] **Step 3:** Measure with `?townPerf=1` (0 and 200) and append to `docs/validation/2026-12-town-perf.md`.
- [ ] **Step 4:** Write `STATUS.md`, `ARCHITECTURE.md` (Caelum layout generator; walls inside the square, which keeps the nav and API clamp unchanged; the balconies retired from Caelum while the `balcony` kind stays supported) and `ENGINEERING_NOTES.md` (edit `caelum.mjs`, not the JSON).
- [ ] **Step 5: Commit**

```bash
git add docs/validation/2026-12-town-perf.md STATUS.md ARCHITECTURE.md ENGINEERING_NOTES.md
git commit -m "docs(town): Caelum v2 (layout, medições)"
```
