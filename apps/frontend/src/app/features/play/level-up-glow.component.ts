import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CharacterStore } from '../../core/game.store';
import { LevelUpStore } from '../../core/level-up.store';
import { LocaleService } from '../../core/locale.service';

/** As long as the light on the body (level-up-layer.ts). */
const LEVEL_UP_MS = 2600;

/** The light of my own level up, over the portrait: the same pillar, rings and number the arena and the town show in 3D. */
@Component({
  selector: 'app-level-up-glow', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (one of shown(); track one.id) {
      <div class="level-up" aria-hidden="true"><i class="pillar"></i><i class="ring"></i><i class="ring"></i><i class="ring"></i></div>
      <strong role="status">{{ locale.t('Level {n}').replace('{n}', '' + one.level) }}</strong>
    }`,
  styles: [`
    :host { position: absolute; inset: 0; z-index: 3; overflow: hidden; pointer-events: none; }
    .level-up { position: absolute; inset: 0; }
    .pillar { position: absolute; left: 19%; bottom: 0; width: 62%; height: 120%; transform-origin: bottom; mix-blend-mode: screen; opacity: 0;
      background: linear-gradient(90deg, transparent, #ffd97a99 25%, #fff8dc 50%, #ffd97a99 75%, transparent); animation: level-pillar 2.6s ease-out forwards; }
    .ring { position: absolute; left: 10%; bottom: 5%; width: 80%; height: 30px; box-sizing: border-box; border: 3px solid #ffe08a; border-radius: 50%;
      box-shadow: 0 0 18px #ffb93a, inset 0 0 14px #ffb93a; opacity: 0; animation: level-ring 1.3s ease-out both; }
    .ring:nth-child(3) { animation-delay: .33s; }
    .ring:nth-child(4) { animation-delay: .66s; }
    strong { position: absolute; top: 9%; left: 0; right: 0; text-align: center; color: #fff3c4; font: 600 21px Cinzel, Georgia, serif; letter-spacing: 0;
      text-shadow: 0 0 12px #ff9d1e, 0 2px 3px #000; opacity: 0; animation: level-text 2.4s ease-out .15s; }
    @keyframes level-pillar { 0% { opacity: 0; transform: scaleY(0); } 14% { opacity: 1; transform: none; } 55% { opacity: .75; } 100% { opacity: 0; transform: scaleX(.25); } }
    @keyframes level-ring { 0% { opacity: 0; transform: none; } 15% { opacity: 1; } 100% { opacity: 0; transform: translateY(-210px) scale(.55); } }
    @keyframes level-text { 0% { opacity: 0; transform: translateY(14px); } 18%, 75% { opacity: 1; transform: none; } 100% { opacity: 0; } }
    @keyframes level-light { 15%, 70% { opacity: .5; } }
    @media (prefers-reduced-motion: reduce) { .ring { display: none; } .pillar { animation-name: level-light; } }
  `],
})
export class LevelUpGlowComponent {
  protected readonly locale = inject(LocaleService);
  /** At most one; a new id starts the animation again. */
  protected readonly shown = signal<ReadonlyArray<{ id: number; level: number }>>([]);
  private count = 0;

  constructor() {
    const me = inject(CharacterStore);
    let timer: ReturnType<typeof setTimeout> | undefined;
    inject(LevelUpStore).happened$.pipe(takeUntilDestroyed()).subscribe(({ characterId, level }) => {
      if (characterId !== me.character()?.id) return;
      this.shown.set([{ id: ++this.count, level }]);
      clearTimeout(timer);
      timer = setTimeout(() => this.shown.set([]), LEVEL_UP_MS);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
