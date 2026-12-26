import * as THREE from 'three';
import type { TownRosterEntry } from '@nanommo/shared';
import { TOWN_AURA_CAP, TownStatusAuras, townAuraBody, townEffects, type TownAuraBearer } from './town-status-auras';

const bearer = (id: string, x: number, statuses: TownRosterEntry['statuses'], over: Partial<TownAuraBearer['pose']> = {}, self = false): TownAuraBearer =>
  ({ entry: { characterId: id, heightCm: 180, statuses } as TownRosterEntry, pose: { x, z: 0, facing: 0, state: 'idle', ...over }, self });
const barrier = { id: 'magic_barrier', stacks: 1, until: 5000 };

describe('town status auras', () => {
  const camera = new THREE.PerspectiveCamera();
  let scene: THREE.Scene, auras: TownStatusAuras;
  beforeEach(() => { scene = new THREE.Scene(); auras = new TownStatusAuras(scene, 'mobile'); });
  afterEach(() => auras.dispose());

  it('draws a buff and a debuff until their time is up, and builds nothing before anyone has one', () => {
    auras.update([], 0, camera, { x: 0, z: 0 });
    expect(scene.children.length).toBe(0);
    const both = [bearer('a', 0, [barrier, { id: 'poison', stacks: 1, until: 2000 }])];
    auras.update(both, 1000, camera, { x: 0, z: 0 });
    const two = auras.count();
    auras.update(both, 3000, camera, { x: 0, z: 0 });
    expect(auras.count()).toBeGreaterThan(0);
    expect(auras.count()).toBeLessThan(two);
    auras.update(both, 5000, camera, { x: 0, z: 0 });
    expect(auras.count()).toBe(0);
  });

  it('over the cap, keeps one\'s own and the nearest', () => {
    const crowd = Array.from({ length: 50 }, (_, i) => bearer(`c${i}`, i + 1, [barrier]));
    auras.update([bearer('one', 0, [barrier])], 0, camera, { x: 0, z: 0 });
    const each = auras.count();
    auras.update([...crowd, bearer('me', 900, [barrier], {}, true)], 0, camera, { x: 0, z: 0 });
    expect(auras.count()).toBe(each * TOWN_AURA_CAP.mobile);
  });

  it('follows the body: up on a deck, and low on whoever sleeps', () => {
    expect(townAuraBody(bearer('a', 0, [], { y: 3 })).feet).toBe(3);
    expect(townAuraBody(bearer('a', 0, [], { state: 'sleep' })).head).toBeLessThan(1);
    expect(townEffects({} as TownRosterEntry, 0)).withContext('an older server').toEqual([]);
  });
});
