import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, NEVER, of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { GAME_WINDOWS, GameWindowsStore } from '../../core/game-windows.store';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { GameSocketService } from '../../core/game.socket.service';
import { GmTeleportStore } from '../../core/gm-teleport.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';
import { TownStore } from '../../core/town.store';
import { VendorStore } from '../../core/vendor.store';
import { CharacterFaceService } from './arena/character-face.service';
import { MapBoard } from './components';
import { FIRST_HUNT_MAP } from './first-trip';
import { GrindComponent } from './grind.component';
import { GAME_WINDOW_DEFS } from './windows/game-window-defs';

const field = (id: string, x: number, y: number) => ({ id, name: id, type: 'grind', coordinates: { x, y } });

/** The whole Play centre: canvas, selectors and chat, with the 2D map showing. */
function setup(narrow = false, currentMapId = 'field') {
  let onMedia: (event: { matches: boolean }) => void = () => {};
  const media = { matches: narrow, addEventListener: (_: string, listener: typeof onMedia) => { onMedia = listener; }, removeEventListener: () => {} };
  const real = window.matchMedia.bind(window);
  spyOn(window, 'matchMedia').and.callFake((query: string) => query === '(max-width: 899px)' ? media as unknown as MediaQueryList : real(query));
  const maps = [field('field', 0, 0), field(FIRST_HUNT_MAP, 0, 1), field('south', 0, -6)];
  TestBed.configureTestingModule({ imports: [GrindComponent], providers: [
    { provide: ApiService, useValue: { get: (path: string) => of(path === '/maps' ? maps : []), post: () => NEVER, put: () => NEVER } },
    { provide: CharacterStore, useValue: { character: signal({ id: 'me', currentMapId, status: 'idle', level: 1, lastGrindStance: 'hunting', discoveredMapIds: maps.map((map) => map.id) }) } },
    { provide: BattleStore, useValue: { lastResolved: signal(null), active: signal(null), queue: signal([]), mapPresence: signal(null) } },
    { provide: InventoryStore, useValue: { items: signal([]), equipment: signal([]), draggedItemId: signal(null) } },
    { provide: PartyStore, useValue: { party: signal(null), battle: signal(null) } },
    { provide: TownStore, useValue: { isTown: () => false, selectedCharacter: signal(null) } },
    { provide: VendorStore, useValue: { selectedNpcId: signal(''), availableQuestNotifications: signal([]) } },
    { provide: GmTeleportStore, useValue: { enabled: signal(false), forCharacter: () => {} } },
    { provide: GameSocketService, useValue: { on: () => EMPTY, onConnectionState: () => EMPTY, emit: () => {}, connect: () => {} } },
    { provide: GAME_WINDOWS, useValue: GAME_WINDOW_DEFS },
    { provide: CharacterFaceService, useValue: { url: signal(null) } },
  ] });
  TestBed.inject(LocaleService).setLocale('en-US');
  TestBed.inject(GameWindowsStore).setPath('/play/grind');
  const fixture = TestBed.createComponent(GrindComponent);
  const host = fixture.nativeElement as HTMLElement;
  host.style.cssText = 'position:fixed;left:0;top:0;display:block;width:1100px;height:860px';
  fixture.detectChanges();
  const board = fixture.debugElement.query((node) => node.componentInstance instanceof MapBoard).componentInstance as MapBoard;
  return { fixture, host, board, el: (selector: string) => host.querySelector(selector) as HTMLElement, media: (matches: boolean) => { media.matches = matches; onMedia({ matches }); fixture.detectChanges(); } };
}
const rect = (element: Element) => element.getBoundingClientRect();

describe('Play layout', () => {
  it('fills the centre with the canvas, the chat over its bottom and the selectors under the map name', () => {
    const { host, el } = setup();
    const page = rect(el('.grind-page')), map = rect(el('.grind-map')), chat = rect(el('app-idle-chat')), controls = rect(el('.grind-controls'));
    expect([map.left, map.top, map.width, map.height]).toEqual([page.left, page.top, page.width, page.height]);
    expect([page.width, page.height]).toEqual([1100, 860]);
    expect([chat.left, chat.width, chat.height, chat.bottom]).toEqual([0, 1100, 198, 860]);
    expect(controls.width).toBe(331);
    expect(controls.top).toBeGreaterThanOrEqual(rect(el('.map-head h1')).bottom);
    expect(controls.bottom).toBeLessThan(300);
    // "The ground" for dropped items is the map: neither the chat nor the selectors may count as it.
    expect(el('app-idle-chat').closest('.grind-map')).toBeNull();
    expect(el('.grind-controls').closest('.grind-map')).toBeNull();
    expect(host.querySelector('app-inventory-grid')).toBeNull();
  });

  it('lets the pointer reach the canvas around the selectors, and the selectors themselves', () => {
    const { el, host } = setup();
    const at = (x: number, y: number) => document.elementFromPoint(x, y)!;
    const controls = rect(el('.grind-controls')), select = rect(el('select')), stance = rect(el('.grind-mode-select button'));
    expect(at(controls.right + 5, controls.top + 20).closest('.grind-map')).toBeTruthy();
    expect(at(controls.right - 5, stance.top + 20).closest('.grind-map')).withContext('beside the stances').toBeTruthy();
    expect(at(550, 430).closest('.grind-map')).toBeTruthy();
    expect(at(select.left + 20, select.top + 10).tagName).toBe('SELECT');
    expect(at(stance.left + 20, stance.top + 20).closest('.grind-mode-select button')).toBeTruthy();
    host.style.top = `${window.innerHeight - 860}px`; // the test browser may be shorter than the page
    expect(at(550, window.innerHeight - 60).closest('app-idle-chat')).toBeTruthy();
  });

  it('never takes the texts and the gaps of the selectors for the ground', () => {
    const { el, fixture } = setup();
    fixture.componentInstance.error.set('Could not change the gambit'); fixture.detectChanges();
    const party = TestBed.inject(PartyStore) as any;
    party.party.set({ id: 'p', leaderId: 'other', members: [{ characterId: 'me' }, { characterId: 'other' }] }); fixture.detectChanges();
    const buttons = Array.from(el('.grind-mode-select').querySelectorAll('.stance-tooltip-anchor')).map(rect);
    const points: [string, number, number][] = [['gap', (buttons[0].right + buttons[1].left) / 2, buttons[0].top + 20]];
    for (const text of ['.active-gambit-title', '.active-gambit small', '.stance-owner']) { const box = rect(el(text)); points.push([text, box.left + 10, box.top + box.height / 2]); }
    for (const [what, x, y] of points) expect(document.elementFromPoint(x, y)?.closest('.grind-controls')).withContext(what).toBeTruthy();
  });

  it('leaves the middle of a small canvas to the fight', () => {
    const { host, fixture, el } = setup();
    host.style.width = '660px'; fixture.detectChanges();
    expect(rect(el('.grind-controls')).right).toBeLessThan(660 * 0.4);
    const last = rect(el('.traveling-stance-anchor'));
    expect(last.right).toBeLessThanOrEqual(rect(el('.grind-controls')).right);
    expect(rect(el('.grind-mode-select button')).left).toBeLessThan(20);
  });

  it('does not zoom the map with the wheel over the chat', () => {
    const { el, board } = setup();
    el('app-idle-chat .chat-history').dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
    expect(board.zoom()).toBe(1);
    el('.viewport').dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
    expect(board.zoom()).toBeLessThan(1);
  });

  it('keeps the stacked page, with a framed chat below the canvas, on a narrow screen', () => {
    const { fixture, el, media } = setup();
    expect(fixture.componentInstance.chatInset()).toBe(198);
    expect(el('app-idle-chat').classList).toContain('arena-chat');
    media(true);
    expect(fixture.componentInstance.chatInset()).toBe(0);
    expect(el('app-idle-chat').classList).not.toContain('arena-chat');
    expect(el('.viewport').style.getPropertyValue('--canvas-bottom')).toBe('0px');
  });
});

describe('Map framing above the chat', () => {
  function framed(inset: number, currentMapId = 'field') {
    const all = setup(false, currentMapId);
    const board = TestBed.createComponent(MapBoard);
    board.componentRef.setInput('bottomInset', inset);
    board.nativeElement.style.cssText = 'position:fixed;left:0;top:0;display:block;width:702px;height:502px';
    board.detectChanges();
    all.fixture.destroy();
    return { board: board.componentInstance as any, fixture: board };
  }
  const drag = (board: any, dy: number) => { const p = board.clampCamera(board.cameraX(), board.cameraY() + dy); board.cameraY.set(p.y); return p.y; };

  it('reaches the bottom of the world above the chat, and centres the current map in the free part', () => {
    const { board, fixture } = framed(198);
    const tile = (id: string) => rect(fixture.nativeElement.querySelector(`[data-map-id="${id}"]`));
    const view = rect(fixture.nativeElement.querySelector('.viewport'));
    expect(view.height).toBe(502);
    expect(tile('field').top + 76.5 - view.top - 1).toBeCloseTo((500 - 198) / 2, 0);
    expect(tile('field').left + 76.5 - view.left - 1).toBeCloseTo(350, 0);
    expect(drag(board, 9999)).toBe(1989 - (500 - 198));
  });

  it('is framed as before with nothing over it', () => {
    const { board, fixture } = framed(0);
    const view = rect(fixture.nativeElement.querySelector('.viewport'));
    expect(rect(fixture.nativeElement.querySelector('[data-map-id="field"]')).top + 76.5 - view.top - 1).toBeCloseTo(250, 0);
    expect(drag(board, 9999)).toBe(1989 - 500);
  });

  it('keeps the first-trip hint out of the chat', () => {
    const { board } = framed(198);
    for (let y = 0; y <= 1989; y += 20) {
      board.cameraY.set(y);
      const at = board.tripHintAnchor();
      if (at) expect(at.top).withContext(`camera at ${y}`).toBeLessThan(302);
    }
  });

  it('keeps what it was showing in the middle when the chat appears or goes', () => {
    const { board, fixture } = framed(0);
    const middle = () => board.cameraY() + board.viewportHeight / 2, before = middle();
    fixture.componentRef.setInput('bottomInset', 198); fixture.detectChanges();
    expect(middle()).toBeCloseTo(before, 1);
    expect(fixture.nativeElement.querySelector('.viewport').style.getPropertyValue('--canvas-bottom')).toBe('198px');
  });

  it('moves the map messages and the hints up with it', () => {
    const { board, fixture } = framed(198);
    board.error.set('No route'); fixture.detectChanges();
    const view = rect(fixture.nativeElement.querySelector('.viewport')), message = rect(fixture.nativeElement.querySelector('.map-error'));
    expect(view.height).withContext('a message does not resize the canvas').toBe(502);
    expect(message.bottom).toBeLessThanOrEqual(view.bottom - 198);
    expect(message.top).toBeGreaterThan(view.top + 200);
    const meta = rect(fixture.nativeElement.querySelector('.map-meta')), buttons = rect(fixture.nativeElement.querySelector('.map-buttons'));
    expect(meta.top).toBeGreaterThanOrEqual(buttons.bottom);
    expect(view.right - meta.right).toBeLessThan(25);
    // The gauge and "Players in map" both end above the bag's first place (170 px down).
    fixture.nativeElement.querySelector('.map-meta').insertAdjacentHTML('afterbegin', '<div style="height:27px;width:220px"></div>');
    const players = fixture.nativeElement.querySelector('.map-meta > span') as HTMLElement;
    expect(getComputedStyle(players).fontSize).toBe('18px');
    expect(rect(players).bottom - view.top).toBeLessThanOrEqual(170);
  });
});
