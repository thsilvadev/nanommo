import { Injectable, computed, inject, signal } from '@angular/core';
import type { WorldMapPlayers, WorldPlayersView } from '@nanommo/shared';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api.service';
import { SocialStore } from '../../../core/social.store';

export const WORLD_PLAYERS_EVERY_MS = 15_000;

/** Who is on each explored map: read only while the world map shows them. */
@Injectable({ providedIn: 'root' })
export class WorldPlayersStore {
  private readonly api = inject(ApiService);
  private readonly social = inject(SocialStore);
  private readonly read = signal<readonly WorldMapPlayers[]>([]);
  /** Whoever I just blocked is gone at once, without waiting for the next read. */
  readonly maps = computed<readonly WorldMapPlayers[]>(() => this.read().map((map) => {
    const online = map.online.filter((player) => !this.social.isBlocked(player.characterId));
    return online.length === map.online.length ? map : { ...map, online, total: map.total - map.online.length + online.length };
  }).filter((map) => map.total > 0));
  private owner: string | null = null;
  private readAt = -Infinity;
  private reads = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  /** From now until `stop()`. What another character saw is thrown away. */
  start(characterId: string): void {
    this.stop();
    if (this.owner !== characterId) { this.owner = characterId; this.readAt = -Infinity; this.read.set([]); }
    // Zooming in and out does not ask again each time.
    if (Date.now() - this.readAt >= WORLD_PLAYERS_EVERY_MS) void this.refresh();
    this.timer = setInterval(() => { if (!document.hidden) void this.refresh(); }, WORLD_PLAYERS_EVERY_MS);
  }

  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  private async refresh(): Promise<void> {
    const read = ++this.reads, owner = this.owner;
    this.readAt = Date.now();
    try {
      const view = await firstValueFrom(this.api.get<WorldPlayersView>('/world/players'));
      if (read === this.reads && owner === this.owner) this.read.set(view?.maps ?? []);
    } catch { /* what was there stays; read again in a while */ }
  }
}
