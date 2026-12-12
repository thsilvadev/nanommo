import { Injectable, inject } from '@angular/core';
import { CHARACTER_FACE_RENDER, type FaceLook } from '../arena/character-face.service';

/** Share finished and in-flight Grind face snapshots across rosters, focus and polling. */
@Injectable({ providedIn: 'root' })
export class TournamentPortraits {
  private readonly env = inject(CHARACTER_FACE_RENDER);
  private readonly faces = new Map<string, Promise<string | null>>();
  private pending = Promise.resolve();

  get(look: FaceLook): Promise<string | null> {
    const key = JSON.stringify([look.sex, look.heightCm, look.appearance]);
    const cached = this.faces.get(key);
    if (cached) return cached;
    const face = this.pending.then(() => this.env.webglAvailable() ? this.env.render(look) : null).catch(() => null);
    this.pending = face.then(() => undefined);
    if (this.faces.size >= 128) this.faces.delete(this.faces.keys().next().value!);
    this.faces.set(key, face);
    return face;
  }
}
