# S3: Item illustrations (prompts, import script and tooltip slot), implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the user ready-to-paste prompts for 12 sheets of 4×4 item illustrations, and build one script that turns the generated sheets into per-item WebP files and a manifest. Every item tooltip gets a Ragnarok-style illustration box that falls back to the current icon until the art exists.

**Architecture:** An offline Node tool, `tools/item-illustrations/`, outside the pnpm workspace like `tools/npc-assets`, using `sharp`. It has two commands: `prompts` (deterministic sheet layout + `prompts.md`) and `import` (sheets → WebP + manifest + contact sheet). The frontend gets an `app-item-illustration` component that reads the manifest and is inserted at the top of every `.item-tooltip`.

**Tech Stack:** Node 20 ESM, sharp 0.33.5, Angular 18.

**Spec:** `docs/superpowers/specs/2026-12-11-cidades-vivas-ui-design.md` §11 (S3)

## Global Constraints

- **12 sheets, each a 4×4 grid, 2048×2048 px (512 px cells).** 187 items today, so the last sheet is partial. The layout is computed from `items.json`, so a new item lands in a new or partial sheet, or arrives by override.
- Fixed style text in every sheet prompt: detailed pixel art in the style of Ragnarok Online collection art and of `apps/frontend/assets/npcs/william.png`; one object per cell, centred; **transparent background, or flat `#ff00ff` if transparency isn't possible**; no text, no frame, no grid lines drawn; consistent top-left light.
- Output: `apps/frontend/assets/ui/items/illustrations/<itemId>.webp`, 256×256, quality 82. The manifest goes to `apps/frontend/assets/ui/items/illustrations/manifest.json`.
- Override: `tools/item-illustrations/source/override/<itemId>.png` replaces that item's cell.
- `tools/item-illustrations/source/` is gitignored. The generated WebP files and the manifest are committed (S4).
- The tooltip box is ~96 px, top-left, with the description beside it and stats below, as in `docs/superpowers/specs/assets/2026-12-11-cidades-vivas/ref-ragnarok-tooltip-*.png`. Images use `loading="lazy"` and are never preloaded.
- No illustration for an item: show `catalog.itemIcon(id, false)` in the same box.
- Shared working tree: stage files by path.

## Review Focus

- **Grid drift:** a generator puts a drawing across a cell border, or leaves a cell empty. The importer must assign blobs by nearest cell centre, report empty or duplicate cells, and never shift the following items. The test lives in Task 2.
- **Magenta halo** around a keyed background: the importer must remove `#ff00ff` within a tolerance and de-fringe edges, so no pink rim remains. The test lives in Task 2.
- **Two small blobs** in one cell (for example a potion and its cork drawn apart): blobs in the same cell are merged, not treated as two items. The test lives in Task 2.
- An **unknown or renamed** item id in an override: warn and skip, never crash. The test lives in Task 2.
- A tooltip for an item with a **refinement title** or a very long name: the illustration must not push the tooltip off screen. `TooltipPositionDirective` must still apply. Checked manually in Task 3.

---

### Task 1: Tool skeleton and the `prompts` command

**Files:**
- Create: `tools/item-illustrations/package.json` (`"type":"module"`, devDependency `sharp@0.33.5`, scripts `prompts`, `import`, `test`)
- Create: `tools/item-illustrations/lib/layout.mjs`
- Create: `tools/item-illustrations/prompts.mjs`
- Create: `tools/item-illustrations/README.md` (user steps: generate, drop files into `source/`, run `npm run import`)
- Create: `tools/item-illustrations/test/layout.test.mjs` (`node --test`)
- Modify: `.gitignore` (add `tools/item-illustrations/source/` and `tools/item-illustrations/node_modules`)
- Output, committed: `tools/item-illustrations/sheets.json`, `tools/item-illustrations/prompts.md`

**Interfaces:**
- Produces:

```js
// lib/layout.mjs
export const SHEET_PX = 2048, GRID = 4, CELL_PX = 512;
export function itemsInSheetOrder(itemsJson) // → [{id, name, description, category, group}] grouped: equipment by slot/weapon type, then consumables (potions, food), materials, monster parts; stable sort by group then id
export function layoutSheets(items) // → [{ sheet: 1..N, cells: [{ index: 0..15, row, col, itemId }] }]
export function sheetPrompt(sheet, itemsById) // → string (style block + numbered list "1. <name> — <short description>")
```

- [ ] **Step 1: Write the failing test.** `layoutSheets(itemsInSheetOrder(real items.json))` has `Math.ceil(n/16)` sheets, which is 12 for 187 items. Every item appears exactly once. Cell `index = row*4+col`. Running it twice gives deep-equal output. `sheetPrompt` contains "transparent", "#ff00ff", "4×4", "2048" and the numbered names in cell order.
- [ ] **Step 2:** `cd tools/item-illustrations && npm install && node --test`. Expected: FAIL.
- [ ] **Step 3:** Implement. `prompts.mjs` writes `sheets.json` and `prompts.md`. The markdown has one section per sheet with the full prompt in a fenced block, plus a cell map table, so the user can see which item goes where.
- [ ] **Step 4:** `node --test && node prompts.mjs`. Expected: PASS, and `prompts.md` has 12 sections.
- [ ] **Step 5: Commit**

```bash
git add tools/item-illustrations/package.json tools/item-illustrations/lib tools/item-illustrations/prompts.mjs tools/item-illustrations/README.md tools/item-illustrations/test tools/item-illustrations/sheets.json tools/item-illustrations/prompts.md .gitignore
git commit -m "tools(items): prompts das folhas de ilustração"
```

### Task 2: The `import` command

**Files:**
- Create: `tools/item-illustrations/lib/blobs.mjs`, `tools/item-illustrations/import.mjs`
- Create: `tools/item-illustrations/test/import.test.mjs` with synthetic fixtures built in the test using sharp: a 2048 sheet with coloured shapes, some offset across borders, one empty cell, one magenta background

**Interfaces:**
- Produces:

```js
// lib/blobs.mjs
export function keyOutMagenta(rgba, w, h, tolerance = 60) // mutates alpha; de-fringes 1px edge
export function findBlobs(alpha, w, h, minArea = 400) // → [{ minX, minY, maxX, maxY, cx, cy, area }]
export function assignToCells(blobs, grid = 4, cellPx = 512) // → Map<cellIndex, bbox> (merges blobs whose centre falls in the same cell; nearest-centre)
// import.mjs CLI: node import.mjs [--sheets source] [--out ../../apps/frontend/assets/ui/items/illustrations]
// writes <id>.webp (256x256, trimmed bbox + 8% margin, centred, contain), manifest.json { version, items: { [id]: "<id>.webp" } }, contact.png (grid with id captions), and prints a report: missing cells, empty cells, overrides used, unknown overrides
```

- [ ] **Step 1: Write the failing tests:**
  - Shapes offset by 40 px across a border are still assigned to their own cells.
  - An empty cell is reported in `report.empty`, and the following cells keep their items.
  - Two blobs in one cell merge into one bbox.
  - A magenta background leaves no pixel within tolerance of `#ff00ff` with alpha > 0.
  - An override `source/override/<id>.png` wins over the sheet cell.
  - An override with an unknown id lands in `report.unknownOverrides`, and the run still exits 0.
- [ ] **Step 2:** `node --test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Sheets are found by `source/sheet-NN.png`, matched to `sheets.json` by number. A missing sheet is reported, not fatal.
- [ ] **Step 4:** `node --test`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add tools/item-illustrations/lib/blobs.mjs tools/item-illustrations/import.mjs tools/item-illustrations/test/import.test.mjs
git commit -m "tools(items): importador das folhas de ilustração"
```

### Task 3: `app-item-illustration` in every item tooltip

**Files:**
- Create: `apps/frontend/src/app/shared/item-illustration.component.ts` (+ spec)
- Modify: `apps/frontend/src/app/core/catalog.service.ts` (`itemIllustration(id: string): string | null`, from the manifest fetched once at `/assets/ui/items/illustrations/manifest.json`; a missing manifest means `null` for all)
- Modify: every `.item-tooltip` site. Today these are `features/character/character-page.component.html` (1), `features/play/character-summary.html` (3), `features/play/combatant-portrait.component.ts` (1), `features/play/grind.component.html` (3), `features/play/grind-info.html` (1), `features/play/inventory-grid.html` (1), `features/play/market.component.html` (2) and `features/play/vendor-panel.html` (6, including the `craft-item-tooltip`). Re-run `grep -rn 'class="item-tooltip' apps/frontend/src` first. A tooltip that is not about one item, such as status or skill tooltips, is left alone.
- Modify: `apps/frontend/src/styles.css`. `.item-tooltip.has-illustration` is a grid: the box spans the top-left area, title and description sit to its right, everything else goes below at full width.
- Create: `apps/frontend/src/app/shared/item-illustration-sites.spec.ts` (source contract: every item tooltip site includes `<app-item-illustration`)

**Interfaces:**
- Consumes: `manifest.json` from Task 2. It may be absent: build a minimal committed one with `items: {}` so the fetch succeeds.
- Produces: `<app-item-illustration [itemId]="id" />`, 96×96, with a dark parchment background and a thin `#80613a` border. The `<img loading="lazy" decoding="async">` uses the illustration or else the icon. It sets `has-illustration` on the host's parent tooltip through a host class or wrapper (choose one and use it everywhere).

- [ ] **Step 1: Write the failing specs.**
  - The component with an id in the manifest renders `/assets/ui/items/illustrations/<id>.webp`.
  - With an id not in the manifest, it renders `catalog.itemIcon(id,false)`.
  - The image has `loading="lazy"`.
  - The sites spec reads each template file (`fetch` from the karma base, or `require` of `?raw` as other source-contract specs do; check an existing one first) and asserts the count of `<app-item-illustration` is at least the count of item tooltips.
- [ ] **Step 2:** `cd apps/frontend && npx ng test --include='**/item-illustration*.spec.ts' --watch=false`. Expected: FAIL.
- [ ] **Step 3:** Implement. Commit an empty `apps/frontend/assets/ui/items/illustrations/manifest.json` (`{"version":1,"items":{}}`).
- [ ] **Step 4:** Run the same command and `npx tsc -p tsconfig.spec.json --noEmit`. Expected: PASS.
- [ ] **Step 5:** Manual check. Hover items in the inventory, vendor, market, equipment and craft panels: the box shows the icon fallback. Also check that a long refined name, for example a `+12` weapon, doesn't overflow. Save prints to `debug-logs/cidades-vivas/s03/`.
- [ ] **Step 6:** Write the STATUS entry, and add to the README how to run S4. **Hand-off message to the user:** the path to `tools/item-illustrations/prompts.md` and the file names expected in `source/` (`sheet-01.png` … `sheet-12.png`).
- [ ] **Step 7: Commit**

```bash
git add apps/frontend/src/app/shared/item-illustration.component.ts apps/frontend/src/app/shared/item-illustration*.spec.ts apps/frontend/src/app/core/catalog.service.ts apps/frontend/src/styles.css apps/frontend/assets/ui/items/illustrations/manifest.json <each modified template> STATUS.md
git commit -m "ui(items): caixa de ilustração nas tooltips (com fallback no ícone)"
```
