/**
 * Someone went up a level: a pillar of golden light, three rings climbing out of the ground and the new level, for
 * LEVEL_UP_MS. The arena and the town each own a layer and say where the body stands; the portrait draws its own in CSS.
 */
import * as THREE from 'three';

export const LEVEL_UP_MS = 2600;
/** A body that never shows up (left the map, still loading) gives its light up after this long. */
export const LEVEL_UP_WAIT_MS = 6000;
const RINGS = 3, RING_MS = 1300, RING_GAP_MS = 330;
const PILLAR_HEIGHT_M = 5, PILLAR_WIDTH_M = 1.9, RING_CLIMB_M = 2.4;
/** The text keeps this height on the screen, however far the camera is. */
const TEXT_PX = 30;

/** Where the body is: its feet and the height of its head. */
export interface LevelUpBody { x: number; y: number; z: number; head: number }

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** The look at `t` ms after it began (pure). `reduced`: no movement, only light that comes and goes. */
export function levelUpFrame(t: number, reduced = false): { pillar: number; pillarWidth: number; pillarHeight: number; rings: Array<{ alpha: number; climb: number; size: number }>; text: number } {
  const p = clamp(t / LEVEL_UP_MS);
  const glow = clamp(p / 0.14) * (p < 0.55 ? 1 - 0.25 * clamp((p - 0.14) / 0.41) : 0.75 * clamp((1 - p) / 0.45));
  return {
    pillar: glow * (reduced ? 0.5 : 1),
    pillarWidth: reduced || p < 0.55 ? 1 : 1 - 0.7 * clamp((p - 0.55) / 0.45),
    pillarHeight: reduced ? 1 : clamp(p / 0.14),
    rings: reduced ? [] : Array.from({ length: RINGS }, (_, i) => {
      const r = clamp((t - i * RING_GAP_MS) / RING_MS);
      return { alpha: r <= 0 || r >= 1 ? 0 : clamp(r / 0.15) * clamp((1 - r) / 0.6), climb: r, size: 1 - 0.4 * r };
    }),
    text: clamp((p - 0.06) / 0.14) * clamp((1 - p) / 0.2),
  };
}

let shades: THREE.CanvasTexture | null = null;
/** Bright at the foot and along the middle, gone at the top and the sides; shared by every pillar. */
function pillarTexture(): THREE.CanvasTexture {
  if (shades) return shades;
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,200,96,0)'); g.addColorStop(0.55, 'rgba(255,206,110,.5)'); g.addColorStop(0.94, 'rgba(255,226,160,1)'); g.addColorStop(1, 'rgba(255,226,160,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 128);
  const sides = ctx.createLinearGradient(0, 0, 64, 0);
  sides.addColorStop(0, 'rgba(0,0,0,0)'); sides.addColorStop(0.28, 'rgba(0,0,0,.35)'); sides.addColorStop(0.5, '#000'); sides.addColorStop(0.72, 'rgba(0,0,0,.35)'); sides.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = sides; ctx.fillRect(0, 0, 64, 128);
  shades = new THREE.CanvasTexture(canvas);
  return shades;
}

function textSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 96;
  const material = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const paint = () => {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 96);
    ctx.font = '700 58px Cinzel, Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = '#ff9d1e'; ctx.shadowBlur = 16; ctx.lineWidth = 7; ctx.strokeStyle = '#2a1504cc';
    ctx.strokeText(text, 256, 50); ctx.shadowBlur = 0; ctx.fillStyle = '#fff3c4'; ctx.fillText(text, 256, 50);
    material.map!.needsUpdate = true;
  };
  paint();
  void document.fonts?.load('700 58px Cinzel').then(() => { if (material.map) paint(); }).catch(() => undefined);
  const sprite = new THREE.Sprite(material);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 22;
  return sprite;
}

class LevelUpLight {
  readonly group = new THREE.Group();
  startedAt: number | null = null;
  private readonly pillar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly rings: Array<THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>> = [];
  private readonly text: THREE.Sprite;

  constructor(readonly id: string, text: string, readonly askedAt: number) {
    const light = (color: string, map: THREE.Texture | null = null) => new THREE.MeshBasicMaterial({
      color, map, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const sheet = new THREE.PlaneGeometry(PILLAR_WIDTH_M, PILLAR_HEIGHT_M);
    sheet.translate(0, PILLAR_HEIGHT_M / 2, 0);
    this.pillar = new THREE.Mesh(sheet, light('#ffffff', pillarTexture()));
    for (let i = 0; i < RINGS; i++) {
      const flat = new THREE.RingGeometry(0.82, 0.95, 40); flat.rotateX(-Math.PI / 2);
      this.rings.push(new THREE.Mesh(flat, light('#ffcf70')));
    }
    this.text = textSprite(text);
    this.group.add(this.pillar, ...this.rings, this.text);
    this.group.traverse((o) => { if (o !== this.text) o.renderOrder = 19; o.frustumCulled = false; });
    this.group.visible = false;
  }

  place(body: LevelUpBody, t: number, camera: THREE.PerspectiveCamera, viewHeight: number, reduced: boolean): void {
    const f = levelUpFrame(t, reduced);
    this.group.visible = true;
    this.group.position.set(body.x, body.y + 0.03, body.z);
    this.pillar.material.opacity = f.pillar * 0.8;
    this.pillar.scale.set(f.pillarWidth, Math.max(0.01, f.pillarHeight), 1);
    this.pillar.rotation.y = Math.atan2(camera.position.x - body.x, camera.position.z - body.z);
    this.rings.forEach((ring, i) => {
      const r = f.rings[i];
      ring.visible = !!r && r.alpha > 0;
      if (!ring.visible) return;
      ring.material.opacity = r.alpha * 0.8;
      ring.position.y = r.climb * RING_CLIMB_M;
      ring.scale.set(r.size, 1, r.size);
    });
    this.text.material.opacity = f.text;
    this.text.position.set(0, body.head - body.y + 0.62, 0);
    const distance = camera.position.distanceTo(this.group.position);
    const height = (TEXT_PX * 96) / 58 / Math.max(1, viewHeight) * 2 * Math.tan((camera.fov * Math.PI) / 360) * distance / camera.zoom;
    this.text.scale.set((height * 512) / 96, height, 1);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.pillar.geometry.dispose(); this.pillar.material.dispose();
    for (const ring of this.rings) { ring.geometry.dispose(); ring.material.dispose(); }
    this.text.material.map?.dispose(); this.text.material.map = null; this.text.material.dispose();
  }
}

export class LevelUpLayer {
  readonly group = new THREE.Group();
  private readonly lights: LevelUpLight[] = [];
  private readonly reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  /** One light a body: a second level right after the first restarts it with the new number. */
  play(id: string, text: string, atMs = performance.now()): void {
    this.drop((light) => light.id === id);
    const light = new LevelUpLight(id, text, atMs);
    this.lights.push(light); this.group.add(light.group);
  }

  update(atMs: number, camera: THREE.PerspectiveCamera, viewHeight: number, bodyOf: (id: string) => LevelUpBody | null): void {
    if (!this.lights.length) return;
    this.drop((light) => light.startedAt === null ? atMs - light.askedAt > LEVEL_UP_WAIT_MS : atMs - light.startedAt >= LEVEL_UP_MS);
    for (const light of this.lights) {
      const body = bodyOf(light.id);
      if (!body) { light.group.visible = false; continue; }
      light.startedAt ??= atMs;
      light.place(body, Math.max(0, atMs - light.startedAt), camera, viewHeight, this.reduced);
    }
  }

  /** Lights on (tests). */
  count(): number { return this.lights.length; }
  dispose(): void { this.drop(() => true); this.group.removeFromParent(); }

  private drop(when: (light: LevelUpLight) => boolean): void {
    for (let i = this.lights.length - 1; i >= 0; i--) if (when(this.lights[i])) this.lights.splice(i, 1)[0].dispose();
  }
}
