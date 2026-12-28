import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AnimationState } from '../character-animation/animation-state';
import { applyAnimationState } from '../character-animation/apply-animation-state';
import type { BodyAsset } from './body-asset';
import { CharacterAssetCache } from './character-asset-cache';
import { holdRune, poseRuneArm, RuneState, runeHoldWeight } from './rune-hover';

describe('floating rune', () => {
  const CAST: AnimationState = { base: 'CombatIdle', cast: { startedAtMs: 0, endsAtMs: 5000 } };
  let cache: CharacterAssetCache;
  beforeAll(() => { const loader = new GLTFLoader(); cache = CharacterAssetCache.shared('/assets/character/', (url) => loader.loadAsync(url)); });

  /** Drives a body holding a rune; returns the palm's direction, and the rune over the palm. */
  async function stage(side: 'right' | 'left') {
    const body: BodyAsset = await cache.body(side === 'right' ? 'male' : 'female'), item = new THREE.Object3D(), state = new RuneState();
    const hand = body.bones.get(side === 'right' ? 'hand_r' : 'hand_l')!;
    hand.add(item);
    const rune = holdRune(body, side, item);
    let last: number | null = null;
    const at = (animation: AnimationState, nowMs: number) => {
      state.restore();
      applyAnimationState(body, animation, nowMs);
      poseRuneArm(state, body.bones, body.root, rune, runeHoldWeight(animation), nowMs, last === null ? 0 : nowMs - last);
      last = nowMs;
      body.root.updateMatrixWorld(true);
      const turn = hand.getWorldQuaternion(new THREE.Quaternion());
      const palm = rune.fist.palm.clone().applyQuaternion(turn), centre = rune.fist.centre.clone().applyMatrix4(hand.matrixWorld);
      const wrist = new THREE.Vector3().setFromMatrixPosition(hand.matrixWorld), shoulder = new THREE.Vector3().setFromMatrixPosition(body.bones.get(side === 'right' ? 'upperarm_r' : 'upperarm_l')!.matrixWorld);
      return { palm, over: item.getWorldPosition(new THREE.Vector3()).sub(centre), wrist, shoulder };
    };
    return { at, state, body };
  }

  for (const side of ['right', 'left'] as const) it(`${side} hand: held out in front, palm up, the rune over it without touching`, async () => {
    const { at } = await stage(side);
    for (const [i, base] of (['Idle', 'Walk', 'CombatIdle'] as const).entries()) for (let k = 0; k < 6; k++) {
      const { palm, over, wrist, shoulder } = at({ base }, i * 10_000 + k * 400);
      expect(palm.angleTo(new THREE.Vector3(0, 1, 0)) * 180 / Math.PI).toBeLessThan(15);
      expect(over.y).toBeGreaterThan(0.035);
      expect(over.y).toBeLessThan(0.085);
      expect(Math.hypot(over.x, over.z)).toBeLessThan(0.06);
      expect(wrist.z - shoulder.z).toBeGreaterThan(0.25);
    }
  });

  it('bobs slowly', async () => {
    const { at } = await stage('left');
    const heights = Array.from({ length: 27 }, (_, i) => at({ base: 'Idle' }, i * 100).over.y);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.015);
  });

  it('gives the arm back for whatever needs it, and keeps it out for the other hand\'s swing', () => {
    const shot = (clip: NonNullable<AnimationState['oneShot']>['clip']): AnimationState => ({ base: 'CombatIdle', oneShot: { clip, startedAtMs: 0, speed: 1 } });
    for (const state of [CAST, shot('Dead'), shot('Gather'), shot('Stun'), shot('Kneel'), { base: 'Dance' }, { ...shot('Attack'), offHandStrike: { startedAtMs: 0, speed: 1 } }] as AnimationState[]) expect(runeHoldWeight(state)).toBe(0);
    for (const state of [shot('Attack'), { base: 'Idle' }, { base: 'Walk' }, { base: 'CombatIdle' }, { base: 'CombatIdle', hit: { clip: 'Damage', startedAtMs: 0 } }] as AnimationState[]) expect(runeHoldWeight(state)).toBe(1);
  });

  it('eases into a cast and into death: the hand never jumps between frames', async () => {
    for (const next of [CAST, { base: 'CombatIdle', oneShot: { clip: 'Dead', startedAtMs: 0, speed: 1 } } as AnimationState]) {
      const { at, state } = await stage('left');
      let before = at({ base: 'CombatIdle' }, -16).wrist;
      for (let t = 0; t < 1200; t += 16) { const { wrist } = at(next, t); expect(wrist.distanceTo(before)).toBeLessThan(0.09); before = wrist; }
      expect(state.weight).toBeLessThan(0.01);
    }
  });
});
