import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { TownRosterEntry } from '@nanommo/shared';
import { GameSocketService } from './game.socket.service';
import { CharacterStore, InventoryStore } from './game.store';
import { ServerClockService } from './server-clock.service';
import { GameAudioService } from '../shared/game-audio.service';
import { FAUNA_RESYNC_EVERY_MS, FAUNA_RESYNC_FIRST_MS, TownStore } from './town.store';

const entry = (characterId: string, extra: Partial<TownRosterEntry> = {}): TownRosterEntry => ({
  characterId, name: characterId.toUpperCase(), level: 1, appearance: null, sex: null, heightCm: null, seed: 1, online: true,
  sleeping: null, wakeFrom: null, lastSeenAt: '2026-11-18T00:00:00.000Z', ...extra,
});

describe('TownStore', () => {
  let events: Map<string, Subject<any>>;
  let connection: Subject<string>;
  let socket: any;
  let clock: jasmine.SpyObj<ServerClockService>;
  let character: ReturnType<typeof signal<any>>;
  let store: TownStore;
  let audio: jasmine.SpyObj<GameAudioService>;

  beforeEach(() => {
    events = new Map();
    connection = new Subject();
    socket = {
      connect: () => {},
      on: (event: string) => { const s = new Subject(); events.set(event, s); return s; },
      onConnectionState: () => connection,
      emit: jasmine.createSpy('emit').and.callFake(async (event: string) => {
        if (event === 'town:syncRoster') return { mapId: 'map_town', serverNow: 1, entries: [entry('hero')] };
        if (event === 'town:sleep') return { success: true, entry: entry('hero', { sleeping: { at: 5 } }) };
        if (event === 'town:wake') return { success: true, entry: entry('hero', { wakeFrom: { x: 1, z: 2, at: 6 } }) };
        return {};
      }),
    };
    clock = jasmine.createSpyObj('ServerClockService', ['now', 'seed', 'sync']);
    clock.sync.and.resolveTo();
    character = signal<any>({ id: 'hero', currentMapId: 'map_town' });
    TestBed.configureTestingModule({ providers: [
      TownStore,
      { provide: GameSocketService, useValue: socket },
      { provide: ServerClockService, useValue: clock },
      { provide: CharacterStore, useValue: { character } },
      { provide: GameAudioService, useValue: audio = jasmine.createSpyObj('GameAudioService', ['play']) },
    ] });
    store = TestBed.inject(TownStore);
    store.start();
  });
  afterEach(() => store.stop());

  it('everyone in the town hears an arrival, a group landing together once, and other towns stay quiet', () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero')] });
    expect(audio.play).not.toHaveBeenCalled(); // opening the game is not an arrival
    events.get('town:join')!.next({ mapId: 'map_kwaioua_taba', entry: entry('far') });
    expect(audio.play).not.toHaveBeenCalled();
    events.get('town:join')!.next({ mapId: 'map_town', entry: entry('a') });
    events.get('town:join')!.next({ mapId: 'map_town', entry: entry('b') });
    expect(audio.play.calls.allArgs()).toEqual([['warpArrival']]);
    events.get('town:update')!.next({ mapId: 'map_town', entry: entry('a') });
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('hears its own arrival before the new roster lands', () => {
    events.get('town:join')!.next({ mapId: 'map_kwaioua_taba', entry: entry('hero') });
    expect(audio.play).toHaveBeenCalledOnceWith('warpArrival');
  });

  const ids = () => store.entries().map(e => e.characterId);

  it('keeps newer profile and movement independently when updates cross', () => {
    events.get('town:roster')!.next({ mapId:'map_town', serverNow:1, entries:[entry('hero', {rev:5, profileVersion:2, name:'New', selectedEmblem:'pre_alpha'})] });
    events.get('town:update')!.next({mapId:'map_town', entry:entry('hero', {rev:6, profileVersion:1, name:'Old', selectedEmblem:null, move:{fromX:0,fromZ:0,toX:1,toZ:1,at:1}})});
    expect(store.entries()[0].name).toBe('New'); expect(store.entries()[0].selectedEmblem).toBe('pre_alpha'); expect(store.entries()[0].rev).toBe(6);
    events.get('town:update')!.next({mapId:'map_town', entry:entry('hero', {rev:4, profileVersion:3, name:'Newest', selectedEmblem:null, souls:2})});
    expect(store.entries()[0].name).toBe('Newest'); expect(store.entries()[0].souls).toBe(2); expect(store.entries()[0].rev).toBe(6); expect(store.entries()[0].move?.toX).toBe(1);
  });

  it('a global chat line from someone in my town becomes speech; others and announcements do not', () => {
    const said: any[] = [];
    store.speech.subscribe(s => said.push(s));
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1000, entries: [entry('hero'), entry('a')] });
    const chat = events.get('chat:message')!;
    chat.next({ id: '1', channel: 'global', senderCharacterId: 'a', username: 'A', message: 'olá!', sentAt: 'x' });
    chat.next({ id: '2', channel: 'global', senderCharacterId: 'hero', username: 'HERO', message: 'oi', sentAt: 'x' });
    chat.next({ id: '3', channel: 'global', senderCharacterId: 'far', username: 'FAR', message: 'not here', sentAt: 'x' });
    chat.next({ id: '4', channel: 'global', type: 'server_announce', key: 'k', message: 'drop!', sentAt: 'x' });
    chat.next({ id: '5', channel: 'market', senderCharacterId: 'a', message: 'sold', sentAt: 'x' });
    expect(said).toEqual([{ characterId: 'a', message: 'olá!' }, { characterId: 'hero', message: 'oi' }]);
  });

  const leg = (animalId: string, rev: number, extra: Record<string, unknown> = {}) => ({
    animalId, species: 'chicken', rev, from: { x: 1, z: 1 }, to: { x: 2, z: 2 }, startAt: 10, endAt: 20, gait: 'walk', ...extra,
  });

  it('keeps the highest fauna rev per animal and drops an older leg that arrives late', () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero')], fauna: [leg('hen', 3)] });
    expect(store.fauna().map(l => [l.animalId, l.rev])).toEqual([['hen', 3]]);
    events.get('town:fauna')!.next({ mapId: 'map_town', leg: leg('hen', 5, { gait: 'run' }) });
    events.get('town:fauna')!.next({ mapId: 'map_town', leg: leg('hen', 4, { gait: 'fly' }) });
    expect(store.fauna().length).toBe(1);
    expect(store.fauna()[0].rev).toBe(5);
    expect(store.fauna()[0].gait).toBe('run');
    events.get('town:fauna')!.next({ mapId: 'map_town', leg: leg('dog', 1, { species: 'dog' }) });
    expect(store.fauna().map(l => l.animalId).sort()).toEqual(['dog', 'hen']);
    // Another town's animals are not mine.
    events.get('town:fauna')!.next({ mapId: 'map_outpost', leg: leg('other', 9) });
    expect(store.fauna().some(l => l.animalId === 'other')).toBeFalse();
    // A snapshot merges by rev too: it never rolls an animal back.
    events.get('town:fauna:snapshot')!.next({ mapId: 'map_town', serverNow: 2, legs: [leg('hen', 4), leg('dog', 2, { species: 'dog' })] });
    expect(store.fauna().find(l => l.animalId === 'hen')!.rev).toBe(5);
    expect(store.fauna().find(l => l.animalId === 'dog')!.rev).toBe(2);
  });

  it('clickFauna sends town:faunaClick with the animal and swallows a failure (no toast)', async () => {
    socket.emit.calls.reset();
    await store.clickFauna('aramaia_monkey');
    expect(socket.emit).toHaveBeenCalledWith('town:faunaClick', { animalId: 'aramaia_monkey' });
    socket.emit.and.rejectWith(new Error('offline'));
    await expectAsync(store.clickFauna('aramaia_monkey')).toBeResolved();
  });

  it('an animal leg for the town I am arriving in, sent before its roster, is kept for it', () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero')], fauna: [leg('hen', 3)] });
    // Arriving in the Outpost: its first tick goes out before my roster sync answers.
    events.get('town:fauna')!.next({ mapId: 'map_outpost', leg: leg('dog', 9, { species: 'dog', gait: 'run' }) });
    expect(store.fauna().some(l => l.animalId === 'dog')).toBeFalse();
    // The roster (read just before that tick) still carries the older leg: the newer one wins.
    events.get('town:roster')!.next({ mapId: 'map_outpost', serverNow: 2, entries: [entry('hero')], fauna: [leg('dog', 7, { species: 'dog' })] });
    expect(store.fauna().map(l => [l.animalId, l.rev, l.gait])).toEqual([['dog', 9, 'run']]);
  });

  it('a heartbeat (town:fauna:snapshot) heals a missed leg, and one for the town I am arriving in waits for its roster', () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero')], fauna: [leg('hen', 3)] });
    // The hen's rev 5 delta was lost; the heartbeat carries it.
    events.get('town:fauna:snapshot')!.next({ mapId: 'map_town', serverNow: 2, legs: [leg('hen', 5, { gait: 'run' })] });
    expect(store.fauna().map(l => [l.animalId, l.rev])).toEqual([['hen', 5]]);
    // Moved into the Outpost room before the roster answers: the heartbeat is kept, not dropped.
    events.get('town:fauna:snapshot')!.next({ mapId: 'map_outpost', serverNow: 3, legs: [leg('dog', 9, { species: 'dog' })] });
    expect(store.fauna().some(l => l.animalId === 'dog')).toBeFalse();
    events.get('town:roster')!.next({ mapId: 'map_outpost', serverNow: 4, entries: [entry('hero')], fauna: [leg('dog', 0, { species: 'dog', gait: 'idle' })] });
    expect(store.fauna().map(l => [l.animalId, l.rev])).toEqual([['dog', 9]]);
  });

  it('in a town, the animals are fetched again shortly after arriving and then every few seconds', async () => {
    jasmine.clock().install();
    try {
      socket.emit.calls.reset();
      socket.emit.and.callFake(async (event: string, body: any) =>
        event === 'town:faunaSync' ? { mapId: body.mapId, serverNow: 5, legs: [leg('hen', 8, { gait: 'run' })] } : {});
      events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero')], fauna: [leg('hen', 3)] });
      const syncs = () => socket.emit.calls.allArgs().filter((a: any[]) => a[0] === 'town:faunaSync');
      jasmine.clock().tick(FAUNA_RESYNC_FIRST_MS - 1);
      expect(syncs().length).toBe(0);
      jasmine.clock().tick(1);
      expect(syncs()).toEqual([['town:faunaSync', { mapId: 'map_town' }]]);
      await Promise.resolve(); await Promise.resolve();
      expect(store.fauna().map(l => [l.animalId, l.rev])).toEqual([['hen', 8]]);
      jasmine.clock().tick(FAUNA_RESYNC_EVERY_MS);
      expect(syncs().length).toBe(2);
      // An answer for a town I already left is dropped; out of town nothing is asked.
      socket.emit.and.callFake(async (event: string) =>
        event === 'town:faunaSync' ? { mapId: 'map_town', serverNow: 6, legs: [leg('ghost', 1)] } : {});
      events.get('town:roster')!.next({ mapId: null, serverNow: 7, entries: [] });
      jasmine.clock().tick(FAUNA_RESYNC_EVERY_MS * 3);
      await Promise.resolve(); await Promise.resolve();
      expect(syncs().length).toBe(2);
      expect(store.fauna()).toEqual([]);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('a town change clears the animals; the new roster brings its own', () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero')], fauna: [leg('hen', 3)] });
    events.get('town:roster')!.next({ mapId: 'map_outpost', serverNow: 2, entries: [entry('hero')], fauna: [leg('dog', 7, { species: 'dog' })] });
    expect(store.fauna().map(l => l.animalId)).toEqual(['dog']);
    events.get('town:roster')!.next({ mapId: null, serverNow: 3, entries: [] });
    expect(store.fauna()).toEqual([]);
  });

  it('applies roster → join → update(sleep) → leave in order', () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1000, entries: [entry('hero'), entry('a')] });
    expect(store.mapId()).toBe('map_town');
    expect(ids()).toEqual(['hero', 'a']);
    expect(clock.seed).toHaveBeenCalledWith(1000);

    events.get('town:join')!.next({ mapId: 'map_town', entry: entry('b') });
    expect(ids()).toEqual(['hero', 'a', 'b']);

    events.get('town:update')!.next({ mapId: 'map_town', entry: entry('a', { sleeping: { at: 42 } }) });
    expect(store.entries().find(e => e.characterId === 'a')!.sleeping).toEqual({ at: 42 });

    events.get('town:leave')!.next({ mapId: 'map_town', characterId: 'a' });
    expect(ids()).toEqual(['hero', 'b']);
  });

  it('my own town:leave (trip start) closes my town and resyncs; my own town:join reopens it', async () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero'), entry('a')] });
    socket.emit.calls.reset();
    socket.emit.and.callFake(async (event: string) => event === 'town:syncRoster' ? { mapId: null, serverNow: 2, entries: [] } : {});
    events.get('town:leave')!.next({ mapId: 'map_town', characterId: 'hero' });
    expect(store.mapId()).toBeNull();
    expect(store.isTown('map_town')).toBeFalse();
    expect(store.entries()).toEqual([]);
    socket.emit.and.callFake(async (event: string) => event === 'town:syncRoster' ? { mapId: 'map_town', serverNow: 3, entries: [entry('hero')] } : {});
    events.get('town:join')!.next({ mapId: 'map_town', entry: entry('hero') });
    await Promise.resolve(); await Promise.resolve();
    expect(socket.emit).toHaveBeenCalledWith('town:syncRoster', undefined);
    expect(store.mapId()).toBe('map_town');
  });

  it('ignores deltas for another mapId', () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero')] });
    events.get('town:join')!.next({ mapId: 'map_aramaia_city', entry: entry('x') });
    events.get('town:update')!.next({ mapId: 'map_aramaia_city', entry: entry('hero', { sleeping: { at: 1 } }) });
    events.get('town:leave')!.next({ mapId: 'map_aramaia_city', characterId: 'hero' });
    expect(ids()).toEqual(['hero']);
    expect(store.entries()[0].sleeping).toBeNull();
  });

  it('isTown only for the town the server put us in', () => {
    expect(store.isTown('map_town')).toBeFalse();
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [] });
    expect(store.isTown('map_town')).toBeTrue();
    expect(store.isTown('map_outpost')).toBeFalse();
    expect(store.isTown(null)).toBeFalse();
  });

  it('resyncs the roster and the clock when the socket connects', async () => {
    connection.next('connected');
    await Promise.resolve(); await Promise.resolve();
    expect(socket.emit).toHaveBeenCalledWith('town:syncRoster', undefined);
    expect(clock.sync).toHaveBeenCalled();
    expect(store.mapId()).toBe('map_town');
  });

  it('sleep() and wake() apply the authoritative entry', async () => {
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1, entries: [entry('hero')] });
    await store.sleep();
    expect(store.self()!.sleeping).toEqual({ at: 5 });
    await store.wake();
    expect(store.self()!.sleeping).toBeNull();
    expect(store.self()!.wakeFrom).toEqual({ x: 1, z: 2, at: 6 });
  });

  it('sleep() rejects with the server error code', async () => {
    socket.emit.and.resolveTo({ success: false, error: 'NOT_IN_TOWN' });
    await expectAsync(store.sleep()).toBeRejectedWithError('NOT_IN_TOWN');
  });

  it('moveTo() sends the deck level (Caelum wall top) and leaves ground moves as { x, z }', async () => {
    socket.emit.and.resolveTo({ success: true, entry: entry('hero') });
    await store.moveTo({ x: 3, z: 20, level: 'caelum_wall' });
    expect(socket.emit).toHaveBeenCalledWith('town:move', { x: 3, z: 20, level: 'caelum_wall' });
    await store.moveTo({ x: 12, z: 30 });
    expect(socket.emit).toHaveBeenCalledWith('town:move', { x: 12, z: 30 });
  });
});

describe('TownStore — Smashing Spree vases', () => {
  let events: Map<string, Subject<any>>;
  let socket: any;
  let clock: jasmine.SpyObj<ServerClockService>;
  let store: TownStore;
  let selfPos: [number, number] | null;
  let inventory: { load: jasmine.Spy };
  let character: ReturnType<typeof signal<any>>;
  const vases = [{ id: 'v000', x: 10, z: 10, rot: 0, variant: 0 }, { id: 'v001', x: 20, z: 20, rot: 0, variant: 1 }];
  const hits = () => socket.emit.calls.allArgs().filter((a: any[]) => a[0] === 'town:hitVase');
  const moves = () => socket.emit.calls.allArgs().filter((a: any[]) => a[0] === 'town:move');

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(1_000_000));
    events = new Map();
    socket = {
      connect: () => {},
      on: (event: string) => { const s = new Subject(); events.set(event, s); return s; },
      onConnectionState: () => new Subject(),
      emit: jasmine.createSpy('emit').and.callFake(async (event: string) => {
        if (event === 'town:hitVase') return { success: true, vaseId: 'v000', prize: null };
        if (event === 'town:move') return { success: true, entry: entry('hero') };
        return {};
      }),
    };
    clock = jasmine.createSpyObj('ServerClockService', ['now', 'seed', 'sync']);
    clock.now.and.callFake(() => Date.now());
    clock.sync.and.resolveTo();
    inventory = { load: jasmine.createSpy('load').and.resolveTo() };
    character = signal<any>({ id: 'hero', currentMapId: 'map_town' });
    TestBed.configureTestingModule({ providers: [
      TownStore,
      { provide: GameSocketService, useValue: socket },
      { provide: ServerClockService, useValue: clock },
      { provide: CharacterStore, useValue: { character } },
      { provide: InventoryStore, useValue: inventory },
    ] });
    store = TestBed.inject(TownStore);
    store.start();
    selfPos = [10.5, 10];
    store.setSelfPosition(() => selfPos);
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1_000_000, entries: [entry('hero')], townEvent: { eventKey: 'ss-1', mapId: 'map_town', startsAt: 970_000, endsAt: 1_120_000, vases } });
  });
  afterEach(() => { store.stop(); jasmine.clock().uninstall(); });

  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

  it('a roster snapshot with an event sets the live vases', () => {
    expect(store.vaseEvent()!.vases.map(v => v.id)).toEqual(['v000', 'v001']);
  });

  it('vaseBroken removes the vase and is re-emitted; ended clears the event', () => {
    const seen: any[] = [];
    store.vaseBreaks.subscribe(b => seen.push(b));
    events.get('town:event:vaseBroken')!.next({ mapId: 'map_town', eventKey: 'ss-1', vaseId: 'v001', byCharacterId: 'x', at: 1, prize: true });
    expect(store.vaseEvent()!.vases.map(v => v.id)).toEqual(['v000']);
    expect(seen).toEqual([jasmine.objectContaining({ vaseId: 'v001', byCharacterId: 'x', prize: true })]);
    events.get('town:event:ended')!.next({ mapId: 'map_town', eventKey: 'ss-1', reason: 'timeout' });
    expect(store.vaseEvent()).toBeNull();
  });

  it('town:event:vases for another town is ignored', () => {
    events.get('town:event:vases')!.next({ mapId: 'map_outpost', eventKey: 'ss-2', endsAt: 2_000_000, vases: [] });
    expect(store.vaseEvent()!.eventKey).toBe('ss-1');
  });

  it('the event clears itself when endsAt passes', () => {
    jasmine.clock().tick(120_001);
    expect(store.vaseEvent()).toBeNull();
  });

  it('in range: hits immediately without moving', async () => {
    await store.breakVase('v000');
    await flush();
    expect(hits()).toEqual([['town:hitVase', { vaseId: 'v000' }]]);
    expect(moves().length).toBe(0);
  });

  it('out of range: walks to the vase, then hits once on arrival', async () => {
    selfPos = [14, 10];
    await store.breakVase('v000');
    await flush();
    expect(moves()).toEqual([['town:move', { vaseId: 'v000' }]]);
    expect(hits().length).toBe(0);
    jasmine.clock().tick(500);
    await flush();
    expect(hits().length).toBe(0);
    selfPos = [10.6, 10];
    jasmine.clock().tick(150);
    await flush();
    jasmine.clock().tick(150);
    await flush();
    expect(hits()).toEqual([['town:hitVase', { vaseId: 'v000' }]]);
  });

  it('a second hit within 1000 ms waits for the cooldown', async () => {
    await store.breakVase('v000');
    await flush();
    socket.emit.and.callFake(async (event: string) => event === 'town:hitVase' ? { success: true, vaseId: 'v001', prize: null } : { success: true, entry: entry('hero') });
    selfPos = [20.3, 20];
    await store.breakVase('v001');
    await flush();
    expect(hits().length).toBe(1);
    jasmine.clock().tick(1100);
    await flush();
    expect(hits().length).toBe(2);
    expect(hits()[1]).toEqual(['town:hitVase', { vaseId: 'v001' }]);
  });

  it('a ground click cancels a pending hit', async () => {
    selfPos = [14, 10];
    await store.breakVase('v000');
    await store.moveTo({ x: 1, z: 1 });
    selfPos = [10.2, 10];
    jasmine.clock().tick(2000);
    await flush();
    expect(hits().length).toBe(0);
  });

  it('a prize that went to the bag reloads the inventory', async () => {
    socket.emit.and.callFake(async (event: string) => event === 'town:hitVase' ? { success: true, vaseId: 'v000', prize: { itemId: 'mega_elixir', quantity: 20, via: 'bag' } } : {});
    await store.breakVase('v000');
    await flush();
    expect(inventory.load).toHaveBeenCalled();
  });

  it('eventMusic: the live event of my town, with its start and the server time', () => {
    expect(store.eventMusic()).toEqual({ key: 'ss-1', startsAt: 970_000, now: 1_000_000 });
    expect(store.vaseEvent()!.startsAt).toBe(970_000);
  });

  it('eventMusic: none once the event ends (early or by time)', () => {
    events.get('town:event:ended')!.next({ mapId: 'map_town', eventKey: 'ss-1', reason: 'all-prizes-found' });
    expect(store.eventMusic()).toBeNull();
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1_000_000, entries: [entry('hero')], event: { eventKey: 'ss-1', mapId: 'map_town', startsAt: 970_000, endsAt: 1_120_000, vases } });
    jasmine.clock().tick(120_000);
    expect(store.eventMusic()).toBeNull();
  });

  it('eventMusic: leaving town drops it at once; a snapshot on return brings it back', () => {
    events.get('town:leave')!.next({ mapId: 'map_town', characterId: 'hero' });
    expect(store.vaseEvent()).toBeNull();
    expect(store.eventMusic()).toBeNull();
    jasmine.clock().tick(60_000);
    events.get('town:roster')!.next({ mapId: 'map_town', serverNow: 1_060_000, entries: [entry('hero')], event: { eventKey: 'ss-1', mapId: 'map_town', startsAt: 970_000, endsAt: 1_120_000, vases } });
    expect(store.eventMusic()).toEqual({ key: 'ss-1', startsAt: 970_000, now: 1_060_000 });
  });

  it('eventMusic: not while the character is on another map', () => {
    character.set({ id: 'hero', currentMapId: 'map_green_grounds_0' });
    expect(store.eventMusic()).toBeNull();
  });

  it('town:event:vases carries the start', () => {
    events.get('town:event:vases')!.next({ mapId: 'map_town', eventKey: 'ss-2', startsAt: 1_000_000, endsAt: 1_300_000, vases });
    expect(store.eventMusic()).toEqual({ key: 'ss-2', startsAt: 1_000_000, now: 1_000_000 });
  });
});
