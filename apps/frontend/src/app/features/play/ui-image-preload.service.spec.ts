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
        itemIcon: (id: string) => `/icon/${id}.svg`, itemIllustration: (id: string) => (id === 'pot' ? '/ill/pot.webp' : null),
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

  it('ends with the bar full, with a fixed share of it, when images and a catalogue fail', async () => {
    const reports: Array<[number, number]> = [];
    await setup(() => Promise.reject(new Error('404')), () => Promise.reject(new Error('offline'))).preload((done, total) => reports.push([done, total]));
    expect(new Set(reports.map(([, total]) => total)).size).toBe(1);
    const [done, total] = reports[reports.length - 1];
    expect(done).toBe(total);
  });
});
