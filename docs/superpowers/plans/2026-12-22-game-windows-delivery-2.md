# Game Windows, Delivery 2: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, inline in one session (user's rule: no subagents).

**Goal:** Attributes + Stats (C), Mastery (S), Professions (P), Quests (Q) and Emblems (E) become windows; the Character page becomes Gambits.

**Architecture:** five standalone content components in `features/character/`, registered in `game-window-defs.ts`. What must outlive a closed window (drafts, mastery rows, dots) lives in one root store, `core/progression.store.ts`. `/play/character` is a guard that redirects.

**Spec:** `docs/superpowers/specs/2026-12-22-game-windows-design.md`, "Delivery 2"; `2026-12-22-game-windows-delivery-2-handoff.md`.

## Decisions of the user (2026-12-22)

- Buttons: **option C**, a column under the map button. The icons are approved. The activity gauge, "Players in map" and the first-trip hint sit left of the map button; the bag opens left of the column.
- The stances must not look like the window buttons: another resting colour. Chosen stays gold, a trip stays blue.
- "destination accepted. waiting for…" becomes "Trying to flee the battle and continue your journey…", with normal capitals (the CSS forced lower case).
- The user is away and waived the plan review: decide, merge into local `develop`, report what is left.

## Global constraints

- No push, deploy or migration; no API change. Stage explicit files. Component styles stay under 6.14 kB; `styles` are literals.
- No `transform`, `filter`, `backdrop-filter`, `contain`, `will-change` on a window or its ancestors.
- Portuguese: whole spoken sentences, one key each. Side panels and every item drag unchanged.

## Review focus

1. A draft made as one character never shows for another → Task 1.
2. Mastery ranks raised elsewhere while a draft waits: the draft never lowers a saved rank → Task 1.
3. Low browser windows (1366×768 minus browser bars): the column must not run under the chat → Task 5.
4. Two failing windows: an error in one does not appear in another → Tasks 2 and 3.
5. Old links with unknown tabs, and the level-up push, open something sensible → Task 4.

## Tasks

### Task 1: `core/progression.store.ts`
**Test:** `core/progression.store.spec.ts`
**Produces:** `ProgressionStore` (root): `masteryRows: Signal<Record<string, MasteryRow>>`, `attributeDraft` and `masteryDraft` (writable signals), `ranks(category): Record<string, number>` (max of saved and draft), `masteryPoints(category): number`, `hasGambitDiscoveries`, `notices: Signal<Partial<Record<GameWindowId, boolean>>>`, `loadMastery(): Promise<void>`, `applyMasteryRow(row)`.
- [ ] Tests: dots for unspent attribute points and mastery points; drafts and rows cleared when the character id changes, kept on a new snapshot of the same one; `ranks` never below saved; an older response never replaces a newer one; a failed read keeps the rows; after a battle it reads at once with the Mastery window open, at most once a minute with it closed.
- [ ] Fail → implement → pass → commit.

### Task 2: Attributes, Mastery and Emblems windows
**Files:** `features/character/{attributes,mastery,emblems}-window.component.ts`. Move `elemental-resistances`, `mastery-progress`, `mastery-weapon-memory` specs to them.
- [ ] Tests: a draft survives destroy and recreate; Apply sends it and clears it; a failed Apply keeps it and shows the error in that window only; the weapon memory specs as they are.
- [ ] The attribute explanations use `TooltipPositionDirective` (the CSS one would be cut by the window).

### Task 3: Professions and Quests windows
**Files:** `features/character/{professions,quests}-window.component.ts`.
- [ ] Tests: both read on every open, and again (debounced) when the character's `stateVersion` changes; Turn in and Abandon; Portuguese names.

### Task 4: Registry, routes, navigation
**Files:** `game-window-defs.ts`, `window-geometry.ts`, `app.routes.ts`, `features/character/character-link.guard.ts`, `play.component.{ts,html}`, `public/sw.js`, `styles.css`; delete `character-page.component.*`.
- [ ] Tests: ids, keys and widths; every window on every `/play` page, the bag not on Market; first positions all differ and fit 1366×768; the guard's targets (none, `gambits`, unknown → `/play/gambits`; `character|mastery|professions|quests|emblems` → `/play/grind` and open).
- [ ] The top tab reads "Gambits", with the discoveries dot only.

### Task 5: The column of buttons, stances, message
**Files:** `map-board.{html,css}`, `window-button.component.ts`, `first-trip-hint.component.ts`, `grind.component.css`, `locale.service.ts`.
- [ ] Tests: 40 px buttons under the 80 px one, in the registry's order, each centred; the dot; the stance colour differs from the window buttons; the new message, not lower-cased.
- [ ] On low screens the column becomes two.

### Task 6: Verification and delivery
- [ ] Named specs, the whole suite against the known failures, `tsc -p tsconfig.spec.json --noEmit`, production build, contract tests that read moved files.
- [ ] The real game at 1366×768 and 1920×1080, en and pt: every window, the bag on other pages with its drags, both old links.
- [ ] STATUS, ARCHITECTURE, ENGINEERING_NOTES, OpenSpec change; merge into local `develop`.
