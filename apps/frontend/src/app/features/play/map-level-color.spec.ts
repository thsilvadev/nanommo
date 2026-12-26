import { MapBoard } from './components';

describe('Recommended level in the map tooltip', () => {
  const show = (level: number | undefined, map: any = { name: 'Field', type: 'grind', recommendedLevel: 18 }) => {
    const board: any = Object.create(MapBoard.prototype);
    Object.assign(board, { hoveredMap: () => map, tooltipEl: null, character: { character: () => level === undefined ? null : { level } }, positionTileTooltip: () => {} });
    board.renderTileTooltip();
    return board.tooltipEl as HTMLElement;
  };
  const GREEN = 'rgb(134, 201, 122)', YELLOW = 'rgb(240, 200, 90)', RED = 'rgb(255, 122, 104)', PLAIN = 'rgb(185, 161, 122)';

  for (const [level, color] of [[30, GREEN], [18, GREEN], [17, YELLOW], [13, YELLOW], [12, RED], [1, RED], [undefined, PLAIN]] as const) {
    it(`map 18, character ${level ?? 'not loaded'}`, () => {
      const el = show(level);
      try {
        const number = el.querySelector<HTMLElement>('.recommended-level')!;
        expect(number.textContent).toBe('18');
        expect(getComputedStyle(number).color).toBe(color);
        const line = number.parentElement!;
        expect(line.textContent).toBe('Recommended level: 18');
        expect(getComputedStyle(line).fontSize).toBe('15px');
        expect(getComputedStyle(line).color).toBe(PLAIN);
      } finally { el.remove(); }
    });
  }

  it('a town has no recommended level', () => {
    const el = show(1, { id: 'town', name: 'Town', type: 'town' });
    try { expect(el.querySelector('.recommended-level')).toBeNull(); expect(el.textContent).toBe('TownTown'); } finally { el.remove(); }
  });
});
