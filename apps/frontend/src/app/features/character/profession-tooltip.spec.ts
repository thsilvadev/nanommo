import { formatMmSs, professionTooltip, RecipeChip } from './profession-tooltip';

describe('professionTooltip', () => {
  // Shapes mirror cooking_recipes.json / blacksmith_recipes.json / alchemy_recipes.json entries.
  const recipes = [
    { id: 'stew', requiredLevel: 5, outputItemId: 'food_stew', order: 3 },
    { id: 'bread', requiredLevel: 1, outputItemId: 'food_bread', order: 1 },
    { id: 'pie', requiredLevel: 1, outputItemId: 'food_pie', order: 2 },
    { id: 'feast', requiredLevel: 12, outputItemId: 'food_feast', order: 4 },
  ];
  const sortedByOrder = [...recipes].sort((a, b) => a.order - b.order);
  const icon = (id: string) => '/icons/' + id + '.svg';
  const name = (id: string) => 'Name of ' + id;
  const chips = (t: any): RecipeChip[] => t.recipes;

  it('lists every cooking recipe by order, unlocked up to the level', () => {
    const t = professionTooltip('cooking', 1, recipes, icon, name) as any;
    expect(t.kind).toBe('recipes');
    expect(t.title).toBe('You can cook:');
    expect(chips(t).map(r => r.itemId)).toEqual(sortedByOrder.map(r => r.outputItemId));
    expect(chips(t).filter(r => r.unlocked).every(r => r.requiredLevel <= 1)).toBeTrue();
    expect(chips(t).filter(r => r.unlocked).length).toBe(2);
    expect(chips(t)[0]).toEqual({ itemId: 'food_bread', icon: '/icons/food_bread.svg', name: 'Name of food_bread', requiredLevel: 1, unlocked: true });
  });

  it('unlocks recipes whose required level equals the profession level', () => {
    const t = professionTooltip('cooking', 5, recipes, icon, name) as any;
    expect(chips(t).map(r => r.unlocked)).toEqual([true, true, true, false]);
  });

  it('forge/brew titles', () => {
    expect((professionTooltip('blacksmith', 1, recipes, icon, name) as any).title).toBe('You can forge:');
    expect((professionTooltip('alchemy', 1, recipes, icon, name) as any).title).toBe('You can brew:');
  });

  it('level 0/undefined locks everything and never throws', () => {
    for (const level of [NaN, 0, undefined as any, null as any, -3]) {
      expect(chips(professionTooltip('alchemy', level, recipes, icon, name)).every(r => !r.unlocked)).toBeTrue();
    }
  });

  it('tolerates a missing or malformed recipe list', () => {
    expect(chips(professionTooltip('cooking', 3, undefined as any, icon, name))).toEqual([]);
    expect(chips(professionTooltip('cooking', 3, { recipes } as any, icon, name)).length).toBe(4);
  });

  it('gathering estimate in an empty 25-sized map', () => {
    expect((professionTooltip('gathering', 1, [], icon, name) as any).perResource).toBe('05:00');
    expect((professionTooltip('gathering', 31, [], icon, name) as any).perResource).toBe('04:30');
    expect((professionTooltip('gathering', 999, [], icon, name) as any).perResource).toBe('00:30');
    expect((professionTooltip('gathering', 1, [], icon, name) as any).kind).toBe('gathering');
  });

  it('formats seconds as mm:ss', () => {
    expect(formatMmSs(0)).toBe('00:00');
    expect(formatMmSs(65)).toBe('01:05');
    expect(formatMmSs(-4)).toBe('00:00');
  });
});
