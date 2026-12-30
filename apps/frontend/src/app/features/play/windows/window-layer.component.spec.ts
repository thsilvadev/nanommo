import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GAME_WINDOWS, GameWindowDef, GameWindowId, GameWindowsStore } from '../../../core/game-windows.store';
import { CharacterStore, InventoryStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { WindowLayerComponent } from './window-layer.component';

@Component({ standalone: true, template: '<p class="content">content</p>' })
class ContentStub {}

const BAG = 'inventory' as GameWindowId, NOTES = 'notes' as GameWindowId;

describe('WindowLayerComponent', () => {
  let fixture: ComponentFixture<WindowLayerComponent>;
  let store: GameWindowsStore;
  let dragged: ReturnType<typeof signal<string | null>>;
  let load: jasmine.Spy;
  const extra: HTMLElement[] = [];

  const win = (id: GameWindowId) => fixture.nativeElement.querySelector(`[data-window-id="${id}"]`) as HTMLElement | null;
  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  const press = (key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event); fixture.detectChanges(); return event;
  };
  const pointer = (target: Element, type: string, x: number, y: number) =>
    { target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: x, clientY: y })); fixture.detectChanges(); };

  beforeEach(async () => {
    localStorage.removeItem('nanommo.windows.v1');
    dragged = signal<string | null>(null);
    load = jasmine.createSpy('load').and.callFake(() => Promise.resolve(ContentStub));
    const def = (id: GameWindowId, over: Partial<GameWindowDef>): GameWindowDef => ({
      id, title: 'Inventory', key: 'b', icon: '', width: 260, openByDefault: true, keepMounted: true,
      availableOn: (path) => path === '/play/grind', defaultPosition: (canvas, width) => ({ x: canvas.right - width - 16, y: canvas.top + 30 }), load, ...over,
    });
    TestBed.configureTestingModule({ imports: [WindowLayerComponent], providers: [
      { provide: GAME_WINDOWS, useValue: [def(BAG, {}), def(NOTES, { key: 'n', keepMounted: false, openByDefault: false })] },
      { provide: InventoryStore, useValue: { draggedItemId: dragged } },
      { provide: CharacterStore, useValue: { character: signal({ inventoryCapacity: 80 }) } },
      { provide: LocaleService, useValue: { t: (text: string) => text } },
    ] });
    store = TestBed.inject(GameWindowsStore);
    store.setPath('/play/grind');
    fixture = TestBed.createComponent(WindowLayerComponent);
    fixture.componentRef.setInput('canvas', () => new DOMRect(100, 50, 600, 500));
    await settle();
  });
  afterEach(() => { extra.splice(0).forEach((element) => element.remove()); localStorage.removeItem('nanommo.windows.v1'); });

  const place = (id: GameWindowId) => ({ x: parseFloat(win(id)!.style.left), y: parseFloat(win(id)!.style.top) });

  it('opens at the default place in the canvas, then where the player left it, always in reach', () => {
    expect(place(BAG)).toEqual({ x: 100 + 600 - 260 - 16, y: 80 });
    store.move(BAG, { x: 40, y: 60 }); fixture.detectChanges();
    expect(place(BAG)).toEqual({ x: 40, y: 60 });
    store.move(BAG, { x: 99999, y: 99999 }); fixture.detectChanges();
    expect(place(BAG)).toEqual({ x: window.innerWidth - 80, y: window.innerHeight - 40 });
  });

  it('gives a window whose size follows the account the width of its slots', () => {
    store.defs[0].widthFor = (slots) => slots.inventory * 4; store.setPath('/play'); store.setPath('/play/grind'); fixture.detectChanges();
    expect(win(BAG)!.style.width).toBe('320px');
  });

  it('keeps a keepMounted window in the DOM, hidden, while closed; drops the others', async () => {
    expect(getComputedStyle(win(BAG)!).visibility).toBe('visible');
    store.close(BAG); fixture.detectChanges();
    expect(win(BAG)!.querySelector('.content')).toBeTruthy();
    expect(getComputedStyle(win(BAG)!).visibility).toBe('hidden');
    expect(win(NOTES)).toBeNull();
    store.open(NOTES); await settle();
    expect(win(NOTES)!.querySelector('.content')).toBeTruthy();
    store.close(NOTES); fixture.detectChanges();
    expect(win(NOTES)).toBeNull();
  });

  it('draws nothing on a page where the window is not available', () => {
    store.setPath('/play/market'); fixture.detectChanges();
    expect(win(BAG)).toBeNull();
    press('b');
    expect(store.isOpen(BAG)).withContext('its key is off there too').toBeTrue();
  });

  it('is dragged by the title bar with left/top, and remembers the place on release', () => {
    const bar = win(BAG)!.querySelector('.game-window__bar')!, from = place(BAG);
    pointer(bar, 'pointerdown', 500, 100);
    pointer(bar, 'pointermove', 470, 120);
    pointer(bar, 'pointermove', 550, 130);
    expect(place(BAG)).toEqual({ x: from.x + 50, y: from.y + 30 });
    expect(store.position(BAG)).toBeNull();
    pointer(bar, 'pointerup', 550, 130);
    expect(store.position(BAG)).toEqual({ x: from.x + 50, y: from.y + 30 });
    pointer(bar, 'pointermove', 100, 100);
    expect(place(BAG)).toEqual({ x: from.x + 50, y: from.y + 30 });
    for (let element: Element | null = win(BAG); element; element = element.parentElement) {
      const style = getComputedStyle(element);
      expect([style.transform, style.filter, style.contain, style.willChange]).withContext(element.className || element.tagName).toEqual(['none', 'none', 'none', 'auto']);
    }
  });

  it('gives a window that fills phones the whole width below 600 px, and its own width above', () => {
    const def = TestBed.inject(GAME_WINDOWS)[0];
    def.fillsPhone = true;
    const width = spyOnProperty(window, 'innerWidth').and.returnValue(390);
    window.dispatchEvent(new Event('resize')); fixture.detectChanges();
    expect([win(BAG)!.style.width, win(BAG)!.style.left]).toEqual(['390px', '0px']);
    width.and.returnValue(1200);
    window.dispatchEvent(new Event('resize')); fixture.detectChanges();
    expect(win(BAG)!.style.width).toBe('260px');
  });

  it('closes on × without moving', () => {
    const close = win(BAG)!.querySelector('.game-window__close') as HTMLButtonElement, from = place(BAG);
    pointer(close, 'pointerdown', 500, 100); pointer(close, 'pointermove', 550, 150); pointer(close, 'pointerup', 550, 150);
    expect(place(BAG)).toEqual(from);
    close.click(); fixture.detectChanges();
    expect(store.isOpen(BAG)).toBeFalse();
  });

  it('comes to the front when pressed anywhere', async () => {
    store.open(NOTES); await settle();
    const z = (id: GameWindowId) => Number(getComputedStyle(win(id)!).zIndex);
    expect(z(NOTES)).toBeGreaterThan(z(BAG));
    pointer(win(BAG)!.querySelector('.content')!, 'pointerdown', 1, 1);
    expect(z(BAG)).toBeGreaterThan(z(NOTES));
  });

  it('comes back in reach when the browser shrinks, and returns when it grows', () => {
    const wide = spyOnProperty(window, 'innerWidth', 'get').and.returnValue(2000);
    window.dispatchEvent(new Event('resize')); fixture.detectChanges();
    store.move(BAG, { x: 1700, y: 60 }); fixture.detectChanges();
    expect(place(BAG).x).toBe(1700);
    wide.and.returnValue(800);
    window.dispatchEvent(new Event('resize')); fixture.detectChanges();
    expect(place(BAG).x).toBe(720);
    expect(store.position(BAG)).toEqual({ x: 1700, y: 60 });
    wide.and.returnValue(2000);
    window.dispatchEvent(new Event('resize')); fixture.detectChanges();
    expect(place(BAG).x).toBe(1700);
  });

  it('toggles with its key, in either case', () => {
    expect(press('b').defaultPrevented).toBeTrue();
    expect(store.isOpen(BAG)).toBeFalse();
    press('B');
    expect(store.isOpen(BAG)).toBeTrue();
    press('Escape');
    expect(store.isOpen(BAG)).withContext('Escape leaves windows open').toBeTrue();
  });

  it('ignores its key while typing, with modifiers, held down, already handled, mid-drag or under a dialog', () => {
    const add = <T extends HTMLElement>(element: T): T => { extra.push(element); document.body.appendChild(element); return element; };
    const stays = (why: string) => expect(store.isOpen(BAG)).withContext(why).toBeTrue();
    press('b', {}, add(document.createElement('input'))); stays('typing');
    press('b', {}, add(document.createElement('select'))); stays('select');
    press('b', { ctrlKey: true }); press('b', { altKey: true }); press('b', { metaKey: true }); stays('modifier');
    press('b', { repeat: true }); stays('held down');
    const handled = add(document.createElement('div')); handled.addEventListener('keydown', (event) => event.preventDefault());
    press('b', {}, handled); stays('handled');
    dragged.set('sword'); press('b'); stays('dragging'); dragged.set(null);
    const dialog = add(document.createElement('div')); dialog.setAttribute('aria-modal', 'true');
    press('b'); stays('dialog'); dialog.remove();
    fixture.componentRef.setInput('keys', false); press('b'); stays('keys off'); fixture.componentRef.setInput('keys', true);
    press('b');
    expect(store.isOpen(BAG)).toBeFalse();
  });

  it('tries again on the next open when the content could not be loaded', async () => {
    load.and.returnValues(Promise.reject(new Error('offline')), Promise.resolve(ContentStub));
    store.open(NOTES); await settle();
    expect(win(NOTES)!.querySelector('.content')).toBeNull();
    store.close(NOTES); await settle();
    store.open(NOTES); await settle();
    expect(win(NOTES)!.querySelector('.content')).toBeTruthy();
  });
});
