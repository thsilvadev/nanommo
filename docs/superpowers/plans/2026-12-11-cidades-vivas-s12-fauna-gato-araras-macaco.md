# S12: Town animals (Caelum's cat, Kwaiouá's macaws, Aramaia's monkey), implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the last three town animals on the S11 engine:
- **Caelum's cat** sometimes follows the online player carrying the most milk, then changes its mind, and meows now and then.
- **Kwaiouá's pair of blue macaws** fly from tree to tree, scream now and then, and sometimes hide for hours, the same for everyone.
- **Aramaia's monkey** climbs columns and hides for a few seconds, makes different sounds, sometimes follows a random player and pokes them, and sometimes rides around town on a unicycle. When **anyone clicks it**, everyone sees it run off and climb a column.

**Architecture:** Three new pure brains plus their catalogue entries, on the S11 loop.
- The macaw pair is **one** fauna entry with `pair: true`. The server sends one leg and the client draws two birds with a fixed offset and a phase shift, so the pair always moves and hides together.
- The monkey click is a new socket message, `town:faunaClick`. The server validates it (the clicker is online in that town, a rate limit, the monkey is on the ground) and gives the monkey brain a one-shot `clicked` input. The resulting flee leg is broadcast like any other.
- On the client, only the monkey is pickable.

**Tech Stack:** NestJS, the shared town package, three.js, `GameAudioService`.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §10.2

## Global Constraints

- Preconditions: S11 (engine), S7 (Kwaiouá, with 6 documented macaw-perch `tree` props), and S9 (Caelum) are merged. Aramaia already has `pillar` obstacles.
- Online-only and inventory-only rules as in S11. Milk is `mat_milk`.
- **Clicking the cat or the macaws does nothing.** Clicking the monkey makes it flee and climb, and **everyone** sees it.
- The macaws' hiding is shared (server state), lasts **1–4 hours**, and persists in Redis with an absolute `until`, so it survives the loop pausing when the town is empty.
- Monkey click rate limit: one accepted click per character per **2 s**, and one flee per monkey per **5 s**. Ignored clicks are silent; no error toast.
- Sounds per species: `meow`; `macaw_scream`; `monkey_scream`, `monkey_hoot` (the approach call) and `monkey_chatter`. CC0 or tracked per policy. At most one per animal every ~20 s, except that a click flee always screams.
- Models: cat, macaw and monkey from free sources. If no free macaw or unicycle exists, build them procedurally (the user allowed a simpler look). The unicycle is a wheel, fork and seat built in the client and attached under the monkey for gait `unicycle`.
- `debug-logs/` is never committed. Stage files by path.

## Review Focus

- **Two players click the monkey in the same tick:** one flee leg, not two. The test lives in Task 3.
- **Clicking the monkey while it's up a column or hidden:** ignored, and nobody's state changes. The test lives in Task 3.
- **Macaws hiding when nobody is online for hours:** on resume they reappear only after `until`. The test lives in Task 2.
- **The cat's chosen milk holder sells the milk:** within ≤ 10 s (the holder cache TTL) the cat stops following. The test lives in Task 2 (holder becomes null).
- **The poked player is in the middle of a click-to-move:** the monkey's follow leg targets the player's *current* pose each decision, so it never runs to a stale point. The test lives in Task 2.

---

### Task 1: Shared additions

**Files:**
- Modify: `packages/shared/src/town/town-fauna.ts`. `TownFaunaDef` gains `pair?: boolean` (macaws). The validator requires `perches.length ≥ 3` for `macaw` and `monkey`, and `follows` for `cat`.
- Test: `apps/api/test/town-fauna-shared.test.js` (extend)

- [ ] **Step 1:** Write the failing assertions: a macaw without perches is rejected; a cat without `follows` is rejected; `pair` is accepted.
- [ ] **Step 2:** Build shared and run the test. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/town/town-fauna.ts packages/shared/src/town/town-scene-validate.ts apps/api/test/town-fauna-shared.test.js
git commit -m "feat(fauna): par de araras e regras de poleiros"
```

### Task 2: Brains for the cat, the macaws and the monkey

**Files:**
- Create: `apps/api/src/modules/town-fauna/brains/cat.brain.ts`, `macaw.brain.ts`, `monkey.brain.ts`
- Modify: `apps/api/src/modules/town-fauna/brains/brain.types.ts`. `FaunaCtx` gains `clickedBy?: string | null` (monkey only, one-shot).
- Modify: `apps/api/src/modules/town-fauna/town-fauna.service.ts` (register the brains by species)
- Test: `apps/api/test/town-fauna-brains.test.js` (extend)

Rules (user, with Claude's numbers):

**Cat:**
- Modes `wander` (around home), `follow` and `aloof`.
- From `wander`, when `holderId` is set, it switches to `follow` with probability **0.3** per decision, for **30–90 s**.
- After following it goes `aloof` ("changes its mind") for **60–180 s**, ignoring the holder.
- `meow` with probability 0.15 per new leg, with a 20 s minimum gap.

**Macaws (pair):**
- Perch on `perches[i]` (y = crown height), with idle legs of 8–25 s.
- Then `fly` to a different perch (an arc).
- `macaw_scream` with probability 0.3 on take-off.
- At each perch decision, with probability **0.02**, `hide`: one `hidden` leg with `until = now + 1..4 h`. On resume, fly in from the outskirts (a `from` 20 m beyond the square edge) to a perch.

**Monkey:**
- Modes `roam`, `climb`, `hidden`, `follow`, `poke`, `unicycle` and `flee`.
- From `roam`, every decision, it picks the next mode:
  - climb, 0.25: walk to the nearest free cell by a pillar, then a `climb` leg to the perch top, then idle up there 5–15 s;
  - hidden, 0.10: a `hidden` leg of 3–8 s, behind a pillar top;
  - follow, 0.15: a random **online** player, chosen with the rng, for 20–40 s. It re-targets their current pose every decision, and when within 1.2 m does a `poke` leg (1.2 s, sound `monkey_hoot`);
  - unicycle, 0.10: a loop of 4–6 waypoints around the town at a faster speed (gait `unicycle`, 4 m/s);
  - otherwise it roams.
- Sounds: `monkey_chatter` or `monkey_hoot` with probability 0.2 per leg.
- `clickedBy` set **and** the monkey on the ground (gait not `climb`/`hidden`/`idle-up-high`): `flee`, meaning a `run` to the nearest pillar, then a `climb`, with sound `monkey_scream` and a 5 s cooldown (`data.lastFleeAt`).

- [ ] **Step 1: Write the failing tests** (synthetic defs and seeds):
  - cat: follows only when the holder is present; `aloof` after following; drops the follow when the holder becomes null;
  - macaws: legs go perch to perch; a forced hide (seed chosen so the rng hits) gives `hidden` with `until` 1–4 h ahead; a decision before `until` stays hidden, and after `until` it flies in;
  - monkey: a forced click on the ground gives `run` then `climb` with a scream; a click while climbing is unchanged; a second click within 5 s is unchanged; follow targets the player's current pose; unicycle legs have speed ≈ 4 m/s;
  - all brains are deterministic.
- [ ] **Step 2:** Build and run `node apps/api/test/town-fauna-brains.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/town-fauna/ apps/api/test/town-fauna-brains.test.js
git commit -m "feat(fauna): cérebros do gato, das araras e do macaco"
```

### Task 3: The `town:faunaClick` socket message

**Files:**
- Modify: `apps/api/src/modules/gateway/nanommo.gateway.ts`. Add `@SubscribeMessage('town:faunaClick')` with `{ animalId: string }`, calling `townFauna.click(client.characterId, animalId)`. Errors are logged, never thrown to the client.
- Modify: `apps/api/src/modules/town-fauna/town-fauna.service.ts`. Add `click(characterId: string, animalId: string): Promise<boolean>`. It resolves the character's town (`TownRosterService.isTownPresent(character)`, which takes the Character row and returns the map id or null), checks that the animal is in that town and is a `monkey`, that the character is online, and the per-character 2 s limit (an in-memory map with a size cap, like `lastMoveAt` in the roster service). It then stores `pendingClick = characterId` in the animal state; the next tick applies it under the lock. It returns whether the click was accepted.
- Test: `apps/api/test/town-fauna-service.test.js` (extend)

- [ ] **Step 1: Write the failing tests.**
  - Clicking a dog returns false.
  - Clicking the monkey from another town returns false.
  - Two clicks from different characters before a tick produce one flee leg after the tick.
  - The same character clicking twice within 2 s: the second returns false.
- [ ] **Step 2:** Build and run `node apps/api/test/town-fauna-service.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rebuild and run, plus `node apps/api/test/town-event-gateway.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/gateway/nanommo.gateway.ts apps/api/src/modules/town-fauna/town-fauna.service.ts apps/api/test/town-fauna-service.test.js
git commit -m "feat(fauna): clique no macaco, visto por todos"
```

### Task 4: Client (models, the pair, the unicycle, picking the monkey)

**Files:**
- Modify: `tools/fauna-assets/fauna.config.mjs`. Add cat (`idle`, `walk`, `run`, `sit`), macaw (`idle`, `fly`; procedural if no free model) and monkey (`idle`, `walk`, `run`, `climb`, `poke`; procedural fallbacks documented). Rebuild into `apps/frontend/public/assets/fauna/`.
- Add sounds: `apps/frontend/public/assets/sounds/fauna_meow.mp3`, `fauna_macaw_scream.mp3`, `fauna_monkey_scream.mp3`, `fauna_monkey_hoot.mp3`, `fauna_monkey_chatter.mp3`, with licences recorded. Add `SoundName` entries.
- Modify: `apps/frontend/src/app/features/play/town-scene/town-fauna.ts`.
  - A `pair` def draws 2 birds: the second offset by (0.9, 0.3, 0.6) in the leg's local frame, with the flap phase shifted by 0.25.
  - The `unicycle` gait shows a procedural unicycle under the monkey, with the wheel rotating by distance.
  - A `hidden` gait hides the mesh.
  - Add `pickTargets(): THREE.Object3D[]`, which returns monkey hit boxes only.
- Modify: `town-runtime.ts`. `pick()` returns `{ kind: 'fauna', id }` for the monkey, tested **after** NPCs and **before** characters.
- Modify: `town-scene.types.ts` (`TownPick.kind` adds `'fauna'`), `town-scene.component.ts` (a fauna click sends `town:faunaClick` and **does not** move the character), `apps/frontend/src/app/core/town.store.ts` (`clickFauna(animalId)`)
- Test: `town-fauna.spec.ts`, `town-runtime.spec.ts`, `town-scene.component.spec.ts`

- [ ] **Step 1: Write the failing specs.**
  - A pair def renders 2 meshes that share the leg, at a constant offset.
  - Unicycle visibility follows the gait.
  - `pick` on the monkey returns `fauna`; on the cat it returns `null` (or the character behind it).
  - A component click on the monkey emits `town:faunaClick` and no `moveTo`.
- [ ] **Step 2:** `cd apps/frontend && npx ng test --include='**/town-fauna.spec.ts' --include='**/town-runtime.spec.ts' --include='**/town-scene.component.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Source the assets and build them. Read the previews and record the licences. Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add tools/fauna-assets/ apps/frontend/public/assets/fauna/ apps/frontend/public/assets/sounds/fauna_* apps/frontend/src/app/shared/game-audio.service.ts apps/frontend/src/app/features/play/town-scene/ apps/frontend/src/app/core/town.store.ts CREDITS.md UNLICENSED_ASSETS_README.txt
git commit -m "feat(fauna): gato, par de araras e macaco (com monociclo) na cidade"
```

### Task 5: Catalogue entries, end-to-end check and docs

**Files:**
- Modify: `scripts/town-layouts/caelum.mjs`. Add `fauna: [{ id: 'caelum_cat', species: 'cat', home: { <fountain plaza>, radius: 10 }, follows: { itemId: 'mat_milk' } }]`.
- Modify: `town_scenes.json`.
  - `map_kwaioua_taba`: add `{ id: 'taba_macaws', species: 'macaw', pair: true, home: { x: 36, z: 36, radius: 20 }, perches: <the 6 tree props from S7 with crown y> }`.
  - `map_aramaia_city`: add `{ id: 'aramaia_monkey', species: 'monkey', home: { x: 36, z: 36, radius: 16 }, perches: <tops of the existing pillars: x, z, y = pillar height> }`.
- Regenerate, then sync the mirror.
- Modify: `openspec/changes/town-fauna/` (add these species and the click rule) or create `town-fauna-2`. Validate it with `--strict`.
- Modify: `ARCHITECTURE.md`, `ENGINEERING_NOTES.md`, `STATUS.md`, `docs/validation/2026-12-town-perf.md`.

- [ ] **Step 1:** Run `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node scripts/validate-town-scenes.js && node apps/api/test/town-fauna-shared.test.js && node apps/api/test/town-fauna-brains.test.js && node apps/api/test/town-fauna-service.test.js && node apps/api/test/town-caelum-layout.test.js`. Expected: PASS.
- [ ] **Step 2:** End-to-end on the dev stack with two characters:
  - in Caelum, the character carrying milk is sometimes followed and later ignored, and the meow is heard;
  - in Kwaiouá, the pair flies between trees and screams; trigger a hide with a dev seed override if needed, and record how;
  - in Aramaia, the monkey climbs, hides, rides the unicycle, follows and pokes; a click from client A makes it flee and climb on **both** clients.

  Save prints to `debug-logs/cidades-vivas/s12/`. Ask the user before mutating the local DB, for example to give a character milk.
- [ ] **Step 3:** Measure with `?townPerf=1` in the three towns and append to the perf doc.
- [ ] **Step 4:** Write the docs and validate the openspec change.
- [ ] **Step 5: Commit**

```bash
git add scripts/town-layouts/caelum.mjs town_scenes.json apps/frontend/public/data/town_scenes.json openspec/changes/ ARCHITECTURE.md ENGINEERING_NOTES.md STATUS.md docs/validation/2026-12-town-perf.md
git commit -m "feat(fauna): gato em Caelum, araras no Kwaiouá e macaco em Aramaia"
```
