import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import * as THREE from 'three';
import { CatalogService } from '../../../core/catalog.service';
import { BattleStore, CharacterStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { servantLabel } from '../../../shared/servants';
import type { TownCharacterFactory } from '../town-scene/town-character';
import { projectArenaBattle, SERVANT_RISE_MS } from './arena-actions';
import { ArenaActorView } from './arena-actor-views';
import { fromSharedBattle, fromSoloEntry } from './arena-battle';
import { arenaFocusOrder } from './arena-camera';
import { ARENA_MONSTER_WARMUP_ENV, ArenaMonsterWarmup } from './arena-monster-warmup.service';
import { arenaScene, walkingServants } from './arena-phase';
import { ArenaSceneSource } from './arena-scene-source';
import type { ArenaBattle } from './arena.types';
import { PARTY_V2_VIEW } from './fixtures/party-v2.fixture';
import { SOLO_V2_ENTRY } from './fixtures/solo-v2.fixture';
import { SERVANT_EYES, SERVANT_SCALE } from './servant-look';
import { vfxAt } from './vfx/vfx-projection';

const SELF = 'char-self', FOE = 'monster:mon_mutantbee:0', SERVANT = 'servant:char-self:mon_slime:0';
const START = Date.parse(SOLO_V2_ENTRY.startAt), LENGTH = Date.parse(SOLO_V2_ENTRY.endAt) - START;
const at = (tick: number) => START + tick * 500;

/** As the engine writes it: the servant is in no list of actors, `servant_join` brings it and its owner carries the status. */
const join = (tick: number, owner = SELF, id = SERVANT, hp = 13, expiresAtTick = 1800) => ({
  tick, actorId: id, action: 'servant_join', targetIds: [owner], payload: { type: 'servant', monsterId: 'mon_slime', name: 'Slime', maxHp: 13, maxSp: 60, moveSpeed: 50 },
  actorStates: {
    [id]: { hp, sp: 60, position: { row: 4, column: 0 }, statusEffects: [] },
    ...(owner === SELF ? { [SELF]: { hp: 900, sp: 80, position: { row: 5, column: 0 }, statusEffects: [{ type: 'servant', monsterId: 'mon_slime', hp, expiresAtTick }] } } : {}),
  },
});
const fall = (tick: number) => ({ tick, actorId: SERVANT, action: 'ko', targetIds: [SERVANT], payload: { type: 'ko' }, actorStates: { [SERVANT]: { hp: 0, sp: 60, position: { row: 4, column: 0 }, statusEffects: [] }, [SELF]: { hp: 900, sp: 80, position: { row: 5, column: 0 }, statusEffects: [] } } });
/** The solo fixture with more events; what it says of its own actors stays. */
function entry(events: any[], over: Record<string, unknown> = {}): any {
  const v2Events = [...SOLO_V2_ENTRY.log.v2Events, ...events].map((e, i) => ({ e, i })).sort((a, b) => a.e.tick - b.e.tick || Number(b.e.action === 'servant_join' && b.e.tick === 0) - Number(a.e.action === 'servant_join' && a.e.tick === 0) || a.i - b.i).map(({ e }) => e);
  // The owner's own later events tell of the servant for as long as it stands.
  const joined = events.find((e) => e.action === 'servant_join' && e.targetIds[0] === SELF), fallen = events.find((e) => e.action === 'ko');
  const status = joined?.actorStates[SELF].statusEffects;
  for (const [i, e] of v2Events.entries()) if (status && e.actorStates?.[SELF] && e.tick >= joined.tick && !(fallen && e.tick >= fallen.tick)) v2Events[i] = { ...e, actorStates: { ...e.actorStates, [SELF]: { ...e.actorStates[SELF], statusEffects: status } } };
  return { ...SOLO_V2_ENTRY, log: { ...SOLO_V2_ENTRY.log, v2Events }, ...over };
}
const self = { id: SELF, look: null, attackStyle: 'bow' as const };
const solo = (events: any[], over: Record<string, unknown> = {}): ArenaBattle => fromSoloEntry(entry(events, over), self)!;
const frameOf = (b: ArenaBattle, now: number, id = SERVANT) => projectArenaBattle(b, now).actors.find((a) => a.id === id);

describe('a servant in the arena', () => {
  it('raised during the battle: not there before, then on its owner side with its own HP', () => {
    const b = solo([join(6)]);
    expect(b.actors.map((a) => a.id)).toEqual([SELF, FOE, SERVANT]);
    expect(b.actors[2]).toEqual(jasmine.objectContaining({ team: 'a', kind: 'monster', monsterId: 'mon_slime', servantOf: SELF, start: { row: 4, column: 0 }, maxHp: 13, hp: 13, joinsAtMs: at(6) }));
    expect(frameOf(b, at(6) - 1)).toBeUndefined();
    expect(frameOf(b, at(6) + 100)!.exit).withContext('still coming up').toBeGreaterThan(0.5);
    const up = frameOf(b, at(6) + SERVANT_RISE_MS)!;
    expect([up.row, up.column, up.hp, up.exit]).toEqual([4, 0, 13, undefined]);
    expect(frameOf(b, at(6) + SERVANT_RISE_MS, SELF)!.effects!.some((e) => e.id === 'servant')).toBeTrue();
  });

  it('brought from the fight before: there from the first moment, with the HP it had', () => {
    const b = solo([join(0, SELF, SERVANT, 5)]);
    expect(b.actors[2].joinsAtMs).toBeUndefined();
    const first = frameOf(b, START)!;
    expect([first.hp, first.exit]).toEqual([5, undefined]);
  });

  it('walks to its place from the moment it joined, not from the start of the battle', () => {
    const move = { tick: 9, actorId: SERVANT, action: 'move', targetIds: [FOE], payload: { type: 'move', from: { row: 4, column: 0 }, to: { row: 4, column: 1 }, reason: 'approach' } };
    const b = solo([join(8), move]);
    expect(frameOf(b, at(8) + 10)!.column).toBeLessThan(0.2);
    expect(frameOf(b, at(9))!.column).toBeCloseTo(1, 1);
  });

  it('a fallen servant lies for a while, then is gone; the number keys follow', () => {
    const b = solo([join(2), fall(10)]);
    const order = (now: number) => arenaFocusOrder(projectArenaBattle(b, now).actors.map((a) => ({ id: a.id, team: b.actors.find((d) => d.id === a.id)!.team, deadAtMs: a.deadAtMs, fleeing: a.fleeing })));
    expect(order(at(1))).toEqual([SELF, FOE]);
    expect(order(at(6))).withContext('its own key, after its side').toEqual([SELF, SERVANT, FOE]);
    expect(order(at(10) + 10)).toEqual([SELF, FOE]);
    expect(frameOf(b, at(10) + 500)!.deadAtMs).toBe(at(10));
    expect(frameOf(b, at(10) + 8000)).toBeUndefined();
    expect(projectArenaBattle(b, at(10) + 500).wiped).withContext('its owner still stands').toBeFalse();
  });

  it("a party's servant is drawn on its owner's side, after everyone", () => {
    const id = 'servant:char-ally:mon_slime:0';
    const view = { ...PARTY_V2_VIEW, log: { ...PARTY_V2_VIEW.log, events: [...PARTY_V2_VIEW.log.events, join(3, 'char-ally', id)] } };
    const b = fromSharedBattle(view, SELF)!;
    expect(b.actors.map((a) => a.id).pop()).toBe(id);
    expect(b.actors[b.actors.length - 1]).toEqual(jasmine.objectContaining({ team: 'a', servantOf: 'char-ally' }));
  });

  it('it comes up out of the ground in green, and leaves in green', () => {
    const b = solo([join(6), fall(12)]);
    const drawn = (now: number) => vfxAt(b, now).filter((c) => c.type === 'piece' && c.to.actorId === SERVANT).length;
    const plain = solo([]);
    expect(vfxAt(plain, at(6) + 100).filter((c) => c.type === 'piece' && c.to.actorId === SERVANT).length).toBe(0);
    expect(drawn(at(6) - 1)).toBe(0);
    expect(drawn(at(6) + 100)).toBeGreaterThan(0);
    expect(drawn(at(12) + 100)).toBeGreaterThan(0);
  });
});

describe('a servant between battles', () => {
  const LONG = SOLO_V2_ENTRY.log.durationTicks;
  it('the survivor walks beside its owner, until its time is up', () => {
    const b = solo([join(2, SELF, SERVANT, 13, LONG + 20)]);
    expect(walkingServants(b, null, b.endAtMs + 1000).map((a) => a.id)).toEqual([SERVANT]);
    expect(walkingServants(b, null, at(LONG + 20) + 1)).toEqual([]);
    expect(walkingServants(solo([join(2), fall(10)]), null, b.endAtMs + 1000)).toEqual([]);
    expect(walkingServants(solo([]), null, b.endAtMs + 1000)).toEqual([]);
  });

  it('with the next battle known, only who opens it walks', () => {
    const later = (events: any[]) => solo(events, { id: 'e2', startAt: new Date(START + LENGTH + 4000).toISOString(), endAt: new Date(START + 2 * LENGTH + 4000).toISOString() });
    const before = solo([join(2)]), now = START + LENGTH + 1500;
    expect(walkingServants(before, later([join(0)]), now).map((a) => a.id)).toEqual([SERVANT]);
    expect(walkingServants(before, later([join(5)]), now)).toEqual([]);
    const next = later([join(5)]);
    const intro = arenaScene({ nowMs: next.startAtMs - 600, current: null, previous: before, next, nextStartAtMs: next.startAtMs, party: [{ id: SELF, look: null }], selfId: SELF, gatherAtMs: null });
    expect(intro.phase).toBe('intro');
    expect(intro.frame.actors.map((a) => a.id)).withContext('not raised yet: it does not walk in').toEqual([SELF, FOE]);
  });

  it('it takes the free row next to its owner and nobody else moves', () => {
    const scene = (party: any[]) => arenaScene({ nowMs: 1000, current: null, previous: null, next: null, nextStartAtMs: null, party, selfId: SELF, gatherAtMs: null }).frame.actors;
    const members = [{ id: SELF, look: null }, { id: 'char-ally', look: null }];
    const alone = scene(members), together = scene([...members, { id: SERVANT, look: null, servantOf: SELF }]);
    expect(together.slice(0, 2)).toEqual(alone);
    const [owner, ally, servant] = together;
    expect(Math.abs(servant.row - owner.row)).toBe(1);
    expect(servant.row).not.toBe(ally.row);
  });

  it('it is drawn on the walk by the scene source, never on another map', () => {
    const inputs = (nowMs: number, over: any = {}) => ({ nowMs, mapId: 'map_green_grounds_2', selfId: SELF, selfLook: null, selfAttackStyle: 'bow' as const, soloQueue: [], resolved: [], shared: null, sharedReceivedAtMs: null, nextEncounterAt: null, partyIds: [], gatherAtMs: null, ...over });
    const walking = (mapId: string) => {
      const source = new ArenaSceneSource();
      source.build(inputs(START + LENGTH - 100, { soloQueue: [entry([join(2)])] }));
      const frame = source.build(inputs(START + LENGTH + 3000, { mapId }));
      return { ids: frame.scene.frame.actors.map((a) => a.id), visual: frame.visuals.get(SERVANT) };
    };
    const here = walking('map_green_grounds_2');
    expect(here.ids).toEqual([SELF, SERVANT]);
    expect(here.visual).toEqual(jasmine.objectContaining({ kind: 'monster', monsterId: 'mon_slime', servantOf: SELF, team: 'a' }));
    expect(walking('map_green_grounds_0').ids).toEqual([SELF]);
  });
});

describe('the look of a servant', () => {
  const frame = { id: SERVANT, column: 5, row: 5, facing: 1 as const, moving: null, hp: 10, sp: 0, statuses: [], statusSinceMs: {}, deadAtMs: null, fleeing: null, anim: { base: 'CombatIdle' as const }, cast: null };
  const factory = { prepare: () => Promise.resolve() } as unknown as TownCharacterFactory;
  const until = async (check: () => boolean) => { for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 50)); };
  const meshes = (v: ArenaActorView) => { const out: THREE.SkinnedMesh[] = []; v.object3d.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) out.push(o as THREE.SkinnedMesh); }); return out; };
  const eyes = (v: ArenaActorView) => { const out: THREE.Object3D[] = []; v.object3d.traverse((o) => { if (o.name === 'servant-eye') out.push(o); }); return out; };
  const shown = async (servantOf?: string) => {
    const v = new ArenaActorView({ id: SERVANT, team: 'a', kind: 'monster', name: 'Dire Wolf', look: null, monsterId: 'mon_direwolf', ...(servantOf ? { servantOf } : {}) }, factory);
    await until(() => { v.update(frame, 1000, []); return meshes(v).length > 0; });
    return v;
  };

  it('the same monster, smaller, with two green eyes and materials of its own; the plain one is untouched', async () => {
    const servant = await shown(SELF), wild = await shown();
    expect(servant.headHeight()).toBeCloseTo(wild.headHeight() * SERVANT_SCALE, 5);
    expect(eyes(servant).length).toBe(2);
    expect(eyes(wild).length).toBe(0);
    const size = eyes(servant)[0].getWorldScale(new THREE.Vector3()).x;
    expect(size).withContext('metres').toBeGreaterThan(0.08);
    expect(size).toBeLessThan(0.3);
    const key = (v: ArenaActorView) => (meshes(v)[0].material as THREE.Material).customProgramCacheKey();
    expect(key(servant)).toContain('servant');
    expect(key(wild)).not.toContain('servant');
    servant.update({ ...frame, deadAtMs: 1000 }, 2000, []);
    expect(eyes(servant).some((e) => e.visible)).withContext('they go out').toBeFalse();
    servant.dispose(); wild.dispose();
  });

  it('every species of the catalogue has its eyes placed', async () => {
    const manifest = await (await fetch('/assets/monsters/manifest.json')).json();
    const species = Object.keys(manifest.monsters ?? manifest);
    expect(species.length).toBeGreaterThan(20);
    expect([...species, 'bandit'].filter((id) => !SERVANT_EYES[id])).toEqual([]);
  });
});

describe('what the page knows of a servant', () => {
  it('its name says whose it is, one whole sentence in each language', () => {
    TestBed.configureTestingModule({});
    const locale = TestBed.inject(LocaleService), before = locale.locale();
    const catalog = { monster: (id: string) => ({ id, name: 'Slime' }) } as unknown as CatalogService;
    const label = (id: string) => servantLabel([join(2)], id, () => 'A$&a', catalog, locale);
    locale.locale.set('en-US');
    expect(label(SERVANT)).toBe('Slime of A$&a');
    expect(label(FOE)).toBeNull();
    locale.locale.set('pt-BR');
    expect(label(SERVANT)).toBe('Slime de A$&a');
    locale.locale.set(before);
  });

  it('the models of the souls in a queued battle are loaded ahead', () => {
    const queued = entry([]);
    queued.log = { ...queued.log, header: { ...queued.log.header, v2Input: { ...queued.log.header.v2Input, definitions: { ...queued.log.header.v2Input.definitions, servants: { mon_wraith: {} } } } } };
    TestBed.configureTestingModule({ providers: [
      { provide: ARENA_MONSTER_WARMUP_ENV, useValue: { warm: () => Promise.resolve(), release: () => 0 } },
      { provide: CharacterStore, useValue: { character: signal({ id: SELF, currentMapId: 'map_a' }) } },
      { provide: BattleStore, useValue: { queue: signal([queued]) } },
      { provide: CatalogService, useValue: { maps: signal([{ id: 'map_a', coordinates: { x: 0, y: 0 }, monsters: [] }]) } },
    ] });
    expect(TestBed.inject(ArenaMonsterWarmup).wanted()).toEqual(['mon_mutantbee', 'mon_wraith']);
  });
});
