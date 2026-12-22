# Gambit Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A row of gambit cards over the 3D arena that sweeps left to right on each decision of the user's character and stops on the line that really fired; click toggles a line, drag reorders, both saved for the next battle.

**Architecture:** Gambit lines get stable ids (assigned server-side, stored in the existing JSONB). The V2 simulator records `gambitLineId` on the events a gambit choice produces (log-only). The API strips those ids from every event that isn't the viewer's own character (party, party history, tournament HTTP and live broadcast; the tournament fighter gets their own ids on a private channel). The frontend projects decisions from the battle on screen into a pure card timeline and paints an HTML card bar inside the arena HUD.

**Tech Stack:** TypeScript; `packages/shared` battle engine; NestJS 10 API; Angular 18 standalone + signals; node-assert API tests; Karma/Jasmine frontend specs.

**Spec:** `docs/superpowers/specs/2026-12-21-gambit-cards-design.md`

## Global Constraints

- Determinism: `gambitLineId` is log-only. No change to decisions, RNG draws, timings or outcomes. Never `Math.random()` inside `packages/shared/src/battle-engine` (id generation lives in the API only).
- Privacy: no player ever receives another player's `gambits` or any `gambitLineId` of an actor that isn't their own character, over HTTP or socket.
- Cards only for the user's own character: grind (solo and party) and tournament matches where the user's character is an actor. None in town, none when spectating, none when the arena is hidden.
- Colors: condition scope `Self` and `Ally` → blue, `Foe` → red; unknown/legacy (`always`, `upon_death`) → red.
- Sweep: ~40 ms per card, total capped at 400 ms; only cards of the winner's group dip; other-group cards stay still and faded while the light crosses; walking steps never trigger a sweep; instant actions flash ≥ 600 ms.
- Fallback without `gambitLineId`: light a card only when exactly one enabled card matches the action; otherwise the sweep fades out without stopping.
- Drag: starts only after ≥ 6 px of pointer movement while held; drop outside the row cancels; "Order changed · Undo" toast after a drop. No lock button.
- All UI text localized en / pt (`LocaleService.t`).
- No SQL migration. No migration runs, no DB mutation, no deploy, no push. Work on branch `feat/gambit-cards`, merged into local `develop` at the end (repo convention). Shared working tree: `git add` explicit files only.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `pnpm --filter @nanommo/shared build` before any API test; `pnpm --filter @nanommo/api build` before tests that require `apps/api/dist`.

## Review Focus

1. A party member or tournament spectator inspecting socket/HTTP payloads must find no `gambitLineId` of another actor and no `gambits` arrays (Task 3 tests pin party, party history, tournament HTTP, live broadcast).
2. A line saved before ids existed (old page, old queued battle) must still render as a card and never light the wrong card (Task 2 backfill test; Task 5 fallback-with-duplicates test).
3. A just-dragged/toggled page while the old battle still plays: the winner card is still the right one (by id), and changed cards show "pending" until a battle starting after the save (Task 5 id-after-reorder test; Task 6 pending test).
4. Concurrent saves: listing pages must not overwrite a concurrent save during id backfill (Task 2 conditional-update test, extends `gambit-persistence-regression.test.js`).
5. Fast repeated clicks/drags during a save produce one request with the latest lines, and a failed save reverts to the server's lines (Task 6 coalescing and revert tests).

---

### Task 1: Engine records `gambitLineId` (shared)

**Files:**
- Modify: `packages/shared/src/types/index.ts` (`GambitLine`: add `id?: string`)
- Modify: `packages/shared/src/types/group-battle.ts` (`GroupGambitLine`: `id?: string`; `ActorEventPayload` variants `action`, `cast`, `move`: add `gambitLineId?: string`)
- Modify: `packages/shared/src/battle-engine/index.ts` (`GambitEvaluator.normalizeGambitPage`: keep `id` when the source line has a string `id`)
- Modify: `packages/shared/src/battle-engine/group-simulator.ts`
- Test: `apps/api/test/gambit-line-id-events.test.js` (create)

**Interfaces:**
- Produces: V2 events of the deciding actor carry `payload.gambitLineId: string` for actions `attack`, `use_item`, `use_skill`, `cast_start`, and `move` with `reason: 'approach'`. Absent when the chosen line has no id (monsters, legacy lines). Legacy solo `log.events` inherit it via the existing payload spread in `solo-adapter.ts`.

- [ ] **Step 1: Write the failing test** `apps/api/test/gambit-line-id-events.test.js`, node-assert style like `area-skills.test.js` (`const shared = require(path.join(root, 'packages/shared/dist'))`, `shared.simulateBattleV2Solo(...)`). Build a character with one real active skill with a cast time (e.g. `war_cry`, `baseCastTicks: 4`) and a monster that starts out of melee range. Page:
  ```js
  const lines = [
    { id: 'L-skill', priority: 1, conditions: [{ id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }], action: { id: 'use_skill', params: { skillId: 'war_cry', skillRank: 1 } } },
    { id: 'L-potion', priority: 2, conditions: [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 99 } }], action: { id: 'use_item', params: { itemId: '<real potion id>', target: 'self' } } },
    { id: 'L-attack', priority: 3, conditions: [{ id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }], action: { id: 'attack' } },
  ];
  ```
  Assertions on `result.v2Result.events` filtered to the character actor:
  - every `attack` event → `payload.gambitLineId === 'L-attack'`
  - every `cast_start` and every resolving `use_skill` of `war_cry` → `'L-skill'`
  - every `use_item` → `'L-potion'`
  - the first `move` with `reason: 'approach'` → `'L-attack'` or `'L-skill'` (whichever line caused it; assert it is one of the page's ids)
  - no monster event has `gambitLineId`; no `status*`, `splash`, `reflect`, `regen`, `sp_refund` event has it
  - run again with the same seed and the same lines **without** `id` → no event has `gambitLineId`, and after deleting `gambitLineId` from every payload of the first run, `JSON.stringify` of both event arrays and both outcomes/`durationTicks` are equal.
  Note that the existing `targeting.ts` sorts by `priority`; keep ids out of any ordering.

- [ ] **Step 2: Run it to verify it fails**
  Run: `pnpm --filter @nanommo/shared build && node apps/api/test/gambit-line-id-events.test.js`
  Expected: assertion failure, `gambitLineId` undefined.

- [ ] **Step 3: Implement in `group-simulator.ts`**
  A decision context set around every gambit-driven call, read by `record`:
  ```ts
  let decision: { actorId: string; lineId: string } | null = null;
  const STAMPED = new Set(['attack', 'use_item', 'use_skill', 'cast_start', 'move']);
  // in record(): if (decision && self.id === decision.actorId && STAMPED.has(action)
  //   && (action !== 'move' || (payload as any).reason === 'approach')) payload = { ...payload, gambitLineId: decision.lineId };
  const decided = <T>(self: BattleActorState, line: GroupGambitLine | undefined | null, run: () => T): T => { … save/restore `decision` in try/finally … };
  ```
  Wrap with `decided(...)`: the cast branch (approach / `resolveSkill` / `cast_start`), the attack-gauge branch and the between-fires approach branch (`approach`/`resolveAttack`), both `resolveItem` branches, and the death-revive `resolveItem`. Store the line id on `pendingCast` (`lineId?: string`) when a cast starts and wrap the pending resolution's `resolveSkill` with it. `normalizeGambitPage` must carry `id` so `choice.line.id` is available.

- [ ] **Step 4: Run tests to verify they pass, plus determinism regressions**
  Run: `pnpm --filter @nanommo/shared build && node apps/api/test/gambit-line-id-events.test.js && node apps/api/test/character-cast-start-log.test.js && node apps/api/test/elemental-replay-compatibility.test.js && node apps/api/test/area-skills.test.js && node apps/api/test/battle-tickrate-500ms.test.js`
  Expected: all print their pass line, exit 0.

- [ ] **Step 5: Commit**
  ```bash
  git add packages/shared/src/types/index.ts packages/shared/src/types/group-battle.ts packages/shared/src/battle-engine/index.ts packages/shared/src/battle-engine/group-simulator.ts apps/api/test/gambit-line-id-events.test.js
  git commit -m "feat(engine): record which gambit line fired (gambitLineId, log-only)"
  ```

---

### Task 2: Stable line ids on every save path (API)

**Files:**
- Create: `apps/api/src/modules/gambit/gambit-line-ids.ts`
- Modify: `apps/api/src/modules/gambit/gambit.service.ts` (`canonicalizeLines`, `getGambitPages`)
- Modify: `apps/api/src/modules/gambit/tournament-gambit.service.ts` (`get` backfills like `getGambitPages`)
- Modify: `apps/api/src/modules/tournament/tournament.service.ts` (lock time, ~lines 226–241 and 457: `fighter.gambits` always passes through `ensureLineIds`, including `fighterDefaultGambits` output)
- Modify: `apps/frontend/src/app/core/game.models.ts` (`GambitLine.id?: string`)
- Test: `apps/api/test/gambit-line-ids.test.js` (create); modify `apps/api/test/gambit-persistence-regression.test.js` (repo mock gains `query`)

**Interfaces:**
- Produces:
  ```ts
  export function newGambitLineId(): string;                       // 8 chars [a-z0-9], crypto.randomBytes
  export function ensureLineIds<T extends { id?: unknown }>(lines: T[]): { lines: (T & { id: string })[]; changed: boolean };
  ```
  `ensureLineIds` keeps a valid string id (1–32 chars `[A-Za-z0-9_-]`) the first time it appears; missing, invalid or duplicate ids get a fresh unique one. Never throws.
- `canonicalizeLines` returns lines that all have ids (party `gambit_update` and tournament `update` inherit this).
- `getGambitPages` / tournament `get`: when `changed`, persist with a conditional update so a concurrent save wins:
  `UPDATE gambit_pages SET lines=$1::jsonb WHERE id=$2 AND lines=$3::jsonb` (same for `tournament_gambit_pages`), via `repo.query`; return the id'd lines either way. Does **not** go through `runFutureCombatMutation` (ids don't change combat).

- [ ] **Step 1: Write the failing test** `apps/api/test/gambit-line-ids.test.js` (requires `../dist/apps/api/src/modules/gambit/gambit-line-ids` and `GambitService`):
  - `ensureLineIds([{}, {id:'keep'}, {id:'keep'}, {id: 5}, {id:'has space'}])` → `changed === true`, `lines[1].id === 'keep'`, five distinct ids, every id matches `/^[A-Za-z0-9_-]{1,32}$/`
  - `ensureLineIds([{id:'a'},{id:'b'}]).changed === false`
  - `new GambitService(...).canonicalizeLines([validLineWithoutId, {...validLine, id:'x1'}])` → both have ids, second is `'x1'`
  - `getGambitPages` with a repo whose page lines lack ids: `query` called once with SQL containing `AND lines=` and params `[newLinesJson, pageId, oldLinesJson]`; returned page lines all have ids
  - same repo where lines already have ids → `query` not called
  - tournament lock helper: lines from `fighterDefaultGambits(...)` end up with ids on `fighter.gambits` (call the extracted lock function, or assert via the smallest public path the builder finds; name the function in the test).
- [ ] **Step 2: Update `gambit-persistence-regression.test.js`**: add `query: async () => []` to the first repo mock and keep its assertion (`'newly saved'` must survive: the backfill's conditional update fails against the changed row).
- [ ] **Step 3: Run to verify failure**
  Run: `pnpm --filter @nanommo/api build && node apps/api/test/gambit-line-ids.test.js`
  Expected: `Cannot find module …gambit-line-ids`.
- [ ] **Step 4: Implement** `gambit-line-ids.ts` and wire `canonicalizeLines`, `getGambitPages`, tournament `get`, tournament lock.
- [ ] **Step 5: Run tests**
  Run: `pnpm --filter @nanommo/api build && node apps/api/test/gambit-line-ids.test.js && node apps/api/test/gambit-persistence-regression.test.js && node apps/api/test/gambit-account-pages.test.js && node apps/api/test/tournament-gambit.test.js && node apps/api/test/tournament-default-gambits.test.js && node apps/api/test/gambit-item-target.test.js`
  Expected: all pass.
- [ ] **Step 6: Commit**
  ```bash
  git add apps/api/src/modules/gambit/gambit-line-ids.ts apps/api/src/modules/gambit/gambit.service.ts apps/api/src/modules/gambit/tournament-gambit.service.ts apps/api/src/modules/tournament/tournament.service.ts apps/frontend/src/app/core/game.models.ts apps/api/test/gambit-line-ids.test.js apps/api/test/gambit-persistence-regression.test.js
  git commit -m "feat(gambit): stable line ids on every save path, lazy backfill on read"
  ```

---

### Task 3: Nobody receives another player's line ids (API)

**Files:**
- Create: `apps/api/src/modules/battle/gambit-line-privacy.ts`
- Modify: `apps/api/src/modules/party/shared-battle.service.ts` (`publicBattle(characterId)` events)
- Modify: `apps/api/src/modules/battle/party-battle-history.ts` (`partyBattleDetail` events)
- Modify: `apps/api/src/modules/tournament/tournament.service.ts` (`publicMatch.events` stripped for everyone; viewer-only `match.own`)
- Modify: `apps/api/src/modules/tournament/tournament-live.ts` (broadcast stripped; private slices)
- Modify: `apps/api/src/modules/gateway/nanommo.gateway.ts` (relay `own_decisions` only to `char:${characterId}`)
- Test: `apps/api/test/gambit-line-privacy.test.js` (create); extend `apps/api/test/tournament-live.test.js`

**Interfaces:**
- Produces:
  ```ts
  export function stripGambitLineIds<E extends { actorId?: string; payload?: Record<string, unknown> }>(events: E[], ownerActorId: string | null): E[];
  // removes payload.gambitLineId from every event whose actorId !== ownerActorId (all events when null); never mutates input
  export interface OwnGambitDecision { tick: number; action: string; gambitLineId: string }
  export function ownGambitDecisions(events: Array<{ tick: number; actorId?: string; action: string; payload?: Record<string, unknown> }>, actorId: string): OwnGambitDecision[];
  ```
- Tournament HTTP (`getState`): `match.events` = `stripGambitLineIds(events, null)`; when the viewer's character is a match actor: `match.own = { actorId, lines: <viewer's locked fighter.gambits>, decisions: ownGambitDecisions(<same tick window as events>, actorId) }`; otherwise no `own`. Builder verifies tournament actor ids equal character ids (roster → `match.input.actors`); if not, map through the roster.
- `TournamentLiveMessage` gains `| { kind: 'own_decisions'; matchId: string; characterId: string; from: number; through: number; decisions: OwnGambitDecision[] }`. `TournamentLiveFeed.step` publishes the `events` slice stripped (`null` owner) and then one `own_decisions` message per character actor of the match. Gateway: `own_decisions` → `this.server.to(\`char:${payload.characterId}\`).emit('tournament:own-decisions', payload)`; never to the `tournament` room.

- [ ] **Step 1: Write the failing tests**
  `gambit-line-privacy.test.js`:
  - `stripGambitLineIds(events, 'me')` keeps `gambitLineId` only on `actorId === 'me'` events, removes it from `'ally'`/`'monster:x'`, leaves the input array's payloads untouched (deep-equal to a pre-call clone)
  - `stripGambitLineIds(events, null)` removes all
  - `ownGambitDecisions` returns `[{tick, action, gambitLineId}]` only for the actor, only events that carry an id
  - `partyBattleDetail(row, 'me', data)` events: no entry for an ally's action has `gambitLineId`; the viewer's own has it
  - source-contract: `shared-battle.service.ts` `publicBattle` passes its events through `stripGambitLineIds(` with `characterId` (regex on source, like other contract tests), and the tournament `publicFighter(` output keys contain no `gambits` (call it if exported, else regex-assert the object literal).
  `tournament-live.test.js` additions: events with `payload.gambitLineId` on two actors → every `kind:'events'` message has none; one `kind:'own_decisions'` message per actor, each carrying only that actor's decisions in the same `from`/`through` window.
- [ ] **Step 2: Run to verify failure**
  Run: `pnpm --filter @nanommo/api build && node apps/api/test/gambit-line-privacy.test.js && node apps/api/test/tournament-live.test.js`
  Expected: module not found / assertion failures.
- [ ] **Step 3: Implement** the helpers and wire the five call sites. While wiring, check every other place a battle log or snapshot leaves the server for another player (grep `log?.events`, `v2Input`, `gambits` in `party`, `tournament`, `gateway`); fix any leak found and list it in the STATUS entry.
- [ ] **Step 4: Run tests**
  Run: `pnpm --filter @nanommo/api build && node apps/api/test/gambit-line-privacy.test.js && node apps/api/test/tournament-live.test.js && node apps/api/test/party-battle-history.test.js && node apps/api/test/tournament-battle.test.js`
  Expected: all pass.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/api/src/modules/battle/gambit-line-privacy.ts apps/api/src/modules/party/shared-battle.service.ts apps/api/src/modules/battle/party-battle-history.ts apps/api/src/modules/tournament/tournament.service.ts apps/api/src/modules/tournament/tournament-live.ts apps/api/src/modules/gateway/nanommo.gateway.ts apps/api/test/gambit-line-privacy.test.js apps/api/test/tournament-live.test.js
  git commit -m "feat(privacy): gambit line ids only reach their owner"
  ```

---

### Task 4: Card model, warnings and hover sentence (frontend, pure)

**Files:**
- Create: `apps/frontend/src/app/features/gambit/gambit-line-warning.ts` (extracted from `gambit-editor.component.ts` `lineWarning` / `skillUnavailable` / `skillEquipmentMissing` / `skillWarningText`; editor switches to calling it, behavior unchanged)
- Create: `apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-model.ts`
- Create: `apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-sentence.ts`
- Test: `…/gambit-cards/gambit-card-model.spec.ts`, `…/gambit-cards/gambit-card-sentence.spec.ts`; existing `gambit-editor.*.spec.ts` must still pass

**Interfaces:**
- Produces:
  ```ts
  // gambit-line-warning.ts
  export interface GambitWarningContext { skills: any[]; items: any[]; mastery: Array<{ weaponType: string; skillRanks: Record<string, number> }>; equippedWeaponTypes: string[]; tournament?: { items: string[] } ; stock?: Record<string, number> }
  export function gambitLineWarning(line: GambitLine, ctx: GambitWarningContext): string; // '' when fine; adds "out of stock" when ctx.stock given and stock[itemId] <= 0
  // gambit-card-model.ts
  export type GambitCardGroup = 'attack' | 'cast';
  export type GambitCardTone = 'ally' | 'foe';               // blue | red
  export interface GambitCard { id: string; index: number; group: GambitCardGroup; tone: GambitCardTone; action: 'attack' | 'use_skill' | 'use_item'; skillId?: string; itemId?: string; icon: string | null; enabled: boolean; warning: string; line: GambitLine }
  export function buildGambitCards(lines: GambitLine[], ctx: { conditions: Array<{ id: string; scope: string }>; iconOf: (action: GambitLine['action']) => string | null; warning: (line: GambitLine) => string }): GambitCard[];
  // gambit-card-sentence.ts
  export interface SentencePart { text: string; tone: 'plain' | 'ally' | 'foe' | 'value' }
  export function gambitLineSentence(line: GambitLine, ctx: { conditions: any[]; skills: any[]; items: any[]; t: (en: string) => string }): SentencePart[];
  ```
  `buildGambitCards` sorts by `priority`, `index` is the 0-based display position, lines without `id` get `id = 'idx:' + index` (display only, never saved). Attack icon: `null` → component draws the sword.

- [ ] **Step 1: Write the failing specs**
  - model: `self_hp`→`tone 'ally'`, `ally_lowest_hp`→`'ally'`, `foe_nearest`→`'foe'`, `always`→`'foe'`; `attack`→`group 'attack'`, `use_skill`/`use_item`→`'cast'`; `enabled:false` kept; order by priority not array order.
  - sentence: `{conditions:[{id:'foe_hp',params:{comparator:'lt',unit:'percent',value:30}}],action:{id:'use_skill',params:{skillId:'fire_bolt',skillRank:2}}}` → parts include `{tone:'foe'}` for the scope word, `{tone:'value', text:'30%'}`, the skill name and rank; Portuguese `t` produces Portuguese text for every fixed fragment (spec uses a fake `t` that prefixes `pt:` and asserts no unprefixed fixed fragment).
  - warning: the three editor cases keep their exact strings; `stock:{potion:0}` on a `use_item` potion line returns a non-empty string.
- [ ] **Step 2: Verify failure**
  Run: `cd apps/frontend && npx tsc -p tsconfig.spec.json --noEmit`
  Expected: errors, modules not found.
- [ ] **Step 3: Implement** the three files; refactor the editor to call `gambitLineWarning`. Add the new fixed English strings and their Portuguese translations wherever `LocaleService` keeps its dictionary.
- [ ] **Step 4: Verify**
  Run: `cd apps/frontend && npx tsc -p tsconfig.spec.json --noEmit && npx ng test --watch=false --include='**/gambit-card-*.spec.ts' --include='**/gambit-editor.*.spec.ts'` (Karma needs `CHROME_BIN`; if Chrome is unavailable, record that only the type-check ran).
  Expected: 0 type errors; specs pass.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/frontend/src/app/features/gambit/gambit-line-warning.ts apps/frontend/src/app/features/gambit/gambit-editor.component.ts apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-model.ts apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-sentence.ts apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-model.spec.ts apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-sentence.spec.ts <locale dictionary file(s)>
  git commit -m "feat(gambit-cards): card model, shared line warnings, readable line sentence"
  ```

---

### Task 5: Decision timeline and card projection (frontend, pure)

**Files:**
- Create: `apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-timeline.ts`
- Test: `…/gambit-cards/gambit-card-timeline.spec.ts`

**Interfaces:**
- Consumes: `GambitCard` (Task 4); `ArenaBattle`, `ArenaEvent` (`arena.types.ts`); `basicAttackLeadMs` (`vfx/vfx-projection.ts`).
- Produces:
  ```ts
  export const SWEEP_MS_PER_CARD = 40, SWEEP_MAX_MS = 400, MIN_FLASH_MS = 600, ACTION_TAIL_MS = 400;
  export interface GambitDecision { lineId: string | null; group: GambitCardGroup; sweepStartMs: number; actionStartMs: number; endMs: number }
  export function gambitDecisions(battle: ArenaBattle, actorId: string, cards: GambitCard[]): GambitDecision[];
  export type CardLift = 'down' | 'rest' | 'dip' | 'up';
  export interface GambitCardFrame { id: string; lift: CardLift; flashing: boolean; lit: boolean; faded: boolean }
  export function projectGambitCards(cards: GambitCard[], decisions: GambitDecision[], nowMs: number): GambitCardFrame[];
  ```
- Rules (from the spec, exact):
  - Decisions come only from `battle.events` with `actorId === actorId` and action `attack` | `use_item` | `cast_start` | `use_skill` (instant only: a `use_skill` that closes an earlier `cast_start` of the same line/skill continues that decision) | `move` with `payload.reason === 'approach'`.
  - Line: `payload.gambitLineId` when present (even if that card is now disabled or moved). Otherwise fallback: exactly one *enabled* card with the same action (and same `skillId`/`itemId`) → its id; else `lineId: null` (sweep runs, stops nowhere).
  - Approach: consecutive approach steps for the same line and the action of that line that follows them are **one** decision (one sweep at the first step). An approach for a different line starts a new decision.
  - Times (`timeOf(tick) = startAtMs + tick * tickMs`): attack `actionStartMs = timeOf(tick) - basicAttackLeadMs(...)`, `endMs = timeOf(tick) + ACTION_TAIL_MS`; cast `actionStartMs = timeOf(cast_start.tick)`, `endMs = timeOf(resolution tick) + ACTION_TAIL_MS`; item / instant skill `actionStartMs = timeOf(tick)`, `endMs = actionStartMs + MIN_FLASH_MS`; approach `actionStartMs = timeOf(first step tick)`. Always `endMs - actionStartMs >= MIN_FLASH_MS`.
  - Sweep length = `min(SWEEP_MS_PER_CARD * (k + 1), SWEEP_MAX_MS)` where `k` = position of the winner among enabled cards (all enabled cards when `lineId` is null); `sweepStartMs = actionStartMs - length`. A sweep overlapping the previous one starts at the previous sweep's end and is compressed to still end at `actionStartMs`; with < 80 ms left it is skipped (`sweepStartMs = actionStartMs`).
  - Projection at `nowMs`: disabled → `lift 'down'`, never lit/dip/flash, skipped by the light. While a sweep runs, the light sits on the enabled card at `floor(progress * steps)`: that card `lit`; passed cards of the winner's group `dip` for 120 ms; cards of the other group `faded` while lit. From `actionStartMs` to `endMs` the winner is `lift 'up', flashing: true`. Overlapping decisions may light two winners.

- [ ] **Step 1: Write the failing spec** with hand-built `ArenaBattle`s (`startAtMs: 0`, `tickMs: 500`):
  - `attack with id after reorder`: cards `[A(attack,id a1), B(attack,id b2)]`, event `attack` with `gambitLineId:'b2'` → one decision `lineId 'b2'`; at `actionStartMs + 1` B is `up/flashing`, A is `rest`.
  - `fallback with duplicates stops nowhere`: same cards, event without id → `lineId null`.
  - `fallback unique match`: cards `[attack a1, use_item potion p1]`, `use_item potion` event without id → `'p1'`.
  - `only the winner's group dips`: cards `[skill s1, attack a1, item p1]`, decision for `p1` → during the sweep `s1` dips, `a1` is `faded` and never `dip`.
  - `approach is one decision`: three `move/approach` events with `a1`, then `attack a1` → exactly one decision; a second `attack a1` later → a second decision.
  - `instant item flashes at least 600 ms`.
  - `disabled card is never lit` even when the light crosses its position.
  - `sweep cap`: winner at position 15 → sweep length 400.
  - `overlapping sweeps are compressed or skipped` per the rule.
- [ ] **Step 2: Verify failure**: `cd apps/frontend && npx tsc -p tsconfig.spec.json --noEmit` → module not found.
- [ ] **Step 3: Implement** `gambit-card-timeline.ts` (decisions memoized per battle with a `WeakMap<ArenaBattle, …>` keyed also by the cards' id list, like `arena-actions.ts` `indexOf`).
- [ ] **Step 4: Verify**: `npx tsc -p tsconfig.spec.json --noEmit && npx ng test --watch=false --include='**/gambit-card-timeline.spec.ts'` → pass.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-timeline.ts apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-timeline.spec.ts
  git commit -m "feat(gambit-cards): decision timeline and sweep projection"
  ```

---

### Task 6: Gambit cards store: source, saves, pending, guard (frontend)

**Files:**
- Create: `apps/frontend/src/app/features/play/arena/gambit-cards/gambit-cards.store.ts` (`@Injectable({ providedIn: 'root' })`)
- Test: `…/gambit-cards/gambit-cards.store.spec.ts`

**Interfaces:**
- Consumes: `ApiService`, `CharacterStore` (`activeGambitPageId`), `CombatActionsStore.run('gambit_update', { pageId, draft }, id => api.put('/gambits/' + pageId, { title, lines, clientRequestId: id }))` exactly as the Gambit editor saves (party routing is done by the existing interceptor), `AutosaveQueue` (`features/play/tournament/autosave-queue.ts`), `buildGambitCards`, `gambitLineWarning`.
- Produces:
  ```ts
  readonly mode: Signal<'grind' | 'tournament' | 'off'>;
  readonly lines: Signal<GambitLine[]>;            // what the cards show (current page, optimistic)
  readonly readOnly: Signal<boolean>;              // tournament
  readonly saving: Signal<boolean>;
  readonly lastError: Signal<string | null>;
  setTournament(own: { actorId: string; lines: GambitLine[] } | null): void;   // called by the tournament screen
  toggle(lineId: string): Promise<'saved' | 'cancelled'>;   // runs the no-damage guard (confirm) first
  move(lineId: string, toIndex: number): void;               // priorities rewritten 1..n; shows Undo toast
  undoMove(): void;
  isPending(lineId: string, battleStartAtMs: number | null): boolean;
  displayedFor(battleStartAtMs: number | null): GambitLine[];  // page-switch rule
  ```
- Rules: refetch `/gambits` when `activeGambitPageId` changes and when the arena becomes active. Edits update `lines` immediately and `schedule()` the autosave (coalesces; serial); on failure restore the last server lines and set `lastError`. A line is pending when its last change time (or the last reorder time) is later than the playing battle's `startAtMs`. Page switch: keep showing the previous page's lines until a battle with `startAtMs >= switchConfirmedAtMs` plays (or immediately when no battle plays). No-damage guard: if after the change no enabled line is `attack` or a `use_skill` whose catalog skill deals damage (`effect.type` not in the self/buff list used by the engine: `self_heal`, `defense_buff`, `magic_barrier`, `arcane_dynamo_passive`, and `target !== 'self'`), ask `confirm(t('No enabled line deals damage. Your character will stall. Save anyway?'))` (or the project's dialog service if one exists) before applying. Tournament: `readOnly` true, `toggle`/`move` are no-ops.

- [ ] **Step 1: Write the failing spec** (fake API/stores):
  - `coalesces`: three `toggle`s within the debounce → one PUT whose `lines` reflect all three
  - `reverts on failure`: PUT rejects → `lines()` equals the server lines, `lastError()` set
  - `move rewrites priorities` 1..n in new order and keeps ids; `undoMove()` restores
  - `guard`: disabling the only attack line with confirm → false leaves lines unchanged and sends nothing
  - `pending`: toggle at t=1000, battle started at 500 → pending; battle started at 2000 → not pending
  - `page switch waits for a new battle`
  - `tournament read-only`: after `setTournament(...)`, `toggle` sends nothing
- [ ] **Step 2: Verify failure** (type-check). **Step 3: Implement.** **Step 4: Verify** (`ng test --include='**/gambit-cards.store.spec.ts'`).
- [ ] **Step 5: Commit**
  ```bash
  git add apps/frontend/src/app/features/play/arena/gambit-cards/gambit-cards.store.ts apps/frontend/src/app/features/play/arena/gambit-cards/gambit-cards.store.spec.ts
  git commit -m "feat(gambit-cards): store with coalesced saves, pending state and no-damage guard"
  ```

---

### Task 7: Card bar component in the arena HUD, tournament wiring, docs

**Files:**
- Create: `apps/frontend/src/app/features/play/arena/gambit-cards/gambit-card-bar.component.ts|html|css`
- Modify: `apps/frontend/src/app/features/play/arena/arena-runtime.ts` (`ArenaFrameInput.battle?: ArenaBattle | null`)
- Modify: `apps/frontend/src/app/features/play/arena/arena-scene-source.ts` (`build` returns `battle: current`)
- Modify: `apps/frontend/src/app/features/play/tournament/tournament-arena.ts` (`tournamentFrame` sets `battle`), `tournament.component.ts` (passes `match.own` to the store; merges `tournament:own-decisions` and `match.own.decisions` into its playback events' payloads as `gambitLineId`; sets the arena battle's `selfId` to `own.actorId` when present)
- Modify: `apps/frontend/src/app/features/play/arena/arena-scene.component.ts|html|css` (HUD slot + `paint` call from `refreshHud`)
- Test: `…/gambit-cards/gambit-card-bar.component.spec.ts`; extend `arena-scene.component.spec.ts`
- Docs: `STATUS.md`, `ARCHITECTURE.md`, `ENGINEERING_NOTES.md`

**Interfaces:**
- Consumes: `GambitCardsStore` (Task 6), `projectGambitCards`/`gambitDecisions` (Task 5), `gambitLineSentence` (Task 4).
- Produces: `<app-gambit-card-bar>` with `paint(battle: ArenaBattle | null, nowMs: number): void` — imperative, writes classes/CSS vars on the card elements (no change detection at 30 Hz, same approach as the HUD layer). Card list/tooltip/drag use normal Angular bindings off store signals.
- Visibility (component hides itself): arena active, not town (`mapId !== TOWN_MAP_ID`), `battle` present and `battle.selfId` is an actor of it, and in tournament only when `store.mode() === 'tournament'`.
- Layout for the future canvas: the arena root gets `.arena-hud-slot--bottom-left` (absolute, inside `.arena-scene`, `left: var(--arena-hud-inset, 12px)`, `bottom: var(--arena-hud-inset, 12px)`), `container-type: inline-size` on `.arena-scene`; card size from `clamp()` on container units; z-order variables documented in the CSS: scene < HUD numbers < card bar < tooltip < toasts < modals.
- Look: icon card (skill/item icon from the catalog, built-in SVG sword for attack), blue/red frame by `tone`, `down`/`dip`/`up` via `translateY` transitions, `flashing` via a keyframed glow, `faded` via opacity, ⚠️ flashing badge when `warning`, dashed outline + clock when pending, spinner on the bar while `saving`, "Applies from the next battle" notice after a save during a battle. Tooltip: the sentence parts with blue/red/value styling, "Line N of M", state/warning text, "Click to turn off · Drag to reorder" (read-only hint in tournament). Drag: pointer events, 6 px threshold, insertion marker, drop outside cancels, Undo toast ~5 s.

- [ ] **Step 1: Write the failing specs**: bar renders one card per line in order; disabled card has `.is-disabled`; `paint` with a decision in progress sets `.is-up.is-flashing` on the winner; click calls `store.toggle(id)`; a 3 px drag does nothing, an 8 px drag + drop on position 0 calls `store.move(id, 0)`; drop outside calls nothing; hidden when `battle.selfId` is not an actor, when the map is town, and in tournament without `own`. Arena scene spec: `refreshHud` calls `paint` with `latest.battle`.
- [ ] **Step 2: Verify failure** (type-check). **Step 3: Implement** component, slot, frame `battle`, tournament wiring.
- [ ] **Step 4: Full verification**
  Run:
  ```bash
  pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build
  for t in gambit-line-id-events gambit-line-ids gambit-line-privacy tournament-live gambit-persistence-regression party-battle-history tournament-battle character-cast-start-log elemental-replay-compatibility battle-tickrate-500ms; do node apps/api/test/$t.test.js || echo "FAIL $t"; done
  cd apps/frontend && npx tsc -p tsconfig.spec.json --noEmit && npx ng test --watch=false --include='**/gambit-card*.spec.ts' --include='**/arena-scene.component.spec.ts' --include='**/gambit-editor.*.spec.ts' && cd ../.. && pnpm --filter @nanommo/frontend build --configuration production
  ```
  Expected: no `FAIL` lines; 0 type errors; specs pass; production build succeeds (known CSS-budget/CommonJS warnings only).
- [ ] **Step 5: Look at it in the real app** with the `run` skill (`pnpm dev:local`, GM account): grind a few fights, confirm sweep/flash/toggle/drag/tooltip/⚠️/pending; screenshot for the user.
- [ ] **Step 6: Docs**: `STATUS.md` dated entry at top (what changed, exact commands above and results, "no migrations; nothing run against a database; not pushed", leaks found in Task 3 if any); `ARCHITECTURE.md` decision entry (stable line ids, `gambitLineId` log field, per-viewer stripping, tournament private channel); `ENGINEERING_NOTES.md` trap: "every gambit save path must go through `canonicalizeLines` so lines keep ids; never forward battle events to another player without `stripGambitLineIds`". Add the mobile findings from the spec to `technical_debts/` as a short note. Write the OpenSpec change `openspec/changes/gambit-cards/` (proposal, design pointer to the spec, tasks, spec delta) and run `pnpm exec openspec validate gambit-cards --strict`.
- [ ] **Step 7: Commit, then merge into local develop**
  ```bash
  git add <every file touched in this task, listed explicitly>
  git commit -m "feat(gambit-cards): card bar over the arena, tournament wiring, docs"
  git checkout develop && git merge --no-ff feat/gambit-cards -m "Merge branch 'feat/gambit-cards' into develop"
  ```
  Do not push.
