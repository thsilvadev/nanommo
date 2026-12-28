import * as THREE from 'three';
import { ARENA_VEIL_OPACITY, ArenaActorView, ArenaTint, arenaPulse } from './arena-actor-views';
import type { ArenaActorFrame } from './arena-actions';
import type { TownCharacterFactory } from '../town-scene/town-character';
import { gearMaterial } from '../../../shared/character-viewer/gear-merge';
import { glintLight, shimmerOf } from '../../../shared/character-viewer/gear-glint';
import type { LoadedGear } from '../../../shared/character-viewer/gear-manifest';

describe('ArenaTint (hit flash and exit fade)', () => {
  it('keeps the refinement shimmer through a hit and the following fade', () => {
    const shimmer = shimmerOf('equip_bow_t3', 'bow-evil', 12, ['#ff2fc0']);
    const material = gearMaterial({ atlas: new THREE.Texture() } as LoadedGear, shimmer);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    const tint = new ArenaTint();
    tint.apply(mesh, '#ffffff', 1, 1);
    tint.apply(mesh, '#000000', 0, 0.5);
    tint.apply(mesh, '#000000', 0, 1);
    const copy = mesh.material as THREE.MeshStandardMaterial;
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <skinning_vertex>', fragmentShader: '#include <common>\n#include <dithering_fragment>' } as unknown as THREE.WebGLProgramParametersWithUniforms;
    copy.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('vGlintLight');
    expect(shader.uniforms['uGlintLight']?.value).toEqual(glintLight(shimmer).light);
    expect(shader.uniforms['uGlintWave']?.value).toEqual(glintLight(shimmer).wave);
    expect(shader.uniforms['uGlintTime']).toBeDefined();
    expect(copy.customProgramCacheKey()).toBe('gear-glint-held');
    expect(copy).not.toBe(material);
    expect(material.opacity).toBe(1);
    tint.dispose();
  });

  function model() {
    const material = new THREE.MeshStandardMaterial({ color: '#888888', emissive: '#335577', transparent: true, opacity: 0.6 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    const group = new THREE.Group();
    group.add(mesh);
    return { group, mesh, material };
  }

  it('does not touch materials while there is nothing to show', () => {
    const { group, mesh, material } = model();
    new ArenaTint().apply(group, '#000000', 0, 1);
    expect(mesh.material).toBe(material);
  });

  it('flashes a copy, never the shared material, adding to its own glow', () => {
    const { group, mesh, material } = model();
    const tint = new ArenaTint();
    tint.apply(group, '#ffffff', 1, 1);
    const copy = mesh.material as THREE.MeshStandardMaterial;
    expect(copy).not.toBe(material);
    expect(copy.emissive.r).toBeGreaterThan(material.emissive.r);
    expect(material.emissive.getHexString()).toBe('335577');
  });

  it('restores the authored emissive, transparency and opacity after the flash', () => {
    const { group, mesh } = model();
    const tint = new ArenaTint();
    tint.apply(group, '#ff0000', 1, 1);
    tint.apply(group, '#000000', 0, 1);
    const m = mesh.material as THREE.MeshStandardMaterial;
    expect(m.emissive.getHexString()).toBe('335577');
    expect(m.transparent).toBeTrue();
    expect(m.opacity).toBeCloseTo(0.6, 6);
  });

  it('fades relative to the authored opacity and keeps blended materials blended', () => {
    const { group, mesh } = model();
    const tint = new ArenaTint();
    tint.apply(group, '#000000', 0, 0.5);
    const m = mesh.material as THREE.MeshStandardMaterial;
    expect(m.opacity).toBeCloseTo(0.3, 6);
    expect(m.transparent).toBeTrue();
  });

  it('an opaque material becomes transparent only while fading', () => {
    const material = new THREE.MeshStandardMaterial({ color: '#888888' });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    const tint = new ArenaTint();
    tint.apply(mesh, '#000000', 0, 0.5);
    expect((mesh.material as THREE.Material).transparent).toBeTrue();
    tint.apply(mesh, '#000000', 0, 1);
    expect((mesh.material as THREE.Material).transparent).toBeFalse();
    expect((mesh.material as THREE.Material).opacity).toBe(1);
  });
});

describe('statuses on the body', () => {
  it('Rage glows white once a second, and steadily when the system asks for less motion', () => {
    expect(arenaPulse(0)).toBeCloseTo(0.75, 5);
    expect(arenaPulse(500)).toBeCloseTo(0, 5);
    expect(arenaPulse(1000)).toBeCloseTo(0.75, 5);
    expect(arenaPulse(0, true)).toBe(arenaPulse(500, true));
    expect(arenaPulse(0, true)).toBeGreaterThan(0.2);
  });
});

describe('ArenaActorView flyers', () => {
  const frame = (over: Partial<ArenaActorFrame> = {}): ArenaActorFrame => ({
    id: 'bee', column: 5, row: 5, facing: -1, moving: null, hp: 10, sp: 0, statuses: [], statusSinceMs: {}, deadAtMs: null, fleeing: null,
    anim: { base: 'CombatIdle' }, cast: null, ...over,
  });
  const view = (monsterId: string) => new ArenaActorView(
    { id: 'bee', team: 'b', kind: 'monster', name: 'Bee', look: null, monsterId },
    null as unknown as TownCharacterFactory, new Promise(() => undefined),
  );

  it('Freeze climbs the body with its stacks and melts away with them', () => {
    const v = view('mon_gravelhorn');
    const freeze = (stacks: number) => frame({ effects: stacks ? [{ id: 'freeze', stacks, sinceMs: 0, expiresAtMs: null }] : [] });
    const heights = [1, 2, 3, 4].map((n) => { v.update(freeze(n), 1000 + n, []); return v.iceHeight(); });
    expect(heights[0]).toBeGreaterThan(0);
    expect(heights[1]).toBeGreaterThan(heights[0]);
    expect(heights[2]).toBeGreaterThan(heights[1]);
    expect(heights[3]).toBe(heights[2]);
    v.update(freeze(0), 2000, []);
    expect(v.iceHeight()).toBe(0);
    v.dispose();
  });

  it('Frost Heart shuts the whole body in ice, over the head, instead of the ice of Freeze', () => {
    const v = view('mon_gravelhorn');
    const iced = frame({ effects: [{ id: 'freeze', stacks: 3, sinceMs: 0, expiresAtMs: null }, { id: 'frost_heart', stacks: 1, sinceMs: 1000, expiresAtMs: null }] });
    v.update(iced, 1050, []);
    expect(v.blockHeight()).withContext('closing').toBeLessThan(v.headHeight());
    v.update(iced, 2000, []);
    expect(v.blockHeight()).toBeGreaterThan(v.headHeight());
    expect(v.iceHeight()).toBe(0);
    v.update(frame(), 3000, []);
    expect(v.blockHeight()).toBe(0);
    v.dispose();
  });

  it('souls: as the battle tells, kept on the walk until the look says otherwise', () => {
    const look = (souls: number) => ({ sex: 'male', heightCm: 180, appearance: {}, dominantHand: 'right', equipment: {}, refinement: null, mainHandType: null, offHandType: null, souls }) as any;
    const factory = { create: () => new Promise(() => undefined), createBody: () => new Promise(() => undefined) } as any;
    const v = new ArenaActorView({ id: 'bee', team: 'a', kind: 'character', name: 'Ana', look: look(1), monsterId: null }, factory);
    const held = (stacks: number) => frame({ effects: stacks ? [{ id: 'necromastering', stacks, sinceMs: 0, expiresAtMs: null }] : [] });
    v.update(frame(), 1000, []);
    expect(v.soulsShown()).withContext('a battle that has told nothing yet').toBe(1);
    v.update(held(2), 2000, []);
    expect(v.soulsShown()).toBe(2);
    v.setLook(look(1)); v.update(frame(), 3000, []);
    expect(v.soulsShown()).withContext('the look of before the battle').toBe(2);
    v.setLook(look(2)); v.update(frame(), 4000, []);
    expect(v.soulsShown()).toBe(2);
    v.update(held(0), 5000, []);
    expect(v.soulsShown()).withContext('Dispel, or the fall').toBe(0);
    v.dispose();
  });

  it('teleport: a blue light column rises from the feet to the top of the view, and goes away after', () => {
    const v = view('mon_gravelhorn');
    v.update(frame({ teleport: { startedAtMs: 1000 } }), 1350, []);
    const beam = v.object3d.getObjectByName('teleport-beam')!;
    expect(v.beamVisible()).toBeTrue();
    expect(beam.scale.y).toBeCloseTo(0.5, 2);
    v.update(frame({ teleport: { startedAtMs: 1000 } }), 5000, []);
    expect(beam.scale.y).toBe(1);
    const box = new THREE.Box3().setFromObject(beam);
    expect(box.min.y).toBeCloseTo(0, 3);
    expect(box.max.y).toBeGreaterThan(10);
    for (const child of beam.children) {
      const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      expect(m.transparent).toBeTrue();
      expect(m.opacity).toBeGreaterThan(0.1);
      expect(m.opacity).toBeLessThan(0.6);
      expect(m.color.b).toBeGreaterThan(m.color.r);
    }
    v.update(frame(), 6000, []);
    expect(v.beamVisible()).toBeFalse();
  });

  it('a bee flies 1.2 m up (HUD and aim follow it), its shadow stays on the ground, and it lands once dead', () => {
    const bee = view('mon_mutantbee');
    const walker = view('mon_gravelhorn');
    bee.update(frame(), 1000, []);
    walker.update(frame(), 1000, []);
    expect(bee.headHeight() - walker.headHeight()).toBeCloseTo(1.2, 6);
    expect(bee.aimHeight() - walker.aimHeight()).toBeCloseTo(1.2, 6);
    const shadow = bee.object3d.children.find((o) => (o as any).geometry?.type === 'PlaneGeometry')!;
    expect(shadow.position.y).toBeLessThan(0.05);
    bee.update(frame({ deadAtMs: 1000, anim: { base: 'CombatIdle', oneShot: { clip: 'Dead', startedAtMs: 1000, speed: 1 } } }), 5000, []);
    expect(bee.headHeight()).toBeCloseTo(walker.headHeight(), 6);
    bee.dispose(); walker.dispose();
  });
});

describe('ArenaActorView loading', () => {
  const frame: ArenaActorFrame = {
    id: 'm', column: 5, row: 5, facing: -1, moving: null, hp: 10, sp: 0, statuses: [], statusSinceMs: {}, deadAtMs: null, fleeing: null,
    anim: { base: 'CombatIdle' }, cast: null,
  };
  /** Visible meshes of the model itself (not the blob shadow or the cast ring, which are planes/rings). */
  const bodyMeshes = (view: ArenaActorView) => {
    const out: THREE.Mesh[] = [];
    view.object3d.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      const type = (mesh.geometry as THREE.BufferGeometry | undefined)?.type;
      if (mesh.isMesh && type !== 'PlaneGeometry' && type !== 'RingGeometry') out.push(mesh);
    });
    return out;
  };
  const until = async (check: () => boolean) => { for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 50)); };

  it('a loading monster shows nothing until its model is compiled', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let prepared = false;
    const factory = { prepare: () => { prepared = true; return gate; } } as unknown as TownCharacterFactory;
    const view = new ArenaActorView({ id: 'm', team: 'b', kind: 'monster', name: 'Gravelhorn', look: null, monsterId: 'mon_gravelhorn' }, factory, Promise.resolve({}));
    view.update(frame, 1000, []);
    expect(bodyMeshes(view).length).withContext('no grey capsule while loading').toBe(0);
    await until(() => prepared);
    view.update(frame, 1100, []);
    expect(bodyMeshes(view).length).withContext('loaded but not compiled yet').toBe(0);
    release();
    await until(() => { view.update(frame, 1200, []); return bodyMeshes(view).length > 0; });
    expect(bodyMeshes(view).some((m) => (m as THREE.SkinnedMesh).isSkinnedMesh)).toBeTrue();
    view.dispose();
  });

  it('a monster with no model shows the grey capsule', async () => {
    const factory = { prepare: () => Promise.resolve() } as unknown as TownCharacterFactory;
    const view = new ArenaActorView({ id: 'm', team: 'b', kind: 'monster', name: 'Nobody', look: null, monsterId: 'mon_does_not_exist' }, factory, Promise.resolve({}));
    await until(() => { view.update(frame, 1000, []); return bodyMeshes(view).some((m) => m.geometry.type === 'CapsuleGeometry'); });
    expect(bodyMeshes(view).some((m) => m.geometry.type === 'CapsuleGeometry')).toBeTrue();
    view.dispose();
  });

  it('an invisible body fades to see-through for its side, and is not drawn at all for its foes', async () => {
    const factory = { prepare: () => Promise.resolve() } as unknown as TownCharacterFactory;
    const view = new ArenaActorView({ id: 'm', team: 'b', kind: 'monster', name: 'Nobody', look: null, monsterId: 'mon_does_not_exist' }, factory, Promise.resolve({}));
    await until(() => { view.update(frame, 1000, []); return bodyMeshes(view).length > 0; });
    const opacity = () => Math.max(...bodyMeshes(view).map((m) => (m.material as THREE.Material).opacity));
    view.update({ ...frame, veil: { sinceMs: 1000, hidden: false } }, 5000, []);
    expect(opacity()).toBeCloseTo(ARENA_VEIL_OPACITY, 5);
    expect(view.hidden).toBeFalse();
    view.update({ ...frame, veil: { sinceMs: 6000, hidden: true } }, 6100, []);
    expect(opacity()).withContext('still fading').toBeLessThan(1);
    expect(view.hidden).toBeTrue();
    view.update({ ...frame, veil: { sinceMs: 6000, hidden: true } }, 7000, []);
    expect(view.object3d.visible).toBeFalse();
    view.update(frame, 7100, []);
    expect(view.object3d.visible).toBeTrue();
    expect(opacity()).toBe(1);
    expect(view.hidden).toBeFalse();
    view.dispose();
  });
});
