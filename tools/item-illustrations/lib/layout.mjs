// Deterministic sheet layout for the item illustration sheets (4×4 cells per 2048 px sheet).
export const SHEET_PX = 2048, GRID = 4, CELL_PX = 512;
export const CELLS_PER_SHEET = GRID * GRID;

const WEAPON_ORDER = ['sword', 'greatsword', 'dagger', 'bow', 'staff', 'rod'];
const OFFHAND_ORDER = ['shield', 'rune'];
const SLOT_ORDER = ['head', 'body', 'cape', 'shoes', 'accessory'];

const pad = (n) => String(n).padStart(2, '0');

function categoryOf(item) {
  if (item.type === 'equipment') return 'equipment';
  if (item.type === 'consumable' || item.type === 'food') return 'consumable';
  if (item.type === 'material') return 'material';
  if (item.type === 'monster_part') return 'monster_part';
  return item.type || 'other';
}

// Group key: sorting by it keeps similar objects together so each sheet stays coherent.
function groupOf(item) {
  const category = categoryOf(item);
  if (category === 'equipment') {
    if (item.slot === 'mainHand') {
      const w = WEAPON_ORDER.indexOf(item.weaponType);
      return `1-equipment-${pad(w < 0 ? 50 : w)}-mainHand-${item.weaponType || 'other'}`;
    }
    if (item.slot === 'offHand') {
      const w = OFFHAND_ORDER.indexOf(item.weaponType);
      return `1-equipment-${pad(10 + (w < 0 ? 9 : w))}-offHand-${item.weaponType || 'other'}`;
    }
    const s = SLOT_ORDER.indexOf(item.slot);
    return `1-equipment-${pad(20 + (s < 0 ? 9 : s))}-${item.slot || 'other'}`;
  }
  if (category === 'consumable') {
    if (item.type === 'food') return '2-consumable-3-food';
    if (item.id.startsWith('pot_')) return '2-consumable-1-potion';
    return '2-consumable-2-tonic';
  }
  if (category === 'material') return '3-material';
  if (category === 'monster_part') return '4-monster_part';
  return `5-${category}`;
}

function shortDescription(item) {
  const text = String(item.description || '').trim();
  const first = text.split(/(?<=\.)\s/)[0] || '';
  const clipped = first.length > 140 ? `${first.slice(0, 137).trimEnd()}...` : first;
  if (item.type === 'equipment') {
    const kind = item.weaponType || item.slot;
    return clipped ? `${kind}: ${clipped}` : kind;
  }
  return clipped;
}

export function itemsInSheetOrder(itemsJson) {
  const all = Object.values(itemsJson).filter(Array.isArray).flat();
  return all
    .map((item) => ({
      id: item.id,
      name: item.name,
      description: shortDescription(item),
      category: categoryOf(item),
      group: groupOf(item),
    }))
    .sort((a, b) => (a.group < b.group ? -1 : a.group > b.group ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function layoutSheets(items) {
  const sheets = [];
  items.forEach((item, k) => {
    const sheetNo = Math.floor(k / CELLS_PER_SHEET) + 1;
    const index = k % CELLS_PER_SHEET;
    if (!sheets[sheetNo - 1]) sheets[sheetNo - 1] = { sheet: sheetNo, cells: [] };
    sheets[sheetNo - 1].cells.push({ index, row: Math.floor(index / GRID), col: index % GRID, itemId: item.id });
  });
  return sheets;
}

export const STYLE_BLOCK = [
  `One square image, exactly ${SHEET_PX}×${SHEET_PX} px, laid out as an invisible 4×4 grid of ${CELL_PX}×${CELL_PX} px cells (16 cells, read left to right, top to bottom).`,
  'Style: painted digital illustration (NOT pixel art), matching the attached reference image (project/ragnarok-weapons.jpeg): classic 2D fantasy MMORPG item art, smooth hand-painted shading with soft gradients, glossy highlights and a gentle magical glow where it fits, clean thin dark outline, vivid but harmonious colours, slightly stylised proportions. Use the reference only for the rendering style; draw the objects described below, not the ones in the reference.',
  'Exactly one object per cell, centred in its cell, filling about 70% of the cell, never crossing into a neighbouring cell. Show the object alone, at a 3/4 view, as a collectible item card picture.',
  'Background: fully transparent. If transparency is not possible, use a flat solid #ff00ff (pure magenta) background everywhere, with no gradient, no shadow on the background and no magenta inside the objects.',
  'No text, no letters, no numbers, no labels, no frame, no border, no grid lines drawn, no cell dividers.',
  'Consistent lighting on every object: light comes from the top-left.',
].join('\n');

export function sheetPrompt(sheet, itemsById) {
  const lines = sheet.cells.map((c, k) => {
    const item = itemsById[c.itemId];
    const desc = item?.description ? ` — ${item.description}` : '';
    return `${k + 1}. ${item?.name ?? c.itemId}${desc}`;
  });
  const empty = CELLS_PER_SHEET - sheet.cells.length;
  const emptyNote = empty > 0
    ? `\nOnly ${sheet.cells.length} objects on this sheet: fill the first ${sheet.cells.length} cells in order and leave the last ${empty} cells completely empty (background only).`
    : '';
  return `${STYLE_BLOCK}${emptyNote}\n\nThe ${sheet.cells.length} objects, in cell order:\n${lines.join('\n')}`;
}
