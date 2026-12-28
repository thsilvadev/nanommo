import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CharacterAssetCache } from './character-asset-cache';
import type { BodyAsset } from './body-asset';
import type { LoadedGear } from './gear-manifest';
import { auraGeometry, auraMaterial, essenceLight } from './gear-aura';
import { addAura, auraMesh, gearMesh, mergedAuraGeometry, mergedGearGeometry, planGear } from './gear-merge';

const PINK = '#ff2fc0', TEAL = '#10bd86';

describe('gear aura', () => {
  let body: BodyAsset, gear: LoadedGear;
  const worn = { body: 'equip_body_phys_t3', mainHand: 'equip_bow_t2' };
  const plan = (essence: Parameters<typeof planGear>[5], refinement: Parameters<typeof planGear>[4] = null) => planGear(gear, worn, () => undefined, 'right', refinement, essence);
  beforeAll(async () => {
    const loader = new GLTFLoader();
    const cache = new CharacterAssetCache((url) => loader.loadAsync(url), '/assets/character/');
    [body, gear] = await Promise.all([cache.body('male'), cache.gear()]);
  });

  const colours = (g: THREE.BufferGeometry) => {
    const c = g.getAttribute('color') as THREE.BufferAttribute;
    return [...new Set(Array.from({ length: c.count }, (_, i) => '#' + new THREE.Color().fromBufferAttribute(c, i).getHexString()))].sort();
  };

  it('adds nothing for pieces without an essence', () => {
    expect(mergedAuraGeometry(gear, 'male', body, plan(null, { body: 12 }), { includeWeapons: true })).toBeNull();
    const item = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry()));
    addAura(item, '');
    expect(item.getObjectByName('GearAura')).toBeUndefined();
  });

  it('lights the piece in the colour of its essence, whatever its tier, over the refinement shimmer', () => {
    const p = plan({ body: [PINK] }, { body: 12 });
    const mesh = gearMesh(mergedGearGeometry(gear, 'male', body, p, { includeWeapons: true })!, gear, body.body.skeleton, body.body.bindMatrix);
    const used = (m: THREE.Mesh) => m.geometry.groups.map((g) => (m.material as THREE.Material[])[g.materialIndex!].name);
    expect(used(mesh)).toContain('GearGlint');
    const aura = auraMesh(mergedAuraGeometry(gear, 'male', body, p, { includeWeapons: true })!, body.body.skeleton, body.body.bindMatrix);
    expect(colours(aura.geometry)).toEqual([PINK]);
    const light = aura.material as THREE.MeshBasicMaterial;
    expect(light.side).toBe(THREE.BackSide);
    expect(light.premultipliedAlpha).toBeTrue();
    expect(light.depthWrite).toBeFalse();
    expect(light.toneMapped).withContext('the film curve washes the colour out').toBeFalse();
  });

  it('covers only the lit pieces, one colour each, all in one draw', () => {
    const count = (g: THREE.BufferGeometry) => g.getIndex()!.count;
    const all = mergedAuraGeometry(gear, 'male', body, plan({ body: [PINK], mainHand: [TEAL] }), { includeWeapons: true })!;
    const bow = mergedAuraGeometry(gear, 'male', body, plan({ mainHand: [TEAL] }), { includeWeapons: true })!;
    const suit = mergedAuraGeometry(gear, 'male', body, plan({ body: [PINK] }), { includeWeapons: true })!;
    expect(count(all)).toBe(count(bow) + count(suit));
    expect(colours(all)).toEqual([PINK, TEAL].sort());
    expect(all.groups.length).toBe(0);
    expect(auraMesh(all, body.body.skeleton, body.body.bindMatrix).material).toBe(auraMaterial());
    expect(mergedAuraGeometry(gear, 'male', body, plan({ mainHand: [TEAL] }), { includeWeapons: false })).toBeNull();
  });

  it('follows the skeleton of the body that wears it', () => {
    const aura = auraMesh(mergedAuraGeometry(gear, 'male', body, plan({ body: [PINK] }), { includeWeapons: false })!, body.body.skeleton, body.body.bindMatrix);
    expect(aura.skeleton).toBe(body.body.skeleton);
    expect(aura.geometry.getAttribute('skinIndex')).toBeDefined();
    expect(aura.geometry.getAttribute('skinWeight')).toBeDefined();
  });

  it('glows around every item held as its own object, whatever its buffers look like', () => {
    for (const [id, visual] of Object.entries(gear.manifest.items)) {
      if (!/Hand$/.test(gear.manifest.visuals[visual].slot) || !gear.rigid.has(visual)) continue;
      const item = gear.rigid.get(visual)!.clone(true);
      expect(() => addAura(item, PINK)).withContext(id).not.toThrow();
      expect(item.getObjectByName('GearAura')).withContext(id).toBeDefined();
    }
  });

  it('two essences share the piece, one from each end', () => {
    expect(essenceLight([PINK, TEAL])).toBe(`${PINK} ${TEAL}`);
    const shell = auraGeometry(new THREE.BoxGeometry(0.1, 2, 0.1), essenceLight([PINK, TEAL]));
    const p = shell.getAttribute('position'), second = shell.getAttribute('auraSecond') as THREE.BufferAttribute;
    expect(colours(shell)).toEqual([PINK]);
    for (let i = 0; i < p.count; i++) {
      expect('#' + new THREE.Color().fromBufferAttribute(second, i).getHexString()).toBe(TEAL);
      expect(second.getW(i)).withContext(`y ${p.getY(i)}`).toBeCloseTo(p.getY(i) < 0 ? 0 : 1, 1);
    }
  });

  it('a server from before the colours sends a tier: no light, and nothing breaks', () => {
    expect(essenceLight(3 as never)).toBe('');
    expect(mergedAuraGeometry(gear, 'male', body, plan({ body: 3 } as never), { includeWeapons: true })).toBeNull();
  });

  it('joins the normals of a hard edge, and shares the shell between uses', () => {
    const box = new THREE.BoxGeometry();
    const shell = auraGeometry(box, PINK);
    expect(auraGeometry(box, PINK)).toBe(shell);
    expect(auraGeometry(box, TEAL)).not.toBe(shell);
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
