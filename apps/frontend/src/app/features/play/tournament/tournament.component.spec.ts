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
import { GambitCardsStore } from '../arena/gambit-cards/gambit-cards.store';

describe('TournamentComponent with the tab hidden', () => {
  let hidden = false;
  let music: jasmine.SpyObj<TournamentMusicService>;
  let audio: jasmine.SpyObj<GameAudioService>;
  let gets = 0;
  let connection: Subject<'connected' | 'disconnected' | 'reconnecting'>;
  let liveFeed: Subject<unknown>;
  let socket: { connected: boolean; connect: jasmine.Spy; on: (event: string) => Subject<unknown>; onConnectionState: () => Subject<string>; emit: jasmine.Spy };

  beforeEach(() => {
    hidden = false;
    gets = 0;
    connection = new Subject();
    liveFeed = new Subject();
    socket = {
      connected: true, connect: jasmine.createSpy('connect'),
      on: (event: string) => event === 'tournament:live' ? liveFeed : new Subject(),
      onConnectionState: () => connection as Subject<string>,
      emit: jasmine.createSpy('emit').and.resolveTo({ ok: true }),
    };
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    music = jasmine.createSpyObj<TournamentMusicService>('music', ['setScene']);
    audio = jasmine.createSpyObj<GameAudioService>('audio', ['setTournamentEffectsActive', 'playTournamentEvent', 'startCrowd', 'stopCrowd', 'playCrowd', 'setBombFuses']);
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: { get: () => (gets++, of({ id: 't1', enabled: true, phase: 'preparation', now: new Date().toISOString(), roster: [], balance: 0 })) } },
        { provide: BrowserNotificationsService, useValue: { syncExistingSubscription: () => Promise.resolve() } },
        { provide: CatalogService, useValue: { load: () => new Promise(() => {}), item: () => undefined } },
        { provide: CharacterStore, useValue: { character: () => null, applyPatch: () => {} } },
        { provide: BattleStore, useValue: { observeSessionLoot: () => ({ unsubscribe() {} }) } },
        { provide: GameSocketService, useValue: socket },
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
    const getsWhileHidden = gets;
    await component.refresh();
    expect(music.setScene.calls.allArgs()).toEqual([['radio']]);

    hidden = false;
    music.setScene.calls.reset();
    const before = gets;
    component.onVisibilityChange();
    expect(gets).toBe(before + 1);
    expect(before).toBe(getsWhileHidden + 1);
    await Promise.resolve();
    await Promise.resolve();
    expect(music.setScene.calls.allArgs().every(([scene]) => scene === 'radio')).toBeTrue();
    component.ngOnDestroy();
  });

  it('refreshes at once on returning to the tab, not on leaving it', () => {
    const component = create();
    const refresh = spyOn(component, 'refresh').and.resolveTo();
    hidden = true;
    component.onVisibilityChange();
    expect(refresh).not.toHaveBeenCalled();
    hidden = false;
    component.onVisibilityChange();
    expect(refresh).toHaveBeenCalledTimes(1);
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
    let now = start + 4_900;
    spyOn(playback, 'now').and.callFake(() => now);
    (component as any).arena = arena;
    (component as any).playback = playback;
    (component as any).audioTick();
    now = start + 5_200;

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

  function battleArena(start: number) {
    return tournamentArena({
      id: 'm1', startedAt: new Date(start).toISOString(), deadline: new Date(start + 300_000).toISOString(), tickDurationMs: 500,
      actors: [
        { id: 'a', team: 'a', name: 'A', position: { row: 1, column: 1 }, hp: 100, maxHp: 100, sp: 10, maxSp: 10 },
        { id: 'b', team: 'b', name: 'B', position: { row: 1, column: 4 }, hp: 100, maxHp: 100, sp: 10, maxSp: 10 },
      ],
      events: [],
    }, [], () => undefined);
  }

  it('plays nothing old when joining mid-match, then each new sound at its time', () => {
    const component = create();
    const start = Date.now() - 60_000;
    const arena = battleArena(start);
    const playback = new TournamentPlayback(arena.battle.startAtMs, arena.battle.endAtMs, 500);
    const hit = (tick: number) => ({ tick, actorId: 'a', targetIds: ['b'], action: 'attack', payload: { damage: 5 } });
    playback.events = [hit(96), hit(98), hit(99), hit(102)];
    playback.throughTick = 104;
    let now = start + 50_000;
    spyOn(playback, 'now').and.callFake(() => now);
    (component as any).arena = arena;
    (component as any).playback = playback;

    (component as any).audioTick();
    expect(audio.playTournamentEvent).not.toHaveBeenCalled();
    now = start + 51_000;
    (component as any).audioTick();
    expect(audio.playTournamentEvent.calls.allArgs().map(([event]) => (event as unknown as { tick: number }).tick)).toEqual([102]);
    component.ngOnDestroy();
  });

  it('lights the bomb fuse from the same timer, from landing to the blast, and lets it go when the match ends', () => {
    const component = create();
    const start = Date.now() - 60_000;
    const arena = battleArena(start);
    const playback = new TournamentPlayback(arena.battle.startAtMs, arena.battle.endAtMs, 500);
    playback.events = [{ tick: 10, actorId: 'stadium', targetIds: [], action: 'tournament_bomb_land', payload: { type: 'action', bombId: 0, cell: { row: 1, column: 2 }, explodesAtTick: 16 } }];
    playback.throughTick = 20;
    let now = start + 4_900;
    spyOn(playback, 'now').and.callFake(() => now);
    (component as any).arena = arena;
    (component as any).playback = playback;
    (component as any).audioTick();
    expect(audio.setBombFuses).toHaveBeenCalledWith(0);
    now = start + 5_100;
    component.spectator.frame(now);
    (component as any).audioTick();
    expect(audio.setBombFuses).toHaveBeenCalledWith(1);
    expect(audio.playTournamentEvent.calls.allArgs().map(([event]) => event.action)).toEqual(['tournament_bomb_land']);
    now = start + 8_000;
    (component as any).audioTick();
    expect(audio.setBombFuses.calls.mostRecent().args).toEqual([0]);
    expect(audio.playTournamentEvent.calls.allArgs().map(([event]) => event.action)).toEqual(['tournament_bomb_land', 'tournament_bomb_blast']);
    component.ngOnDestroy();
    expect(audio.setTournamentEffectsActive).toHaveBeenCalledWith(false);
  });

  it('runs the match clock on the battle on screen (the playback), not on the server clock', () => {
    const component = create();
    const start = Date.now() - 60_000;
    const arena = battleArena(start);
    const playback = new TournamentPlayback(arena.battle.startAtMs, arena.battle.endAtMs, 500);
    spyOn(playback, 'now').and.returnValue(start + 57_200);
    const matchClock = (component as any).matchClock as () => number;
    expect(Math.abs(matchClock() - (component as any).serverClock())).toBeLessThan(1_000);
    (component as any).arena = arena;
    (component as any).playback = playback;
    expect(matchClock()).toBe(start + 57_200);
    component.ngOnDestroy();
  });
  it('joins the tournament room on connecting and polls slowly while the stream is live', async () => {
    const component = create();
    const refresh = spyOn(component, 'refresh').and.resolveTo();
    connection.next('connected');
    expect(socket.emit).toHaveBeenCalledWith('tournament:watch');
    await Promise.resolve(); await Promise.resolve();
    expect(refresh).toHaveBeenCalledTimes(1);
    refresh.calls.reset();
    (component as any).lastFetchAt = performance.now();
    (component as any).poll();
    expect(refresh).not.toHaveBeenCalled();
    connection.next('disconnected');
    (component as any).poll();
    expect(refresh).toHaveBeenCalledTimes(1);
    component.ngOnDestroy();
    expect(socket.emit).toHaveBeenCalledWith('tournament:unwatch');
  });

  it('extends the playback with each slice from the stream, and refetches on a gap or a phase change', () => {
    const component = create();
    const refresh = spyOn(component, 'refresh').and.resolveTo();
    const start = Date.now() - 60_000;
    const arena = battleArena(start);
    const playback = new TournamentPlayback(arena.battle.startAtMs, arena.battle.endAtMs, 500);
    playback.throughTick = 100;
    (component as any).arena = arena;
    (component as any).playback = playback;
    const hit = { tick: 105, actorId: 'a', targetIds: ['b'], action: 'attack', payload: { damage: 5 } };
    liveFeed.next({ kind: 'events', matchId: arena.battle.id, from: 98, through: 120, events: [hit] });
    expect(playback.throughTick).toBe(120);
    expect(playback.events).toEqual([hit]);
    expect(refresh).not.toHaveBeenCalled();
    liveFeed.next({ kind: 'events', matchId: arena.battle.id, from: 125, through: 140, events: [] });
    expect(playback.throughTick).toBe(120);
    expect(refresh).toHaveBeenCalledOnceWith(true);
    liveFeed.next({ kind: 'events', matchId: 'another-match', from: -1, through: 20, events: [] });
    liveFeed.next({ kind: 'changed' });
    expect(refresh).toHaveBeenCalledTimes(3);
    component.ngOnDestroy();
  });
  it('shows the scoreboard over the arena, to applause, from the poll timer once the result is in and the last fall has played', () => {
    const component = create();
    const refresh = spyOn(component, 'refresh').and.resolveTo();
    const start = Date.now() - 60_000;
    const arena = battleArena(start);
    const playback = new TournamentPlayback(arena.battle.startAtMs, arena.battle.endAtMs, 500);
    let finished = false;
    spyOn(playback, 'finished').and.callFake(() => finished);
    (component as any).arena = arena;
    (component as any).playback = playback;
    (component as any).live = true;
    (component as any).lastFetchAt = performance.now();
    component.state = { match: { id: arena.battle.id, phase: 'result' } };
    (component as any).poll();
    expect(component.arena).toBe(arena);
    expect(refresh).not.toHaveBeenCalled();
    finished = true;
    expect((component as any).resultPending).toBeTrue();
    (component as any).poll();
    expect(component.arena).toBe(arena);
    expect((component as any).resultPending).toBeFalse();
    expect(audio.playCrowd).toHaveBeenCalledOnceWith('applause');
    expect(refresh).toHaveBeenCalledTimes(1);
    (component as any).poll();
    expect(audio.playCrowd).toHaveBeenCalledTimes(1);
    component.ngOnDestroy();
  });

  it('starts each match with the wagers folded; opening them folds the left team and the other way round', () => {
    const component = create() as any;
    component.state = { match: { id: 'm1', phase: 'playing', sideA: 'red', sideB: 'blue' } };
    expect(component.wagersOpen).toBeFalse();
    component.toggleTeam('red');
    component.toggleWagers();
    expect(component.wagersOpen).toBeTrue();
    expect(component.expandedTeams.has('red')).toBeFalse();
    component.toggleTeam('blue');
    expect(component.wagersOpen).withContext('the right team does not share the left side').toBeTrue();
    component.toggleTeam('red');
    expect(component.wagersOpen).toBeFalse();
    expect(component.expandedTeams.has('red')).toBeTrue();
    component.toggleWagers();
    component.foldForNextMatch();
    expect(component.wagersOpen).toBeFalse();
    component.ngOnDestroy();
  });
});

describe('TournamentComponent: the viewer\'s own gambit cards', () => {
  let ownFeed: Subject<unknown>;
  let liveFeed: Subject<unknown>;
  let cards: { setTournament: jasmine.Spy };
  let view: any;
  const start = Date.now() - 4_000;
  const actor = (id: string, team: 'a' | 'b') => ({ id, team, name: id, position: { row: 1, column: team === 'a' ? 1 : 4 }, hp: 100, maxHp: 100, sp: 10, maxSp: 10 });
  const attack = (tick: number, actorId: string, payload: Record<string, unknown> = {}) => ({ tick, actorId, targetIds: [], action: 'attack', payload: { damage: 5, ...payload } });
  const lines = [{ id: 'L1', priority: 1, enabled: true, conditions: [], action: { id: 'attack', params: {} } }];

  beforeEach(() => {
    ownFeed = new Subject();
    liveFeed = new Subject();
    cards = jasmine.createSpyObj('cards', ['setTournament']);
    view = {
      id: 't1', enabled: true, phase: 'running', now: new Date().toISOString(), roster: [], balance: 0,
      match: {
        id: 'm1', phase: 'playing', sideA: 'red', sideB: 'blue', startedAt: new Date(start).toISOString(), deadline: new Date(start + 300_000).toISOString(),
        tickDurationMs: 500, tick: 4, actors: [actor('me', 'a'), actor('foe', 'b')],
        events: [attack(2, 'me'), attack(2, 'foe')],
        own: { actorId: 'me', lines, decisions: [{ tick: 2, action: 'attack', gambitLineId: 'L1' }] },
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: { get: () => of(view) } },
        { provide: BrowserNotificationsService, useValue: { syncExistingSubscription: () => Promise.resolve() } },
        // The catalogue lands after the first view (the usual order on a cold load): the arena is made then.
        { provide: CatalogService, useValue: { load: () => new Promise((resolve) => setTimeout(resolve, 5)), item: () => undefined } },
        { provide: CharacterStore, useValue: { character: () => null, applyPatch: () => {} } },
        { provide: BattleStore, useValue: { observeSessionLoot: () => ({ unsubscribe() {} }) } },
        { provide: GameSocketService, useValue: {
          connected: false, connect: () => undefined, emit: () => Promise.resolve({ ok: true }), onConnectionState: () => new Subject(),
          on: (event: string) => event === 'tournament:own-decisions' ? ownFeed : event === 'tournament:live' ? liveFeed : new Subject(),
        } },
        { provide: GameAudioService, useValue: jasmine.createSpyObj('audio', ['setTournamentEffectsActive', 'playTournamentEvent', 'startCrowd', 'stopCrowd', 'playCrowd', 'setBombFuses']) },
        { provide: LoginMusicService, useValue: { fadeOut: () => Promise.resolve() } },
        { provide: GambitCardsStore, useValue: cards },
      ],
    });
    TestBed.overrideComponent(TournamentComponent, {
      set: {
        template: '', imports: [],
        providers: [
          { provide: TournamentMusicService, useValue: jasmine.createSpyObj('music', ['setScene']) },
          { provide: NowPlayingService, useValue: jasmine.createSpyObj('nowPlaying', ['start', 'stop']) },
        ],
      },
    });
  });

  async function open(): Promise<TournamentComponent> {
    const component = TestBed.createComponent(TournamentComponent).componentInstance;
    component.ngOnInit();
    await component.refresh();
    await new Promise((resolve) => setTimeout(resolve, 20));
    return component;
  }

  it('hands the store the viewer\'s locked lines, marks their fighter and lights their own events only', async () => {
    const component = await open();
    expect(cards.setTournament).toHaveBeenCalledWith({ actorId: 'me', lines });
    expect(component.arena!.battle.selfId).toBe('me');
    const events = (component as any).playback.events;
    expect(events[0].payload.gambitLineId).toBe('L1');
    expect('gambitLineId' in events[1].payload).toBeFalse();

    // A live slice, then its own decisions (either order works): merged by tick and action.
    liveFeed.next({ kind: 'events', matchId: 'm1', from: 4, through: 6, events: [attack(6, 'me'), attack(6, 'foe')] });
    ownFeed.next({ kind: 'own_decisions', matchId: 'm1', characterId: 'me', from: 4, through: 6, decisions: [{ tick: 6, action: 'attack', gambitLineId: 'L1' }] });
    const merged = (component as any).playback.events;
    expect(merged.find((e: any) => e.tick === 6 && e.actorId === 'me').payload.gambitLineId).toBe('L1');
    expect('gambitLineId' in merged.find((e: any) => e.tick === 6 && e.actorId === 'foe').payload).toBeFalse();

    // Another character's decisions never land.
    ownFeed.next({ kind: 'own_decisions', matchId: 'm1', characterId: 'foe', from: 6, through: 8, decisions: [{ tick: 6, action: 'attack', gambitLineId: 'X' }] });
    expect('gambitLineId' in (component as any).playback.events.find((e: any) => e.tick === 6 && e.actorId === 'foe').payload).toBeFalse();

    component.ngOnDestroy();
    expect(cards.setTournament).toHaveBeenCalledWith(null);
  });

  it('a viewer who does not fight in the match gets no cards', async () => {
    delete view.match.own;
    const component = await open();
    expect(cards.setTournament).not.toHaveBeenCalled();
    expect(component.arena!.battle.selfId).toBe('');
    component.ngOnDestroy();
  });
});
