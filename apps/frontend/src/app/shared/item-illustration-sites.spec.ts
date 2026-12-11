// Source contract: every item tooltip carries the illustration box (S3, cidades vivas §11).
import characterPage from '../features/character/character-page.component.html?ngResource';
import characterSummary from '../features/play/character-summary.html?ngResource';
import grind from '../features/play/grind.component.html?ngResource';
import grindInfo from '../features/play/grind-info.html?ngResource';
import inventoryGrid from '../features/play/inventory-grid.html?ngResource';
import market from '../features/play/market.component.html?ngResource';
import vendorPanel from '../features/play/vendor-panel.html?ngResource';

// Tooltips that are not about one item (stances, skills, professions). combatant-portrait.component.ts
// (inline template, combatant details only) cannot be read as text: .ts goes through the compiler.
const NOT_ITEM = ['stance-tooltip', 'skill-tooltip', 'mastery-tooltip', 'profession-tooltip', 'combatant-details'];

const SITES: Record<string, string> = {
  characterPage, characterSummary, grind, grindInfo, inventoryGrid, market, vendorPanel,
};

function itemTooltipClassLists(source: string): string[] {
  return [...source.matchAll(/class="(item-tooltip[^"]*)"/g)].map((m) => m[1]).filter((cls) => !NOT_ITEM.some((n) => cls.includes(n)));
}

describe('item illustration sites', () => {
  it('reads every template', () => {
    for (const [name, source] of Object.entries(SITES)) expect(source.length).withContext(name).toBeGreaterThan(100);
  });

  it('has at least one item tooltip in the expected files', () => {
    const total = Object.values(SITES).reduce((n, s) => n + itemTooltipClassLists(s).length, 0);
    expect(total).toBeGreaterThanOrEqual(11);
  });

  for (const [name, source] of Object.entries(SITES)) {
    it(`${name}: every item tooltip has an <app-item-illustration> and the has-illustration class`, () => {
      const tooltips = itemTooltipClassLists(source);
      const boxes = (source.match(/<app-item-illustration\b/g) ?? []).length;
      expect(boxes).withContext(name).toBeGreaterThanOrEqual(tooltips.length);
      for (const cls of tooltips) expect(cls.split(/\s+/)).withContext(`${name}: ${cls}`).toContain('has-illustration');
    });
  }
});
