# Engineering Notes — NanoMMO

Permanent, append-only reference of hard-won technical traps and lessons from
`STATUS.md` sessions. Re-read only when a new bug falls in the same class
(JWT claims, ownership/IDOR, cwd, TypeORM `undefined`, idempotence, etc.).

Last session that added entries: 2026-12-23.

---

## 4.1 JWT claim mapping — absolute rule

The JWT carries **`userId`**, never `characterId`. Every controller must do:

```typescript
const character = await this.characterService.getCharacterByUserId(req.user.userId);
```
```typescript
// WRONG — always undefined
const characterId = req.user.characterId;
```

`GambitController` centralises this in a private `requireCharacter(req)` helper so no route
can forget it. Any new controller should reuse that shape.

## 4.2 Ownership must be enforced in the **query**, not in the controller

A bare `findOneBy({ id: pageId })` followed by a controller-level `if` is one refactor away from
being an IDOR. `GambitService` scopes every lookup with `{ id, characterId }` so ownership is part
of the predicate, and returns **404 (not 403)** — a 403 confirms the row exists.

## 4.3 The backend cwd is load-bearing

`DataService` resolves data files as `path.join(process.cwd(), '../../')`. Run from the repo root
and it looks in `/` and every getter silently returns `null`. **cwd must be `apps/api`.**
`char_xp_curve.json` is at the repo root, not `apps/api/src/data/`.

## 4.4 Verify the runtime value, not the file

The XP curve is read with `fs.readFileSync` at boot, so it cannot go stale — but the compiled
*code* could. Booting the real `DataService` class from `dist/` through a Nest application
context and calling `getXpToNextLevel()` is the only check that proves what actually loads.
Also confirmed there is no compiled JS in `src/` (`find apps/api/src -name '*.js'` → empty), so
the "Compiled JS in src/ vs dist/" trap from a previous session is not currently active.

## 4.5 TypeORM skips `undefined` columns on save

`character.currentMapId = undefined` is silently dropped, leaving a dead character still assigned
to a map. **Use `null`, not `undefined`.** This is why `handleCharacterDeath` sets
`character.currentMapId = null as any`.

## 4.6 A missing DB value in psql is a `NOT NULL` violation, not a NULL

Querying a column that does not exist, or a NOT NULL column with no row, produces a bare
`ERROR: unterminated quoted string` / `null value in column ... violates not-null constraint`
that looks like a shell quoting bug. **The DB columns are camelCase** (`"characterId"`,
`"mapKillCount"`, `"hpCurrent"`), never snake_case — a snake_case query silently fails and costs
real time. Always `psql` the error out; a 500 only tells you what the filter stripped.

## 4.7 `resolveBattle()` must be idempotent before you add any second caller

Effects were applied first and `resolved = true` set last, so any second delivery of the same
battle (BullMQ retry, or the §7.5 recovery pass) paid everything twice. The fix is a
**conditional claim** before any mutation:

```typescript
const claimed = await repo.createQueryBuilder().update(BattleQueueEntry)
  .set({ resolved: true })
  .where('"id" = :battleId', { battleId })
  .andWhere('"resolved" = false')
  .execute();
if (!claimed.affected) return;   // someone else already did it
```

## 4.8 You cannot `remove()` the BullMQ job you are currently executing

`job.remove()` inside its own handler throws "Job is locked". Guard on
`(await job.getState()) !== 'active'`. A `NotFoundException` from the processor should be a clean
discard, **not** a retried error — §7.6 legitimately deletes rows.

## 4.9 A character with no active gambit page never attacks

§7.3 treats an unmatched line as a *wasted* gauge fire, so a fresh character with no activated
gambit does nothing for the full 200-tick cap, and
`outcome = foe.hp <= 0 && self.hp > 0 ? 'win' : 'loss'`
(`packages/shared/src/battle-engine/index.ts:874`) scores the stalemate as a **loss**. Any E2E
must set and activate an `always → attack` page first, or it will look like an XP/queue bug.

## 4.10 Two param shapes for the same gambit concept

`gambit_catalog.json` and live payloads write `{ id, band }` inline; SPEC §8.2 writes
`{ id, params: { band } }`; `monsters.json` writes a third shape
`{ condition: { type, value }, action: { type } }`. The validator mirrors
`GambitEvaluator.readParams()` so **both** player shapes are accepted — rejecting the nested form
would reintroduce the exact silent-failure class of the `drop.dropRate` vs `drop.chance` bug.
**Any new data-file consumer must be tested against the real file contents.**

## 4.11 Food automation is outside Gambits

The obsolete `self_hungry` condition was removed from the shipped Gambit catalog. Food remains a generic `use_item` action, while automatic feeding is handled by the server-authoritative Diet/Auto Feed system. Do not reintroduce a Gambit condition as an Auto Feed substitute.

## 4.12 DTOs without class-validator decorators pass through the ValidationPipe

`SpendAttributePointsDto` has none, so the global `ValidationPipe` in `main.ts` does nothing and
`undefined` reaches the service. Guard in the service and throw `BadRequestException`, not a bare
`Error` — a bare `Error` is a **500**. `gambit.service.ts` previously threw bare
`new Error('Character not found')` on every path; those are now `NotFoundException`/`BadRequestException`.

## 4.13 Two implementations of the same rule

`CharacterService.gainXp()` and the inline loop in `BattleService.resolveBattle()` both implement
level-up. Only the latter runs. Only the latter was fixed for §6.3. When fixing a rule, grep for
every copy first. **Update:** as of 2026-09-27 the dead `CharacterService.gainXp()` was deleted
(see §5), so §6.3 level-up now has exactly one implementation at
`battle.service.ts:436-473`.

## 4.14 Battle durations are wall-clock; a 5-battle chain takes minutes

`endAt = startAt + durationTicks * 1000ms`, and a 5-battle chain is sequential and back-to-back.
A test that polls for 120 s will miss the resolve. Check `endAt` against `now()` in SQL before
choosing a timeout.

## 4.15 Test environment (no Docker, no sudo)

```bash
# PostgreSQL 16 — fresh cluster, no root needed
/usr/lib/postgresql/16/bin/initdb -D /tmp/kilo/pgdata -U nanommo --auth=trust
/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/kilo/pgdata -o "-p 5432 -k /tmp/kilo" -l /tmp/kilo/pg.log start
psql -h 127.0.0.1 -p 5432 -U nanommo -d postgres -c "create database nanommo;"

# Redis 7.2.5 — built from source into /tmp
curl -sSL -o redis.tar.gz https://download.redis.io/releases/redis-7.2.5.tar.gz
tar xzf redis.tar.gz && cd redis-7.2.5 && make -j"$(nproc)" MALLOC=libc
/tmp/kilo/build/redis-7.2.5/src/redis-server --port 6379 --daemonize yes --dir /tmp/kilo/redis --logfile /tmp/kilo/redis.log

# Backend — cwd MUST be apps/api, NODE_ENV=development enables synchronize:true
cd apps/api
set -a; . /tmp/kilo/test.env; set +a
node dist/apps/api/src/main.js
```

`NODE_ENV=development` is required for `synchronize: true` in `app.module.ts`.

---

## 4.16 `requeueBattlesAfterLevelUp()` race condition — production mitigations and future triggers

**Bug**: `requeueBattlesAfterLevelUp(characterId)` has no internal concurrency guard. If invoked twice in parallel for the same `characterId`, both calls execute the full `DELETE` (all unresolved queue entries) + `queueBattles()` (rebuild 5-deep chain) sequence. The second call's `DELETE` removes the first call's newly created entries, so the final state has 5 entries (not 10), but the work is done twice. No unhandled errors, no duplicate final entries, but race condition exists. Discovered via artificial `Promise.all` test calling the private function directly.

**Two premises that prevent this from firing in production today:**

1. **Single-threaded call paths (observed/tested in code):**
   - BullMQ Processor uses default `concurrency=1` — `@Processor('battle-queue')` at `battle-queue.processor.ts:11` with no concurrency parameter; `BullModule.registerQueue` at `battle.module.ts:28-37` does not set `defaultJobOptions.concurrency`. Only one `resolve-battle` job runs per worker process at a time.
   - Recovery pass uses sequential `for...of` with `await` at `battle-recovery.service.ts:77-80` — each `resolveBattle()` completes before the next starts. No `Promise.all`/`Promise.allSettled`.

2. **Atomic claim in `resolveBattle()` (inferred by analogy, not reproduced with real dual-worker test):**
   - `resolveBattle()` at `battle.service.ts:371-380` uses a conditional `UPDATE ... WHERE resolved=false` to claim the battle row atomically. If multiple workers in *separate processes* somehow pick up the same battle, the second sees `affected=0` and returns early. This protects XP/gold/drops idempotency (ENGINEERING_NOTES.md §4.7), and by extension would prevent double `requeueBattlesAfterLevelUp()` since it's called from inside `resolveBattle()` after the claim. **This path has never been exercised with a real test of two concurrent workers.**

**Future trigger warning — re-read this entry before any change that:**
- (i) Sets processor `concurrency > 1` (e.g., `@Processor('battle-queue', { concurrency: 5 })`)
- (ii) Parallelizes the recovery pass loop (e.g., `Promise.all(stale.map(...))`)
- (iii) Creates a new code path calling `requeueBattlesAfterLevelUp()` or `resolveBattle()` outside the two mapped callers (`battle-queue.processor.ts:33` and `battle-recovery.service.ts:79`)

---

## 4.17 `CharacterRig` = one WebGLRenderer per instance

`CharacterRig` (portrait, creator) creates its own `WebGLRenderer`, scene and camera per character. It is fine for one or two viewers and wrong for crowds: browsers cap live WebGL contexts (~16) and drop the oldest. Anything that shows many characters (the Town scene) must render them in one shared scene (`features/play/town-scene/town-runtime.ts`) and share assets through `CharacterAssetCache`. A `BodyAsset` is mutable (deformed vertices, skin canvas, single-parent root, mixer): never hand the same instance to two consumers — `CharacterAssetCache.body(sex)` returns a new one per call; only raw files are shared. A rig's `dispose()` must free only what it owns (never `ImageBitmap.close()` a cached image).

## 4.18 The Town roster includes offline characters

Town presence is **not** socket presence: the roster lists every character whose `currentMapId` is that Town and who is not travelling, online or offline (offline = asleep). Do not use it for "players online" — the indicator above the chat still uses `chat:connectedUsers` / online presence. Any new code path that starts or ends a trip, or moves a character in or out of a Town, must call `TownRosterService.syncCharacter(id, previousMapId)` after commit, or viewers keep a frozen character until they resync. `previousMapId` is tri-state: a map id, `null` (certainly not in a Town) or `undefined` (unknown — never re-joins a lazy entry, which would teleport it to the spawn).

## 4.19 `ping` is not a clock

The gateway `ping` handler is a plain keep-alive returning `'pong'`; it carries no time. Client code that needs server time (Town movement) must use `ServerClockService` (`time:sync` acks `{serverNow}`). Also: `rngForIndex(seed, k)` forks by advancing k steps — O(k). Never call it with epoch-derived indices (Town legs use a hash-seeded `Mulberry32` per leg instead).

## 4.20 Socket refresh race

A page refresh can connect the new socket before the old one's `disconnect` runs. Gateway `handleDisconnect` must ignore a socket that is no longer `connectedSockets.get(characterId)`; otherwise it clears online presence and Redis subscribers of the live socket (and, for Towns, puts a connected character to sleep).

## 4.21 The Town walk grid is 2D: footprints must include stairs, and nothing climbs

`TownNav` rasterises footprints on one 2D grid. A `balcony` blocks its `w×d` platform **and** its stairs strip (2 u wide, `TOWN_STAIRS_LENGTH` = 2.5 u, on the `stairs` side in the local frame before `rot`: e = +x, w = −x, s = +z, n = −z). An NPC with `y > 0` is drawn on the platform but its spot is a blocked cell: the validator checks the balcony's stairs foot instead (free, reachable, POI within 3 u). Grid cells are blocked by their centre, so a stairs foot exactly on a cell edge can land inside a neighbouring house — check it with `node scripts/validate-town-scenes.js`.

## 4.22 NPC outfits and costume pieces: bind space, not the posed bone

- Outfit meshes from `/assets/npcs/outfit-*.glb` must be rebound to the body's bones **by name** (`new Skeleton(ourBones, outfit.boneInverses)`); a plain `clone()` of a skinned mesh keeps drawing at its source bones (this also applies to skinned pack props like the chest — use `SkeletonUtils.clone`).
- Pin costume pieces in the bone's **bind** space (`boneInverses`), not from the bone's world position in the Idle pose: Idle tilts the head and torso, and offsets measured on the bind pose land wrong. Head pieces start from the eyes' centre (`Eyes` mesh bounds).
- The catalogue's mustache and other facial overlays are painted on the face texture by the portrait compositor; the Town does not compose them.
- Recolouring textures runs on the main thread when a Town opens: keep it byte math on a small canvas (512 px) and cached; `THREE.Color` per pixel over 1024² textures cost seconds.

## 4.23 Pinning to a posed bone: aim in world space, then convert to the model's frame

`bone.getWorldPosition()` is a world position. Assigning it to a child of the model only works while the model sits at the origin with no rotation. NPCs are dressed asynchronously, after they were placed in the town, so a piece set that way landed at twice the NPC's spot (William's backpack floated outside Caelum). Compute the world target, `model.add(piece)`, then `piece.position.copy(model.worldToLocal(target))`, and only then `bone.attach(piece)`. Do not premultiply the model's world rotation into a piece that is already its child.

## 4.24 Non-uniform scale after rotation skews primitives

`Object3D` applies scale in its own (rotated) frame: a 4-sided cone rotated 45° and scaled differently in x/z is a rhombus, not a rectangle. Build the shape on the target rectangle instead (see `hipRoofGeometry`).

## 4.25 `vercel.json` header sources are path-to-regexp, not regex

`(?:…)` and escaped dots inside an unnamed group throw "Invalid group". Use a named parameter with a custom pattern (`/:file(chunk-.*|main-.*)`) and check new sources with `path-to-regexp@3` (in `node_modules/.pnpm`) before pushing: an invalid source fails the Vercel deploy.

## 4.26 Town occlusion must be checked in perspective

The town camera has a low FOV but is close (18–70 u): a parallel-ray check (from the NPC along the view direction) passed an Aramaia NPC that a 7 u pillar hid at the closest zoom with the camera panned 1.5 u away. `npc-occlusion.ts` casts rays to real camera positions over a grid of panned targets at both zoom limits; use it (via `npc-occlusion.spec.ts`) whenever an NPC spot or a tall obstacle moves.

## 4.27 Anything that freezes a Town pose must anchor it

`/sleep` and emotes hold `positionAt(stateWithoutIt, at)`. If the write that ends or changes them also replaces the state underneath (a new seed, a cleared `move`), the "held" point is recomputed from a different history and the character teleports. Write an anchor `move` from the current pose to itself (see `TownRosterService.emote`), or carry the pose into `wakeFrom` (see `wakeState`).

## 4.28 The UAL sitting clip is a chair pose

`Sitting_*` in the Universal Animation Library keeps the thighs level at ~0.56 m with the pelvis 0.34 m behind the feet. Played on open ground, the character sits in the air. `/sit` adds a stool (top 0.46 m, 0.25 m behind; measured by forward kinematics on `body-*.glb` + `animations.glb`). Re-measure if the clip or the bodies change.

## 4.29 Character assets outlive deploys in the browser

`/assets/character/*` and `/assets/npcs/*` are cached for a day plus a week of stale-while-revalidate (`vercel.json`), so after a deploy players run new code against old asset files. Code must tolerate the previous version of an asset (a new clip is optional, never required), and a rebuilt file must be requested under a new URL (`ANIMATIONS_ASSET = 'animations.glb?v=N'`: bump N). Requiring the new `Dance`/`Sit` clips made every body fail to load for anyone with the old `animations.glb` cached.

## 4.30 Anything that ticks inside the Angular zone re-checks the whole app

zone.js turns every `setInterval`, `setTimeout`, `requestAnimationFrame` and DOM listener callback run inside the zone into an app-wide change detection, and most components are not `OnPush`. A render loop created in the zone cost 60 full checks per second. Start loops, polls and high-rate listeners with `NgZone.runOutsideAngular` and expose what the UI needs as signals. For wall-clock UI, read `UiClockService.now` instead of adding a timer. Regression tests: `town-scene.component.spec.ts`, `ui-clock*.spec.ts`.

## 4.31 Methods in `*ngFor` must not build new objects on every call

`*ngFor` without `trackBy` tracks by identity. A template method that returns fresh objects (`itemTooltipLines` used to) makes Angular destroy and recreate those DOM nodes on every change detection pass, even for hidden tooltips: 332 nodes per pass for a 40-item inventory. Memoize (see `CatalogService.memoTooltip`), use a `computed`, or track by index/id. `inventory-grid-performance.spec.ts` asserts zero DOM mutations for an unchanged pass.

## 4.32 Never animate elements that carry a CSS `filter`

A `filter` (blur especially) on an element whose transform animates is re-rendered every frame, and in Firefox it also keeps the animation off the compositor. The fog of war (~300 blurred, animated layers) cost ~40% of a core with the map open and ran at ~8 fps in software compositing. Bake the filtered result into an image once (`fog-sprites.ts`) and animate the image.

## 4.33 Component stylesheets have a hard 6 kB budget

`angular.json` fails the production build (and so the Vercel deploy) when any component stylesheet passes 6 kB. `map-board.css` is at the limit: put new map-board rules in `styles.css`, scoped under `app-map-board`.


## 4.34 Gear skinned meshes must keep the body's joint order

`gear-merge.ts` copies `skinIndex` from `gear-<sex>.glb` straight onto the body's skeleton. The gear build (`tools/character-assets/gear/lib/skeleton.mjs → writeSkeleton`) writes our 65 joints in the order of `body-<sex>.glb`'s skin; if the body files are ever rebuilt with another joint order, rebuild the gear too or every piece binds to the wrong bones.

## 4.35 Never dispose gear geometry or materials from a character

`mergedGearGeometry`, `visibleBodyGeometry` and `gearMaterial` return objects cached page-wide and shared by every character wearing the same set (that is what keeps a 200-player town at +0.25 draw calls per character). Removing a character only removes its `Gear` mesh; disposing its geometry or material blanks every other character.

## 4.36 Bump `GEAR_ASSET_VERSION` and rebuild the gear together

`/assets/character/*` is cached for a day plus a week of stale-while-revalidate. The GLBs and the atlas are cache-busted by `manifest.version` (a content hash, including transforms), but the manifest itself is fetched with `?v=GEAR_ASSET_VERSION` (`gear-manifest.ts`): bump it whenever `node tools/character-assets/gear/build-gear.mjs` changes `manifest.json`, or clients keep the old manifest pointing at hashes that no longer exist.

## 4.37 Shells hide the skin under them by band, not by region

Boot liners and the knee-to-mid-shin legging sit 2 mm off the skin; without hiding the skin under them they z-fight. The manifest carries per-sex `hide` bands (`{ region: 'calves', minY, maxY }`, bind-pose heights) and the runtime rule is: a vertex hides if its region is covered or it lies inside a band (a calves band also takes the knee's thigh vertices); a triangle hides when all three vertices do. Never simplify a shell: any simplification error lets the skin poke through.

## 4.38 The gear atlas must stay near-lossless

Lossy WebP subsamples chroma (4:2:0) and smears small flat-colour swatches into their neighbours: the Dark Knight's black armour turned teal. `encodeAtlas` uses `nearLossless`; `gear/test/build.test.mjs` checks those colours on the real build.

## 4.39 GLTFLoader renames duplicate node names

Three bows in `gear-rigid.glb` all have a `BowString` child; after loading they are `BowString`, `BowString_1`, `BowString_2`. Find the string with `bowString()` (prefix match), never `getObjectByName('BowString')`.

## 4.40 Gear sources need a Sketchfab token

`node tools/character-assets/gear/fetch-sources.mjs` downloads the Sketchfab models with the API token in `~/.sketchfab_token` (never in the repo). Every non-CC0/CC-BY source must be listed in `UNLICENSED_ASSETS_README.txt` (the build regenerates it).

## Music promise/fade ownership — 2026-11-22

Do not use a shared boolean cleared by every asynchronous `audio.play()` completion: an old map's promise can release a newer track's pending guard. Compare the audio element identity before clearing it. All music fades, including stop fades, must share the same cancellable frame owner. Volume changes must stop the outgoing crossfade element too; changing only the current element allows old music or captured fade values to escape Settings. The music transition tests use manually advanced RAF frames and deferred play promises to cover these races deterministically.

## Durable action feedback and stale confirmations — 2026-11-22

- A root tracker outlives editors. A local request flag is not proof that the currently mounted editor knows its saved draft; maintain per-instance request identities when restoring queued Gambits.
- Confirmation must bypass GET coalescing: a resource request started before terminal acknowledgement can return the pre-action snapshot. Compare returned character/inventory revisions with installed revisions before dismissing indicators.
- Do not discard an applied attribute response merely because an older resource event advanced a local request generation. Server stateVersion determines ordering.
- Cache terminal HTTP results against delayed pending-list responses. Unknown network outcomes keep the same idempotency key; absence from a bounded history is not success. All active-page changes share one conflict domain.

## 3D viewer inputs must compare by value — 2026-11-23

Realtime snapshots replace `character`/`inventory` objects on every battle, so anything derived from them (`appearance`, `portraitEquipment()`, hand types) is a new reference each time even when nothing changed. `CharacterViewerComponent.config` compares structurally (`sameConfig`); any new viewer input must stay JSON-serializable, or the comparison must learn about it. Otherwise each snapshot rebuilds the whole model (skin canvas, deformation, gear) and the grind freezes.

## Stance changes invalidate activity search reservations — 2026-11-23

Rebuilding `BattleQueueEntry` rows is insufficient when a solo `encounter_clocks` reservation survives. Gathering may project many avoided candidates before reserving an actual battle minutes ahead; Hunting then inherits that deadline through `reservedEncounter`. Cancel only a real stance change with no started encounter, inside the existing character lock and transaction. Ordinary loadout edits and repeated same-stance clicks retain their search identity. Regression uses the real queue generator and clock service, with a ten-minute reservation, and verifies normal Hunting timing, immutable active fights and Gathering journal delivery. The Gathering gauge remains valid in Hunting too.

A failed town gear download must not set `dressedKey`. Keep the prior outfit and let an identical later roster update retry; only completed dressing (or an intentional empty outfit) settles the key.

## Smashing Spree keys and phases — 2026-11-24

Phase guards (`ss:phase:<eventKey>:<kind>[:<minutes>]`) must stay unique per `eventKey` (`ss-<startMs>`, or `ss-dev-<ms>` for the dev tool); reusing a key silently skips that phase. Hit checks run in a fixed order (presence → active and `now < endsAt` → cooldown → vase exists → range → `HSETNX`): the cooldown is spent even by an out-of-range swing, and `endsAt` is checked on every hit because the end tick may run late while keys still exist. Prize grants run under `withCharacterQueueLock` (slot races with battle drops).

- **Gambit `use_item` target (2026-11-24).** `params.target` (`self`/`ally`/`foe`) decides who gets the item; when it is missing the engine falls back to `legacyItemTarget` (old pages, replays). Never change the legacy fallback: V2 replays of already simulated battles depend on it. New rules go in `item-target.ts` and apply only to lines with an explicit target.

## Battle arena traps — 2026-11-25

- Keep the arena chunk free of Angular: anything `arena-runtime.ts` imports must not import a component, directive or store (that is why `loadAppearanceCatalog`/`isWebglAvailable` live in `appearance-catalog.ts` and the damage-style rules in `battle-feedback-style.ts`). The screenshot harness bundles the runtime with esbuild and fails with "JIT compilation failed" the moment Angular sneaks in.
- With a low broadcast camera the horizon must stay on screen: pitch above half the vertical FOV shows only ground. Background layers sit behind the ground plane, which hides their lower part; size them so their ridge lands just above the horizon.
- Do not re-start a camera ease every time the wanted frame grows: during an intro it never finishes and actors leave the screen. Follow the target with a critically damped step instead.
- Generated monster clips play over the Idle body at the same weight; "which clip is playing" must prefer the clip over the Idle underlay.
- Never tint shared materials for a hit flash: gear and monster materials are shared across instances (`gearMaterial`, SkeletonUtils clones). Each arena view clones the materials it tints.
- Karma on the default port can pick up another session's Chrome and report its failures as yours; run with an isolated config/port when other sessions test in parallel.
- The solo battle log names the self actor `character` (the API's character snapshot has no `characterId`); never match a solo actor by character id. `fromSoloEntry` renames it.
- Every map transition bumps `gatheringCycle.cycleIndex` (map.service); a completed gather is an increment on the same map.
- `apps/frontend/.angular/cache` grows without bound across Karma/build runs (it reached ~40 GB and filled the disk); delete it when space runs low, it rebuilds itself.
- `mat4.getRotation` is wrong on a non-uniformly scaled matrix: build bone-local TRS directly (tools/monster-assets `attachCones`).
- A monster GLB replaced in place stays cached up to a day (`vercel.json`): rename or version it when its content changes.
- Monster files are reference-counted (`monster-model.ts`): `MonsterModel.load` takes a reference before awaiting the file and `dispose()` gives it back; `releaseMonsterFilesExcept` only frees files with no live model. Never dispose a monster's shared geometry/materials/textures yourself.
- three r170 assigns `WebGLRenderer` methods (`initTexture`, `compileAsync`, …) per instance in the constructor: a spy on `WebGLRenderer.prototype` never fires.
- The arena runtime does not draw while hidden, so `ArenaSceneSource` sees nothing between two views: decide whether a cached battle is still real from "did it leave the queue / did the arena see it start", never from its start time (a trip deletes queued battles while the map view is open).
- `MapBoard` is destroyed whenever another page opens: view choices that must survive navigation live in `WorldViewState` (root service).
- Monster GLBs rebuilt in place: set `rev` in `tools/monster-assets/monsters.config.mjs` (the manifest gets `file?v=<rev>`).
- Arena columns are absolute: a battle's grid is shifted by its offset (`ArenaSceneSource.layOut`), the camera frames from `scene.origin`, and the scenery group follows the camera x. Anything new placed in the arena must use absolute columns, and anything fixed to the world must scroll with `walked + cameraX`.
- Arena ground props are merged geometries: every part must have the same attributes (drop `uv` when mixing hand-built and three.js geometries) or `mergeGeometries` returns null.
- The arena water/ground draw order matters: the painted layers never write depth, so a 3D surface behind the far layer must draw before it (`renderOrder` between sky and far).
- Screenshot harness: `page.screenshot` with a clip, not `locator.screenshot` (the stability wait stalls under SwiftShader); one process per region when shooting many.


## Arena v2 round 3 traps — 2026-11-26

- A V2 `move` event with `reason: 'push'` or `'revive'` belongs to the caster (`actorId`) but carries the target's cells: whoever animates or counts moves must use `targetIds[0]` for those reasons.
- The engine records a step only when it completes: an actor killed (or a battle cut) mid-step has no event for the step under way. Renderers that stop at the last recorded cell show an actor standing idle before its death.
- Movement rule changes must be versioned on `BattleInputV2` (like `elementalRulesVersion`): flee/checkpoints re-simulate persisted inputs, so an unversioned change rewrites battles already shown to players. `movementRulesVersion: 1` caps the movement gauge while standing still.
- Battle sound follows two sources: the solo queue (`BattleStore.active()`, legacy `log.events`) and the party battle (`PartyStore.battle()`, V2 events). A new battle source needs its own audio path.
- Party travel decisions must use the solo rules explicitly (hunger: `townGuardHungry`); `preparePartyFood` feeds people and is for battle boundaries only.

## Round 4 traps — 2026-11-26

- `InventoryService.addItem(..., manager)` does not record the item as known (`markItemKnown` returns early in a transaction): a transactional grant must record it itself (`rememberKnownItem`, atomic SQL) or the item never appears in Gambit options.
- Extra hits of an area skill are `splash` events on purpose: anything counting `use_skill` (mastery XP, cooldown timers) must not see them. Damage displays must list `splash` with the damaging actions.

- **Arena orbit (2026-11-26):** the painted layers are flat planes facing the default camera; any camera yaw must turn them with it (`ArenaScenery.update(..., yawRad)`, group `arena:backdrop`), or their edges show the empty clear colour. The 3D ground ends ~40 m in front of the grid, which is why the orbit stops at ±70°.
- **Gear blade stretch:** `bladeStretch.from` is in metres along the built weapon (after scaling to `length`); measure the guard with a width profile of `gear-rigid.glb` before choosing it. `gear/build-gear.mjs --only` writes outputs with only those visuals: build everything.

## Ghost battles in the arena — 2026-11-26

- A solo battle the arena saw start that leaves the queue **without** a resolution was deleted by the server (travel, route commit, queue rebuild): `ArenaSceneSource.settleSolo` cuts it where it left (keeping its uncut form for a resolution that arrives late). Keeping it to its original `endAt` drew it over the real battle (`current` is the first match in insertion order) while the panel and the sounds followed `queue[0]`.
- The arena's resolutions come from `BattleStore.recentResolved()`, written in the same `battle:resolved` handler that drops the entry from the queue. Do not go back to an `effect` on `lastResolved`: effects run after the frame can already see the queue without the entry, and a single-value signal loses resolutions that land together.
- Travel/stance changes keep **every** unresolved entry whose start has passed (`startedBattlesOf` in `map.service.ts`); "the first started one by order" can be an ended battle whose Bull job is late, and then the running battle was deleted.
- `MapService` tests build the service without its constructor (`this.logger` is undefined there): module-level loggers for code those tests reach.
- **Gambit priority does not cross gauges (2026-11-26):** `attack` lines feed the attack gauge, `use_skill`/`use_item` lines the cast gauge, and the cast is checked first each tick. A higher-priority `always → attack` never stops a lower `always → <skill>` line: gate skill lines with a condition (e.g. `self_has_status: disarm`). Monster skills come from `skill_trees.json` `monsterSkills`, not `trees`: a test that looks them up in `trees` silently runs monsters without skills.

## GM commands and columns added after deploy — 2026-11-26

- A new column that must not break a deploy landing before its migration: `select: false, insert: false, update: false` **and no `default` in the entity**. TypeORM puts every column with an entity `default` in the `INSERT ... RETURNING` list (`EntityMetadata.getInsertionReturningColumns`), so a default alone breaks registration on the old schema. Read it with a raw query that tolerates the missing column (`GmAccessService`).
- GM commands: add a class in `modules/gm/commands/`, list it in `GM_COMMAND_CLASSES`, and import its module in `GmModule`. Throw `GmCommandError` (or a Nest `HttpException`) for problems the GM should read; anything else is logged as a failure.
- GM-scheduled Smashing Spree keys are `ss-gm-<startMs>`; `startOfEventKey` must keep accepting the `dev-`/`gm-` prefixes.

## Production freeze of 2026-11-27 (encounter-chain lock and the DB pool) — 2026-11-27

- `withCharacterQueueLock` and `PartyService.serialized` share the Postgres advisory key `character:<id>` (session lock vs `pg_advisory_xact_lock`). A waiter must never hold a pooled connection: it used to block in `pg_advisory_lock` on its own connection while the party transaction holding the key needed one more connection to finish; with the pool drained, the API froze (Postgres cannot see a cycle that goes through the Node pool). The lock now uses `pg_try_advisory_lock` and releases the connection between attempts.
- Bull concurrency adds up per queue: `battle-queue` runs resolve (4) + queue (2) + every world-activity handler (1 each) at once — about 12 jobs, each able to hold a lock connection and open a transaction. The TypeORM pool is `DB_POOL_MAX` (default 30, pg default was 10) with `connectionTimeoutMillis` (15 s): starvation errors and retries instead of hanging.
- A gatherer whose encounters are all fled pre-combat gets an empty queue: the party pulse (500 ms) backs off `EMPTY_QUEUE_RETRY_MS` for that character instead of regenerating every pulse.

## Arena painted layers and 3D props — 2026-11-27

- three.js draws **every transparent mesh after every opaque one**, whatever its `renderOrder` (`renderOrder` only sorts inside the opaque list and inside the transparent list). The arena's painted layers are transparent planes that depth-test without writing depth, so an opaque prop behind one gets the painting drawn over it and looks see-through; lowering the layer's `renderOrder` does not help. Any new foliage model with `alphaMode: BLEND` has the same problem among props: convert it to `alphaTest`.
- The `near` layer (22 m) turns with the camera yaw while the prop strip runs ±90 m along x, so turned to ±70° many props are behind it. Per-fragment discard slices props while dragging; drawing the painting in a separate pass first puts distant props on top of the painted hedge (rejected visually). Current guard: `nearLayerScale` shrinks each prop whole about its base so it never crosses the layer. Keep `ArenaProps.update(travelled, yawRad)` fed with the same yaw as `arena:backdrop`.
- **Regions without painted layers (2026-11-27):** `NO_PAINTED_LAYERS` / `NO_NEAR_LAYER` in `arena-scenery.ts` (kwaioua_forest). Their background and fog come from `arenaLight(region).background/fog`, set by the runtime when the region changes (fog adds a shader define: the props and ground recompile once on that change). The night fog hides everything past ~45 m from the default camera, so props placed deeper only cost triangles.
- **Modelled props (`props.glb`):** load once per page (`loadModelGeometries`, shared and never disposed) and count into the region's `pending`, so the map fade waits for them. A new modelled kind needs `build-arena-props.mjs` (`PROP_MODELS`), `MODEL_PROPS` and a rebuild; never edit `props.glb` by hand. Non-uniform instance scale breaks `reachOf`/`nearLayerScale` (horizontal reach): grow props uniformly (`ArenaPropSpec.grow`).

- **caete (2026-11-27):** from the default and battle cameras the `FRONT` band (z 15–26) is below the frame, at or behind the camera: plants put there are only seen from the orbit, so density belongs in `BEHIND`. Only kinds in `FLAT_PROPS` (spec-enforced) may lie in the battle band; `sprout` is there because it stays below 0.22 m. With caete's day fog (7–56 m) the `DEEP` band is 80–100% fogged. `ArenaLight.stars` decides the night dome, not `NO_PAINTED_LAYERS`. In specs, `THREE.Color#getHSL` works in linear space by default: pass `THREE.SRGBColorSpace` to compare with hex colours.

- **Arena v2 everywhere (2026-11-27):** no region draws painted layers; `NO_NEAR_LAYER` derives from `NO_PAINTED_LAYERS`. A sky dome's `horizon` must equal `ArenaLight.background` (the fog colour) or a seam shows at the ground's far edge (spec-enforced). At ~100 m from the camera anything taller than ~15 m overflows the top of the frame: distant silhouettes (peaks, hills) must stay low or they read as walls. Model props carry baked vertex colours, so a per-instance tint cannot turn a green bush yellow — use the procedural `bush` (grey vertex colours) for dry/coloured foliage. `ShaderMaterial`s pushed into a set's `extras` fade through their `opacity` uniform (scenery update sets it). `terrainHeight`/`arenaHeight` take an optional shore drop: keep the JS and GLSL versions in step. `modelMatrix` is not declared in a `ShaderMaterial` fragment shader: pass what you need through a varying.

- **Arena v2 review (2026-11-27):** dense undergrowth is a forest trait only (`arena-v2-regions.spec.ts` caps plants per region). A region without fog needs its sky dome's `below` colour (land-coloured under the horizon) or the ground plane's far edge shows. `groundRecolor` replaces the ground texture's hue in the terrain shader (luma × colour): a plain `groundTint` multiply cannot turn the green texture blue. Snow-capped props use light instance colours with the rock's darkness in the vertex colours (the instance colour multiplies both).

## Reconnect amplification and chat throttling — 2026-11-28

- `BattleStore.bindEvents()` owns personal-resource resync after reconnect. Adding another `connected` consumer in `PlayComponent` doubles inventory/equipment/queue reads (CharacterStore may share its in-flight read). Keep party invalidations separate from connection resync.
- Nest Throttler's default key includes controller/handler and IP, not route parameter values: all four `/chat/history/:channel` reads share one handler budget. Reconnecting every two seconds can produce 120 history requests/minute with only one player. Share an in-flight history read and observe `Retry-After`; expose that response header through CORS for the frontend on another origin.
- Installed Nest 10 `WebSocketsController.getConnectionHandler()` registers `() => disconnect.next(client)` and drops Socket.IO's reason argument. An optional second argument on `handleDisconnect` will always be undefined. Capture transport reasons with `client.once('disconnect', ...)` inside `handleConnection`, before asynchronous work, and log no auth/payloads.
- HTTP 429 proves a rejected read, not why a WebSocket disconnected or why a WebGL context was lost. Keep those causal questions separate. See `docs/handoff/2026-11-27-quebra-quebra-reconexao-e-429.md`; the initial transport failure remains unproven.

## Nest Socket.IO response key collision — 2026-11-28

- Never put domain data in a truthy top-level `event` field returned by a gateway handler: `IoAdapter.bindMessageHandlers` treats it as `WsResponse` and calls `socket.emit(response.event, response.data)` instead of the acknowledgement. A TownEventSnapshot object there encodes an EVENT with an object name, which the client rejects as `invalid payload`. This caused the Smashing Spree late-arrival reconnect loop. Use `townEvent` in roster DTOs. Tests must pass replies through the installed adapter and Encoder/Decoder, not only call the handler directly.

## Combat snapshot stats and item timing — 2026-12-01

- `BattleService.buildCharacterSnapshot()` must hand `calculateDerivedStats()` the whole `equipmentStats`, like the Character sheet does. A hand-picked subset silently drops gear HP/SP, evasion, crit, attack speed and CTR in combat: the sheet and the priest said 470 max HP while every battle clamped HP to 344. Regression: `apps/api/test/combat-snapshot-equipment-stats.test.js`.
- New solo encounters run on the V2 simulator (`simulateBattleV2Solo`); `BattleEngine.simulateBattle` only replays engine-v1 logs, so never change v1 rules. V2 rule changes go behind an input version (`movementRulesVersion`, `itemRulesVersion`) set in both `solo-adapter.ts` and `SharedBattleService`, so queued/persisted inputs replay as generated.
- Before `itemRulesVersion: 1`, character items waited for the Cast gauge (16 ticks at DEX < 20). Each skill cast reset it, and a true item line blocked the skill below it, so a caster could idle for 8 s at low HP with potions in the bag. Regression: `apps/api/test/potion-immediate-intent.test.js`.

## Never nest PartyService.serialized inside the queue lock — 2026-12-01

- `BattleService.withCharacterQueueLock` (and so `runFutureCombatMutation`) holds the session advisory lock `character:<id>` on its own pooled connection. `PartyService.serialized` takes the same key with `pg_advisory_xact_lock` from another connection, so calling it inside the mutation waits forever: the HTTP request never returns, the Redis queue lock keeps renewing and that character's battle queue freezes until the API restarts. `/inventory/discard` shipped this way. Inside `runFutureCombatMutation`, use a plain transaction (the held lock already serializes against party work) and query `active_battle_participants` directly. `partyCoordinator()` always returns the service, so this hits solo characters too.
- The same trap sits one level down: `runFutureCombatMutation` → `invalidateAndRebuildFutureCombatQueue` → `queueBattles` → `party.queueIfMember` → `tickParty` → `serialized`. For a grinding party member it hung every non-intent future-combat mutation (mastery ranks, attributes, discard). `queueBattles` now checks `queueAuthority` and, when this character's lock is already held, marks `deferPartyTick`; `withCharacterQueueLock` runs that tick only after the advisory and Redis locks are released. Lock release is logged as `[battle-queue-lock] released … heldMs=`.

## Staged equipment changes must never throw inside battle resolution — 2026-12-07

- Unequip/swap during an active battle only stages `pendingEquipmentChanges`; `applyPendingEquipmentChanges` runs inside `resolveBattle` (and FLEE). Any exception there rolls back the resolution, and since it is deterministic every Bull retry fails too: the row stays `resolved=false`, travel waits on it forever (`waiting-on-expired-battle`), and boot recovery (`resolveStaleBattles` rethrows) would refuse to start the API. Staged swaps now keep the incoming item reserved in its inventory row (`inventoryItemId`) and swap in place; staged unequips check capacity when staged; anything that still cannot apply is cancelled, never thrown. Anything added to the resolution transaction must handle its own expected failures instead of throwing.

## Throttler: per-route buckets with a full-window block; push state instead of polling it — 2026-12-07

- `@nestjs/throttler` 6 keys the limit by `Controller-handler-tracker`, so each route has its own budget, and once exceeded the route is blocked for `blockDuration`, which defaults to `ttl` (a flat block, not a sliding recovery). A long `ttl` therefore means a long lockout. The global window is 10 s (`UserThrottlerGuard`, tracked by verified JWT `userId`); auth routes keep 60 s `@Throttle`.
- Never poll `GET /characters` on a short timer to discover a server-side transition. Publish the authoritative snapshot instead (`BattleService.publishQueueUpdated`, or `hydrate` / a hydrated event name in `party_outbox`) and keep at most a slow fallback poll. Work that must run on arrival belongs in a path both the socket and the fallback reach (`MapBoard.reconcileAndHandleArrival`), not inside the poll callback.
- Party outbox events that can change the recipient's Character/Inventory are hydrated by `shouldHydratePartyEvent`. Regeneration notices are `reason:'resources'` and stay light: they go to every member every 10 s.

## Drop RNG streams must include the battle seed — 2026-12-07

- Never key a reward/drop stream on `monsterId` + per-monster kill count alone. That count is shared by every character and reset by `resetEncounterSequence()` on every map exit/death, so the same kill numbers replay the same drops and the same equipment rolls for everyone. `resolveRewards()` threads the battle `seed` into `resolveDrops()`/`resolveGlobalItemDrops()`; any new reward roll must also derive from it.

## Never save a Character after a helper loaded and saved its own copy — 2026-12-09

- TypeORM has no identity map: two `findOne` calls return two objects, and `save()` writes every column that differs from the database row. If a helper loads its own Character, changes a column and saves, a caller that saves its earlier copy afterwards writes the old value back. That resurrected `pendingEquipmentChanges` after every battle and caused an item dupe. Helpers that run inside a flow which saves the Character afterwards must take that Character as a parameter and change it (see `applyPendingEquipmentChanges(…, owner)`). Test fakes that return the same object from every `findOne` hide this.

## Town scene: clone cached materials before fading; never send a wanderer as `{npcId}` — 2026-12-11

- `town-world.ts` caches `MeshStandardMaterial`s by colour, so look-alike houses (same `houseVariation`) share one material instance. The occlusion fade writes a `uFade` uniform on the material, so fading a shared material fades every house with that colour. A fadeable obstacle must draw with its own clones of the cached materials (one set per obstacle, owned and disposed with the world) before `makeFadeable` patches them. Regression: `TownWorld fadeables` in `town-fade.spec.ts` (two houses at the same spot, disjoint materials).
- A wanderer NPC (`TOWN_WANDERER_NPC_IDS`, today `william`) has no `npcSpot`, on purpose. Sending him as `town:move { npcId: 'william' }` fails with `UNKNOWN_NPC`, and the client swallows town-move errors, so the click silently moves nothing. Send a plain `{x, z}` point short of his live position (`approachPoint`, 1.6 m). There is no `approach` form in the `town:move` protocol: the gateway only reads `vaseId`, `npcId` or `{x, z}`, and an `{ approach }` body turns into `{x: NaN, z: NaN}` → `INVALID_TARGET`. `TownRosterService.move()` has an internal `approach` target, but the client cannot reach it without a gateway change.

## Town buildings: geometry is protocol; shadows ignore the reveal dither — 2026-12-11

- The API and the client share `TownNav` (`packages/shared/src/town/town-nav.ts` + `town-building.ts`). A building's footprint, wall thickness, clearance or door gap decides which cells the server accepts for `town:move`, where `nearestReachable` snaps a click and where Smashing Spree vases may land. Changing any of them (or a building in `town_scenes.json`) is a protocol change: rebuild shared and the API and re-run `node apps/api/test/town-building.test.js`, `town-scenes-catalog.test.js`, `town-roster.test.js` and `node scripts/validate-town-scenes.js`, not only the frontend specs.
- Old saved town poses can fall inside a new wall band (e.g. after the Outpost tower grew from r 4 to 6.5): `TownNav.path` then walks them out once in a straight segment, through the wall. Expected for one move; do not "fix" it by snapping saved poses.
- The interior reveal (and the occlusion fade) only patches the colour material; the shadow pass still draws the dissolved shell. A tall building keeps its interior in the sun's shadow even while open, so an interior has to be readable from its own shadowless light plus the hemisphere ambient (the Outpost brazier: 40, range 11). Never give an interior light a shadow to compensate (a point-light shadow costs six passes).
- Decor triangles count in full even off-screen: each kind is one `InstancedMesh`, culled as a whole. `prop_tuft` is 330 triangles, `prop_stump` 1178, `prop_deadtree` 1486, so a 0.03/m² tuft ring 60 m wide alone is ~280k. Check `renderer.info` (the harness prints it per shot) against the ~400k scene budget after changing any density or ring.

## Town lights and trees seen from above — 2026-12-11

- A point light low over a wide clearing barely lights it: irradiance scales with the cosine of the incidence angle, so at 1.2 m high a light 20 m away hits the ground at ~3° and contributes almost nothing, whatever its intensity. Raising the intensity only burns the middle. Kwaiouá's bonfire light sits at 2 × r (9.6 m) with decay 1.
- The town camera looks down on trees from 30–57 m. The arena's `trunk` kind (a bare 30 m trunk) shows its flat cut top there; use `sapopema` (trunk under a canopy) or a `giant_tree`, whose trunks stop inside the crown (scaled to 0.9 in height inside the 30 m frame).
- The harness `--perf` numbers move by 2× when other processes share the GPU (Docker VM, browsers of other agents): measure A/B interleaved in the same session, never against an older table only.

## Sierra layout, paving and the meadow ground — 2026-12-11

- Sierra (`map_town`) in `town_scenes.json` is generated by `scripts/town-layouts/sierra.mjs` (screen-space data through `townScreenToWorld`). Edit the script, run it, then `node scripts/sync-frontend-data.js`; a hand edit of the JSON is lost at the next run. `apps/api/test/town-sierra-layout.test.js` guards zones, roofs, the bridge route and the Smashing Spree.
- The Smashing Spree runs in Sierra and throws at event start when fewer than 500 vases fit (spacing 1.2, outside buildings, ≥ 1.5 m from POIs, ≥ 2 m from NPC spots). Every table, bench, bed, shed or water rect eats vase room: re-run the layout test (20 seeds) after adding furniture.
- Furniture kinds (`table_set`, `bench`, `garden_bed`, `shed`, `water`) are obstacles: an NPC spot or POI whose 1 m cell centre falls within footprint + 0.4 m clearance is "blocked" for the validator, even when the point itself looks clear. The forge `shed` blocks its footprint, so its roof overhangs the front by `SHED_OVERHANG_M` (1.8 m) and Loren stands there.
- A texture whose `image` is swapped for one of another size after its first upload must be `dispose()`d before `needsUpdate`: three (WebGL2) allocated immutable storage for the first size and `texSubImage2D` silently fails. The meadow ground does this when `green_grounds/ground.webp` replaces its 256 px placeholder.

## Caelum layout, walls and painted skirt — 2026-12-11

- Caelum (`map_emperial_capital_caelum`) in `town_scenes.json` is generated by `scripts/town-layouts/caelum.mjs`. Edit the script, run it, then `node scripts/sync-frontend-data.js`; a hand edit of the JSON is lost at the next run. `apps/api/test/town-caelum-layout.test.js` guards the walls, the paving, NPC corners, the route round the fountain, the free area and the S10 stair zone (`x ∈ [6,9]`, `z ∈ [34,46]` must stay free).
- The high walls sit **inside** the 72×72 square (bands `x < 6`, `z < 6`): they cost ~800 free cells, so `TOWN_MIN_FREE_CELLS` (2500) is the binding constraint when adding houses there (the layout is at ~2900).
- A `city_wall`'s crenellations go on the side farther from the town centre; a wall built on the town's centre line has no "outside" and picks +thin axis. Its `towers: true` puts towers at both ends, `'start'`/`'end'` at one: two walls meeting at a corner each with `true` stack two towers there.
- An NPC spot just north (screen) of a house is hidden by it from the town camera; `npc-occlusion.spec.ts` catches it. In Caelum the avenue is the only line with nothing south of it, which is why Storage and the Mailbox stand on its edges south of the fountain.
- `Box3.setFromObject` only updates the object's own world matrix, not its parents': in specs call `world.group.updateMatrixWorld(true)` first, or a child of a positioned obstacle reads in local space.

## Town decks: poses have a height and a level — 2026-12-11

- `positionAt` poses carry `y` and `level` (0 and null on the ground) and a `stairs` state. Anything placed from a pose must use `pose.y` (auras, LOD frustum test, camera centring), and anything built from a pose on the server (sleep/emote anchors, `wakeFrom`) must copy `pose.level`, or the character falls to the ground on the next read.
- A `stairs` pose is a point inside the wall: never store it. Use `townStandingPose` (nearer end) for records that hold a place and `townMoveStart` for a new click (it backdates `at` so the transit continues or turns back).
- `decks[].noStop` cells can be crossed but are refused as destinations and stroll points (`nearestReachableOn`, `walkableOn`).
- Ground-only `TownNav` APIs ignore decks on purpose: under a deck the ground is still the blocked wall. To check a pose against the grid use `nav.levelNav(pose.level)` and skip `stairs`.
- `apps/api/test/town-wander-golden.json` holds poses recorded before decks. Every Town without `decks` must keep matching it exactly; if a layout change moves POIs or obstacles of such a Town, re-record that Town from the **old** movement code, never from code you are changing.
- The walk of a wander leg speeds up to fit the leg, and the 4 s of stairs count. A deck POI far from the stair makes everybody sprint: Caelum's archer posts stay on the left wall, within ~20 m of the landing.
- `TownSceneRuntimeHandle.groundPoint` is now `walkPoint` and returns `{ x, z, level, y }`. `Raycaster` ignores `visible`: filter hits on walls the close-up camera hides.
- The top-down camera's target is on the ground, so a character on the wall (y 14) is drawn ~10 m behind it: centre on `pose - TOWN_TO_CAMERA * (y / TOWN_TO_CAMERA.y)`.

### Interface images on the loading screen (2026-12-11)
- A new literal `/assets/ui/...` image must be added to `STATIC_UI_IMAGES` (`ui-image-preload.service.ts`); catalogue images are found by id.
- `/assets/ui` images are cached for a day plus a week of stale-while-revalidate: an image redrawn under the same name can stay old for a while. Use a new file name (or `?v=`) when it must change at once.
- `UiImagePreload` keeps the `Image` elements on purpose: dropping them lets the browser evict the pictures.

## Account wallet, profile and AutoParty invariants — 2026-12-11

- A stale `User` loaded by login can overwrite a newer wallet or entitlement during `save()`. Account economic columns have `update: false`; paid mutations and introductory grants use explicit SQL inside the same transaction as the benefit. Do not re-enable generic updates without concurrency coverage.
- A stale `Character` save can undo a paid rename, stylist or emblem change and roll back a revision. Those profile columns and the version column are excluded from generic ORM updates; the one-time legacy appearance claim and paid operations use explicit SQL and increment `stateVersion`.
- Item capacity must be read from the account after acquiring the Character lock. The account purchase and Character-first item paths serialize; preserve lock order, retry idempotency and original drop/overflow behavior.
- A pending auto invitation must not survive the start of a route, even if the player immediately cancels it. The migration's Character trigger cancels only automatic offers in the same transaction and emits party refresh events.
- Town roster movement uses Redis `rev` while profile changes use database `stateVersion`. Reconcile both dimensions independently; do not bump the Redis state by writing an old snapshot just to publish a cosmetic change, or a concurrent click can be lost.
- A new battle rule goes behind a `*RulesVersion` flag on `BattleInputV2` so persisted inputs replay unchanged, and the flag must be added to all three input builders (`solo-adapter.ts`, `shared-battle.service.ts`, `tournament.service.ts`); missing one silently keeps that mode on the old rules.
- Tournament and skill sounds come only from the user-approved list. They are generated by `tools/arena-assets/sounds/prepare-sounds.mjs` into `public/assets/sounds/tournament/` (WebM/Opus via Chromium, since there is no ffmpeg here). The crowd takes by Gregor Quendel are CC-BY 4.0 and must stay credited in that folder's `CREDITS.md`. Do not add sounds outside the list without the user's approval.

## Tournament arena polish — 2026-12-15

- A hidden tab stops `requestAnimationFrame` and batches timers to about once a second. Sounds that must keep playing (tournament, Grind) come from a timer outside the Angular zone with a single once-only cursor and a lateness window wider than the batch (1.5 s), never from the draw loop. A new battle primes the cursor first, or joining mid-match plays a burst of old events.
- `tournament_bomb_explode` records the hit fighter as both `actorId` and target. The arena's hit index skips self events, so a new event of that shape must be listed in `SELF_HIT` (`arena-actions.ts`) or the fighter does not flinch. A bomb on an empty area records no explode event at all; the client derives that blast from the landing's `explodesAtTick`.
- The stadium shadow map is drawn once. Anything that moves the directional light (the moonlight steps) must go through `takeShadowsDirty()` so `arena-runtime.ts` sets `shadowMap.needsUpdate`; keep such changes stepped, not per frame.

## PIX donations — 2026-12-17

- **Bare `UPDATE ... RETURNING` under TypeORM returns `[rows, rowCount]`, not the rows.** `queryRunner.query()`/`manager.query()` on an UPDATE shapes the result differently from a SELECT. Wrap it in a CTE (`WITH u AS (UPDATE ... RETURNING ...) SELECT * FROM u`) to get plain rows. `creditSoulTokens` had this bug (visible as a wrong balance in the GM `/give-st` message).
- **PIX credits only through `settlePixPayment`, after re-fetching the payment from Mercado Pago.** Never credit from the webhook body, the query string or the client. Duplicates are handled by the conditional claim (`status IN ('pending','expired','cancelled')`: MP never approves a charge it cancelled, so an approval on a row we expired or cancelled is real money), not by de-duplicating notifications. For the same reason the 5-minute sweep polls `pending`, `expired` and `cancelled` rows with a provider id (last 24 h) until `last_provider_status` is final (`approved`, `cancelled`, `rejected`, `expired`, `refunded`, `charged_back`), and only a successful MP check may flip `pending` to `expired`: otherwise a late payment whose webhook was lost is never credited.
- **The webhook is `@SkipThrottle()`** (MP bursts and retries from its own IPs must not be rate limited); it is public, so its safety is the signature check plus the re-fetch. It answers 204 for ignored notifications and lets a failed lookup surface as 500 so MP redelivers.
- **Never log the Mercado Pago access token** (or put it in an error message); log the provider's error detail instead.

## Town animals — 2026-12-18

- **Fauna brains are pure and seeded.** Never `Math.random()` or `Date.now()` inside `modules/town-fauna/brains/`: use `ctx.rng` (Mulberry32 seeded `${animalId}:${decision}`) and `ctx.now`. Return the same state object when nothing changes, or the service writes and publishes for nothing.
- **The follow holder query counts the carried inventory only** (`inventory_items.location = 'inventory'`), never the warehouse, and publishes only the character id. It is cached 10 s per Town and item (`FAUNA_HOLDER_TTL_MS`): a test that changes the holder must advance the clock past it.
- **One owner per Town:** every fauna tick goes through the Redis lock `town:fauna:lock:<mapId>`. A Town with nobody online takes no lock and decides nothing; a stored leg already in the past just ends at its `to` when someone comes back.
- **A fauna leg is a straight line.** Brains must check `nav.lineClear` (or route through `nav.path` and send the next waypoint) before a ground leg; only `fly` may cross walls. The chicken's pen sits outside the walk grid on purpose: never call `nav` on it.
- **Clients drop a leg whose `rev` is not newer than the one they hold** (`TownStore.mergeFauna`, `TownFauna.setLegs`). Anything that rebuilds legs (a harness, a test) must grow `rev`.
- **A new leg's `rev` comes from `nextRev(state, now)`** (`max(prev + 1, now)`), never `prev + 1` alone: after a Redis reset the counter restarts at 0 while clients still hold the old high rev and would drop every leg until it caught up.
- **The fauna loop runs while anyone is online in the Town (`onlinePoses().anyOnline`)**, sleepers included; brains react only to `players` (awake, on the ground). Gating the loop on `players` froze a Town whose only visitor was asleep.
- **Fauna clicks go through Redis, not instance memory:** `town:fauna:clicks:<mapId>` (HSETNX animalId → first clicker, PX 2000), drained by whichever instance holds the Town lock on its next tick. With several API instances the socket that took the click is rarely the owner.
- **A flee scream is `forceSound`:** the per-species sound cooldown would otherwise swallow the reaction to a click. Use it only for a reaction a player caused.
- **Monkey perches are cap tops (`y` = pillar height + 0.4) and it climbs outside the column and cap (r + 0.15 from the axis)**, then walks onto the cap. A climb leg inside `r` disappears into the stone. A new column-like perch needs the same geometry check.
- **A Town's first fauna tick after a quiet spell races the arriving client's roster.** The legs go out on `town:fauna` before `town:syncRoster` answers, and the roster's snapshot may be read before that tick. `TownStore` keeps legs for a town it is not (yet) in (`pendingFauna`) and merges them when that town's roster lands, and re-asks `town:faunaSync` 1.5 s after arriving and every 15 s. Never drop a realtime delta just because the store has not switched towns yet without a way to recover it.
- **Animals are drawn at `TOWN_FAUNA_SCALE` (shared, 1.8×) by scaling each animal's root.** Server-side body gaps (the monkey's distance off a column) multiply by it; client offsets in model units (pair offset, unicycle, hit box) scale with the root automatically, but distances compared with world metres (the unicycle wheel's turn) must divide by it.
- **Starting a trip takes the character out of its town roster; only a map change brings it back through `MapPresenceService.syncCharacter`.** A trip that ends on the map it started from (the saved-town teleport asked inside the saved town) must call `townRoster.syncCharacter(id, null)` itself (`MapService.advanceTravel`), or the client's town scene never reopens and that town's animals stay paused (nobody counts as online in it).
- **The game gateway is namespaced (`/game`): `this.server` is a `Namespace`, whose `.sockets` is already the `Map`.** `this.server.sockets.sockets` is `undefined`; a lookup through it threw inside the pub/sub handler, a bare `catch {}` swallowed it, and no Town arrival ever joined its `map:` room (counter stuck at 0, no `town:*` deltas until a reload). Move a character's sockets with `NanommoGateway.moveToMapRoom` (`server.in('char:<id>').fetchSockets()`, every tab), and log pub/sub failures instead of swallowing them.
- **A fauna decision that finds nothing to do must `retryLater` (grows `decision`).** The rng is seeded `${animalId}:${decision}`; waiting and retrying with the same `decision` repeats the same draw and fails forever (Sierra's chicken and Aramaia's monkey froze for good like that). `town-fauna-liveness.test.js` simulates every catalogue animal for 2 h and fails on a 75 s gap.
- **The fauna owner re-sends a Town's full legs once a second (`town:fauna:snapshot`, `FAUNA_HEARTBEAT_MS`)** on top of the `town:fauna` deltas, and a snapshot always lists every animal (`homeLeg`, rev 0, for one that never decided). Don't rely on deltas alone to keep clients right.
- **Auto Feed only re-eats foods listed in `Character.diet`.** A food that finished digesting must stay in the Diet (no longer digesting), never be dropped: the solo path keeps it through `normalizeDietState`; party battles write it back through `dietAfterSharedBattle` (`party/party-diet.ts`). Writing only the still-digesting foods left party members hungry with bread in the bag (2026-12-18).
- **A snapshot right after a `CharacterRig.apply` must not glide.** The framing glide (creator zoom) only applies to a body already on screen before that apply; reading `this.current` after the swap made every `renderFace` picture a full body (2026-12-16 → 12-18). Stored faces carry a version in their key (`nanommo.face`, now `v: 2`): bump it when what a face picture looks like changes.
- **Karma's default ChromeHeadless here has no WebGL:** `character-viewer.component.spec.ts` then fails almost entirely (viewer reports `failed`). Run those specs with a launcher based on ChromeHeadless with `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` (a temporary `--karma-config`).

- **Party: toda mutação de inventário/equipamento precisa de um caminho em fila (2026-12-18).** Durante uma batalha compartilhada, `active_battle_participants` bloqueia mutações diretas, e uma party luta sem parar: uma rota que só "recusa durante a batalha" na prática nunca funciona em party. Novas ações de inventário devem entrar no `PartyActionInterceptor` (+ `SharedBattleService.enqueue/apply`, `combat-action-view`, `CombatActionKind` no front), como `discard_stack`.

- **Seasonal content is dated in the catalogues, never in code (Christmas 2026).** `availableUntil` on an NPC, quest or town obstacle, and `dropChanceBonus.until` on an item, go through `packages/shared/src/seasonal.ts`. An expired town obstacle is no longer drawn but **still blocks**: server and client must share one nav grid. After 2027-01-16, remove `christmas_tree`, the `santa_claus` spot, POI and `maps.json` entries (Sierra and Caelum: in `scripts/town-layouts/`, then re-run) together; keep the hat item, players own it.
- **A drop-chance bonus widens the accepted slice of the same roll (`dropWindow`), it never re-rolls.** `{from:0,to:2}` keeps every plain drop; a party uses `{from:1,to:2}` on its own seed domain so the wearer's bonus cannot change anyone else's loot.

- **Every gambit save path must go through `canonicalizeLines` so lines keep ids; never forward battle events to another player without `stripGambitLineIds` (Gambit Cards, 2026-12-21).** Line ids (`GambitLine.id`) are how the arena's cards know which line fired (`payload.gambitLineId`). A save path that rebuilds lines without `GambitService.canonicalizeLines` (or `lockGambitLines` for tournament fighters) drops or re-rolls ids and the cards stop matching the log. A line id is private: any event list that leaves the server for a viewer passes through `stripGambitLineIds(events, viewerActorId)` (`modules/battle/gambit-line-privacy.ts`), `null` for a spectator. Flattening a payload (`{...event.payload}`) into a history row leaked everyone's ids once (`partyBattleDetail`).
- **The tournament log is published without line ids; the viewer's own decisions arrive separately** (`match.own.decisions` over HTTP, `tournament:own-decisions` to `char:<id>`) and `TournamentComponent` merges them into its playback events by `(tick, action)` (`mergeOwnDecisions`). A gap in the live feed refetches the view, which brings the missed decisions too; never add a second recovery path for them.

- **Never put `transform`, `filter`, `backdrop-filter`, `contain` or `will-change` on a game window or its ancestors (2026-12-22).** The bag's menus and dialogs are `position: fixed` and would be trapped inside it. Move windows with `left`/`top`.
- **Only one `inventory-drop-list` may exist at a time.** CDK connects drop lists by id. The inventory window is therefore on every play page except Market, which embeds its own grid.
- **A closed window that is a drop target stays mounted with `visibility: hidden`, not `display: none`:** CDK measures connected lists at drag start, right after the event that opens the window.
- **Anything laid over the game canvas goes beside `.grind-map`, not inside it,** or a drop on it asks to destroy the item and the wheel zooms the map.
- **In a solo log, `'monster'` is the main monster only; a raid's second one is `'raid'` (2026-12-22).** A consumer that means "any enemy" (tones, sounds, mastery, quests, flee) must accept both; one that means "the foe in the big portrait" keeps `'monster'`. To know who is still alive use `checkpoint.foes`, never `checkpoint.monsterHp`: the main monster can be dead while the battle goes on.
- **A party/town queue action that changes only other tables must also change the Character row (2026-12-22).** `stateVersion` is a `@VersionColumn`: saving an unchanged Character runs no UPDATE, the version stays, and the client drops the snapshot as stale (an equipped item stayed drawn in the bag). `shared-battle.service.ts` touches `lastSeenAt` for equip/unequip.
- **In `MapBoard`, the mist cells must stay in reading order.** Each cloud has a grey underside that the next row and column cover; any other paint order shows a row of dark smudges.
- **Give `@Component({ styles })` a literal, never a constant.** The Karma build drops it silently while the production build applies it.
- **A closed game window is destroyed (unless `keepMounted`), so what it must remember goes in a root store (2026-12-22).** Drafts, mastery rows and dots live in `ProgressionStore`.
- **Accepting a quest does not raise the character's `stateVersion`.** A view of the quest list must also watch `VendorStore` (`availableQuestNotifications`, `questInteraction`), as the Quests window does through `reloadOnChange`.

- **Retiring a gambit condition or action id silently switches off every saved line that uses it (2026-12-23).** The evaluator answers `false` to an unknown id, so nothing errors: from 2026-11-16 new characters never drank a potion and five monsters never cast. Pages are stored per player, so fix the data at the source (starter gambit, `monsters.json`) AND translate on every read of a saved page with `normalizeLegacyGambitLines` (solo, party, tournament, gambit services). A new read path must call it too. The translation is never saved and never applied to a stored battle snapshot: a replay must see what the battle saw.
- **The v1 executor (`BattleEngine.simulateBattle`) skips a skill whose `target` differs from the scope of the line's condition**, so a monster's `self_hp → foe skill` line never casts there. Live encounters use `simulateBattleV2Solo`; test monster gambits with it.
- **Only a poison with `damagePerTick` in its skill effect lands a hit on its expiry tick (2026-12-23).** The status instance carries `hitsOnExpiry` (Sand Scorpion: 60 ticks / 10 = 6 hits). Every other poison, burn and bleed expires before that tick's damage (Venom Viper: 50 ticks, 4 hits), so count hits from the marker, not from duration / interval.
- **The NPC pays 40% of `sellPriceToVendor` (or `marketBasePrice`), not that value (2026-12-23),** capped at 40% of the cheapest infinite-stock buy price. To make the shop pay 20g, write 50 (`catalogNpcPayment`, `npc-price-policy.ts`).
- **Party code had its own flee formula input and ignored statuses (2026-12-23).** Solo flee subtracted Slow from Move Speed; the two party flee paths passed the plain snapshot speed, so Slow never mattered in a group. Both now use `statusMovePenalty` (`world-activity.ts`). When a status changes a derived number, look for the party twin of the solo path. Party route travel (`advanceRoute`) had the same gap and now counts the leader's slows. Solo travel re-reads its speed every second, a party segment is timed once, so `slowedTravelMs` adds up the part walked under each slow, and a segment paused by a fight keeps the share still ahead and is timed again on resume.
- **`outcome: 'win'` no longer means "the monster died" (2026-12-23).** A monster can escape. Before paying or counting anything per monster, check `escapedActorIds` (group log) or `header.escaped` (solo log), and list both in any SQL projection of the log: the party history list lost the escape because its projection did not ask for the field.
- **Measure an Antidote or poison question with statuses carried between fights.** `scripts/measure-progression.js` starts each fight clean by default (`MEASURE_REALISTIC=1` carries them); `scripts/measure-gates.js` always carries. A gate judged without an Antidote looks harder than it is for a prepared player.
- **The next solo fights are drawn from the last fight of the map, never from the queue's length or the kill count (2026-12-23).** The queue is visible five fights ahead with its drops, so any index that restarts when the queue empties lets a player save the Gambit until a good drop shows. `queueBattlesLocked` reads the place of the last row (waiting, running or over) from its `seedUsed`; a new roll that belongs to an encounter must be seeded by that index too, and never by an outcome (the per-monster kill count moved when a monster escaped).
- **A queue row leaves the server only through `publicQueueEntry` (`queue-entry-privacy.ts`, 2026-12-23).** It holds the rewards and the seed of a fight still to come. The two `/battles/queue` routes and `GatewayService.publishBattleQueueUpdated` apply it; a new route or event that carries `BattleQueueEntry` rows must too. A new column stays private until listed there.
- **A channel is one action: nothing else of that unit runs until it ends (2026-12-23).** Do not let a Gambit line above it interrupt it: that rule existed for a day, and a Blizzard started under an `always → Fire Ball` line was paid and ended with no blast at every recharge. Code that asks "is it casting?" must use `isCasting` (`targeting.ts`: `pendingCast` or `channel`), and its blasts are `splash` events with a `groundId`, never `use_skill`, or they would count as new casts for cooldown, SP and mastery.
- **Ask a status what it does by its flags, never by its id (2026-12-23).** Untargetable, blocked actions, damage immunity and push immunity are fields of `status_effects.json`, read through the helpers in `targeting.ts` from the definitions frozen in the battle input. Reading today's catalogue, or comparing with `'invisible'` or `'frost_heart'`, changes old replays and misses the next status with the same effect.
- **The seed of anything the player gains must not carry the tick, nor any number a save can move (2026-12-23).** The usual per-action stream includes the tick, which is fine for hits. A Steal drawn from it could be re-rolled by saving a slightly different Gambit until a queued fight showed a theft. It is seeded by thief, target and attempt number (`stealAttempts`). The same goes for encounter rolls: use the place of the fight in its map, never the queue length, a kill count or an outcome.
- **`gambit-editor.component.css` is at its limit (2026-12-23):** 5.98 of the 6 kB that `angular.json` allows for a component, and one more rule breaks the production build, not the dev server or Karma. New rules for the Gambit editor go in `styles.css` under `.gambit-editor`.
- **A test that builds `GambitEditorComponent` with `Object.create` needs a `locale` stub (2026-12-23):** the action menu goes through `locale.t`.
- **What the player gains is drawn from `secretSeed` (`config/reward-draw.ts`), never from a seed the client can rebuild (2026-12-24).** `seedUsed`, character, map and place in the stream are all public, and Mulberry32 is in the frontend bundle: 25 of 25 queued drops could be computed. The seed is an HMAC with a key derived from `JWT_SECRET` (no new env). `seedUsed` stays as the name of the fight; the combat uses `secretSeed('fight', …)` and the rewards `secretSeed('reward', …)`, stored with the fight, so a changed `JWT_SECRET` changes only fights not simulated yet. A new drop, theft, quest item or material must use it. In production the API does not start without `JWT_SECRET`.
- **The log inside `publicQueueEntry` is an allowlist too (2026-12-24).** A client feature that needs another field of `log`, `header`, `v2Input` or an actor sees `undefined` until it is added in `queue-entry-privacy.ts` and in `unfinished-battle-privacy.test.js`.
- **Every path that moves an item must carry the whole `instanceData` (2026-12-24).** `instanceData.essences` holds something worth up to 200,000 gold to separate. A new path (trade, storage, reward, copy) that rebuilds the object from known keys, or merges two rows by `itemId` alone, destroys it silently. Copy the object; change only your own key.
- **Compare the piece the player saw with the piece in the database before spending on it (2026-12-24).** Socketing and splitting send `instanceData` as shown and get `ESSENCE_GEAR_CHANGED` when it differs. The row id alone is not enough: the row can be refined or socketed between the look and the click.
- **A glow or badge laid over an item image must copy its `transform` too (2026-12-24).** `offsetLeft`/`offsetTop` ignore transforms, and the worn slots centre their image with `translate(-50%, -50%)`: the glow sat half an icon to the lower right. The bag, centred by grid, looked right.
- **Duels between equal builds are decided by id on ties (2026-12-24).** A mirror measurement must swap sides and ids, or one side "wins" by name. `scripts/measure-essences.js` does; its control gives 46 to 57%.
- **An actor that joins during a fight is not in `input.actors` nor in the arena's opening (2026-12-24).** The client knows the next solo fight ahead of time and lists every servant of its log: anything drawn before `startAt` must skip actors with `joinsAtMs`, or the servant walks in before it is raised.
- **A new status is not a Gambit condition until it is listed in `gambit_catalog.json` (2026-12-24).** Six conditions carry their own list of statuses; the API refuses the line otherwise, and nothing else fails.
- **HP goes down only through `loseHp` in `group-simulator.ts` (2026-12-24).** Guardian Link splits there and Last Stand holds there. Code that writes `hp` itself skips both, and nothing fails.
- **A new effect type of a skill counts as a blow unless it is listed (2026-12-24).** `resolveSkill` in `group-simulator.ts` keeps two short lists: what is not a blow, and what meets its targets elsewhere (ground, channel, projectile, party). A type missing from both hits its target like a blow and stops at `skillImmune`: add it to the right list and test it against a spinning target.
- **Put a party and its members on another map in ONE transaction (2026-12-24).** The party worker removes every member whose map differs from the party's, at the next pass. A test script that moved the party first and the characters after saw the party vanish with no error.
- **A rule added to skills reaches monster and essence skills too (2026-12-24).** "Once per fight" and "only below X% HP" run through the same code for all of them: compare frozen fights before and after.

- **`encounter_clocks` sobrevive à fila (2026-12-26).** Viagem apaga `battle_queue_entries`, não a reserva da busca. Quem lê uma reserva `searching` precisa conferir `dueAt`: vencida, o encontro vale, o horário não. Usar o horário vencido cria batalhas no passado, pagas todas de uma vez.
- **The chat inset slides the arena picture up by half its height (2026-12-26).** `setViewOffset` in `ArenaRuntime.resize`: anything that asks "does it fit under the top edge?" must subtract it, and a screenshot without it (`shoot-arena.mjs` without `INSET=198`) does not show what the player sees.
- **Karma needs WebGL and a wide window (2026-12-26).** With the default headless Chromium about 75 specs fail for the machine, not the code: run with `--use-angle=swiftshader --enable-unsafe-swiftshader --window-size=1920,1080`, in a few parallel groups of folders. The town scene specs time out on a loaded machine: run them alone.
- **TypeORM ignores an `undefined` in `where` (2026-12-26).** `findOne({ where: { email: undefined } })` returns the first row. A public route needs a DTO class of its own with class-validator rules (`modules/auth/dto/auth.dto.ts`): the classes in `@nanommo/shared` have none.
- **Leaving a town can be instant (2026-12-26).** Sierra → Green Grounds 0 never passes through `traveling`: code that waits for the end of a trip must also look at town → grind.
- **A tall town prop needs `npc-occlusion.spec.ts` (2026-12-26).** The camera looks from +x+z: whatever stands on that diagonal in front of an NPC hides it.
- **A downloaded model may bring its diorama (2026-12-26).** `dropMaterials` in `monsters.config.mjs` removes it; look at a moving clip, not the idle, to see it.
- **Angular's build cache is per worktree and passes 10 GB (2026-12-26).** It filled the disk. `CI=1` builds and tests without it.
- **An empty battle queue is not always a missing one (2026-12-26).** A gatherer who dodges everything has no `battle_queue_entries` row for minutes. Whatever refills empty queues must ask `emptyProjectionRuns` first, or each look schedules ~105 more journal jobs and one more follow-up chain.
- **Measure a mesh as a surface, not by its vertices (2026-12-28).** The magic cape has few vertices: a staff rested on its vertices went straight through its triangles. `overSurface` in `cape-fit.ts` samples the triangles. And check clothes in the real clips, not in the bind pose: a test on the T-pose passed while the sleeves cut the cape at every step.
- **An equipment model has three pictures (2026-12-28).** After changing a gear GLB run `make-icons.mjs <itemId>` and then `render-illustration.mjs <itemId>`, or the tooltip keeps showing the old piece.
- **A short Stun would cut a long one short (2026-12-29).** `stun` has `reapplication: refresh`: applying it again replaces the one in place, even with less time. An effect that only wants to interrupt must skip whoever is already stunned (`miniStunTicks`).
- **Renaming a map id is a data migration (2026-12-29).** The id's prefix picks the arena scenery and the music, and the id is saved in characters, routes, parties, battles, kill counters and in the drop pools frozen inside `shared_battles.snapshot`. `IporaBeachRenames` is the model: ids that cross go through a provisional one, because PostgreSQL checks a unique key row by row, and `character_map_arrival` is off meanwhile, or everyone's time on the map restarts.
- **Something for one player goes through `DirectMessenger`, not a new channel (2026-12-29).** It publishes `{ characterIds, event, payload }` on `gateway:direct`; every API instance emits to its `char:<id>` rooms. Global chat rows carry `exceptCharacterIds` (who blocked the writer): the gateway strips it before emitting, or everyone would learn who blocked whom.
- **`SocialModule` stands below chat and party (2026-12-29).** `CharacterModule` reaches the chat through the battles, so importing it there closes a cycle that Nest reports as an undefined import. `social-module-wiring.test.js` walks the graph.
- **A Redis lock taken inside a transaction outlives its rollback (2026-12-29).** The popup lock is claimed last, after every rule, and released in the `catch`; its value is the invitation's id, created outside the closure, so a serialization retry finds its own lock.
- **New party code needs `popups` and `social` in hand-built `PartyService`s (2026-12-29)**, also in the integration tests that need a database and are rarely run.
- **`party_invites.mode = 'request'` turns who answers around (2026-12-29).** The leader is `inviterId` and answers; `candidateId` asked. In the client use `whoAnswers(invite)`, never `candidateId === me`. A party is created with `kind = i.mode`, so a request must never reach that branch: its `partyId` is set when it is made and goes null when the party dissolves (`ON DELETE SET NULL`), which cancels it. `tryAccepted` runs inside the party worker's pulse: one row that throws there stops the outbox for everybody, so each row is caught on its own.
- **An event can tell a secret (2026-12-29).** `social:changed` to a player who was just blocked, or any "refresh" to somebody nothing changed for, gives the block away in the browser tools. Send only when something of theirs changed.
- **A popover for what opens over the canvas (2026-12-29).** Game windows sit at z-index 900 in the page; inside the map nothing can pass them. `popover="manual"` puts the players list in the top layer.
- **The NPC's line and answers live in `NpcSpeechStore` (2026-12-29).** `features/play/npc-dialogue/` draws them; the vendor panel only has services. A new kind of quest interaction needs its answer in `answers`, or the player has no button. An error of the conversation goes through `VendorStore.talkFailed`, which shows it in the box and not in the shop. The box takes keys in the capture phase, before the chat's Enter; a new screen that must keep Enter or the arrows needs `aria-modal` or a text field.
- **The world map's people are a layer above `.world`, not inside it (2026-12-30).** `features/play/world-map/` places them from the same camera, so pins and faces keep their size and stay sharp. Whatever stays inside `.world` and must not grow past zoom 1 uses `scale: var(--pin-scale)`. A dot's position (`dot-walk.ts`) comes from an id and the server clock and means nothing: the game knows the map somebody is on, not the spot. Karma's `ChromeHeadless` turns the graphics card off: measure frames with `base: 'Chrome'` and `--headless=new --use-angle=gl-egl`.
- **A captured touch bubbles a `lostpointercapture` from the element under the finger (2026-12-30).** A viewport that captures the pointer must ignore the event when `target !== currentTarget`, or the drag ends as it starts. A mouse never shows it.
- **Things that move through the arena move with the ground (2026-12-30).** Between battles the ground slides back by `ArenaScenery.walkedM`: `arena/passers/passer-layer.ts` subtracts it and reads the relief at `x + walkedM`. In the two forests the undergrowth starts at z −14.3 m and hides whatever is behind it.
- **A text on the screen needs its Portuguese (2026-12-30).** `locale.t('…')` for a fixed text, `locale.fill('… {n}', { n })` for one with a slot, never pieces glued together. The Portuguese goes in `core/translations-pt.ts` (or `locale.service.ts`); a missing key silently shows English. A sentence the server writes with a name in it needs a pattern in `SENTENCES_PT`, and a new item, monster, map, skill or status needs `locales["pt-BR"]` (skills: `descriptionPt` too).
- **`catalog.monsters()`, `maps()`, `skills()`… already come translated (2026-12-30).** Compare by id, never by name. For a name that arrives in English inside a server payload or a battle log, use `catalog.localName(name)`.
- **Mocks of `LocaleService` need `fill` and `decimal`, and of `CatalogService` need `localName` (2026-12-30),** or the template of a whole panel fails in the spec.
- **Class fields do not exist in hand-built services (2026-12-30).** Many API tests do `Object.create(BattleService.prototype)`: a `new Map()` in a field is undefined there. Keep such a cache in the module.
- **Worn gear has its own revision (2026-12-30).** Snapshots carry `equipmentAfter` with `equipmentRevision`; an older one must not overwrite a newer one, and the bag's revision says nothing about it.
- **An observer that touches the DOM runs outside Angular (2026-12-30).** The battle log's `MutationObserver` asked for a change detection that changed the DOM again; in development, where checks run twice, the page froze.
- **`ng test` fills `apps/frontend/.angular/cache` with gigabytes (2026-12-30):** 17 GB in one afternoon. It is safe to delete with nothing building.
- **Never put what a player wrote through `locale.t` (2026-12-30).** Names, letters, chat and shop titles are shown as they are: a player called "Reaper" became "Ceifador". Letters use `letterText`, battle logs translate only the monsters' side.
- **Leaving an account is a full page load (2026-12-30).** Stores keep the newest `stateVersion` they saw, so the next account in the same tab kept the first one's character, bag and gear. `AuthStore.leave()` is the only way out (Exit, session ended, account deleted); never go to `/login` with the router after a session. A wrong password also answers 401, and there it stays on the page.
- **Walls: ask `Barriers`, never the ground list (2026-12-30).** Anything new that moves someone in battle checks `barrierFor` (thrown, pulled) or `barriers.full` (runs), and calls `landed` even when it did not move: a unit stopped before a wall still meets it.
