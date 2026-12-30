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
import { GamePreloadService } from './game-preload.service';
import { TownStore } from '../../core/town.store';
import { VendorStore } from '../../core/vendor.store';
import { QuestGuideStore } from '../../core/quest-guide.store';
import { CharacterFaceService } from './arena/character-face.service';
import { MapBoard } from './components';
import { FIRST_HUNT_MAP } from './first-trip';
import { GrindComponent } from './grind.component';
import { ZOOM_MIN, maxZoom } from './world-map/world-zoom';
import { GAME_WINDOW_DEFS } from './windows/game-window-defs';

const field = (id: string, x: number, y: number) => ({ id, name: id, type: 'grind', coordinates: { x, y } });
afterEach(() => localStorage.removeItem('nanommo.chat.open'));

/** The whole Play centre: canvas, selectors and chat, with the 2D map showing. */
function setup(narrow = false, currentMapId = 'field') {
  let onMedia: (event: { matches: boolean }) => void = () => {};
  const media = { matches: narrow, addEventListener: (_: string, listener: typeof onMedia) => { onMedia = listener; }, removeEventListener: () => {} };
  const real = window.matchMedia.bind(window);
  spyOn(window, 'matchMedia').and.callFake((query: string) => query === '(max-width: 899px)' ? media as unknown as MediaQueryList : real(query));
  const maps = [field('field', 0, 0), field(FIRST_HUNT_MAP, 0, 1), field('south', 0, -6), field('corner', -6, 5)];
  TestBed.configureTestingModule({ imports: [GrindComponent], providers: [
    { provide: ApiService, useValue: { get: (path: string) => of(path === '/maps' ? maps : []), post: () => NEVER, put: () => NEVER } },
    { provide: CharacterStore, useValue: { character: signal({ id: 'me', currentMapId, status: 'idle', level: 1, lastGrindStance: 'hunting', discoveredMapIds: maps.map((map) => map.id) }) } },
    { provide: BattleStore, useValue: { lastResolved: signal(null), active: signal(null), queue: signal([]), mapPresence: signal(null) } },
    { provide: InventoryStore, useValue: { items: signal([]), equipment: signal([]), draggedItemId: signal(null) } },
    { provide: PartyStore, useValue: { party: signal(null), battle: signal(null), loaded: signal(true) } },
    { provide: TownStore, useValue: { isTown: () => false, selectedCharacter: signal(null) } },
    { provide: VendorStore, useValue: { selectedNpcId: signal(''), talks: signal(0), availableQuestNotifications: signal([]) } },
    { provide: QuestGuideStore, useValue: { marks: signal({}), active: signal([]), offered: signal([]), firstWeapon: signal(null) } },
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
  it('fills the centre with the canvas, the chat over its bottom, the stances under the map name and the gambit select over the chat', () => {
    const { host, el } = setup();
    const page = rect(el('.grind-page')), map = rect(el('.grind-map')), chat = rect(el('app-idle-chat')), controls = rect(el('.grind-controls'));
    expect([map.left, map.top, map.width, map.height]).toEqual([page.left, page.top, page.width, page.height]);
    expect([page.width, page.height]).toEqual([1100, 860]);
    expect([chat.left, chat.width, chat.height, chat.bottom]).toEqual([0, 1100, 198, 860]);
    expect(rect(el('.active-gambit select')).width).toBe(200);
    expect(rect(el('.grind-mode-select')).top).toBeGreaterThanOrEqual(rect(el('.map-head h1')).bottom);
    expect(rect(el('.grind-mode-select')).top - rect(el('.map-head h1')).bottom).toBeLessThan(24);
    expect(controls.bottom).toBeLessThan(200);
    expect(rect(el('.active-gambit')).bottom).toBeLessThanOrEqual(chat.top);
    expect(chat.top - rect(el('.active-gambit')).bottom).toBeLessThan(20);
    expect(el('.active-gambit').closest('.grind-map')).toBeNull();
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
    fixture.componentInstance.error.set('Could not change the gambit'); fixture.componentInstance.stanceError.set('Unable to change stance'); fixture.detectChanges();
    const party = TestBed.inject(PartyStore) as any;
    party.party.set({ id: 'p', leaderId: 'other', members: [{ characterId: 'me' }, { characterId: 'other' }] }); fixture.detectChanges();
    const buttons = Array.from(el('.grind-mode-select').querySelectorAll('.stance-tooltip-anchor')).map(rect);
    const points: [string, number, number][] = [['gap', (buttons[0].right + buttons[1].left) / 2, buttons[0].top + 20]];
    for (const text of ['.active-gambit small', '.stance-owner', '.stance-error']) { const box = rect(el(text)); points.push([text, box.left + 10, box.top + box.height / 2]); }
    for (const [what, x, y] of points) expect(document.elementFromPoint(x, y)?.closest('.grind-controls, .active-gambit')).withContext(what).toBeTruthy();
  });

  it('leaves the middle of a small canvas to the fight', () => {
    const { host, fixture, el } = setup();
    host.style.width = '660px'; fixture.detectChanges();
    expect(rect(el('.grind-controls')).right).toBeLessThan(660 * 0.4);
    const last = rect(el('.traveling-stance'));
    expect(last.right).toBeLessThanOrEqual(rect(el('.grind-controls')).right);
    expect(rect(el('.grind-mode-select button')).left).toBeLessThan(20);
  });

  it('has the camera toggle under the stances, in the arena only', () => {
    const { el, board, fixture } = setup();
    expect(el('app-arena-camera-selector')).withContext('2D map').toBeNull();
    board.setArenaMode('arena'); fixture.detectChanges();
    const camera = rect(el('.grind-controls app-arena-camera-selector button')), stances = rect(el('.grind-mode-select'));
    expect(camera.top).toBeGreaterThan(stances.bottom);
    expect(camera.top - stances.bottom).toBeLessThan(24);
    expect(camera.left).toBe(stances.left);
    expect(document.querySelectorAll('app-arena-camera-selector').length).toBe(1);
    expect(document.elementFromPoint(camera.left + 20, camera.top + 20)?.closest('app-arena-camera-selector')).toBeTruthy();
  });

  it('puts the gambit select right above the gambit cards of the arena, and follows the chat', () => {
    const { el, board, fixture } = setup();
    const gap = () => rect(el('app-idle-chat')).top - rect(el('.active-gambit')).bottom;
    board.setArenaMode('arena'); fixture.detectChanges();
    // The row in the corner: 12 px up, cards of up to 46 x 1.22 px, 7 px under them; a lit card rises 9 px.
    const cardsTop = 12 + 7 + 46 * 1.22 + 9;
    expect(gap()).toBeGreaterThanOrEqual(cardsTop);
    expect(gap()).toBeLessThan(cardsTop + 12);
    const open = gap();
    fixture.componentInstance.setChatOpen(false); fixture.detectChanges();
    expect(gap()).toBeCloseTo(open, 0);
    board.setArenaMode('map'); fixture.detectChanges();
    expect(gap()).withContext('no cards over the map').toBeLessThan(20);
  });

  it('keeps the map hints above the gambit select', () => {
    const { el } = setup();
    const probe = document.createElement('div'); el('.viewport').append(probe);
    probe.style.cssText = 'position:absolute;bottom:calc(var(--canvas-bottom) + .75rem + var(--map-corner-room));height:10px';
    expect(rect(probe).bottom).toBeLessThanOrEqual(rect(el('.active-gambit')).top);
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

describe('Selectors', () => {
  it('shows every stance at full strength, under the map name', () => {
    const { el, host } = setup();
    const title = rect(el('.map-head h1')), discs = Array.from(host.querySelectorAll('.stance-disc'));
    expect(discs.length).toBe(3);
    expect(Math.abs(rect(discs[0]).left - title.left)).toBeLessThan(3);
    for (const disc of discs) {
      expect(rect(disc).top).toBe(rect(discs[0]).top);
      for (let node: Element | null = disc; node && node !== host; node = node.parentElement) expect(getComputedStyle(node).opacity).toBe('1');
    }
  });

  it('gives the stances another colour than the window buttons', () => {
    const { el } = setup();
    const background = (selector: string) => getComputedStyle(el(selector)).backgroundImage;
    expect(background('[data-stance="Gathering"] .stance-disc')).not.toBe(background('app-window-button button'));
    expect(background('[data-stance="Hunting"] .stance-disc')).not.toBe(background('[data-stance="Gathering"] .stance-disc'));
  });

  it('says that you are trying to flee, with its capitals', () => {
    const { board, el, fixture } = setup();
    board.mapTransitionPending.set(true); fixture.detectChanges();
    const message = el('.map-feedback');
    expect(message.textContent).toBe('Trying to flee the battle and continue your journey…');
    expect(getComputedStyle(message).textTransform).toBe('none');
  });

  it('Travel opens the world map and says how to travel', () => {
    const { el, board } = setup();
    board.setArenaMode('arena');
    el('.traveling-stance').click();
    expect(board.viewMode()).toBe('map');
    expect(el('#traveling-stance-tooltip').querySelector('span')!.textContent!.trim()).toMatch(/^Click on a region on the map to travel to it\./);
  });
});

describe('The M key', () => {
  const ready = () => { const view = setup(); TestBed.inject(GamePreloadService).ready.set(true); return view; };
  const press = (target: EventTarget = document.body, extra: KeyboardEventInit = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true, ...extra }));

  it('opens and closes the world map, with Caps Lock too', () => {
    const { board } = ready();
    board.setArenaMode('arena');
    press(); expect(board.viewMode()).toBe('map');
    press(document.body, { key: 'M' }); expect(board.viewMode()).toBe('arena');
  });

  it('in a town goes between the map and the town', () => {
    const { board } = ready();
    (TestBed.inject(TownStore) as any).isTown = () => true;
    const store = TestBed.inject(CharacterStore) as any; store.character.update((c: any) => ({ ...c, currentMapId: 'south' })); // the scene itself is not drawn here
    expect(board.viewMode()).toBe('town');
    press(); expect(board.viewMode()).toBe('map');
    press(); expect(board.viewMode()).toBe('town');
  });

  it('waits for the loading screen', () => {
    const { board } = setup();
    board.setArenaMode('arena');
    press(); expect(board.viewMode()).toBe('arena');
  });

  it('is a letter while writing, and nothing with Ctrl, held down or behind a dialog', () => {
    const { host, board } = ready();
    board.setArenaMode('arena');
    press(host.querySelector('.chat-compose input')!); press(document.body, { ctrlKey: true }); press(document.body, { repeat: true });
    const dialog = document.createElement('div'); dialog.setAttribute('aria-modal', 'true'); document.body.append(dialog);
    press(); dialog.remove();
    expect(board.viewMode()).toBe('arena');
  });
});

describe('Closing the chat', () => {
  const toggle = (host: HTMLElement) => host.querySelector('.chat-toggle') as HTMLButtonElement;
  const input = (host: HTMLElement) => host.querySelector('.chat-compose input') as HTMLInputElement;
  const enter = (target: EventTarget, extra: KeyboardEventInit = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...extra }));

  it('leaves its title and field, gives the room to the canvas and is remembered', () => {
    const { host, fixture, el } = setup();
    expect(toggle(host).textContent!.trim()).toBe('▼');
    toggle(host).click(); fixture.detectChanges();
    expect(toggle(host).textContent!.trim()).toBe('▲');
    expect(toggle(host).getAttribute('aria-expanded')).toBe('false');
    const chat = rect(el('app-idle-chat'));
    expect([chat.height, chat.bottom]).toEqual([64, 860]);
    expect(el('.viewport').style.getPropertyValue('--canvas-bottom')).toBe('64px');
    expect(getComputedStyle(el('.chat-history')).display).toBe('none');
    expect(host.querySelector('.chat-controls')).toBeNull();
    expect(rect(input(host)).bottom).toBeLessThanOrEqual(chat.bottom);
    expect(rect(el('.chat-title-group')).bottom).toBeLessThanOrEqual(rect(input(host)).top);
    expect(localStorage.getItem('nanommo.chat.open')).toBe('false');
  });

  it('opens when the player starts to write, without losing the text or the focus', () => {
    localStorage.setItem('nanommo.chat.open', 'false');
    const { host, fixture } = setup();
    input(host).focus(); fixture.detectChanges();
    expect(fixture.componentInstance.chatInset()).toBe(64);
    input(host).value = 'o'; input(host).dispatchEvent(new Event('input', { bubbles: true })); fixture.detectChanges();
    expect(fixture.componentInstance.chatInset()).toBe(198);
    expect(input(host).value).toBe('o');
    expect(document.activeElement).toBe(input(host));
  });

  it('Enter goes to the field and Esc leaves it; other keys, dialogs and fields keep theirs', () => {
    const { host, el } = setup();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    enter(el('.active-gambit select')); enter(document.body, { ctrlKey: true });
    const dialog = document.createElement('div'); dialog.setAttribute('aria-modal', 'true'); document.body.append(dialog);
    enter(document.body); dialog.remove();
    expect(document.activeElement).not.toBe(input(host));
    enter(document.body);
    expect(document.activeElement).toBe(input(host));
    input(host).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).not.toBe(input(host));
  });

  it('Enter after a mouse click goes to the chat; on a button reached with Tab it presses the button', () => {
    const { host, el } = setup();
    const button = el('.traveling-stance');
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); button.focus(); enter(button);
    expect(document.activeElement).toBe(input(host));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); button.focus();
    expect(enter(button)).withContext('not prevented').toBeTrue();
    expect(document.activeElement).toBe(button);
  });

  it('has no button on a narrow screen, where the chat sits below the canvas', () => {
    localStorage.setItem('nanommo.chat.open', 'false');
    const { host, el } = setup(true);
    expect(toggle(host)).toBeNull();
    expect(getComputedStyle(el('.chat-history')).display).not.toBe('none');
  });
});

describe('Clouds around the world map', () => {
  it('lets a place in the corner be dragged clear of the selectors', () => {
    const { host, fixture, board, el } = setup();
    const corner = host.querySelector('[data-map-id="corner"]')!, b = board as any;
    const p = b.clampCamera(-9999, -9999); b.cameraX.set(p.x); b.cameraY.set(p.y); fixture.detectChanges();
    expect(rect(corner).left).toBeGreaterThan(rect(el('.grind-controls')).right);
    expect(rect(corner).top).toBeGreaterThan(rect(el('.grind-mode-select')).bottom);
  });

  it('carries the mist past the edge beside hidden places only', () => {
    const { fixture, board, host } = setup();
    const b = board as any, mist = (col: number, row: number) => Array.from(host.querySelectorAll<HTMLElement>('.fog-cell')).some((cell) => cell.style.left === `${col * 153}px` && cell.style.top === `${row * 153}px`);
    b.maps = [...b.maps, field('nw', -7, 6)]; b.discovered = new Set(['nw']); fixture.detectChanges();
    expect(mist(0, 0)).toBeFalse();
    expect(mist(-1, 0)).withContext('beside a place in sight').toBeFalse();
    expect(mist(-1, 5)).toBeTrue();
    expect(mist(7, 13)).toBeTrue();
    const order = Array.from(host.querySelectorAll<HTMLElement>('.fog-cell')).map((cell) => parseFloat(cell.style.top) * 100 + parseFloat(cell.style.left));
    expect(order).withContext('each cloud over the ones before it').toEqual([...order].sort((a, b) => a - b));
  });

  it('gives the chat a backdrop over the bright map, none over the scene', () => {
    const { fixture, board, el } = setup();
    board.setArenaMode('map'); fixture.detectChanges();
    expect(getComputedStyle(el('.idle-chat')).backgroundImage).toContain('gradient');
    board.setArenaMode('arena'); fixture.detectChanges();
    expect(getComputedStyle(el('.idle-chat')).backgroundImage).toBe('none');
  });

  it('covers the whole canvas at every edge and zoom', () => {
    const { fixture, board, el } = setup();
    const b = board as any, view = rect(el('.viewport'));
    for (const zoom of [ZOOM_MIN, 1, maxZoom(1100, 662)]) for (const at of [-99999, 99999]) {
      b.zoom.set(zoom); const p = b.clampCamera(at, at, zoom); b.cameraX.set(p.x); b.cameraY.set(p.y); fixture.detectChanges();
      const clouds = rect(el('.map-clouds'));
      expect(clouds.left <= view.left && clouds.top <= view.top && clouds.right >= view.right && clouds.bottom >= view.bottom).withContext(`zoom ${zoom}, ${at}`).toBeTrue();
    }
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
    expect(drag(board, 9999)).withContext('with room to spare').toBe(1989 - (500 - 198) + 180);
  });

  it('is framed as before with nothing over it', () => {
    const { board, fixture } = framed(0);
    const view = rect(fixture.nativeElement.querySelector('.viewport'));
    expect(rect(fixture.nativeElement.querySelector('[data-map-id="field"]')).top + 76.5 - view.top - 1).toBeCloseTo(250, 0);
    expect(drag(board, 9999)).toBe(1989 - 500 + 180);
  });

  it('keeps the first-trip hint out of the chat', () => {
    const { board } = framed(198);
    for (let y = 0; y <= 1989; y += 20) {
      board.cameraY.set(y);
      const at = board.tripHintAnchor();
      if (at) expect(at.top).withContext(`camera at ${y}`).toBeLessThan(302);
    }
  });

  it('has the quest panel against the round buttons', () => {
    const { fixture } = framed(0);
    const buttons = rect(fixture.nativeElement.querySelector('.map-buttons')), panel = rect(fixture.nativeElement.querySelector('app-quest-tracker'));
    expect(buttons.left - panel.right).toBeGreaterThanOrEqual(0);
    expect(buttons.left - panel.right).toBeLessThanOrEqual(8);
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
    expect(meta.right).toBeLessThanOrEqual(buttons.left);
    expect(view.right - meta.right).toBeLessThan(120);
    // The gauge and the players button both end above the bag's first place (116 px down), where they fit beside the map's name.
    if (window.innerWidth <= 1340) return;
    fixture.nativeElement.querySelector('.map-meta').insertAdjacentHTML('afterbegin', '<div style="height:27px;width:220px"></div>');
    const players = fixture.nativeElement.querySelector('app-players-button button') as HTMLElement;
    expect(rect(players).bottom - view.top).toBeLessThanOrEqual(116);
  });

  describe('world map zoom', () => {
    const wheel = (el: HTMLElement, deltaY: number, x: number, y: number) => el.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    it('opens as today, keeps what is under the mouse in place, and stops when one map almost fills the canvas', () => {
      const { board, el } = setup(), under = () => [board.cameraX() + 500 / board.zoom(), board.cameraY() + 300 / board.zoom()];
      expect(board.zoom()).toBe(1);
      const view = rect(el('.viewport')), at = under();
      for (let i = 0; i < 6; i++) wheel(el('.viewport'), -100, view.left + 500, view.top + 300);
      expect(under()[0]).toBeCloseTo(at[0], 1); expect(under()[1]).toBeCloseTo(at[1], 1);
      for (let i = 0; i < 30; i++) wheel(el('.viewport'), -100, view.left + 500, view.top + 300);
      expect(board.zoom()).toBeCloseTo(0.9 * (view.height - 2 - 198) / 153, 1);
      for (let i = 0; i < 60; i++) wheel(el('.viewport'), 100, view.left + 500, view.top + 300);
      expect(board.zoom()).toBe(0.5);
    });

    it('lets Chrome draw the map again at each zoom: will-change would keep the first drawing and stretch it, blurred', () => {
      expect(getComputedStyle(setup().el('.world')).willChange).toBe('auto');
    });

    it('a smaller canvas brings the zoom back inside its limit', () => {
      const { board, host, fixture } = setup();
      board.zoom.set(maxZoom(1100, 660));
      host.style.height = '560px'; fixture.detectChanges(); board.onWindowResize();
      expect(board.zoom()).toBeCloseTo(maxZoom(1098, 360), 1);
    });

    it('on a low laptop with the chat open, going up to a map still shows its people', async () => {
      const { board, host, fixture } = setup();
      host.style.height = '528px'; fixture.detectChanges(); board.onWindowResize();
      expect(board.mapSize().height).toBeLessThan(335);
      board.zoomToTile('field'); await new Promise((r) => setTimeout(r, 420)); fixture.detectChanges();
      expect(host.querySelector('app-world-dots')).toBeTruthy();
    });

    it('one finger drags the map, though the browser takes the touch from the tile under it', () => {
      const { board, el } = setup(), view = rect(el('.viewport')), tile = el('.map-tile'), viewport = el('.viewport');
      const finger = (type: string, target: HTMLElement, x: number, id = 1) => target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: view.top + 300, bubbles: true }));
      spyOn(viewport, 'setPointerCapture').and.callFake(() => { finger('lostpointercapture', tile, 500); });
      board.zoom.set(2.5);
      finger('pointerdown', tile, 500); finger('pointermove', tile, 490);
      const from = board.cameraX(); finger('pointermove', viewport, 400);
      expect(board.cameraX() - from).toBeCloseTo(90 / 2.5, 0);
      finger('lostpointercapture', viewport, 400); const stopped = board.cameraX(); finger('pointermove', viewport, 300);
      expect(board.cameraX()).toBe(stopped);
    });

    it('goes up to a map, but not when a drag ends over its pin', async () => {
      const { board, el } = setup(), view = rect(el('.viewport'));
      const pointer = (type: string, x: number) => el('.viewport').dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: view.top + 300, bubbles: true }));
      spyOn(el('.viewport'), 'setPointerCapture'); spyOn(el('.viewport'), 'hasPointerCapture').and.returnValue(false);
      pointer('pointerdown', 300); pointer('pointermove', 340); pointer('pointerup', 340);
      board.zoomToTile('field'); await new Promise((r) => setTimeout(r, 60));
      expect(board.zoom()).toBe(1);
      await new Promise((r) => setTimeout(r, 260));
      board.zoomToTile('field'); await new Promise((r) => setTimeout(r, 420));
      expect(board.zoom()).toBeGreaterThan(2.5);
      expect(board.cameraX() + (view.width - 2) / 2 / board.zoom()).toBeCloseTo(7.5 * 153, 0);
    });

    it('two fingers zoom on a touch screen, and lifting them is not a click', () => {
      const { board, el } = setup(), view = rect(el('.viewport')), y = view.top + 300;
      const finger = (type: string, id: number, x: number) => el('.viewport').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
      finger('pointerdown', 1, 400); finger('pointerdown', 2, 500); finger('pointermove', 2, 600);
      expect(board.zoom()).toBeCloseTo(2, 1);
      finger('pointerup', 2, 600); finger('pointerup', 1, 400);
      const travel = spyOn(board, 'enter'); (el('.map-tile') as HTMLButtonElement).click();
      expect(travel).not.toHaveBeenCalled();
    });

    it('shows people from mid distance on, and travelling still works up close', async () => {
      const { board, fixture, host, el } = setup();
      expect(host.querySelector('app-world-players')).toBeTruthy();
      const view = rect(el('.viewport')), step = (deltaY: number) => { wheel(el('.viewport'), deltaY, view.left + 500, view.top + 300); fixture.detectChanges(); };
      for (let i = 0; i < 20; i++) step(100);
      expect(host.querySelector('app-world-players')).withContext('all the way out: the clean map').toBeNull();
      step(-100); expect(host.querySelector('app-world-pins')).withContext('one step in').toBeTruthy();
      board.zoom.set(3); fixture.detectChanges(); expect(host.querySelector('app-world-dots')).toBeTruthy();
      const travel = spyOn(board, 'enter'); (el(`[data-map-id="${FIRST_HUNT_MAP}"]`) as HTMLButtonElement).click();
      expect(travel).toHaveBeenCalledOnceWith(FIRST_HUNT_MAP);
      expect(rect(el('.location-pin')).width).withContext('the marker does not grow with the map').toBeCloseTo(88, 0);
    });
  });
});
