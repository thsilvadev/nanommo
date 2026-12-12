import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { isWebglAvailable } from '../../shared/character-viewer/appearance-catalog';
import { MonsterModel, loadMonsterManifest, loadMonsterThree, monsterManifestKey } from '../../shared/monster-viewer/monster-model';
import { monsterPortraitStage } from '../../shared/monster-viewer/monster-portrait-stage';
import { renderFace, type FaceLook } from './arena/character-face-render';

const WIDTH = 114, HEIGHT = 132; // three times the 38x44 thumbnail

/** Renders a species' 3D model once, off screen, as a PNG data URL. */
export async function renderMonsterPicture(monsterId: string): Promise<string> {
  if (!isWebglAvailable()) throw new Error('WebGL unavailable');
  const entry = (await loadMonsterManifest())[monsterManifestKey(monsterId)];
  // Drawn as a regular character (the Bandit): its face, like the player's own thumbnail.
  if (entry?.rig === 'char' && entry.character) return renderFace({ ...entry.character, dominantHand: 'right' } as unknown as FaceLook);
  const [{ three }, model] = await Promise.all([loadMonsterThree(), MonsterModel.load(monsterId)]);
  let renderer: InstanceType<typeof three.WebGLRenderer> | null = null;
  try {
    const { scene, camera } = monsterPortraitStage(three, model);
    camera.aspect = WIDTH / HEIGHT;
    camera.updateProjectionMatrix();
    renderer = new three.WebGLRenderer({ alpha: true, antialias: true });
    renderer.outputColorSpace = three.SRGBColorSpace;
    renderer.setSize(WIDTH, HEIGHT, false);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  } finally {
    model.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}

export const MONSTER_PICTURE_RENDER = new InjectionToken<(monsterId: string) => Promise<string>>('MONSTER_PICTURE_RENDER', {
  providedIn: 'root', factory: () => renderMonsterPicture,
});

/** Thumbnails of the 3D monsters, for lists too small for a live canvas: rendered once per species, one at a time. */
@Injectable({ providedIn: 'root' })
export class MonsterPictureService {
  private readonly render = inject(MONSTER_PICTURE_RENDER);
  private readonly pictures = signal<Record<string, string>>({});
  private readonly requested = new Set<string>();
  private queue: Promise<void> = Promise.resolve();

  /** The picture, or '' while it renders and when the species has none. Safe to call from a template. */
  url(monsterId: string): string {
    if (monsterId && !this.requested.has(monsterId)) {
      this.requested.add(monsterId);
      this.queue = this.queue.then(() => this.render(monsterId))
        .then((url) => this.pictures.update((all) => ({ ...all, [monsterId]: url })), () => undefined);
    }
    return this.pictures()[monsterId] ?? '';
  }
}
