import { Injectable, inject, signal } from '@angular/core';
import type { MapPlayer, MapPlayersView } from '@nanommo/shared';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';

/** Who else is on my map: read only while the list is open. */
@Injectable({ providedIn: 'root' })
export class MapPlayersStore {
  private readonly api = inject(ApiService);
  readonly open = signal(false);
  /** Null until the first answer. */
  readonly players = signal<readonly MapPlayer[] | null>(null);
  readonly failed = signal(false);
  private reads = 0;

  toggle(): void { if (this.open()) this.close(); else this.open.set(true); }
  close(): void { this.reads++; this.open.set(false); this.players.set(null); this.failed.set(false); }

  /** `mapId`: where I am. An answer about another map (I left meanwhile) is thrown away. */
  async refresh(mapId: string): Promise<void> {
    const read = ++this.reads;
    try {
      const view = await firstValueFrom(this.api.get<MapPlayersView>('/maps/current/players'));
      if (read !== this.reads || view.mapId !== mapId) return;
      this.players.set(view.players); this.failed.set(false);
    } catch { if (read === this.reads) this.failed.set(true); }
  }
}
