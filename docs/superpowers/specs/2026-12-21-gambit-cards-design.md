# Gambit Cards: the gambit loop made visible in the arena

Date: 2026-12-21 · Status: draft for approval

## Intent

The Gambit system is still too nerdy for most players: "top to bottom, the first line whose
condition is true and whose action is legal fires" is hard to grasp from the editor. The
inspiration is an animation where penguins act out each iteration of a code loop, so the loop
becomes something you *see* (a kind of synesthesia). We want a much simpler version of that in
the battle arena: a row of small cards along the bottom edge of the arena, one per gambit line
of the player's active page, that visibly "run the loop" each time the character decides what
to do, and stop on the line that actually fired.

Success: a new player watching a few fights understands, without reading docs, that lines are
checked in order, that the first one that fits wins, and which line is responsible for what
their character is doing right now. They can also switch lines on/off and reorder them right
there, without opening the Gambit editor.

## Goals

1. A card row over the 3D arena: one card per line of the active page, in page order.
2. **The sweep** (teaches the order): on every decision of the player's character, a light
   runs left to right across the cards, each passed card dips slightly, and it stops on the
   line that fired. That card rises and flashes from the start of the action (intent) until
   the action is over.
3. Hover shows the full line as a readable, colored sentence.
4. Click toggles a line on/off; drag reorders lines. Both save to the server and apply from
   the next battle.
5. The card that lights up is **always** the line that really fired. The tempo of the sweep
   may be simulated; which card wins may not be wrong.

## Non-goals

- Mobile / touch support (mobile is discontinued for now; findings recorded below for later).
- Cards in the grind panel when the arena is hidden. No arena → no cards.
- Cards in town, or for any battle the user's character is not fighting in.
- Editing conditions or actions from the cards (that stays in the Gambit editor).
- Showing what each skipped line's condition evaluated to (the log doesn't carry it; see
  "Honesty of the sweep").

## Anti-goals (failure even if it technically works)

- **Anyone seeing someone else's gambits**, in any form, including bare line ids or numbers
  in events sent to other players. Only the user, only their own cards.
- The sweep stopping on the wrong card.
- A constant twitching bar (the engine re-checks the cast gauge every 500 ms tick; cards must
  only move on decisions, not on every check).
- Accidental changes to the build from stray clicks/drags.
- A layout welded to today's arena size (see Constraints: future canvas).

## Constraints and how things work today

- **Server authority / determinism.** The client never simulates game logic. Battles are
  pure functions of snapshot + seed (`packages/shared/src/battle-engine`). The change to the
  engine must be log-only: no effect on decisions, RNG draws or outcomes.
- **The live simulator is the V2 group simulator** (`group-simulator.ts`), used for solo too
  via `solo-adapter.ts`. Gambit choice happens in `targeting.ts` `selectGroupGambit`, which
  already returns the chosen line. Events are written by `record(...)` in
  `group-simulator.ts`; action payload types are in `types/group-battle.ts`
  (`ActorEventPayload`). The legacy V1 `BattleEngine.simulateBattle` is not touched.
- **Gambit lines have no identity today** beyond their position (`priority`). They are stored
  as JSONB (`gambit_pages.lines`, `tournament_gambit_pages.lines`), so adding a field needs
  no schema migration. `enabled` already exists on lines: the editor sets it
  (`gambit-editor.component.ts` `setEnabled`) and the V2 simulator skips `enabled === false`
  lines (`active-gambits.ts`).
- **All line saves go through `GambitService.canonicalizeLines`** (normal pages, party
  `gambit_update` pending actions in `shared-battle.service.ts`). Saving the active page
  already goes through `runFutureCombatMutation` (queued, unstarted battles are regenerated),
  so "applies from the next battle" is already true. In a party, gambit edits go through the
  shared-battle pending-action path, not the plain PUT; the cards must use whatever path the
  Gambit editor uses in that context.
- **What the client receives:** solo queue entries carry the full log, including
  `log.header.v2Input` (with the user's own page as it was when the battle was generated) and
  `log.v2Events`. Party battles reach clients as a public projection
  (`shared-battle.service.ts`, actor snapshot reduced to public stats); its `log.events`
  are the raw V2 events. Tournament battles reach fighters and spectators through
  `tournament.service.ts`.
- **Conditions all have a scope** in `gambit_catalog.json`: `Self`, `Ally` or `Foe`. There is
  no `always` any more (old code still recognises `always` / `upon_death` for very old saved
  lines).
- **Arena:** `apps/frontend/src/app/features/play/arena/`, battle model built in
  `arena-battle.ts` (`fromSoloEntry`, `fromSharedBattle`), action timing in `arena-actions.ts`
  (per-actor actions with `startsAtMs` / `strikesAtMs`, cast bars, swing lead times), driven
  by the arena clock.
- **Future canvas.** The arena canvas will grow to the left and bottom; chat will live inside
  the canvas (semi-translucent) and inventory will become a window-like modal over it. The card
  row must be built so that move costs little.
- Repo conventions: docs in step with code (`STATUS.md`, `ARCHITECTURE.md` decision entry,
  `ENGINEERING_NOTES.md` traps), en/pt localisation for all UI text, frontend mirrors of
  catalogues, the shared working tree (stage explicit files only), and delivery by merging into
  local `develop` without pushing.

## Approaches considered

The core problem: the client must know *which line* fired, and that knowledge must survive the
player reordering/toggling lines while a battle (computed earlier) is still playing.

- **Client guesses, no engine change** (rejected by the user after discussion). A: pick the
  first card with the same action; wrong whenever two lines share an action, which is common
  (several attack lines with different targets, the same heal for Self and Ally). B: rebuild
  state from the log and re-run conditions in the browser; impossible for conditions the log
  doesn't capture (`foe_targeting_self`, `ally_targeted_by_foe`, `foe_in_range`,
  `foe_lowest_speed`, `foe_nearest`, …), and it duplicates engine rules on the client. Both can
  stop the sweep on the wrong card.
- **Engine records the line number (priority)** plus either **(A) the battle carries a copy of
  the page** (sweep exactly true, but after a drag the cards snap back to the old order until
  the next battle; feels broken with drag-and-drop) or **(C) the browser remembers which order
  each battle used** (fragile across tabs, queue regeneration, reloads).
- **Chosen: (B) stable line ids.** Every line gets a short permanent id; the engine records the
  id of the line that fired. Cards always show the current page order; the winner is always the
  right card even after a drag. The only untruth: during the battle that was playing when the
  user reordered, the sweep passes cards in the new order.

Rendering: a normal HTML/Angular layer over the 3D arena, not objects in the three.js scene
(text, hover, ⚠️ and drag are all trivial in DOM). Decided by the user.

## Design

### 1. Stable line ids (server)

- A line gains `id: string` (short, e.g. 8 chars base36 or a UUID; builder's call). Ids are
  unique within a page and never change when the line is edited, toggled or moved.
- Assigned in `GambitService.canonicalizeLines` for any line that lacks one, so every save
  path (normal pages, party pending actions, tournament pages) gets them. Lines arriving with
  an id keep it; the client sends ids back on save.
- Existing pages without ids: backfilled lazily and persisted the first time the API reads the
  page (GET /gambits, tournament page read, and when building a battle snapshot), with an
  idempotent conditional update. No SQL migration. (Builder may instead write a forward-only
  data migration if lazy backfill proves awkward; it is then written, not run.)
- Validation accepts and preserves `id`; duplicate ids in one payload are rejected or
  re-assigned (builder's call, must not 500).
- Shared type `GambitLine` (`packages/shared/src/types/index.ts`) and frontend
  `GambitLine` (`core/game.models.ts`) get `id?: string`.

### 2. Engine: record which line fired (log-only)

- In the V2 simulator, when a gambit choice turns into an event, add `gambitLineId` to that
  event's payload when the chosen line has an id:
  - `attack` and `use_item` action events;
  - `cast` (cast start) and the resolving `use_skill` event;
  - `move` events with `reason: 'approach'` caused by a gambit choice (so the card can light up
    from the moment the character starts walking to perform the action: "from the initial
    intent"). If threading the line through the approach path is invasive, builder may defer
    this and light the card at action start; note it in STATUS.
- Monster lines have no ids → no field. V1 engine untouched.
- Must not change decisions, RNG consumption, timings or outcomes. Existing determinism/replay
  tests must still pass unchanged; add one asserting identical outcomes with and without ids.
- The solo adapter already spreads action payloads into the legacy `events`; that's fine.

### 3. Privacy: strip line ids for everyone but the owner

- Party projection and tournament battle payloads: remove `gambitLineId` from every event
  whose actor is not the receiving user's character, before sending (HTTP and socket).
  Spectators who are not fighting get no line ids at all.
- While here, the builder verifies that no payload sent to other players contains anyone's
  `gambits` (the party projection already reduces snapshots; tournament must be checked). Any
  leak found is fixed as part of this work and reported.
- Solo queue entries go only to their owner; no change.

### 4. Where the cards come from (client)

- Cards = the user's **current** active page (from `/gambits`, already loaded by the play
  shell / grind), in current order, refreshed when the page is saved or the active page
  changes.
- Grind (PvE, solo or party): the active gambit page. Tournament (PvP) while the user's
  character is fighting in the battle on screen: the user's tournament gambit page. Later PvP
  modes: same rule, always the user's own lines only.
- Shown only when the arena is visible, the battle on screen is not in town, and the user's
  character is one of its actors. Otherwise the row is hidden.
- **Page switches:** when the active page changes, the cards switch when the first battle
  generated from the new page starts playing (not at click time). Solo can detect this from
  the line ids in the playing battle's `v2Input` page; party can use the battle start time vs
  the switch confirmation. Builder's call on mechanism.

### 5. Card look

- Small icon card: skill icon for `use_skill`, item icon for `use_item`, a simple sword for
  `attack`.
- Color by the line's condition scope: **blue** for Self and Ally, **red** for Foe. Unknown /
  legacy conditions (`always`, `upon_death`): red.
- States:
  - *Enabled*: resting position.
  - *Disabled*: gray, sits a little lower, never dips, rises or flashes; the sweep skips it.
  - *Can't fire* (skill not learned, weapon not equipped, 0 stock, …): flashing ⚠️ badge,
    same rules and wording as the Gambit editor (reuse/extract its logic; the play shell's
    `activeGambitEquipmentWarning` is related). The card still participates in the sweep.
  - *Pending* (changed since the battle on screen was generated, e.g. just turned off): dashed
    outline and small clock until the next battle starts. A just-disabled card may still win
    in the current battle and flash; that's correct.
  - *Saving*: spinner on the row while a save is in flight.

### 6. The sweep

- **Trigger (user decision):** one sweep per **new action** of the user's character: each
  basic-attack swing, each cast start, each item use. Walking is not a gambit: approach
  steps never trigger a sweep. When an approach starts because of a line, that line's card
  lights up (with a sweep, as the decision) and stays lit through every following step for
  the same line until the action ends; if the approach switches to another line, that new
  line gets its sweep. Nothing else moves the cards.
- **Animation:** a light runs left to right over enabled cards, about 40 ms per card (total
  capped, e.g. ~400 ms, so 20 cards scale down). The light stops on the winning card, which
  rises and keeps flashing.
- **Only the deciding group dips (user decision).** The engine runs two separate checks: the
  attack gauge considers only `attack` lines; the cast gauge only `use_skill` / `use_item`
  lines (`targeting.ts` `selectGroupGambit`). Passed cards of the *same group* as the winner
  dip a few pixels and come back ("checked, didn't win"). Cards of the other group stay still
  and slightly faded while the light crosses them. One row, one order, no false lesson.
- **Timing:** the sweep is timed to *end* when the action visibly begins (use the arena's
  action windows in `arena-actions.ts`, including attack lead times), so it reads as "decided,
  then acted". Exact sync with the server tick is not required.
- **End of flash:** when the action's visual ends (cast resolved and its clip done, swing done,
  item effect done). Instant actions (most items) flash for a minimum of ~600 ms.
- If two decisions overlap (e.g. item while attacking), both winners may be lit; sweeps queue.
- **Fallback** when an event has no `gambitLineId` (battles queued before this ships, V1
  entries): light a card only when exactly one enabled card has that action (same action id
  and same skill/item). Otherwise the sweep fades out without stopping on any card. Never
  guess between duplicates. *(Builder-check call: "never wrong" beats "always lights".)*
- **Honesty of the sweep:** with the line id, what the sweep shows is true: every card before
  the winner was passed over, the winner won. The tempo is invented, and the reason a card was
  passed (condition false, action illegal, other gauge) is not shown.

### 7. Hover sentence

- Hovering a card shows the whole line as a readable sentence, en/pt, colored: scope words
  in blue (Self/Ally) or red (Foe), values emphasised. E.g. "When **Foe** HP is below **30%**
  → cast **Fire Bolt** (rank 2) on that foe." Built from catalogue labels/params; must
  read better than the editor's raw labels.
- Also shows: position ("Line 3 of 7"), disabled / pending / ⚠️ reason, and hints "Click to
  turn off · Drag to reorder".

### 8. Toggle and reorder

- **Click** toggles `enabled`. **Drag** reorders (no lock button). Drag starts only after the
  pointer moves a few pixels while held; dropping outside the row cancels; after a drop an
  "Order changed · Undo" toast appears.
- **Save:** optimistic local update, then save the whole page through the same path the Gambit
  editor uses in the current context (plain PUT; party pending action; tournament page), with
  the row spinner. Rapid clicks/drags are coalesced into one save (short debounce) and saves
  are serialised. A notice says changes apply from the next battle (the current fight keeps
  its lines). On failure: revert and show the error.
- **No-damage guard:** if a change leaves no enabled line that can deal damage (attack or a
  damaging skill), ask for confirmation before saving (a page with no damaging line stalls).
- **Tournament:** matches run on `fighter.gambits`, a copy frozen into the roster at lock time
  (`tournament.service.ts`), and the user only fights after locking. So in tournament matches
  the cards show **that locked copy**, read-only (no toggle/drag, no pending state; the hint
  says the loadout is locked for this tournament). This needs: ids assigned at lock time
  (including lines from `fighterDefaultGambits`), and a field/endpoint delivering the viewer's
  own locked lines during matches (today `preparation.gambits` is only sent during
  preparation), sent only to that viewer. *(Builder-check call.)*

### 9. Built for the future canvas

- The row is a standalone component placed in an **arena HUD slot** (bottom-left region of the
  arena viewport), positioned relative to the arena container, never the page. Sizes come
  from CSS custom properties and container queries on the arena container, not fixed page
  pixels.
- Its tooltip and toasts render inside the arena container's overlay layer with a documented
  z-order, so a future in-canvas chat and a window-like inventory modal can sit alongside
  without a rewrite (cards above the 3D scene, below modals; tooltips above chat).
- No assumptions about what sits left of or below the row.

### 10. Docs and validation

- Docs: `STATUS.md` entry (what changed, exact validation run, migrations none / not run),
  `ARCHITECTURE.md` decision entry (stable line ids + `gambitLineId` log field + per-viewer
  stripping), `ENGINEERING_NOTES.md` trap ("line ids must be preserved by every gambit save
  path").
- Tests: engine (ids recorded on the right events; outcomes identical with/without ids),
  server (ids assigned/preserved/backfilled; stripping for non-owners in party and tournament),
  frontend (card mapping, fallback, sweep timing math, states, save coalescing) as specs.
- This is a feature: the builder also writes the OpenSpec change if the project's workflow
  requires it for this kind of change.

## Mobile findings (recorded for later, out of scope now)

- Hover doesn't exist on touch, so tap would have to both show details and toggle. Proposal
  for later: tap opens the sentence popover with an on/off switch inside it; long-press to
  drag.
- 20 cards at icon size is tight on phones: shrink with count, wrap to two rows, or merge
  consecutive identical actions into one card with a ×2 badge (merging is also worth
  considering on desktop if 20-card pages look crowded).

## Left to the builder

Id format; lazy backfill vs data migration; exact animation constants and easing; how page
switches are detected per battle source; card art (sword icon, frame, colors within the
existing arena style); whether to merge identical consecutive cards on crowded pages.
