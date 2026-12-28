/**
 * Where each bone stands against the back while a character stands and walks: what the cape (rigid
 * on the chest) has to clear. Sampled once per body from the real clips, without touching its bones.
 */
import * as THREE from 'three';
import { cityIdleClip, type BodyAsset } from './body-asset';

const SAMPLES = 8;
const cache = new WeakMap<BodyAsset, Map<boolean, THREE.Matrix4[][]>>();

/** One list per sampled frame: for each bone, the turn from the bind pose to that frame as seen from the chest. */
export function backPoses(body: BodyAsset, town: boolean): THREE.Matrix4[][] {
  let byPlace = cache.get(body);
  if (!byPlace) cache.set(body, (byPlace = new Map()));
  let frames = byPlace.get(town);
  if (!frames) byPlace.set(town, (frames = sample(body, town ? [cityIdleClip(body.sex), 'CityWalk'] : ['Idle', 'Walk'])));
  return frames;
}

function sample(body: BodyAsset, names: string[]): THREE.Matrix4[][] {
  const { bones, boneInverses } = body.body.skeleton, chest = bones.findIndex((b) => b.name === 'spine_03');
  const place = new Map(bones.map((b, i) => [b, i]));
  const rest = bones.map((b, i) => {
    const parent = place.get(b.parent as THREE.Bone), world = boneInverses[i].clone().invert();
    const local = parent === undefined ? world : boneInverses[parent].clone().multiply(world);
    const position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
    local.decompose(position, rotation, scale);
    return { parent, position, rotation, scale };
  });
  return names.flatMap((name) => {
    const clip = body.clips.find((c) => c.name === name);
    if (!clip) return [];
    const turns = clip.tracks.filter((t) => t.name.endsWith('.quaternion')).map((t) => ({ bone: bones.findIndex((b) => b.name === t.name.slice(0, -11)), track: (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant() }));
    return Array.from({ length: SAMPLES }, (_, n) => {
      const rotation = rest.map((r) => r.rotation);
      for (const { bone, track } of turns) if (bone >= 0) rotation[bone] = new THREE.Quaternion().fromArray(track.evaluate((clip.duration * n) / SAMPLES) as unknown as number[]).normalize();
      const world: THREE.Matrix4[] = [];
      const at = (i: number): THREE.Matrix4 => {
        if (world[i]) return world[i];
        const own = new THREE.Matrix4().compose(rest[i].position, rotation[i], rest[i].scale), parent = rest[i].parent;
        return (world[i] = parent === undefined ? own : at(parent).clone().multiply(own));
      };
      bones.forEach((_, i) => at(i));
      const back = world[chest].clone().multiply(boneInverses[chest]).invert();
      return world.map((w, i) => back.clone().multiply(w).multiply(boneInverses[i]));
    });
  });
}

interface Skin { count: number; joints: Uint16Array; weights: Float32Array }
const skins = new WeakMap<THREE.BufferGeometry, Skin>();
/** The bones of each vertex in plain arrays: read once, used for every frame. */
export function skinOf(geometry: THREE.BufferGeometry): Skin {
  let skin = skins.get(geometry);
  if (skin) return skin;
  const J = geometry.getAttribute('skinIndex'), W = geometry.getAttribute('skinWeight'), n = J.count * 4;
  skin = { count: J.count, joints: new Uint16Array(n), weights: new Float32Array(n) };
  for (let i = 0; i < n; i++) { skin.joints[i] = J.getComponent(i >> 2, i & 3); skin.weights[i] = W.getComponent(i >> 2, i & 3); }
  skins.set(geometry, skin);
  return skin;
}

/** `points` (bind space) moved by their bones into one of the frames of backPoses(). */
export function posed(points: Float32Array, geometry: THREE.BufferGeometry, frame: THREE.Matrix4[]): Float32Array {
  const { count, joints, weights } = skinOf(geometry), out = new Float32Array(points.length);
  for (let i = 0; i < count; i++) {
    const x = points[i * 3], y = points[i * 3 + 1], z = points[i * 3 + 2];
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const w = weights[k];
      if (!w) continue;
      const m = frame[joints[k]].elements;
      out[i * 3] += w * (m[0] * x + m[4] * y + m[8] * z + m[12]);
      out[i * 3 + 1] += w * (m[1] * x + m[5] * y + m[9] * z + m[13]);
      out[i * 3 + 2] += w * (m[2] * x + m[6] * y + m[10] * z + m[14]);
    }
  }
  return out;
}
