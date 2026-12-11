/**
 * Embers rising from a big campfire (Kwaiouá's bonfire): additive points spiralling up and fading, their
 * positions a pure function of the shared clock (same instant, same embers, on every client). They move
 * only when the town world updates, so a stopped render loop freezes them too.
 */
import * as THREE from 'three';

/** Embers are born at this height above the fire's base and recycle at or under EMBER_MAX_Y. */
export const EMBER_MIN_Y = 0.5;
export const EMBER_MAX_Y = 6;
/** Campfires at least this big get the ember emitter (smaller ones keep their few mesh embers). */
export const EMBER_EMITTER_MIN_R = 3;

const GOLDEN = 0.6180339887;
const frac = (v: number) => v - Math.floor(v);

/** 40..80 embers, more for a bigger fire. */
export function emberCountFor(r: number): number {
  return Math.max(40, Math.min(80, Math.round(r * 12.5)));
}

/** Where ember `i` is in its climb (0 = born, 1 = gone), at `nowMs`. */
function emberPhase(nowMs: number, i: number): number {
  const period = 2400 + 1600 * frac(i * 0.7548776662);
  return frac(nowMs / period + i * GOLDEN);
}

/** Positions (x,y,z per ember, relative to the fire's centre) at `nowMs`: pure. */
export function emberPositions(nowMs: number, count: number, r: number, into?: Float32Array): Float32Array {
  const out = into ?? new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const phase = emberPhase(nowMs, i);
    // Born over the flames (inner ~half of the ring), drifting outward as they climb, never past r.
    const start = r * 0.45 * Math.sqrt(frac(i * 0.5698402910));
    const spread = Math.min(r, start + phase * r * 0.35);
    const angle = i * 2.39996 + phase * (2 + 2 * frac(i * 0.31));
    const rise = (EMBER_MAX_Y - EMBER_MIN_Y) * (0.65 + 0.35 * frac(i * 0.1234567));
    out[i * 3] = Math.cos(angle) * spread;
    out[i * 3 + 1] = EMBER_MIN_Y + phase * rise;
    out[i * 3 + 2] = Math.sin(angle) * spread;
  }
  return out;
}

/** A soft round dot for the points (instead of square sprites). */
function emberSprite(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

const HOT = new THREE.Color('#ffd27a');
const COOL = new THREE.Color('#ff5a1a');

export class TownEmbers {
  readonly points: THREE.Points;
  private readonly count: number;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sprite: THREE.CanvasTexture;

  constructor(private readonly r: number) {
    this.count = emberCountFor(r);
    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    // Fixed bounds (the whole climb), so the points never get culled mid-flight.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, EMBER_MAX_Y / 2, 0), Math.hypot(r, EMBER_MAX_Y / 2));
    this.sprite = emberSprite();
    const material = new THREE.PointsMaterial({
      size: 0.32, map: this.sprite, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.name = 'town-embers';
    this.points.userData['noShadow'] = true;
    this.update(0);
  }

  update(nowMs: number): void {
    emberPositions(nowMs, this.count, this.r, this.positions);
    const c = new THREE.Color();
    for (let i = 0; i < this.count; i++) {
      const phase = emberPhase(nowMs, i);
      // Additive: a darker colour is a fainter ember. Hot yellow at birth, cooling to orange, then gone.
      const fade = phase < 0.1 ? phase / 0.1 : 1 - (phase - 0.1) / 0.9;
      c.copy(HOT).lerp(COOL, phase).multiplyScalar(fade);
      this.colors.set([c.r, c.g, c.b], i * 3);
    }
    const geometry = this.points.geometry;
    geometry.getAttribute('position').needsUpdate = true;
    geometry.getAttribute('color').needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.sprite.dispose();
  }
}
