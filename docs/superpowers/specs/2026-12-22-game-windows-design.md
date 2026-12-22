# Game windows and the bigger canvas — design

Date: 2026-12-22 · Status: approved by the user 2026-12-22 · Base: `develop` @ cdb50719 · Frontend only (no API change, no migration)

## Intent

Players say the game screen is small and that they want the game **always on screen**. So the canvas
(town, arena, world map) takes the whole centre, and what used to take room or replace the page becomes
**windows** over it, opened by a key or a round button. The left and right side panels are part of the game's
identity: they stay, always.

Success: on Play the scene fills everything between the side panels; a player opens the bag, moves gear, sells,
stores and chats without the scene ever leaving; adding another window later is a small job.

## Deliveries

1. **Delivery 1:** bigger canvas, chat and selectors over it, buttons at the top right, the window layer, the
   inventory window, and two small fixes (stance while traveling, last mastery weapon).
2. **Delivery 2:** Attributes + Stats, Mastery, Professions, Quests and Emblems become windows; the Character
   page becomes Gambits. Starts after the user has tried delivery 1 in game.
3. **Later, only noted here:** Market, then possibly Gambits, as windows (last section).

Each delivery gets its own plan and is merged into local `develop`, never pushed.

## Goals and non-goals

- Every item drag, drop, double-click, Ctrl+click and action menu behaves **exactly as today**.
- Non-goals: mobile (discontinued for now; below 900 px it only must not break), resizable windows, changes to
  the side panels, changes to game rules, a Market rework.
- Failure even if it works: an item destroyed by a drop on chat, selectors or a window; a window lost off
  screen; a hotkey firing while someone types; the player's character hidden behind the chat; a slower scene.

## Approaches

- **A. Our own window layer in the play shell (chosen by the user).** One layer owns open/close, dragging by the
  title, front order and remembered position; each window gives a title, key, icon and content. Cost: we write
  and test the dragging and ordering.
- **B. Angular CDK overlays/dialogs.** Less code at first, but CDK dragging moves an element with `transform`,
  which traps the bag's `position: fixed` split/discard dialogs inside it; closing destroys the drop list; and
  bringing a window to the front needs DOM reordering.
- **C. A floating inventory in the Play page only.** Fastest, but delivery 2 would redo it.

## Delivery 1

### 1. Layout

```
| side  | Sierra Village                       (bag) ( MAP ) | side  |
| panel | [Default Gambit v]          activity / Players: 12 | panel |
|       | (hunt)(gather)  (travel)                           |       |
|       |                     scene                          |       |
|       | [gambit cards]                                     |       |
|       | (camera)                                           |       |
|       | GLOBAL CHAT ...                                    |       |
```

- The inventory column goes away; the map board fills the whole centre zone.
- Selectors and chat are **siblings laid over `.grind-map`**, not children of the map viewport. The viewport
  pans, zooms and clicks on pointer events, and `.grind-map` is the "ground" where a dropped item asks to be
  destroyed (`InventoryGrid.groundAtPoint`). As siblings, scrolling chat never zooms the map and a drop on them
  is never a discard. Empty space in the overlay lets the pointer through to the scene.
- **Selectors:** top left under the map name, today's sizes and behaviour, no panel behind them. The select keeps
  its dark field and the icons get a small shadow or dark disc, so both read over snow, grass and fog.
- **Chat:** `app-idle-chat` with the tournament's `arena-chat` look and height (198 px), across the full canvas
  width: only text at rest, backdrop on hover or focus. Move those rules to a neutral name only if useful.
- **Top right:** map/town/arena button (80 px, unchanged look) in the corner; the bag to its left at 40 px, same
  circular style, tooltip "Inventory (B)". Later buttons extend to the left. Activity gauge and "Players in map"
  move below the row.
- **Above the chat:** gambit cards, camera picker, hunger help. The arena already has `--arena-hud-*` variables
  for this. The first-trip hint that points at the map button follows it to the top right.
- **Framing:** what the player follows is centred in the area above the chat, not in the whole canvas, in all
  three views: arena, town and world map. Both 3D cameras can shift the lens (`setViewOffset`; the arena already
  does so for the stadium). Clicking NPCs and players, zoom at the cursor and name plates must stay aligned.
  The world map can scroll far enough for its southern maps to clear the chat.
- **Map messages** (`map-error`, `map-feedback`) stay visible and are not covered by the chat.
- **Performance:** the canvas roughly doubles in pixels on the user's screen. Measure frame time before and after
  in town and arena; if it drops noticeably, cap the render resolution before removing any visual.

### 2. The window layer

- It lives in `PlayComponent`, above centre and side panels, so it survives page changes under `/play`.
- **Registry:** one entry per window: id, title (en/pt), key, icon, default position, content (loaded on demand),
  whether it stays mounted when closed, and the pages where it is available. A new window is a new entry plus its
  content component; the layer never names a specific window.
- **Behaviour:** drag by the title bar; × and the key close it; several can be open; clicking one brings it to
  the front. Opened, closed or moved, a window does not block the game behind it.
- **Position** is set with `left`/`top`, never `transform`, `filter`, `backdrop-filter` or `contain`, on the
  window or its ancestors, because the content holds `position: fixed` dialogs.
- **On screen:** windows can go anywhere, including over the side panels. The title bar always stays reachable;
  positions are clamped again when the browser is resized.
- **Remembered** per browser: position and open/closed, in `localStorage`, tolerating unavailable or bad data.
- **Keys** do nothing while typing (input, textarea, select, contenteditable), with Ctrl/Alt/Meta, on key repeat,
  during an item drag, or while a blocking dialog is open. Esc keeps its current uses and does **not** close
  windows, so it never closes a menu and a window together.
- **Order:** windows sit above the page and below blocking dialogs, item menus, drag previews, tooltips and
  notices. Split and discard dialogs must cover *all* windows, so render them outside the window's own layer.

### 3. Inventory window

- Uses the current `InventoryGrid`; no second implementation. Five columns, about 260 px wide, with ten rows
  visible when the screen allows and scrolling when it does not (capacity can exceed 50).
- **Stays mounted while closed**, hidden with `visibility: hidden` so its grid keeps a real position. CDK emits
  the drag-start event before it measures the connected lists, and it ignores a list that is not the topmost
  element under the pointer; together these make the next rule possible.
- **Opens by itself** when a drag starts from an equipment slot, vendor stock or storage, since those need the
  grid as a target. It stays open afterwards. Prove this rule in a browser first; if it does not hold, stop and
  bring the user an alternative.
- A drop on the window outside a slot does nothing: no discard, no move. Where the window covers a side panel,
  the window receives the drop, not what is behind it.
- Available only on `/play/grind` in this delivery. Market and Character still embed their own grid with the same
  `inventory-drop-list` id, and two of them at once would break drops, so it is unmounted there.
- Starts open at the right of the canvas the first time; afterwards it follows the remembered state.
- Hunger help's "Open inventory" opens this window instead of going to the Character page.

### 4. Two fixes

- **Stance:** while a `travelIntent` exists, only Traveling looks selected; Hunting and Gathering do not. The
  saved stance is untouched and shows again when the trip ends. Announce the same state to screen readers.
- **Clicking a stance while traveling (user's decision):** clicking either Hunting or Gathering cancels the trip and
  starts that stance. Today only the *other* stance does; the saved one does nothing. The solo server path already
  handles both. In a party it does not: `PartyService.setStance` only saves the stance and the trip goes on, for
  either button, as today. Changing that is a server change and is not in this delivery.
- **Mastery:** remember the last selected weapon per character in `localStorage`. Missing or unknown values fall
  back to the first weapon, as today. This is made on the current Mastery tab and carried into its window.

## Delivery 2

Status: delivery 1 and its feedback round were tried and approved by the user on 2026-12-22, so this can start.
Code state, traps and open points: `docs/superpowers/plans/2026-12-22-game-windows-delivery-2-handoff.md`.

- Windows: Attributes + Stats (**C**), Mastery (**S**), Professions (**P**), Quests (**Q**), Emblems (**E**),
  each with a 40 px button in the top-right row. The buttons exist only on Play; the keys work on every `/play`
  page where the window is available.
- Split `CharacterPageComponent` into five content components, each with its own loading, saving and error state.
  Today they share `saving` and `error`, so an error in one would show in all.
- Unsaved attribute points and mastery ranks survive closing and reopening the window, and are lost on reload.
- Opening a window loads the data its tab loads today; quests and professions refresh on every open.
- Notification dots move from the tabs to the matching button. The Gambits dot goes to the top navigation.
- The Character page becomes **Gambits** (`/play/gambits`), and the top tab is renamed. `/play/character` keeps
  working: no tab or `gambits` leads to Gambits; any other tab goes to Play and opens that window.
- With the Character grid gone, the inventory window is available on every `/play` page except Market.

## Noted for later

- **Market:** drop its embedded grid and use the inventory window, keeping `market-sell-drop` connected to it.
  Then no page has a second grid and the exception ends. Market is wide, so it needs its own layout design. Links
  with `?seller=` from town shops must open it.
- **Gambits:** the last page that takes the scene away. It is large; design it separately.
- While any page still replaces Play, its 3D scene is rebuilt on return. If that annoys players before those
  reworks, consider keeping Play mounted.

## Testing

- Specs: keys (typing, modifiers, repeat, dialog open), clamping and remembered state, front order, stance while
  traveling, mastery memory, nothing discarded from chat, selectors or window.
- A real browser run of the full item matrix, with the window over the canvas **and** over each side panel: move,
  swap, split, equip and unequip, sell, buy, store, withdraw, mail attachment, refinement, discard; every menu
  action; double-click; the three drags into a closed bag. Also Market and Character, which must be unchanged.
- Look at town, arena and map at 1920×1080 and at 1366×768, in en and pt.
- Existing specs that check today's layout are updated only where this design changes it.
- Docs: `STATUS.md`, `ARCHITECTURE.md` (window layer), `ENGINEERING_NOTES.md` (no `transform` on windows; one
  inventory grid at a time), and an OpenSpec change per delivery.

## Left to the builder

File layout, icon art, exact spacing and shadows, how the dialogs are moved out of the window, how the camera
shift is eased when the view changes.

## Feedback round after delivery 1 (approved by the user 2026-12-22)

- **World map:** clouds on all four sides of the art, and room to drag past its edges, so any place (Caelum sits in
  the corner) can be brought clear of the selectors, the buttons and the chat. No black band.
- **Selectors:** the gambit select is 200 px wide and its caption goes away. The stances become solid round
  medallions, like the bag and map buttons, with their name below, light icons and never dimmed; the chosen one is
  gold. Rejected: one bar with three segments (wider, and unlike the other buttons).
- **Travel** is not a stance: it stands apart behind a line, glows blue on a trip, and a click on it opens the world
  map. Its tooltip begins with "Click on a region on the map to travel to it."
- **Chat:** ▼/▲ to the left of its title. Closed, the title, the count of new messages and the message field stay,
  and the scene is centred again in the larger area. Writing opens it; Enter anywhere goes to the field, Esc leaves
  it. Other keys do not, since letters are window keys. Remembered per browser. Not in the tournament.
