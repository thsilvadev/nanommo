import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../core/catalog.service';
import { ItemIllustrationComponent } from './item-illustration.component';

describe('ItemIllustrationComponent', () => {
  let catalog: CatalogService;

  beforeEach(async () => {
    spyOn(window, 'fetch').and.callFake(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/assets/ui/items/illustrations/manifest.json') {
        return new Response(JSON.stringify({ version: 1, items: { pot_hp_small: 'pot_hp_small.webp' } }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    await TestBed.configureTestingModule({ imports: [ItemIllustrationComponent] }).compileComponents();
    catalog = TestBed.inject(CatalogService);
    await catalog.loadItemIllustrations();
  });

  function render(itemId: string): HTMLImageElement {
    const fixture = TestBed.createComponent(ItemIllustrationComponent);
    fixture.componentRef.setInput('itemId', itemId);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('img') as HTMLImageElement;
  }

  it('renders the illustration of an item listed in the manifest', () => {
    const img = render('pot_hp_small');
    expect(img.getAttribute('src')).toBe('/assets/ui/items/illustrations/pot_hp_small.webp');
    expect(catalog.itemIllustration('pot_hp_small')).toBe('/assets/ui/items/illustrations/pot_hp_small.webp');
  });

  it('falls back to the unframed item icon when the manifest has no illustration', () => {
    const img = render('pot_sp_small');
    expect(catalog.itemIllustration('pot_sp_small')).toBeNull();
    expect(img.getAttribute('src')).toBe(catalog.itemIcon('pot_sp_small', false));
    expect(img.classList).toContain('is-icon');
  });

  it('is drawn with the tooltip: not lazy, decoded in step', () => {
    const img = render('pot_hp_small');
    expect(img.getAttribute('loading')).toBeNull();
    expect(img.getAttribute('decoding')).toBe('sync');
  });

  it('fetches the manifest once', async () => {
    await catalog.loadItemIllustrations();
    catalog.itemIllustration('pot_hp_small');
    const calls = (window.fetch as jasmine.Spy).calls.allArgs().filter(([u]) => String(u).endsWith('illustrations/manifest.json'));
    expect(calls.length).toBe(1);
  });
});

describe('CatalogService.itemIllustration without a manifest', () => {
  it('returns null for every item when the manifest is missing', async () => {
    spyOn(window, 'fetch').and.callFake(async () => new Response('nope', { status: 404 }));
    const catalog = TestBed.inject(CatalogService);
    await catalog.loadItemIllustrations();
    expect(catalog.itemIllustration('pot_hp_small')).toBeNull();
  });
});
