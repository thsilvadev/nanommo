# Item illustrations

Offline pipeline for the Ragnarok-style picture shown at the top of every item tooltip.
Not part of the pnpm workspace (like `tools/npc-assets`). Needs Node 20+.

```bash
cd tools/item-illustrations
npm install
npm test          # layout + importer tests (synthetic sheets)
npm run prompts   # rewrites sheets.json + prompts.md from items.json
npm run import    # source/sheet-NN.png -> apps/frontend/assets/ui/items/illustrations/
```

## Redo pass (sheets 13+)

The first pass (sheets 01-12) is done. Rejected items are redrawn on extra sheets defined in
`lib/redo.mjs`: equipment with a 3D model is repainted from renders of the model
(`reference/sheet-NN-3d.jpg`, made by `tools/character-assets/preview/render-equipment-refs.mjs`),
and a few items get a hand-written note. Their first-pass cells carry `replacedBy` in `sheets.json`;
the import skips such a cell once its redo sheet exists, so the redo drawing replaces the old one.
`prompts.md` lists only the redo sheets.

Sheets whose "transparent" background is a faint veil (alpha 1-127 over much of the sheet) are
detected and cleared before finding the drawings (`looksHazy` / `clearHaze` in `lib/blobs.mjs`).

## Steps for the user

1. Open `prompts.md`. Each of the 12 sections is one sheet: a 2048×2048 image with a 4×4 grid
   of 16 items. Attach `project/ragnarok-weapons.jpeg` (painted-illustration style, not pixel art) as the style reference and paste
   the prompt into the image tool.
2. Save each result as `tools/item-illustrations/source/sheet-01.png` … `sheet-12.png`
   (the number is the sheet number in `prompts.md`). Transparent background, or a flat `#ff00ff`
   background: both work.
3. Run `npm run import`. It writes `<itemId>.webp` (256×256) and `manifest.json` into
   `apps/frontend/assets/ui/items/illustrations/`, a review sheet `tools/item-illustrations/contact.png`
   (with the id under every picture), and prints a report.
4. Look at `contact.png`. To redo one picture, generate it alone and save it as
   `source/override/<itemId>.png`, then run `npm run import` again.

`source/` is gitignored. The WebP files and `manifest.json` are committed; `contact.png` is
for review only (do not commit it).

## How the importer works

- On a magenta sheet (most of the border is `#ff00ff`), the key is removed (tolerance 60), along
  with darker-magenta drop shadows touching it; the anti-aliased rim is peeled for up to 3 px and
  the last edge is despilled, so no pink rim stays. Magenta inside an object within tolerance of
  the key is also removed, so keep the prompt's "no magenta inside the objects".
- Drawings are found as connected alpha regions. The grid is only a guide: each region goes to
  the cell whose centre is nearest to its own centre, regions in the same cell are merged (a
  potion and its cork drawn apart are one item), and specks under 400 px (scaled to the cell
  size) are ignored. An empty cell never shifts the following items. Non-square sheets work:
  each axis has its own cell size.
- Report fields: `missingSheets` (no `sheet-NN.png`), `opaqueBackground` (sheet neither
  transparent nor magenta: regenerate it), `empty` (cells with no drawing), `oversized` (a region
  larger than 1.1 cell, from a leftover background or two drawings touching: not written, redo
  by override), `merged` (cells built from several pieces: check them on `contact.png`), `extra`
  (drawings in cells past the end of the sheet's list), `overridesUsed`, `unknownOverrides`
  (override file whose id is not in `sheets.json`: warned and skipped), `written`.
- `sheets.json` is the contract between the prompts and the import. Do not run `npm run prompts`
  again between generating the sheets and importing them: a new item in `items.json` shifts every
  following cell. New items added later go in by override.
- Run with `--sheets <dir>` / `--out <dir>` to change folders.

## S4 (next session)

Once the 12 sheets are in `source/`: `npm install && npm test && npm run import`, review
`contact.png` with the user, redo rejects through `source/override/`, check
`du -sh apps/frontend/assets/ui/items/illustrations` stays ≤ 5 MB, and commit the WebP files
plus `manifest.json`.
