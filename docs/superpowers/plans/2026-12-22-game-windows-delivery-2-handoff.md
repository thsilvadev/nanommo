# Game windows, delivery 2: handoff

For the session that builds delivery 2. The design is approved: `docs/superpowers/specs/2026-12-22-game-windows-design.md`,
sections "Delivery 2" and "Feedback round". This file has what the design does not: the state of the code, the traps, the
open points and the tools. There is **no implementation plan yet**; writing it is the first step.

## State (2026-12-22)

- Delivery 1 and its feedback round are in local `develop` (`0733a8fb`), not pushed. The user has seen both and
  approved them.
- Work in `.claude/worktrees/game-windows-2`, branch `feat/game-windows-2`. Dependencies are installed, `shared` and
  `api` are built.

## What to build, in one table

| Window | Key | Comes from (tab of `/play/character`) | Loads on open |
|---|---|---|---|
| Attributes + Stats | C | `character` (without its inventory grid) | nothing: `CharacterStore` |
| Mastery | S | `mastery` | `/characters/weapon-proficiency`, also after each battle |
| Professions | P | `professions` | `/town/npcs/uncle_phillip/cooking` |
| Quests | Q | `quests` | `/quests` |
| Emblems | E | `emblems` | nothing |

`gambits` stays a page: `/play/gambits`, and the top tab "Character" becomes "Gambits".

## Where things are (under `apps/frontend/src/app`)

- `core/game-windows.store.ts`: open/closed, position, front order; `GameWindowId` and `GameWindowDef`.
- `features/play/windows/`: `game-window-defs.ts` (the registry), `window-layer.component.ts` (drawing, dragging, keys),
  `window-button.component.ts`, `inventory-window.component.ts` (example of a content component).
- `features/play/map-board.html`: `.map-buttons` draws one button per available window, so new entries appear there.
- `features/character/character-page.component.{ts,html,css}`: 140 long lines with all six tabs. It also holds
  equipment drag methods and `slots` that the template no longer seems to use; check before carrying them over.
- `features/play/play.component.{ts,html}`: `goCharacter()`, `openUnavailableGambits()` and the dot on the top tab, all
  pointing at `/play/character`.
- `app.routes.ts`: `character` and `gambits` both load `CharacterPageComponent`.
- Global rules for `.sheet-tabs` and `.character-page` sit in `apps/frontend/src/styles.css` (about lines 840 to 849).

## Traps

- **Content is destroyed on close.** Without `keepMounted`, the layer removes a closed window, and with it `pending`
  (attributes) and `pendingMastery`. The design wants those drafts to survive closing. Keep them in a root store;
  `keepMounted` would instead load every window at startup. Drafts must be dropped when the character changes.
- **Shared `saving` and `error`:** one pair serves all tabs today. Each window needs its own.
- **Dots need data before the window opens.** Mastery dots come from `masteryRows`, which `PlayComponent` loads once and
  the Character page reloads after battles. Move that to one place, or the dot goes stale. The Gambits dot goes to the
  top tab.
- **One inventory grid at a time.** The Character page embeds one today, which is why the bag exists only on
  `/play/grind`. Remove that grid and widen `availableOn` in the same change. Market keeps its own.
- **Buttons exist only on Play, keys on every `/play` page** where the window is available. `store.available()` drives
  both today.
- **Unusual paths:** `/tournament` is outside `/play` and has no window layer. `/play/character` without `?tab=`
  shows an empty page today; the design sends it to Gambits.
- **Never** put `transform`, `filter`, `backdrop-filter`, `contain` or `will-change` on a window or its ancestors.
- **CSS budget:** 6.14 kB per component style file fails the production build. `map-board.css` (5.73) and
  `idle-chat.component.css` (5.41) are nearly full. Give `styles` a literal: Karma silently drops a constant.
- **Tooltips:** mastery, attributes and professions use `TooltipPositionDirective`, whose tooltip floats at body level.
  Check that it shows above a window.
- **Specs tied to the page:** `mastery-progress.component.spec.ts`, `elemental-resistances.spec.ts` and
  `mastery-weapon-memory.spec.ts` build `CharacterPageComponent`; `item-illustration-sites.spec.ts` reads its HTML;
  `apps/api/test/gathering-xp-and-travel-preview-contract.test.js` reads its source. They follow the code to its new home.

## Open points (settle in the plan; ask the user only about the first)

1. **Six buttons do not fit well at 1366×768.** The row would be about 390 px of a 660 px canvas and meets the map name
   ("Green Grounds 0" already ends at 250 px). Options: a second row, a column under the map button, or smaller buttons.
   Show the user a mock of the top-right corner before building it. They care about this row's look.
2. Default place and size of each window, so that several opened for the first time do not stack exactly. Mastery is
   the widest (tree plus weapon list).
3. Icon art: match `bag.svg` and the light strokes of `stance-*.svg`. The user wants icons readable at all times.
4. Where old links go: `/play/character?tab=X` opens Play plus that window.

## The user's standing rules

- The left and right side panels always stay. Every item drag, drop and menu behaves exactly as today.
- No blurred black discs behind icons. Portuguese text must sound spoken, one whole sentence per key.
- When a change picks new player-facing behaviour, offer options first.
- Never push, deploy, or run migrations. Deliver by merging into local `develop`. Stage explicit files only: other
  sessions share the main checkout. No subagents unless the user asks.
- Scripts log in only as `p1` to `p4@dev.test` (password `dev12345`), never as `gm@dev.test`.

## Tools: `.superpowers/tools/` in the worktree

Git-ignored, and lost with the worktree. Run from the worktree root.

- `t.sh <file.spec.ts>…`: those specs in headless Chromium with software WebGL. `t.sh '*.spec.ts'` runs everything
  (about 4 minutes; one browser only, several at once have exhausted the memory).
- `up.sh` / `down.sh`: local database, this worktree's API on :3000 and the last built frontend on :4200.
- `build.sh`: rebuilds that frontend, pointed at the local API. Then reload the page.
- `lib.js`: `open('p1', [1366,768], {localStorage})` returns `{b, p, api}`: a logged-in Playwright page in the real game.
  `look.js` is an example and saves screenshots beside itself.

The game shows a loading screen for several seconds after `.grind-controls` exists; window keys are off until it ends.

## Known failures (not yours)

The whole frontend suite ends at 1511 tests with 13 failures: combat intent responses (1), GM world map teleport clicks
(2), party resource notification reconciliation (5), Vendor trade layout "aligns the trade grids" (1), world map
destination-route reconciliation (4). Sometimes also TownRuntime "the monkey is clickable".

Left from delivery 1: B with the gambit select focused does nothing; the settings menu opens behind a window; the discard outline is
hidden by the 3D canvas; a lowered 3D resolution stays until reload.

## Before calling it done

Named specs, the whole suite against the list above, `tsc -p tsconfig.spec.json --noEmit`, a **production** build (CSS
budget), the item matrix from the design with the bag on the pages where it is new, a look at 1920×1080 and 1366×768 in
en and pt, then `STATUS.md`, `ARCHITECTURE.md`, `ENGINEERING_NOTES.md` and a new OpenSpec change for this delivery.
