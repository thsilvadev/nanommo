# S10: Caelum's walkable wall, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let characters climb Caelum's high wall. A big arched door on the wall's inner face leads to an internal staircase. The character disappears into it for a few seconds, reappears on the walkway at the top, walks the fortress parapet (with archer posts), and comes back down the same way. This works for click-to-move and for idle wandering, identically on every client and on the server.

**Architecture:**
- **Navigation levels.** `TownSceneDef.decks` declares raised walkable strips. `TownNav` keeps its ground grid and builds one grid per deck, and gains a level-aware `route()`: walk to the stair door, transit for a fixed time, walk on the deck.
- **Movement.** Every movement function in `town-wander.ts` (`walkLeg`, `movePose`, `townMoveArrival`, `resumeWander`) moves from `nav.path` to `nav.route`. `TownPose` gains `y`, `level` and a `'stairs'` state. `TownMove` and POIs carry an optional `level`.
- **Server.** `TownRosterService.move` accepts `{x, z, level?}` and validates it on that level's grid.
- **Client.** A click raycasts the `wall-top` meshes before the ground and sends the deck level. Characters render at `pose.y` and are hidden during `'stairs'`.

The protocol stays backward compatible: a missing `level` means the ground.

**Tech Stack:** TypeScript shared package, NestJS, three.js, Node contract tests.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §9 (S10)

## Global Constraints

- Preconditions: S9 is merged (walls inside the square, `wall-top` meshes, a free stair zone at `x = 6`, z ∈ [34,46]).
- **One** entrance (user: "uma entrada em um desses muros"): an arched door in the inner face of the **left high wall** (`x = 6`, z ≈ 40). The door faces `+x`, whose dot with screen-down is 0.707, so it is visible.
- The deck is the top of both high walls (an L: `x∈[0.8,5.2], z∈[0.8,71]` and `z∈[0.8,5.2], x∈[0.8,71]`, inset from the merlons) at `y = 14`.
- Stair transit duration: **4000 ms** each way. During it the pose is `state: 'stairs'` and the character is not drawn.
- Walking speeds (`TOWN_WALK_SPEED`, `TOWN_MOVE_SPEED`) are unchanged. Leg timing still fits in `TOWN_LEG_MS` (the transit counts as walking time).
- Wander POIs on the deck: 3–4 "archer posts" with `lookAt` outward, at a **low weight** (1).
- Backward compatibility: an entry or move without `level` means the ground, and every other town (no `decks`) keeps byte-identical poses. Prove it with golden poses.
- The client and the server must compute the same pose: the code is shared. This is a protocol change, so it needs an openspec change, `town-wall-walk`, validated with `--strict`.
- `debug-logs/` is never committed. Stage files by path.

## Review Focus

- **Determinism across levels:** the same entry and the same `t` give the same pose on the API (`apps/api/test`) and the frontend (Karma). The golden test lives in Task 2.
- A click **on the wall face** (not the top) or **on a merlon**: snap to the nearest deck cell if the hit is within 1 m of the top surface, otherwise to the ground in front of the wall. The test lives in Task 4.
- **Sleeping or emoting on the deck**, then reloading: the pose is restored at `y = 14` with no fall. The test lives in Task 2 (sleep at a deck point).
- A **Smashing Spree** or other server feature placing things with `nav` (vases are only in Sierra, but keep the guard): ground-level APIs must ignore deck grids. The test lives in Task 1 (`blocked()` and `reachableFrom()` are ground-only, unchanged).
- A **server move with an unknown `level`**: `400 INVALID_TARGET`. The test lives in Task 3.

---

### Task 1: Decks and `route()` in `TownNav`

**Files:**
- Modify: `packages/shared/src/town/town-scene.types.ts`, `town-nav.ts`, `town-scene-validate.ts`
- Create: `apps/api/test/town-decks.test.js`

**Interfaces:**
- Produces:

```ts
export interface TownDeck {
  id: string;
  y: number;
  rects: { x: number; z: number; w: number; d: number }[];   // axis-aligned, world units
  stair: { door: { x: number; z: number }; landing: { x: number; z: number }; ms: number };
}
// TownSceneDef gains: decks?: TownDeck[]
// TownPoi gains: level?: string
export interface TownPoint { x: number; z: number; level?: string | null }
export type TownRouteStep =
  | { kind: 'walk'; level: string | null; y: number; path: [number, number][] }
  | { kind: 'stairs'; from: string | null; to: string | null; ms: number; door: { x: number; z: number }; landing: { x: number; z: number }; y0: number; y1: number };
// TownNav additions
route(from: TownPoint, to: TownPoint): TownRouteStep[];          // ground↔deck through the stair; same level → one walk step (same path as path())
nearestReachableOn(level: string | null, x: number, z: number, fromX: number, fromZ: number): [number, number] | null;
deckAt(x: number, z: number): TownDeck | null;                    // the deck whose rect contains (x,z)
```

Validator rules:
- deck ids are unique;
- `y > 0`;
- every rect lies inside the town;
- the stair door is a free ground cell reachable from the spawn;
- the landing lies inside a deck rect;
- every POI with a `level` names an existing deck, and its point lies inside that deck.

- [ ] **Step 1: Write the failing test,** using a synthetic def: a wall rect blocking `x∈[0,6]`, a deck over it, and a door at (6.8, 40).
  - `route(ground (30,40) → deck (3,10))` is `[walk ground → door, stairs 4000, walk deck landing → (3,10)]`.
  - The reverse route mirrors it.
  - `route` with the same level equals `path`.
  - `blocked`, `reachableFrom` and `freeCellCount` are unchanged by adding `decks` (compare with the def without `decks`).
  - The validator rejects a landing outside the deck and accepts the real shape.
- [ ] **Step 2:** `pnpm --filter @nanommo/shared build && node apps/api/test/town-decks.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement. Deck grids use the same 1-unit cells, and only cells whose centre is inside a rect are free.
- [ ] **Step 4:** Rebuild and run the test plus `node apps/api/test/town-scenes-catalog.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/ apps/api/test/town-decks.test.js
git commit -m "feat(town): níveis de navegação (decks) e rota com escada"
```

### Task 2: Level-aware wandering and moves

**Files:**
- Modify: `packages/shared/src/town/town-wander.ts`
- Modify: `packages/shared/src/town/town-scene.types.ts` (`TownPose` gains `y?: number; level?: string | null`, and `state` adds `'stairs'`; `TownMove` gains `toLevel?: string | null; fromLevel?: string | null`)
- Modify: `apps/api/test/town-wander.test.js` (golden poses)

**Interfaces:**
- Consumes: `route()`, `TownRouteStep` (Task 1).
- Produces: `positionAt(def, nav, entry, tMs)` with the same signature, now returning `y` and `level` (`y = 0`, `level = null` on the ground). `townMoveArrival(nav, move)` counts the stair `ms`. POIs with a `level` are wander destinations on that deck.

The internal change: an `alongRoute(steps, travelledMs-or-metres)` helper replaces `alongPath`. Walk steps advance by distance at the given speed. A stair step consumes `ms` of time and yields `{ state: 'stairs', x/z interpolated from door to landing, y interpolated from y0 to y1 }`. `walkLeg`'s speed scaling uses the total walk length, with the available time reduced by the stair `ms`.

- [ ] **Step 1: Write the failing tests.**
  - **Golden poses:** before changing anything, record `positionAt` for 3 seeds × 20 times in every current town and save them into the test file. After the change, deep-equal them, ignoring the new `y: 0, level: null` fields.
  - A move to a deck point is in `'stairs'` state for 4000 ms after it reaches the door, and ends at `y = 14` on the deck.
  - `townMoveArrival` includes the 4000 ms.
  - A sleeping entry whose sleep pose is on the deck returns `state 'sleep'` with `y = 14`.
  - A deck POI is reached by wanderers in a synthetic def with one deck POI of weight 100.
- [ ] **Step 2:** Build shared and run `node apps/api/test/town-wander.test.js`. Expected: FAIL. Record the golden data first, with the old code.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run `node apps/api/test/town-wander.test.js && node apps/api/test/town-decks.test.js && node apps/api/test/town-roster.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/ apps/api/test/town-wander.test.js
git commit -m "feat(town): passeio e clique-para-andar entre chão e muralha"
```

### Task 3: Server move with a level

**Files:**
- Modify: `apps/api/src/modules/presence/town-roster.service.ts`. `TownMoveTarget`'s `{x, z}` variant gains `level?: string | null`. `move()` validates the level against `def.decks` (otherwise `INVALID_TARGET`), clamps x/z to the deck rect or the town, uses `nearestReachableOn`, and stores `move.fromLevel` (from the current pose's `level`) and `move.toLevel`.
- Modify: `apps/api/src/modules/gateway/nanommo.gateway.ts` (`town:move` passes `level` through and type-checks it)
- Modify: `apps/api/test/town-roster.test.js`

- [ ] **Step 1: Write the failing tests.**
  - `move({x:3, z:10, level:'caelum_wall'})` in a def with that deck stores `toLevel: 'caelum_wall'`.
  - An unknown level throws `INVALID_TARGET`.
  - A target without `level` behaves exactly as before.
  - A character on the deck moving to the ground gets `fromLevel: 'caelum_wall'`.
- [ ] **Step 2:** Build and run `node apps/api/test/town-roster.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run the same test plus `node apps/api/test/town-event-service.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/presence/town-roster.service.ts apps/api/src/modules/gateway/nanommo.gateway.ts apps/api/test/town-roster.test.js
git commit -m "feat(town): servidor aceita destino em cima da muralha"
```

### Task 4: Client (draw at height, hide in the stairs, click on the wall)

**Files:**
- Modify: `apps/frontend/src/app/features/play/town-scene/town-character.ts` (`update()` sets `object3d.position.y = pose.y ?? elevation` and `visible = pose.state !== 'stairs'`)
- Modify: `apps/frontend/src/app/features/play/town-scene/town-runtime.ts`
  - `groundPoint()` becomes `walkPoint(x, y): { x; z; level } | null`, which raycasts `wall-top` meshes first.
  - The click snap: a hit within 1 m below the top surface counts as the deck; a wall-face hit lower down projects to the ground in front of the wall.
  - `markDestination` gets a `y`.
- Modify: `town-scene.types.ts` (handle `groundPoint` → `walkPoint`), `town-scene.component.ts` (`moveTo({x, z, level})`), `apps/frontend/src/app/core/town.store.ts` (`moveTo` passes the level)
- Modify: `town-fade.ts`. A character on the deck never fades the wall it stands on: skip boxes whose top is ≤ the self `y` + 0.1.
- Test: `town-runtime.spec.ts`, `town-character.spec.ts`, `town-scene.component.spec.ts`

- [ ] **Step 1: Write the failing specs.**
  - A character whose pose is `{ y: 14, state: 'walk' }` renders at y 14.
  - `'stairs'` is hidden.
  - `walkPoint` on the wall top returns `level: 'caelum_wall'`.
  - On the ground in front, `level: null`.
  - On the wall's inner face at mid-height, the ground point in front.
  - The component click sends the level.
- [ ] **Step 2:** `cd apps/frontend && npx ng test --include='**/town-scene/**/*.spec.ts' --include='**/town.store.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/app/features/play/town-scene/ apps/frontend/src/app/core/town.store.ts
git commit -m "feat(town): personagens sobem e andam na muralha de Caelum"
```

### Task 5: The Caelum deck, the stair door, archer posts and docs

**Files:**
- Modify: `scripts/town-layouts/caelum.mjs`. Add the deck `caelum_wall` (the L rects above, `y: 14`). Its stair door sits at (6.8, 40) and its landing at (3, 40), with `ms: 4000`. Add 3–4 deck POIs (`level: 'caelum_wall'`, weight 1, `lookAt` outward) and the archer-post decor on the deck: quivers, straw targets, torch hooks. These are deck props, rendered by `town-world` as children of the wall.
- Modify: `apps/frontend/src/app/features/play/town-scene/town-world.ts`. Draw a big arched door mesh in the wall's inner face at the stair door, with darkness inside.
- Regenerate `town_scenes.json` and sync the mirror.
- Create: `openspec/changes/town-wall-walk/` (proposal, tasks, a spec delta for the town movement protocol: levels, stairs, `TownMove.toLevel`, backward compatibility). Validate it with `pnpm exec openspec validate town-wall-walk --strict`.
- Modify: `ARCHITECTURE.md` (navigation levels), `ENGINEERING_NOTES.md` (pose `y`/`level`; golden poses must stay identical for towns without decks; `groundPoint` replaced by `walkPoint`), `STATUS.md`.

- [ ] **Step 1:** Regenerate the catalogue, then run `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node scripts/validate-town-scenes.js && node apps/api/test/town-caelum-layout.test.js && node apps/api/test/town-decks.test.js && node apps/api/test/town-wander.test.js`. Expected: PASS. Extend `town-caelum-layout.test.js`: the deck exists, its door is reachable, and `route(spawn → deck POI)` contains a `stairs` step.
- [ ] **Step 2:** Take prints with the clock fixed so a self character is mid-route: `node tools/town-assets/preview/shoot-town.mjs debug-logs/cidades-vivas/s10 map_emperial_capital_caelum default max_n self:3,20 self:7,40 --stress=40`. Read them. Expected: characters visible walking on the wall top, the door readable, the self character on the deck not fading the wall.
- [ ] **Step 3:** Manual check in the dev app: click the wall top, watch the character walk to the door, vanish for about 4 s, appear on top and walk; then click the ground and it comes back down.
- [ ] **Step 4:** Write the docs and validate the openspec change.
- [ ] **Step 5: Commit**

```bash
git add scripts/town-layouts/caelum.mjs town_scenes.json apps/frontend/public/data/town_scenes.json apps/frontend/src/app/features/play/town-scene/town-world.ts apps/api/test/town-caelum-layout.test.js openspec/changes/town-wall-walk ARCHITECTURE.md ENGINEERING_NOTES.md STATUS.md
git commit -m "feat(town): muralha andável de Caelum com escadaria interna"
```
