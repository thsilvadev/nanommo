# S11: Town animals (engine, Sierra's chicken, the Outpost's dog), implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the towns server-driven animals that every player sees identically. The first two:
- **Sierra's chicken** always flees players. When cornered, it flies off into an unreachable pen and comes out after 2 minutes.
- **The Outpost's dog** always follows the online player carrying the most meat, and barks now and then.

**Architecture:**
- **Shared:** fauna types, the catalogue entries (`fauna` per town) and a pure `faunaPoseAt(leg, t)` interpolator, used by the server and the client.
- **Server:** a new `town-fauna` module runs a light ~2 Hz loop, only for towns with an online character, behind a Redis lock per town. Each animal has a **pure brain function** `(state, ctx) → { state, leg? }`, unit-tested with no I/O. The service feeds the brains online player poses (from the roster state through `positionAt`) and, for followers, the top holder of an item. Holder data is aggregated by SQL at most every 10 s, and only the chosen id is published, never quantities. Legs go out on the existing `gateway:map:presence` channel as `town:fauna`; joining clients get a `town:fauna:snapshot`.
- **Client:** loads the animal GLBs, interpolates legs, picks animations by gait, and plays positional sounds.

**Tech Stack:** NestJS 10, ioredis, TypeORM raw SQL, the shared town package, three.js `AnimationMixer`, the existing `GameAudioService`.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §10

## Global Constraints

- Preconditions: S6 (buildings) and S8 (Sierra, with the `coop` pen prop in the skirt) are merged.
- **Server decides, everyone sees the same thing** (user, B1).
- **Only online characters count** (user) for fleeing, following and holder selection. Offline or sleeping characters are ignored.
- **Only the carried inventory counts** (`inventory_items.location = 'inventory'`), never the warehouse (user).
- Meat is `mat_meat`.
- **Clicking the chicken or the dog does nothing** (user). Animals are not pickable.
- The chicken's pen time is exactly **120 000 ms**.
- The loop runs at ~**500 ms**, only for towns with ≥ 1 online character in the roster. One owner per town, through the Redis lock `town:fauna:lock:<mapId>` (`SET NX PX 2000`, renewed each tick).
- The holder query runs at most once every **10 s** per town per item.
- Sounds: free CC0 (or licences tracked per policy: non-CC0 goes in `UNLICENSED_ASSETS_README.txt`, CC-BY in `CREDITS.md`). At most one sound per animal every ~20 s, with jitter. The volume falls off with the distance to the camera target, through `GameAudioService.playAt(name, { volume, rate })` on the effects channel.
- Models: free sources (Quaternius, KayKit, Sketchfab per `~/.sketchfab_token` policy). If a Quaternius Google Drive link hits "Quota exceeded", **ask the user** to download it from itch.io. Read every licence before use.
- `PRNG`: `Mulberry32` seeded per animal and decision index. Never `Math.random()` in brains.
- `debug-logs/` is never committed. Stage files by path.

## Review Focus

- **A town with nobody online:** the loop stops for that town. Animals resume from their stored state, and a stored leg already in the past just ends at its `to`. The test lives in Task 3.
- **Two API instances or a restart:** only the lock owner ticks, and after a restart the lock expires within 2 s and ticking resumes. The test lives in Task 3 (the fake Redis honours `NX PX`).
- **The followed player leaves the town or goes offline:** the dog drops the follow on the next decision. The test lives in Task 2.
- **The chicken cornered next to the pen,** or the pen unreachable by flight: the flight always targets the pen point. The pen is outside the nav, so the brain must not call `nav` for the pen point. The test lives in Task 2.
- **A client joins mid-leg:** the snapshot gives the current legs and the pose interpolates from `startAt`. Late events with an older `rev` are dropped. The test lives in Task 4.

---

### Task 1: Shared fauna types, catalogue and interpolation

**Files:**
- Create: `packages/shared/src/town/town-fauna.ts`
- Modify: `packages/shared/src/town/town-scene.types.ts` (`TownSceneDef.fauna?: TownFaunaDef[]`), `town-scene-validate.ts`, `index.ts`
- Create: `apps/api/test/town-fauna-shared.test.js`

**Interfaces:**
- Produces:

```ts
export const TOWN_FAUNA_SPECIES = ['chicken', 'dog', 'cat', 'macaw', 'monkey'] as const;
export type TownFaunaSpecies = typeof TOWN_FAUNA_SPECIES[number];
export type TownFaunaGait = 'idle' | 'walk' | 'run' | 'fly' | 'climb' | 'hidden' | 'lie' | 'unicycle' | 'poke';
export interface TownFaunaDef {
  id: string; species: TownFaunaSpecies;
  home: { x: number; z: number; radius: number };
  pen?: { x: number; z: number };                 // chicken: outside the walkable square
  perches?: { x: number; z: number; y: number }[]; // macaw/monkey (S12)
  follows?: { itemId: string };                   // dog: mat_meat; cat: mat_milk (S12)
}
export interface TownFaunaPoint { x: number; z: number; y?: number }
export interface TownFaunaLeg {
  animalId: string; species: TownFaunaSpecies; rev: number;
  from: TownFaunaPoint; to: TownFaunaPoint; startAt: number; endAt: number; gait: TownFaunaGait;
  sound?: { kind: string; at: number } | null;
  followId?: string | null; // character id being followed (no quantities, ever)
}
export interface TownFaunaPose { x: number; z: number; y: number; facing: number; gait: TownFaunaGait }
/** Linear on the ground; 'fly' adds a sine arc of height min(6, 0.35·distance); 'climb' interpolates y only after reaching x/z; 'hidden' → gait hidden for the whole leg. Before startAt → from; after endAt → to with gait 'idle' (or 'hidden'/'lie' kept). */
export function faunaPoseAt(leg: TownFaunaLeg, tMs: number): TownFaunaPose;
```

Validator rules:
- fauna ids are unique per town;
- `home` is a free and reachable cell;
- `pen` is **outside** `[0,w]×[0,h]` (unreachable by construction);
- `follows.itemId` exists in `items.json`. Pass the item ids through `opts.itemIds` from `DataService`, as `questGiverIds` was added in S6.

- [ ] **Step 1: Write the failing tests:**
  - `faunaPoseAt` at `startAt`, the midpoint and `endAt`;
  - a fly leg peaks at its midpoint at the expected height;
  - a climb leg keeps `y = from.y` until x/z arrive;
  - `facing` points along the motion;
  - the validator rejects a pen inside the square and accepts one outside.
- [ ] **Step 2:** `pnpm --filter @nanommo/shared build && node apps/api/test/town-fauna-shared.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement. Thread the `opts.itemIds` through `data.service.ts` and `scripts/validate-town-scenes.js`.
- [ ] **Step 4:** Rebuild and run the test plus `node scripts/validate-town-scenes.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/ apps/api/src/modules/data/data.service.ts scripts/validate-town-scenes.js apps/api/test/town-fauna-shared.test.js
git commit -m "feat(fauna): tipos, catálogo e interpolação compartilhados"
```

### Task 2: Pure brains for the chicken and the dog

**Files:**
- Create: `apps/api/src/modules/town-fauna/brains/chicken.brain.ts`, `apps/api/src/modules/town-fauna/brains/dog.brain.ts`, `apps/api/src/modules/town-fauna/brains/brain.types.ts`
- Create: `apps/api/test/town-fauna-brains.test.js`

**Interfaces:**
- Produces:

```ts
export interface FaunaCtx {
  now: number; def: TownSceneDef; nav: TownNav; animal: TownFaunaDef;
  players: { id: string; x: number; z: number }[];  // ONLINE only, current poses
  holderId: string | null;                          // followers: top online holder of animal.follows.itemId, else null
  rng: Mulberry32;                                  // seeded `${animal.id}:${decision}`
}
export interface FaunaState { leg: TownFaunaLeg | null; decision: number; mode: string; until: number; data?: Record<string, number> }
export type FaunaBrain = (state: FaunaState, ctx: FaunaCtx) => FaunaState; // returns same object if nothing changes; a new leg ⇒ state.leg replaced and rev+1
export const chickenBrain: FaunaBrain;
export const dogBrain: FaunaBrain;
```

Rules (user, with Claude's numbers):

**Chicken:**
- When idle: peck around `home` within its radius. A new walk leg every 4–8 s; `cluck` sound with probability 0.25 per leg.
- If an online player is within **4 m**: **flee**. Try 12 directions away from the nearest player, at 6–9 m. Take the first reachable cell that increases the distance to every player within 6 m. Gait `run`, sound `squawk`.
- **Cornered:** no such cell, **or** 3 flees within 20 s. Then **fly** to `pen` (gait `fly`, ~3 s) and enter `mode 'penned'` until `now + 120000`.
- After that, a `fly` leg back to a reachable cell within 3 m of the square edge nearest the pen, then back to idle.
- Players are ignored while penned.

**Dog:**
- If `holderId` is set and that player is in `players`: **follow**. Every decision (≤ 1 s), a `walk` or `run` leg (run if > 6 m away) to the reachable cell 1.5 m behind the player, toward the dog. `followId = holderId`.
- Otherwise: idle around `home`, sometimes `lie` (mode `rest`, 20–60 s).
- `bark` sound with probability 0.2 per new leg, minimum 20 s between sounds (`data.lastSoundAt`).

- [ ] **Step 1: Write the failing tests,** with a synthetic Sierra-like def and Outpost-like def built from the shared nav:
  - no players → the chicken stays within `home.radius`;
  - a player at 2 m → the next leg is `run` and ends farther from the player;
  - a player wall forming a corner (a synthetic nav with walls) → the leg is `fly` to `pen` and the mode is `penned`;
  - penned + `now` < `until` → players ignored;
  - at `until` → a fly-out leg to a reachable cell;
  - the dog with `holderId='a'` and player `a` present → its leg ends within 2 m of `a` and `followId === 'a'`;
  - player `a` absent → no follow, `followId` null;
  - the same inputs and seed → the same output (determinism).
- [ ] **Step 2:** Build the API and run `node apps/api/test/town-fauna-brains.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/town-fauna/brains/ apps/api/test/town-fauna-brains.test.js
git commit -m "feat(fauna): cérebros da galinha e do cachorro"
```

### Task 3: The `TownFaunaService` loop, Redis state and publishing

**Files:**
- Create: `apps/api/src/modules/town-fauna/town-fauna.module.ts`, `town-fauna.service.ts`, `fauna-holders.ts`
- Modify: `apps/api/src/app.module.ts` (import the module)
- Modify: `apps/api/src/modules/presence/town-roster.service.ts`. Add `onlinePoses(mapId: string, now: number): Promise<{ id: string; x: number; z: number }[]>`: online ids from `players:online`, intersected with the town's roster states, posed with `positionAt`.
- Modify: `apps/api/src/modules/gateway/nanommo.gateway.ts`. Relay `town:fauna`. After emitting `town:roster` on join, also emit `town:fauna:snapshot` with `{ mapId, serverNow, legs }`.
- Create: `apps/api/test/town-fauna-service.test.js` (fake Redis with `NX PX` semantics, fake repo; the style of `town-event-service.test.js`)

**Interfaces:**
- Produces:

```ts
export const FAUNA_TICK_MS = 500, FAUNA_LOCK_PX = 2000, FAUNA_HOLDER_TTL_MS = 10000;
export class TownFaunaService implements OnModuleInit, OnModuleDestroy {
  tickTown(mapId: string, now: number): Promise<void>;     // lock → load states (hash `town:fauna:<mapId>`) → for each animal whose leg ended or brain wants to re-decide → brain → save → publish `town:fauna` { mapId, leg }
  snapshot(mapId: string): Promise<{ mapId: string; serverNow: number; legs: TownFaunaLeg[] }>;
}
// fauna-holders.ts
export function topHolderSql(): string; // SELECT "characterId", sum(quantity) q FROM inventory_items WHERE location='inventory' AND "itemId"=$1 AND "characterId" = ANY($2::uuid[]) GROUP BY 1 ORDER BY q DESC, "characterId" ASC LIMIT 1
export class FaunaHolders { constructor(query: (sql: string, params: unknown[]) => Promise<any[]>); top(mapId: string, itemId: string, onlineIds: string[], now: number): Promise<string | null>; } // cached FAUNA_HOLDER_TTL_MS
```

Which towns tick: every 500 ms, the set of towns with fauna, intersected with towns where `onlinePoses` is non-empty. Read the online set once per tick. If the map presence service already offers a cheaper "towns with online characters" index, use it.

- [ ] **Step 1: Write the failing tests.**
  - With no online characters in Sierra, `tickTown` publishes nothing and does not take the lock.
  - With one online player near the chicken, a `town:fauna` publish with a `run` leg.
  - Two service instances on the same fake Redis: only one publishes per tick.
  - The lock expires after `PX` and the other instance takes over.
  - The holder cache: two `top()` calls within 10 s run one query.
  - The SQL contains `location='inventory'` and never `warehouse`.
  - The published payload has no quantity field.
- [ ] **Step 2:** Build and run `node apps/api/test/town-fauna-service.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement. `onModuleInit` uses `setInterval`, cleared in `onModuleDestroy`, as `MarketService` does with its expiry timer.
- [ ] **Step 4:** Rebuild and run the test plus `node apps/api/test/town-roster.test.js` and `node apps/api/test/town-event-gateway.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/town-fauna/ apps/api/src/app.module.ts apps/api/src/modules/presence/town-roster.service.ts apps/api/src/modules/gateway/nanommo.gateway.ts apps/api/test/town-fauna-service.test.js
git commit -m "feat(fauna): laço do servidor com lock por cidade e publicação dos trechos"
```

### Task 4: Assets and the client renderer

**Files:**
- Create: `tools/fauna-assets/` (`README.md`, `build.mjs`, `fauna.config.mjs`, `package.json`; modelled on `tools/monster-assets/`). It outputs `apps/frontend/public/assets/fauna/chicken.glb` and `dog.glb`, with clips renamed to `idle`, `walk`, `run`, `fly` (chicken: a flap), `lie` (dog) and `bark` (dog; optional). If a clip is missing, build a simple procedural one in the client (bob or flap) and say so in the README.
- Create: `apps/frontend/public/assets/sounds/fauna_cluck.mp3`, `fauna_squawk.mp3`, `fauna_bark.mp3`, from CC0 sources, with the licence recorded.
- Modify: `apps/frontend/src/app/shared/game-audio.service.ts` (`SoundName` gains the three names)
- Create: `apps/frontend/src/app/features/play/town-scene/town-fauna.ts` (+ spec)
- Modify: `apps/frontend/src/app/core/town.store.ts` (fauna legs signal, keyed by `animalId`, keeping the highest `rev`; applies `town:fauna:snapshot` and `town:fauna`)
- Modify: `town-runtime.ts` (`setFauna(legs)`, ticked like characters, not in `pick()`), `town-scene.types.ts` (handle), `town-scene.component.ts` (wires the store to the runtime)
- Modify: `town-interiors.ts` / `town-fade.ts` (S6/S5): animals count like characters for nothing, since only self triggers reveals. Animals inside a closed building are simply under the roof; no change needed beyond confirming it in a spec.

**Interfaces:**
- Consumes: `TownFaunaLeg`, `faunaPoseAt` (Task 1).
- Produces: `class TownFauna { constructor(scene, assetBase, audio?: { playAt(name, opts): void }); setLegs(legs: TownFaunaLeg[]): void; update(nowMs: number, dtMs: number, camTarget: {x,z}): void; dispose(): void }`. A sound plays once when `nowMs` crosses `leg.sound.at`; it never replays for the same `rev`.

- [ ] **Step 1:** Source the assets. Search, read the licences, download into `tools/fauna-assets/source/` (gitignored), build, and Read a preview render. Record the licences.
- [ ] **Step 2: Write the failing specs.**
  - The store keeps the highest `rev` per animal and ignores an older one arriving late.
  - `TownFauna.update` places the chicken at `faunaPoseAt` and selects the `run` clip for a run leg.
  - A sound plays exactly once per leg.
  - The volume decreases with distance.
  - The runtime's `pick()` never returns an animal.
- [ ] **Step 3:** `cd apps/frontend && npx ng test --include='**/town-fauna.spec.ts' --include='**/town.store.spec.ts' --include='**/town-runtime.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run the same command. Expected: PASS.
- [ ] **Step 6: Commit**

```bash
git add tools/fauna-assets/ apps/frontend/public/assets/fauna/ apps/frontend/public/assets/sounds/fauna_* apps/frontend/src/app/shared/game-audio.service.ts apps/frontend/src/app/features/play/town-scene/town-fauna.ts apps/frontend/src/app/features/play/town-scene/town-fauna.spec.ts apps/frontend/src/app/core/town.store.ts apps/frontend/src/app/features/play/town-scene/town-runtime.ts apps/frontend/src/app/features/play/town-scene/town-scene.types.ts apps/frontend/src/app/features/play/town-scene/town-scene.component.ts CREDITS.md UNLICENSED_ASSETS_README.txt
git commit -m "feat(fauna): modelos, sons e desenho dos animais na cidade"
```

### Task 5: Catalogue entries, end-to-end check and docs

**Files:**
- Modify: `scripts/town-layouts/sierra.mjs`. Add `fauna: [{ id: 'sierra_chicken', species: 'chicken', home: { <square's garden edge>, radius: 8 }, pen: { <the coop prop position from S8> } }]`.
- Modify: `town_scenes.json` (`map_outpost`). Add `fauna: [{ id: 'outpost_dog', species: 'dog', home: { x: 44, z: 44, radius: 6 }, follows: { itemId: 'mat_meat' } }]`. Sync the mirror.
- Create: `openspec/changes/town-fauna/` (proposal, tasks, a spec delta: server-driven animals, online-only, inventory-only holder, no quantities published, no click). Validate it with `--strict`.
- Modify: `ARCHITECTURE.md` (the fauna loop, the lock, brains as pure functions, the leg protocol), `ENGINEERING_NOTES.md` (never `Math.random` in brains; the holder SQL is inventory-only; a lock per town), `STATUS.md`.

- [ ] **Step 1:** Regenerate and sync the catalogue, rebuild, then run `node scripts/validate-town-scenes.js && node apps/api/test/town-fauna-shared.test.js && node apps/api/test/town-fauna-brains.test.js && node apps/api/test/town-fauna-service.test.js && node apps/api/test/town-sierra-layout.test.js`. Expected: PASS.
- [ ] **Step 2:** Local end-to-end on the dev stack (`pnpm dev:local`), with two characters in Sierra:
  - walk at the chicken: it runs;
  - corner it against a house: it flies into the coop;
  - after 2 minutes it comes out;
  - in the Outpost, a character with `mat_meat` in the inventory is followed by the dog; drop it into the warehouse and the dog stops following;
  - go offline: the dog stops.

  Both clients must see the same thing. Save prints to `debug-logs/cidades-vivas/s11/`. Giving a test character meat on the local DB counts as a DB mutation: ask the user first, or use a GM command if one exists.
- [ ] **Step 3:** Measure with `?townPerf=1` in Sierra (the extra animated meshes are negligible) and append to `docs/validation/2026-12-town-perf.md`.
- [ ] **Step 4:** Write the docs and validate the openspec change.
- [ ] **Step 5: Commit**

```bash
git add scripts/town-layouts/sierra.mjs town_scenes.json apps/frontend/public/data/town_scenes.json openspec/changes/town-fauna ARCHITECTURE.md ENGINEERING_NOTES.md STATUS.md docs/validation/2026-12-town-perf.md
git commit -m "feat(fauna): galinha em Sierra e cachorro no Outpost"
```
