import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SHEET_PX, GRID, CELL_PX, itemsInSheetOrder, layoutSheets, sheetPrompt } from '../lib/layout.mjs';

const itemsJson = JSON.parse(readFileSync(fileURLToPath(new URL('../../../items.json', import.meta.url)), 'utf8'));
const allIds = Object.values(itemsJson).flat().map((i) => i.id);

test('constants', () => {
  assert.equal(SHEET_PX, 2048);
  assert.equal(GRID, 4);
  assert.equal(CELL_PX, 512);
});

test('layout covers every item exactly once in ceil(n/16) sheets', () => {
  const items = itemsInSheetOrder(itemsJson);
  assert.equal(items.length, allIds.length);
  const sheets = layoutSheets(items);
  assert.equal(sheets.length, Math.ceil(allIds.length / 16));
  if (allIds.length === 187) assert.equal(sheets.length, 12);
  const seen = sheets.flatMap((s) => s.cells.map((c) => c.itemId));
  assert.equal(seen.length, allIds.length);
  assert.equal(new Set(seen).size, allIds.length);
  assert.deepEqual([...seen].sort(), [...allIds].sort());
  sheets.forEach((s, i) => {
    assert.equal(s.sheet, i + 1);
    assert.ok(s.cells.length <= 16 && s.cells.length > 0);
    s.cells.forEach((c, k) => {
      assert.equal(c.index, k);
      assert.equal(c.index, c.row * 4 + c.col);
    });
  });
});

test('layout is deterministic', () => {
  const a = layoutSheets(itemsInSheetOrder(itemsJson));
  const b = layoutSheets(itemsInSheetOrder(JSON.parse(JSON.stringify(itemsJson))));
  assert.deepEqual(a, b);
});

test('similar items are grouped: equipment, then consumables, materials, monster parts', () => {
  const items = itemsInSheetOrder(itemsJson);
  const firstOf = (pred) => items.findIndex(pred);
  const lastOf = (pred) => items.length - 1 - [...items].reverse().findIndex(pred);
  assert.ok(lastOf((i) => i.id.startsWith('equip_')) < firstOf((i) => i.category === 'consumable'));
  assert.ok(lastOf((i) => i.category === 'consumable') < firstOf((i) => i.category === 'material'));
  assert.ok(lastOf((i) => i.category === 'material') < firstOf((i) => i.category === 'monster_part'));
  // swords contiguous
  const swords = items.map((i, k) => (i.group.includes('sword') && !i.group.includes('greatsword') ? k : -1)).filter((k) => k >= 0);
  assert.equal(swords[swords.length - 1] - swords[0], swords.length - 1);
});

test('sheetPrompt has the style block and numbered names in cell order', () => {
  const items = itemsInSheetOrder(itemsJson);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const sheets = layoutSheets(items);
  const p = sheetPrompt(sheets[0], byId);
  for (const s of ['transparent', '#ff00ff', '4×4', '2048']) assert.ok(p.includes(s), s);
  let last = -1;
  sheets[0].cells.forEach((c, k) => {
    const line = `${k + 1}. ${byId[c.itemId].name}`;
    const at = p.indexOf(line);
    assert.ok(at > last, line);
    last = at;
  });
  const partial = sheetPrompt(sheets[sheets.length - 1], byId);
  assert.ok(partial.includes('2048'));
});

test('redo sheets: 3D equipment and directed items replace their first-pass cells', async () => {
  const { addRedoSheets, redoPrompt, EQUIPMENT_3D, REDO_FIRST_SHEET } = await import('../lib/redo.mjs');
  const { readFileSync } = await import('node:fs');
  const itemsJson = JSON.parse(readFileSync(new URL('../../../items.json', import.meta.url), 'utf8'));
  const items = itemsInSheetOrder(itemsJson);
  const sheets = layoutSheets(items);
  const redo = addRedoSheets(sheets, itemsJson);
  assert.equal(redo[0].sheet, REDO_FIRST_SHEET);
  const equipment = Object.values(itemsJson).flat().filter((i) => i.type === 'equipment' && i.slot !== 'accessory').length;
  const eq = redo.filter((s) => s.kind === EQUIPMENT_3D).flatMap((s) => s.cells);
  assert.equal(eq.length, equipment);
  const replaced = sheets.flatMap((s) => s.cells).filter((c) => c.replacedBy);
  assert.equal(replaced.length, redo.flatMap((s) => s.cells).length);
  assert.ok(!replaced.some((c) => c.itemId.startsWith('equip_accessory')), 'accessories keep their first drawing');
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.match(redoPrompt(redo[0], byId), /second one is a 2048×2048 sheet with renders/);
  assert.match(redoPrompt(redo.at(-1), byId), /SOFT PINK/);
});
