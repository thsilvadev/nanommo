// Source contract: every item tooltip is <app-item-tooltip>, so no screen writes its own.
import characterSummary from '../features/play/character-summary.html?ngResource';
import essenceSplit from '../features/play/essence-split.component.html?ngResource';
import inventoryGrid from '../features/play/inventory-grid.html?ngResource';
import market from '../features/play/market.component.html?ngResource';
import tournamentSetup from '../features/play/tournament/tournament-setup.component.html?ngResource';
import unitCard from '../features/play/tournament/tournament-unit-card.component.html?ngResource';
import vendorPanel from '../features/play/vendor-panel.html?ngResource';

const SITES: Record<string, string> = { characterSummary, essenceSplit, inventoryGrid, market, tournamentSetup, unitCard, vendorPanel };
// Tooltips that are not about one item.
const NOT_ITEM = ['stance-tooltip', 'skill-tooltip', 'mastery-tooltip', 'profession-tooltip', 'combatant-details'];

describe('item tooltip sites', () => {
  for (const [name, source] of Object.entries(SITES)) {
    it(`${name}: every item tooltip is the shared card`, () => {
      const cards = source.match(/<app-item-tooltip class="item-tooltip[^>]*\[itemId\]=/g) ?? [];
      const all = [...source.matchAll(/class="(item-tooltip[^"]*)"/g)].filter((m) => !NOT_ITEM.some((n) => m[1].includes(n)));
      expect(cards.length).toBeGreaterThan(0);
      expect(all.length).toBe(cards.length);
    });
  }
});
