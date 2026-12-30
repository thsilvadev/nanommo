import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { CdkDrag, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { CatalogService } from '../../../core/catalog.service';
import { GAME_WINDOWS, GameWindowsStore } from '../../../core/game-windows.store';
import { BattleStore, CharacterStore, InventoryStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { VendorStore } from '../../../core/vendor.store';
import { CharacterSummary, InventoryGrid, VendorPanel } from '../components';
import { HungerHelpComponent } from '../hunger-help.component';
import { dragTo } from './drag-testing';
import { GAME_WINDOW_DEFS } from './game-window-defs';
import { inventoryWidth } from './inventory-shape';
import { WindowLayerComponent } from './window-layer.component';

/** The play page around the bag: the canvas ("the ground"), an equipment slot and the window layer. */
@Component({
  standalone: true, imports: [WindowLayerComponent, CdkDrag, CdkDropList],
  template: `
    <div class="grind-map" style="position:fixed;left:0;top:0;width:900px;height:700px"><div class="map-buttons" style="position:absolute;left:560px;top:20px;width:60px;height:60px"></div></div>
    <div cdkDropList id="character-slot-head" [cdkDropListConnectedTo]="['inventory-drop-list']" style="position:fixed;left:5px;top:5px;width:50px;height:50px">
      <div class="worn" cdkDrag [cdkDragData]="{ source: 'equipment', slot: 'head', itemId: 'helm' }" (cdkDragStarted)="wear()" style="width:40px;height:40px"></div>
    </div>
    <app-window-layer [canvas]="canvas" />`,
})
class PlayHost {
  readonly canvas = () => new DOMRect(0, 0, 900, 700);
  readonly summary = Object.assign(Object.create(CharacterSummary.prototype), { inventory: inject(InventoryStore), windows: inject(GameWindowsStore) });
  wear() { this.summary.onEquipmentDragStart('helm'); }
}

describe('Inventory window', () => {
  const potion = { id: 'potion-row', itemId: 'potion', quantity: 9, slotIndex: 0 };
  let fixture: ComponentFixture<PlayHost>, windows: GameWindowsStore, inventory: any, vendor: any;

  const root = () => fixture.nativeElement as HTMLElement;
  const bag = () => root().querySelector('[data-window-id="inventory"]') as HTMLElement;
  const item = () => bag().querySelector('.inv-slot .item') as HTMLElement;
  const refresh = () => fixture.detectChanges();
  const settle = async () => { for (let i = 0; i < 4; i++) { refresh(); await fixture.whenStable(); await new Promise((resolve) => setTimeout(resolve)); } refresh(); };
  const middle = (element: Element) => { const r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  beforeEach(async () => {
    localStorage.removeItem('nanommo.windows.v1');
    const dragged = signal<string | null>(null);
    inventory = {
      items: signal([potion]), equipment: signal([]), draggedItemId: dragged,
      beginDrag: (id: string) => dragged.set(id), endDrag: () => dragged.set(null),
      moveItemToSlot: jasmine.createSpy('moveItemToSlot').and.resolveTo(undefined), unequip: jasmine.createSpy('unequip').and.resolveTo(undefined),
    };
    vendor = { selectedNpc: () => null, selectedNpcId: signal(''), isStaged: () => false, settledTown: () => false, firstVendor: () => null, storageNpc: () => null };
    TestBed.configureTestingModule({ imports: [PlayHost], providers: [
      provideHttpClient(), provideHttpClientTesting(),
      { provide: GAME_WINDOWS, useValue: GAME_WINDOW_DEFS },
      { provide: InventoryStore, useValue: inventory }, { provide: VendorStore, useValue: vendor },
      { provide: BattleStore, useValue: { active: signal(null) } }, { provide: CharacterStore, useValue: { character: signal({ id: 'me' }) } },
    ] });
    TestBed.inject(CatalogService).items.set([{ id: 'potion', name: 'Potion', type: 'consumable', stackable: true, maxStack: 20 }] as any);
    TestBed.inject(LocaleService).setLocale('en-US');
    windows = TestBed.inject(GameWindowsStore);
    windows.setPath('/play/grind');
    fixture = TestBed.createComponent(PlayHost);
    document.body.appendChild(root());
    await settle();
  });
  afterEach(() => { fixture.destroy(); root().remove(); localStorage.removeItem('nanommo.windows.v1'); });

  it('starts open over the canvas with the whole grid, and sorts from its title bar', () => {
    expect(windows.isOpen('inventory')).toBeTrue();
    expect(bag().getBoundingClientRect().left).toBe(900 - inventoryWidth(50) - 110);
    expect(bag().getBoundingClientRect().bottom).withContext('every row in sight').toBeLessThanOrEqual(Math.max(window.innerHeight, 580));
    expect(bag().querySelectorAll('.inv-slot').length).toBe(50);
    const slots = Array.from(bag().querySelectorAll('.inv-slot')).map((slot) => slot.getBoundingClientRect());
    expect(slots[4].top).toBe(slots[0].top);
    expect(slots[5].top).toBeGreaterThan(slots[4].bottom);
    const bar = bag().querySelector('.game-window__bar')!.getBoundingClientRect(), sort = bag().querySelector('.inventory-sort-button')!.getBoundingClientRect();
    expect(sort.top >= bar.top && sort.bottom <= bar.bottom).toBeTrue();
    expect(sort.right).toBeLessThanOrEqual(bag().querySelector('.game-window__close')!.getBoundingClientRect().left);
    const hit = document.elementFromPoint(middle(bag().querySelector('.inventory-sort-button')!).x, middle(bag().querySelector('.inventory-sort-button')!).y);
    expect(hit?.closest('.inventory-sort-button')).toBeTruthy();
  });

  it('keeps its last rows in reach near the bottom of the screen', async () => {
    windows.move('inventory', { x: 200, y: window.innerHeight - 400 }); await settle();
    expect(bag().getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    windows.move('inventory', { x: 200, y: window.innerHeight - 100 }); await settle();
    expect(bag().getBoundingClientRect().height).withContext('never squeezed to nothing').toBe(240);
  });

  it('scrolls inside itself when the screen is short', () => {
    bag().style.maxHeight = '260px';
    const grid = bag().querySelector('#inventory-drop-list')!;
    expect(bag().getBoundingClientRect().height).toBeLessThanOrEqual(260);
    expect(grid.scrollHeight).toBeGreaterThan(grid.clientHeight + 50);
  });

  it('opens by itself to take a piece of equipment dragged off while it was closed', async () => {
    windows.close('inventory'); await settle();
    await dragTo(root().querySelector('.worn')!, bag().querySelector('[data-slot-index="7"]')!, refresh);
    expect(windows.isOpen('inventory')).toBeTrue();
    expect(inventory.unequip).toHaveBeenCalledOnceWith('head');
  });

  it('opens for vendor stock and storage, not for refinement rows', () => {
    const panel: any = Object.assign(Object.create(VendorPanel.prototype), { inventory, windows });
    windows.close('inventory');
    panel.onRefinementDragStart({ itemId: 'sword' }); panel.onRefinementDragEnd();
    expect(windows.isOpen('inventory')).toBeFalse();
    panel.onVendorDragStart({ itemId: 'potion' }); panel.onVendorDragEnd();
    expect(windows.isOpen('inventory')).toBeTrue();
  });

  it('does not open for a drag on a page that has its own grid', () => {
    windows.close('inventory');
    windows.setPath('/play/market');
    fixture.componentInstance.wear();
    expect(windows.isOpen('inventory')).toBeFalse();
  });

  it('moves an item between slots', async () => {
    await dragTo(item(), bag().querySelector('[data-slot-index="7"]')!, refresh);
    expect(inventory.moveItemToSlot).toHaveBeenCalledOnceWith('potion-row', 7);
  });

  it('never throws away or moves an item dropped on its bar, padding or border', async () => {
    const box = bag().getBoundingClientRect(), bar = bag().querySelector('.game-window__bar')!.getBoundingClientRect();
    for (const point of [middle(bag().querySelector('.game-window__bar')!), { x: box.left + 3, y: bar.bottom + 60 }, { x: box.left, y: box.top + 200 }, { x: box.left + 90, y: box.bottom - 2 }]) {
      await dragTo(item(), point, refresh);
      expect(document.querySelector('.discard-modal')).withContext(JSON.stringify(point)).toBeNull();
    }
    expect(inventory.moveItemToSlot).not.toHaveBeenCalled();
  });

  it('puts an item let go on the round buttons back, without asking to throw it away', async () => {
    windows.move('inventory', { x: 200, y: 116 }); refresh();
    await dragTo(item(), { x: 590, y: 50 }, refresh);
    expect(document.querySelector('.discard-modal')).toBeNull();
    expect(inventory.moveItemToSlot).not.toHaveBeenCalled();
  });

  it('still asks before throwing away an item dropped on the canvas, over every window', async () => {
    await dragTo(item(), { x: 300, y: 400 }, refresh);
    const dialog = document.querySelector('.discard-modal') as HTMLElement, backdrop = dialog?.parentElement as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.closest('.game-window')).toBeNull();
    expect(dialog.textContent).toContain('Potion');
    const cover = backdrop.getBoundingClientRect();
    expect([cover.width, cover.height]).toEqual([document.documentElement.clientWidth, window.innerHeight]);
    expect(document.elementFromPoint(middle(bag()).x, middle(bag()).y)?.closest('.split-modal-backdrop')).toBe(backdrop);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); refresh();
    expect(document.querySelector('.discard-modal')).toBeNull();
  });

  it('splits from the menu in a dialog over the page, closed by its backdrop', () => {
    item().click(); refresh();
    const split = Array.from(document.querySelectorAll<HTMLButtonElement>('.item-action-menu button')).find((button) => button.textContent === 'Split stack')!;
    split.click(); refresh();
    const dialog = document.querySelector('.split-modal') as HTMLElement;
    expect(dialog.closest('.game-window')).toBeNull();
    expect((dialog.querySelector('#split-quantity') as HTMLInputElement).value).toBe('4');
    dialog.click(); refresh();
    expect(document.querySelector('.split-modal')).withContext('a click inside stays').toBeTruthy();
    dialog.parentElement!.click(); refresh();
    expect(document.querySelector('.split-modal')).toBeNull();
  });

  it('takes the open item menu with it when it closes', () => {
    item().click(); refresh();
    expect(document.querySelector('.item-action-menu')).toBeTruthy();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true, cancelable: true })); refresh(); refresh();
    expect(windows.isOpen('inventory')).toBeFalse();
    expect(document.querySelector('.item-action-menu')).toBeNull();
  });

  it('leaves the page that has its own grid, and comes back open where it was', async () => {
    const grids = () => document.querySelectorAll('#inventory-drop-list').length;
    windows.move('inventory', { x: 222, y: 111 }); await settle();
    expect(grids()).toBe(1);
    windows.setPath('/play/market'); await settle();
    expect(grids()).toBe(0);
    windows.setPath('/play/grind'); await settle();
    expect(grids()).toBe(1);
    expect(getComputedStyle(bag()).visibility).toBe('visible');
    expect(bag().getBoundingClientRect().left).toBe(222);
  });
});

describe('Hunger help without food', () => {
  it('opens the bag, going back to the game first from another page', () => {
    localStorage.removeItem('nanommo.windows.v1');
    const router = { navigateByUrl: jasmine.createSpy('navigateByUrl').and.resolveTo(true) };
    TestBed.configureTestingModule({ imports: [HungerHelpComponent], providers: [
      { provide: GAME_WINDOWS, useValue: GAME_WINDOW_DEFS }, { provide: Router, useValue: router },
      { provide: InventoryStore, useValue: { items: signal([]) } }, { provide: CharacterStore, useValue: { character: signal(null) } },
      { provide: CatalogService, useValue: { item: () => undefined, itemName: () => '' } }, { provide: LocaleService, useValue: { t: (text: string) => text } },
    ] });
    const windows = TestBed.inject(GameWindowsStore), fixture = TestBed.createComponent(HungerHelpComponent);
    const click = () => { fixture.detectChanges(); (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find((button) => button.textContent!.includes('Open inventory'))!.click(); };
    windows.setPath('/play/grind'); windows.close('inventory'); click();
    expect(windows.isOpen('inventory')).toBeTrue();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    windows.setPath('/play/market'); windows.close('inventory'); click();
    expect(windows.isOpen('inventory')).toBeTrue();
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/play/grind');
    localStorage.removeItem('nanommo.windows.v1');
  });
});
