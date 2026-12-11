// Redo sheets: items whose first illustration was rejected, drawn again on extra sheets (13+).
// The original cells stay in sheets.json with `replacedBy`, and the import skips them.
import { CELLS_PER_SHEET, GRID, SHEET_PX, STYLE_BLOCK } from './layout.mjs';

export const REDO_FIRST_SHEET = 13;

// Equipment with a 3D model (everything but accessories) is repainted from renders of the model.
export const EQUIPMENT_3D = 'equipment-3d';
// Hand-directed redo: the default prompt plus a per-item note.
export const DIRECTED = 'directed';

export const REDO_NOTES = {
  elixir: 'The simplest of the four elixirs: a round glass flask with two small golden loop handles and a cork, filled about one third with SOFT PINK liquid (one single pink colour: not red, not blue, not two colours), a few pale sparkles.',
  elixir_greater: 'Same round two-handled flask as the basic elixir, filled about half with SOFT PINK liquid (one single pink colour: not red, not blue, not two colours), a little more gold on the cork.',
  greater_elixir: 'Same round two-handled flask, filled about two thirds with brighter PINK liquid (one single pink colour) with small sparkles, golden bands on the cork.',
  mega_elixir: 'The most precious elixir: the same round two-handled flask, full of glowing PINK liquid (one single pink colour) with many sparkles, an ornate golden cork with a small crown.',
  super_tonic_sapupema_tea: 'A rustic carved WOODEN mug (no porcelain, no saucer, no flowers painted on it), full of deep green tea, with ONE big broad veined green sapupema leaf standing up out of the mug and a faint golden glow rising with the steam (this tea revives fallen allies). It must look clearly different from a dainty porcelain herbal-tea cup.',
};

export const REDO_DIRECTED_IDS = ['elixir', 'elixir_greater', 'greater_elixir', 'mega_elixir', 'super_tonic_sapupema_tea'];

const nn = (n) => String(n).padStart(2, '0');
export const referenceName = (sheetNo) => `reference/sheet-${nn(sheetNo)}-3d.jpg`;

function chunk(ids) {
  const out = [];
  for (let k = 0; k < ids.length; k += CELLS_PER_SHEET) out.push(ids.slice(k, k + CELLS_PER_SHEET));
  return out;
}
const cellsOf = (ids) => ids.map((itemId, index) => ({ index, row: Math.floor(index / GRID), col: index % GRID, itemId }));

/**
 * @param sheets  the original sheets (layoutSheets), mutated: replaced cells get `replacedBy`
 * @param itemsJson the root items.json
 * @returns the redo sheets, numbered from REDO_FIRST_SHEET
 */
export function addRedoSheets(sheets, itemsJson) {
  const all = Object.values(itemsJson).filter(Array.isArray).flat();
  const slotOf = Object.fromEntries(all.map((i) => [i.id, i.type === 'equipment' ? i.slot : null]));
  const order = sheets.flatMap((s) => s.cells.map((c) => c.itemId));
  const equipment = order.filter((id) => slotOf[id] && slotOf[id] !== 'accessory');
  const directed = REDO_DIRECTED_IDS.filter((id) => order.includes(id));

  const redo = [];
  let no = REDO_FIRST_SHEET;
  for (const ids of chunk(equipment)) {
    redo.push({ sheet: no, kind: EQUIPMENT_3D, reference: referenceName(no), cells: cellsOf(ids) });
    no++;
  }
  for (const ids of chunk(directed)) redo.push({ sheet: no++, kind: DIRECTED, cells: cellsOf(ids) });

  const by = new Map(redo.flatMap((s) => s.cells.map((c) => [c.itemId, s.sheet])));
  for (const s of sheets) for (const c of s.cells) if (by.has(c.itemId)) c.replacedBy = by.get(c.itemId);
  return redo;
}

function frame(styleLines, count) {
  const empty = CELLS_PER_SHEET - count;
  return empty > 0
    ? `\nOnly ${count} objects on this sheet: fill the first ${count} cells in order and leave the last ${empty} cells completely empty (background only).`
    : '';
}

export function redoPrompt(sheet, itemsById) {
  const base = STYLE_BLOCK.split('\n');
  const names = sheet.cells.map((c) => itemsById[c.itemId]?.name ?? c.itemId);
  if (sheet.kind === EQUIPMENT_3D) {
    const lines = [
      base[0],
      'TWO images are attached. The first one (ragnarok-weapons.jpeg) is the STYLE reference: painted digital illustration (NOT pixel art), classic 2D fantasy MMORPG item art, smooth hand-painted shading with soft gradients, glossy highlights, clean thin dark outline.',
      `The second one is a ${SHEET_PX}×${SHEET_PX} sheet with renders of our 3D game models of these objects, already placed in the same 4×4 grid. Repaint each model as a painted illustration in the style of the first image, in the same cell, at the same view angle.`,
      "Stay faithful to each model's design: same silhouette and proportions, same colours and materials, same ornaments, gems, straps and trims. Do not invent a different design and do not add parts the model does not have. Only add painted shading, highlights, fine surface detail and, for magical items, a subtle glow.",
      'Render notes: helmets and hats sit on a dark placeholder head: paint the headgear alone, with no head and no face. Armour and robes are worn by an invisible body: paint the clothing alone, with no person and no skin. Capes are seen from the back. Runes are smooth magic orbs in the game: keep them as glowing orbs of that colour.',
      'Exactly one object per cell, centred in its cell, filling about 70% of the cell, never crossing into a neighbouring cell. The light grey of the second image is not part of the drawing.',
      ...base.slice(3),
    ];
    const list = names.map((n, k) => `${k + 1}. ${n}`);
    return `${lines.join('\n')}${frame(lines, sheet.cells.length)}\n\nThe ${sheet.cells.length} objects, in cell order:\n${list.join('\n')}`;
  }
  const list = sheet.cells.map((c, k) => `${k + 1}. ${names[k]} — ${REDO_NOTES[c.itemId] ?? itemsById[c.itemId]?.description ?? ''}`);
  return `${STYLE_BLOCK}${frame(base, sheet.cells.length)}\n\nThe ${sheet.cells.length} objects, in cell order:\n${list.join('\n')}`;
}
