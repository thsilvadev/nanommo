import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NEVER, of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { GmTeleportStore } from '../../core/gm-teleport.store';
import { BattleStore, CharacterStore } from '../../core/game.store';
import { PartyStore } from '../../core/party.store';
import { TownStore } from '../../core/town.store';
import { VendorStore } from '../../core/vendor.store';
import { QuestGuideStore } from '../../core/quest-guide.store';
import { GameSocketService } from '../../core/game.socket.service';
import { CharacterFaceService } from './arena/character-face.service';
import { MapBoard } from './components';
import { GAME_WINDOWS, GameWindowsStore } from '../../core/game-windows.store';
import { GAME_WINDOW_DEFS } from './windows/game-window-defs';

describe('MapBoard controls and GM destination access', () => {
  it('anchors the 80px toggle at the top right, a column of 40px window buttons under it, and permits hidden destinations only in GM mode', () => {
    const enabled = signal(false);
    const maps = [
      { id: 'field', name: 'Field', type: 'grind', coordinates: { x: 0, y: 0 } },
      { id: 'far', name: 'Far field', type: 'grind', coordinates: { x: 6, y: 5 } },
    ];
    const character = signal<any>({ id: 'gm', currentMapId: 'field', status: 'town', level: 1, discoveredMapIds: ['field'] });
    const post = jasmine.createSpy('post').and.returnValue(NEVER);
    TestBed.configureTestingModule({ imports: [MapBoard], providers: [
      { provide: ApiService, useValue: { get: (path: string) => of(path === '/maps' ? maps : []), post } },
      { provide: CharacterStore, useValue: { character } },
      { provide: BattleStore, useValue: { lastResolved: signal(null), active: signal(null), queue: signal([]), mapPresence: signal(null) } },
      { provide: PartyStore, useValue: { party: signal({ kind: 'manual', leaderCharacterId: 'other' }), battle: signal(null) } },
      { provide: TownStore, useValue: { isTown: () => false, selectedCharacter: signal(null) } },
      { provide: VendorStore, useValue: { selectedNpcId: signal(''), availableQuestNotifications: signal([]) } },
      { provide: QuestGuideStore, useValue: { marks: signal({}), active: signal([]), offered: signal([]), firstWeapon: signal(null) } },
      { provide: GmTeleportStore, useValue: { enabled, forCharacter: () => {} } },
      { provide: GameSocketService, useValue: {} },
      { provide: GAME_WINDOWS, useValue: GAME_WINDOW_DEFS },
      { provide: CharacterFaceService, useValue: { url: signal(null) } },
    ] });
    localStorage.removeItem('nanommo.windows.v1');
    const windows = TestBed.inject(GameWindowsStore); windows.setPath('/play/grind');
    const fixture = TestBed.createComponent(MapBoard);
    fixture.nativeElement.style.cssText = 'display:block;width:700px;height:500px';
    fixture.detectChanges();
    try {
      const viewport = fixture.nativeElement.querySelector('.viewport') as HTMLElement;
      const toggle = viewport.querySelector('app-arena-toggle') as HTMLElement;
      expect(toggle).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.map-head app-arena-toggle')).toBeNull();
      if (toggle) {
        const rect = toggle.getBoundingClientRect(), bounds = viewport.getBoundingClientRect();
        expect(Math.abs(bounds.right - rect.right - 19)).toBeLessThan(1);
        expect(Math.abs(rect.top - bounds.top - 19)).toBeLessThan(1);
        expect(toggle.querySelector('button')!.getBoundingClientRect().width).toBe(80);
        const bag = viewport.querySelector('app-window-button button') as HTMLButtonElement, box = bag.getBoundingClientRect();
        expect([box.width, box.height]).toEqual([40, 40]);
        const column = Array.from(viewport.querySelectorAll('app-window-button button')).map((button) => button.getBoundingClientRect());
        expect(column.length).toBe(7);
        const two = window.innerHeight <= 755; // a low browser window: two columns, or they would run under the chat
        for (const [i, b] of column.entries()) {
          expect(b.top).withContext('button ' + i).toBeGreaterThan(i < (two ? 2 : 1) ? rect.bottom : column[i - (two ? 2 : 1)].bottom);
          if (!two) expect(Math.abs((b.left + b.right) / 2 - (rect.left + rect.right) / 2)).toBeLessThan(1);
        }
        expect(column[6].bottom - bounds.top).toBeLessThan(two ? 310 : 460);
        expect(viewport.querySelectorAll('app-window-button .dot').length).toBe(0);
        character.update((c) => ({ ...c, unspentAttributePoints: 1 })); fixture.detectChanges();
        expect(viewport.querySelectorAll('app-window-button .dot').length).toBe(1);
        const dotted = viewport.querySelector('app-window-button:has(.dot) button') as HTMLButtonElement;
        expect(dotted.getAttribute('aria-label')).toBe('Character (C). You have points to spend');
        expect(bag.getAttribute('aria-label')).toBe('Backpack (B)');
        expect(Array.from(viewport.querySelectorAll('app-window-button button')).map((button) => button.getAttribute('aria-label')!.replace(/\. .*/, '')))
          .toEqual(['Backpack (B)', 'Character (C)', 'Mastery (S)', 'Professions (P)', 'Quests (Q)', 'Emblems (E)', 'Friends (F)']);
        expect(bag.getAttribute('aria-pressed')).toBe('true');
        bag.click(); fixture.detectChanges();
        expect(windows.isOpen('inventory')).toBeFalse();
        expect(bag.getAttribute('aria-pressed')).toBe('false');
      }
      const far = viewport.querySelector('[data-map-id="far"]') as HTMLButtonElement;
      expect(far.disabled).toBeTrue();
      enabled.set(true); fixture.detectChanges();
      expect(far.disabled).toBeFalse();
      expect(viewport.querySelector('.fog-cell')).toBeNull();
      far.click();
      expect(post).toHaveBeenCalledWith('/maps/far/gm-teleport', jasmine.any(Object));
      enabled.set(false); fixture.detectChanges();
      expect(far.disabled).toBeTrue();
      expect(viewport.querySelector('.fog-cell')).not.toBeNull();
    } finally { fixture.destroy(); localStorage.removeItem('nanommo.windows.v1'); }
  });
});
