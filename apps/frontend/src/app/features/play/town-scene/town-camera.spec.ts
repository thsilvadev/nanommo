import * as THREE from 'three';
import type { TownSceneDef } from '@nanommo/shared';
import { TOWN_CAMERA_CLOSE_LEVELS, TOWN_CAMERA_MAX_DISTANCE, TOWN_CAMERA_MIN_DISTANCE, TownCamera } from './town-camera';

const def = { mapId: 'map_test', size: { w: 72, h: 72 } } as TownSceneDef;

describe('TownCamera', () => {
  const viewDir = (camera: TownCamera) => camera.camera.getWorldDirection(new THREE.Vector3());

  it('uses a low FOV, a fixed 55° pitch and a fixed 45° yaw', () => {
    const cam = new TownCamera(800, 600, def);
    expect(cam.camera.fov).toBe(30);
    const dir = viewDir(cam);
    expect(Math.asin(-dir.y) * 180 / Math.PI).toBeCloseTo(55, 5);
    expect(Math.atan2(-dir.x, -dir.z) * 180 / Math.PI).toBeCloseTo(45, 5);
  });

  it('clamps the top-down zoom distance to [18, 70]', () => {
    expect([TOWN_CAMERA_MIN_DISTANCE, TOWN_CAMERA_MAX_DISTANCE]).toEqual([18, 70]);
    const cam = new TownCamera(800, 600, def);
    for (let i = 0; i < 50; i++) cam.zoomBy(2);
    cam.step(Infinity);
    expect(cam.distance).toBe(70);
    expect(cam.camera.position.distanceTo(cam.target)).toBeCloseTo(70, 3);
    while (cam.distance > TOWN_CAMERA_MIN_DISTANCE) cam.zoomBy(0.9, undefined, 0);
    expect(cam.distance).toBe(18);
    expect(cam.level).toBeNull(); // reaching 18 does not drop into the close-up yet
  });

  it('zooming in past the closest distance drops to three close-up levels, one notch each, then back to top-down', () => {
    const cam = new TownCamera(1600, 900, def);
    cam.centerOn(36, 36);
    let now = 0;
    const notch = (dir: 1 | -1) => { cam.zoomBy(Math.exp(0.15 * dir), undefined, now); now += 1000; cam.step(Infinity); };
    while (cam.distance > TOWN_CAMERA_MIN_DISTANCE) notch(-1);
    expect(cam.level).toBeNull();
    const widths: number[] = [];
    for (const expected of [2, 1, 0]) {
      notch(-1);
      expect(cam.level).toBe(expected);
      const pitch = Math.asin(-viewDir(cam).y) * 180 / Math.PI;
      expect(pitch).toBeCloseTo(TOWN_CAMERA_CLOSE_LEVELS[expected].pitchDeg, 3);
      // Visible width at the target (horizontal FOV from the aspect).
      const hfov = 2 * Math.atan(Math.tan(15 * Math.PI / 180) * cam.camera.aspect);
      widths.push(2 * cam.camera.position.distanceTo(cam.target.clone().setY(TOWN_CAMERA_CLOSE_LEVELS[expected].lift)) * Math.tan(hfov / 2));
    }
    widths.forEach((w, i) => expect(w).toBeCloseTo(TOWN_CAMERA_CLOSE_LEVELS[2 - i].width, 3));
    notch(-1);
    expect(cam.level).toBe(0); // nearest is the floor
    for (const expected of [1, 2, null]) { notch(1); expect(cam.level).toBe(expected); }
    expect(Math.asin(-viewDir(cam).y) * 180 / Math.PI).toBeCloseTo(55, 5);
    expect(cam.distance).toBe(TOWN_CAMERA_MIN_DISTANCE);
  });

  it('a trackpad fling (many small deltas in a burst) moves one close-up level, not all of them', () => {
    const cam = new TownCamera(800, 600, def);
    for (let i = 0; i < 30; i++) cam.zoomBy(0.9, undefined, 0);
    expect(cam.level).toBe(2);
    for (let t = 1000; t < 1200; t += 10) cam.zoomBy(Math.exp(-0.03), undefined, t);
    expect(cam.level).toBe(1);
  });

  it('the zoom glides: one step moves part of the way', () => {
    const cam = new TownCamera(800, 600, def);
    cam.zoomBy(0.5);
    const start = cam.camera.position.distanceTo(cam.target);
    cam.step(16);
    const mid = cam.camera.position.distanceTo(cam.target);
    expect(mid).toBeLessThan(start);
    expect(mid).toBeGreaterThan(20);
    for (let i = 0; i < 200; i++) cam.step(16);
    expect(cam.moving).toBeFalse();
    expect(cam.camera.position.distanceTo(cam.target)).toBeCloseTo(20, 3);
  });

  it('pans but keeps the centre inside the town rectangle', () => {
    const cam = new TownCamera(800, 600, def);
    cam.centerOn(36, 36);
    for (let i = 0; i < 200; i++) cam.pan(400, 0);
    for (let i = 0; i < 200; i++) cam.pan(0, 400);
    const t = cam.target;
    expect(t.x).toBeGreaterThanOrEqual(0); expect(t.x).toBeLessThanOrEqual(72);
    expect(t.z).toBeGreaterThanOrEqual(0); expect(t.z).toBeLessThanOrEqual(72);
    cam.centerOn(-50, 500);
    expect([cam.target.x, cam.target.z]).toEqual([0, 72]);
  });

  it('dragging moves the world under the pointer (drag right → centre moves left on screen)', () => {
    const cam = new TownCamera(800, 600, def);
    cam.centerOn(36, 36);
    const before = cam.target.clone();
    cam.pan(100, 0);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.camera.quaternion).setY(0).normalize();
    expect(cam.target.clone().sub(before).dot(right)).toBeLessThan(0);
  });

  it('top-down never shows the sky after 100 random pans and zooms (view y < -0.7)', () => {
    const cam = new TownCamera(800, 600, def);
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 100; i++) {
      if (i % 2) cam.pan((rnd() - 0.5) * 900, (rnd() - 0.5) * 900);
      else { cam.zoomBy(0.5 + rnd() * 1.5, [rnd() * 800, rnd() * 600], i * 1000); cam.step(Infinity); }
      if (cam.level !== null) { cam.zoomBy(2, undefined, i * 1000 + 500); cam.step(Infinity); }
      expect(viewDir(cam).y).toBeLessThan(-0.7);
      expect(Math.asin(-viewDir(cam).y) * 180 / Math.PI).toBeCloseTo(55, 5);
    }
  });

  it('zooming at a point keeps that ground point under the cursor', () => {
    const cam = new TownCamera(800, 600, def);
    cam.centerOn(36, 36);
    const at: [number, number] = [600, 200];
    const before = cam.groundAt(at[0], at[1])!;
    cam.zoomBy(0.8, at);
    cam.step(16);
    expect(cam.groundAt(at[0], at[1])!.distanceTo(before)).toBeLessThan(0.05);
    cam.step(Infinity);
    const after = cam.groundAt(at[0], at[1])!;
    expect(after.distanceTo(before)).toBeLessThan(0.05);
  });

  it('resize updates the aspect ratio', () => {
    const cam = new TownCamera(800, 600, def);
    cam.resize(1000, 500);
    expect(cam.camera.aspect).toBe(2);
  });

  describe('with the chat over the bottom of the view', () => {
    const pixel = (cam: TownCamera, w: number, h: number) => { const v = cam.target.clone().setY(cam.level === null ? 0 : TOWN_CAMERA_CLOSE_LEVELS[cam.level].lift).project(cam.camera); return [(v.x + 1) * w / 2, (1 - v.y) * h / 2]; };

    it('centres its target in what is left above it, and still picks the ground under the pointer', () => {
      const cam = new TownCamera(1000, 860, def);
      cam.centerOn(36, 36);
      cam.setBottomInset(198);
      const check = (w: number, h: number, y: number) => {
        expect(pixel(cam, w, h)[0]).toBeCloseTo(w / 2, 0);
        expect(Math.abs(pixel(cam, w, h)[1] - y)).toBeLessThan(0.5);
      };
      check(1000, 860, 331);
      expect(cam.groundAt(500, 331)!.distanceTo(cam.target)).toBeLessThan(0.01);
      cam.resize(1200, 700);
      check(1200, 700, 251);
      expect(cam.groundAt(600, 251)!.distanceTo(cam.target)).toBeLessThan(0.01);
      for (let i = 0; i < 20 && cam.level === null; i++) { cam.zoomBy(0.8, undefined, i * 1000); cam.step(Infinity); }
      expect(cam.level).not.toBeNull();
      check(1200, 700, 251);
    });

    it('is the plain camera again with nothing over it', () => {
      const plain = new TownCamera(1000, 860, def), cam = new TownCamera(1000, 860, def);
      cam.setBottomInset(198); cam.setBottomInset(0);
      expect(cam.camera.projectionMatrix.toArray()).toEqual(plain.camera.projectionMatrix.toArray());
    });
  });

  describe('close to somebody', () => {
    const snapshot = (cam: TownCamera) => [...cam.camera.position.toArray(), ...viewDir(cam).toArray()].map((n) => Number(n.toFixed(4)));
    const glide = (cam: TownCamera, ms = 3000) => { for (let t = 0; t < ms; t += 16) cam.step(16); };

    it('stands in front of them, near the ground, whatever way they face, and comes back to the very same view', () => {
      for (const facing of [45, 0, -90, 135, -157]) {
        const cam = new TownCamera(1100, 860, def);
        cam.setBottomInset(200); cam.centerOn(20, 30); cam.zoomBy(0.7); cam.step(Infinity);
        const before = snapshot(cam), at = { x: 50, y: 0, z: 40, facing: facing * Math.PI / 180 };
        cam.focusOn(() => at); glide(cam);
        const to = cam.camera.position.clone().sub(new THREE.Vector3(at.x, 0, at.z));
        expect(Math.cos(Math.atan2(to.x, to.z) - at.facing)).withContext(`facing ${facing}`).toBeGreaterThan(0.93);
        expect(to.y).toBeLessThan(2.5); expect(Math.hypot(to.x, to.z)).toBeLessThan(10);
        const head = new THREE.Vector3(at.x, 1.7, at.z).project(cam.camera), feet = new THREE.Vector3(at.x, 0, at.z).project(cam.camera);
        expect(Math.abs(head.x)).toBeLessThan(0.1); expect(head.y).toBeGreaterThan(0); expect(head.y).toBeLessThan(0.75); expect(feet.y).toBeGreaterThan(-1);
        cam.focusOn(null); glide(cam);
        expect(snapshot(cam)).toEqual(before);
      }
    });

    it('goes there without a jump, and from one to another too', () => {
      const cam = new TownCamera(1100, 860, def); let last = cam.camera.position.clone(), far = 0;
      const watch = () => { for (let i = 0; i < 120; i++) { cam.step(16); far = Math.max(far, last.distanceTo(cam.camera.position)); last = cam.camera.position.clone(); } };
      cam.focusOn(() => ({ x: 50, y: 0, z: 40, facing: 0 })); watch();
      cam.focusOn(() => ({ x: 20, y: 0, z: 20, facing: 3 })); watch();
      cam.focusOn(null); watch();
      expect(far).toBeLessThan(3);
    });

    it('follows somebody who walks', () => {
      const cam = new TownCamera(1100, 860, def), at = { x: 30, y: 0, z: 30, facing: 0 };
      cam.focusOn(() => at); glide(cam);
      for (let i = 0; i < 300; i++) { at.x += 0.02; cam.step(16); }
      const seen = new THREE.Vector3(at.x, 1.2, at.z).project(cam.camera);
      expect(Math.abs(seen.x)).toBeLessThan(0.35);
    });

    it('takes no wheel and no dragging meanwhile, and nothing of them shows once back', () => {
      const cam = new TownCamera(1100, 860, def); cam.zoomBy(0.7); cam.step(Infinity);
      const before = snapshot(cam);
      cam.focusOn(() => ({ x: 50, y: 0, z: 40, facing: 0 })); glide(cam);
      const close = snapshot(cam);
      for (let i = 0; i < 20; i++) { cam.zoomBy(1.3, [900, 100]); cam.zoomBy(0.5); cam.pan(30, 40); }
      glide(cam); expect(cam.focused).toBeTrue(); expect(snapshot(cam)).toEqual(close);
      cam.focusOn(null); glide(cam);
      expect(snapshot(cam)).toEqual(before);
    });

    it('a zoom at the cursor still gliding when the talk begins does not drag the view away', () => {
      const cam = new TownCamera(1100, 860, def); cam.centerOn(36, 36);
      cam.zoomBy(0.7, [560, 420]);
      const target = cam.target.clone();
      cam.focusOn(() => ({ x: 5, y: 0, z: 5, facing: 2 })); glide(cam);
      cam.focusOn(null); glide(cam);
      expect(cam.target.distanceTo(target)).toBeLessThan(0.01);
    });
  });
});
