export interface MusicRegion { id: string; tracks: string[]; seekSeconds?: () => number }
export type MusicState = 'idle' | 'loading' | 'playing' | 'transitioning' | 'blocked' | 'retrying' | 'exhausted' | 'disposed';

interface Track {
  audio: HTMLAudioElement;
  generation: number;
  index: number;
  gain: number;
  disposed: boolean;
  starting: boolean;
  hasPlayed: boolean;
  failures: number;
  attempt: number;
  seek?: () => number;
  cleanup: Array<() => void>;
}
interface Fade {
  from: Track | null;
  to: Track | null;
  fromGain: number;
  toGain: number;
  start: number;
  duration: number;
}

/** Sole owner of music media. Effects and region selection stay with GameAudioService. */
export class MusicController {
  private phase: MusicState = 'idle';
  get state(): MusicState { return this.phase; }
  private region: MusicRegion | null = null;
  private generation = 0;
  private volume = 0;
  private current: Track | null = null;
  private pending: Track | null = null;
  private readonly instances = new Set<Track>();
  private readonly failedTracks = new Set<number>();
  private firstTrack = true;
  private fade: Fade | null = null;
  private frame = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private blocked: Track | null = null;
  private listening = false;
  private readonly retryDelays = [250, 500, 1000];

  constructor(private readonly base = '/assets/sounds/') {}

  update(region: MusicRegion | null): void {
    if (this.phase === 'disposed') return;
    this.listen();
    if ((region?.id ?? '') === (this.region?.id ?? '')) {
      this.reconcileFade();
      // A retained outgoing track never recovers as if it belonged to the destination.
      if (this.phase === 'playing' && this.current?.audio.paused && !this.current.audio.ended && this.current.generation === this.generation) this.play(this.current);
      return;
    }
    ++this.generation;
    this.region = region;
    this.failedTracks.clear();
    this.firstTrack = true;
    this.cancelWork();
    this.stop(this.pending);
    // A pending resume was silent before this request. It cannot be retained:
    // its late play completion could otherwise wake an old region at full gain.
    if (this.current?.starting) this.stop(this.current);
    for (const track of this.instances) if (track !== this.current) this.stop(track);
    if (this.current) { this.current.gain = 1; this.applyVolume(this.current); }
    if (!region?.tracks.length) {
      this.region = null;
      if (this.current) this.beginFade(this.current, null, 850);
      else this.phase = 'idle';
      return;
    }
    this.startTrack(0);
  }

  setVolume(value: number): void {
    this.volume = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    this.reconcileFade();
    for (const track of this.instances) this.applyVolume(track);
  }

  destroy(): void {
    ++this.generation;
    this.cancelWork();
    for (const track of this.instances) this.stop(track);
    this.region = null;
    this.phase = 'disposed';
    if (this.listening) {
      document.removeEventListener('visibilitychange', this.onVisible);
      window.removeEventListener('online', this.onRecovery);
      this.listening = false;
    }
  }

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('online', this.onRecovery);
  }

  private readonly onVisible = () => { if (!document.hidden) this.onRecovery(); };
  private readonly onRecovery = () => {
    if (this.phase === 'disposed') return;
    this.reconcileFade();
    if (this.phase === 'exhausted' && this.region) {
      this.failedTracks.clear();
      this.startTrack(0);
    } else if (this.phase === 'playing' && this.current?.audio.paused && !this.current.audio.ended && this.current.generation === this.generation) this.play(this.current);
  };

  private startTrack(index: number): void {
    if (!this.region || this.pending || this.phase === 'disposed') return;
    const count = this.region.tracks.length;
    let selected = -1;
    for (let offset = 0; offset < count; offset++) {
      const candidate = (index + offset) % count;
      if (!this.failedTracks.has(candidate)) { selected = candidate; break; }
    }
    if (selected < 0) { this.phase = 'exhausted'; return; }
    const audio = new Audio(this.base + this.region.tracks[selected]);
    const track: Track = {
      audio, generation: this.generation, index: selected, gain: 0, disposed: false,
      starting: false, hasPlayed: false, failures: 0, attempt: 0, cleanup: [],
      seek: this.firstTrack ? this.region.seekSeconds : undefined,
    };
    this.pending = track;
    this.instances.add(track);
    audio.loop = false;
    audio.preload = 'auto';
    audio.volume = 0;
    this.on(track, 'ended', () => this.ended(track));
    this.on(track, 'error', () => this.failTrack(track));
    this.on(track, 'loadedmetadata', () => this.seek(track));
    this.play(track);
  }

  private on(track: Track, event: string, listener: () => void): void {
    track.audio.addEventListener(event, listener);
    track.cleanup.push(() => track.audio.removeEventListener(event, listener));
  }

  private owns(track: Track): boolean {
    return !track.disposed && track.generation === this.generation && (this.pending === track || this.current === track) && this.phase !== 'disposed';
  }

  private seek(track: Track): void {
    if (!track.seek || !this.owns(track) || track.audio.readyState < 1) return;
    const seconds = track.seek();
    const duration = track.audio.duration;
    if (seconds > .25 && !(Number.isFinite(duration) && seconds >= duration)) {
      try { track.audio.currentTime = seconds; } catch { return; /* Not seekable yet. */ }
    }
    if (track.hasPlayed) track.seek = undefined;
  }

  private play(track: Track): void {
    if (!this.owns(track) || track.starting) return;
    track.starting = true;
    this.phase = this.pending === track ? 'loading' : 'playing';
    const attempt = ++track.attempt;
    this.seek(track);
    this.clearStartupTimer();
    // A never-settling play promise must not hold the previous region forever.
    this.startupTimer = setTimeout(() => { this.startupTimer = null; if (this.owns(track) && track.attempt === attempt) this.failTrack(track); }, 15000);
    void track.audio.play().then(() => {
      if (!this.owns(track) || track.attempt !== attempt) { if (track.disposed) this.silence(track); return; }
      this.clearStartupTimer();
      track.starting = false;
      track.failures = 0;
      // Keep the seek until metadata arrives, even if play resolves first.
      track.hasPlayed = true;
      this.seek(track);
      this.unbindGesture();
      if (this.pending === track) {
        // Failed allocations must not consume the event join point. Natural
        // playlist loops start from zero after the first successful playback.
        this.firstTrack = false;
        const previous = this.current;
        this.pending = null;
        this.current = track;
        this.beginFade(previous, track, previous ? 850 : 900);
      } else {
        this.beginFade(null, track, 900);
      }
    }, error => {
      if (!this.owns(track) || track.attempt !== attempt) { if (track.disposed) this.silence(track); return; }
      this.clearStartupTimer();
      track.starting = false;
      if (error?.name === 'NotAllowedError') {
        this.phase = 'blocked';
        this.blocked = track;
        document.addEventListener('pointerdown', this.onGesture, true);
        document.addEventListener('pointerup', this.onGesture, true);
        document.addEventListener('touchend', this.onGesture, true);
        document.addEventListener('keydown', this.onGesture, true);
      } else if (error?.name === 'NotSupportedError' || track.audio.error) this.failTrack(track);
      else {
        const delay = this.retryDelays[track.failures++];
        if (delay === undefined) { this.failTrack(track); return; }
        this.phase = 'retrying';
        this.retryTimer = setTimeout(() => { this.retryTimer = null; this.play(track); }, delay);
      }
    });
  }

  private readonly onGesture = (event: Event) => {
    // Mouse activation is on press; touch/pen activation is on release.
    // https://html.spec.whatwg.org/multipage/interaction.html#activation-triggering-input-event
    if (event instanceof PointerEvent && (event.type === 'pointerdown') !== (event.pointerType === 'mouse')) return;
    const track = this.blocked;
    this.unbindGesture();
    if (track) this.play(track);
  };

  private unbindGesture(): void {
    document.removeEventListener('pointerdown', this.onGesture, true);
    document.removeEventListener('pointerup', this.onGesture, true);
    document.removeEventListener('touchend', this.onGesture, true);
    document.removeEventListener('keydown', this.onGesture, true);
    this.blocked = null;
  }

  private failTrack(track: Track): void {
    if (!this.owns(track)) { this.stop(track); return; }
    this.failedTracks.add(track.index);
    this.cancelWork();
    this.stop(track);
    // Retire any outgoing side of a cancelled fade; only the retained current may survive.
    for (const other of this.instances) if (other !== this.current) this.stop(other);
    this.startTrack(track.index + 1);
  }

  private ended(track: Track): void {
    const advance = this.current === track && this.owns(track) && !this.pending;
    this.stop(track);
    if (advance) {
      this.cancelWork();
      for (const other of this.instances) this.stop(other);
      this.failedTracks.clear();
      this.startTrack(track.index + 1);
    }
  }

  private beginFade(from: Track | null, to: Track | null, duration: number): void {
    this.cancelFade();
    for (const track of this.instances) if (track !== from && track !== to) this.stop(track);
    this.fade = { from, to, fromGain: from?.gain ?? 0, toGain: to?.gain ?? 0, start: performance.now(), duration };
    this.phase = 'transitioning';
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = () => { this.frame = 0; this.reconcileFade(); };

  private reconcileFade(): void {
    const fade = this.fade;
    if (!fade) return;
    const progress = Math.min(1, Math.max(0, (performance.now() - fade.start) / fade.duration));
    if (fade.from && !fade.from.disposed) { fade.from.gain = fade.fromGain * (1 - progress); this.applyVolume(fade.from); }
    if (fade.to && !fade.to.disposed) { fade.to.gain = fade.toGain + (1 - fade.toGain) * progress; this.applyVolume(fade.to); }
    if (progress === 1) {
      this.cancelFade();
      this.stop(fade.from);
      this.phase = this.pending ? 'loading' : this.current ? 'playing' : 'idle';
    } else if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private applyVolume(track: Track): void { track.audio.volume = track.disposed ? 0 : this.volume * track.gain; }
  private silence(track: Track): void {
    track.audio.volume = 0;
    track.audio.pause();
  }
  private stop(track: Track | null): void {
    if (!track) return;
    track.disposed = true;
    ++track.attempt;
    this.silence(track);
    for (const cleanup of track.cleanup) cleanup();
    track.cleanup = [];
    // Unload retired media, including a play request still waiting for the network.
    track.audio.removeAttribute?.('src');
    track.audio.load?.();
    this.instances.delete(track);
    if (this.current === track) this.current = null;
    if (this.pending === track) this.pending = null;
  }
  private cancelFade(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.fade = null;
  }
  private clearStartupTimer(): void {
    if (this.startupTimer !== null) clearTimeout(this.startupTimer);
    this.startupTimer = null;
  }
  private cancelWork(): void {
    this.cancelFade();
    this.clearStartupTimer();
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.unbindGesture();
  }
}
