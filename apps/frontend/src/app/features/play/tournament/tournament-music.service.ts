import { Injectable, NgZone, OnDestroy, effect, inject } from '@angular/core';
import { GameAudioService } from '../../../shared/game-audio.service';
import { MusicController } from '../../../shared/music-controller';

export const TOURNAMENT_RADIO = 'https://relay.rainwave.cc/game.mp3';
export const TOURNAMENT_CHAMPIONS_TRACK = '/assets/sounds/tournament/champions.mp3';

type TournamentMusicScene = 'radio' | 'champions';

@Injectable()
export class TournamentMusicService implements OnDestroy {
  private readonly audio = inject(GameAudioService);
  private readonly zone = inject(NgZone);
  private scene: TournamentMusicScene | null = null;
  private controller: MusicController | null = null;

  constructor() {
    effect(() => {
      const gain = this.audio.musicGain();
      this.zone.runOutsideAngular(() => this.controller?.setVolume(gain));
    });
  }

  setScene(scene: TournamentMusicScene | null): void {
    if (this.scene === scene) return;
    this.scene = scene;
    this.zone.runOutsideAngular(() => {
      // Close the old Icecast connection before switching. Returning to radio opens a live stream.
      this.controller?.destroy();
      this.controller = null;
      if (!scene) return;
      const controller = this.controller = new MusicController('');
      controller.setVolume(this.audio.musicGain());
      controller.update({ id: scene, tracks: [scene === 'champions' ? TOURNAMENT_CHAMPIONS_TRACK : TOURNAMENT_RADIO] });
    });
  }

  ngOnDestroy(): void {
    this.setScene(null);
  }
}
