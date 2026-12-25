/**
 * The battle's effect sounds that are playing now, the loops included. At most MAX_BATTLE_VOICES of them: when full, the
 * least important and oldest gives way. Interface sounds, the crowd and the music never enter here.
 */
export const MAX_BATTLE_VOICES = 8;
/** Whose sound it is: the player's own character, its target, its party, anyone else. */
export const VOICE_RANK = { others: 0, party: 1, target: 2, own: 3 } as const;

export type LoopSource = 'solo' | 'shared' | 'tournament' | 'preview';

/** A sound held while something lasts: `instance` says what (`c:actor` a channel, `p:id` a projectile). */
export interface LoopTag { source: LoopSource; battleId: string; instance: string; sound: string }

interface Voice { audio: HTMLAudioElement; rank: number; loop?: LoopTag }

export class BattleVoices {
  /** Oldest first. */
  private voices: Voice[] = [];

  /** `dropped`: told of each sound stopped here, which will never report an end of its own. */
  constructor(private readonly dropped: (audio: HTMLAudioElement) => void = () => {}) {}

  /** Takes a place for this sound, stopping another if need be. False: everything playing matters more, so it is dropped. */
  claim(audio: HTMLAudioElement, rank: number, loop?: LoopTag): boolean {
    if (this.voices.length >= MAX_BATTLE_VOICES) {
      const ownLoop = (voice: Voice) => !!voice.loop && voice.rank === VOICE_RANK.own;
      // `sort` is stable: among equals the oldest comes first.
      const victim = this.voices.filter((voice) => !ownLoop(voice)).sort((a, b) => a.rank - b.rank)[0];
      const never = !!loop && rank === VOICE_RANK.own;
      if (victim && (never || victim.rank <= rank)) this.drop((voice) => voice === victim);
      else if (!never) return false;
    }
    this.voices.push({ audio, rank, ...(loop ? { loop } : {}) });
    return true;
  }

  /** A sound that ended by itself. */
  release(audio: HTMLAudioElement): void {
    this.voices = this.voices.filter((voice) => voice.audio !== audio);
  }

  drop(match: (voice: Voice) => boolean): void {
    const gone = this.voices.filter(match);
    if (!gone.length) return;
    this.voices = this.voices.filter((voice) => !gone.includes(voice));
    for (const { audio } of gone) {
      try { audio.pause(); } catch { /* A dead element has nothing to stop. */ }
      this.dropped(audio);
    }
  }

  dropLoops(match: (loop: LoopTag) => boolean = () => true): void {
    this.drop((voice) => !!voice.loop && match(voice.loop));
  }

  loops(): Array<LoopTag & { audio: HTMLAudioElement }> {
    return this.voices.flatMap((voice) => (voice.loop ? [{ ...voice.loop, audio: voice.audio }] : []));
  }

  get size(): number { return this.voices.length; }
}
