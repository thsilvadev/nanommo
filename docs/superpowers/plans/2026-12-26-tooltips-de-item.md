# Tooltips de item Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** One readable item card everywhere, the essence's card beside the gear's, plus the quest panel, camera button and essence outline adjustments.

**Architecture:** `core/item-tooltip-lines.ts` turns an item into flagged lines (pure); `CatalogService.itemTooltipLines` feeds it; `shared/item-tooltip.component.ts` groups the lines into cards. `TooltipPositionDirective` keeps cloning one element, so gear + essence cards are placed as one block.

**Tech Stack:** Angular 18 signals, Karma/Jasmine, sharp + Chromium for icons.

**Spec:** `docs/superpowers/specs/2026-12-26-tooltips-de-item-design.md`

## Global Constraints

- pt-BR text is whole spoken sentences, one key each. Item and skill names stay in English.
- Edit root catalogues only, then `node scripts/sync-frontend-data.js`.
- No push, deploy or migration.

## Review Focus

- Cursor at the right edge, two cards: both open to the left, gear card next to the cursor, nothing off screen.
- Viewport too narrow for two cards side by side: stacked, scrollable, inside the viewport.
- Two-handed weapon with two essences: one gear card, both essence cards, still inside the viewport.
- Unknown essence id or missing skill in the catalogue: the card renders without it, no raw id.
- Items sold or mailed show no comparison noise and no raw `snake_case` key in either language.

### Task 1: Lines
**Files:** Create `core/item-tooltip-lines.ts` (+ spec); delete `core/craft-item-tooltip.ts`; modify `core/essence-text.ts`, `core/catalog.service.ts`; `apps/api/test/craft-item-tooltip-copy.test.js`; `items.json` (`showDescription`), `skill_trees.json` (Enraged Strike text without the once-per-fight phrase).
**Produces:** `ItemLine { label; value; short?; meta?; requirement?; warning?; effect?; note?; essenceId?; good?; bad?; ... }`, `itemLines(item, context): ItemLine[]`, `essenceEffects(essence, pt): {text, good?}[]`.
- [ ] Tests: ring has no description and no English in pt-BR; bread, potions, tonics, Fairy (0 SP); materials say their professions; essence with and without skill; every catalogue item in both languages has no `snake_case` or JSON.
- [ ] Implement, run, commit.

### Task 2: Card and its sites
**Files:** Create `shared/item-tooltip.component.ts` (+ spec), `shared/metric-icon.component.ts`; modify `skill-tooltip.component.ts`, `styles.css`, and every template with an item tooltip.
**Produces:** `<app-item-tooltip class="item-tooltip" [itemId] [instanceData] [slot] [ownWorn] [crafting] [wearer] [lines]>`.
- [ ] Tests: groups and order; skill block with `Nv. 1` and four icons; gear with an essence renders two cards; sites contract uses the component.
- [ ] Implement, run, commit.

### Task 3: Placement of two cards
**Files:** Modify `tooltip-position.directive.ts` (+ spec).
- [ ] Tests: the first three Review Focus lines.
- [ ] Implement: classes `tip-left` (cards reversed), `tip-above` (bottom aligned), `tip-stack` when neither side fits. Commit.

### Task 4: Quest panel and camera button
**Files:** Modify `quest-tracker.component.ts`, `arena-camera-selector.component.ts` (+ specs).
- [ ] Tests: folded has a transparent background, open does not; no border, radius or shadow; bold head; bordered +/–; gap to `.map-buttons` 0–8 px in tall and low windows; camera button has no text and keeps its title.
- [ ] Implement, commit.

### Task 5: Essence outline
**Files:** Modify `tools/item-illustrations/essences/page.js`; regenerate 29 icons.
- [ ] Compare before and after at inventory size, commit.

### Task 6: Check
- [ ] Full frontend suite against the baseline, API contract test, production build, screenshots of real items; STATUS.md; commit.
