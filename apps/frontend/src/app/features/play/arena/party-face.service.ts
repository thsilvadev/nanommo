import { Injectable, inject, signal } from '@angular/core';
import type { SharedActorLook } from './arena-battle';
import { CHARACTER_FACE_RENDER, type FaceLook } from './character-face.service';

/**
 * Party members' faces for the group panel: the same 3D face the arena toggle shows for the player,
 * rendered from the look the party state carries for each member. One render at a time (each builds a
 * WebGL context) and once per look for the session; a failed look is not retried.
 */
@Injectable({ providedIn: 'root' })
export class PartyFaceService {
  private readonly env = inject(CHARACTER_FACE_RENDER);
  private readonly faces = signal<Record<string, string>>({});
  private readonly requested = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  /** The face picture for a look, or null while it renders (or when it cannot be drawn). */
  face(look: SharedActorLook | null | undefined): string | null {
    if (!look?.appearance || !look.sex) return null;
    const full: FaceLook = { sex: look.sex, heightCm: look.heightCm ?? (look.sex === 'female' ? 168 : 178), appearance: look.appearance, dominantHand: look.dominantHand === 'left' ? 'left' : 'right' };
    const key = JSON.stringify({ v: 1, sex: full.sex, heightCm: full.heightCm, appearance: full.appearance });
    const url = this.faces()[key];
    if (url) return url;
    if (!this.requested.has(key) && this.env.webglAvailable()) {
      this.requested.add(key);
      this.queue = this.queue
        .then(() => this.env.render(full))
        .then((picture) => this.faces.update((faces) => ({ ...faces, [key]: picture })))
        .catch(() => undefined);
    }
    return null;
  }
}
