import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { ApiService } from '../../../core/api.service';
import { BrowserNotificationsService } from '../../../core/browser-notifications.service';
import { CatalogService } from '../../../core/catalog.service';
import { BattleStore, CharacterStore } from '../../../core/game.store';
import { GameSocketService } from '../../../core/game.socket.service';
import { GameAudioService } from '../../../shared/game-audio.service';
import { LoginMusicService } from '../../../shared/login-music.service';
import { NowPlayingService } from './now-playing.service';
import { tournamentArena } from './tournament-arena';
import { TournamentComponent } from './tournament.component';
import { TournamentMusicService } from './tournament-music.service';
import { TournamentPlayback } from './tournament-playback';

describe('TournamentComponent with the tab hidden', () => {
  let hidden = false;
  let music: jasmine.SpyObj<TournamentMusicService>;
  let audio: jasmine.SpyObj<GameAudioService>;

  beforeEach(() => {
    hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    music = jasmine.createSpyObj<TournamentMusicService>('music', ['setScene']);
    audio = jasmine.createSpyObj<GameAudioService>('audio', ['setTournamentEffectsActive', 'playTournamentEvent', 'startCrowd', 'stopCrowd', 'playCrowd']);
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: { get: () => of({ id: 't1', enabled: true, phase: 'preparation', now: new Date().toISOString(), roster: [], balance: 0 }) } },
        { provide: BrowserNotificationsService, useValue: { syncExistingSubscription: () => Promise.resolve() } },
        { provide: CatalogService, useValue: { load: () => new Promise(() => {}), item: () => undefined } },
        { provide: CharacterStore, useValue: { character: () => null, applyPatch: () => {} } },
        { provide: BattleStore, useValue: { observeSessionLoot: () => ({ unsubscribe() {} }) } },
        { provide: GameSocketService, useValue: { on: () => new Subject() } },
        { provide: GameAudioService, useValue: audio },
        { provide: LoginMusicService, useValue: { fadeOut: () => Promise.resolve() } },
      ],
    });
    TestBed.overrideComponent(TournamentComponent, {
      set: {
        template: '', imports: [],
        providers: [
          { provide: TournamentMusicService, useValue: music },
          { provide: NowPlayingService, useValue: jasmine.createSpyObj('nowPlaying', ['start', 'stop']) },
        ],
      },
    });
  });

  afterEach(() => { delete (document as { hidden?: boolean }).hidden; });

  function create(): TournamentComponent {
    const fixture = TestBed.createComponent(TournamentComponent);
    fixture.componentInstance.ngOnInit();
    return fixture.componentInstance;
  }

  it('keeps the music, the effects and the polling going while hidden, and does not reopen the stream on return', async () => {
    spyOn(window, 'setInterval').and.callThrough();
    spyOn(window, 'clearInterval').and.callThrough();
    const component = create();
    await component.refresh();
    expect(music.setScene).toHaveBeenCalledWith('radio');
    const polls = (window.setInterval as jasmine.Spy).calls.count();
    expect(polls).toBeGreaterThan(0);

    hidden = true;
    music.setScene.calls.reset();
    audio.setTournamentEffectsActive.calls.reset();
    (window.clearInterval as jasmine.Spy).calls.reset();
    component.onVisibilityChange();
    expect(music.setScene).not.toHaveBeenCalledWith(null);
    expect(audio.setTournamentEffectsActive).not.toHaveBeenCalledWith(false);
    expect(window.clearInterval).not.toHaveBeenCalled();
    await component.refresh();
    expect(music.setScene.calls.allArgs()).toEqual([['radio']]);

    hidden = false;
    music.setScene.calls.reset();
    component.onVisibilityChange();
    expect(music.setScene).not.toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('plays the battle sounds from its own timer, once each, not from the frame', () => {
    const component = create();
    const start = Date.now() - 10_000;
    const arena = tournamentArena({
      id: 'm1', startedAt: new Date(start).toISOString(), deadline: new Date(start + 300_000).toISOString(), tickDurationMs: 500,
      actors: [
        { id: 'a', team: 'a', name: 'A', position: { row: 1, column: 1 }, hp: 100, maxHp: 100, sp: 10, maxSp: 10 },
        { id: 'b', team: 'b', name: 'B', position: { row: 1, column: 4 }, hp: 100, maxHp: 100, sp: 10, maxSp: 10 },
      ],
      events: [],
    }, [], () => undefined);
    const playback = new TournamentPlayback(arena.battle.startAtMs, arena.battle.endAtMs, 500);
    const attack = { tick: 10, actorId: 'a', targetIds: ['b'], action: 'attack', payload: { damage: 5 } };
    playback.events = [attack];
    playback.throughTick = 12;
    let now = start + 5_200;
    spyOn(playback, 'now').and.callFake(() => now);
    (component as any).arena = arena;
    (component as any).playback = playback;

    component.spectator.frame(now);
    expect(audio.playTournamentEvent).not.toHaveBeenCalled();
    (component as any).audioTick();
    expect(audio.playTournamentEvent).toHaveBeenCalledTimes(1);
    expect(audio.startCrowd).toHaveBeenCalled();
    (component as any).audioTick();
    now += 100;
    component.spectator.frame(now);
    (component as any).audioTick();
    expect(audio.playTournamentEvent).toHaveBeenCalledTimes(1);
    component.ngOnDestroy();
  });
});
