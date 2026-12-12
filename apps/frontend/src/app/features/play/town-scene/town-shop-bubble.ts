/**
 * Player shop ("lojinha") bubble over a character's head in town: a gold
 * merchant plate (#f1d18c text on #3a2712, #c59a52 border) with a stylised `$`
 * on the left and the shop title in Georgia, at most two lines. Bigger than the
 * chat bubble. It shows while the roster entry carries `shop` and `until` (the
 * latest active listing expiry) has not passed, and hides while a chat bubble
 * is up. Clicking it opens the Market filtered by that seller.
 */
import * as THREE from 'three';
import type { TownShop } from '@nanommo/shared';
import { BUBBLE_UNITS_PER_PX, wrapBubbleText } from './town-speech-bubble';

const FONT_STACK = 'Georgia, "Times New Roman", serif';
const RES = 2;
const FONT_PX = 34;
const LINE_PX = 40;
const PAD_X = 16;
const PAD_Y = 12;
const BADGE_PX = 44;
const BADGE_GAP = 12;
const MAX_TEXT_W = 380;
const MAX_LINES = 2;
const RADIUS = 10;
const BORDER_PX = 3;
const TAIL_W = 18;
const TAIL_H = 10;
const INK = '#3a2712';
const GOLD = '#f1d18c';
const BORDER = '#c59a52';
/** About 1.25× the chat bubble's world units per pixel: the shop sign reads bigger. */
export const SHOP_BUBBLE_UNITS_PER_PX = BUBBLE_UNITS_PER_PX * 1.25;
/** Gap between the top of the name plate and the tail tip, in world units. */
const GAP = 0.06;

/** Shown only with a title, before `until`, and while no chat bubble is up. */
export function shopBubbleVisible(shop: TownShop | null | undefined, nowMs: number, chatUp: boolean): boolean {
  return !!shop && !!shop.title && Number.isFinite(shop.until) && nowMs < shop.until && !chatUp;
}

function drawDollar(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const r = BADGE_PX / 2;
  const ring = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
  ring.addColorStop(0, '#fff0c2');
  ring.addColorStop(0.55, '#e7bd62');
  ring.addColorStop(1, '#a5772f');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = `bold ${Math.round(BADGE_PX * 0.72)}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('$', cx, cy + 2);
}

function drawShopBubble(title: string): { canvas: HTMLCanvasElement; w: number; h: number } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `bold ${FONT_PX}px ${FONT_STACK}`;
  ctx.font = font;
  const lines = wrapBubbleText(title, (s) => ctx.measureText(s).width, MAX_TEXT_W, MAX_LINES);
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width), FONT_PX);
  const boxW = Math.ceil(PAD_X + BADGE_PX + BADGE_GAP + textW + PAD_X);
  const boxH = Math.ceil(Math.max(lines.length * LINE_PX, BADGE_PX) + PAD_Y * 2);
  const w = boxW, h = boxH + TAIL_H;
  canvas.width = w * RES; canvas.height = h * RES;
  ctx.scale(RES, RES);
  const inset = BORDER_PX / 2;
  // Plate with its tail, one path so the border runs around both.
  ctx.beginPath();
  ctx.roundRect(inset, inset, boxW - BORDER_PX, boxH - BORDER_PX, RADIUS);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w / 2 - TAIL_W / 2, boxH - BORDER_PX);
  ctx.lineTo(w / 2, h - 1);
  ctx.lineTo(w / 2 + TAIL_W / 2, boxH - BORDER_PX);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = BORDER_PX;
  ctx.strokeStyle = BORDER;
  ctx.beginPath();
  ctx.roundRect(inset, inset, boxW - BORDER_PX, boxH - BORDER_PX, RADIUS);
  ctx.stroke();
  drawDollar(ctx, PAD_X + BADGE_PX / 2, boxH / 2);
  ctx.font = font;
  ctx.fillStyle = GOLD;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const textX = PAD_X + BADGE_PX + BADGE_GAP;
  const top = (boxH - lines.length * LINE_PX) / 2;
  lines.forEach((l, i) => ctx.fillText(l, textX, top + LINE_PX * (i + 0.5) + 1));
  return { canvas, w, h };
}

export class ShopBubble {
  readonly sprite: THREE.Sprite;
  private readonly material: THREE.SpriteMaterial;
  private readonly texture: THREE.CanvasTexture;
  private readonly size: [number, number];

  constructor(readonly title: string, characterId = '') {
    const { canvas, w, h } = drawShopBubble(title);
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.material = new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false, fog: false });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.name = 'shop-bubble';
    this.sprite.center.set(0.5, 0); // anchored at the tail tip
    this.sprite.renderOrder = 11;
    this.sprite.userData['pick'] = { kind: 'shop', id: characterId };
    this.size = [w * SHOP_BUBBLE_UNITS_PER_PX, h * SHOP_BUBBLE_UNITS_PER_PX];
    this.step(1, 0);
  }

  /** Shows or hides the sprite (see shopBubbleVisible); returns whether it shows. */
  visible(nowMs: number, shop: TownShop | null | undefined, chatUp: boolean): boolean {
    const show = shopBubbleVisible(shop, nowMs, chatUp);
    this.sprite.visible = show;
    return show;
  }

  /** `scale` keeps one size on screen at every zoom; `plateTop` is where the name plate ends. */
  step(scale: number, plateTop: number): void {
    this.sprite.scale.set(this.size[0] * scale, this.size[1] * scale, 1);
    this.sprite.position.y = plateTop + GAP * scale;
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.texture.dispose();
    this.material.dispose();
  }
}
