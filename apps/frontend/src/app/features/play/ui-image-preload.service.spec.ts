import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../../core/catalog.service';
import { STATIC_UI_IMAGES, UI_IMAGE_LOADER, UiImagePreload } from './ui-image-preload.service';

describe('UiImagePreload', () => {
  function setup(load: (url: string) => Promise<HTMLImageElement>, catalogLoad: () => Promise<void> = async () => undefined) {
    TestBed.configureTestingModule({ providers: [
      { provide: UI_IMAGE_LOADER, useValue: load },
      { provide: CatalogService, useValue: {
        load: catalogLoad, loadItemIllustrations: async () => undefined,
        items: signal([{ id: 'pot' }, { id: 'sword' }]), skills: signal([{ id: 'slash' }]), statusEffects: signal([{ id: 'burn' }]),
        itemPreloadIcon: (id: string) => `/icon/${id}.svg`, itemIllustration: (id: string) => (id === 'pot' ? '/ill/pot.webp' : null),
      } },
    ] });
    return TestBed.inject(UiImagePreload);
  }

  it('loads every item icon and illustration, skill, status and interface image once', async () => {
    const urls: string[] = [];
    await setup(async (url) => { urls.push(url); return new Image(); }).preload();
    for (const url of [...STATIC_UI_IMAGES, '/icon/pot.svg', '/icon/sword.svg', '/ill/pot.webp', '/assets/ui/skill-icons/slash.svg', '/assets/ui/status/burn.svg']) expect(urls).toContain(url);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('leaves the essence loops out: only their still pictures, and asks for no loop on the way', async () => {
    const urls: string[] = [];
    const loops = spyOn(CatalogService.prototype as any, 'loadLoop').and.resolveTo(new Image());
    TestBed.configureTestingModule({ providers: [{ provide: UI_IMAGE_LOADER, useValue: async (url: string) => { urls.push(url); return new Image(); } }] });
    const catalog = TestBed.inject(CatalogService);
    spyOn(catalog, 'load').and.resolveTo();
    spyOn(catalog, 'loadItemIllustrations').and.resolveTo();
    catalog.items.set([{ id: 'essence_slime', name: 'Slime Essence', type: 'essence' }, { id: 'mat_bliss_stone', name: 'Bliss Stone', type: 'material', usableFor: ['equipment_refinement'] }] as any);
    await TestBed.inject(UiImagePreload).preload();
    expect(urls.filter((url) => url.includes('essence'))).toEqual(['/assets/ui/items/svg-noframe/essences/essence_slime.svg']);
    expect(urls).toContain('/assets/ui/items/svg-noframe/materials/mat_bliss_stone_alpha.png');
    expect(loops).not.toHaveBeenCalled();
  });

  it('ends with the bar full, with a fixed share of it, when images and a catalogue fail', async () => {
    const reports: Array<[number, number]> = [];
    await setup(() => Promise.reject(new Error('404')), () => Promise.reject(new Error('offline'))).preload((done, total) => reports.push([done, total]));
    expect(new Set(reports.map(([, total]) => total)).size).toBe(1);
    const [done, total] = reports[reports.length - 1];
    expect(done).toBe(total);
  });
});
