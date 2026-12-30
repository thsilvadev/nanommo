import { ArenaCameraPreference } from './arena-camera-preference.service';
import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { defaultAppearance } from '@nanommo/shared';
import { BattleStore, CharacterStore, InventoryStore } from '../../../core/game.store';
import { CatalogService } from '../../../core/catalog.service';
import { LocaleService } from '../../../core/locale.service';
import { PartyStore } from '../../../core/party.store';
import { ServerClockService } from '../../../core/server-clock.service';
import { ArenaFeedbackOwner } from './arena-feedback-owner.service';
import { ARENA_SCENE_ENV, ArenaSceneComponent, type ArenaSpectatorSource } from './arena-scene.component';
import { STADIUM_PITCH_DEG } from './stadium/stadium-camera';
import { ArenaMonsterWarmup } from './arena-monster-warmup.service';
import type { ArenaFrameSource, ArenaRuntimeHandle } from './arena-runtime';
import { SOLO_V2_ENTRY } from './fixtures/solo-v2.fixture';
import { ArenaPassersComponent } from './passers/arena-passers.component';
import { GambitCardBarComponent } from './gambit-cards/gambit-card-bar.component';
import type { ArenaBattle } from './arena.types';

/** Stands in for the gambit card bar (its own spec covers it): records what the HUD paints. */
@Component({ selector: 'app-gambit-card-bar', standalone: true, template: '' })
class FakeCardBar {
  readonly active = input(false);
  readonly mapId = input<string | null>(null);
  readonly spectating = input(false);
  readonly painted: Array<{ battle: ArenaBattle | null; nowMs: number }> = [];
  paint(battle: ArenaBattle | null, nowMs: number): void { this.painted.push({ battle, nowMs }); }
}

/** Stands in for the passers (their own spec covers them): records clicks on the scenery. */
const clicks: Array<[number, number]> = [];
@Component({ selector: 'app-arena-passers', standalone: true, template: '', providers: [{ provide: ArenaPassersComponent, useExisting: FakePassers }] })
class FakePassers {
  readonly runtime = input<unknown>(null);
  readonly active = input(false);
  readonly mapId = input<string | null>(null);
  paint(): void {}
  pick(x: number, y: number): boolean { clicks.push([x, y]); return true; }
}

describe('ArenaSceneComponent', () => {
  const START = Date.parse(SOLO_V2_ENTRY.startAt);
  let now = START + 2 * 500 + 100;
  let source: ArenaFrameSource | null = null;
  let active = false;
  let lost: (() => void) | null = null;
  let characterState: ReturnType<typeof signal<any>>;
  let warmed: string[][] = [];
  const wanted = signal<string[]>(['mon_mutantbee']);
  const fake: ArenaRuntimeHandle = {
    setSource: (s) => { source = s; }, setActive: (a) => { active = a; }, isRendering: () => active, renderOnce: () => undefined, actorCount: () => 2,
    screenAnchors: () => new Map([['char-self', { x: 100, y: 200, visible: true }], ['monster:mon_mutantbee:0', { x: 500, y: 210, visible: true }]]),
    resize: () => undefined, dispose: () => undefined,
    warmMonsters: async (ids) => { warmed.push(ids); },
    sceneryReady: () => sceneryReady,
    setView: (v) => { views.push(v); },
    setBottomInset: (px) => { insets.push(px); },
  };
  let views: Array<{ focusId: string | null; selfId: string; zoom: number; yawDeg: number; pitchDeg: number; mode?: string }> = [];
  let sceneryReady = true;
  let inStadium = false;
  let insets: number[] = [];

  async function mount(isActive = true, spectator: ArenaSpectatorSource | null = null) {
    // Every test starts on the automatic camera (the choice is kept in this browser).
    localStorage.removeItem('nanommo.arenaCamera');
    TestBed.configureTestingModule({
      imports: [ArenaSceneComponent],
      providers: [
        { provide: ARENA_SCENE_ENV, useValue: { webglAvailable: () => true, createRuntime: async (_: HTMLElement, init: { onContextLost: () => void; stadium?: boolean }) => { lost = init.onContextLost; inStadium = !!init.stadium; return fake; } } },
        { provide: CharacterStore, useValue: { character: (characterState = signal<any>({ id: 'char-self', selectedEmblem: 'pre_alpha', currentMapId: 'map_green_grounds_2', appearance: defaultAppearance(), sex: 'male', heightCm: 181, dominantHand: 'right', gatheringCycle: { cycleIndex: 3 } })) } },
        { provide: InventoryStore, useValue: { equipment: signal([{ slot: 'mainHand', itemId: 'equip_bow_t1' }]) } },
        { provide: BattleStore, useValue: { queue: signal([SOLO_V2_ENTRY]), lastResolved: signal(null), recentResolved: signal([]) } },
        { provide: PartyStore, useValue: { party: signal(null), battle: signal(null), nextEncounterAt: signal(null), members: signal([]) } },
        { provide: CatalogService, useValue: { localName: (name: string) => name, item: (id: string) => (id === 'equip_bow_t1' ? { weaponType: 'bow' } : undefined) } },
        { provide: ServerClockService, useValue: { now: () => now } },
        { provide: LocaleService, useValue: { t: (s: string) => s, fill: (text: string, slots: any) => text.replace(/\{(\w+)\}/g, (_, key) => String(slots[key])), decimal: (value: unknown) => String(value), locale: () => 'en-US' } },
        { provide: ArenaMonsterWarmup, useValue: { wanted } },
      ],
    });
    TestBed.overrideComponent(ArenaSceneComponent, { remove: { imports: [GambitCardBarComponent, ArenaPassersComponent] }, add: { imports: [FakeCardBar, FakePassers] } });
    const fixture = TestBed.createComponent(ArenaSceneComponent);
    fixture.componentRef.setInput('active', isActive);
    fixture.componentRef.setInput('spectator', spectator);
    fixture.componentRef.setInput('mapId', 'map_green_grounds_2');
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    return fixture;
  }
  afterEach(() => { source = null; active = false; warmed = []; insets = []; wanted.set(['mon_mutantbee']); });

  it('the arena uploads the wanted species once it exists, and again when they change', async () => {
    const fixture = await mount();
    expect(warmed).toEqual([['mon_mutantbee']]);
    wanted.set(['mon_mutantbee', 'mon_slime']);
    TestBed.flushEffects();
    expect(warmed[warmed.length - 1]).toEqual(['mon_mutantbee', 'mon_slime']);
    fixture.destroy();
  });

  it('renders one HUD per actor with HP and SP bars, straight to the DOM (no change detection at 30 Hz)', async () => {
    const fixture = await mount();
    source!(now);
    fixture.componentInstance.refreshHud();
    const huds = fixture.nativeElement.querySelectorAll('.arena-hud');
    expect(huds.length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('.arena-bar--hp').length).toBe(2);
    const label = fixture.nativeElement.querySelector('.arena-hud-name');
    expect(label.textContent).toContain('Archer');
    expect(label.firstElementChild.className).toBe('arena-emblem');
    expect(label.lastElementChild.className).toBe('arena-name-text');
    fixture.destroy();
  });

  it("a servant's bars are its owner's, with a whole sentence for its name", async () => {
    const fixture = await mount();
    const servant = 'servant:char-self:mon_slime:0', anchors = fake.screenAnchors;
    const join = { tick: 0, actorId: servant, action: 'servant_join', targetIds: ['char-self'], payload: { type: 'servant', monsterId: 'mon_slime', name: 'Slime', maxHp: 40, maxSp: 60, moveSpeed: 50 }, actorStates: { [servant]: { hp: 10, sp: 60, position: { row: 4, column: 0 }, statusEffects: [] } } };
    fake.screenAnchors = () => new Map([...anchors(), [servant, { x: 300, y: 200, visible: true }]]);
    (TestBed.inject(BattleStore) as any).queue.set([{ ...SOLO_V2_ENTRY, log: { ...SOLO_V2_ENTRY.log, v2Events: [join, ...SOLO_V2_ENTRY.log.v2Events] } }]);
    (TestBed.inject(CatalogService) as any).monster = (id: string) => ({ id, name: 'Pink Slime' });
    (TestBed.inject(LocaleService) as any).localized = (value: any, key: string) => value[key];
    characterState.set({ ...characterState(), name: 'Ana' });
    source!(now);
    fixture.componentInstance.refreshHud();
    const huds: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.arena-hud'));
    const mine = huds.find((hud) => hud.textContent!.includes('Ana') && !hud.textContent!.includes('Slime'))!, its = huds.find((hud) => hud.textContent!.includes('Slime'))!;
    expect(its.querySelector('.arena-name-text')!.textContent).toBe('Pink Slime of Ana');
    expect(its.className).withContext('the bar of the allied side').toBe(mine.className);
    fake.screenAnchors = anchors;
    fixture.destroy();
  });

  it('the HUD paints the gambit cards with the battle on screen, at the frame\'s time', async () => {
    const fixture = await mount();
    const frame = source!(now)!;
    expect(frame.battle?.selfId).toBe('char-self');
    fixture.componentInstance.refreshHud();
    const bar = fixture.debugElement.query((el) => el.name === 'app-gambit-card-bar').componentInstance as FakeCardBar;
    expect(bar.painted.length).toBe(1);
    expect(bar.painted[0].battle).toBe(frame.battle!);
    expect(bar.painted[0].nowMs).toBe(now);
    fixture.destroy();
  });

  it('floating number appears for a damage event in the arena and not in the panel', async () => {
    const fixture = await mount();
    source!(now);
    fixture.componentInstance.refreshHud();
    expect(fixture.nativeElement.querySelectorAll('.arena-number').length).toBeGreaterThan(0);
    expect(TestBed.inject(ArenaFeedbackOwner).arenaVisible()).toBeTrue();
    fixture.destroy();
    expect(TestBed.inject(ArenaFeedbackOwner).arenaVisible()).toBeFalse();
  });

  it('does not show the same hit again when the replay clock stops advancing', async () => {
    const fixture = await mount();
    jasmine.clock().install();
    try {
      source!(now);
      fixture.componentInstance.refreshHud();
      expect(fixture.nativeElement.querySelectorAll('.arena-number').length).toBeGreaterThan(0);
      jasmine.clock().tick(2200);
      expect(fixture.nativeElement.querySelectorAll('.arena-number').length).toBe(0);
      fixture.componentInstance.refreshHud();
      expect(fixture.nativeElement.querySelectorAll('.arena-number').length).toBe(0);
    } finally {
      jasmine.clock().uninstall();
      fixture.destroy();
    }
  });

  it('hidden arena: render loop off and the panels keep the numbers', async () => {
    const fixture = await mount(false);
    expect(active).toBeFalse();
    expect(TestBed.inject(ArenaFeedbackOwner).arenaVisible()).toBeFalse();
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    expect(active).toBeTrue();
    expect(TestBed.inject(ArenaFeedbackOwner).arenaVisible()).toBeTrue();
    fixture.destroy();
  });

  it('a lost WebGL context hands the numbers back to the side panels', async () => {
    const fixture = await mount();
    expect(TestBed.inject(ArenaFeedbackOwner).arenaVisible()).toBeTrue();
    lost!();
    expect(fixture.componentInstance.failed()).toBeTrue();
    expect(TestBed.inject(ArenaFeedbackOwner).arenaVisible()).toBeFalse();
    expect(active).toBeFalse();
    fixture.destroy();
  });

  it('the viewing character uses its own equipment and bow style', async () => {
    const fixture = await mount();
    const frame = source!(now)!;
    expect(frame.visuals.get('char-self')!.look!.mainHandType).toBe('bow');
    fixture.destroy();
  });

  it('a completed gather kneels the character; a map change (which also starts a new cycle) does not', async () => {
    const fixture = await mount();
    const component = fixture.componentInstance;
    characterState.update((c: any) => ({ ...c, currentMapId: 'map_green_grounds_3', gatheringCycle: { cycleIndex: 4 } }));
    fixture.detectChanges();
    expect(component.inputs(now).gatherAtMs).withContext('map change').toBeNull();
    characterState.update((c: any) => ({ ...c, gatheringCycle: { cycleIndex: 5 } }));
    fixture.detectChanges();
    expect(component.inputs(now).gatherAtMs).withContext('gather on the same map').toBe(now);
    fixture.destroy();
  });

  it('a map change whitens the arena and swaps the scene at the peak', async () => {
    const fixture = await mount();
    const component = fixture.componentInstance;
    characterState.update((c: any) => ({ ...c, currentMapId: 'map_ipora_beach_1' }));
    fixture.componentRef.setInput('mapId', 'map_ipora_beach_1');
    fixture.detectChanges();
    const at = now;
    expect(component.inputs(at + 250).mapId).toBe('map_green_grounds_2');
    now = at + 250;
    source!(now);
    component.refreshHud();
    expect(fixture.nativeElement.querySelector('.arena-flash').style.opacity).toBe('0.5');
    expect(component.inputs(at + 600).mapId).toBe('map_ipora_beach_1');
    now = at;
    fixture.destroy();
  });

  it('the white holds until the new region has loaded, then clears', async () => {
    const fixture = await mount();
    const component = fixture.componentInstance;
    const flash = () => fixture.nativeElement.querySelector('.arena-flash').style.opacity;
    sceneryReady = false;
    characterState.update((c: any) => ({ ...c, currentMapId: 'map_ipora_beach_1' }));
    fixture.componentRef.setInput('mapId', 'map_ipora_beach_1');
    fixture.detectChanges();
    const at = now;
    now = at + 3000; source!(now); component.refreshHud();
    expect(flash()).withContext('still loading: full white').toBe('1');
    sceneryReady = true;
    now = at + 3100; source!(now); component.refreshHud();
    now = at + 3350; source!(now); component.refreshHud();
    expect(flash()).withContext('loaded: clearing').toBe('0.5');
    now = at + 3700; source!(now); component.refreshHud();
    expect(flash()).toBe('0');
    now = at; sceneryReady = true;
    fixture.destroy();
  });

  it('the mouse wheel zooms in; a number key follows that living fighter until the automatic camera is chosen again', async () => {
    const fixture = await mount();
    const component = fixture.componentInstance;
    source!(now); component.refreshHud();
    views = [];
    const stage = fixture.nativeElement.querySelector('.arena-stage') as HTMLElement;
    stage.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
    expect(views.at(-1)).toEqual(jasmine.objectContaining({ focusId: null, selfId: 'char-self' }));
    expect(views.at(-1)!.zoom).toBeGreaterThan(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2' }));
    expect(views.at(-1)).toEqual(jasmine.objectContaining({ focusId: 'monster:mon_mutantbee:0', mode: 'follow' }));
    expect(localStorage.getItem('nanommo.arenaCamera')).toBe('follow');
    // Following never zooms all the way out.
    for (let i = 0; i < 10; i++) stage.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
    expect(views.at(-1)).toEqual(jasmine.objectContaining({ focusId: 'monster:mon_mutantbee:0', zoom: 0.2 }));
    TestBed.inject(ArenaCameraPreference).set('auto');
    fixture.detectChanges();
    expect(views.at(-1)).toEqual(jasmine.objectContaining({ focusId: null, zoom: 0, mode: 'auto' }));
    // Typing in the chat is not a camera command.
    const input = document.createElement('input'); document.body.appendChild(input);
    const count = views.length;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true }));
    expect(views.length).toBe(count);
    input.remove();
    fixture.destroy();
  });

  it('a spectator watches from the stadium camera, and zooming all the way out goes back to it', async () => {
    views = [];
    const fixture = await mount(true, { now: () => now, frame: () => null });
    expect(inStadium).toBeTrue();
    expect(views[0]).toEqual(jasmine.objectContaining({ zoom: 0, yawDeg: 0, pitchDeg: STADIUM_PITCH_DEG }));
    const stage = fixture.nativeElement.querySelector('.arena-stage') as HTMLElement;
    stage.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, clientX: 100, clientY: 100 }));
    stage.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 160 }));
    expect(views[views.length - 1].pitchDeg).not.toBe(STADIUM_PITCH_DEG);
    for (let i = 0; i < 6; i++) stage.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
    expect(views[views.length - 1]).toEqual(jasmine.objectContaining({ zoom: 0, yawDeg: 0, pitchDeg: STADIUM_PITCH_DEG }));
    fixture.destroy();
  });

  it('a spectator sees speech bubbles over the fighters, kept inside the stage, and gone when they end', async () => {
    let speech: Array<{ id: string; actorId: string; text: string; kind: 'line' | 'chat' }> = [
      { id: 'l1', actorId: 'char-self', text: 'For glory!!', kind: 'line' },
      { id: 'c1', actorId: 'monster:mon_mutantbee:0', text: 'gg everyone', kind: 'chat' },
      { id: 'x1', actorId: 'nobody', text: 'unseen', kind: 'line' },
    ];
    const frame = { region: 'green_grounds', visuals: new Map(), scene: { phase: 'battle', battleId: 'm', scroll: 0, fade: 0, hud: false, origin: 0, frame: { actors: [], feedback: [], vfx: [] } } } as any;
    const fixture = await mount(true, { now: () => now, frame: () => frame, speech: () => speech });
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block'; host.style.position = 'relative'; host.style.width = '560px'; host.style.height = '400px';
    source!(now);
    fixture.componentInstance.refreshHud();
    const bubbles = Array.from(host.querySelectorAll('.arena-speech')) as HTMLElement[];
    expect(bubbles.map((b) => b.textContent)).toEqual(['For glory!!', 'gg everyone']);
    expect(bubbles[1].classList).toContain('arena-speech--chat');
    expect(bubbles[0].classList).not.toContain('arena-speech--chat');
    expect(bubbles[0].style.left).toBe("112px");
    expect(parseFloat(bubbles[1].style.left)).toBe(560 - 112);
    speech = [speech[1]];
    fixture.componentInstance.refreshHud();
    expect(Array.from(host.querySelectorAll('.arena-speech')).map((b) => b.textContent)).toEqual(['gg everyone']);
    fixture.destroy();
  });

  it('a click on a fighter follows it; choosing "follow character" starts on my own character', async () => {
    const fixture = await mount();
    const component = fixture.componentInstance;
    source!(now); component.refreshHud();
    const stage = fixture.nativeElement.querySelector('.arena-stage') as HTMLElement;
    const rect = stage.getBoundingClientRect();
    const pointer = (type: string, x: number, y: number) => stage.dispatchEvent(new PointerEvent(type, { clientX: rect.left + x, clientY: rect.top + y, button: 0, pointerId: 2, bubbles: true }));
    pointer('pointerdown', 502, 260); pointer('pointerup', 503, 261);
    expect(views.at(-1)).toEqual(jasmine.objectContaining({ focusId: 'monster:mon_mutantbee:0', mode: 'follow' }));
    // A click on empty ground changes nothing.
    const count = views.length;
    pointer('pointerdown', 300, 40); pointer('pointerup', 300, 40);
    expect(views.length).toBe(count);
    expect(clicks).withContext('only what no fighter took goes to who runs by').toEqual([[300, 40]]);
    const prefs = TestBed.inject(ArenaCameraPreference);
    prefs.set('auto'); fixture.detectChanges();
    prefs.set('follow'); fixture.detectChanges();
    expect(views.at(-1)).toEqual(jasmine.objectContaining({ focusId: null, selfId: 'char-self', mode: 'follow' }));
    expect(views.at(-1)!.zoom).toBeGreaterThan(0);
    fixture.destroy();
  });

  it('click and drag turns the camera around the centred character; zooming all the way out resets it', async () => {
    const fixture = await mount();
    const component = fixture.componentInstance;
    source!(now); component.refreshHud();
    views = [];
    const stage = fixture.nativeElement.querySelector('.arena-stage') as HTMLElement;
    const pointer = (type: string, x: number, y: number) => stage.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true }));
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 160, 120); // right and down: the camera turns left and rises
    pointer('pointerup', 160, 120);
    const turned = views.at(-1)!;
    expect(turned.yawDeg).toBeLessThan(0);
    expect(turned.pitchDeg).toBeGreaterThan(12);
    expect(turned.zoom).withContext('the automatic camera keeps the whole fight while it turns').toBe(0);
    expect(turned.focusId).toBeNull();
    pointer('pointermove', 400, 400);
    expect(views.at(-1)).toEqual(turned);
    for (let i = 0; i < 10; i++) stage.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
    expect(views.at(-1)).toEqual(jasmine.objectContaining({ zoom: 0, yawDeg: 0, pitchDeg: 12 }));
    fixture.destroy();
  });

  it('tells the runtime how much of the view the chat covers, when it is ready and on every change', async () => {
    const fixture = await mount();
    expect(insets[insets.length - 1]).toBe(0);
    fixture.componentRef.setInput('bottomInset', 198); fixture.detectChanges();
    expect(insets[insets.length - 1]).toBe(198);
    fixture.destroy();
  });
});
