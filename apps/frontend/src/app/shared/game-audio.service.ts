import { consumableSound } from './consumable-sound';
import { battleTickAt } from './battle-timing';
import { BattleVoices, LoopSource, VOICE_RANK } from './battle-voices';
import { MusicController, MusicRegion } from './music-controller';
import { LayerSound, MOMENT_SOUNDS, SKILL_SOUNDS, SOUND_FILES, STATUS_SOUNDS, SoundLayer } from './skill-sounds';
import { Injectable, NgZone, computed, inject, signal } from '@angular/core';

/** What can land a critical hit or miss. */
const BLOW_ACTIONS = ['attack', 'use_skill', 'splash'];

/** Between the hit sounds of a Double Strike's two blows. */
export const DOUBLE_HIT_GAP_MS = 150;

/** How long `preview` holds a loop. */
export const PREVIEW_LOOP_MS = 1500;

/** The match as the tournament screen knows it (ArenaBattle). */
export interface TournamentAudioBattle { id: string; startAtMs: number; endAtMs: number; tickMs: number; events: ReadonlyArray<HeldLogEvent>; selfId: string }

interface HeldLogEvent { tick: number; actorId: string; targetIds?: string[]; action: string; payload?: Record<string, any> }

/** What one battle has already sounded, so nothing is heard twice. */
interface BattleSoundState {
  /** `target:status` now on a fighter: only its first application sounds. */
  statuses: Set<string>;
  /** Skill each caster is casting, whose `cast` layers were already heard. */
  casts: Map<string, string>;
  fled: Set<string>;
  /** What each fighter's Magic Barrier can still take, and the tick it would end by itself. */
  barriers: Map<string, { left: number; endsAtTick: number }>;
  /** The foe the player's character is on. */
  targetId?: string;
}

/** The channels and projectiles still going at `tick`, by instance (`c:actor`, `p:projectile`). */
function heldAt(events: ReadonlyArray<HeldLogEvent>, tick: number): Map<string, { actorId: string; skillId: string }> {
  const open = new Map<string, { actorId: string; skillId: string }>();
  for (const event of events) {
    if (event.tick > tick) break;
    const p = event.payload ?? {}, actorId = String(event.actorId), skillId = String(p['skillId'] ?? '');
    if (event.action === 'channel_start') open.set(`c:${actorId}`, { actorId, skillId });
    else if (event.action === 'channel_end') open.delete(`c:${actorId}`);
    else if (event.action === 'projectile_start') open.set(`p:${p['projectileId']}`, { actorId, skillId });
    else if (event.action === 'projectile_end') open.delete(`p:${p['projectileId']}`);
    else if (event.action === 'ko' || event.action === 'flee_success') { for (const [key, held] of open) if (held.actorId === actorId) open.delete(key); }
    else if (event.action === 'tournament_restart') open.clear();
  }
  return open;
}

const APPLY_ACTIONS = ['status_applied', 'status_stack_applied', 'freeze_applied'];

type SoundName =
  | 'arrow_hit_1' | 'bash' | 'dagger_hit_1' | 'enemy_hit_1' | 'enemy_hit_2'
  | 'eGem' | 'eat' | 'fatherMarcelus' | 'heal' | 'fire_hit_1' | 'fire_hit_2'
  | 'greatsword_hit_1' | 'hand_hit_1' | 'levelUp' | 'light_hit_1'
  | 'npcDialogue' | 'poisonApply' | 'poisonDamage' | 'questAccepted'
  | 'questCompleted' | 'respec' | 'refineFail' | 'refineSuccess' | 'rod_hit_1'
  | 'staff_hit_1' | 'sword_hit_1' | 'potion_drink' | 'flee' | 'foodCooked' | 'gather'
  | 'boughtItemFromNpc' | 'soldItemToNpc' | 'putInStorage' | 'takeFromStorage' | 'postItemOnMarket'
  | 'use_fairy_in_a_bottle' | 'use_tonic' | 'mailInbox' | 'saveTown' | 'warpArrival' | 'pot_shatter'
  | 'fauna_cluck' | 'fauna_squawk' | 'fauna_bark' | 'fauna_meow' | 'fauna_macaw_scream'
  | 'fauna_monkey_scream' | 'fauna_monkey_hoot' | 'fauna_monkey_chatter'
  | LayerSound | CrowdSoundName | BombSoundName;

/** The tournament crowd (assets/sounds/tournament/crowd): two takes of each reaction, one picked at random. */
const CROWD_SOUND_NAMES = ['crowd_bed_a', 'crowd_bed_b', 'crowd_crit_a', 'crowd_crit_b', 'crowd_ko_a', 'crowd_ko_b', 'crowd_swell_a', 'crowd_swell_b', 'crowd_aoe'] as const;
type CrowdSoundName = typeof CROWD_SOUND_NAMES[number];
/** Loudness of the murmur under a match, against the effects volume. */
const CROWD_BED_VOLUME = 0.35;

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
  battle(): { id: string; startAt: string; endAt: string; snapshot: { actors: Array<{ id: string; kind: string }>; tickDurationMs?: number }; log: { events?: Array<HeldLogEvent & { targetIds: string[] }> } } | null;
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
  /** The last time each repeatable sound was heard: an area skill or a status on several fighters at once is one sound. */
  private readonly lastHeardAt = new Map<string, number>();
  private readonly voices = new BattleVoices((audio) => this.playingEffects.delete(audio));
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  /** While a battle's sound is being played: how much it matters. Null: an interface sound, outside the limit. */
  private rank: number | null = null;
  private readonly battleStates = new Map<string, BattleSoundState>();
  private tournamentBattleId = '';
  private tournamentSelfId = '';
  private lastMapId: string | null = null;
  /** The skill, status and moment sounds. Specs put their own table here. */
  sounds: { skills: Record<string, SoundLayer[]>; statuses: Record<string, SoundLayer[]>; moments: Record<string, SoundLayer[]> } =
    { skills: SKILL_SOUNDS, statuses: STATUS_SOUNDS, moments: MOMENT_SOUNDS };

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
    const audio = this.element(name);
    if (!audio) return;
    audio.volume = this.volume() * this.effectsVolume();
    this.playEffect(audio);
  }

  /** A browser with no audio gives null: the game goes on in silence. */
  private element(name: SoundName): HTMLAudioElement | null {
    try {
      const audio = new Audio(this.base + this.fileName(name));
      audio.preload = 'auto';
      return audio;
    } catch { return null; }
  }

  /** An effect at a relative loudness (0–1, e.g. distance falloff) and playback rate (pitch variation). */
  playAt(name: SoundName, opts: { volume: number; rate: number }): void {
    if (this.muted() || this.effectsMuted()) return;
    const audio = this.element(name);
    if (!audio) return;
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
    if (this.rank !== null && !this.voices.claim(audio, this.rank)) return;
    this.playingEffects.add(audio);
    const release = () => {
      this.playingEffects.delete(audio);
      this.voices.release(audio);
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
    if (this.previewTimer !== null) clearTimeout(this.previewTimer);
    this.previewTimer = null;
    this.voices.drop(() => true);
  }

  /** Runs `sound` as a battle sound of this rank: it takes one of the battle's voices. */
  private voiced(rank: number | null, sound: () => void): void {
    const before = this.rank;
    this.rank = rank;
    try { sound(); } finally { this.rank = before; }
  }

  /** A sound some moments later, keeping the rank of what asked for it. */
  private later(ms: number, sound: () => void): void {
    const rank = this.rank;
    const timer = setTimeout(() => { this.pendingEffects.delete(timer); this.voiced(rank, sound); }, ms);
    this.pendingEffects.add(timer);
  }

  /** Stops every held sound: leaving the arena or the map. */
  stopLoops(): void {
    this.voices.dropLoops();
  }

  /** How many held sounds are playing. */
  liveLoops(): number {
    return this.voices.loops().length;
  }

  private startLoop(source: LoopSource, battleId: string, instance: string, name: SoundName, rank: number): void {
    if (this.muted() || this.effectsMuted()) return;
    if (this.voices.loops().some((loop) => loop.battleId === battleId && loop.instance === instance && loop.sound === name)) return;
    const audio = this.element(name);
    if (!audio) return;
    audio.loop = true;
    audio.volume = this.volume() * this.effectsVolume();
    if (!this.voices.claim(audio, rank, { source, battleId, instance, sound: name })) return;
    void audio.play().catch(() => this.voices.release(audio));
  }

  private holdSkill(source: LoopSource, battleId: string, instance: string, skillId: string, rank: number): void {
    for (const layer of this.sounds.skills[skillId] ?? []) {
      if (layer.on === 'loop' && !layer.placeholder) this.startLoop(source, battleId, instance, layer.sound as LayerSound, rank);
    }
  }

  /** Lets go of every loop whose channel or projectile the log no longer holds at `tick`, or whose battle is another. */
  private reconcileLoops(source: LoopSource, battleId: string, events: ReadonlyArray<HeldLogEvent>, tick: number): void {
    if (!this.voices.loops().some((loop) => loop.source === source)) return;
    const open = heldAt(events, tick);
    this.voices.dropLoops((loop) => loop.source === source && (loop.battleId !== battleId || !open.has(loop.instance)));
  }

  private dropSource(source: LoopSource): void {
    this.voices.dropLoops((loop) => loop.source === source);
  }

  private applyEffectsState(): void {
    if (this.muted() || this.effectsMuted()) { this.voices.drop(() => true); return; }
    for (const loop of this.voices.loops()) loop.audio.volume = Math.max(0, Math.min(1, this.volume() * this.effectsVolume()));
  }

  private stateOf(battleId: string): BattleSoundState {
    let state = this.battleStates.get(battleId);
    if (!state) {
      state = { statuses: new Set(), casts: new Map(), fled: new Set(), barriers: new Map() };
      this.battleStates.set(battleId, state);
      // The solo, the party and the tournament fight, and the ones before them.
      if (this.battleStates.size > 6) this.battleStates.delete(this.battleStates.keys().next().value as string);
    }
    return state;
  }

  /** Own character, then its target (and what aims at it), then its party, then anyone else. */
  private rankOf(event: HeldLogEvent, selfId: string, allied: (id: string) => boolean, battleId: string): number {
    const state = this.stateOf(battleId), targets = event.targetIds ?? [], actorId = String(event.actorId);
    if (actorId === selfId) {
      if (['attack', 'use_skill', 'cast_start'].includes(event.action) && targets[0] && !allied(targets[0])) state.targetId = targets[0];
      return VOICE_RANK.own;
    }
    if (event.action.startsWith('status_') && targets[0] === selfId) return VOICE_RANK.own;
    if (actorId === state.targetId || targets.includes(selfId)) return VOICE_RANK.target;
    return allied(actorId) ? VOICE_RANK.party : VOICE_RANK.others;
  }

  /**
   * A battle first seen in the middle: nothing before `tick` is heard. It is only remembered (statuses already on, casts
   * under way) and a channel still running starts its loop.
   */
  private joinBattle(source: LoopSource, battleId: string, events: ReadonlyArray<HeldLogEvent>, tick: number, selfId: string, allied: (id: string) => boolean): void {
    const state = this.stateOf(battleId);
    for (const event of events) {
      if (event.tick >= tick) break;
      const p = event.payload ?? {}, actorId = String(event.actorId), target = String(event.targetIds?.[0] ?? actorId);
      this.rankOf(event, selfId, allied, battleId);
      if (event.action === 'status_apply') state.statuses.add(`${target}:${p['statusId']}`);
      else if (event.action === 'status_expire') state.statuses.delete(`${target}:${p['statusId']}`);
      else if (event.action === 'ko') { for (const key of state.statuses) if (key.startsWith(`${actorId}:`)) state.statuses.delete(key); }
      else if (event.action === 'cast_start') state.casts.set(actorId, String(p['skillId']));
      else if (event.action === 'use_skill' && !p['reaction']) state.casts.delete(actorId);
      else if (event.action === 'cast_fizzle' || event.action === 'cast_interrupted') state.casts.delete(actorId);
      else if (event.action === 'flee_start') state.fled.add(actorId);
    }
    for (const [instance, held] of heldAt(events, tick - 1)) {
      if (instance.startsWith('c:')) this.holdSkill(source, battleId, instance, held.skillId, this.rankOf({ tick, actorId: held.actorId, action: 'channel_start' }, selfId, allied, battleId));
    }
  }

  /** Plays a moment's own sound. False while it has none (a placeholder is not played): the caller keeps its own. */
  playMoment(id: string): boolean {
    const layers = this.sounds.moments[id]?.filter((layer) => !layer.placeholder);
    if (!layers?.length) return false;
    this.playLayers(layers);
    return true;
  }

  /** For listening (the bench page): a whole skill, status or moment, placeholders included, its loop held for `loopMs`. */
  preview(layers: ReadonlyArray<SoundLayer>, loopMs = PREVIEW_LOOP_MS): void {
    this.dropSource('preview');
    if (this.previewTimer !== null) clearTimeout(this.previewTimer);
    this.previewTimer = null;
    const loops = layers.filter((layer) => layer.on === 'loop');
    this.playLayers(layers.filter((layer) => layer.on === 'cast' || layer.on === 'release'));
    for (const layer of loops) this.startLoop('preview', 'preview', 'preview', layer.sound as LayerSound, VOICE_RANK.own);
    const after = layers.filter((layer) => layer.on === 'impact' || layer.on === 'end');
    if (!loops.length) { this.playLayers(after); return; }
    this.previewTimer = setTimeout(() => { this.previewTimer = null; this.dropSource('preview'); this.playLayers(after); }, loopMs);
  }

  private fileName(name: SoundName): string {
    const files: Record<SoundName, string> = {
      ...SOUND_FILES,
      arrow_hit_1: 'arrow_hit_1.wav', bash: 'bash.wav', dagger_hit_1: 'dagger_hit_1.wav', enemy_hit_1: 'enemy_hit_1.wav',
      enemy_hit_2: 'enemy_hit_2.wav', fire_hit_1: 'fire_hit_1.wav', fire_hit_2: 'fire_hit_2.wav',
      greatsword_hit_1: 'greatsword_hit_1.wav', hand_hit_1: 'hand_hit_1.wav', light_hit_1: 'light_hit_1.wav',
      sword_hit_1: 'sword_hit_1.wav', eGem: 'eGem.mp3', npcDialogue: 'npcDialogue.mp3', respec: 'respec.mp3',
      refineSuccess: 'refineSuccess.mp3', potion_drink: 'potion_drink.mp3', flee: 'flee.mp3', heal: 'new_packs/7/heal.mp3',
      pot_shatter: 'new_packs/7/potShatter.wav', boughtItemFromNpc: 'new_packs/2/boughtItemFromNpc.mp3',
      eat: 'eat.mp3', fatherMarcelus: 'fatherMarcelus.mp3',
      levelUp: 'levelUp.mp3',
      poisonDamage: 'poisonDamage.mp3', questAccepted: 'questAccepted.mp3',
      questCompleted: 'questCompleted.mp3', refineFail: 'refineFail.mp3',
      rod_hit_1: 'rod_hit_1.wav',
      staff_hit_1: 'staff_hit_1.wav',
      foodCooked: 'new_packs/2/foodCooked.mp3', gather: 'new_packs/2/gather.mp3',
      soldItemToNpc: 'new_packs/2/soldItemToNpc.ogg',
      putInStorage: 'new_packs/2/putInStorage.ogg',
      takeFromStorage: 'new_packs/2/takeFromStorage.ogg',
      postItemOnMarket: 'new_packs/2/postItemOnMarket.ogg',
      use_fairy_in_a_bottle: 'new_packs/3/useFarieInABottle.mp3',
      use_tonic: 'new_packs/3/useTonic.mp3',
      mailInbox: 'new_packs/4/mailInbox.mp3',
      saveTown: 'new_packs/5/save.mp3', warpArrival: 'new_packs/warpArrival.mp3',
      fauna_cluck: 'fauna_cluck.mp3', fauna_squawk: 'fauna_squawk.mp3', fauna_bark: 'fauna_bark.mp3',
      fauna_meow: 'fauna_meow.mp3', fauna_macaw_scream: 'fauna_macaw_scream.mp3', fauna_monkey_scream: 'fauna_monkey_scream.mp3',
      fauna_monkey_hoot: 'fauna_monkey_hoot.mp3', fauna_monkey_chatter: 'fauna_monkey_chatter.mp3',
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
      this.applyEffectsState();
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
    this.applyEffectsState();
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
      this.applyEffectsState();
      return;
    }
    if (this.muted()) { this.volume.set(this.volume() > 0 ? this.volume() : 0.38); this.muted.set(false); }
    else this.muted.set(true);
    this.persistAudioSettings(); this.applyMusicVolume();
    this.applyCrowdVolume();
    this.applyBombFuseVolume();
    this.applyEffectsState();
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
      const mapId = String(character.currentMapId ?? '');
      if (this.lastMapId !== null && mapId !== this.lastMapId) this.stopLoops();
      this.lastMapId = mapId;
      this.updateMusic(mapId);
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
    if (!active) { this.stopEffects(); this.stopCrowd(); this.setBombFuses(0); this.bombSoundsPlayed.clear(); this.tournamentBattleId = ''; this.tournamentSelfId = ''; }
  }

  /**
   * The match's held sounds at `now`, from its log: a channel already running when the spectator arrives is heard, and one
   * that ended (or a match that did) is let go even if its closing event was too old to be handed over.
   */
  syncTournamentLoops(battle: TournamentAudioBattle, now: number): void {
    if (!this.tournamentActive) return;
    this.tournamentSelfId = battle.selfId;
    if (now < battle.startAtMs || now >= battle.endAtMs) { this.dropSource('tournament'); return; }
    const tick = Math.floor((now - battle.startAtMs) / battle.tickMs);
    if (battle.id !== this.tournamentBattleId) {
      this.tournamentBattleId = battle.id;
      for (const [instance, held] of heldAt(battle.events, tick)) {
        if (instance.startsWith('c:')) this.holdSkill('tournament', battle.id, instance, held.skillId, held.actorId === battle.selfId ? VOICE_RANK.own : VOICE_RANK.others);
      }
    }
    this.reconcileLoops('tournament', battle.id, battle.events, tick);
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

  playTournamentEvent(event: { action: string; payload?: Record<string, any>; actorId?: string; targetIds?: string[] }, weaponTypes: string[], battleId = ''): void {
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
    const rank = this.rankOf({ ...event, tick: 0, actorId: String(event.actorId ?? '') }, this.tournamentSelfId, () => false, battleId);
    this.voiced(rank, () => this.playActorEvent(event, 'character', 'opponent', weaponTypes, battleId, 'tournament'));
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
    this.lastMapId = null;
    this.battleStates.clear();
    this.tournamentBattleId = '';
    this.tournamentSelfId = '';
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
    if (mapId.startsWith('map_forest_ruins')) return { id: 'forest-ruins', tracks: ['forest-ruins.mp3', 'forest-ruins_2.mp3', 'forest-ruins_3.mp3', 'forest-ruins_4.mp3', 'forest-ruins_5.mp3'] };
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
    const forget = () => { this.lastBattleId = ''; this.lastBattleTick = -1; this.lastBattleEventIndex = -1; this.dropSource('solo'); };
    if (!entry?.id || !entry.startAt || !entry.log) { forget(); return; }
    const now = Date.now();
    const startAt = Date.parse(entry.startAt);
    // The next fight, not begun: nothing of the one before goes on.
    if (!Number.isFinite(startAt) || now < startAt) { this.dropSource('solo'); return; }
    const elapsedTick = battleTickAt(entry, now);
    if (elapsedTick === null) { forget(); return; }
    // The V2 log when the entry has it: it alone says who cast what and how long it lasts.
    const actors: Array<{ id: string; kind: string }> | undefined = entry.log?.header?.v2Input?.actors;
    const v2 = Array.isArray(entry.log?.v2Events) && Array.isArray(actors);
    const events: any[] = v2 ? entry.log.v2Events : Array.isArray(entry.log?.events) ? entry.log.events : [];
    const selfId = v2 ? String(actors!.find((actor) => actor.kind === 'character')?.id ?? 'character') : 'character';
    const kinds = new Map((actors ?? []).map((actor) => [actor.id, actor.kind]));
    const side = (id: string | undefined) => (kinds.get(String(id)) === 'monster' ? 'monster' : String(id).startsWith('servant:') ? 'servant' : 'character');
    const allied = (id: string) => side(id) !== 'monster';
    if (entry.id !== this.lastBattleId) {
      this.dropSource('solo');
      this.lastBattleId = entry.id;
      this.lastBattleTick = elapsedTick;
      this.lastBattleEventIndex = events.reduce((last, event, index) => Number(event?.tick ?? 0) < elapsedTick ? index : last, -1);
      if (v2) this.joinBattle('solo', entry.id, events, elapsedTick, selfId, allied);
    }
    for (let i = this.lastBattleEventIndex + 1; i < events.length; i++) {
      const event = events[i];
      const tick = Number(event?.tick ?? 0);
      if (tick > elapsedTick) break;
      if (tick < this.lastBattleTick) { this.lastBattleEventIndex = i; continue; }
      if (v2) {
        const weapons: string[] = entry.log?.header?.characterSnapshot?.equippedWeaponTypes ?? [];
        this.voiced(this.rankOf(event, selfId, allied, entry.id), () =>
          this.playActorEvent(event, side(event.actorId), side(event.targetIds?.[0] ?? event.actorId), weapons, entry.id, 'solo'));
      } else {
        const rank = event?.actor === 'character' ? VOICE_RANK.own : event?.target === 'character' ? VOICE_RANK.target : event?.actor === 'servant' ? VOICE_RANK.party : VOICE_RANK.others;
        this.voiced(rank, () => this.playBattleEvent(event, entry));
      }
      this.lastBattleEventIndex = i;
    }
    this.lastBattleTick = elapsedTick;
    const endAt = Date.parse(entry.endAt), cancelledAt = Date.parse(entry.cancelledAt);
    if (now >= endAt || now >= cancelledAt) this.dropSource('solo');
    else if (v2) this.reconcileLoops('solo', entry.id, events, elapsedTick);
  }

  /**
   * Party battles (V2 log): every unit is heard, as in the tournament — my blows and items, my allies'
   * blows (with their own weapon's sound) and items, and every monster blow that lands on any of us.
   */
  private updateSharedBattleAudio(now = Date.now()): void {
    const battle = this.shared?.battle() ?? null;
    const selfId = this.shared?.selfId() ?? null;
    if (!battle || !selfId) { this.lastSharedBattleId = ''; this.lastSharedEventIndex = -1; this.dropSource('shared'); return; }
    const startAt = Date.parse(battle.startAt), endAt = Date.parse(battle.endAt);
    if (!Number.isFinite(startAt) || now < startAt) { this.dropSource('shared'); return; }
    const events = battle.log?.events ?? [];
    const elapsedTick = Math.floor((Math.min(now, Number.isFinite(endAt) ? endAt : now) - startAt) / (battle.snapshot.tickDurationMs ?? 500));
    const ended = Number.isFinite(endAt) && now >= endAt;
    const kinds = new Map(battle.snapshot.actors.map((actor) => [actor.id, actor.kind]));
    // Every party member is heard as "the character": their blows on monsters and the blows they take.
    const side = (id: string | undefined) => (kinds.get(String(id)) === 'monster' ? 'monster' : String(id).startsWith('servant:') ? 'servant' : 'character');
    const allied = (id: string) => side(id) !== 'monster';
    if (battle.id !== this.lastSharedBattleId) {
      this.dropSource('shared');
      this.lastSharedBattleId = battle.id;
      // First seen over (a reload, a late snapshot): nothing to replay.
      this.lastSharedEventIndex = ended ? events.length - 1 : events.reduce((last, event, index) => event.tick < elapsedTick ? index : last, -1);
      if (!ended) this.joinBattle('shared', battle.id, events, elapsedTick, selfId, allied);
    }
    const weaponsOf = (id: string) => (id === selfId ? this.shared!.selfWeaponTypes() : this.shared!.weaponTypesOf?.(id) ?? []);
    for (let i = this.lastSharedEventIndex + 1; i < events.length; i++) {
      const event = events[i];
      if (event.tick > elapsedTick) break;
      this.lastSharedEventIndex = i;
      this.voiced(this.rankOf(event, selfId, allied, battle.id), () =>
        this.playActorEvent(event, side(event.actorId), side(event.targetIds?.[0] ?? event.actorId), weaponsOf(String(event.actorId)), battle.id, 'shared'));
    }
    if (ended) this.dropSource('shared');
    else this.reconcileLoops('shared', battle.id, events, elapsedTick);
  }

  private playActorEvent(
    event: { action: string; payload?: Record<string, any>; actorId?: string; targetIds?: string[] },
    actor: string,
    target: string,
    weaponTypes: string[],
    battleId: string,
    source: LoopSource,
  ): void {
    const p = event.payload ?? {};
    this.playBarriers(event as Parameters<GameAudioService['playBarriers']>[0], battleId);
    this.playBattleEvent({
      actor, target, actorId: event.actorId, targetId: event.targetIds?.[0],
      action: event.action === 'status_apply' ? 'status_applied' : event.action === 'status_tick' ? 'status_damage' : event.action,
      damage: p['damage'], hit: p['hit'], damageType: p['damageType'], skillId: p['skillId'] ?? p['sourceSkillId'],
      status: p['statusId'], itemId: p['itemId'], damageComponents: p['damageComponents'], reason: p['reason'], cause: p['cause'],
      projectileId: p['projectileId'], groundId: p['groundId'], parried: p['parried'], crit: p['crit'], immune: p['immune'], infusedElement: p['infusedElement'], reaction: p['reaction'],
    }, { id: battleId, source, log: { header: { characterSnapshot: { equippedWeaponTypes: weaponTypes } } } });
  }

  /** Magic Barrier has no event of its own: a hit it soaks up lowers what it can still take, and it breaks by ending before its time. */
  private playBarriers(event: { tick?: number; actorStates?: Record<string, { statusEffects?: any[]; hp?: number }> }, battleId: string): void {
    if (!event.actorStates) return;
    const { barriers } = this.stateOf(battleId);
    for (const [who, unit] of Object.entries(event.actorStates)) {
      const status = unit.statusEffects?.find((effect) => (effect.type ?? effect.id) === 'magic_barrier'), before = barriers.get(who);
      if (status) {
        const left = Number(status.absorbRemaining ?? 0);
        if (before && left < before.left && this.freshly('barrier_absorb')) this.playMoment('barrier_absorb');
        barriers.set(who, { left, endsAtTick: Number(status.expiresAtTick ?? Infinity) });
      } else if (before) {
        barriers.delete(who);
        if (Number(event.tick ?? 0) < before.endsAtTick && Number(unit.hp ?? 1) > 0) this.playMoment('barrier_break');
      }
    }
  }

  /** True when `key` was not heard in the last BURN_REPEAT_MS, and marks it heard. */
  private freshly(key: string): boolean {
    const now = Date.now();
    if (now - (this.lastHeardAt.get(key) ?? -Infinity) < BURN_REPEAT_MS) return false;
    this.lastHeardAt.set(key, now);
    return true;
  }

  private playBattleEvent(event: any, entry: any): void {
    const actor = String(event?.actor ?? '');
    const action = String(event?.action ?? '');
    const skill = String(event?.skillId ?? event?.sourceSkillId ?? '').toLowerCase();
    const status = String(event?.status ?? event?.statusApplied ?? '').toLowerCase();
    const itemId = String(event?.itemId ?? '').toLowerCase();
    const battleId = String(entry?.id ?? '');
    const state = this.stateOf(battleId);
    const actorKey = String(event?.actorId ?? actor);
    const targetId = event?.targetId === undefined ? null : String(event.targetId);
    // A servant strikes and is struck like the monster it is.
    const foe = actor === 'monster' || actor === 'raid', onFoe = event?.target === 'monster' || event?.target === 'raid';

    if (action === 'status_expire') { if (targetId) state.statuses.delete(`${targetId}:${status}`); return; }
    if (action === 'ko') {
      for (const key of state.statuses) if (key.startsWith(`${actorKey}:`)) state.statuses.delete(key);
      this.voices.dropLoops((loop) => loop.battleId === battleId && loop.instance === `c:${actorKey}`);
      if (actor === 'servant') this.playMoment('servant_fell');
      return;
    }
    // A new round of the match: nobody carries anything over.
    if (action === 'tournament_restart') { state.statuses.clear(); state.casts.clear(); return; }
    if (action === 'channel_start' || action === 'projectile_start') {
      const instance = action === 'channel_start' ? `c:${actorKey}` : `p:${event?.projectileId}`;
      this.holdSkill(entry?.source ?? 'solo', battleId, instance, skill, this.rank ?? VOICE_RANK.others);
      return;
    }
    if (action === 'channel_end' || action === 'projectile_end') {
      const instance = action === 'channel_end' ? `c:${actorKey}` : `p:${event?.projectileId}`;
      this.voices.dropLoops((loop) => loop.battleId === battleId && loop.instance === instance);
      if (event?.cause !== 'death') this.playLayers(this.sounds.skills[skill]?.filter((layer) => layer.on === 'end' && !layer.placeholder) ?? []);
      return;
    }
    if (action === 'cast_start') {
      state.casts.set(actorKey, skill);
      const cast = this.sounds.skills[skill]?.filter((layer) => layer.on === 'cast' && !layer.placeholder) ?? [];
      if (cast.length && this.freshly(`cast:${skill}`)) this.playLayers(cast);
      return;
    }
    if (action === 'cast_fizzle' || action === 'cast_interrupted') {
      state.casts.delete(actorKey);
      if (action === 'cast_fizzle' && skill === 'execute') this.playMoment('execute_fail');
      return;
    }
    if (action === 'sp_refund') { if (this.freshly('sp_refund')) this.playMoment('arcane_dynamo'); return; }
    if (action === 'flee_start' || action === 'flee_success') {
      if (foe && !state.fled.has(actorKey)) { state.fled.add(actorKey); this.playMoment('bandit_flee'); }
      return;
    }
    if (APPLY_ACTIONS.includes(action) && status) {
      // Only as it starts: a refresh or a new stack of what is already on says nothing.
      if (targetId) {
        const key = `${targetId}:${status}`;
        if (state.statuses.has(key)) return;
        state.statuses.add(key);
      }
      if (status === 'poison' && skill.includes('greater_poison') && this.playMoment('monster_greater_poison')) return;
      const layers = this.sounds.statuses[status]?.filter((layer) => !layer.placeholder) ?? [];
      if (layers.length && this.freshly(`status:${status}`)) this.playLayers(layers);
      return;
    }
    if (action === 'status_damage' && (status === 'poison' || skill.includes('poison'))) { this.play('poisonDamage'); return; }
    // A bomb event without its id (playTournamentEvent dedupes the others per bomb): the 200 ms rule. The fuse is setBombFuses.
    if (action === 'tournament_bomb_land' || action === 'tournament_bomb_blast') {
      if (!this.freshly(action)) return;
      if (action === 'tournament_bomb_blast') this.play('bomb_blast');
      else this.playAt('bomb_land', { volume: BOMB_LAND_VOLUME, rate: 1 });
      return;
    }
    if (actor === 'character' && action === 'use_item') {
      this.playConsumedItemSound(itemId, battleId);
      return;
    }
    // Silk Snare: the line snapping taut as it drags someone in.
    // Until its own is made, the borrowed whoosh it has always sounded like.
    if (action === 'move' && event?.reason === 'pull') { if (!this.playMoment('silk_pull')) this.play('heavy_swing_whoosh'); return; }
    if (action === 'attack' && event?.parried && this.playMoment('riposte_parry')) return;
    if (BLOW_ACTIONS.includes(action)) {
      // On top of the weapon or skill, never instead of it; an area that hits several at once says it a single time.
      if (event?.hit === false) { if (!event?.reason && !event?.immune && this.freshly('attack_missed')) this.playMoment('attack_missed'); }
      else if (event?.crit === true && Number(event?.damage ?? 0) > 0 && this.freshly('critical_hit')) this.playMoment('critical_hit');
    }

    const all = this.sounds.skills[skill] ?? [];
    // A placeholder is not played: until its own sound exists, the skill sounds as the rules below say.
    const real = all.filter((layer) => !layer.placeholder);
    // A skill with a loop is held or flies: what it hits sounds as each blast or arrow lands, not as it is used.
    const held = all.some((layer) => layer.on === 'loop');
    if (action === 'use_skill') {
      const castHeard = !event?.reaction && state.casts.get(actorKey) === skill;
      if (!event?.reaction) state.casts.delete(actorKey);
      if (event?.reaction && skill === 'necromastery' && this.playMoment('soul_captured')) return;
      if (event?.reason === 'too_healthy' && this.playMoment('execute_fail')) return;
      if (event?.infusedElement && this.playMoment(`infusion_${event.infusedElement}`)) return;
      // Skills with their own sound play it whoever casts them (self, an ally, a foe); a blocked Blink Strike is silent.
      if (real.length) {
        const layers = real.filter((layer) => layer.on === 'release' || (layer.on === 'cast' && !castHeard) || (layer.on === 'impact' && !held));
        if (event?.reason !== 'blink_blocked' && layers.length && this.freshly(`use:${skill}`)) this.playLayers(layers);
        return;
      }
    }
    if (action === 'splash' && real.length) {
      // One sound a cast for an area; a blast of a held skill, or an arrow's hit, has its own.
      if (held && (event?.projectileId !== undefined || event?.groundId !== undefined) && this.freshly(`hit:${actorKey}:${skill}`)) {
        this.playLayers(real.filter((layer) => layer.on === 'impact'));
      }
      return;
    }
    if (!real.length && (skill.includes('bash') || skill.includes('ground_slam')) && Number(event?.damage ?? 0) > 0) { this.play('bash'); return; }
    if ((foe ? event?.target === 'character' || event?.target === 'servant' : actor === 'servant' && onFoe) && action !== 'status_damage' && event?.hit !== false && Number(event?.damage ?? 0) > 0) {
      this.lastEnemyHit = this.lastEnemyHit === 'enemy_hit_1' ? 'enemy_hit_2' : 'enemy_hit_1';
      this.play(this.lastEnemyHit); return;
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
      this.later(blow * DOUBLE_HIT_GAP_MS, () => this.play(sound));
    }
  }

  private playLayers(layers: ReadonlyArray<SoundLayer>): void {
    for (const { sound: name, delayMs } of layers) {
      const sound = name as LayerSound; // the validator refuses a name that is not in SOUND_FILES
      if (delayMs <= 0) this.play(sound);
      else this.later(delayMs, () => this.play(sound));
    }
  }

  private playConsumedItemSound(itemId: string, battleId = ''): void {
    const sound = consumableSound(itemId);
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
    if (resolved.cancellationReason === 'flee') this.voiced(VOICE_RANK.own, () => this.play('flee'));
    if ((resolved.drops ?? []).some((drop: any) => String(drop?.itemId ?? '').startsWith('essence_'))) this.playMoment('essence_found');
    for (const drop of resolved.drops ?? []) {
      const itemId = String((drop as any)?.itemId ?? '');
      if (itemId === 'bliss_stone' || itemId === 'divine_shard' || itemId === 'mat_bliss_stone' || itemId === 'mat_divine_shard') this.play('eGem');
    }
    const playedCounts = this.battleItemSoundCounts.get(String(resolved.entryId)) ?? new Map<string, number>();
    for (const consumed of resolved.itemsConsumed ?? []) {
      const itemId = String((consumed as any)?.itemId ?? '');
      const quantity = Math.max(0, Number((consumed as any)?.quantity ?? 1));
      const alreadyPlayed = Number(playedCounts.get(itemId) ?? 0);
      for (let i = alreadyPlayed; i < quantity; i++) this.voiced(VOICE_RANK.own, () => this.playConsumedItemSound(itemId));
    }
    this.battleItemSoundCounts.delete(String(resolved.entryId));
  }
}
