/**
 * What tells a necromancer's servant from the monster it was: green eyes and a green rim along its outline (the actor
 * view also makes it a little smaller). Works on copies: the species' materials and textures are shared by the page.
 */
import * as THREE from 'three';
import { monsterManifestKey } from '../../../shared/monster-viewer/monster-model';
import { VFX_PALETTE } from './vfx/vfx-recipes';

export const SERVANT_SCALE = 0.85;
const GREEN = new THREE.Color(VFX_PALETTE.soul[1]);

/**
 * Where each species has its eyes: the bone (or the part, in models without bones) that carries each one and the spot
 * in its own space, read off the model in its Idle pose. A species missing here only gets the rim.
 */
export const SERVANT_EYES: Readonly<Record<string, ReadonlyArray<readonly [bone: string, x: number, y: number, z: number]>>> = {
  aramaianwarden: [['Head_0', -0.342, 1.17, -0.122], ['Head_0', 0.365, 1.18, -0.104]],
  bandit: [['Head', -0.03, 0.102, 0.105], ['Head', 0.03, 0.102, 0.105]],
  arcanewisp: [['Eye_Top_L_076', -0.089, 0.07, 0.117], ['Eye_Top_R_079', 0.097, 0.062, 0.132], ['Eye_Mid_L_077', -0.077, 0.093, 0.008], ['Eye_Mid_R_080', 0.073, 0.1, 0.004], ['Eye_Bottom_L_078', -0.062, 0.086, 0.021], ['Eye_Bottom_R_081', 0.062, 0.086, 0.021]],
  boneknight: [['Bone006_2_3', -0.352, 0.552, 0.972]],
  brokensentinel: [['headx_02', -71.2, 218, 95.8], ['headx_02', 70.7, 218, 97.4]],
  cindergolem: [['A_Bip01_Head_8', 8.32, 4.19, -1.39], ['A_Bip01_Head_8', 8.15, 4.23, 1.64]],
  direwolf: [['Head_029', -0.174, 0.649, -0.076], ['Head_029', 0.174, 0.649, -0.076]],
  duneraider: [['Head_59', -0.055, -0.245, 0.044], ['Head_59', 0.054, -0.245, 0.043]],
  fieldbat: [['GIANT_BAT__Head_06', 0.168, 0.183, -0.128], ['GIANT_BAT__Head_06', 0.168, 0.183, 0.128]],
  flamingtreant: [['Head', 0.007, 0.086, 0.081], ['Head', 0.055, 0.078, 0.076]],
  giantmantis: [['Bone_Head_019_30', -0.12, -0.151, 0.17], ['Bone_Head_019_30', -0.121, 0.149, 0.171]],
  giantmosquito: [['MosquitoHead_017', 0.017, -0.009, -0.028], ['MosquitoHead_017', 0.017, -0.007, 0.021]],
  giantspider: [['Bone001_R014_055', -0.006, 0.07, 0.052], ['Bone001_L014_046', 0.008, 0.072, 0.048]],
  gravelhorn: [['joint23_025', -0.559, 0.211, -0.75], ['joint22_024', 0.419, 0.268, -0.575]],
  kwaiouaranger: [['Head', -0.024, 0.014, 0.124], ['Head', 0.023, 0.013, 0.125]],
  mirageStalker: [['Bip01_Head_039', 8.25, -4.56, -2.7], ['Bip01_Head_039', 8.24, -4.51, 2.7]],
  moonleafarcanist: [['Head', -0.059, 0.007, 0.131], ['Head', 0.042, 0.021, 0.122]],
  mudcrawler: [['DEF-spine006_015', -0.145, 0.793, -0.096], ['DEF-spine006_015', 0.145, 0.793, -0.096]],
  mudflatcrocodile: [['Head_M_034', 0.244, 0.144, -0.148], ['Head_M_034', 0.247, 0.147, 0.145]],
  mutantbee: [['head_Jnt4_7', 143, 135, 177], ['head_Jnt4_7', 142, 126, -190]],
  needlebackstalker: [['CHIMERA_He-Goat_Head_00_93', 0.906, 0.267, 0.524], ['CHIMERA_He-Goat_Head_00_93', 0.899, 0.194, -0.523]],
  ridgebreaker: [['head_071', -0.084, -18.6, 6.84], ['head_071', -0.884, -20.1, -5.79]],
  rootboundbrute: [['cave_troll_Hub003Bone001Bone002_072', 4.39, -0.717, -0.417], ['cave_troll_Hub003Bone001Bone006_076', 4.55, -0.69, -0.86]],
  ruinsguardian: [['Head_0', -0.342, 1.17, -0.122], ['Head_0', 0.365, 1.18, -0.104]],
  sacredforestguardian: [['head_2', -0.781, 2.37, -1.16], ['head_2', 0.945, 2.36, -1.19]],
  saltfangcrab: [['GIANT_CRAB_SHELL_02', 2.18, -0.014, 0.159], ['GIANT_CRAB_SHELL_02', 2.18, -0.014, -0.159]],
  sandscorpion: [['GIANT_SCORPION_HEAD_01', 0.391, 0.047, 0.106], ['GIANT_SCORPION_HEAD_01', 0.387, 0.046, -0.106]],
  slime: [['slime_head_00', -0.139, 0.656, 0.937], ['slime_head_00', 0.614, 0.425, 1]],
  thornsprout: [['Bone018_026', 0.221, -0.695, 0.064], ['Bone023_031', -0.176, -0.704, 0.192]],
  unicorn: [['Bip01_Head_06_5', 0.105, -0.209, 0.117], ['Bip01_Head_06_5', -0.083, -0.209, 0.117]],
  venomviper: [['BN_Head_01_08', 5.89, 2.23, 1.55], ['BN_Head_01_08', 5.96, 2.27, -1.41]],
  wraith: [['Sphere_0', -0.089, -1.55, -0.018], ['Sphere001_0', -0.117, -1.55, -0.018]],};

let glow: THREE.CanvasTexture | null = null;
function eyeTexture(): THREE.CanvasTexture {
  if (glow) return glow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  light.addColorStop(0, '#e2ffc8'); light.addColorStop(0.2, '#5cf07a'); light.addColorStop(0.45, 'rgba(16,190,64,0.9)'); light.addColorStop(1, 'rgba(8,120,40,0)');
  g.fillStyle = light; g.fillRect(0, 0, 64, 64);
  glow = new THREE.CanvasTexture(c); glow.colorSpace = THREE.SRGBColorSpace;
  return glow;
}

/** `flat`: what a model of flat faces gets all over, as its outline has no curve to follow. */
const RIM = (normal: string, view: string, flat = 0) => `outgoingLight = mix(outgoingLight, uServantRim * 1.4, max(${flat.toFixed(2)}, 0.95 * pow(1.0 - clamp(abs(dot(normalize(${normal}), normalize(${view}))), 0.0, 1.0), 1.8)));\n#include <opaque_fragment>`;
/** The rim, over whatever the material already draws. */
function rimmed(material: THREE.Material): THREE.Material {
  const copy = material.clone();
  const previous = material.onBeforeCompile, key = material.customProgramCacheKey.call(material);
  copy.onBeforeCompile = (shader, renderer) => {
    previous.call(copy, shader, renderer);
    shader.uniforms['uServantRim'] = { value: GREEN };
    // Unlit materials know neither the normal nor the view.
    const lit = shader.fragmentShader.includes('vViewPosition');
    if (!lit) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vServantNormal;\nvarying vec3 vServantView;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_SKINNING\nvServantNormal = transformedNormal;\n#else\nvServantNormal = normalMatrix * normal;\n#endif\nvServantView = -mvPosition.xyz;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uServantRim;${lit ? '' : '\nvarying vec3 vServantNormal;\nvarying vec3 vServantView;'}`)
      .replace('#include <opaque_fragment>', lit ? RIM('normal', 'vViewPosition', (copy as THREE.MeshStandardMaterial).flatShading ? 0.6 : 0) : RIM('vServantNormal', 'vServantView'));
  };
  copy.customProgramCacheKey = () => `${key}|servant`;
  return copy;
}

export interface ServantLook { /** Its eyes go out when it falls. */ eyes(lit: boolean): void; dispose(): void }

/** Gives `body` (posed, not on screen yet) the look of a servant. */
export function servantLook(body: THREE.Object3D, monsterId: string): ServantLook {
  const copies = new Map<THREE.Material, THREE.Material>();
  const own = (m: THREE.Material) => copies.get(m) ?? copies.set(m, rimmed(m)).get(m)!;
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    // Unlit models come without normals; nothing else on them reads these.
    if (!mesh.geometry.attributes['normal']) mesh.geometry.computeVertexNormals();
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
  });
  body.updateWorldMatrix(true, true);
  const eyes = (SERVANT_EYES[monsterManifestKey(monsterId)] ?? []).flatMap(([name, x, y, z]) => {
    const bone = body.getObjectByName(name);
    return bone ? [{ bone, at: new THREE.Vector3(x, y, z) }] : [];
  });
  const material = new THREE.SpriteMaterial({ map: eyeTexture(), transparent: true, depthWrite: false, fog: false });
  // Not additive: over a white face that would be white. As big as they are far apart, never too small to be seen nor bigger than an eye could be.
  const seen = eyes.map(({ bone, at }) => bone.localToWorld(at.clone()));
  const size = THREE.MathUtils.clamp(seen.length > 1 ? seen[0].distanceTo(seen[1]) * 1.1 : 0, 0.13, 0.24);
  const sprites = eyes.map(({ bone, at }) => {
    const sprite = new THREE.Sprite(material);
    sprite.name = 'servant-eye';
    sprite.position.copy(at);
    // In metres, whatever the scale of the rig.
    sprite.scale.setScalar(size / bone.getWorldScale(new THREE.Vector3()).x);
    sprite.renderOrder = 5;
    sprite.raycast = () => undefined;
    bone.add(sprite);
    return sprite;
  });
  return {
    eyes: (lit) => { for (const s of sprites) s.visible = lit; },
    dispose: () => { for (const s of sprites) s.removeFromParent(); material.dispose(); for (const m of copies.values()) m.dispose(); },
  };
}
