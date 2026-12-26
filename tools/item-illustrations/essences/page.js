/** Browser side of build-essences.mjs: renders monster faces from the game's GLBs and paints them inside a coloured drop. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CharacterRig } from '../../../apps/frontend/src/app/shared/character-viewer/character-rig';
import { CharacterAssetCache } from '../../../apps/frontend/src/app/shared/character-viewer/character-asset-cache';
import { loadAppearanceCatalog } from '../../../apps/frontend/src/app/shared/character-viewer/appearance-catalog';

const FACE = 640;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(FACE, FACE);
renderer.setClearColor(0, 0);
const loader = new GLTFLoader();
const load = (url) => new Promise((ok, fail) => loader.load(url, ok, undefined, fail));
let sharedClips;

/** A monster drawn as a regular character in gear (the Bandit): the portrait rig's face framing. */
async function renderCharacterFace(character) {
  const host = document.createElement('div');
  host.style.cssText = `width:${FACE}px;height:${FACE}px`;
  document.body.appendChild(host);
  const rig = await CharacterRig.create(host, {
    assetBase: '/assets/character/', catalog: () => loadAppearanceCatalog('/data/appearance_catalog.json'), load,
    cache: CharacterAssetCache.shared('/assets/character/', load), onContextLost: () => undefined,
  });
  const { head, body, cape } = character.equipment;
  await rig.apply({
    sex: character.sex, heightCm: character.heightCm, appearance: character.appearance, hands: { right: null, left: null },
    dominantHand: 'right', interactive: false, framing: 'face', equipment: { head, body, cape }, refinement: null,
  });
  const url = rig.snapshot(FACE);
  rig.dispose();
  host.remove();
  return url;
}

/** Transparent square render of one monster in its Idle pose; `view` picks the angle and the part of the body. */
window.renderFace = async ({ file, rig, character, view }) => {
  if (rig === 'char') return renderCharacterFace(character);
  const gltf = await load(`/assets/monsters/${file}`);
  if (rig === 'character') sharedClips ??= (await load('/assets/character/animations.glb')).animations;
  const clips = rig === 'character' ? sharedClips : gltf.animations;
  const model = gltf.scene, clip = clips.find((c) => c.name === 'Idle');
  if (clip) {
    const mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(clip).play();
    mixer.update(clip.duration * (view.at ?? 0.3));
  }
  model.updateMatrixWorld(true);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#6a5a4a', 2.6));
  const sun = new THREE.DirectionalLight('#ffffff', 2.4);
  sun.position.set(-3, 5, 6);
  scene.add(sun, model);
  const box = new THREE.Box3().setFromObject(model, true);
  const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  // `x`, `y`: where to look, as fractions of the body's box (z: 0 back, 1 front); `span`: how much of its height fits.
  const target = new THREE.Vector3(box.min.x + size.x * (view.x ?? 0.5), box.min.y + size.y * (view.y ?? 0.5), view.z === undefined ? centre.z : box.min.z + size.z * view.z);
  const span = Math.max(size.x, size.y, size.z) * (view.span ?? 1.1);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.01, 200);
  const dist = span / (2 * Math.tan((12 * Math.PI) / 180));
  const yaw = ((view.yaw ?? -25) * Math.PI) / 180, pitch = ((view.pitch ?? 8) * Math.PI) / 180;
  camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  // `pan`: then slide the picture right / up, in fractions of the body's largest side.
  const [right, up] = view.pan ?? [0, 0], body = Math.max(size.x, size.y, size.z);
  camera.translateX(right * body);
  camera.translateY(up * body);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/png');
};
const image = (url) => new Promise((ok, fail) => { const img = new Image(); img.onload = () => ok(img); img.onerror = fail; img.src = url; });
const canvas = (size) => Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d', { willReadFrequently: true });

/** The drop in a 128 box: a point at the top, a round belly. */
function dropPath(c) {
  c.beginPath();
  c.moveTo(66, 5);
  c.bezierCurveTo(72, 24, 114, 42, 114, 78);
  c.bezierCurveTo(114, 104, 92, 121, 64, 121);
  c.bezierCurveTo(36, 121, 14, 104, 14, 78);
  c.bezierCurveTo(14, 42, 58, 30, 66, 5);
  c.closePath();
}

/** One moment (t: 0..1 of the loop) of the essence: glow, liquid, face, glass. The drop breathes and a light runs over it. */
function paint(c, face, bright, [light, main, deep], t, moving) {
  const breath = moving ? Math.sin(t * 2 * Math.PI) : 0;
  c.clearRect(0, 0, 128, 128);
  c.save();
  const glow = c.createRadialGradient(64, 72, 34, 64, 72, 63);
  glow.addColorStop(0, main); glow.addColorStop(1, main + '00');
  c.globalAlpha = 0.5 + 0.3 * breath;
  c.fillStyle = glow;
  c.fillRect(0, 0, 128, 128);
  c.globalAlpha = 1;
  c.translate(64, 121); c.scale(0.965 - 0.02 * breath, 0.965 + 0.03 * breath); c.translate(-64, -121);
  dropPath(c);
  c.save();
  c.clip();
  const liquid = c.createRadialGradient(64, 70, 6, 64, 76, 66);
  liquid.addColorStop(0, light); liquid.addColorStop(0.55, main); liquid.addColorStop(1, deep);
  c.fillStyle = liquid;
  c.fillRect(0, 0, 128, 128);
  // The face floats in the liquid: a light rim apart from it, then its lower part sinks into the colour.
  c.shadowColor = light; c.shadowBlur = 5;
  c.filter = `brightness(${bright}) contrast(1.08)`;
  c.drawImage(face, 16, 28, 96, 96);
  c.filter = 'none'; c.shadowBlur = 0; c.shadowColor = 'transparent';
  const sink = c.createLinearGradient(0, 78, 0, 122);
  sink.addColorStop(0, main + '00'); sink.addColorStop(1, deep + 'e6');
  c.fillStyle = sink;
  c.fillRect(0, 0, 128, 128);
  const edge = c.createRadialGradient(64, 76, 36, 64, 76, 56);
  edge.addColorStop(0, main + '00'); edge.addColorStop(1, deep + 'cc');
  c.fillStyle = edge;
  c.fillRect(0, 40, 128, 88);
  if (moving) {
    const x = -50 + 260 * t;
    const gleam = c.createLinearGradient(x - 16, 0, x + 16, 14);
    gleam.addColorStop(0, '#ffffff00'); gleam.addColorStop(0.5, '#ffffff8c'); gleam.addColorStop(1, '#ffffff00');
    c.fillStyle = gleam;
    c.fillRect(0, 0, 128, 128);
  }
  c.restore();
  // Glass: a dark outline that reads on any slot, a bright inner one and a highlight on the shoulder.
  dropPath(c);
  c.lineWidth = 7.5; c.strokeStyle = '#120c14'; c.stroke();
  c.lineWidth = 3.5; c.strokeStyle = light; c.stroke();
  c.fillStyle = '#ffffffc0';
  c.beginPath(); c.ellipse(37, 58, 4.5, 11, 0.62, 0, 2 * Math.PI); c.fill();
  c.restore();
}

/** RGBA frames (base64) of the loop, plus the still picture, `size` px square. */
window.paintEssence = async ({ face, bright = 1, drop, frames, size }) => {
  const picture = await image(face), big = canvas(256), small = canvas(size);
  big.scale(2, 2);
  const shot = (t, moving) => {
    paint(big, picture, bright, drop, t, moving);
    small.clearRect(0, 0, size, size);
    small.imageSmoothingQuality = 'high';
    small.drawImage(big.canvas, 0, 0, size, size);
    const { data } = small.getImageData(0, 0, size, size);
    let text = '';
    for (let i = 0; i < data.length; i += 8192) text += String.fromCharCode(...data.subarray(i, i + 8192));
    return btoa(text);
  };
  return { still: shot(0, false), frames: Array.from({ length: frames }, (_, i) => shot(i / frames, true)) };
};
window.ready = true;
