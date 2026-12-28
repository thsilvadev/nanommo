import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { HandWeaponType, Sex, VisibleEquipment } from '@nanommo/shared';
import type { BodyAsset } from './body-asset';
import { CharacterAssetCache } from './character-asset-cache';
import { CapeSurface, overSurface } from './cape-fit';
import { backPoses, posed } from './cape-poses';
import type { LoadedGear } from './gear-manifest';
import { fitOutfit, mergedAuraGeometry, mergedGearGeometry, planGear, stowedPlaces } from './gear-merge';
import { stowItems, stowPlace } from './stow';

describe('hand items at ease in town', () => {
  const bodies = {} as Record<Sex, BodyAsset>;
  let gear: LoadedGear;
  beforeAll(async () => {
    const loader = new GLTFLoader();
    const cache = CharacterAssetCache.shared('/assets/character/', (url) => loader.loadAsync(url));
    [bodies.male, bodies.female, gear] = await Promise.all([cache.body('male'), cache.body('female'), cache.gear()]);
  });
  const none = () => undefined;
  const plan = (equipment: VisibleEquipment, hand: 'right' | 'left' = 'right') => planGear(gear, equipment, none, hand);
  const pointsOf = (visual: string, matrix: THREE.Matrix4) => {
    const out: THREE.Vector3[] = [], source = gear.rigid.get(visual)!;
    source.updateWorldMatrix(true, true);
    const toRoot = source.matrixWorld.clone().invert();
    source.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const p = mesh.geometry.getAttribute('position'), m = matrix.clone().multiply(toRoot).multiply(mesh.matrixWorld);
      for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m));
    });
    return out;
  };
  const FULL: VisibleEquipment = { body: 'equip_body_phys_t3', cape: 'equip_cape_phys_t3', mainHand: 'equip_sword_t3', offHand: 'equip_shield_t2' };

  it('carries daggers, rods and runes at the waist and everything else on the back', () => {
    const types: HandWeaponType[] = ['dagger', 'rod', 'rune', 'sword', 'greatsword', 'staff', 'bow', 'shield'];
    expect(types.filter((t) => stowPlace(t) === 'waist')).toEqual(['dagger', 'rod', 'rune']);
  });

  for (const sex of ['male', 'female'] as const) {
    it(`${sex}: sword and shield rest over the cape, the sword between the shield and the body`, () => {
      const p = plan(FULL), places = stowedPlaces(gear, sex, bodies[sex], p), fitted = fitOutfit(gear, sex, bodies[sex], p, true);
      const back = new THREE.Box3(), at = (side: string) => places.find((x) => x.side === side)!;
      const [sword, shield] = (['right', 'left'] as const).map((side) => pointsOf(p.weapons.find((w) => w.side === side)!.visual, at(side).matrix));
      expect(places.map((x) => x.bone)).toEqual(['spine_03', 'spine_03']);
      const mean = (list: THREE.Vector3[]) => list.reduce((a, v) => a + v.z, 0) / list.length;
      expect(mean(shield)).toBeLessThan(mean(sword));
      for (const points of fitted.worn) for (let i = 0; i < points.length; i += 3) if (points[i + 1] > 1.1 && points[i + 1] < 1.35 && Math.abs(points[i]) < 0.1) back.expandByPoint(new THREE.Vector3(points[i], points[i + 1], points[i + 2]));
      for (const v of sword) if (v.y > 1.12 && v.y < 1.33 && Math.abs(v.x) < 0.08) expect(v.z).toBeLessThan(back.min.z + 0.02);
    });
  }

  it('no weapon carried on the back touches any cape: there is room for its glow on both sides', () => {
    const of = (slot: RegExp) => [...new Map(Object.entries(gear.manifest.items).filter(([, v]) => slot.test(gear.manifest.visuals[v].slot)).map(([id, v]) => [v, id])).values()];
    for (const cape of of(/^cape$/)) for (const weapon of of(/^mainHand$/)) {
      const p = plan({ cape, body: 'equip_body_magic_t3', mainHand: weapon });
      if (!p.weapons.length || stowPlace(p.weapons[0].type) === 'waist') continue;
      const fitted = fitOutfit(gear, 'male', bodies.male, p, true), at = new Map<string, number>();
      // the outermost surface of the cape over each 2 cm cell
      for (const points of fitted.worn) for (let i = 0; i < points.length; i += 3) { const k = `${Math.round(points[i] / 0.02)},${Math.round(points[i + 1] / 0.02)}`; at.set(k, Math.min(at.get(k) ?? 0, points[i + 2])); }
      const through = pointsOf(p.weapons[0].visual, stowedPlaces(gear, 'male', bodies.male, p)[0].matrix).filter((v) => { const z = at.get(`${Math.round(v.x / 0.02)},${Math.round(v.y / 0.02)}`); return z !== undefined && v.z > z - 0.02; });
      expect(through.length).withContext(`${weapon} over ${cape}`).toBe(0);
    }
  });

  it('puts the hilt over the shoulder of the dominant hand, and waist items on the side of their hand', () => {
    for (const hand of ['right', 'left'] as const) {
      const side = hand === 'right' ? -1 : 1;
      const blade = plan({ mainHand: 'equip_sword_t3' }, hand), top = pointsOf(blade.weapons[0].visual, stowedPlaces(gear, 'male', bodies.male, blade)[0].matrix).reduce((a, v) => (v.y > a.y ? v : a));
      expect(Math.sign(top.x)).toBe(side);
      const caster = plan({ mainHand: 'equip_rod_t3', offHand: 'equip_rune_t2' }, hand);
      for (const place of stowedPlaces(gear, 'male', bodies.male, caster)) {
        expect(place.bone).toBe('pelvis');
        const w = caster.weapons.find((x) => x.side === place.side)!;
        for (const v of pointsOf(w.visual, place.matrix)) expect(Math.sign(v.x)).toBe(place.side === 'right' ? -1 : 1);
      }
    }
  });

  it('two swords cross on the back without sharing the same place', () => {
    const p = plan({ mainHand: 'equip_sword_t3', offHand: 'equip_sword_t3' });
    const [a, b] = stowedPlaces(gear, 'male', bodies.male, p).map((x) => pointsOf(p.weapons[0].visual, x.matrix));
    const top = (list: THREE.Vector3[]) => list.reduce((m, v) => (v.y > m.y ? v : m));
    expect(Math.sign(top(a).x)).toBe(-Math.sign(top(b).x));
  });

  it('nothing drags on the ground', () => {
    for (const [slot, id] of Object.entries(gear.manifest.items).flatMap(([item, visual]) => (/Hand$/.test(gear.manifest.visuals[visual].slot) ? [[gear.manifest.visuals[visual].slot, item]] : []))) {
      const p = plan({ [slot]: id } as VisibleEquipment);
      if (!p.weapons.length) continue;
      for (const v of pointsOf(p.weapons[0].visual, stowedPlaces(gear, 'female', bodies.female, p)[0].matrix)) if (v.y < 0.15) { fail(`${id} at ${v.y}`); break; }
    }
  });

  it('put away and in the hand are two cached geometries, and the essence glow follows the item', () => {
    const p = planGear(gear, FULL, none, 'right', null, { mainHand: ['#ff2fc0'] });
    const merge = (stowed: boolean) => mergedGearGeometry(gear, 'male', bodies.male, p, { includeWeapons: true, stowed });
    expect(merge(true)).toBe(merge(true));
    expect(merge(true)).not.toBe(merge(false));
    expect(merge(true)!.getAttribute('position').count).toBe(merge(false)!.getAttribute('position').count);
    const glow = (stowed: boolean) => mergedAuraGeometry(gear, 'male', bodies.male, p, { includeWeapons: true, stowed })!.boundingSphere!.center;
    expect(Math.abs(glow(false).x)).toBeGreaterThan(0.5); // the bind pose has the arms stretched out
    expect(Math.abs(glow(true).x)).toBeLessThan(0.3);
  });

  it('places nothing without items', () => { expect(stowItems([], [], { neck: 1.5, chest: 1.3, waist: 1 })).toEqual([]); });

  it('no body piece pokes through a cape, standing or walking: every body × cape, in town and in the field', () => {
    const items = (slot: string) => [...new Map(Object.entries(gear.manifest.items).filter(([, v]) => gear.manifest.visuals[v].slot === slot).map(([id, v]) => [v, id])).entries()];
    for (const sex of ['male', 'female'] as const) for (const [bodyVisual, body] of items('body')) for (const [capeVisual, cape] of items('cape')) for (const town of [true, false]) {
      const fitted = fitOutfit(gear, sex, bodies[sex], plan({ body, cape }), town);
      const def = gear.manifest.visuals[capeVisual], skeleton = bodies[sex].body.skeleton, bone = skeleton.bones.findIndex((b) => b.name === def.bone);
      const matrix = fitted.capeLean!.clone().multiply(skeleton.boneInverses[bone].clone().invert()).multiply(new THREE.Matrix4().fromArray(def.transform![sex]));
      const points = Float32Array.from(pointsOf(capeVisual, matrix).flatMap((v) => v.toArray())), index: number[] = [];
      let first = 0;
      gear.rigid.get(capeVisual)!.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (!g) return; for (let i = 0; i < g.getIndex()!.count; i++) index.push(first + g.getIndex()!.getX(i)); first += g.getAttribute('position').count; });
      const surface = new CapeSurface(points, index), piece = fitted.tucked.get(bodyVisual)!, flat = Float32Array.from(piece.getAttribute('position').array);
      let deepest = 0, where = '';
      backPoses(bodies[sex], town).forEach((frame, n) => {
        const worn = overSurface(posed(flat, piece, frame), piece.getIndex()!.array);
        for (let i = 0; i < worn.length; i += 3) { const z = surface.at(worn[i], worn[i + 1]); if (z !== null) { if (z - worn[i + 2] > deepest) { deepest = z - worn[i + 2]; where = `${n} ${worn[i].toFixed(2)} ${worn[i + 1].toFixed(2)}`; } } }
      });
      if (deepest > 0.004) console.log(`LEAK ${sex} ${bodyVisual} ${capeVisual} ${town ? 'town' : 'field'} ${deepest.toFixed(3)} @${where}`);
      expect(deepest).withContext(`${sex} ${bodyVisual} ${capeVisual} ${town ? 'town' : 'field'}`).toBeLessThan(0.004);
    }
  });

  it('leaves a body piece as it was made when no cape is worn', () => {
    expect(fitOutfit(gear, 'male', bodies.male, plan({ body: 'equip_body_magic_t3' }), true).tucked.size).toBe(0);
  });
});
