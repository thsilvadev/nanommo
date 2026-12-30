import { TestBed } from '@angular/core/testing';
import { NgZone, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { VendorStore } from '../../core/vendor.store';
import { CatalogService } from '../../core/catalog.service';
import { InventoryGrid } from './components';
import { LocaleService } from '../../core/locale.service';
import { ChatDraftStore } from './chat/chat-draft.store';
import { ChatNoticeService } from '../../core/chat-notice.service';

/**
 * The inventory is on screen while the town and battles animate, so it is
 * re-checked many times a second. A pass with nothing changed must not touch
 * the DOM: tooltips used to be rebuilt for every item on every pass.
 */
describe('InventoryGrid change detection cost', () => {
  it('a pass with nothing changed adds or removes no DOM nodes', async () => {
    const all = await fetch('/data/items.json').then(r => r.json());
    const defs: any[] = Object.values(all).flat() as any[];
    const equipment = defs.filter(d => d.type === 'equipment').slice(0, 25);
    const others = defs.filter(d => d.type !== 'equipment').slice(0, 15);
    const items = [...equipment, ...others].map((d, i) => ({ id: `inv${i}`, itemId: d.id, quantity: 1 + (i % 4), slotIndex: i, instanceData: null }));
    TestBed.configureTestingModule({
      imports: [InventoryGrid],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: InventoryStore, useValue: { items: signal(items), equipment: signal([]), draggedItemId: signal(null) } },
        { provide: BattleStore, useValue: { active: signal(null) } },
        { provide: VendorStore, useValue: { selectedNpcId: signal(''), isStaged: () => false, settledTown: () => false } },
      ],
    });
    const catalog = TestBed.inject(CatalogService);
    catalog.items.set(defs);
    catalog.equippedEquipment.set(equipment.slice(0, 6).map((d, i) => ({ slot: d.slot === 'accessory' ? 'accessoryLeft' : d.slot, itemId: d.id, id: 'eq' + i })));
    const fixture = TestBed.createComponent(InventoryGrid);
    fixture.detectChanges();
    const lines = fixture.nativeElement.querySelectorAll('.item-tooltip span').length;
    expect(lines).toBeGreaterThan(40);
    let mutations = 0;
    const observer = new MutationObserver(list => { for (const m of list) mutations += m.addedNodes.length + m.removedNodes.length; });
    observer.observe(fixture.nativeElement, { childList: true, subtree: true });
    for (let i = 0; i < 20; i++) fixture.detectChanges();
    await new Promise(r => setTimeout(r));
    observer.disconnect();
    expect(mutations).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('.item-tooltip span').length).toBe(lines);
  });
});


describe('Inventory Grid item actions', () => {
  const bread = { id: 'food_bread', name: 'Bread', type: 'food', stackable: true, maxStack: 20 };
  const stack = { id: 'bread-row', itemId: bread.id, quantity: 9, slotIndex: 0 };

  function setup(items = [stack]) {
    TestBed.configureTestingModule({
      imports: [InventoryGrid],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: InventoryStore, useValue: { items: signal(items), equipment: signal([]), draggedItemId: signal(null) } },
        { provide: BattleStore, useValue: { active: signal(null) } },
        { provide: VendorStore, useValue: { isStaged: () => false, settledTown: () => false } },
      ],
    });
    TestBed.inject(CatalogService).items.set([bread]);
    TestBed.inject(LocaleService).setLocale('en-US');
    const fixture = TestBed.createComponent(InventoryGrid);
    fixture.detectChanges();
    return fixture;
  }

  it('ignores town pointer movement and tracks drag movement outside Angular', () => {
    const fixture = setup();
    const tracked = spyOn(fixture.componentInstance, 'onPointerMove').and.callFake(() => {
      expect(NgZone.isInAngularZone()).toBeFalse();
    });
    const move = () => document.dispatchEvent(new PointerEvent('pointermove'));
    for (let i = 0; i < 120; i++) move();
    expect(tracked).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('nm:drag-start'));
    move();
    document.dispatchEvent(new Event('nm:drag-end'));
    move();
    expect(tracked).toHaveBeenCalledTimes(1);
  });

  it('opens a menu on click, closes it outside, and defaults Shift+click to half rounded down', () => {
    const fixture = setup();
    const item: HTMLElement = fixture.nativeElement.querySelector('.inv-slot .item');
    item.click();
    fixture.detectChanges();
    expect(document.querySelector('.item-action-menu')?.textContent).toContain('Split stack');
    document.body.click();
    fixture.detectChanges();
    expect(document.querySelector('.item-action-menu')).toBeNull();
    item.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    fixture.detectChanges();
    const input: HTMLInputElement = document.querySelector('#split-quantity')!;
    expect(input.value).toBe('4');
  });

  it('Ctrl+click and the menu put an item in the chat line, without sending or opening anything', () => {
    const quest = { id: 'quest-row', itemId: 'quest_item', slotIndex: 1, quantity: 1 };
    const fixture = setup([stack, quest]), draft = TestBed.inject(ChatDraftStore);
    draft.clear(); draft.onScreen.set(true); fixture.detectChanges();
    const items: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.inv-slot .item'));
    items[0].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    fixture.detectChanges();
    expect(draft.wire()).toEqual({ message: '[[0]]', items: [stack.id] });
    expect(document.querySelector('.item-action-menu, #split-quantity')).toBeNull();
    items[1].click(); fixture.detectChanges();
    const show = Array.from(document.querySelectorAll<HTMLButtonElement>('.item-action-menu button')).find((row) => row.textContent === 'Show in chat')!;
    show.click(); fixture.detectChanges();
    expect(draft.wire().items).toEqual([stack.id, 'quest-row']);
    expect(document.querySelector('.item-action-menu')).toBeNull();
    draft.clear(); draft.onScreen.set(false);
  });

  it('shows a System error instead of opening a split modal if the inventory is full', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ ...stack, id: 'row-' + i, slotIndex: i }));
    const fixture = setup(items);
    const errors: string[] = [];
    TestBed.inject(ChatNoticeService).notices$.subscribe(notice => errors.push(notice.message));
    fixture.componentInstance.openSplitModal(items[0]);
    expect(fixture.componentInstance.splitItem()).toBeNull();
    expect(errors).toEqual(['Inventory is full; free a slot before splitting a stack']);
  });
});

describe('InventoryGrid account capacity', () => {
  it('renders purchased slots and reacts when capacity changes', () => {
    const current = signal<any>({ inventoryCapacity: 55 });
    TestBed.configureTestingModule({
      imports: [InventoryGrid],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: CharacterStore, useValue: { character: current } },
        { provide: InventoryStore, useValue: { items: signal([]), equipment: signal([]), draggedItemId: signal(null) } },
        { provide: BattleStore, useValue: { active: signal(null) } },
        { provide: VendorStore, useValue: { isStaged: () => false, settledTown: () => false } },
      ],
    });
    const fixture = TestBed.createComponent(InventoryGrid); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.inv-slot').length).toBe(55);
    document.body.appendChild(fixture.nativeElement);
    spyOn(document, 'elementFromPoint').and.returnValue(fixture.nativeElement.querySelector('[data-slot-index="54"]'));
    expect((fixture.componentInstance as any).slotAtPoint(1, 1)).toBe(54);
    fixture.nativeElement.remove();
    current.set({ inventoryCapacity: 60 }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.inv-slot').length).toBe(60);
  });
});
