import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CharacterAssetCache } from './character-asset-cache';
import type { BodyAsset } from './body-asset';
import type { LoadedGear } from './gear-manifest';
import { ESSENCE_GLOW_COLORS, auraGeometry, auraMaterial } from './gear-aura';
import { addAura, auraMesh, gearMesh, mergedAuraGeometry, mergedGearGeometry, planGear } from './gear-merge';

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
    addAura(item, 0);
    expect(item.getObjectByName('GearAura')).toBeUndefined();
  });

  it('gives a gold tier 3 piece both the gold shimmer and a blue aura', () => {
    const p = plan({ body: 3 }, { body: 12 });
    const mesh = gearMesh(mergedGearGeometry(gear, 'male', body, p, { includeWeapons: true })!, gear, body.body.skeleton, body.body.bindMatrix);
    const used = (m: THREE.Mesh) => m.geometry.groups.map((g) => (m.material as THREE.Material[])[g.materialIndex!].name);
    expect(used(mesh)).toContain('GearGlintGold');
    const aura = auraMesh(mergedAuraGeometry(gear, 'male', body, p, { includeWeapons: true })!, body.body.skeleton, body.body.bindMatrix);
    expect(colours(aura.geometry)).toEqual([ESSENCE_GLOW_COLORS[3]]);
    const blue = aura.material as THREE.MeshBasicMaterial;
    expect(blue.side).toBe(THREE.BackSide);
    expect(blue.premultipliedAlpha).toBeTrue();
    expect(blue.depthWrite).toBeFalse();
    expect(blue.toneMapped).withContext('the film curve washes the colour out').toBeFalse();
  });

  it('covers only the lit pieces, one colour each, all in one draw', () => {
    const count = (g: THREE.BufferGeometry) => g.getIndex()!.count;
    const all = mergedAuraGeometry(gear, 'male', body, plan({ body: 3, mainHand: 2 }), { includeWeapons: true })!;
    const bow = mergedAuraGeometry(gear, 'male', body, plan({ mainHand: 2 }), { includeWeapons: true })!;
    const suit = mergedAuraGeometry(gear, 'male', body, plan({ body: 3 }), { includeWeapons: true })!;
    expect(count(all)).toBe(count(bow) + count(suit));
    expect(colours(all)).toEqual([ESSENCE_GLOW_COLORS[2], ESSENCE_GLOW_COLORS[3]].sort());
    expect(all.groups.length).toBe(0);
    expect(auraMesh(all, body.body.skeleton, body.body.bindMatrix).material).toBe(auraMaterial());
    expect(mergedAuraGeometry(gear, 'male', body, plan({ mainHand: 2 }), { includeWeapons: false })).toBeNull();
  });

  it('follows the skeleton of the body that wears it', () => {
    const aura = auraMesh(mergedAuraGeometry(gear, 'male', body, plan({ body: 3 }), { includeWeapons: false })!, body.body.skeleton, body.body.bindMatrix);
    expect(aura.skeleton).toBe(body.body.skeleton);
    expect(aura.geometry.getAttribute('skinIndex')).toBeDefined();
    expect(aura.geometry.getAttribute('skinWeight')).toBeDefined();
  });

  it('glows around every item held as its own object, whatever its buffers look like', () => {
    for (const [id, visual] of Object.entries(gear.manifest.items)) {
      if (!/Hand$/.test(gear.manifest.visuals[visual].slot) || !gear.rigid.has(visual)) continue;
      const item = gear.rigid.get(visual)!.clone(true);
      expect(() => addAura(item, 3)).withContext(id).not.toThrow();
      expect(item.getObjectByName('GearAura')).withContext(id).toBeDefined();
    }
  });

  it('joins the normals of a hard edge, and shares the shell between uses', () => {
    const box = new THREE.BoxGeometry();
    const shell = auraGeometry(box, 3);
    expect(auraGeometry(box, 3)).toBe(shell);
    expect(auraGeometry(box, 4)).not.toBe(shell);
    expect(shell.getAttribute('position').count).toBe(16); // its 24 corners are 8 places, once in the rim and once in the wide halo
    expect([...shell.getAttribute('auraHalo').array].filter((v) => v === 1).length).toBe(8);
    const at = new Map<string, string>();
    const p = shell.getAttribute('position'), n = shell.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const place = [p.getX(i), p.getY(i), p.getZ(i)].join(), normal = [n.getX(i), n.getY(i), n.getZ(i)].map((v) => v.toFixed(3)).join();
      expect(at.get(place) ?? normal).toBe(normal);
      at.set(place, normal);
    }
  });
});
