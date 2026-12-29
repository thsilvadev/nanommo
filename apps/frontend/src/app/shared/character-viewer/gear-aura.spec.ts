import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CharacterAssetCache } from './character-asset-cache';
import type { BodyAsset } from './body-asset';
import type { LoadedGear } from './gear-manifest';
import { auraGeometry, auraMaterial, outlineOf, OUTLINE_WIDTH } from './gear-aura';
import { shimmerOf } from './gear-glint';
import { GEAR_LIGHTS } from './gear-lights';
import { auraMesh, lightItem, mergedAuraGeometry, planGear } from './gear-merge';

const STEEL = GEAR_LIGHTS['body-handpainted-knight'][0], GOLD = GEAR_LIGHTS['bow-golden'][0], PINK = '#ff2fc0';

describe('gear aura', () => {
  let body: BodyAsset, gear: LoadedGear;
  const worn = { body: 'equip_body_phys_t3', mainHand: 'equip_bow_t2' };
  const plan = (refinement: Parameters<typeof planGear>[4], essence: Parameters<typeof planGear>[5] = null) => planGear(gear, worn, () => undefined, 'right', refinement, essence);
  beforeAll(async () => {
    const loader = new GLTFLoader();
    const cache = new CharacterAssetCache((url) => loader.loadAsync(url), '/assets/character/');
    [body, gear] = await Promise.all([cache.body('male'), cache.gear()]);
  });

  const colours = (g: THREE.BufferGeometry) => {
    const c = g.getAttribute('color') as THREE.BufferAttribute;
    return [...new Set(Array.from({ length: c.count }, (_, i) => '#' + new THREE.Color().fromBufferAttribute(c, i).getHexString()))].sort();
  };

  it('starts at +11: neither +10 nor an essence has an outline', () => {
    expect(mergedAuraGeometry(gear, 'male', body, plan({ body: 10, mainHand: 9 }, { body: [PINK] }), { includeWeapons: true })).toBeNull();
    const bow = gear.rigid.get('bow-golden')!.clone(true);
    lightItem(bow, gear, shimmerOf('equip_bow_t2', 'bow-golden', 10, [PINK]));
    expect(bow.getObjectByName('GearAura')).toBeUndefined();
    expect(OUTLINE_WIDTH[2]).toBeGreaterThan(0);
    expect(OUTLINE_WIDTH[3]).toBeGreaterThan(OUTLINE_WIDTH[2]);
  });

  it('takes the light of the piece, not of its essence, and is wider at +12', () => {
    const rim = (level: number) => {
      const aura = auraMesh(mergedAuraGeometry(gear, 'male', body, plan({ body: level }, { body: [PINK] }), { includeWeapons: true })!, body.body.skeleton, body.body.bindMatrix);
      expect(colours(aura.geometry)).toEqual([STEEL]);
      return aura.geometry.getAttribute('auraRim').getX(0);
    };
    expect(rim(12)).toBeGreaterThan(rim(11));
    const light = auraMaterial();
    expect(light.side).toBe(THREE.BackSide);
    expect(light.premultipliedAlpha).toBeTrue();
    expect(light.depthWrite).toBeFalse();
    expect(light.toneMapped).withContext('the film curve washes the colour out').toBeFalse();
  });

  it('fades with the character: a veiled one does not keep a bright outline', () => {
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <dithering_fragment>' } as unknown as THREE.WebGLProgramParametersWithUniforms;
    auraMaterial().onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('* opacity');
  });

  it('spreads a cape along its hem: a flat sheet has no normals to widen by', () => {
    const cape = auraGeometry(new THREE.PlaneGeometry(1, 2, 4, 4), outlineOf(shimmerOf('equip_cape_phys_t3', 'cape-knight', 11)));
    const p = cape.getAttribute('position'), n = cape.getAttribute('normal');
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > 0.49 && Math.abs(p.getY(i)) < 0.1) expect(n.getX(i) * Math.sign(p.getX(i))).toBeGreaterThan(0.9);
  });

  it('covers only the lit pieces, one colour each, all in one draw', () => {
    const count = (g: THREE.BufferGeometry) => g.getIndex()!.count;
    const all = mergedAuraGeometry(gear, 'male', body, plan({ body: 11, mainHand: 12 }), { includeWeapons: true })!;
    const bow = mergedAuraGeometry(gear, 'male', body, plan({ mainHand: 12 }), { includeWeapons: true })!;
    const suit = mergedAuraGeometry(gear, 'male', body, plan({ body: 11 }), { includeWeapons: true })!;
    expect(count(all)).toBe(count(bow) + count(suit));
    expect(colours(all)).toEqual([STEEL, GOLD].sort());
    expect(all.groups.length).toBe(0);
    expect(auraMesh(all, body.body.skeleton, body.body.bindMatrix).material).toBe(auraMaterial());
    expect(mergedAuraGeometry(gear, 'male', body, plan({ mainHand: 12 }), { includeWeapons: false })).toBeNull();
  });

  it('follows the skeleton of the body that wears it', () => {
    const aura = auraMesh(mergedAuraGeometry(gear, 'male', body, plan({ body: 11 }), { includeWeapons: false })!, body.body.skeleton, body.body.bindMatrix);
    expect(aura.skeleton).toBe(body.body.skeleton);
    expect(aura.geometry.getAttribute('skinIndex')).toBeDefined();
    expect(aura.geometry.getAttribute('skinWeight')).toBeDefined();
  });

  it('is drawn around every item held as its own object, whatever its buffers look like', () => {
    for (const [id, visual] of Object.entries(gear.manifest.items)) {
      if (!/Hand$/.test(gear.manifest.visuals[visual].slot) || !gear.rigid.has(visual)) continue;
      const item = gear.rigid.get(visual)!.clone(true);
      expect(() => lightItem(item, gear, shimmerOf(id, visual, 12))).withContext(id).not.toThrow();
      expect(item.getObjectByName('GearAura')).withContext(id).toBeDefined();
      expect(item.getObjectByName('GearSparks')).withContext(id).toBeDefined();
    }
  });

  it('joins the normals of a hard edge, and shares the shell between uses', () => {
    const box = new THREE.BoxGeometry();
    const [gold, wider] = [11, 12].map((level) => outlineOf(shimmerOf('equip_bow_t2', 'bow-golden', level)));
    const shell = auraGeometry(box, gold);
    expect(auraGeometry(box, gold)).toBe(shell);
    expect(auraGeometry(box, wider)).not.toBe(shell);
    expect(shell.getAttribute('position').count).toBe(8); // its 24 corners are 8 places, drawn once: a single rim
    const at = new Map<string, string>();
    const p = shell.getAttribute('position'), n = shell.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const place = [p.getX(i), p.getY(i), p.getZ(i)].join(), normal = [n.getX(i), n.getY(i), n.getZ(i)].map((v) => v.toFixed(3)).join();
      expect(at.get(place) ?? normal).toBe(normal);
      at.set(place, normal);
    }
  });
});
