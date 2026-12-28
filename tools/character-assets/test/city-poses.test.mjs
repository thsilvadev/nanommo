import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { quat, vec3 } from 'gl-matrix';
import { addCityClips, lean, readSkeleton } from '../city-poses.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.resolve(here, '../../../apps/frontend/public/assets/character');
const packs = path.join(here, '../source/universal-animation-library');
const io = new NodeIO();
const library = await io.read(path.join(assets, 'animations.glb'));
const bodies = { male: await io.read(path.join(assets, 'body-male.glb')), female: await io.read(path.join(assets, 'body-female.glb')) };
// the city clips may already be in the shipped file: start from the library's own
for (const a of library.getRoot().listAnimations()) if (a.getName().startsWith('City')) a.dispose();
const pack = fs.readdirSync(packs, { withFileTypes: true }).find((e) => e.isDirectory()).name;
const source = await io.read(path.join(packs, pack, 'Unreal-Godot/UAL1_Standard.glb'));
const walk = source.getRoot().listAnimations().find((a) => a.getName() === 'Walk_Formal_Loop');
const clips = new Map(addCityClips(library, bodies, walk).map((c) => [c.name, c]));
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
