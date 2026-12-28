/**
 * Town animations made for our skeleton (no third-party source): CityIdleMale, CityIdleFemale and
 * CityWalk. Players stand tall in towns, showing their gear.
 *
 * A pose is written in model space (metres, facing +z, the character's right at -x) as changes from
 * the bind pose (a T-pose): spine and head as turns, arms as directions, legs by the spot each foot
 * stands on (two-bone IK), so the feet never slide while the body breathes.
 */
import { mat3, mat4, quat, vec3 } from 'gl-matrix';

export const CITY_IDLE_SECONDS = 4;
const KEYS_PER_SECOND = 10;
const RAD = Math.PI / 180;
const FINGER = /^(thumb|index|middle|ring|pinky)_/;

/** Bones of a body (parents first) with their bind-pose transforms, read from its glTF document. */
export function readSkeleton(document) {
  const joints = new Set(document.getRoot().listSkins()[0].listJoints());
  const bones = [];
  const visit = (node, parent) => {
    const isBone = joints.has(node);
    const world = node.getWorldMatrix();
    const own = isBone ? { name: node.getName(), parent, t: node.getTranslation(), r: node.getRotation(), world: mat4.getRotation(quat.create(), world), at: mat4.getTranslation(vec3.create(), world) } : parent;
    if (isBone) {
      own.base = parent ? null : { r: quat.multiply(quat.create(), own.world, quat.invert(quat.create(), own.r)), at: (node.getParentNode()?.getWorldTranslation?.() ?? [0, 0, 0]) };
      bones.push(own);
    }
    for (const child of node.listChildren()) visit(child, own);
  };
  for (const node of document.getRoot().listScenes()[0].listChildren()) visit(node, null);
  return { bones, byName: new Map(bones.map((b) => [b.name, b])) };
}

/** Turn in model space: pitch > 0 leans forward, yaw > 0 turns to the character's left, roll > 0 leans to its right. */
export function turn({ pitch = 0, yaw = 0, roll = 0 } = {}) {
  const q = quat.create();
  quat.rotateY(q, q, yaw * RAD);
  quat.rotateX(q, q, pitch * RAD);
  quat.rotateZ(q, q, roll * RAD);
  return q;
}

/** The rotation that takes direction `from` to `to`, and `fromFront` as near as possible to `toFront`. */
function aim(from, fromFront, to, toFront) {
  const frame = (d, f) => {
    const y = vec3.normalize(vec3.create(), d);
    const z = vec3.scaleAndAdd(vec3.create(), f, y, -vec3.dot(f, y));
    vec3.normalize(z, z);
    const x = vec3.cross(vec3.create(), y, z);
    return mat3.fromValues(...x, ...y, ...z);
  };
  const a = frame(from, fromFront), b = frame(to, toFront);
  const m = mat3.multiply(mat3.create(), b, mat3.transpose(mat3.create(), a));
  return quat.normalize(quat.create(), quat.fromMat3(quat.create(), m));
}

/**
 * Local rotations (and the pelvis translation) of every bone for one pose.
 * `fist`: local finger rotations of the closed hand (from the library's Idle).
 */
export function solvePose(skeleton, pose, fist) {
  const { bones, byName } = skeleton;
  const world = new Map(), at = new Map(), local = new Map();
  const legs = {};
  let pelvisLocal = null;
  for (const bone of bones) {
    const parentWorld = bone.parent ? world.get(bone.parent.name) : bone.base.r;
    const parentAt = bone.parent ? at.get(bone.parent.name) : bone.base.at;
    const position = vec3.add(vec3.create(), parentAt, vec3.transformQuat(vec3.create(), bone.t, parentWorld));
    const side = /_r$/.test(bone.name) ? 'r' : /_l$/.test(bone.name) ? 'l' : null;
    const s = side === 'r' ? -1 : 1;
    const bindDir = (child) => vec3.subtract(vec3.create(), byName.get(child).at, bone.at);
    let delta = null;
    if (bone.name === 'pelvis') {
      vec3.add(position, bone.at, pose.pelvis.move);
      pelvisLocal = vec3.transformQuat(vec3.create(), vec3.subtract(vec3.create(), position, parentAt), quat.invert(quat.create(), parentWorld));
      delta = turn(pose.pelvis);
    } else if (pose.turns[bone.name]) delta = turn(pose.turns[bone.name]);
    else if (side && bone.name === `upperarm_${side}`) delta = aim(bindDir(`lowerarm_${side}`), [0, 0, 1], pose.arms[side].upper, pose.arms[side].upperFront);
    else if (side && bone.name === `lowerarm_${side}`) delta = aim(bindDir(`hand_${side}`), [0, 0, 1], pose.arms[side].lower, pose.arms[side].lowerFront);
    else if (side && bone.name === `hand_${side}`) delta = aim([s, 0, 0], [0, 0, 1], pose.arms[side].hand, pose.arms[side].handFront);
    else if (side && bone.name === `thigh_${side}`) {
      const foot = pose.feet[side];
      const upper = vec3.length(bindDir(`calf_${side}`)), lower = vec3.distance(byName.get(`calf_${side}`).at, byName.get(`foot_${side}`).at);
      const reach = vec3.subtract(vec3.create(), foot.at, position);
      const d = Math.min(vec3.length(reach), (upper + lower) * 0.9995);
      vec3.normalize(reach, reach);
      const knee = vec3.fromValues(...foot.knee);
      vec3.scaleAndAdd(knee, knee, reach, -vec3.dot(knee, reach));
      vec3.normalize(knee, knee);
      const cos = (upper * upper + d * d - lower * lower) / (2 * upper * d);
      const thigh = vec3.scale(vec3.create(), reach, cos);
      vec3.scaleAndAdd(thigh, thigh, knee, Math.sqrt(Math.max(0, 1 - cos * cos)));
      const kneeAt = vec3.scaleAndAdd(vec3.create(), position, thigh, upper);
      legs[side] = { calf: vec3.subtract(vec3.create(), vec3.scaleAndAdd(vec3.create(), position, reach, d), kneeAt), front: knee };
      delta = aim(bindDir(`calf_${side}`), [0, 0, 1], thigh, knee);
    } else if (side && bone.name === `calf_${side}`) delta = aim(bindDir(`foot_${side}`), [0, 0, 1], legs[side].calf, legs[side].front);
    else if (side && bone.name === `foot_${side}`) delta = turn(pose.feet[side]);
    else if (side && bone.name === `ball_${side}`) delta = turn({ yaw: pose.feet[side].yaw });

    let rotation;
    if (delta) rotation = quat.multiply(quat.create(), delta, bone.world);
    else {
      const own = quat.clone(bone.r);
      if (FINGER.test(bone.name) && fist.has(bone.name)) quat.slerp(own, own, fist.get(bone.name), pose.arms[side].curl * (/^index/.test(bone.name) ? 0.8 : /^thumb/.test(bone.name) ? 0.7 : 1));
      rotation = quat.multiply(quat.create(), parentWorld, own);
    }
    world.set(bone.name, rotation);
    at.set(bone.name, position);
    local.set(bone.name, quat.normalize(quat.create(), quat.multiply(quat.create(), quat.invert(quat.create(), parentWorld), rotation)));
  }
  return { local, pelvis: pelvisLocal, at, world };
}

/** A direction from down (0) outwards by `out` and forwards by `front` degrees, for the arm on side `s` (-1 right, 1 left). */
const hang = (s, out, front) => {
  const o = Math.tan(out * RAD), f = Math.tan(front * RAD);
  return vec3.normalize(vec3.create(), [s * o, -1, f]);
};
/** Which way the front of an arm faces when it is rolled `inwards` degrees towards the body. */
const rolled = (s, inwards) => [-s * Math.sin(inwards * RAD), 0, Math.cos(inwards * RAD)];
const arm = (s, { out, front, elbow, roll, wrist = 0, wristOut = 0, curl }) => ({
  upper: hang(s, out, front), upperFront: rolled(s, roll),
  lower: hang(s, out - elbow * Math.sin(roll * RAD), front + elbow * Math.cos(roll * RAD)), lowerFront: rolled(s, roll),
  hand: hang(s, out - elbow * Math.sin(roll * RAD) + wristOut, front + elbow * Math.cos(roll * RAD) + wrist), handFront: rolled(s, roll), curl,
});

/** Men: feet at shoulder width, chest up, shoulders back, eyes on the horizon. */
function malePose(skeleton, breath) {
  const ankle = skeleton.byName.get('foot_r').at[1];
  const b = breath;
  const side = (s) => arm(s, { out: 13 + b * 0.5, front: -4, elbow: 17, roll: 24, wrist: -4, curl: 0.5 });
  return {
    pelvis: { move: [0, -0.012 + b * 0.0015, 0.012], pitch: -2 },
    turns: {
      spine_01: { pitch: -1 }, spine_02: { pitch: -2 - b * 0.3 }, spine_03: { pitch: -4 - b * 0.9 },
      clavicle_r: { roll: 2 - b * 0.8, yaw: -7 }, clavicle_l: { roll: -2 + b * 0.8, yaw: 7 },
      neck_01: { pitch: -1 }, Head: { pitch: -1 + b * 0.3 },
    },
    arms: { r: side(-1), l: side(1) },
    feet: {
      r: { at: [-0.125, ankle, -0.1], knee: [-0.25, 0, 1], yaw: -20 },
      l: { at: [0.13, ankle, -0.035], knee: [0.2, 0, 1], yaw: 12 },
    },
  };
}

/** Women: weight on the left leg, the right one crossed in front, hip to the side, chest open (Lineage 2). */
function femalePose(skeleton, breath) {
  const ankle = skeleton.byName.get('foot_r').at[1];
  const b = breath;
  return {
    pelvis: { move: [0.032, -0.014 + b * 0.0015, 0.012], pitch: 3, roll: 4.5, yaw: 6 },
    turns: {
      spine_01: { pitch: -1, roll: 1.5, yaw: 4 }, spine_02: { pitch: -5 - b * 0.3, roll: -1.5, yaw: 2 }, spine_03: { pitch: -7 - b * 0.9, roll: -3 },
      clavicle_r: { roll: -b * 0.8, yaw: -8 }, clavicle_l: { roll: -4 + b * 0.8, yaw: 8 },
      neck_01: { pitch: -2, roll: 0 }, Head: { pitch: -2 + b * 0.3, roll: 2.5, yaw: -3 },
    },
    arms: {
      r: arm(-1, { out: 13 + b * 0.5, front: -8, elbow: 20, roll: 28, wrist: 4, wristOut: 14, curl: 0.3 }),
      l: arm(1, { out: 13 + b * 0.5, front: -8, elbow: 20, roll: 28, wrist: 4, wristOut: 14, curl: 0.3 }),
    },
    feet: {
      r: { at: [0.085, ankle, 0.075], knee: [0.12, 0, 1], yaw: -8 },
      l: { at: [0.03, ankle, -0.1], knee: [0.12, 0, 1], yaw: 24 },
    },
  };
}

function idleClip(name, skeleton, poseAt, fist) {
  const count = CITY_IDLE_SECONDS * KEYS_PER_SECOND;
  const times = Array.from({ length: count + 1 }, (_, i) => i / KEYS_PER_SECOND);
  // the last key repeats the first, so the loop closes exactly
  const frames = times.map((_, i) => solvePose(skeleton, poseAt(skeleton, Math.sin((2 * Math.PI * (i % count)) / count)), fist));
  return { name, times, frames };
}

export function cityIdleClips(skeletons, fist) {
  return [idleClip('CityIdleMale', skeletons.male, malePose, fist), idleClip('CityIdleFemale', skeletons.female, femalePose, fist)];
}

/** Adds a solved clip to the animation library; `pelvisScale`: library pelvis height / this body's (the viewer scales it back). */
export function addClip(document, clip, pelvisScale) {
  const buffer = document.getRoot().listBuffers()[0];
  const nodes = new Map(document.getRoot().listNodes().map((n) => [n.getName(), n]));
  const animation = document.createAnimation(clip.name);
  const input = document.createAccessor().setType('SCALAR').setArray(new Float32Array(clip.times)).setBuffer(buffer);
  const channel = (bone, path, type, values) => {
    const node = nodes.get(bone);
    if (!node) return;
    const output = document.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer);
    const sampler = document.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
    animation.addSampler(sampler).addChannel(document.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  for (const bone of clip.frames[0].local.keys()) {
    let last = null;
    channel(bone, 'rotation', 'VEC4', clip.frames.flatMap(({ local }) => {
      const q = quat.clone(local.get(bone));
      if (last && quat.dot(last, q) < 0) quat.scale(q, q, -1);
      last = q;
      return [...q];
    }));
  }
  channel('pelvis', 'translation', 'VEC3', clip.frames.flatMap(({ pelvis }) => [...pelvis].map((v) => v * pelvisScale)));
  return animation;
}

/** The library's closed hand: finger rotations on the first key of its Idle. */
export function readFist(document) {
  const idle = document.getRoot().listAnimations().find((a) => a.getName() === 'Idle');
  const fist = new Map();
  for (const channel of idle.listChannels()) {
    const bone = channel.getTargetNode().getName();
    if (channel.getTargetPath() === 'rotation' && FINGER.test(bone)) fist.set(bone, channel.getSampler().getOutput().getElement(0, quat.create()));
  }
  return fist;
}

/** How far a bone leans forward (degrees) from the bind pose. */
export function lean(skeleton, frame, name) {
  const d = quat.multiply(quat.create(), frame.world.get(name), quat.invert(quat.create(), skeleton.byName.get(name).world));
  return Math.asin(Math.max(-1, Math.min(1, -vec3.transformQuat(vec3.create(), [0, 0, 1], d)[1]))) / RAD;
}

/** Forward lean of each bone, averaged over the walk: a straight back and the eyes ahead. */
const WALK_LEAN = { pelvis: -1, spine_01: 0, spine_02: -2, spine_03: -4, neck_01: 3, Head: -1 };

/** The library's walk `source` with the back and head raised; legs, and the swing of the arms, stay as authored. */
export function cityWalkClip(source, skeleton) {
  const channels = source.listChannels().filter((c) => c.getTargetPath() === 'rotation' || (c.getTargetPath() === 'translation' && c.getTargetNode().getName() === 'pelvis'));
  const duration = Math.max(...channels.map((c) => c.getSampler().getInput().getMax([])[0]));
  const count = Math.round(duration * 30);
  const times = Array.from({ length: count + 1 }, (_, i) => (i / count) * duration);
  const sample = (channel, time) => {
    const input = channel.getSampler().getInput().getArray(), output = channel.getSampler().getOutput();
    let i = 0;
    while (i < input.length - 2 && input[i + 1] < time) i++;
    if (input.length === 1) return output.getElement(0, []);
    const f = Math.max(0, Math.min(1, (time - input[i]) / (input[i + 1] - input[i])));
    const a = output.getElement(i, []), b = output.getElement(i + 1, []);
    return a.length === 4 ? quat.slerp(quat.create(), a, b, f) : vec3.lerp(vec3.create(), a, b, f);
  };
  const authored = times.map((time) => {
    const own = new Map(); let pelvis = null;
    for (const c of channels) {
      if (c.getTargetPath() === 'translation') pelvis = sample(c, time); else own.set(c.getTargetNode().getName(), sample(c, time));
    }
    return { own, pelvis };
  });
  const forward = (raise) => authored.map(({ own, pelvis }) => {
    const local = new Map(), world = new Map();
    for (const bone of skeleton.bones) {
      const parent = bone.parent ? world.get(bone.parent.name) : { now: bone.base.r, was: bone.base.r };
      const was = quat.multiply(quat.create(), parent.was, own.get(bone.name) ?? bone.r);
      let now;
      if (raise && bone.name in WALK_LEAN) now = quat.multiply(quat.create(), turn({ pitch: raise[bone.name] }), was);
      // hips and legs, and the hang of the arms, keep the authored direction
      else if (raise && /^(thigh|upperarm)_/.test(bone.name)) now = was;
      else now = quat.multiply(quat.create(), parent.now, own.get(bone.name) ?? bone.r);
      world.set(bone.name, { now, was });
      local.set(bone.name, quat.normalize(quat.create(), quat.multiply(quat.create(), quat.invert(quat.create(), parent.now), now)));
    }
    return { local, pelvis, world: new Map([...world].map(([k, v]) => [k, v.now])) };
  });
  const plain = forward(null);
  const raise = Object.fromEntries(Object.entries(WALK_LEAN).map(([bone, target]) => [bone, target - plain.reduce((sum, f) => sum + lean(skeleton, f, bone), 0) / plain.length]));
  const frames = forward(raise);
  frames[count] = frames[0];
  return { name: 'CityWalk', times, frames };
}

/** Adds every city clip to the animation library `document`; `bodies`: the two body documents, `walk`: the library's Walk_Formal_Loop. */
export function addCityClips(document, bodies, walk) {
  const skeletons = { male: readSkeleton(bodies.male), female: readSkeleton(bodies.female) };
  const fist = readFist(document);
  const rest = vec3.length(document.getRoot().listNodes().find((n) => n.getName() === 'pelvis').getTranslation());
  const clips = cityIdleClips(skeletons, fist);
  for (const clip of clips) {
    const body = clip.name.endsWith('Female') ? skeletons.female : skeletons.male;
    addClip(document, clip, rest / vec3.length(body.byName.get('pelvis').t));
  }
  // The walk keeps the library's own pelvis heights, and serves both bodies (same bone axes).
  const stroll = cityWalkClip(walk, skeletons.male);
  addClip(document, stroll, 1);
  return [...clips, stroll];
}
