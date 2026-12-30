import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LocaleService } from '../../../core/locale.service';
import { ServerClockService } from '../../../core/server-clock.service';
import { SocialStore } from '../../../core/social.store';
import { PartyFaceService } from '../arena/party-face.service';
import { ChatDraftStore } from '../chat/chat-draft.store';
import { WorldDotsComponent } from './world-dots.component';
import { WorldPlayersComponent } from './world-players.component';
import { WorldPlayersStore } from './world-players.store';
import { By } from '@angular/platform-browser';

const player = (id: string, values = {}) => ({ characterId: id, name: id, level: 7, partyId: null, look: null, ...values });
const crowd = (count: number, name: string) => Array.from({ length: count }, (_, i) => player(`${name}${i}`));

describe('Players on the world map', () => {
  let fixture: ComponentFixture<WorldPlayersComponent>, el: HTMLElement, maps: ReturnType<typeof signal<any[]>>, calls: unknown[][], drawn: number, now: number;
  const look = (zoom: number, x = 0, y = 0) => { fixture.componentRef.setInput('camera', { x, y, zoom, width: 800, height: 600 }); fixture.detectChanges(); };
  const all = <T extends HTMLElement>(selector: string) => Array.from(el.querySelectorAll<T>(selector));
  const dots = () => fixture.debugElement.query(By.directive(WorldDotsComponent)).componentInstance as WorldDotsComponent;

  beforeEach(() => {
    calls = []; now = 1_800_000_000_000;
    maps = signal<any[]>([
      { mapId: 'a', total: 9, offline: 5, online: crowd(4, 'Ana') }, { mapId: 'b', total: 4, offline: 4, online: [] }, { mapId: 'c', total: 1, offline: 0, online: [player('Caio')] }, { mapId: 'unknown', total: 1, offline: 1, online: [] },
    ]);
    TestBed.configureTestingModule({ imports: [WorldPlayersComponent], providers: [
      { provide: WorldPlayersStore, useValue: { maps, start: (id: string) => calls.push(['start', id]), stop: () => calls.push(['stop']) } },
      { provide: PartyFaceService, useValue: { face: () => null } }, { provide: ServerClockService, useValue: { now: () => now } },
      { provide: SocialStore, useValue: { isFriend: () => false, busy: signal(false), addFriend: async (name: string) => { calls.push(['friend', name]); return true; }, block: async (name: string) => { calls.push(['block', name]); return true; } } },
      { provide: ChatDraftStore, useValue: { whisperTo: (name: string) => calls.push(['pm', name]) } },
    ] });
    TestBed.inject(LocaleService).setLocale('en-US');
    fixture = TestBed.createComponent(WorldPlayersComponent); el = fixture.nativeElement;
    el.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px'; document.body.append(el);
    fixture.componentRef.setInput('characterId', 'me');
    fixture.componentRef.setInput('spots', new Map([['a', { col: 0, row: 0, name: 'Alpha' }], ['b', { col: 1, row: 0, name: 'Beta' }], ['c', { col: 2, row: 1, name: 'Gamma' }]]));
    drawn = 0; const arc = CanvasRenderingContext2D.prototype.arc;
    spyOn(CanvasRenderingContext2D.prototype, 'arc').and.callFake(function (this: CanvasRenderingContext2D, ...args: any[]) { drawn++; return (arc as any).apply(this, args); });
  });
  afterEach(() => { fixture.destroy(); el.remove(); });

  it('pins: three faces and the rest as a number, dots when all are offline, always the same size', () => {
    look(1);
    expect(all('.pin').map((pin) => [pin.dataset['pin'], pin.querySelectorAll('.face').length, pin.querySelectorAll('.dots').length, pin.querySelector('b')?.textContent])).toEqual([['a', 3, 0, '+6'], ['b', 0, 1, '4'], ['c', 1, 0, undefined]]);
    expect([all('.pin')[0].getAttribute('aria-label'), all('.pin')[2].getAttribute('aria-label')]).toEqual(['Alpha: 9 players. See them up close', 'Gamma: 1 player. See them up close']);
    const size = all('.pin')[0].getBoundingClientRect();
    look(1.9);
    const closer = all('.pin')[0].getBoundingClientRect();
    expect([closer.width, closer.height]).toEqual([size.width, size.height]);
    expect(closer.left + closer.width / 2).toBeCloseTo(76.5 * 1.9, -1);
    expect(calls).toEqual([['start', 'me']]);
  });

  it('the card opened from a face takes the clicks on it, over a map that lets them through', () => {
    look(2.2); dots().draw(now);
    all('.face')[0].click(); fixture.detectChanges();
    const button = all<HTMLButtonElement>('app-player-popover .whisper')[0], box = button.getBoundingClientRect();
    expect(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)).toBe(button);
    const card = all('app-player-popover section')[0].getBoundingClientRect();
    expect(el.querySelector('app-player-popover')!.contains(document.elementFromPoint(card.left + 6, card.top + 6))).withContext('between the buttons').toBeTrue();
  });

  it('a pin goes closer; it sits near the middle of its map, just under the marker', () => {
    const gone: string[] = []; fixture.componentInstance.approach.subscribe((id) => gone.push(id));
    for (const zoom of [0.55, 1, 2]) {
      look(zoom);
      const pin = all('.pin')[0].getBoundingClientRect(), middle = 76.5 * zoom;
      // The marker is 88 px, smaller when the map is; its tip is 21 px under the middle.
      expect(pin.top).withContext(`under the marker, ${zoom}`).toBeGreaterThanOrEqual(middle + 21 * Math.min(1, zoom));
      expect(pin.top).withContext(`near the middle, ${zoom}`).toBeLessThanOrEqual(middle + 30);
    }
    all('.pin')[1].click();
    expect(gone).toEqual(['b']);
  });

  it('far away, where the maps are small, a pin has two faces and still counts everybody', () => {
    look(0.55);
    expect([all('.pin')[0].querySelectorAll('.face').length, all('.pin b')[0].textContent]).toEqual([2, '+7']);
    expect(all('.pin')[0].getBoundingClientRect().width).toBeLessThanOrEqual(153 * 0.55);
  });

  it('up close: a dot each, a face only for who is online, and only the maps on the screen', () => {
    look(2.2);
    dots().draw(now); drawn = 0; dots().draw(now);
    expect(all('.pin').length).toBe(0);
    expect([all('.face').length, drawn]).toEqual([5, 14]);
    look(2.2, 153, 0); drawn = 0; dots().draw(now);
    expect([all('.face').map((face) => face.getAttribute('aria-label')), drawn]).withContext('the first map is off the canvas').toEqual([['Caio, level 7'], 5]);
    const face = all('.face')[0], before = face.style.transform;
    expect(before).toContain('translate(');
    now += 5000; dots().draw(now);
    expect(face.style.transform).not.toBe(before);
  });

  it('draws 150 dots at most, with 50 faces, on a map with 300 people', () => {
    maps.set([{ mapId: 'a', total: 300, offline: 220, online: crowd(50, 'N') }]);
    look(1); expect(all('.pin b')[0].textContent).toBe('+297');
    look(2.2); drawn = 0; dots().draw(now);
    expect([all('.face').length, drawn]).toEqual([50, 150]);
  });

  it('a face opens the card: message, friend and block, no invitation; zooming out closes it', async () => {
    look(2.2); dots().draw(now);
    const open = () => { all('.face').at(-1)!.click(); fixture.detectChanges(); return all('app-player-popover button'); };
    const buttons = open();
    expect([el.querySelector('app-player-popover strong')!.textContent, buttons.map((b) => b.textContent)]).toEqual(['Caio', ['Private message', 'Add friend', 'Block']]);
    buttons[0].click(); fixture.detectChanges();
    expect(all('app-player-popover').length).toBe(0);
    open()[2].click(); await fixture.whenStable(); fixture.detectChanges();
    expect([calls.slice(1), all('app-player-popover').length]).toEqual([[['pm', 'Caio'], ['block', 'Caio']], 0]);
    open(); look(1);
    expect(all('app-player-popover').length).toBe(0);
    look(2.2); open(); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); fixture.detectChanges();
    expect(all('app-player-popover').length).toBe(0);
  });
});
