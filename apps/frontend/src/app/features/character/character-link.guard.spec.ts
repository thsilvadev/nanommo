import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { GAME_WINDOWS, GameWindowId, GameWindowsStore } from '../../core/game-windows.store';
import { GAME_WINDOW_DEFS } from '../play/windows/game-window-defs';
import { characterLinkGuard } from './character-link.guard';

@Component({ standalone: true, template: '' }) class Page {}

describe('Links to the old Character page', () => {
  beforeEach(() => {
    localStorage.removeItem('nanommo.windows.v1');
    TestBed.configureTestingModule({ providers: [{ provide: GAME_WINDOWS, useValue: GAME_WINDOW_DEFS }, provideRouter([
      { path: 'play', children: [{ path: 'grind', component: Page }, { path: 'gambits', component: Page }, { path: 'character', canActivate: [characterLinkGuard], children: [] }] },
    ])] });
  });
  afterEach(() => localStorage.removeItem('nanommo.windows.v1'));

  for (const tab of ['character', 'mastery', 'professions', 'quests', 'emblems'] as GameWindowId[]) it(`opens the ${tab} window over Play`, async () => {
    await TestBed.inject(Router).navigateByUrl('/play/character?tab=' + tab);
    expect(TestBed.inject(Router).url).toBe('/play/grind');
    expect(TestBed.inject(GameWindowsStore).isOpen(tab)).toBeTrue();
  });
  for (const link of ['/play/character', '/play/character?tab=gambits', '/play/character?tab=inventory', '/play/character?tab=nonsense']) it(`${link} goes to Gambits`, async () => {
    await TestBed.inject(Router).navigateByUrl(link);
    expect(TestBed.inject(Router).url).toBe('/play/gambits');
  });
});
