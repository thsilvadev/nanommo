# Game Windows, Delivery 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The town/arena/map canvas fills the whole centre of Play, with chat and selectors laid over it, and the inventory becomes a draggable window opened with B or a bag button.

**Architecture:** A root store plus a registry describe the windows; one layer in `PlayComponent` draws them, positioned with `left`/`top`. The existing `InventoryGrid` moves into the first window unchanged in behaviour. `GrindComponent` overlays selectors and chat on `.grind-map` as siblings, and passes the chat height as a `bottomInset` so map and 3D cameras frame the area above it.

**Tech Stack:** Angular 18 standalone components and signals, Angular CDK 18.2 (drag-drop, overlay), three.js, Karma/Jasmine in Chrome.

**Spec:** `docs/superpowers/specs/2026-12-22-game-windows-design.md` (Delivery 1 only)

## Global Constraints

- Work in a worktree on branch `feat/game-windows`, from local `develop`. Stage explicit files only (other agents share this checkout). Never push, deploy or run migrations.
- Frontend only: no change under `apps/api` or `packages/shared`.
- Item drags, drops, double-click, Ctrl+click and action menus behave exactly as before.
- No `transform`, `filter`, `backdrop-filter`, `contain` or `will-change` on a window or its ancestors.
- Only one `InventoryGrid` may exist at a time (`#inventory-drop-list` is a fixed id).
- Z-order: window layer 900; blocking dialogs and CDK overlays 1000 or more.
- Chat overlay height 198 px. Bag button 40 px, map/town/arena button 80 px.
- Below 900 px wide the page stacks as today: chat and selectors are not overlaid and `bottomInset` is 0.
- Player-facing text goes through `LocaleService.t` with a pt entry in `core/locale.service.ts`.
- The tournament screen, which shares the chat and the arena, must look and behave as before.
- Never log in as `gm@dev.test` from a script; use `p1@dev.test` to `p4@dev.test`.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

Paths are relative to `apps/frontend/src/app`. Commands run from `apps/frontend`. "Specs" means
`npx tsc -p tsconfig.spec.json --noEmit && npx ng test --watch=false --include='**/<file>'` for the files named. WebGL
specs need the SwiftShader flags (`--use-angle=swiftshader --enable-unsafe-swiftshader`).

## Review Focus

1. B pressed right after choosing a gambit, while the native `<select>` still has focus: the bag opens and the gambit does not change (Task 4).
2. B pressed after ticking a chat filter: a focused checkbox is not typing, so the bag toggles (Task 1).
3. A position saved on a big monitor, then opened on a small one: the title bar is on screen at once (Task 1).
4. An item dropped on the window's title bar, padding or border while it floats over the canvas: nothing is discarded or moved (Task 3).
5. Leaving Play for Market or Character with the bag open, then returning: one grid at a time, and the bag is open where it was (Task 3).

---

### Task 1: Window store, geometry and keys

**Files:**
- Create: `core/game-windows.store.ts`, `core/game-windows.store.spec.ts`, `features/play/windows/window-geometry.ts`, `features/play/windows/window-geometry.spec.ts`, `shared/typing-target.ts`, `shared/typing-target.spec.ts`

**Interfaces (produces):**
```ts
// core/game-windows.store.ts
export type GameWindowId = 'inventory';               // delivery 2 adds more
export interface WindowPoint { x: number; y: number }
export interface GameWindowDef {
  id: GameWindowId; title: string;                    // title: a LocaleService key
  key: string; icon: string;                          // lower-case key; asset path
  width: number; openByDefault: boolean;
  keepMounted: boolean;                               // stays in the DOM, hidden, while closed
  availableOn(path: string): boolean;                 // router path without query
  defaultPosition(canvas: DOMRect, width: number): WindowPoint;
  load(): Promise<Type<unknown>>;
}
export const GAME_WINDOWS: InjectionToken<readonly GameWindowDef[]>;   // root default: []; provided by Task 3
@Injectable({ providedIn: 'root' }) export class GameWindowsStore {
  readonly defs: readonly GameWindowDef[];
  readonly path: Signal<string>; setPath(url: string): void;           // strips ?query and #hash
  readonly available: Signal<readonly GameWindowDef[]>;
  isOpen(id): boolean;                                                 // remembered state, on any page
  position(id): WindowPoint | null;                                    // null until the user moves it
  order(id): number;                                                   // higher = nearer the front
  open(id): void; close(id): void; toggle(id): void; bringToFront(id): void; move(id, at: WindowPoint): void;
}
// features/play/windows/window-geometry.ts
export function clampWindow(at: WindowPoint, width: number, view: { w: number; h: number }): WindowPoint;
// shared/typing-target.ts
export function isTypingTarget(target: EventTarget | null): boolean;
```
Storage: `localStorage['nanommo.windows.v1']` = `{ [id]: { open: boolean, x?: number, y?: number } }`.

- [ ] **Step 1: Write the failing specs**
  - `clampWindow`, width 260, view 1000×700: `{x:5000,y:5000}` → `{x:920,y:660}`; `{x:-900,y:-50}` → `{x:-180,y:0}`; `{x:100,y:100}` unchanged. (80 px of the width and 40 px of the height always stay on screen.)
  - `isTypingTarget`: true for text and number inputs, textarea, select and contenteditable; false for checkbox, radio and button inputs, `<button>`, `<div>` and null.
  - Store with two fake defs: `openByDefault` applies only with nothing stored; `toggle` persists and a new store instance reads it back; `move` persists x/y; `open` and `bringToFront` give the highest `order`; `setPath('/play/grind?x=1')` gives path `/play/grind`; `available` follows `availableOn`; stored `'not json'`, `{"inventory":{"open":"yes","x":"a"}}` and a throwing `localStorage` all fall back to defaults without throwing.
- [ ] **Step 2: Run the three specs; expect failure** (modules not found).
- [ ] **Step 3: Implement** the three files. Validate stored values by type (`boolean`, finite numbers).
- [ ] **Step 4: Run the specs; expect all to pass.**
- [ ] **Step 5: Commit** `feat(windows): window store, geometry and typing guard`.

### Task 2: Window layer, and proof that a closed window can receive a drag

**Files:**
- Create: `features/play/windows/window-layer.component.ts`, `features/play/windows/window-layer.component.spec.ts`, `features/play/windows/closed-window-drop.spec.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `<app-window-layer [canvas]="() => DOMRect" />`, class `WindowLayerComponent`. Each window is `section.game-window[data-window-id]` with `role="dialog"`, `aria-modal="false"` and an `aria-label`; its title bar is `header.game-window__bar`; the close button is `button.game-window__close`.

- [ ] **Step 1: Write `closed-window-drop.spec.ts`, the go/no-go proof.** A test host with two connected `cdkDropList`s: a source, and a target inside a `position: fixed` box with `visibility: hidden`. `cdkDragStarted` makes the box visible. Drive it with real `mousedown`/`mousemove`/`mouseup` events over the elements' real rectangles. Expect the target's `cdkDropListDropped` to fire once with the dragged data.
- [ ] **Step 2: Run it.** If it cannot pass, **stop and take alternatives to the user** (spec §3); do not work around it silently.
- [ ] **Step 3: Write the failing layer specs** with fake defs:
  - an open window renders at its default position; after `move`, at its saved one, clamped to the viewport;
  - `keepMounted` and closed: content is in the DOM and computed `visibility` is `hidden`; not `keepMounted` and closed: not in the DOM; not available on the current path: not in the DOM even when open;
  - dragging the bar by (50, 30) changes `left`/`top` by exactly that and persists on release; `transform` stays `none`; a drag started on × does not move the window;
  - pressing anywhere in a back window brings it to the front;
  - a `window` resize clamps again without overwriting the saved position;
  - its key toggles it, in either case; nothing happens for typing targets, Ctrl/Alt/Meta, `event.repeat`, `defaultPrevented`, while `InventoryStore.draggedItemId()` is set, or while `[aria-modal="true"]` exists in the document; Escape does not close it.
- [ ] **Step 4: Run; expect failure.**
- [ ] **Step 5: Implement.** The layer is `position: fixed; inset: 0; z-index: 900; pointer-events: none`; windows take pointer events. Drag with pointer capture on the bar. Load content once through `load()` and `NgComponentOutlet`; if loading fails, allow a retry on the next open. Look: the game's bronze border (`#8b6a3b`) on `#17100c`, title in `#b99759`, `max-height: calc(100dvh - 24px)`, body scrolls.
- [ ] **Step 6: Run both specs; expect pass. Step 7: Commit** `feat(windows): draggable window layer`.

### Task 3: The inventory window

**Files:**
- Create: `features/play/windows/inventory-window.component.ts`, `features/play/windows/game-window-defs.ts`, `features/play/windows/window-button.component.ts`, `features/play/windows/inventory-window.spec.ts`, `shared/screen-dialog.directive.ts`, `public/assets/ui/bag.svg` (in the style of `town-view-map.svg`)
- Modify: `features/play/play.component.{ts,html}`, `features/play/grind.component.{ts,html,css}`, `features/play/inventory-grid.{html,css}`, `features/play/components.ts` (`InventoryGrid`, `CharacterSummary.onEquipmentDragStart`, `VendorPanel.onVendorDragStart`, `MapBoard` imports), `features/play/map-board.{html,css}`, `features/play/hunger-help.component.ts`, `shared/game-settings.component.css`, `features/play/battle-logs.component.css`, `core/locale.service.ts`
- Test: also `inventory-grid-performance.spec.ts`, `map-board-controls.spec.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces: `GAME_WINDOW_DEFS` (inventory: key `b`, width 260, `openByDefault: true`, `keepMounted: true`, `availableOn: path => path === '/play/grind'`, default `x = canvas.right - width - 16`, `y = canvas.top + 130`), provided for `GAME_WINDOWS` in `PlayComponent`'s route or app config, wherever the root store can read it. `<app-window-button [window]="def" />`, 40 px. `[appScreenDialog]="value"` on an `ng-template`, context `$implicit`. `.map-buttons`, the top-right row in the map board.

- [ ] **Step 1: Write the failing specs** (`inventory-window.spec.ts`, with a small host holding a `.grind-map` and the layer):
  - drag start from equipment, vendor stock and storage opens a closed bag; from refinement rows and from the bag itself it changes nothing;
  - a drop at the window's bar, padding or border leaves `discardItem()` null and calls no `moveItemToSlot`; a drop on bare `.grind-map` still opens the discard confirmation;
  - split and discard dialogs render outside `.game-window`, cover the viewport, and still close on Escape and backdrop click;
  - path `/play/grind` → `/play/market` → `/play/grind`: the window's `#inventory-drop-list` count is 1, 0, 1 and the bag returns open at its saved position;
  - with no food, hunger help's "Open inventory" opens the bag; on another page it also navigates to `/play/grind`;
  - in `map-board-controls.spec.ts`: the toggle is 80 px at the top right and the bag button is 40 px to its left, vertically centred with it.
- [ ] **Step 2: Run; expect failure.**
- [ ] **Step 3: Implement the dialogs.** `appScreenDialog` attaches its template to a CDK `Overlay` as a `TemplatePortal` while the value is non-null, updates the context in place, and detaches on null or destroy. Apply it to both dialogs in `inventory-grid.html`.
- [ ] **Step 4: Implement the window.** The wrapper holds `<app-inventory-grid class="in-window">`; in that mode the grid's own title is hidden and its sort button sits in the window bar, left of ×. Grid: five columns, scrolling inside the window. Leave the grid's logic alone.
- [ ] **Step 5: Wire it.** `PlayComponent` hosts the layer, feeds `setPath` from the router (initial URL and `NavigationEnd`) and gives the `.zone-center` rectangle as `canvas`. No keys while `!gamePreload.ready()`. Remove the grid from `grind.component.html`. The drag-start handlers call `windows.open('inventory')`.
- [ ] **Step 6: Buttons and dialogs under the layer.** Put the window buttons and the existing toggle in `.map-buttons` (`top: 18px; right: 18px`), with `title` "Inventory (B)" / "Inventário (B)" and `aria-pressed`; stop `pointerdown` there as the toggles do. Raise `.account-modal-backdrop` (100) and `.log-backdrop` (200) to 1000.
- [ ] **Step 7: Run** all specs named in this task plus `vendor-*.spec.ts`, `refinement-tooltip-ui.spec.ts`, `market-shop-title.spec.ts`; **expect pass.**
- [ ] **Step 8: Commit** `feat(windows): inventory becomes a window (B)`.

### Task 4: Full canvas, with selectors and chat over it

**Files:**
- Modify: `features/play/grind.component.{ts,html,css}`, `features/play/components.ts` (`MapBoard`), `features/play/map-board.{html,css}`, `features/play/arena/arena-scene.component.css`, `features/play/hunger-help.component.ts`, `features/play/first-trip-hint.component.ts`
- Test: `features/play/grind-layout.spec.ts` (create), `grind-gambit.spec.ts`, `map-board-controls.spec.ts`, `first-trip.spec.ts`

**Interfaces:**
- Produces: `MapBoard.bottomInset = input(0)` (px hidden by the chat). `.viewport` exposes it as the CSS variable `--canvas-bottom`. `GrindComponent.chatInset: Signal<number>`: 198, or 0 when `(max-width: 899px)` matches, updated live.

- [ ] **Step 1: Write the failing specs:**
  - `grind-layout.spec.ts`: at 1100×860, `.grind-map` fills `.grind-page`; the chat is full width, 198 px high, at the bottom; the chat and selector elements have no `.grind-map` ancestor; `elementFromPoint` beside the selectors, at mid-canvas, is inside `.grind-map`; a wheel event on the chat leaves the map zoom unchanged;
  - `grind-gambit.spec.ts`: after a gambit is chosen the `<select>` no longer has focus;
  - map framing, viewport 700×500, inset 198: the lowest camera Y at zoom 1 is `1989 - (500 - 198)`; centring puts the current tile's centre at y = 151 when no edge clamps it; `tripHintAnchor()` never places the hint below y = 302; with inset 0 all values match today's.
- [ ] **Step 2: Run; expect failure.**
- [ ] **Step 3: Implement the layout.** `.grind-map` is `position: absolute; inset: 0; z-index: 0`, so its inner z-orders stay inside it. Selectors overlay: top left below the map name, 331 px wide, `pointer-events: none` with its controls set to `auto`; stance icons get a dark translucent disc; error and party-leader texts stay readable. Chat: `<app-idle-chat class="arena-chat">` pinned to the bottom. Blur the select after a change.
- [ ] **Step 4: Implement the inset in `MapBoard`.** Use the free height (`viewportHeight - bottomInset`) in `clampCamera`, `centerOnCurrentMap`, `updateViewportSize`, `setViewMode` and `tripHintAnchor`. Recentre when the inset changes.
- [ ] **Step 5: Move what the chat would cover.** Map messages become an overlay above the chat. Hunger help (`.at-map`), the tile hint, `.arena-camera-selector` and `--arena-hud-bottom` add `var(--canvas-bottom, 0px)`; the tournament never sets it. Move `.map-meta` below the button row, and the map-button hint below the map button.
- [ ] **Step 6: Run** the specs above plus `idle-chat.component.spec.ts`, `arena-scene.component.spec.ts`, `gambit-card-bar.component.spec.ts`, `tournament.component.spec.ts`; **expect pass.**
- [ ] **Step 7: Commit** `feat(play): canvas fills the centre, chat and selectors over it`.

### Task 5: 3D cameras frame the area above the chat

**Files:**
- Modify: `features/play/town-scene/{town-camera,town-runtime,town-scene.types,town-scene.component}.ts`, `features/play/arena/{arena-camera,arena-runtime,arena-scene.component}.ts`, `features/play/map-board.html`
- Test: `town-camera.spec.ts`, `arena-camera.spec.ts`, `arena-scene.component.spec.ts`, `town-scene.component.spec.ts`

**Interfaces:**
- Consumes: `MapBoard.bottomInset`.
- Produces: `bottomInset = input(0)` on `TownSceneComponent` and `ArenaSceneComponent`; `setBottomInset?(px: number): void` on both runtime handles; `TownCamera.setBottomInset(px: number): void`; `frameCells(cells, aspect, origin = 0, freeFraction = 1)`.

- [ ] **Step 1: Write the failing specs:**
  - `TownCamera(1000, 860)` with inset 198: `target` projects to pixel (500, 331) ± 0.5; `groundAt(500, 331)` is the target ± 0.01; both also hold after `resize(1200, 700)` (y = 251) and in close-up; with inset 0 the projection matrix equals today's;
  - `frameCells`: `freeFraction` 1 gives today's result; when the depth decides the distance, 0.5 doubles it; when the width decides, the distance does not change until depth takes over;
  - both components call the runtime's `setBottomInset` when it becomes ready and when the input changes.
- [ ] **Step 2: Run; expect failure.**
- [ ] **Step 3: Implement.** Lens shift: `camera.setViewOffset(w, h, 0, inset / 2, w, h)`, reapplied on resize and cleared at 0. Arena: `freeFraction = (h - inset) / h`; the stadium keeps its own `shiftLens` and ignores the inset.
- [ ] **Step 4: Run** those specs plus `town-runtime.spec.ts`, `stadium-camera.spec.ts`, `tournament-arena.spec.ts`; **expect pass. Step 5: Commit** `feat(play): cameras centre the scene above the chat`.

### Task 6: Stance while traveling, and the last mastery weapon

**Files:**
- Modify: `features/play/grind.component.{ts,html}`, `features/character/character-page.component.ts`
- Test: `features/play/grind-stance.spec.ts`, `features/character/mastery-weapon-memory.spec.ts` (create both)

**Interfaces:** Storage `localStorage['nanommo.mastery.weapon.<characterId>']` = weapon category id.

- [ ] **Step 1: Write the failing specs:**
  - with `travelIntent` set and `lastGrindStance: 'hunting'`, neither stance has `.active` or `aria-pressed="true"` and Traveling is active; when `travelIntent` becomes null, Hunting is active again;
  - while traveling, clicking Hunting (the saved stance) posts `/maps/stance` `{stance:'hunting'}` once; when not traveling, clicking the saved stance posts nothing, as today;
  - mastery: choosing `bow` and recreating the page selects `bow`; another character id does not see it; missing, unknown and unreadable values select the first weapon; a character that loads after the page still gets its saved weapon, unless the user has already picked one.
- [ ] **Step 2: Run; expect failure. Step 3: Implement. Step 4: Run** both plus `grind-gambit.spec.ts` and `mastery-progress.component.spec.ts`; **expect pass.**
- [ ] **Step 5: Commit** `fix(play): only Traveling shows while traveling; remember the mastery weapon`.

### Task 7: Check it in the real game, then docs

**Files:**
- Create: `openspec/changes/game-windows/{proposal,design,tasks}.md` and a spec delta (follow `openspec/changes/gambit-cards/`)
- Modify: `STATUS.md`, `ARCHITECTURE.md`, `ENGINEERING_NOTES.md`

- [ ] **Step 1: Start the local game** (`pnpm dev:local`). It needs Docker, which was down when this was written: if it still is, ask the user to start it. Without it, say plainly that steps 2 to 4 were not done.
- [ ] **Step 2: Run the item matrix** with Playwright as `p1@dev.test`, once with the bag over the canvas and once over each side panel it can hide: move, swap, split (menu and Ctrl+click), equip and unequip (drag, menu, double-click), sell, buy, store, withdraw, mail attachment, refinement, sort, discard, cancel discard; then the three drags into a closed bag. Repeat move, equip and list-for-sale on Character and Market. Record each result; fix and re-run any failure.
- [ ] **Step 3: Look** at town, arena and world map at 1920×1080 and 1366×768, in en and pt, plus the tournament. Check: own character above the chat, NPC click accuracy, zoom at the cursor, no bare edge under the arena floor, no overlap between selectors, name, gauges, buttons, cards and chat.
- [ ] **Step 4: Measure** median and 95th-percentile frame time in town and arena at 1920×1080, on `develop` and on this branch, with the real GPU. If the median rises above 16.7 ms where `develop` was below it, lower `MAX_PIXEL_RATIO` for the larger canvas and measure again.
- [ ] **Step 5: Full checks:** all frontend specs; `node apps/api/test/gathering-xp-and-travel-preview-contract.test.js` and `off-battle-resources-cooldowns.test.js` from the root, which read frontend sources; production build. Compare any failure with `develop` before calling it old.
- [ ] **Step 6: Docs.** STATUS (what changed, exact validation, nothing pushed or migrated); ARCHITECTURE (window layer, inset, siblings over the map); ENGINEERING_NOTES (no `transform` on windows; one inventory grid at a time). `pnpm exec openspec validate game-windows --strict` passes.
- [ ] **Step 7: Commit** `docs(game-windows): delivery 1`, then use superpowers:finishing-a-development-branch: merge into local `develop`, no push.
