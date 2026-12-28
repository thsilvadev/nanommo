// Review page: the game's own TownCharacter, so what is seen here is what the town (and the arena) draws.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { defaultAppearance } from '@nanommo/shared';
import { CharacterAssetCache } from '../../../apps/frontend/src/app/shared/character-viewer/character-asset-cache';
import { TownCharacter, TownCharacterFactory } from '../../../apps/frontend/src/app/features/play/town-scene/town-character';

const W = 220, H = 330;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping; // as in the town and the arena
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(W, H);
document.getElementById('host')!.appendChild(renderer.domElement);
const loader = new GLTFLoader();
const cache = new CharacterAssetCache((url) => loader.loadAsync(url), '/assets/character/');
const factory = fetch('/data/appearance_catalog.json').then((r) => r.json()).then((c) => new TownCharacterFactory(cache, c));

interface Shot { background?: string; state: string; t: number; yaw: number; arena?: any; camera?: { y: number; dist: number; eyeY?: number } }
const made = new Map<string, Promise<TownCharacter>>();
(window as any).shoot = async (row: { sex: 'male' | 'female'; hand?: 'left' | 'right'; equipment: Record<string, string>; [extra: string]: unknown }, shot: Shot) => {
  const key = JSON.stringify([row, !!shot.arena, shot.state === 'sleep']);
  if (!made.has(key)) made.set(key, (async () => {
    const entry: any = { characterId: key, name: 'x', level: 1, sex: row.sex, heightCm: row.sex === 'male' ? 181 : 177, seed: 1, online: true, appearance: { ...defaultAppearance(), hair: 2 }, sleeping: shot.state === 'sleep' ? { at: -60000 } : null, wakeFrom: null, lastSeenAt: new Date(0).toISOString(), dominantHand: row.hand ?? 'right', equipment: row.equipment, ...(row['entry'] as object | undefined) };
    const c = new TownCharacter(await factory, entry, { arena: !!shot.arena });
    await c.ready; await c.gearReady();
    return c;
  })());
  const c = await made.get(key)!;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(shot.background ?? '#4a423b');
  scene.add(new THREE.HemisphereLight('#ffffff', '#554433', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 2.2); sun.position.set(2, 4, 3); scene.add(sun);
  scene.add(c.object3d);
  const yaw = (shot.yaw * Math.PI) / 180;
  if (shot.arena) { for (let i = 0; i <= 20; i++) c.drive(shot.arena, shot.t * 1000 - (20 - i) * 50, 0, 0, yaw); }
  else { for (let i = 0; i < 12; i++) c.update({ x: 0, z: 0, facing: yaw, state: shot.state } as any, i ? 40 : 0, 'full', 0); (c as any).mixer.update(shot.t); }
  for (const o of c.object3d.children) if ((o as any).isSprite) o.visible = false;
  c.object3d.updateMatrixWorld(true);
  c.object3d.traverse((o: any) => o.isSkinnedMesh && o.skeleton.update());
  const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 50), { y = 1, dist = 4.1, eyeY = y + 0.35 } = shot.camera ?? {};
  cam.position.set(0, eyeY, dist); cam.lookAt(0, y, 0);
  renderer.render(scene, cam);
  c.object3d.removeFromParent();
  return renderer.domElement.toDataURL('image/png');
};
