import { battleTickAt } from './battle-timing';
import { MusicController, MusicRegion } from './music-controller';
import { Injectable, NgZone, computed, inject, signal } from '@angular/core';

/** Between the hit sounds of a Double Strike's two blows. */
export const DOUBLE_HIT_GAP_MS = 150;

type SoundName =
  | 'arrow_hit_1' | 'bash' | 'dagger_hit_1' | 'enemy_hit_1' | 'enemy_hit_2'
  | 'eGem' | 'eat' | 'fatherMarcelus' | 'heal' | 'fire_hit_1' | 'fire_hit_2'
  | 'greatsword_hit_1' | 'hand_hit_1' | 'levelUp' | 'light_hit_1'
  | 'npcDialogue' | 'poisonApply' | 'poisonDamage' | 'questAccepted'
  | 'questCompleted' | 'respec' | 'refineFail' | 'refineSuccess' | 'rod_hit_1'
  | 'staff_hit_1' | 'sword_hit_1' | 'potion_drink' | 'flee' | 'foodCooked' | 'gather'
  | 'boughtItemFromNpc' | 'soldItemToNpc' | 'putInStorage' | 'takeFromStorage' | 'postItemOnMarket'
  | 'use_fairy_in_a_bottle' | 'use_tonic' | 'mailInbox' | 'saveTown' | 'pot_shatter'
  | 'fauna_cluck' | 'fauna_squawk' | 'fauna_bark' | 'fauna_meow' | 'fauna_macaw_scream'
  | 'fauna_monkey_scream' | 'fauna_monkey_hoot' | 'fauna_monkey_chatter'
  | SkillSoundName | CrowdSoundName | BombSoundName;

/** The tournament crowd (assets/sounds/tournament/crowd): two takes of each reaction, one picked at random. */
const CROWD_SOUND_NAMES = ['crowd_bed_a', 'crowd_bed_b', 'crowd_crit_a', 'crowd_crit_b', 'crowd_ko_a', 'crowd_ko_b', 'crowd_swell_a', 'crowd_swell_b', 'crowd_aoe'] as const;
type CrowdSoundName = typeof CROWD_SOUND_NAMES[number];
/** Loudness of the murmur under a match, against the effects volume. */
const CROWD_BED_VOLUME = 0.35;

/** The approved skill sounds (tools/arena-assets/sounds/prepare-sounds.mjs → assets/sounds/tournament/skills). */
const SKILL_SOUND_NAMES = ['power_strike', 'heavy_swing_whoosh', 'heavy_swing_impact', 'blinkstrike', 'violent_shot_release', 'violent_shot_hit',
  'fire_blast_impact', 'fire_blast_explosion', 'light_of_heaven', 'wisp_flow', 'war_cry', 'magic_barrier', 'burn'] as const;
type SkillSoundName = typeof SKILL_SOUND_NAMES[number];

/** What a skill sounds like when it resolves: one or two layers (e.g. a whoosh, then the impact). */
const SKILL_SOUNDS: Record<string, ReadonlyArray<{ sound: SkillSoundName; delayMs: number }>> = {
  power_strike: [{ sound: 'power_strike', delayMs: 0 }],
  heavy_swing: [{ sound: 'heavy_swing_whoosh', delayMs: 0 }, { sound: 'heavy_swing_impact', delayMs: 120 }],
  blinkstrike: [{ sound: 'blinkstrike', delayMs: 0 }],
  violent_shot: [{ sound: 'violent_shot_release', delayMs: 0 }, { sound: 'violent_shot_hit', delayMs: 250 }],
  fire_blast: [{ sound: 'fire_blast_impact', delayMs: 0 }, { sound: 'fire_blast_explosion', delayMs: 90 }],
  light_of_heaven: [{ sound: 'light_of_heaven', delayMs: 0 }],
  wisp_flow: [{ sound: 'wisp_flow', delayMs: 0 }],
  war_cry: [{ sound: 'war_cry', delayMs: 0 }],
  magic_barrier: [{ sound: 'magic_barrier', delayMs: 0 }],
};
/**
 * A bomb from the stands (tournament sudden death, approved 2026-12-15 — assets/sounds/tournament/bomb): a dry thud as it
 * lands, a steam-hiss fuse looped until it blows, the blast. No alert tick.
 */
const BOMB_SOUND_NAMES = ['bomb_land', 'bomb_fuse', 'bomb_blast'] as const;
type BombSoundName = typeof BOMB_SOUND_NAMES[number];
/** The landing thud sits under the blast. */
const BOMB_LAND_VOLUME = 0.75;
/** The fuse's hiss (a loud, evened-out loop) against the effects volume: one bomb, each more up to BOMB_FUSE_MAX_BOMBS. */
const BOMB_FUSE_VOLUME = 0.22;
const BOMB_FUSE_STEP = 0.07;
const BOMB_FUSE_MAX_BOMBS = 3;
/** Burn applied to several fighters at once, or an area skill's event per foe, is one sound. */
const BURN_REPEAT_MS = 200;

/** The party's shared battle as the viewer hears it (null battle or self: not in a party battle). */
export interface SharedBattleAudioSource {
  battle(): { id: string; startAt: string; endAt: string; snapshot: { actors: Array<{ id: string; kind: string }>; tickDurationMs?: number }; log: { events?: Array<{ tick: number; actorId: string; targetIds: string[]; action: string; payload?: Record<string, any> }> } } | null;
  selfId(): string | null;
  /** The viewer's equipped weapon types (bow, sword…): which hit sound their blows make. */
  selfWeaponTypes(): string[];
  /** Any character's weapon types in the current party battle (an ally's blows sound like their weapon). */
  weaponTypesOf?(actorId: string): string[];
}

/** A town event playing over the region's music (see TownStore.eventMusic). */
export interface EventMusicSource { eventMusic(): { key: string; startsAt: number; now: number } | null }

/** Smashing Spree (Quebra-Quebra) music: replaces the town's tracks from the start of the event to its end. */
export const EVENT_MUSIC_TRACK = 'new_packs/7/eventMusic.mp3';

/** Bronze-bell partials: [frequency ratio to the strike note, level, decay seconds]. */
const CHURCH_BELL_PARTIALS: ReadonlyArray<[number, number, number]> = [
  [0.5, 0.35, 5.5], [1, 0.5, 4], [1.183, 0.32, 3.2], [1.506, 0.22, 2.4], [2, 0.3, 2.2], [2.514, 0.14, 1.6], [2.662, 0.1, 1.3], [3.011, 0.08, 1.1], [4.166, 0.05, 0.7],
];

@Injectable({ providedIn: 'root' })
export class GameAudioService {
  /** Null when constructed outside dependency injection (unit tests). */
  private readonly zone: NgZone | null = (() => { try { return inject(NgZone); } catch { return null; } })();
  private readonly base = '/assets/sounds/';
  private bellContext: AudioContext | null = null;
  private readonly volumeStorageKey = 'nanommo:game-audio-volume';
  private readonly mutedStorageKey = 'nanommo:game-audio-muted';
  private readonly effectsVolumeStorageKey = 'nanommo:game-audio-effects-volume';
  private readonly musicVolumeStorageKey = 'nanommo:game-audio-music-volume';
  private readonly effectsMutedStorageKey = 'nanommo:game-audio-effects-muted';
  private readonly musicMutedStorageKey = 'nanommo:game-audio-music-muted';
  readonly volume = signal(this.readStoredVolume());
  readonly muted = signal(this.readStoredMuted());
  readonly effectsVolume = signal(this.readStoredNumber(this.effectsVolumeStorageKey, 1));
  readonly musicVolume = signal(this.readStoredNumber(this.musicVolumeStorageKey, 1));
  readonly effectsMuted = signal(this.readStoredBoolean(this.effectsMutedStorageKey));
  readonly musicMuted = signal(this.readStoredBoolean(this.musicMutedStorageKey));
  readonly musicGain = computed(() => this.muted() || this.musicMuted() ? 0 : this.volume() * this.musicVolume());
  private readonly playingEffects = new Set<HTMLAudioElement>();
  private readonly pendingEffects = new Set<ReturnType<typeof setTimeout>>();
  private tournamentActive = false;
  private crowdBed: HTMLAudioElement | null = null;
  /** One hiss for every bomb burning on the ground (see setBombFuses). */
  private bombFuse: HTMLAudioElement | null = null;
  private burningBombs = 0;
  /** The bombs already heard (landed, blown) in the match `bombSoundsBattleId`: `${action}:${bombId}`. */
  private readonly bombSoundsPlayed = new Set<string>();
  private bombSoundsBattleId = '';
  private musicController = new MusicController(this.base);
  private eventMusic: EventMusicSource | null = null;
  private lastEnemyHit: SoundName = 'enemy_hit_2';
  private started = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastBattleId = '';
  private lastBattleTick = -1;
  private lastBattleEventIndex = -1;
  private shared: SharedBattleAudioSource | null = null;
  private lastSharedBattleId = '';
  private lastSharedEventIndex = -1;
  private seenResolvedId = '';
  private previousLevel: number | null = null;
  private readonly battleItemSoundCounts = new Map<string, Map<string, number>>();
  private lastBurnAt = -Infinity;
  /** An area skill reports one event per foe hit: one sound per cast. */
  private readonly lastSkillAt = new Map<string, number>();

  private readStoredVolume(): number {
    try {
      const stored = localStorage.getItem(this.volumeStorageKey);
      if (stored === null) return 0.7;
      const value = Number(stored);
      return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.7;
    } catch { return 0.7; }
  }

  private readStoredNumber(key: string, fallback: number): number {
    try { const raw = localStorage.getItem(key); if (raw === null) return fallback; const value = Number(raw); return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback; } catch { return fallback; }
  }

  private readStoredBoolean(key: string): boolean {
    try { return localStorage.getItem(key) === 'true'; } catch { return false; }
  }

  private readStoredMuted(): boolean {
    try {
      const stored = localStorage.getItem(this.mutedStorageKey);
      if (stored !== null) return stored === 'true';
      return this.volume() === 0;
    } catch { return this.volume() === 0; }
  }

  private persistAudioSettings(): void {
    try {
      localStorage.setItem(this.volumeStorageKey, String(this.volume()));
      localStorage.setItem(this.mutedStorageKey, String(this.muted()));
    } catch { /* Audio still works when browser storage is unavailable. */ }
  }

  play(name: SoundName): void {
    if (this.muted() || this.effectsMuted()) return;
    const audio = new Audio(this.base + this.fileName(name));
    audio.preload = 'auto';
    audio.volume = this.volume() * this.effectsVolume();
    this.playEffect(audio);
  }

  /** An effect at a relative loudness (0–1, e.g. distance falloff) and playback rate (pitch variation). */
  playAt(name: SoundName, opts: { volume: number; rate: number }): void {
    if (this.muted() || this.effectsMuted()) return;
    const audio = new Audio(this.base + this.fileName(name));
    audio.preload = 'auto';
    audio.volume = Math.max(0, Math.min(1, this.volume() * this.effectsVolume() * opts.volume));
    audio.playbackRate = opts.rate;
    (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
    this.playEffect(audio);
  }

  /**
   * One strike of a church bell, synthesised (no sample): inharmonic partials of a bronze bell (hum, prime,
   * tierce, quint, nominal…) with long exponential decays, on the effects channel. `volume` 0–1 is relative.
   */
  playChurchBell(volume = 0.5): void {
    if (this.muted() || this.effectsMuted()) return;
    const gainValue = Math.max(0, Math.min(1, this.volume() * this.effectsVolume() * volume));
    if (gainValue <= 0) return;
    const Ctx = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    try {
      this.bellContext ??= new Ctx();
      const ctx = this.bellContext;
      // A context made before any click starts suspended; resume() succeeds once the page has had a gesture.
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      const t0 = ctx.currentTime + 0.02;
      const master = ctx.createGain();
      master.gain.value = gainValue * 0.4; // the partials' levels add up to ~2
      master.connect(ctx.destination);
      const fundamental = 233; // ~B♭3: a small village bell
      for (const [ratio, level, decay] of CHURCH_BELL_PARTIALS) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = fundamental * ratio;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(level, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
        osc.connect(g).connect(master);
        osc.start(t0);
        osc.stop(t0 + decay + 0.05);
      }
    } catch { /* No audio device or a blocked context: the bell is silent. */ }
  }

  private playEffect(audio: HTMLAudioElement): void {
    this.playingEffects.add(audio);
    const release = () => {
      this.playingEffects.delete(audio);
      audio.removeEventListener('ended', release);
      audio.removeEventListener('error', release);
    };
    audio.addEventListener('ended', release);
    audio.addEventListener('error', release);
    void audio.play().catch(release);
  }

  private stopEffects(): void {
    for (const audio of this.playingEffects) audio.pause();
    this.playingEffects.clear();
    for (const timer of this.pendingEffects) clearTimeout(timer);
    this.pendingEffects.clear();
  }

  private fileName(name: SoundName): string {
    const files: Record<SoundName, string> = {
      arrow_hit_1: 'arrow_hit_1.wav', bash: 'bash.wav', dagger_hit_1: 'dagger_hit_1.wav',
      enemy_hit_1: 'enemy_hit_1.wav', enemy_hit_2: 'enemy_hit_2.wav', eGem: 'eGem.mp3',
      eat: 'eat.mp3', fatherMarcelus: 'fatherMarcelus.mp3', fire_hit_1: 'fire_hit_1.wav',
      fire_hit_2: 'fire_hit_2.wav', greatsword_hit_1: 'greatsword_hit_1.wav',
      hand_hit_1: 'hand_hit_1.wav', levelUp: 'levelUp.mp3', light_hit_1: 'light_hit_1.wav',
      npcDialogue: 'npcDialogue.mp3', poisonApply: 'poisonApply.mp3',
      poisonDamage: 'poisonDamage.mp3', questAccepted: 'questAccepted.mp3',
      questCompleted: 'questCompleted.mp3', respec: 'respec.mp3', refineFail: 'refineFail.mp3',
      refineSuccess: 'refineSuccess.mp3', rod_hit_1: 'rod_hit_1.wav',
      staff_hit_1: 'staff_hit_1.wav', sword_hit_1: 'sword_hit_1.wav',
      potion_drink: 'potion_drink.mp3', flee: 'flee.mp3',
      foodCooked: 'new_packs/2/foodCooked.mp3', gather: 'new_packs/2/gather.mp3',
      boughtItemFromNpc: 'new_packs/2/boughtItemFromNpc.mp3',
      soldItemToNpc: 'new_packs/2/soldItemToNpc.ogg',
      putInStorage: 'new_packs/2/putInStorage.ogg',
      takeFromStorage: 'new_packs/2/takeFromStorage.ogg',
      postItemOnMarket: 'new_packs/2/postItemOnMarket.ogg',
      use_fairy_in_a_bottle: 'new_packs/3/useFarieInABottle.mp3',
      use_tonic: 'new_packs/3/useTonic.mp3',
      mailInbox: 'new_packs/4/mailInbox.mp3',
      saveTown: 'new_packs/5/save.mp3', pot_shatter: 'new_packs/7/potShatter.wav',
      fauna_cluck: 'fauna_cluck.mp3', fauna_squawk: 'fauna_squawk.mp3', fauna_bark: 'fauna_bark.mp3',
      fauna_meow: 'fauna_meow.mp3', fauna_macaw_scream: 'fauna_macaw_scream.mp3', fauna_monkey_scream: 'fauna_monkey_scream.mp3',
      fauna_monkey_hoot: 'fauna_monkey_hoot.mp3', fauna_monkey_chatter: 'fauna_monkey_chatter.mp3',
      heal: 'new_packs/7/heal.mp3',
      ...Object.fromEntries(SKILL_SOUND_NAMES.map((n) => [n, `tournament/skills/${n}.webm`])) as Record<SkillSoundName, string>,
      ...Object.fromEntries(BOMB_SOUND_NAMES.map((n) => [n, `tournament/bomb/${n.slice('bomb_'.length)}.webm`])) as Record<BombSoundName, string>,
      ...Object.fromEntries(CROWD_SOUND_NAMES.map((n) => [n, `tournament/crowd/${n.slice('crowd_'.length)}.webm`])) as Record<CrowdSoundName, string>,
    };
    return files[name];
  }

  setVolume(value: number, channel: 'general' | 'effects' | 'music' = 'general'): void {
    const next = Math.max(0, Math.min(1, Number(value)));
    if (channel === 'effects') {
      this.effectsVolume.set(next); this.effectsMuted.set(next === 0);
      try { localStorage.setItem(this.effectsVolumeStorageKey, String(next)); localStorage.setItem(this.effectsMutedStorageKey, String(this.effectsMuted())); } catch { }
      this.applyCrowdVolume();
      this.applyBombFuseVolume();
      return;
    }
    if (channel === 'music') {
      this.musicVolume.set(next); this.musicMuted.set(next === 0);
      try { localStorage.setItem(this.musicVolumeStorageKey, String(next)); localStorage.setItem(this.musicMutedStorageKey, String(this.musicMuted())); } catch { }
      this.applyMusicVolume();
      return;
    }
    this.volume.set(next); this.muted.set(next === 0); this.persistAudioSettings();
    this.applyMusicVolume();
    this.applyCrowdVolume();
    this.applyBombFuseVolume();
  }

  toggleMute(channel: 'general' | 'effects' | 'music' = 'general'): void {
    if (channel === 'effects' || channel === 'music') {
      const muted = channel === 'effects' ? this.effectsMuted : this.musicMuted;
      const volume = channel === 'effects' ? this.effectsVolume : this.musicVolume;
      const key = channel === 'effects' ? this.effectsMutedStorageKey : this.musicMutedStorageKey;
      const nextMuted = !muted(); muted.set(nextMuted);
      if (volume() <= 0 && !nextMuted) volume.set(0.38);
      try { localStorage.setItem(key, String(nextMuted)); localStorage.setItem(channel === 'effects' ? this.effectsVolumeStorageKey : this.musicVolumeStorageKey, String(volume())); } catch { }
      if (channel === 'music') {
        this.applyMusicVolume();
      }
      this.applyCrowdVolume();
      this.applyBombFuseVolume();
      return;
    }
    if (this.muted()) { this.volume.set(this.volume() > 0 ? this.volume() : 0.38); this.muted.set(false); }
    else this.muted.set(true);
    this.persistAudioSettings(); this.applyMusicVolume();
    this.applyCrowdVolume();
    this.applyBombFuseVolume();
  }

  private applyMusicVolume(): void {
    this.musicController.setVolume(this.musicGain());
  }

  start(characterStore: any, battleStore: any, inventoryStore: any, eventMusic: EventMusicSource | null = null, shared: SharedBattleAudioSource | null = null): void {
    if (this.started) return;
    this.started = true;
    if (this.musicController.state === 'disposed') this.musicController = new MusicController(this.base);
    this.applyMusicVolume();
    this.eventMusic = eventMusic;
    this.shared = shared;
    // start() is called before the first map poll. Do not launch a competing
    // asynchronous stop/fade here: updateMusic owns the initial region transition.
    this.previousLevel = characterStore.character()?.level ?? null;
    // 10 Hz audio poll: no view depends on it, so it must not trigger change detection.
    const outside = <T>(fn: () => T): T => (this.zone ? this.zone.runOutsideAngular(fn) : fn());
    this.timer = outside(() => setInterval(() => {
      const character = characterStore.character();
      if (!character) return;
      this.updateMusic(String(character.currentMapId ?? ''));
      const level = Number(character.level ?? 0);
      if (this.previousLevel !== null && level > this.previousLevel) this.play('levelUp');
      this.previousLevel = level;
      this.updateBattleAudio(battleStore);
      this.updateSharedBattleAudio();
      this.updateResolvedAudio(battleStore);
    }, 100));
  }

  setTournamentEffectsActive(active: boolean): void {
    if (this.tournamentActive === active) return;
    this.tournamentActive = active;
    if (!active) { this.stopEffects(); this.stopCrowd(); this.setBombFuses(0); this.bombSoundsPlayed.clear(); }
  }

  /**
   * The fuses of the bombs burning on the ground now (the match's audio timer says how many, from landing to the blast or
   * the end of the match). They share one looping hiss, a little louder for each bomb up to three: late in sudden death a
   * bomb lands every second and several burn at once, and one loop per bomb would pile up. 0 stops it.
   */
  setBombFuses(burning: number): void {
    this.burningBombs = this.tournamentActive ? Math.max(0, Math.floor(burning)) : 0;
    if (this.burningBombs === 0) {
      this.bombFuse?.pause();
      this.bombFuse = null;
      return;
    }
    if (!this.bombFuse) {
      const fuse = new Audio(this.base + this.fileName('bomb_fuse'));
      fuse.loop = true;
      fuse.preload = 'auto';
      this.bombFuse = fuse;
      this.applyBombFuseVolume();
      void fuse.play().catch(() => { /* Autoplay can be refused until the spectator interacts. */ });
      return;
    }
    this.applyBombFuseVolume();
  }

  private applyBombFuseVolume(): void {
    if (!this.bombFuse) return;
    const level = BOMB_FUSE_VOLUME + BOMB_FUSE_STEP * (Math.min(this.burningBombs, BOMB_FUSE_MAX_BOMBS) - 1);
    this.bombFuse.volume = this.muted() || this.effectsMuted() ? 0 : Math.max(0, Math.min(1, this.volume() * this.effectsVolume() * level));
  }

  /** The murmur of the stands under a match (one of two takes), looping until the spectator leaves. */
  startCrowd(take: 'a' | 'b'): void {
    if (!this.tournamentActive) return;
    const src = this.base + this.fileName(take === 'a' ? 'crowd_bed_a' : 'crowd_bed_b');
    if (this.crowdBed?.src.endsWith(src)) return;
    this.stopCrowd();
    const bed = new Audio(src);
    bed.loop = true;
    bed.preload = 'auto';
    this.crowdBed = bed;
    this.applyCrowdVolume();
    void bed.play().catch(() => { /* Autoplay can be refused until the spectator interacts. */ });
  }

  stopCrowd(): void {
    this.crowdBed?.pause();
    this.crowdBed = null;
  }

  /** A reaction of the stands: a cheer on a critical hit, a roar at a kill, a gasp at an area attack, a team cheer, applause at the result. */
  playCrowd(cue: 'crit' | 'ko' | 'aoe' | 'swell' | 'applause'): void {
    if (!this.tournamentActive) return;
    const take = Math.random() < 0.5 ? 'a' : 'b';
    // `ko_b` is the applause take (CREDITS.md: "Applause in a large hall").
    const name: CrowdSoundName = cue === 'aoe' ? 'crowd_aoe' : cue === 'applause' ? 'crowd_ko_b' : `crowd_${cue}_${take}`;
    this.playAt(name, { volume: cue === 'swell' ? 0.7 : 0.8, rate: 1 });
  }

  private applyCrowdVolume(): void {
    if (!this.crowdBed) return;
    this.crowdBed.volume = this.muted() || this.effectsMuted() ? 0 : Math.max(0, Math.min(1, this.volume() * this.effectsVolume() * CROWD_BED_VOLUME));
  }

  playTournamentEvent(event: { action: string; payload?: Record<string, any> }, weaponTypes: string[], battleId = ''): void {
    if (!this.tournamentActive) return;
    // A bomb's thud as it lands and its blast: once per bomb of the match, however many one audio tick hands over at once
    // (a hidden tab's ~1/s timer, a stall): not the 200 ms rule, which would drop a bomb landing 1 s after another.
    const bombId = Number(event.payload?.['bombId']);
    if ((event.action === 'tournament_bomb_land' || event.action === 'tournament_bomb_blast') && Number.isFinite(bombId)) {
      if (battleId !== this.bombSoundsBattleId) { this.bombSoundsBattleId = battleId; this.bombSoundsPlayed.clear(); }
      const key = `${event.action}:${bombId}`;
      if (this.bombSoundsPlayed.has(key)) return;
      this.bombSoundsPlayed.add(key);
      if (event.action === 'tournament_bomb_blast') this.play('bomb_blast');
      else this.playAt('bomb_land', { volume: BOMB_LAND_VOLUME, rate: 1 });
      return;
    }
    this.playActorEvent(event, 'character', 'opponent', weaponTypes);
  }

  destroy(): void {
    this.started = false;
    this.tournamentActive = false;
    this.stopCrowd();
    this.setBombFuses(0);
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.eventMusic = null;
    this.shared = null;
    this.lastBattleId = '';
    this.lastBattleTick = -1;
    this.lastBattleEventIndex = -1;
    this.lastSharedBattleId = '';
    this.lastSharedEventIndex = -1;
    this.stopEffects();
    this.musicController.destroy();
  }

  /**
   * The music of where the character is: a live town event (only while the character is
   * in that town and the event runs) overrides the region. The event's id carries its key,
   * so arriving, leaving, coming back or the next event each switch tracks, and the track
   * starts at the event's elapsed time, so everyone in town hears the same moment.
   */
  private musicFor(mapId: string): MusicRegion | null {
    let event: ReturnType<EventMusicSource['eventMusic']> = null;
    try { event = this.eventMusic?.eventMusic() ?? null; } catch { event = null; }
    if (event) {
      const source = this.eventMusic!;
      const startsAt = event.startsAt;
      return {
        id: `event:${event.key}`, tracks: [EVENT_MUSIC_TRACK],
        seekSeconds: () => { const now = source.eventMusic()?.now ?? Date.now(); return Math.max(0, (now - startsAt) / 1000); },
      };
    }
    return this.regionFor(mapId);
  }

  private regionFor(mapId: string): MusicRegion | null {
    if (mapId.startsWith('map_green_grounds')) return { id: 'green-grounds', tracks: ['green-grounds.mp3', 'green-grounds_2.mp3', 'green-grounds_3.mp3'] };
    if (mapId.startsWith('map_menace_hills')) return { id: 'menace-hills', tracks: ['menace-hills.mp3', 'menace-hills_2.mp3', 'menace-hills_3.mp3'] };
    if (mapId.startsWith('map_sierra_village') || mapId === 'map_town') return { id: 'sierra-village', tracks: ['sierra-village.mp3'] };
    if (mapId.startsWith('map_ipora_beach')) return { id: 'ipora-beach', tracks: ['ipora-beach.mp3', 'ipora-beach_2.mp3'] };
    if (mapId.startsWith('map_kwaioua_taba')) return { id: 'kwaioua-taba', tracks: ['kwaioua-taba.mp3'] };
    if (mapId.startsWith('map_caete')) return { id: 'caete', tracks: ['caete.mp3', 'caete_2.mp3', 'caete_3.mp3'] };
    if (mapId.startsWith('map_forest_ruins')) return { id: 'forest-ruins', tracks: ['forest-ruins.mp3', 'forest-ruins_2.mp3', 'forest-ruins_3.mp3', 'forest-ruins_4.mp3'] };
    if (mapId === 'map_gods_bridge') return { id: 'gods-bridge', tracks: ['gods-bridge.mp3'] };
    if (mapId.startsWith('map_kwaioua_forest')) return { id: 'kwaioua-forest', tracks: ['kwaioua-forest.mp3', 'kwaioua-forest_2.mp3', 'kwaioua-forest_3.mp3'] };
    if (mapId === 'map_outpost') return { id: 'outpost', tracks: ['outpost.mp3'] };
    if (mapId.startsWith('map_wastelands')) return { id: 'wastelands', tracks: ['wastelands.mp3', 'wastelands_2.mp3', 'wastelands_3.mp3'] };
    if (mapId === 'map_aramaia_city') return { id: 'aramaia-city', tracks: ['aramaia-city.mp3'] };
    if (mapId === 'map_emperial_capital_caelum') return { id: 'caelum', tracks: ['caelum.mp3'] };
    return null;
  }

  private updateMusic(mapId: string): void {
    this.applyMusicVolume();
    this.musicController.update(this.musicFor(mapId));
  }

  private updateBattleAudio(battleStore: any): void {
    const entry = battleStore.active?.();
    if (!entry?.id || !entry.startAt || !entry.log) { this.lastBattleId = ''; this.lastBattleTick = -1; this.lastBattleEventIndex = -1; return; }
    const now = Date.now();
    const startAt = Date.parse(entry.startAt);
    if (!Number.isFinite(startAt) || now < startAt) return;
    const elapsedTick = battleTickAt(entry, now);
    if (elapsedTick === null) { this.lastBattleId = ''; this.lastBattleTick = -1; this.lastBattleEventIndex = -1; return; }
    const events: any[] = Array.isArray(entry.log?.events) ? entry.log.events : [];
    if (entry.id !== this.lastBattleId) {
      this.lastBattleId = entry.id;
      this.lastBattleTick = elapsedTick;
      this.lastBattleEventIndex = events.reduce((last, event, index) => Number(event?.tick ?? 0) < elapsedTick ? index : last, -1);
    }
    for (let i = this.lastBattleEventIndex + 1; i < events.length; i++) {
      const event = events[i];
      const tick = Number(event?.tick ?? 0);
      if (tick > elapsedTick) break;
      if (tick < this.lastBattleTick) { this.lastBattleEventIndex = i; continue; }
      this.playBattleEvent(event, entry);
      this.lastBattleEventIndex = i;
    }
    this.lastBattleTick = elapsedTick;
  }

  /**
   * Party battles (V2 log): every unit is heard, as in the tournament — my blows and items, my allies'
   * blows (with their own weapon's sound) and items, and every monster blow that lands on any of us.
   */
  private updateSharedBattleAudio(now = Date.now()): void {
    const battle = this.shared?.battle() ?? null;
    const selfId = this.shared?.selfId() ?? null;
    if (!battle || !selfId) { this.lastSharedBattleId = ''; this.lastSharedEventIndex = -1; return; }
    const startAt = Date.parse(battle.startAt), endAt = Date.parse(battle.endAt);
    if (!Number.isFinite(startAt) || now < startAt) return;
    const events = battle.log?.events ?? [];
    const elapsedTick = Math.floor((Math.min(now, Number.isFinite(endAt) ? endAt : now) - startAt) / (battle.snapshot.tickDurationMs ?? 500));
    if (battle.id !== this.lastSharedBattleId) {
      this.lastSharedBattleId = battle.id;
      // First seen over (a reload, a late snapshot): nothing to replay.
      this.lastSharedEventIndex = Number.isFinite(endAt) && now >= endAt ? events.length - 1 : events.reduce((last, event, index) => event.tick < elapsedTick ? index : last, -1);
    }
    const kinds = new Map(battle.snapshot.actors.map((actor) => [actor.id, actor.kind]));
    // Every party member is heard as "the character": their blows on monsters and the blows they take.
    const side = (id: string | undefined) => (kinds.get(String(id)) === 'monster' ? 'monster' : String(id).startsWith('servant:') ? 'servant' : 'character');
    const weaponsOf = (id: string) => (id === selfId ? this.shared!.selfWeaponTypes() : this.shared!.weaponTypesOf?.(id) ?? []);
    for (let i = this.lastSharedEventIndex + 1; i < events.length; i++) {
      const event = events[i];
      if (event.tick > elapsedTick) break;
      this.lastSharedEventIndex = i;
      this.playActorEvent(event, side(event.actorId), side(event.targetIds?.[0] ?? event.actorId), weaponsOf(String(event.actorId)), battle.id);
    }
  }

  private playActorEvent(
    event: { action: string; payload?: Record<string, any> },
    actor: string,
    target: string,
    weaponTypes: string[],
    battleId = '',
  ): void {
    const p = event.payload ?? {};
    this.playBattleEvent({
      actor, target,
      action: event.action === 'status_apply' ? 'status_applied' : event.action === 'status_tick' ? 'status_damage' : event.action,
      damage: p['damage'], hit: p['hit'], damageType: p['damageType'], skillId: p['skillId'] ?? p['sourceSkillId'],
      status: p['statusId'], itemId: p['itemId'], damageComponents: p['damageComponents'], reason: p['reason'],
    }, { id: battleId, log: { header: { characterSnapshot: { equippedWeaponTypes: weaponTypes } } } });
  }

  private playBattleEvent(event: any, entry: any): void {
    const actor = String(event?.actor ?? '');
    const action = String(event?.action ?? '');
    const skill = String(event?.skillId ?? event?.sourceSkillId ?? '').toLowerCase();
    const status = String(event?.status ?? event?.statusApplied ?? '').toLowerCase();
    const itemId = String(event?.itemId ?? '').toLowerCase();
    if ((action === 'status_applied' || action === 'status_stack_applied' || action === 'freeze_applied') && status === 'poison') {
      this.play('poisonApply'); return;
    }
    if (action === 'status_damage' && (status === 'poison' || skill.includes('poison'))) { this.play('poisonDamage'); return; }
    if ((action === 'status_applied' || action === 'status_stack_applied') && status === 'burn') {
      const now = Date.now();
      if (now - this.lastBurnAt >= BURN_REPEAT_MS) { this.lastBurnAt = now; this.play('burn'); }
      return;
    }
    // A bomb event without its id (playTournamentEvent dedupes the others per bomb): the 200 ms rule. The fuse is setBombFuses.
    if (action === 'tournament_bomb_land' || action === 'tournament_bomb_blast') {
      const now = Date.now();
      if (now - (this.lastSkillAt.get(action) ?? -Infinity) < BURN_REPEAT_MS) return;
      this.lastSkillAt.set(action, now);
      if (action === 'tournament_bomb_blast') this.play('bomb_blast');
      else this.playAt('bomb_land', { volume: BOMB_LAND_VOLUME, rate: 1 });
      return;
    }
    if (actor === 'character' && action === 'use_item') {
      this.playConsumedItemSound(itemId, String(entry?.id ?? ''));
      return;
    }
    // Silk Snare: the line snapping taut as it drags someone in.
    if (action === 'move' && event?.reason === 'pull') { this.play('heavy_swing_whoosh'); return; }
    if ((skill.includes('bash') || skill.includes('ground_slam')) && Number(event?.damage ?? 0) > 0) { this.play('bash'); return; }
    // A servant strikes and is struck like the monster it is.
    const foe = actor === 'monster' || actor === 'raid', onFoe = event?.target === 'monster' || event?.target === 'raid';
    if ((foe ? event?.target === 'character' || event?.target === 'servant' : actor === 'servant' && onFoe) && action !== 'status_damage' && event?.hit !== false && Number(event?.damage ?? 0) > 0) {
      this.lastEnemyHit = this.lastEnemyHit === 'enemy_hit_1' ? 'enemy_hit_2' : 'enemy_hit_1';
      this.play(this.lastEnemyHit); return;
    }
    // Skills with their own sound play it on whoever they land (self, an ally, a foe); a blocked Blink Strike is silent.
    if (actor === 'character' && action === 'use_skill' && SKILL_SOUNDS[skill]) {
      const now = Date.now();
      if (event?.reason !== 'blink_blocked' && now - (this.lastSkillAt.get(skill) ?? -Infinity) >= BURN_REPEAT_MS) {
        this.lastSkillAt.set(skill, now);
        this.playLayers(SKILL_SOUNDS[skill]);
      }
      return;
    }
    if (actor !== 'character' || (event?.target !== 'monster' && event?.target !== 'raid' && !(this.tournamentActive && event?.target === 'opponent'))) return;
    if (action === 'tournament_lightning' && Number(event?.damage ?? 0) > 0) { this.play('light_hit_1'); return; }
    if (action === 'use_skill') {
      if (skill.includes('fire_ball') || skill === 'fireball') { this.play('fire_hit_1'); return; }
      if (skill.includes('fire_blast') || skill === 'fireblast') { this.play('fire_hit_2'); return; }
      if (skill.includes('light_wisp') || skill === 'wisp_flow') { this.play('light_hit_1'); return; }
      if (skill.includes('bash') || skill.includes('ground_slam')) { this.play('bash'); return; }
      if (skill.includes('poison') || skill === 'monster_skill_scorpion_sting') { this.play('poisonApply'); return; }
    }
    if (action !== 'attack' && action !== 'use_skill') return;
    if (event?.hit === false || Number(event?.damage ?? 0) <= 0) return;
    const header = entry.log?.header?.characterSnapshot ?? {};
    const types: string[] = header.equippedWeaponTypes ?? [];
    const weapon = String(types.find((type: string) => !['shield', 'rune'].includes(type)) ?? '').toLowerCase();
    const sound: SoundName = weapon === 'greatsword' ? 'greatsword_hit_1'
      : weapon === 'dagger' ? 'dagger_hit_1'
      : weapon === 'bow' || event?.damageType === 'ranged' ? 'arrow_hit_1'
      : weapon === 'staff' ? 'staff_hit_1'
      : weapon === 'rod' ? 'rod_hit_1'
      : weapon === 'sword' ? 'sword_hit_1'
      : 'hand_hit_1';
    this.play(sound);
    // Double Strike lands two blows in one attack event (damageComponents): one hit sound per blow.
    const blows = Array.isArray(event?.damageComponents) ? event.damageComponents.length : 1;
    for (let blow = 1; blow < blows; blow++) {
      const timer = setTimeout(() => { this.pendingEffects.delete(timer); this.play(sound); }, blow * DOUBLE_HIT_GAP_MS);
      this.pendingEffects.add(timer);
    }
  }


  private playLayers(layers: ReadonlyArray<{ sound: SoundName; delayMs: number }>): void {
    for (const { sound, delayMs } of layers) {
      if (delayMs <= 0) { this.play(sound); continue; }
      const timer = setTimeout(() => { this.pendingEffects.delete(timer); this.play(sound); }, delayMs);
      this.pendingEffects.add(timer);
    }
  }

  private playConsumedItemSound(itemId: string, battleId = ''): void {
    let sound: SoundName | null = null;
    if (itemId.startsWith('food_')) sound = 'eat';
    else if (itemId === 'fairy_in_a_bottle') sound = 'use_fairy_in_a_bottle';
    else if (itemId.startsWith('tonic_')) sound = 'use_tonic';
    else if (itemId.startsWith('pot_') || itemId.startsWith('potion_') || itemId.startsWith('elixir_') || itemId.includes('potion')) sound = 'potion_drink';
    if (!sound) return;
    this.play(sound);
    if (battleId) {
      const counts = this.battleItemSoundCounts.get(battleId) ?? new Map<string, number>();
      counts.set(itemId, Number(counts.get(itemId) ?? 0) + 1);
      this.battleItemSoundCounts.set(battleId, counts);
    }
  }

  private updateResolvedAudio(battleStore: any): void {
    const resolved = battleStore.lastResolved?.();
    if (!resolved?.entryId || resolved.entryId === this.seenResolvedId) return;
    this.seenResolvedId = resolved.entryId;
    if (resolved.cancellationReason === 'flee') this.play('flee');
    for (const drop of resolved.drops ?? []) {
      const itemId = String((drop as any)?.itemId ?? '');
      if (itemId === 'bliss_stone' || itemId === 'divine_shard' || itemId === 'mat_bliss_stone' || itemId === 'mat_divine_shard') this.play('eGem');
    }
    const playedCounts = this.battleItemSoundCounts.get(String(resolved.entryId)) ?? new Map<string, number>();
    for (const consumed of resolved.itemsConsumed ?? []) {
      const itemId = String((consumed as any)?.itemId ?? '');
      const quantity = Math.max(0, Number((consumed as any)?.quantity ?? 1));
      const alreadyPlayed = Number(playedCounts.get(itemId) ?? 0);
      for (let i = alreadyPlayed; i < quantity; i++) this.playConsumedItemSound(itemId);
    }
    this.battleItemSoundCounts.delete(String(resolved.entryId));
  }
}
