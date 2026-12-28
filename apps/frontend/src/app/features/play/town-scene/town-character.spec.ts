import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { defaultAppearance, type TownRosterEntry, type VisibleEquipment } from '@nanommo/shared';
import { CharacterAssetCache } from '../../../shared/character-viewer/character-asset-cache';
import { loadAppearanceCatalog } from '../../../shared/character-viewer/character-viewer.component';
import { CLIP_SECONDS, DOUBLE_STRIKE_DELAY_MS, type AnimationState } from '../../../shared/character-animation/animation-state';
import { TOWN_LOD_DISTANCE, TownCharacter, TownCharacterFactory, townLod } from './town-character';
import { NPC_VISUALS } from './npc-visuals';

describe('TownCharacter gear', () => {
  let factory: TownCharacterFactory;
  const made: TownCharacter[] = [];
  beforeAll(async () => {
    const loader = new GLTFLoader();
    const cache = CharacterAssetCache.shared('/assets/character/', (url) => loader.loadAsync(url));
    factory = new TownCharacterFactory(cache, await loadAppearanceCatalog('/data/appearance_catalog.json'));
  });
  afterEach(() => { while (made.length) made.pop()!.dispose(); });

  const FULL: VisibleEquipment = { head: 'equip_head_phys_t2', body: 'equip_body_phys_t3', cape: 'equip_cape_phys_t3', shoes: 'equip_shoes_holy_t4', mainHand: 'equip_sword_t3', offHand: 'equip_shield_t2' };
  const entry = (id: string, equipment?: VisibleEquipment): TownRosterEntry => ({
    characterId: id, name: id, level: 10, appearance: { ...defaultAppearance(), hair: 2 }, sex: 'male', heightCm: 181, seed: 1, online: true,
    sleeping: null, wakeFrom: null, lastSeenAt: new Date(0).toISOString(), dominantHand: 'right', equipment,
  });
  const character = (e: TownRosterEntry, opts = {}) => { const c = new TownCharacter(factory, e, opts); made.push(c); return c; };
  const gears = (c: TownCharacter) => { const out: THREE.SkinnedMesh[] = []; c.object3d.traverse((o) => { if (o.name === 'Gear') out.push(o as THREE.SkinnedMesh); }); return out; };
  const named = (c: TownCharacter, prefix: string) => { const out: THREE.Object3D[] = []; c.object3d.traverse((o) => { if (o.name.startsWith(prefix)) out.push(o); }); return out; };
  const settle = async (c: TownCharacter) => { await c.ready; await c.gearReady(); };

  it('draws at the pose height (a deck: y 14) and hides inside a deck stair', async () => {
    const c = character(entry('deck'));
    await settle(c);
    c.update({ x: 3, z: 20, facing: 0, state: 'walk', y: 14, level: 'caelum_wall' }, 16, 'full', 0);
    expect(c.object3d.position.y).toBe(14);
    expect(c.object3d.visible).toBeTrue();
    c.update({ x: 5, z: 40, facing: 0, state: 'stairs', y: 7, level: null }, 16, 'full', 16);
    expect(c.object3d.visible).toBeFalse();
    c.update({ x: 8, z: 40, facing: 0, state: 'walk', y: 0, level: null }, 16, 'full', 32);
    expect(c.object3d.visible).toBeTrue();
    expect(c.object3d.position.y).toBe(0);
  });

  it('wears everything as one Gear mesh (weapons included), no separate weapon objects, hair hidden under the helmet', async () => {
    const c = character(entry('a', FULL));
    await settle(c);
    expect(gears(c).length).toBe(1);
    expect(named(c, 'weapon:').length).toBe(0);
    expect(named(c, 'town:hair').every((h) => !h.visible)).toBeTrue();
    expect(named(c, 'town:hair').length).toBe(1);
  });

  it('re-dresses on a new equipment, keeping one Gear mesh', async () => {
    const c = character(entry('b', FULL));
    await settle(c);
    const before = gears(c)[0].geometry;
    c.setEntry(entry('b', { body: 'equip_body_magic_t1' }));
    await c.gearReady();
    expect(gears(c).length).toBe(1);
    expect(gears(c)[0].geometry).not.toBe(before);
    expect(named(c, 'town:hair').every((h) => h.visible)).toBeTrue();
    c.setEntry(entry('b', {}));
    await c.gearReady();
    expect(gears(c).length).toBe(0);
  });

  it('characters with the same equipment share the fused geometry', async () => {
    const [c1, c2] = [character(entry('c', FULL)), character(entry('d', FULL))];
    await Promise.all([settle(c1), settle(c2)]);
    expect(gears(c1)[0].geometry).toBe(gears(c2)[0].geometry);
  });

  it('an equipment change arriving before the first build ends with the newest equipment', async () => {
    const c = character(entry('e', FULL));
    c.setEntry(entry('e', { body: 'equip_body_magic_t2' }));
    await settle(c);
    const fresh = character(entry('f', { body: 'equip_body_magic_t2' }));
    await settle(fresh);
    expect(gears(c)[0].geometry).toBe(gears(fresh)[0].geometry);
  });

  it('retries the same equipment after a transient gear download failure', async () => {
    const realGear = await factory.cache.gear();
    const load = spyOn(factory.cache, 'gear').and.returnValues(Promise.reject(new Error('temporary network failure')), Promise.resolve(realGear));
    const e = entry('retry', FULL);
    const c = character(e);
    await settle(c);
    expect(gears(c).length).toBe(0);
    c.setEntry({ ...e });
    await c.gearReady();
    expect(load).toHaveBeenCalledTimes(2);
    expect(gears(c).length).toBe(1);
  });

  const clipOf = (c: TownCharacter, name: string): string => (c as unknown as { actions: Map<string, THREE.AnimationAction> }).actions.get(name)!.getClip().name;
  const at = (state: string) => ({ x: 0, z: 0, facing: 0, state }) as never;

  it('players stand and walk in the city poses of their sex; NPCs and the arena keep theirs', async () => {
    const man = character(entry('city-m')), woman = character({ ...entry('city-f'), sex: 'female', heightCm: 177 }), npc = character(entry('city-npc'), { npc: true });
    await Promise.all([settle(man), settle(woman), npc.ready]);
    expect([clipOf(man, 'Idle'), clipOf(man, 'Walk')]).toEqual(['CityIdleMale', 'CityWalk']);
    expect(clipOf(woman, 'Idle')).toBe('CityIdleFemale');
    expect([clipOf(npc, 'Idle'), clipOf(npc, 'Walk')]).toEqual(['Idle', 'Walk']);
  });

  it('an animation file without the city clips falls back to Idle, Walk and the melee swing', async () => {
    const template = await factory.template('male'), clips = template.clips;
    template.clips = clips.filter((c) => !/^City|^Punch$/.test(c.name));
    const c = character(entry('city-old'));
    await settle(c);
    template.clips = clips;
    expect([clipOf(c, 'Idle'), clipOf(c, 'Walk')]).toEqual(['Idle', 'Walk']);
    c.update(at('idle'), 16, 'full', 0);
    c.punch([1, 1]);
    expect(c.animation()).toBe('Attack');
  });

  it('carries the weapons put away, takes them in hand to sleep and puts them away on waking', async () => {
    const c = character(entry('city-sleeper', FULL));
    await settle(c);
    c.update(at('idle'), 16, 'full', 0);
    const [mesh] = gears(c), away = mesh.geometry;
    expect(c.weaponsStowed()).toBeTrue();
    c.update(at('sleep'), 16, 'full', 16);
    expect(c.weaponsStowed()).toBeFalse();
    expect(mesh.geometry).not.toBe(away);
    for (const [i, state] of ['idle', 'walk', 'sit', 'dance'].entries()) { c.update(at(state), 16, 'full', 32 + i * 16); expect(mesh.geometry).toBe(away); }
    expect(gears(c).length).toBe(1);
  });

  it('someone found asleep has the weapon in hand, also after changing gear in their sleep', async () => {
    const asleep = (equipment: VisibleEquipment) => ({ ...entry('city-asleep', equipment), sleeping: { at: 0 } }) as unknown as TownRosterEntry;
    const c = character(asleep(FULL));
    c.update(at('sleep'), 16, 'full', 60_000);
    await settle(c);
    expect(c.weaponsStowed()).withContext('dressed with the item in hand, never put away first').toBeFalse();
    c.update(at('sleep'), 16, 'full', 60_016);
    expect(c.weaponsStowed()).toBeFalse();
    c.setEntry(asleep({ ...FULL, mainHand: 'equip_sword_t2' }));
    await c.gearReady();
    expect(c.weaponsStowed()).toBeFalse();
  });

  it('new gear put on while standing in town goes to the back at once', async () => {
    const c = character(entry('city-change', { mainHand: 'equip_sword_t2' }));
    await settle(c);
    c.update(at('idle'), 16, 'full', 0);
    c.setEntry(entry('city-change', { mainHand: 'equip_greatsword_t3' }));
    await c.gearReady();
    expect(c.weaponsStowed()).toBeTrue();
    expect(gears(c).length).toBe(1);
  });

  it('breaks a vase with a bare fist, the weapon still on the back', async () => {
    const c = character(entry('city-punch', FULL));
    await settle(c);
    c.update(at('idle'), 16, 'full', 0);
    c.punch([1, 1]);
    expect(c.animation()).toBe('Punch');
    expect(c.weaponsStowed()).toBeTrue();
  });

  it('arena characters load the battle clips and drive a pose from an AnimationState', async () => {
    const c = character(entry('arena-a', FULL), { arena: true });
    await settle(c);
    for (const clip of ['CombatIdle', 'Sprint', 'Gather', 'Attack', 'CastStart', 'Damage2']) expect(c.hasClip(clip)).withContext(clip).toBeTrue();
    c.drive({ base: 'CombatIdle', oneShot: { clip: 'Gather', startedAtMs: 1000, speed: 1 } }, 2000, 3, -2, Math.PI / 2);
    expect(c.object3d.position.x).toBe(3);
    expect(c.object3d.position.z).toBe(-2);
    expect(c.clipWeight('Gather')).toBeCloseTo(1, 5);
    expect(c.bones()?.has('hand_r')).toBeTrue();
  });

  it('arena archers draw and loose the bow (the portrait shot), not the melee Attack swing', async () => {
    const ARCHER: VisibleEquipment = { body: 'equip_body_phys_t3', mainHand: 'equip_bow_t1' };
    const c = character(entry('arena-archer', ARCHER), { arena: true });
    await settle(c);
    const bows = named(c, 'weapon:');
    expect(bows.length).withContext('the bow is its own object in the hand').toBe(1);
    expect(bows[0].parent?.name).toBe('hand_r');
    const arrowOnString = () => { let seen = false; bows[0].traverse((o) => { if (o !== bows[0] && o.name === 'bow:arrow' && o.visible) seen = true; }); return seen; };
    // 40 % into the Attack window: the string is being drawn, the arrow is nocked.
    const attack = { base: 'CombatIdle' as const, oneShot: { clip: 'Attack' as const, startedAtMs: 1000, speed: 1 } };
    c.drive(attack, 1000 + 0.4 * 1000 * CLIP_SECONDS.Attack, 0, 0, 0);
    expect(c.clipWeight('Attack')).toBeCloseTo(0, 5);
    expect(arrowOnString()).toBeTrue();
    c.drive({ base: 'CombatIdle' }, 9000, 0, 0, 0);
    expect(arrowOnString()).toBeFalse();
  });

  it('arena melee characters keep the Attack swing', async () => {
    const c = character(entry('arena-knight', FULL), { arena: true });
    await settle(c);
    expect(named(c, 'weapon:').length).toBe(0);
    c.drive({ base: 'CombatIdle', oneShot: { clip: 'Attack', startedAtMs: 1000, speed: 1 } }, 1400, 0, 0, 0);
    expect(c.clipWeight('Attack')).toBeCloseTo(1, 5);
  });

  it('Shield Throw: the arena takes the shield out of the hand and puts it back', async () => {
    const c = character(entry('arena-guard', { body: 'equip_body_phys_t3', mainHand: 'equip_sword_t2', offHand: 'equip_shield_t2' }), { arena: true });
    await settle(c);
    const size = () => (gears(c)[0] as THREE.Mesh).geometry.getAttribute('position').count, whole = size();
    c.holdShield(false);
    const bare = size();
    expect(bare).toBeLessThan(whole);
    c.holdShield(true);
    expect(size()).toBe(whole);
    const swordsman = character(entry('arena-swordsman', { body: 'equip_body_phys_t3', mainHand: 'equip_sword_t2' }), { arena: true });
    await settle(swordsman);
    expect((gears(swordsman)[0] as THREE.Mesh).geometry.getAttribute('position').count).withContext('only the shield is gone').toBe(bare);
    swordsman.holdShield(false);
    expect((gears(swordsman)[0] as THREE.Mesh).geometry.getAttribute('position').count).toBe(bare);
  });

  it('arena left-handers cast and swing mirrored, like the portrait (the hand that holds the staff casts)', async () => {
    const MAGE: VisibleEquipment = { body: 'equip_body_magic_t2', mainHand: 'equip_staff_t2' };
    const right = character({ ...entry('arena-right', MAGE), dominantHand: 'right' }, { arena: true });
    const left = character({ ...entry('arena-left', MAGE), dominantHand: 'left' }, { arena: true });
    await Promise.all([settle(right), settle(left)]);
    const at = (c: TownCharacter, bone: string) => {
      c.object3d.updateMatrixWorld(true);
      return c.object3d.worldToLocal(new THREE.Vector3().setFromMatrixPosition(c.bones()!.get(bone)!.matrixWorld));
    };
    for (const state of [
      { base: 'CombatIdle' as const, cast: { startedAtMs: 1000, endsAtMs: 4000 } },
      { base: 'CombatIdle' as const, oneShot: { clip: 'Attack' as const, startedAtMs: 1000, speed: 1 } },
    ]) {
      right.drive(state, 1600, 0, 0, 0);
      left.drive(state, 1600, 0, 0, 0);
      const r = at(right, 'hand_r'), l = at(left, 'hand_l');
      expect(l.x).withContext(`${JSON.stringify(state)} x`).toBeCloseTo(-r.x, 2);
      expect(l.y).withContext('y').toBeCloseTo(r.y, 2);
      expect(l.z).withContext('z').toBeCloseTo(r.z, 2);
    }
  });

  describe('arena Double Attack', () => {
    const DAGGERS: VisibleEquipment = { body: 'equip_body_phys_t3', mainHand: 'equip_dagger_t1', offHand: 'equip_dagger_t1' };
    const mid = CLIP_SECONDS.Attack * 500;
    const swing = (t: number): AnimationState => ({ base: 'CombatIdle', oneShot: { clip: 'Attack', startedAtMs: t - DOUBLE_STRIKE_DELAY_MS - mid, speed: 1 } });
    const twice = (t: number): AnimationState => ({ ...swing(t), offHandStrike: { startedAtMs: t - mid, speed: 1 } });
    /** Body-space bone positions after driving `make` (relative to the frame time; 2 s jumps let crossfades settle). */
    const sampler = (c: TownCharacter) => {
      let now = 1_000_000;
      const at = (bone: string) => {
        c.object3d.updateMatrixWorld(true);
        return c.object3d.worldToLocal(new THREE.Vector3().setFromMatrixPosition(c.bones()!.get(bone)!.matrixWorld));
      };
      return (make: (t: number) => AnimationState) => {
        for (let i = 0; i < 3; i++) { now += 2000; c.drive(make(now), now, 0, 0, 0); }
        return { l: at('hand_l'), r: at('hand_r'), foot: at('foot_l'), pelvis: at('pelvis') };
      };
    };

    it('the off hand strikes again over the swing; the main hand and the legs stay on the first strike', async () => {
      const c = character({ ...entry('arena-dagger', DAGGERS), dominantHand: 'right' }, { arena: true });
      await settle(c);
      expect(c.hasClip('AttackOff')).toBeTrue();
      const sample = sampler(c);
      const idle = sample(() => ({ base: 'CombatIdle' }));
      const single = sample(swing);
      const double = sample(twice);
      expect(c.clipWeight('AttackOff')).toBeCloseTo(1, 5);
      expect(c.clipWeight('Attack')).toBeCloseTo(1, 5);
      expect(double.l.distanceTo(idle.l)).withContext('off hand away from the guard').toBeGreaterThanOrEqual(0.3);
      expect(double.l.distanceTo(single.l)).withContext('off hand strikes').toBeGreaterThanOrEqual(0.3);
      expect(double.r.distanceTo(single.r)).withContext('main hand stays on the first strike (the torso carries it a little)').toBeLessThan(double.l.distanceTo(single.l) * 0.7);
      expect(double.foot.distanceTo(single.foot)).withContext('legs stay on the first strike').toBeLessThan(0.005);
      expect(double.pelvis.distanceTo(single.pelvis)).withContext('pelvis stays on the first strike').toBeLessThan(0.005);
    });

    it('a left-hander strikes again with the right hand, the mirror of a right-hander', async () => {
      const right = character({ ...entry('arena-dagger-r', DAGGERS), dominantHand: 'right' }, { arena: true });
      const left = character({ ...entry('arena-dagger-l', DAGGERS), dominantHand: 'left' }, { arena: true });
      await Promise.all([settle(right), settle(left)]);
      const r = sampler(right)(twice), l = sampler(left)(twice);
      expect(Math.hypot(l.r.x + r.l.x, l.r.y - r.l.y, l.r.z - r.l.z)).withContext('striking off hand').toBeLessThan(0.03);
      expect(Math.hypot(l.l.x + r.r.x, l.l.y - r.r.y, l.l.z - r.r.z)).withContext('main hand').toBeLessThan(0.03);
    });
  });

  it('town characters do not load the arena clips', async () => {
    const c = character(entry('town-a'));
    await settle(c);
    expect(c.hasClip('Gather')).toBeFalse();
  });

  it('NPCs never wear gear', async () => {
    const npc = character({ ...factory.npcEntry('storage', 'Storage'), equipment: FULL }, { npc: true });
    await settle(npc);
    expect(gears(npc).length).toBe(0);
  });

  const casters = (c: TownCharacter) => { const out: boolean[] = []; c.object3d.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== c.hitObject) out.push((o as THREE.Mesh).castShadow); }); return out; };

  it('low LOD stops casting shadows, full LOD casts again (gear included)', async () => {
    const c = character(entry('s', FULL));
    await settle(c);
    const pose = { x: 0, z: 0, facing: 0, state: 'idle' as const };
    c.update(pose, 16, 'full', 0);
    expect(c.castsShadowNow()).toBeTrue();
    expect(casters(c).length).toBeGreaterThan(0);
    expect(casters(c).every(Boolean)).toBeTrue();
    c.update(pose, 16, 'low', 16);
    expect(c.castsShadowNow()).toBeFalse();
    expect(casters(c).some(Boolean)).toBeFalse();
    c.update(pose, 16, 'full', 32);
    expect(casters(c).every(Boolean)).toBeTrue();
  });

  it('gear dressed while the LOD is low does not cast a shadow', async () => {
    const c = character(entry('t'));
    await settle(c);
    const pose = { x: 0, z: 0, facing: 0, state: 'idle' as const };
    c.update(pose, 16, 'low', 0);
    c.setEntry(entry('t', FULL));
    await c.gearReady();
    c.update(pose, 16, 'low', 16);
    expect(gears(c).length).toBe(1);
    expect(gears(c)[0].castShadow).toBeFalse();
  });

  it('the LOD never turns on a shadow a mesh was built without (the shaman\'s pipe smoke)', async () => {
    const shaman = character(factory.npcEntry('paje_piata', 'Piatã'), { npc: true, visual: NPC_VISUALS['paje_piata'].figure });
    await shaman.ready;
    const built = new Map<THREE.Object3D, boolean>();
    shaman.object3d.traverse((o) => { if ((o as THREE.Mesh).isMesh) built.set(o, (o as THREE.Mesh).castShadow); });
    const puffs: THREE.Mesh[] = [];
    shaman.object3d.traverse((o) => { if (o.name === 'pipe-smoke') puffs.push(o as THREE.Mesh); });
    expect(puffs.length).toBeGreaterThan(0);
    expect([...built.values()].some(Boolean)).toBeTrue();
    const pose = { x: 0, z: 0, facing: 0, state: 'idle' as const };
    for (const [i, lod] of (['full', 'low', 'full', 'frozen', 'full'] as const).entries()) {
      shaman.update(pose, 16, lod, i * 16);
      for (const puff of puffs) expect(puff.castShadow).withContext(lod).toBeFalse();
      if (lod === 'full') for (const [mesh, cast] of built) expect((mesh as THREE.Mesh).castShadow).withContext(`${lod} ${mesh.name}`).toBe(cast);
    }
  });

  it('frozen LOD holds the pose: the mixer does not advance', async () => {
    const c = character(entry('f'));
    await settle(c);
    const walk = { x: 0, z: 0, facing: 0, state: 'walk' as const };
    c.update(walk, 16, 'full', 0);
    const bone = (() => { let b: THREE.Object3D | null = null; c.object3d.traverse((o) => { if (!b && (o as THREE.Bone).isBone && /thigh|upperleg|leg/i.test(o.name)) b = o; }); return b as THREE.Object3D | null; })();
    expect(bone).not.toBeNull();
    for (let i = 0; i < 10; i++) c.update(walk, 50, 'full', 16 + i * 50);
    const held = bone!.quaternion.clone();
    for (let i = 0; i < 10; i++) c.update(walk, 50, 'frozen', 600 + i * 50);
    expect(bone!.quaternion.equals(held)).toBeTrue();
  });
});

describe('townLod', () => {
  it('full near and in view; low out of view or past the LOD distance; frozen past twice the distance', () => {
    expect(townLod(10, true)).toBe('full');
    expect(townLod(10, false)).toBe('low');
    expect(townLod(TOWN_LOD_DISTANCE + 1, true)).toBe('low');
    expect(townLod(2 * TOWN_LOD_DISTANCE + 1, true)).toBe('frozen');
    expect(townLod(2 * TOWN_LOD_DISTANCE + 1, false)).toBe('frozen');
  });
});
