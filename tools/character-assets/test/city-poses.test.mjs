import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { quat, vec3 } from 'gl-matrix';
import { addCityClips, lean, readSkeleton } from '../city-poses.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.resolve(here, '../../../apps/frontend/public/assets/character');
const io = new NodeIO();
const library = await io.read(path.join(assets, 'animations.glb'));
const bodies = { male: await io.read(path.join(assets, 'body-male.glb')), female: await io.read(path.join(assets, 'body-female.glb')) };
// the city clips may already be in the shipped file: start from the library's own
for (const a of library.getRoot().listAnimations()) if (a.getName().startsWith('City')) a.dispose();
const clips = new Map(addCityClips(library, bodies).map((c) => [c.name, c]));
const skeletonOf = (name) => readSkeleton(name.endsWith('Female') ? bodies.female : bodies.male);

test('the library gains the three city clips', () => {
  assert.deepEqual([...clips.keys()].sort(), ['CityIdleFemale', 'CityIdleMale', 'CityWalk']);
  const names = library.getRoot().listAnimations().map((a) => a.getName());
  for (const name of clips.keys()) assert.ok(names.includes(name));
});

test('every clip closes its loop', () => {
  for (const { name, frames } of clips.values()) for (const [bone, q] of frames[0].local) {
    assert.ok(Math.abs(quat.dot(q, frames.at(-1).local.get(bone))) > 0.99999, `${name} ${bone}`);
  }
});

test('the head looks at the horizon and the back never hunches', () => {
  for (const clip of clips.values()) {
    const skeleton = skeletonOf(clip.name);
    const mean = (bone) => clip.frames.reduce((s, f) => s + lean(skeleton, f, bone), 0) / clip.frames.length;
    assert.ok(Math.abs(mean('Head')) < 5, `${clip.name} head ${mean('Head')}`);
    assert.ok(mean('spine_03') < 0, `${clip.name} chest ${mean('spine_03')}`);
  }
});

test('standing feet stay where they are', () => {
  for (const name of ['CityIdleMale', 'CityIdleFemale']) {
    const { frames } = clips.get(name);
    for (const side of ['l', 'r']) for (const f of frames) {
      assert.ok(vec3.distance(f.at.get(`ball_${side}`), frames[0].at.get(`ball_${side}`)) < 0.005, `${name} ${side}`);
    }
  }
});

test('women stand with one leg crossed in front of the other; men do not', () => {
  const feet = (name) => { const { at } = clips.get(name).frames[0]; return { r: at.get('foot_r'), l: at.get('foot_l') }; };
  const w = feet('CityIdleFemale'), m = feet('CityIdleMale');
  assert.ok(w.r[0] > w.l[0] && w.r[2] > w.l[2]);
  assert.ok(m.r[0] < m.l[0] - 0.2);
});

test('the walk is a stroll: one foot always on the ground, none left far behind or kicked up, hands open', () => {
  const { frames } = clips.get('CityWalk'), skeleton = skeletonOf('CityWalk');
  const y = (b) => skeleton.byName.get(b).at[1];
  for (const f of frames) {
    const low = Math.min(f.at.get('ball_l')[1], f.at.get('ball_r')[1]) - y('ball_r');
    assert.ok(Math.abs(low) < 0.012, `lowest foot ${low}`);
    for (const s of ['l', 'r']) {
      assert.ok(f.at.get(`foot_${s}`)[2] > -0.32, `behind ${f.at.get(`foot_${s}`)[2]}`);
      assert.ok(f.at.get(`foot_${s}`)[1] < 0.22, `kick ${f.at.get(`foot_${s}`)[1]}`);
      const finger = `middle_02_${s}`;
      const bent = 2 * Math.acos(Math.min(1, Math.abs(quat.dot(f.local.get(finger), skeleton.byName.get(finger).r)))) * 180 / Math.PI;
      assert.ok(bent < 45, `finger ${bent}`);
    }
  }
});
