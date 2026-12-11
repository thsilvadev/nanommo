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

## Steps for the user

1. Open `prompts.md`. Each of the 12 sections is one sheet: a 2048×2048 image with a 4×4 grid
   of 16 items. Attach `apps/frontend/assets/npcs/william.png` as the style reference and paste
   the prompt into the image tool.
2. Save each result as `tools/item-illustrations/source/sheet-01.png` … `sheet-12.png`
   (the number is the sheet number in `prompts.md`). Transparent background, or a flat `#ff00ff`
   background: both work.
3. Run `npm run import`. It writes `<itemId>.webp` (256×256), `manifest.json` and a review
   sheet `contact.png` (with the id under every picture) into
   `apps/frontend/assets/ui/items/illustrations/`, and prints a report.
4. Look at `contact.png`. To redo one picture, generate it alone and save it as
   `source/override/<itemId>.png`, then run `npm run import` again.

`source/` is gitignored. The WebP files and `manifest.json` are committed; `contact.png` is
for review only (do not commit it).

## How the importer works

- The magenta key (`#ff00ff`, tolerance 60) is removed and the 1 px edge around the object is
  de-fringed, so no pink rim stays.
- Drawings are found as connected alpha regions. The grid is only a guide: each region goes to
  the cell whose centre is nearest to its own centre, regions in the same cell are merged (a
  potion and its cork drawn apart are one item), and specks under 400 px are ignored. An empty
  cell never shifts the following items.
- Report fields: `missingSheets` (no `sheet-NN.png`), `empty` (cells with no drawing),
  `overridesUsed`, `unknownOverrides` (override file whose id is not in `sheets.json`: warned
  and skipped), `written`.
- Run with `--sheets <dir>` / `--out <dir>` to change folders.

## S4 (next session)

Once the 12 sheets are in `source/`: `npm install && npm test && npm run import`, review
`contact.png` with the user, redo rejects through `source/override/`, check
`du -sh apps/frontend/assets/ui/items/illustrations` stays ≤ 5 MB, and commit the WebP files
plus `manifest.json`.
