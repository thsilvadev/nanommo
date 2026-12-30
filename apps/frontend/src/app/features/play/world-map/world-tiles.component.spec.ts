import { TestBed } from '@angular/core/testing';
import { MAP_ART_VERSION } from '../map-art';
import { WorldTilesComponent } from './world-tiles.component';

describe('The world map up close', () => {
  function make(camera: Partial<{ x: number; y: number; zoom: number; width: number; height: number }> = {}, revealed: ReadonlySet<string> | null = null) {
    const fixture = TestBed.createComponent(WorldTilesComponent);
    const show = (next: typeof camera) => { fixture.componentRef.setInput('camera', { x: 153 * 5, y: 153 * 4, zoom: 4, width: 1224, height: 612, ...next }); fixture.detectChanges(); };
    fixture.componentRef.setInput('revealed', revealed); show(camera);
    const tiles = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('img'));
    return { fixture, show, tiles, find: (next: ReadonlySet<string>) => { fixture.componentRef.setInput('revealed', next); fixture.detectChanges(); }, names: () => tiles().map((tile) => /tiles\/(\d+-\d+)\.webp/.exec(tile.src)![1]).sort() };
  }

  it('asks only for the squares on the screen, in their places, and never for the whole map', () => {
    const { tiles, names, show } = make();
    expect(names()).toEqual(['5-4', '6-4']);
    expect(tiles()[0].src).toContain(`?v=${MAP_ART_VERSION}`);
    expect([tiles()[0].style.left, tiles()[0].style.top]).toEqual(['765px', '612px']);
    show({ x: 153 * 5.5, y: 153 * 3.5 });
    expect(names()).toEqual(['5-3', '5-4', '6-3', '6-4', '7-3', '7-4']);
    show({ x: 153 * 14, y: 153 * 12 });
    expect(names()).toEqual(['14-12']);
  });

  it('nothing until close, and nothing under the clouds of what I have not found', () => {
    const { names, show } = make({ zoom: 1 });
    expect(names()).toEqual([]);
    show({ zoom: 4 }); expect(names().length).toBe(2);
    const near = make({}, new Set<string>()); expect(near.names()).toEqual([]);
    near.find(new Set(['-2,2'])); expect(near.names()).withContext('just found: column 5, row 4 is x −2, y 2').toEqual(['5-4']);
    expect(make({}, new Set(['-1,2', '0,0'])).names()).toEqual(['6-4']);
  });

  it('covers the whole map only once it has loaded; one that fails leaves the whole map there', () => {
    const { fixture, tiles, names } = make();
    const [first, second] = tiles();
    expect(first.classList).not.toContain('ready');
    first.dispatchEvent(new Event('load')); second.dispatchEvent(new Event('error')); fixture.detectChanges();
    expect(first.classList).toContain('ready');
    expect(names()).toEqual(['5-4']);
  });
});
