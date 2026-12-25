import { Injectable, InjectionToken, inject } from '@angular/core';
import { CatalogService } from '../../core/catalog.service';
import type { PreloadProgress } from './game-preload.service';
import { MAP_ART_URL } from './map-art';

/** Downloads and decodes one image; the returned element keeps it in memory. Rejects when it does not load. */
export type LoadImage = (url: string) => Promise<HTMLImageElement>;
export const UI_IMAGE_LOADER = new InjectionToken<LoadImage>('UI_IMAGE_LOADER', {
  providedIn: 'root',
  factory: () => async (url) => { const image = new Image(); image.src = url; await image.decode(); return image; },
});

/** Interface images named by the templates (catalogue images are derived from the catalogues). */
export const STATIC_UI_IMAGES: readonly string[] = [
  ...['accessory', 'body', 'boots', 'cape', 'food', 'hand', 'head', 'slot-frame'].map((n) => `/assets/ui/character-slots/${n}.png`),
  ...['potion', 'skill', 'status', 'tonic', 'super_tonic'].map((n) => `/assets/ui/cooldowns/${n}.svg`),
  ...['arena-view-head', 'bag', 'coin', 'fleeing', 'gathering', 'hunting', 'settings', 'shield', 'soul-token', 'town-view-house', 'town-view-map', 'weapon'].map((n) => `/assets/ui/${n}.svg`),
  '/assets/ui/notification_dot.png', '/assets/ui/T_waypoint.png',
  '/assets/ui/items/svg-noframe/materials/bliss_stone.apng',
  '/assets/maps/pinpoint.svg',
];

const CONCURRENCY = 24;
/** This task's share of the loading bar, in steps: hundreds of small images must not drown the few large 3D files. */
const PROGRESS_STEPS = 12;

/**
 * Loading-screen task: every item icon and illustration, skill and status icon and interface image,
 * so no panel or tooltip shows alt text while a picture downloads. The elements are kept for the
 * page's lifetime, which keeps the images in the browser's memory. Essences load only their still picture
 * here (their loops are 2 MB); CatalogService.itemIcon() fetches a loop when it is first shown. A missing image never blocks the game.
 */
@Injectable({ providedIn: 'root' })
export class UiImagePreload {
  private readonly catalog = inject(CatalogService);
  private readonly loadImage = inject(UI_IMAGE_LOADER);
  private readonly kept: HTMLImageElement[] = [];

  async preload(onProgress?: PreloadProgress): Promise<void> {
    onProgress?.(0, PROGRESS_STEPS);
    // Either may fail: the rest is still worth loading.
    await Promise.allSettled([this.catalog.load(), this.catalog.loadItemIllustrations()]);
    const urls = this.urls();
    let next = 0, done = 0;
    const worker = async () => {
      while (next < urls.length) {
        await this.loadImage(urls[next++]).then((image) => { this.kept.push(image); }, () => undefined);
        onProgress?.((++done / urls.length) * PROGRESS_STEPS, PROGRESS_STEPS);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  }

  /** Small images first: the icons on screen matter more than the tooltips' pictures. */
  private urls(): string[] {
    const items = this.catalog.items();
    return [...new Set([
      ...STATIC_UI_IMAGES,
      ...items.map((item) => this.catalog.itemPreloadIcon(item.id)),
      ...this.catalog.skills().map((skill) => `/assets/ui/skill-icons/${skill.id}.svg`),
      ...this.catalog.statusEffects().map((effect) => `/assets/ui/status/${effect.id}.svg`),
      MAP_ART_URL,
      ...items.map((item) => this.catalog.itemIllustration(item.id)).filter((url): url is string => !!url),
    ])];
  }
}
