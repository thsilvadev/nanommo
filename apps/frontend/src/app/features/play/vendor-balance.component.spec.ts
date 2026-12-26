import { TownStore } from '../../core/town.store';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { VendorPanel } from './components';
import { VendorStore } from '../../core/vendor.store';
import { InventoryStore, CharacterStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';

describe('Balance Storage template', () => {
  it('renders fifteen Storage slots and keeps vendor stock at twelve', () => {
    const vendor: any = new Proxy({ localized:(_row:any,_field:string,fallback:any)=>fallback ?? '', questSpeechOverride:signal(null),questInteraction:signal(null), selectedNpc: signal({id:'storage',name:'Storage',types:['storage']}), warehouse:signal([]), modal:signal(null), error:signal(null), busy:signal(false), t:(x:string)=>x, itemName:()=>'', stock:signal([]), loading:signal(false), selectedNpcId:signal('storage'), dialogue:signal(null), cookingState:signal(null), professionState:signal(null), refinementState:signal(null), npcs:signal([]), character:{character:signal({gold:0})} },{get:(target:any,key)=>key in target ? target[key] : ()=>null});
    TestBed.configureTestingModule({imports:[VendorPanel],providers:[
      {provide:TownStore,useValue:{isNpcNearby:()=>true, selectedNpcId:signal('storage')}},{provide:VendorStore,useValue:vendor},{provide:InventoryStore,useValue:{items:signal([]),draggedItemId:signal(null)}},
      {provide:CharacterStore,useValue:{character:signal({gold:0})}},{provide:CatalogService,useValue:{}}
    ]});
    const fixture=TestBed.createComponent(VendorPanel);fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.storage-grid .vendor-slot').length).toBe(15);
    expect(fixture.componentInstance.slots.length).toBe(12);
    expect(fixture.nativeElement.textContent).toContain('15 slots');
  });
});

describe('Vendor trade layout', () => {
  it('aligns the trade grids to the conversation, fits 24 equal slots and keeps confirmation visible', () => {
    const saleRows = signal(Array.from({ length: 12 }, (_, index) => ({
      id: 'row-' + index, itemId: 'food_bread', quantity: 20,
    })));
    const reviewSale = jasmine.createSpy('reviewSale');
    const sell = {
      selectedNpc: signal({
        id: 'william', name: 'William', types: ['vendor'],
        greeting: 'Welcome, traveler! Take a look at my wares.',
      }),
      stock: signal(Array.from({ length: 12 }, (_, index) => ({
        slotIndex: index, itemId: 'food_bread', buyPrice: 15, infiniteStock: true,
      }))),
      saleRows, reviewSale, saleTotal: signal(600), selling: signal(false),
      selectedNpcId: signal('william'), npcs: signal([]),
      localized: (_row: unknown, _field: string, fallback: unknown) => fallback ?? '',
      t: (text: string) => text,
      itemName: () => 'Bread',
      catalog: { itemIcon: () => '/assets/ui/items/svg-noframe/consumables/food_bread.svg', itemTitleClass: () => '' },
      questSpeechOverride: signal(null), questInteraction: signal(null),
      dialogue: signal(null), error: signal(null),
      cookingModal: signal(false), professionModal: signal(false), refinementModal: signal(false),
    };
    TestBed.configureTestingModule({
      imports: [VendorPanel],
      providers: [
        { provide: TownStore, useValue: { selectedCharacter: signal(null) } },
        { provide: VendorStore, useValue: sell },
        { provide: InventoryStore, useValue: { items: signal([]), draggedItemId: signal(null) } },
        { provide: CharacterStore, useValue: { character: signal({ gold: 0 }) } },
        { provide: CatalogService, useValue: { item: () => undefined, itemTooltipLines: () => [], craftItemName: () => '', itemTitleClass: () => '', itemIllustration: () => null, itemIcon: () => '/assets/ui/items/svg-noframe/consumables/food_bread.svg' } },
      ],
    });
    const fixture = TestBed.createComponent(VendorPanel);
    const panel: HTMLElement = fixture.nativeElement;
    Object.assign(panel.style, {
      display: 'block', width: '414px', height: '670px', overflow: 'auto', padding: '9px',
    });
    fixture.detectChanges();

    const stock = panel.querySelectorAll('#vendor-stock-list .vendor-slot');
    const sale = panel.querySelectorAll('#vendor-drop-list .vendor-slot');
    const button = panel.querySelector<HTMLButtonElement>('.vendor-sale-actions button')!;
    const conversation = panel.querySelector('.npc-conversation')!.getBoundingClientRect();
    for (const selector of ['.vendor-trade', '.vendor-sale-actions']) {
      const bounds = panel.querySelector(selector)!.getBoundingClientRect();
      expect(bounds.left).toBeCloseTo(conversation.left, 0);
      expect(bounds.right).toBeCloseTo(conversation.right, 0);
    }
    expect(stock.length).toBe(12);
    expect(sale.length).toBe(12);
    expect(stock[0].getBoundingClientRect().right).toBeLessThan(sale[0].getBoundingClientRect().left);
    for (const slot of [...Array.from(stock), ...Array.from(sale)]) {
      const { width, height } = slot.getBoundingClientRect();
      expect(width).toBeGreaterThanOrEqual(36);
      expect(Math.abs(width - height)).toBeLessThan(1);
    }
    expect(stock[4].getBoundingClientRect().top).toBeGreaterThan(stock[0].getBoundingClientRect().top);
    expect(sale[4].getBoundingClientRect().top).toBeGreaterThan(sale[0].getBoundingClientRect().top);
    expect(Math.abs(stock[0].getBoundingClientRect().width - sale[0].getBoundingClientRect().width)).toBeLessThan(1);
    expect(sale[11].getBoundingClientRect().bottom).toBeLessThan(button.getBoundingClientRect().top);
    expect(button.getBoundingClientRect().bottom).toBeLessThan(panel.getBoundingClientRect().bottom);
    expect(panel.scrollHeight).toBeLessThanOrEqual(panel.clientHeight);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);

    panel.style.width = '360px';
    panel.style.height = '620px';
    expect(panel.scrollHeight).toBeLessThanOrEqual(panel.clientHeight);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);

    panel.style.height = '435px';
    expect(button.getBoundingClientRect().bottom).toBeLessThanOrEqual(panel.getBoundingClientRect().bottom);
    expect(panel.scrollTop).toBe(0);
    button.click();
    expect(reviewSale).toHaveBeenCalledTimes(1);

    panel.style.height = '790px';
    saleRows.set([]);
    fixture.detectChanges();
    expect(button.disabled).toBeTrue();
    const footer = button.parentElement!.getBoundingClientRect();
    expect(panel.getBoundingClientRect().bottom - footer.bottom).toBeCloseTo(9, 0);
  });
});

describe('Oracle respec refusal', () => {
  it('shows next to the Confirm button, not at the bottom of the panel', () => {
    const oracle = { id: 'oracle', name: 'Oracle', types: ['respec'] };
    const values: any = { selectedNpc: signal(oracle), selectedNpcId: signal('oracle'), npcs: signal([oracle]), respecConfirm: signal(true), respecError: signal('Libere mais 2 espaços na mochila.'),
      questSpeechOverride: signal(null), questInteraction: signal(null), localized: (_row: unknown, _field: string, fallback: unknown) => fallback ?? '', respecUnequips: () => [], locale: { t: (text: string) => text } };
    values.respecError.set(null);
    const vendor: any = new Proxy(values, { get: (target, key: string) => target[key] ?? (target[key] = signal(key === 'busy' ? false : null)) });
    TestBed.configureTestingModule({ imports: [VendorPanel], providers: [
      { provide: TownStore, useValue: { isNpcNearby: () => true, selectedNpcId: signal('oracle') } }, { provide: VendorStore, useValue: vendor },
      { provide: InventoryStore, useValue: { items: signal([]), draggedItemId: signal(null), equipment: signal([]) } },
      { provide: CharacterStore, useValue: { character: signal({ gold: 0, soulTokens: 900 }) } }, { provide: CatalogService, useValue: {} },
    ] });
    const fixture = TestBed.createComponent(VendorPanel); fixture.detectChanges();
    // A panel too short for the box, as at 1440x900: the refusal has to be brought into view.
    const panel = document.createElement('div'); panel.style.cssText = 'position:fixed;top:0;left:0;width:340px;height:120px;overflow-y:auto';
    document.body.appendChild(panel); panel.appendChild(fixture.nativeElement);
    values.respecError.set('Libere mais 2 espaços na mochila.'); fixture.detectChanges();
    const box = fixture.nativeElement.querySelector('.oracle-confirm').getBoundingClientRect();
    expect(box.bottom).toBeLessThanOrEqual(panel.getBoundingClientRect().bottom + 1);
    const errors = Array.from(fixture.nativeElement.querySelectorAll('.vendor-error')) as HTMLElement[];
    expect(errors.map((el) => el.textContent?.trim())).toEqual(['Libere mais 2 espaços na mochila.']);
    expect(errors[0].closest('.oracle-confirm')).not.toBeNull();
    fixture.destroy(); panel.remove();
  });
});
