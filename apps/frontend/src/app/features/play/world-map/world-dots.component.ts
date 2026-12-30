import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, computed, inject, input, output, viewChild } from '@angular/core';
import type { WorldMapPlayers, WorldPlayer } from '@nanommo/shared';
import { LocaleService } from '../../../core/locale.service';
import { ServerClockService } from '../../../core/server-clock.service';
import { PartyFaceService } from '../arena/party-face.service';
import { dotPosition, groupPosition, groupRanks } from './dot-walk';
import { TILE } from './world-zoom';
import type { MapCamera, MapSpot } from './world-players.component';

/** Dots drawn per map, the ones under a face included. */
export const MAX_WORLD_DOTS = 150;
const FACE = 34;

/**
 * Up close: one white dot per character, strolling, and over it the face of who is online. Only the maps on the screen.
 * One clock moves everything, outside Angular: the dots on a canvas, the faces as buttons.
 */
@Component({
  selector: 'app-world-dots', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <canvas #canvas aria-hidden="true"></canvas>
    @for (person of people(); track person.player.characterId) {
      <button type="button" class="face" [attr.data-player]="person.player.characterId" [attr.aria-label]="label(person.player)" [title]="person.player.name" (click)="pick.emit({ player: person.player, button: $any($event.currentTarget) })">
        @if (faces.face($any(person.player.look)); as url) { <img [src]="url" alt=""> } @else { {{ person.player.name.slice(0, 1).toUpperCase() }} }
      </button>
    }`,
  styles: [`
    :host { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
    canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
    .face { position: absolute; left: 0; top: 0; display: grid; place-items: center; box-sizing: border-box; width: ${FACE}px; height: ${FACE}px; padding: 0; border: 2px solid #d8b364; border-radius: 50%; background: #3a2a1a; box-shadow: 0 2px 6px #000b; color: #ffe7ae; font: 700 14px/1 system-ui, sans-serif; overflow: hidden; cursor: pointer; pointer-events: auto; will-change: transform; }
    .face:hover, .face:focus-visible { border-color: #fff; z-index: 1; }
    .face:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
    img { width: 100%; height: 100%; object-fit: cover; }
  `],
})
export class WorldDotsComponent implements AfterViewInit {
  readonly maps = input.required<readonly WorldMapPlayers[]>();
  readonly spots = input.required<ReadonlyMap<string, MapSpot>>();
  readonly camera = input.required<MapCamera>();
  readonly pick = output<{ player: WorldPlayer; button: HTMLElement }>();
  protected readonly faces = inject(PartyFaceService);
  private readonly locale = inject(LocaleService);
  private readonly clock = inject(ServerClockService);
  private readonly zone = inject(NgZone);
  private readonly destroy = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  /** Maps with any part of them on the canvas; the same list while the camera moves inside them. */
  private readonly near = computed(() => {
    const { x, y, zoom, width, height } = this.camera();
    return this.maps().filter((map) => {
      const spot = this.spots().get(map.mapId);
      return !!spot && (spot.col + 1) * TILE > x && spot.col * TILE < x + width / zoom && (spot.row + 1) * TILE > y && spot.row * TILE < y + height / zoom;
    });
  }, { equal: (a, b) => a.length === b.length && a.every((map, index) => map === b[index]) });
  protected readonly people = computed(() => this.near().flatMap((map) => {
    const ranks = groupRanks(map.online);
    return map.online.map((player) => ({ player, map, rank: ranks.get(player.characterId) ?? null }));
  }));

  ngAfterViewInit(): void {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let frame = 0;
    const loop = () => { this.draw(calm ? 0 : this.clock.now()); frame = requestAnimationFrame(loop); };
    this.zone.runOutsideAngular(() => { frame = requestAnimationFrame(loop); });
    this.destroy.onDestroy(() => cancelAnimationFrame(frame));
  }

  protected label(player: WorldPlayer): string { return this.locale.t('{name}, level {level}').replace('{name}', player.name).replace('{level}', String(player.level)); }

  /** One frame, at one moment for everybody. */
  draw(now: number): void {
    const { x, y, zoom, width, height } = this.camera(), canvas = this.canvas().nativeElement, ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    }
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0); context.clearRect(0, 0, width, height); context.beginPath();
    const place = (map: WorldMapPlayers, at: { x: number; y: number }) => {
      const spot = this.spots().get(map.mapId)!, left = ((spot.col + at.x) * TILE - x) * zoom, top = ((spot.row + at.y) * TILE - y) * zoom;
      context.moveTo(left + 3.5, top); context.arc(left, top, 3.5, 0, 2 * Math.PI);
      return { left, top };
    };
    for (const map of this.near()) for (let index = 0, rest = Math.min(MAX_WORLD_DOTS, map.total) - map.online.length; index < rest; index++) place(map, dotPosition(`${map.mapId}:${index}`, now));
    const buttons = this.host.querySelectorAll<HTMLElement>('.face');
    this.people().forEach(({ player, map, rank }, index) => {
      const { left, top } = place(map, rank === null ? dotPosition(player.characterId, now) : groupPosition(player.partyId!, rank, now));
      // Not on the page yet: the list changed and Angular draws it before the next frame.
      if (buttons[index]?.dataset['player'] === player.characterId) buttons[index].style.transform = `translate(${(left - FACE / 2).toFixed(1)}px, ${(top - FACE - 6).toFixed(1)}px)`;
    });
    context.fillStyle = '#fff'; context.strokeStyle = '#0009'; context.lineWidth = 1.5; context.stroke(); context.fill();
  }
}
