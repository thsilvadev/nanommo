import { CatalogService } from './catalog.service';

/** Santa (Christmas 2026) leaves the town's NPC list the moment his season ends. */
describe('CatalogService.townNpcsForMap: seasonal NPCs', () => {
  const END = '2027-01-16T00:00:00-03:00';
  const list = (now: number) => {
    jasmine.clock().install().mockDate(new Date(now));
    try {
      const fake = {
        maps: () => [{ id: 'map_town', npcIds: ['oracle', 'santa_claus'] }],
        npcCatalog: () => [{ id: 'oracle', name: 'Oracle', location: 'town' }, { id: 'santa_claus', name: 'Santa Claus', location: 'town', availableUntil: END }],
        npcVendor: () => ({ id: 'william' }),
        locale: { localized: (_: unknown, __: string, fallback: string) => fallback },
      };
      return CatalogService.prototype.townNpcsForMap.call(fake as unknown as CatalogService, 'map_town').map((n) => n.id);
    } finally { jasmine.clock().uninstall(); }
  };
  it('is listed until the last moment and gone after it', () => {
    expect(list(Date.parse(END) - 1)).toEqual(['oracle', 'santa_claus']);
    expect(list(Date.parse(END))).toEqual(['oracle']);
  });
});
