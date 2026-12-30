import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export interface LevelUp { characterId: string; level: number }

/**
 * Who has just gone up a level, among those this screen can see: me, my group and who is in the town (PlayComponent
 * brings those), and who runs by in the arena. No event of its own: every one of these lists already carries levels, so
 * a level above the last one seen is it.
 */
@Injectable({ providedIn: 'root' })
export class LevelUpStore {
  private readonly seen = new Map<string, number>();
  private readonly happened = new Subject<LevelUp>();
  readonly happened$ = this.happened.asObservable();

  /** The highest level seen counts, so an answer that arrives late never plays it twice. */
  observe(rows: ReadonlyArray<{ characterId: string; level?: number }>): void {
    for (const { characterId, level } of rows) {
      if (!characterId || !Number.isFinite(level) || level! < 1) continue;
      const before = this.seen.get(characterId);
      if (before !== undefined && before >= level!) continue;
      this.seen.set(characterId, level!);
      if (before !== undefined) this.happened.next({ characterId, level: level! });
    }
  }
}
