import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import type { MapPlayersView } from '@nanommo/shared';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../../core/api.service';
import { LevelUpStore } from '../../../../core/level-up.store';
import { LocaleService } from '../../../../core/locale.service';
import { PartyStore } from '../../../../core/party.store';
import { SocialStore } from '../../../../core/social.store';
import { PartyInvites } from '../../players/party-invites.service';
import { PlayerPopoverComponent } from '../../world-map/player-popover.component';
import { arenaLook, type SharedActorLook } from '../arena-battle';
import type { ArenaRuntimeHandle } from '../arena-runtime';
import type { PasserAnchor, PasserPlayer } from './passer-layer';
import { PasserPreference } from './passer-preference.service';

/** One pass every 20 to 40 s: the list does not need to be fresher than this. */
export const PASSERS_EVERY_MS = 60_000;
/** Round the body of somebody running by, seen from afar (CSS px). */
const PICK_HALF_WIDTH_PX = 22, PICK_MARGIN_PX = 10;

/** A group runs shoulder to shoulder: a name that would cover another goes on the line above. */
export function nameSpots(anchors: readonly PasserAnchor[]): Array<{ x: number; y: number }> {
  const width = (anchor: PasserAnchor) => anchor.player.name.length * 6.5 + 6, spots: Array<{ x: number; y: number; width: number }> = [];
  for (const anchor of anchors) {
    const spot = { x: anchor.x, y: anchor.y, width: width(anchor) };
    while (spots.some((other) => Math.abs(other.y - spot.y) < 12 && Math.abs(other.x - spot.x) < (other.width + spot.width) / 2)) spot.y -= 12;
    spots.push(spot);
  }
  return spots;
}

/** Who runs by behind the fight: asks who is on the map, writes their names (under the fighters' bars) and opens their card. */
@Component({
  selector: 'app-arena-passers', standalone: true, imports: [PlayerPopoverComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #names class="names" aria-hidden="true"></div>
    @if (picked(); as one) {
      <app-player-popover [player]="one.player" [anchor]="one.name" (closed)="picked.set(null)">
        @if (invites.state(one.player).kind !== 'disabled') {
          <button type="button" class="invite" [disabled]="party.busy()" (click)="invite(one.player)">{{ locale.t(invites.state(one.player).kind === 'invite' ? 'Invite to group' : 'Ask to join their group') }}</button>
        }
      </app-player-popover>
    }`,
  styles: [`
    .names { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
    .names ::ng-deep span { position: absolute; left: 0; top: 0; color: #e8dcc0; font: 600 11px/1.1 Arial, sans-serif; white-space: nowrap; opacity: .78; text-shadow: 0 1px 2px #000, 0 0 3px #000; will-change: transform; }
    .names ::ng-deep span.offline { opacity: .5; }
  `],
})
export class ArenaPassersComponent {
  readonly runtime = input.required<ArenaRuntimeHandle | null>();
  readonly active = input.required<boolean>();
  readonly mapId = input.required<string | null>();
  protected readonly locale = inject(LocaleService);
  protected readonly party = inject(PartyStore);
  protected readonly invites = inject(PartyInvites);
  protected readonly picked = signal<{ player: PasserPlayer; name: HTMLElement } | null>(null);
  private readonly api = inject(ApiService);
  private readonly social = inject(SocialStore);
  private readonly levels = inject(LevelUpStore);
  private readonly preference = inject(PasserPreference);
  private readonly names = viewChild.required<ElementRef<HTMLElement>>('names');
  private readonly shown = new Map<string, HTMLElement>();
  private readonly read = signal<{ mapId: string; players: PasserPlayer[] } | null>(null);
  private reads = 0;
  /** The map to ask about; null while nobody is to run by. */
  private readonly wanted = computed(() => (this.active() && this.preference.on() && this.runtime()?.setPassers ? this.mapId() : null));

  constructor() {
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => { if (timer) clearInterval(timer); timer = null; this.reads++; };
    effect(() => {
      const mapId = this.wanted();
      untracked(() => {
        stop();
        if (!mapId) { this.picked.set(null); this.paint(); return; }
        void this.refresh(mapId);
        timer = setInterval(() => { if (!document.hidden) void this.refresh(mapId); }, PASSERS_EVERY_MS);
      });
    }, { allowSignalWrites: true });
    // My own group fights beside me; whoever I block is gone at once, even in the middle of a run.
    effect(() => {
      const mapId = this.wanted(), read = this.read(), mine = this.party.party()?.id;
      const players = read && read.mapId === mapId ? read.players.filter((player) => !(mine && player.partyId === mine) && !this.social.blockedIds().has(player.characterId)) : [];
      const blocked = this.social.blockedIds();
      this.runtime()?.setPassers?.(mapId, players, (characterId) => blocked.has(characterId));
    });
    inject(DestroyRef).onDestroy(stop);
  }

  /** With the arena's HUD, straight to the DOM. */
  paint(): void {
    const seen = new Set<string>();
    const anchors = this.anchors(), spots = nameSpots(anchors);
    for (const [i, { player }] of anchors.entries()) {
      seen.add(player.characterId);
      let name = this.shown.get(player.characterId);
      if (!name) {
        name = document.createElement('span');
        name.textContent = player.name;
        name.classList.toggle('offline', !player.online);
        this.names().nativeElement.appendChild(name);
        this.shown.set(player.characterId, name);
      }
      name.style.transform = `translate(${Math.round(spots[i].x)}px,${Math.round(spots[i].y)}px) translate(-50%,-100%)`;
    }
    for (const [id, name] of this.shown) if (!seen.has(id)) { name.remove(); this.shown.delete(id); }
  }

  /** Opens the card of whoever runs under this point of the canvas; nobody online there: false. */
  pick(x: number, y: number): boolean {
    let best: PasserAnchor | null = null;
    for (const anchor of this.anchors()) {
      if (!anchor.player.online || y < anchor.y - PICK_MARGIN_PX || y > anchor.feetY + PICK_MARGIN_PX || Math.abs(x - anchor.x) > PICK_HALF_WIDTH_PX) continue;
      if (!best || Math.abs(x - anchor.x) < Math.abs(x - best.x)) best = anchor;
    }
    if (!best) return false;
    this.paint();
    this.picked.set({ player: best.player, name: this.shown.get(best.player.characterId)! });
    return true;
  }

  protected async invite(player: PasserPlayer): Promise<void> {
    this.picked.set(null);
    await this.invites.send(player, this.read()?.players.find((one) => one.characterId === player.partyLeaderId)?.name);
  }

  private anchors(): PasserAnchor[] { return this.wanted() ? (this.runtime()?.passerAnchors?.() ?? []).filter((anchor) => anchor.visible) : []; }

  private async refresh(mapId: string): Promise<void> {
    const read = ++this.reads;
    try {
      const view = await firstValueFrom(this.api.get<MapPlayersView>('/maps/current/players?looks=1'));
      if (read !== this.reads || view?.mapId !== mapId) return;
      this.levels.observe(view.players);
      this.read.set({ mapId, players: view.players.flatMap(({ look, ...player }) => {
        const body = look && arenaLook({ ...look, sex: look.sex === 'female' ? 'female' : 'male', heightCm: look.heightCm ?? 175 } as SharedActorLook, {});
        return body ? [{ characterId: player.characterId, name: player.name, level: player.level, online: player.online, partyId: player.partyId, partyLeaderId: player.partyLeaderId, look: body }] : [];
      }) });
    } catch { /* decoration: asked again in a minute */ }
  }
}
