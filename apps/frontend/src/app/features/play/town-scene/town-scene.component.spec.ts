import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NgZone, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { GameAudioService } from '../../../shared/game-audio.service';
import type { TownRosterEntry, TownSceneDef } from '@nanommo/shared';
import { CharacterStore } from '../../../core/game.store';
import { PartyStore } from '../../../core/party.store';
import { ServerClockService } from '../../../core/server-clock.service';
import { TownStore } from '../../../core/town.store';
import { CatalogService } from '../../../core/catalog.service';
import { TownSceneComponent } from './town-scene.component';
import { TOWN_SCENE_ENV, VASE_CONTACT_MS, type TownSceneRuntimeHandle, type TownSceneRuntimeInit } from './town-scene.types';
import { rankForRender, TOWN_RENDER_CAP } from './town-render-order';

const entry = (characterId: string, extra: Partial<TownRosterEntry> = {}): TownRosterEntry => ({
  characterId, name: characterId, level: 1, appearance: null, sex: 'male', heightCm: 175, seed: 1, online: false,
  sleeping: { at: 1 }, wakeFrom: null, lastSeenAt: '2026-11-01T00:00:00.000Z', ...extra,
});

describe('rankForRender', () => {
  it('caps at 100 with self, party, online, then offline by lastSeenAt desc', () => {
    expect(TOWN_RENDER_CAP).toBe(100);
    const list = Array.from({ length: 150 }, (_, i) => entry(`p${i}`, { lastSeenAt: new Date(Date.UTC(2026, 10, 1) + i * 1000).toISOString() }));
    list[40] = entry('p40', { online: true });
    const ranked = rankForRender(list, 'p149', new Set(['p10']));
    expect(ranked.length).toBe(100);
    expect(ranked.slice(0, 3).map(e => e.characterId)).toEqual(['p149', 'p10', 'p40']);
    expect(ranked[3].characterId).toBe('p148');
    expect(ranked.at(-1)!.characterId).toBe('p52');
  });
});

describe('TownSceneComponent', () => {
  let runtime: jasmine.SpyObj<TownSceneRuntimeHandle>;
  let init: TownSceneRuntimeInit | null;
  let entries: ReturnType<typeof signal<TownRosterEntry[]>>;
  let moveTo: jasmine.Spy;
  let navigate: jasmine.Spy;
  let breakVase: jasmine.Spy;
  let clickFauna: jasmine.Spy;
  let setSelfPosition: jasmine.Spy;
  let vaseEvent: ReturnType<typeof signal<any>>;
  let vaseBreaks: Subject<any>;
  let speech: Subject<any>;
  let npcToApproach: ReturnType<typeof signal<string | null>>;
  let audio: jasmine.SpyObj<GameAudioService>;

  beforeEach(() => {
    breakVase = jasmine.createSpy('breakVase').and.resolveTo();
    clickFauna = jasmine.createSpy('clickFauna').and.resolveTo();
    setSelfPosition = jasmine.createSpy('setSelfPosition');
    vaseEvent = signal<any>(null);
    vaseBreaks = new Subject();
    speech = new Subject();
    npcToApproach = signal<string | null>(null);
    audio = jasmine.createSpyObj<GameAudioService>('audio', ['playAt', 'play']);
    init = null;
    runtime = jasmine.createSpyObj<TownSceneRuntimeHandle>('runtime', ['setCharacters', 'setSelection', 'setNpcMarks', 'setActive', 'pick', 'walkPoint', 'markDestination', 'pan', 'zoom', 'resize', 'dispose', 'screenPositionOf', 'setVases', 'breakVase', 'selfPosition', 'setHoveredVase', 'say', 'worldPositionOf', 'levelOf', 'setBottomInset', 'talkTo', 'talking']);
    moveTo = jasmine.createSpy('moveTo').and.resolveTo();
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    entries = signal<TownRosterEntry[]>([]);
    const def = { mapId: 'map_town', size: { w: 72, h: 72 }, npcSpots: { blacksmith_loren: { x: 1, z: 1, facing: 0 } } } as unknown as TownSceneDef;
    catalogStub = {
      npcCatalog: signal<any[]>([{ id: 'blacksmith_loren', name: 'Loren' }, { id: 'william', name: 'William' }]),
      npcVendor: signal<any>({ id: 'william', name: 'William' }),
      maps: signal<any[]>([{ id: 'map_town', npcIds: ['william', 'blacksmith_loren'] }, { id: 'map_kwaioua_taba', npcIds: ['paje_piata'] }]),
      load: async () => undefined,
    };
    TestBed.configureTestingModule({
      imports: [TownSceneComponent],
      providers: [
        { provide: TOWN_SCENE_ENV, useValue: {
          webglAvailable: () => true,
          loadScene: async () => def,
          createRuntime: async (_host: HTMLElement, i: TownSceneRuntimeInit) => { init = i; return runtime; },
        } },
        { provide: TownStore, useValue: { entries, mapId: signal('map_town'), moveTo, breakVase, clickFauna, setSelfPosition, vaseEvent, vaseBreaks, speech, npcToApproach } },
        { provide: GameAudioService, useValue: audio },
        { provide: Router, useValue: { navigate } },
        { provide: CharacterStore, useValue: { character: signal({ id: 'hero' }) } },
        { provide: PartyStore, useValue: { members: signal([]) } },
        { provide: ServerClockService, useValue: { now: () => 123 } },
        { provide: CatalogService, useValue: catalogStub },
      ],
    });
  });

  let catalogStub: any;

  async function create() {
    const fixture = TestBed.createComponent(TownSceneComponent);
    fixture.componentRef.setInput('mapId', 'map_town');
    fixture.detectChanges();
    for (let i = 0; i < 5 && !init; i++) await new Promise(r => setTimeout(r));
    fixture.detectChanges();
    return fixture;
  }

  it('creates the runtime (render loop, model loads) outside the Angular zone', async () => {
    let createdInZone: boolean | null = null;
    TestBed.overrideProvider(TOWN_SCENE_ENV, { useValue: {
      webglAvailable: () => true,
      loadScene: async () => ({ mapId: 'map_town', size: { w: 72, h: 72 }, npcSpots: {} }),
      createRuntime: async (_host: HTMLElement, i: TownSceneRuntimeInit) => { createdInZone = NgZone.isInAngularZone(); init = i; return runtime; },
    } });
    await TestBed.inject(NgZone).run(() => create());
    expect(createdInZone).toBeFalse();
  });

  it('pointermove over the scene is handled outside the Angular zone (hover alone never re-checks the app)', async () => {
    const fixture = await create();
    let movedInZone: boolean | null = null;
    runtime.pick.and.callFake(() => { movedInZone = NgZone.isInAngularZone(); return null; });
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    TestBed.inject(NgZone).run(() => host.dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 10, pointerId: 7, pointerType: 'mouse', bubbles: true })));
    expect(movedInZone).toBeFalse();
  });

  it('hands the runtime the scene, the server clock and the NPC names', async () => {
    await create();
    expect(init).not.toBeNull();
    expect(init!.def.mapId).toBe('map_town');
    expect(init!.now()).toBe(123);
    expect(init!.npcNames['blacksmith_loren']).toBe('Loren');
  });

  it('updates new NPC options on the mounted scene when the player reads them', async () => {
    const fixture = await create();
    fixture.componentRef.setInput('npcMarks', { william: 'ready' });
    fixture.detectChanges();
    expect(runtime.setNpcMarks).toHaveBeenCalledWith({ william: 'ready' });
    fixture.componentRef.setInput('npcMarks', {});
    fixture.detectChanges();
    expect((runtime.setNpcMarks as jasmine.Spy).calls.mostRecent().args).toEqual([{}]);
    expect(runtime.dispose).not.toHaveBeenCalled();
  });

  it('renders exactly 100 of 150 entries, always including the own character', async () => {
    entries.set([...Array.from({ length: 149 }, (_, i) => entry(`p${i}`)), entry('hero', { online: true, lastSeenAt: '2020-01-01T00:00:00.000Z' })]);
    const fixture = await create();
    fixture.detectChanges();
    const [rendered, selfId] = runtime.setCharacters.calls.mostRecent().args;
    expect(rendered.length).toBe(100);
    expect(rendered[0].characterId).toBe('hero');
    expect(selfId).toBe('hero');
  });

  it('an NPC chosen in the selector is walked to as if clicked, also the one who walks', async () => {
    const fixture = await create();
    const choose = (id: string) => { fixture.componentRef.setInput('selection', { kind: 'npc', id }); npcToApproach.set(id); fixture.detectChanges(); };
    choose('blacksmith_loren');
    expect(moveTo).toHaveBeenCalledOnceWith({ npcId: 'blacksmith_loren' });
    expect(npcToApproach()).toBeNull();
    runtime.worldPositionOf.and.returnValue([10, 0] as any); runtime.selfPosition.and.returnValue([0, 0]); runtime.levelOf.and.returnValue(undefined as any);
    choose('william');
    expect(moveTo.calls.mostRecent().args[0].npcId).toBeUndefined();
    expect(moveTo.calls.mostRecent().args[0].x).toBeCloseTo(8.4, 1);
    moveTo.calls.reset(); fixture.componentRef.setInput('selection', null); npcToApproach.set('blacksmith_loren'); fixture.detectChanges();
    expect(moveTo).withContext('no longer the one chosen').not.toHaveBeenCalled();
  });

  it('tells when the ground is clicked, never when the camera is dragged', async () => {
    const fixture = await create();
    let clicks = 0; fixture.componentInstance.groundClicked.subscribe(() => clicks++);
    runtime.pick.and.returnValue(null); runtime.walkPoint.and.returnValue({ x: 1, z: 2, y: 0 } as any);
    const point = (type: string, x: number) => new PointerEvent(type, { clientX: x, clientY: 40, pointerId: 3, pointerType: 'mouse', button: 0 });
    const scene = fixture.componentInstance as any;
    scene.onPointerDown(point('pointerdown', 40)); scene.onPointerMove(point('pointermove', 140)); scene.onPointerUp(point('pointerup', 140));
    expect(clicks).toBe(0);
    scene.onPointerDown(point('pointerdown', 40)); scene.onPointerUp(point('pointerup', 40));
    expect(clicks).toBe(1);
  });

  it('while somebody talks up close, a click beside them only says goodbye: nobody walks off, not even on the sky', async () => {
    const fixture = await create();
    fixture.componentRef.setInput('talkingTo', 'blacksmith_loren'); fixture.detectChanges();
    expect(runtime.talkTo!).toHaveBeenCalledWith('blacksmith_loren');
    let clicks = 0; fixture.componentInstance.groundClicked.subscribe(() => clicks++);
    (runtime.talking as jasmine.Spy).and.returnValue(true); runtime.pick.and.returnValue(null); runtime.walkPoint.and.returnValue(null);
    const click = () => { const scene = fixture.componentInstance as any; for (const type of ['onPointerDown', 'onPointerUp']) scene[type](new PointerEvent('pointerdown', { clientX: 40, clientY: 40, pointerId: 3, button: 0 })); };
    click(); expect([clicks, moveTo.calls.count()]).toEqual([1, 0]);
    fixture.componentRef.setInput('talkingTo', ''); fixture.detectChanges();
    expect(runtime.talkTo!).toHaveBeenCalledWith(null);
  });

  it('in a conversation another NPC is chosen, and a click on anybody or anything else, the one who talks too, only closes it', async () => {
    const fixture = await create(), scene = fixture.componentInstance as any;
    fixture.componentRef.setInput('talkingTo', 'blacksmith_loren'); fixture.detectChanges();
    (runtime.talking as jasmine.Spy).and.returnValue(true);
    let closes = 0; const chosen: string[] = [], people: unknown[] = [];
    scene.groundClicked.subscribe(() => closes++); scene.npcSelected.subscribe((id: string) => chosen.push(id)); scene.characterSelected.subscribe((one: unknown) => people.push(one));
    const click = (kind: string, id: string) => { runtime.pick.and.returnValue({ kind, id } as any); for (const type of ['onPointerDown', 'onPointerUp']) scene[type](new PointerEvent('pointerdown', { clientX: 40, clientY: 40, pointerId: 3, button: 0 })); };
    click('npc', 'blacksmith_loren'); expect(closes).withContext('a double click').toBe(0);
    scene.talkingSince = -Infinity;
    for (const [kind, id] of [['npc', 'blacksmith_loren'], ['character', 'p1'], ['shop', 'p1'], ['fauna', 'monkey'], ['vase', 'v']]) click(kind, id);
    expect([closes, chosen, people, moveTo.calls.count()]).toEqual([5, [], [], 0]);
    click('npc', 'william'); expect([closes, chosen]).toEqual([5, ['william']]);
  });

  it('a click on an NPC emits npcSelected', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'npc', id: 'blacksmith_loren' });
    const picked: string[] = [];
    fixture.componentInstance.npcSelected.subscribe(id => picked.push(id));
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 102, clientY: 101, pointerId: 1, bubbles: true }));
    expect(picked).toEqual(['blacksmith_loren']);
    expect(moveTo).toHaveBeenCalledOnceWith({ npcId: 'blacksmith_loren' });
  });

  it("hands the runtime the current map's npcIds (who is in this town, wanderers included)", async () => {
    await create();
    expect(init!.npcIds).toEqual(['william', 'blacksmith_loren']);
  });

  it('waits for the catalogue: maps empty at mount but filled by load() still gives William to the runtime', async () => {
    const maps = catalogStub.maps;
    maps.set([]);
    catalogStub.load = async () => { maps.set([{ id: 'map_town', npcIds: ['william', 'blacksmith_loren'] }]); };
    await create();
    expect(init!.npcIds).toEqual(['william', 'blacksmith_loren']);
  });

  it("names the vendor NPC (William lives in npc_vendor.json) without overriding npc_catalog names", async () => {
    catalogStub.npcCatalog.set([{ id: 'blacksmith_loren', name: 'Loren' }]);
    catalogStub.npcVendor.set({ id: 'william', name: 'william', locales: { 'en-US': { name: 'William' }, 'pt-BR': { name: 'William' } } });
    await create();
    expect(init!.npcNames['william']).toBe('William');
    expect(init!.npcNames['blacksmith_loren']).toBe('Loren');
    catalogStub.npcCatalog.set([{ id: 'william', name: 'Guilherme' }]);
    init = null;
    await create();
    expect(init!.npcNames['william']).toBe('Guilherme');
  });

  it('a click on William (walking) emits npcSelected at once and walks to 1.6 short of where he is now', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'npc', id: 'william' });
    runtime.worldPositionOf.and.returnValue([40, 30]);
    runtime.selfPosition.and.returnValue([30, 30]);
    const picked: string[] = [];
    fixture.componentInstance.npcSelected.subscribe(id => picked.push(id));
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    expect(picked).toEqual(['william']);
    expect(runtime.worldPositionOf).toHaveBeenCalledWith('npc', 'william');
    expect(moveTo).toHaveBeenCalledTimes(1);
    const target = moveTo.calls.mostRecent().args[0];
    expect(target.npcId).toBeUndefined();
    expect(target.x).toBeCloseTo(38.4, 6);
    expect(target.z).toBeCloseTo(30, 6);
  });

  it('a click on William up on a deck walks up there after him', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'npc', id: 'william' });
    runtime.worldPositionOf.and.returnValue([2, 22]);
    runtime.selfPosition.and.returnValue([2, 40]);
    runtime.levelOf.and.returnValue('caelum_wall');
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    expect(moveTo).toHaveBeenCalledTimes(1);
    expect(moveTo.calls.mostRecent().args[0]).toEqual({ x: 2, z: jasmine.any(Number), level: 'caelum_wall' });
  });

  it('a click on empty ground marks the point and asks the server to walk there', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue(null);
    runtime.walkPoint.and.returnValue({ x: 12.5, z: 30, level: null, y: 0 });
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    expect(runtime.markDestination).toHaveBeenCalledOnceWith(12.5, 30, 0);
    expect(moveTo).toHaveBeenCalledOnceWith({ x: 12.5, z: 30 });
  });

  it('a click on the wall top (Caelum) sends the deck level and marks the point up there', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue(null);
    runtime.walkPoint.and.returnValue({ x: 3, z: 20.5, level: 'caelum_wall', y: 14 });
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    expect(runtime.markDestination).toHaveBeenCalledOnceWith(3, 20.5, 14);
    expect(moveTo).toHaveBeenCalledOnceWith({ x: 3, z: 20.5, level: 'caelum_wall' });
  });

  it('a click off the town ground (sky, outside the map) does nothing', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue(null);
    runtime.walkPoint.and.returnValue(null);
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    expect(moveTo).not.toHaveBeenCalled();
  });

  it('a click on a character emits characterSelected with the entry and the screen point', async () => {
    entries.set([entry('ana', { online: true })]);
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'character', id: 'ana' });
    const picked: any[] = [];
    fixture.componentInstance.characterSelected.subscribe(e => picked.push(e));
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    const box = host.getBoundingClientRect();
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: box.left + 50, clientY: box.top + 40, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: box.left + 50, clientY: box.top + 40, pointerId: 1, bubbles: true }));
    expect(picked.length).toBe(1);
    expect(picked[0].entry.characterId).toBe('ana');
    expect(picked[0].screen).toEqual([50, 40]);
  });

  it('a click on a shop bubble opens the Market filtered by that seller', async () => {
    entries.set([entry('ana', { online: true, name: 'Ana', shop: { title: 'Poções', until: 9e15 } })]);
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'shop', id: 'ana' });
    const picked: any[] = [];
    fixture.componentInstance.characterSelected.subscribe(e => picked.push(e));
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    const box = host.getBoundingClientRect();
    host.dispatchEvent(new PointerEvent('pointermove', { clientX: box.left + 50, clientY: box.top + 40, pointerId: 1, bubbles: true }));
    expect(fixture.componentInstance.hovering()).toBeTrue();
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: box.left + 50, clientY: box.top + 40, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: box.left + 50, clientY: box.top + 40, pointerId: 1, bubbles: true }));
    expect(navigate).toHaveBeenCalledWith(['/play/market'], { queryParams: { seller: 'ana', sellerName: 'Ana' } });
    expect(picked).toEqual([]);
    expect(moveTo).not.toHaveBeenCalled();
  });

  it('a 20 px drag that ends over a character pans and never selects it', async () => {
    entries.set([entry('ana', { online: true })]);
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'character', id: 'ana' });
    const picked: any[] = [];
    fixture.componentInstance.characterSelected.subscribe(e => picked.push(e));
    fixture.componentInstance.npcSelected.subscribe(e => picked.push(e));
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    for (let x = 104; x <= 120; x += 4) host.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 120, clientY: 100, pointerId: 1, bubbles: true }));
    expect(picked).toEqual([]);
    expect(runtime.pick).not.toHaveBeenCalled();
    expect(runtime.pan).toHaveBeenCalled();
  });

  it('a drag that returns to its start is still a drag (path length counts)', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'npc', id: 'blacksmith_loren' });
    const picked: string[] = [];
    fixture.componentInstance.npcSelected.subscribe(id => picked.push(id));
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointermove', { clientX: 115, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    expect(picked).toEqual([]);
  });

  it('hovering another player or an NPC shows a pointer cursor; myself and empty ground do not', async () => {
    const fixture = await create();
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    const hover = (hit: any) => {
      runtime.pick.and.returnValue(hit);
      host.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 60, pointerId: 1, pointerType: 'mouse', bubbles: true }));
      fixture.detectChanges();
      return host.classList.contains('town-scene--pickable');
    };
    expect(hover({ kind: 'character', id: 'ana' })).toBeTrue();
    expect(hover({ kind: 'npc', id: 'blacksmith_loren' })).toBeTrue();
    expect(hover({ kind: 'character', id: 'hero' })).toBeFalse();
    expect(hover(null)).toBeFalse();
  });

  it('hidden behind the map view: keeps its runtime and only pauses it', async () => {
    const fixture = await create();
    fixture.componentRef.setInput('active', false);
    fixture.detectChanges();
    expect(runtime.setActive).toHaveBeenCalledWith(false);
    expect(runtime.dispose).not.toHaveBeenCalled();
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    expect(runtime.setActive).toHaveBeenCalledWith(true);
  });

  it('passes the selection (blue ring) to the runtime', async () => {
    const fixture = await create();
    fixture.componentRef.setInput('selection', { kind: 'character', id: 'ana' });
    fixture.detectChanges();
    expect(runtime.setSelection).toHaveBeenCalledWith({ kind: 'character', id: 'ana' });
    fixture.componentRef.setInput('selection', { kind: 'npc', id: 'blacksmith_loren' });
    fixture.detectChanges();
    expect(runtime.setSelection).toHaveBeenCalledWith({ kind: 'npc', id: 'blacksmith_loren' });
  });

  it('disposes the runtime when destroyed', async () => {
    const fixture = await create();
    fixture.destroy();
    expect(runtime.dispose).toHaveBeenCalled();
  });

  it('a click on the monkey tells the server (town:faunaClick through the store) and does not walk', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'fauna', id: 'aramaia_monkey' });
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    expect(clickFauna).toHaveBeenCalledOnceWith('aramaia_monkey');
    expect(moveTo).not.toHaveBeenCalled();
    expect(runtime.markDestination).not.toHaveBeenCalled();
  });

  it('a click on a vase asks the store to break it (no ground walk)', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'vase', id: 'v007' });
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    host.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100, pointerId: 1, bubbles: true }));
    expect(breakVase).toHaveBeenCalledOnceWith('v007');
    expect(moveTo).not.toHaveBeenCalled();
    expect(runtime.markDestination).not.toHaveBeenCalled();
  });

  it('feeds the live vases to the runtime and gives the store the self position', async () => {
    await create();
    const vases = [{ id: 'v000', x: 1, z: 2, rot: 0, variant: 0 }];
    vaseEvent.set({ eventKey: 'ss-1', endsAt: 999, vases });
    TestBed.flushEffects();
    expect(runtime.setVases).toHaveBeenCalledWith(vases);
    expect(setSelfPosition).toHaveBeenCalled();
    runtime.selfPosition.and.returnValue([4, 5]);
    const provider = setSelfPosition.calls.mostRecent().args[0];
    expect(provider()).toEqual([4, 5]);
    vaseEvent.set(null);
    TestBed.flushEffects();
    expect(runtime.setVases).toHaveBeenCalledWith(null);
  });

  it('a chat line said in town shows as a speech bubble', async () => {
    await create();
    speech.next({ characterId: 'ana', message: 'bom dia!' });
    expect(runtime.say).toHaveBeenCalledOnceWith('ana', 'bom dia!');
  });

  it('a vase break plays the effect and a shatter that is quieter far away', async () => {
    await create();
    jasmine.clock().install();
    try {
    runtime.breakVase.and.returnValue([10, 0]);
    runtime.selfPosition.and.returnValue([0, 0]);
    vaseBreaks.next({ mapId: 'map_town', eventKey: 'ss-1', vaseId: 'v001', byCharacterId: 'ana', at: 1, prize: true });
    expect(runtime.breakVase).toHaveBeenCalledOnceWith('v001', 'ana', true);
    expect(audio.playAt).not.toHaveBeenCalled();
    jasmine.clock().tick(VASE_CONTACT_MS);
    const near = audio.playAt.calls.mostRecent().args;
    expect(near[0]).toBe('pot_shatter');
    expect(near[1].volume).toBeCloseTo(0.5, 2);
    expect(near[1].rate).toBeGreaterThanOrEqual(0.92);
    expect(near[1].rate).toBeLessThanOrEqual(1.08);
    runtime.breakVase.and.returnValue([40, 0]);
    vaseBreaks.next({ mapId: 'map_town', eventKey: 'ss-1', vaseId: 'v002', byCharacterId: 'ana', at: 2, prize: false });
    jasmine.clock().tick(VASE_CONTACT_MS);
    expect(audio.playAt.calls.mostRecent().args[1].volume).toBeCloseTo(0.15, 2);
    runtime.breakVase.and.returnValue(null);
    const calls = audio.playAt.calls.count();
    vaseBreaks.next({ mapId: 'map_town', eventKey: 'ss-1', vaseId: 'gone', byCharacterId: 'ana', at: 3, prize: false });
    jasmine.clock().tick(VASE_CONTACT_MS);
    expect(audio.playAt.calls.count()).toBe(calls);
    } finally { jasmine.clock().uninstall(); }
  });

  it('hovering a vase shows the pointer and highlights it', async () => {
    const fixture = await create();
    runtime.pick.and.returnValue({ kind: 'vase', id: 'v003' });
    const host: HTMLElement = fixture.nativeElement.querySelector('.town-scene');
    host.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 50, pointerId: 2, bubbles: true }));
    expect(fixture.componentInstance.hovering()).toBeTrue();
    expect(runtime.setHoveredVase).toHaveBeenCalledWith('v003');
  });

  it('tells the runtime how much of the view the chat covers, when it is ready and on every change', async () => {
    const fixture = await create();
    expect(runtime.setBottomInset).toHaveBeenCalledWith(0);
    fixture.componentRef.setInput('bottomInset', 198);
    fixture.detectChanges();
    expect(runtime.setBottomInset).toHaveBeenCalledWith(198);
  });
});
