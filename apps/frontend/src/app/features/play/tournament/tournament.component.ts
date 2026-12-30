import { TournamentTabsComponent, type TournamentTab } from './tournament-tabs.component';
import { TournamentLedgerComponent, type TournamentLedgerRow } from './tournament-ledger.component';
import { CommonModule } from '@angular/common';
import { Component, HostListener, Injector, NgZone, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, Subscription, firstValueFrom, takeUntil, timeout } from 'rxjs';
import { BrowserNotificationsService } from '../../../core/browser-notifications.service';
import { GameSettingsComponent } from '../../../shared/game-settings.component';
import { LocaleService } from '../../../core/locale.service';
import { TournamentMusicService } from './tournament-music.service';
import { GameAudioService } from '../../../shared/game-audio.service';
import { LoginMusicService } from '../../../shared/login-music.service';
import { ApiService } from '../../../core/api.service';
import { BattleStore, CharacterStore } from '../../../core/game.store';
import { CatalogService } from '../../../core/catalog.service';
import { PartyStore } from '../../../core/party.store';
import { SocialStore } from '../../../core/social.store';
import { SocialPopupComponent } from '../../social/social-popup.component';
import { ChatItem, chatPlainText } from '../../../core/chat-items';
import { IdleChatComponent } from '../idle-chat.component';
import { ArenaSceneComponent, type ArenaSpectatorSource } from '../arena/arena-scene.component';
import { TOURNAMENT_LIVE_POLL_MS, TOURNAMENT_POLL_MS, TournamentPlayback } from './tournament-playback';
import { burningBombs, dueBombBlasts, mergeOwnDecisions, ownDecisionKey, tournamentArena, tournamentAfterMatch, tournamentFrame, type TournamentArena } from './tournament-arena';
import { GambitCardsStore } from '../arena/gambit-cards/gambit-cards.store';
import type { GambitLine } from '../../../core/game.models';
import { TOURNAMENT_AUDIO_LATE_MS, TournamentAudioClock } from './tournament-audio-clock';
import { StadiumCrowdCues } from '../arena/stadium/stadium-crowd-cues';
import type { ArenaEvent } from '../arena/arena.types';
import { SpeechDirector } from './speech-director';
import { GameSocketService } from '../../../core/game.socket.service';
import type { ArenaFrameInput } from '../arena/arena-runtime';
import { TournamentUnitCardComponent } from './tournament-unit-card.component';
import { TournamentVictoryComponent } from './tournament-victory.component';
import { TournamentBattleIntroComponent } from './tournament-battle-intro.component';
import { tournamentTeamName } from './tournament-team-name';
import { TournamentSetupComponent } from './tournament-setup.component';
import { TournamentRankingsComponent } from './tournament-rankings.component';
import { TournamentPadlockComponent } from './tournament-padlock.component';
import { ArenaCameraSelectorComponent } from '../arena/arena-camera-selector.component';
import { ArenaCameraPreference } from '../arena/arena-camera-preference.service';

import { TournamentCountdownComponent } from './tournament-countdown.component';
import { TournamentMatchClockComponent } from './tournament-match-clock.component';
import { NowPlayingService } from './now-playing.service';
import { NowPlayingTickerComponent } from './now-playing-ticker.component';
import { TournamentShowcaseComponent } from './tournament-showcase.component';
/** What the gateway relays from the tournament's live feed (apps/api tournament-live.ts). */
type TournamentLiveMessage =
  | { kind: 'changed' }
  | { kind: 'events'; matchId: string; from: number; through: number; events: ArenaEvent[] };
/** The viewer's own gambit decisions in a slice of the match (sent only to that fighter's owner). */
interface OwnDecisionsMessage { kind: 'own_decisions'; matchId: string; characterId: string; from: number; through: number; decisions: OwnDecision[] }
interface OwnDecision { tick: number; action: string; gambitLineId: string }
/** `match.own` of the tournament view: only for a viewer whose fighter is an actor of the match. */
interface MatchOwn { actorId: string; lines: GambitLine[]; decisions: OwnDecision[] }

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, IdleChatComponent, SocialPopupComponent, ArenaSceneComponent, TournamentUnitCardComponent, TournamentLedgerComponent, TournamentTabsComponent,
    TournamentVictoryComponent, TournamentBattleIntroComponent, GameSettingsComponent, TournamentSetupComponent,
    TournamentRankingsComponent, TournamentPadlockComponent, ArenaCameraSelectorComponent, TournamentShowcaseComponent, TournamentMatchClockComponent, TournamentCountdownComponent, NowPlayingTickerComponent],
  providers: [TournamentMusicService, NowPlayingService],
  templateUrl: './tournament.component.html',
  styleUrls: ['./tournament.component.css', './tournament-bracket.css', './tournament-wagers.css'],
})
export class TournamentComponent implements OnInit, OnDestroy {
  private readonly destroyed$ = new Subject<void>();
  private readonly notifications = inject(BrowserNotificationsService);
  private readonly party = inject(PartyStore);
  private readonly social = inject(SocialStore);
  private readonly audio = inject(GameAudioService);
  private readonly music = inject(TournamentMusicService);
  private readonly nowPlaying = inject(NowPlayingService);
  protected readonly locale = inject(LocaleService);
  private readonly loginMusic = inject(LoginMusicService);
  private readonly api = inject(ApiService);
  readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);
  private readonly battles = inject(BattleStore);
  private readonly socket = inject(GameSocketService);
  private readonly injector = inject(Injector);
  /** Resolved only once the viewer fights in a match (most viewers never need it). */
  private get gambitCards() { return this.injector.get(GambitCardsStore); }
  /** The viewer's own fighter in the match on screen: their locked lines (on the cards) and the decisions known so far. */
  private own: { matchId: string; actorId: string; linesKey: string; decisions: Map<string, string> } | null = null;
  private lootSubscription?: Subscription;
  state: any;
  amount = 10;
  protected visibleBalance: number | undefined;
  error = '';
  busy = false;
  /** Live tournament, Battle Setup (always available) and Rankings. */
  protected tab: TournamentTab = 'live';
  readonly colors = ['yellow', 'green', 'white', 'black', 'purple', 'brown', 'blue', 'red'];
  private readonly zone = inject(NgZone);
  private polling?: ReturnType<typeof setInterval>;
  /** The match's sounds, 10 Hz like the Grind's: a timer keeps going in a hidden tab (~1/s), the drawing does not. */
  private audioTimer?: ReturnType<typeof setInterval>;
  private readonly audioClock = new TournamentAudioClock();
  private fetching = false;
  private destroyed = false;
  /** In the socket's `tournament` room: the match arrives as a stream and the view is polled slowly. */
  private live = false;
  private lastFetchAt = -Infinity;
  private refetch = false;
  private playback: TournamentPlayback | null = null;
  arena: TournamentArena | null = null;
  protected focusedFighterId: string | null = null;
  protected readonly cameraMode = inject(ArenaCameraPreference).mode;
  protected catalogReady = false;
  private catalogLoading = false;
  private offset = 0;
  private pollTiming = { sentAt: 0, receivedAt: 0 };
  readonly spectator: ArenaSpectatorSource = {
    // The scene's clock runs on after the last fall (the fighters rest, the stands cheer) until the next pre-battle.
    now: () => this.playback?.sceneNow(performance.now()) ?? 0,
    frame: now => {
      const arena = this.arena, playback = this.playback;
      if (!arena || !playback) return null;
      // Visuals only: the sounds come from audioTick.
      const logged = playback.feedback(now);
      const frame = tournamentFrame(arena, playback.events, now, playback.feedbackAfter);
      this.speechOf(arena, now).onEvents(logged, now);
      return this.lastFrame = playback.finished(performance.now()) ? tournamentAfterMatch(frame, arena, this.state?.match?.winner) : frame;
    },
    speech: now => {
      const speech = this.speech;
      if (!speech || speech.battleId !== this.arena?.battle.id) return [];
      const pt = this.locale.locale() === 'pt-BR';
      return speech.director.bubbles(now).map(bubble => ({
        id: bubble.id, actorId: bubble.actorId, kind: bubble.kind,
        text: bubble.kind === 'chat' ? bubble.text ?? '' : (pt ? bubble.line!.pt : bubble.line!.en).replace('{item}', this.itemName(bubble.item)),
      }));
    },
  };

  private crowd: { battleId: string; cues: StadiumCrowdCues; nextSwell: number } | null = null;

  /** The match's sounds at the match clock: events, bomb blasts, the bombs' fuses, the murmur, reactions and cheers, each once. */
  private audioTick(): void {
    const arena = this.arena, playback = this.playback;
    if (!arena || !playback) return;
    const now = playback.now(performance.now());
    if (arena.battle.events !== playback.events) arena.battle = { ...arena.battle, events: playback.events };
    const battle = arena.battle;
    this.audioClock.reset(battle.id, battle);
    // A bomb blows up at its time whoever it hits: its moment is not an event of the log.
    const due = this.audioClock.due(playback.events, now, dueBombBlasts(battle, now - TOURNAMENT_AUDIO_LATE_MS - 1, now));
    for (const event of due) {
      this.audio.playTournamentEvent(event, arena.weapons.get(event.actorId) ?? [], battle.id);
    }
    // The bombs' fuses: a state (how many burn now), so a late join hears the ones already on the ground, and a hidden tab
    // (this timer at ~1/s) stops them within a second of their blast or the end of the match.
    this.audio.setBombFuses(burningBombs(battle, now));
    // Channels and projectiles held, the same way: after the events, so what ended is let go.
    this.audio.syncTournamentLoops?.(battle, now);
    this.crowdAudio(arena, due, now);
  }

  /** The stands: a murmur under the match, reactions to its moments, and each side's cheer on its seeded beat. */
  private crowdAudio(arena: TournamentArena, due: ReadonlyArray<ArenaEvent>, now: number): void {
    const battle = arena.battle;
    if (this.crowd?.battleId !== battle.id) this.crowd = { battleId: battle.id, cues: new StadiumCrowdCues(), nextSwell: 0 };
    const crowd = this.crowd;
    if (now >= battle.endAtMs) { this.audio.stopCrowd(); return; }
    this.audio.startCrowd([...battle.id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 2 === 0 ? 'a' : 'b');
    const cue = crowd.cues.onEvents(due, now);
    if (cue) this.audio.playCrowd(cue);
    const elapsed = now - battle.startAtMs;
    for (; crowd.nextSwell < arena.swells.length && arena.swells[crowd.nextSwell].atMs <= elapsed; crowd.nextSwell++) {
      // A cheer missed while away (tab hidden, late join) is skipped, not played late.
      if (elapsed - arena.swells[crowd.nextSwell].atMs < 1_500) this.audio.playCrowd('swell');
    }
  }

  private speech: { battleId: string; director: SpeechDirector } | null = null;
  private lastFrame: ArenaFrameInput | null = null;

  /** The fighters' speech for the match on screen; "Battle!" cheers only for those who watch it start. */
  private speechOf(arena: TournamentArena, now: number): SpeechDirector {
    const battle = arena.battle;
    if (this.speech?.battleId !== battle.id) {
      const director = new SpeechDirector(battle.id, battle.actors.map(actor => ({ id: actor.id, team: actor.team, maxHp: actor.maxHp, position: actor.start })));
      if (now - battle.startAtMs < 3_000) director.start(now);
      this.speech = { battleId: battle.id, director };
    }
    return this.speech.director;
  }

  private itemName(itemId: string | undefined): string {
    const name = itemId ? this.catalog.item(itemId)?.name : undefined;
    return name ? this.locale.t(name) : '';
  }

  /** A fighter's owner wrote in the global chat: their fighter says it, if alive in the match on screen. */
  private chatSpeech(row: { channel?: string; senderCharacterId?: string; message?: string; type?: string; items?: ChatItem[] }): void {
    if (row.channel !== 'global' || row.type || !row.senderCharacterId || !row.message) return;
    const speech = this.speech, playback = this.playback;
    if (!speech || !playback || speech.battleId !== this.arena?.battle.id) return;
    const fighter = this.lastFrame?.scene.frame.actors.find(actor => actor.id === row.senderCharacterId);
    if (!fighter || fighter.deadAtMs !== null) return;
    speech.director.say(row.senderCharacterId, chatPlainText(row.message, row.items, (id, data) => this.catalog.itemName(id, data)), playback.now(performance.now()));
  }

  /** The socket stream: a phase change refetches the view; a slice of the log extends the playback, or refetches on a gap. */
  private onLive(message: TournamentLiveMessage): void {
    if (message?.kind === 'changed') { void this.refresh(true); return; }
    if (message?.kind !== 'events') return;
    const playback = this.playback;
    if (!playback || this.arena?.battle.id !== message.matchId || !playback.append(message.from, message.through, message.events)) {
      void this.refresh(true);
      return;
    }
    this.mergeOwn();
  }

  /** The viewer's own decisions of a slice: kept by (tick, action) and written into their events. A gap refetches the view (onLive). */
  private onOwnDecisions(message: OwnDecisionsMessage): void {
    const own = this.own;
    if (message?.kind !== 'own_decisions' || !own || message.matchId !== own.matchId || message.characterId !== own.actorId) return;
    this.addOwnDecisions(message.decisions ?? []);
  }

  /**
   * The viewer fights in the match on screen: the cards show their locked lines, the arena knows which fighter is
   * theirs, and their decisions light the cards. Kept while the match's arena lives; another match starts afresh.
   */
  private applyOwn(match: { id?: string; own?: MatchOwn } | null | undefined): void {
    const arena = this.arena;
    if (!arena || !this.playback) { this.clearOwn(); return; }
    if (this.own && this.own.matchId !== arena.battle.id) this.clearOwn();
    const own = match?.own;
    if (!own?.actorId || match?.id !== arena.battle.id) return;
    if (this.own?.actorId !== own.actorId) this.own = { matchId: arena.battle.id, actorId: own.actorId, linesKey: '', decisions: new Map() };
    const linesKey = JSON.stringify(own.lines ?? []);
    if (linesKey !== this.own.linesKey) {
      this.own.linesKey = linesKey;
      this.gambitCards.setTournament({ actorId: own.actorId, lines: own.lines ?? [] });
    }
    if (arena.battle.selfId !== own.actorId) arena.battle = { ...arena.battle, selfId: own.actorId };
    this.addOwnDecisions(own.decisions ?? []);
  }

  private addOwnDecisions(decisions: OwnDecision[]): void {
    const own = this.own;
    if (!own) return;
    for (const decision of decisions) {
      if (typeof decision?.gambitLineId === 'string') own.decisions.set(ownDecisionKey(decision.tick, decision.action), decision.gambitLineId);
    }
    this.mergeOwn();
  }

  private mergeOwn(): void {
    const own = this.own, playback = this.playback;
    if (own && playback) playback.events = mergeOwnDecisions(playback.events, own.actorId, own.decisions);
  }

  private clearOwn(): void {
    if (!this.own) return;
    this.own = null;
    this.gambitCards.setTournament(null);
  }

  private watchLive(): void {
    this.socket.onConnectionState().pipe(takeUntil(this.destroyed$)).subscribe(state => {
      if (state !== 'connected') { this.live = false; return; }
      // Joined again on every (re)connect; the view is refetched so the stream continues from where it stands.
      void this.socket.emit<{ ok?: boolean }>('tournament:watch')
        .then(answer => { this.live = !this.destroyed && answer?.ok === true; void this.refresh(); })
        .catch(() => { this.live = false; });
    });
    this.socket.on<TournamentLiveMessage>('tournament:live').pipe(takeUntil(this.destroyed$)).subscribe(message => this.onLive(message));
    this.socket.on<OwnDecisionsMessage>('tournament:own-decisions').pipe(takeUntil(this.destroyed$)).subscribe(message => this.onOwnDecisions(message));
  }

  /** The poll timer: every tick without the stream, every few seconds with it. */
  private poll(): void {
    // The result is known; the scoreboard (and the settled balance) shows as soon as the last fall has played.
    if (this.resultPending && this.playback?.finished(performance.now())) { this.revealResult(); void this.refresh(); return; }
    if (this.live && performance.now() - this.lastFetchAt < TOURNAMENT_LIVE_POLL_MS) return;
    void this.refresh();
  }

  ngOnInit() {
    this.socket.connect();
    // This page is outside /play, and the chat, the group and the invitations are the same here.
    this.party.start(); this.social.start();
    this.watchLive();
    this.socket.on<{ channel?: string; senderCharacterId?: string; message?: string; type?: string; items?: ChatItem[] }>('chat:message')
      .pipe(takeUntil(this.destroyed$)).subscribe(row => this.chatSpeech(row));
    this.lootSubscription = this.battles.observeSessionLoot();
    void this.loginMusic.fadeOut(500);
    void this.notifications.syncExistingSubscription();
    // Polling, music and sounds keep going in a hidden tab, like the Grind.
    void this.refresh();
    this.polling = setInterval(() => this.poll(), TOURNAMENT_POLL_MS);
    this.audioTimer = this.zone.runOutsideAngular(() => setInterval(() => this.audioTick(), 100));
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.party.stop(); this.social.stop();
    this.lootSubscription?.unsubscribe();
    this.destroyed$.next();
    this.destroyed$.complete();
    clearInterval(this.polling);
    clearInterval(this.audioTimer);
    if (this.socket.connected) void this.socket.emit('tournament:unwatch').catch(() => undefined);
    this.nowPlaying.stop();
    this.audio.setTournamentEffectsActive(false);
    this.clearOwn();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    // The first frame back skips the visual feedback of the time away; sounds kept their own clock meanwhile.
    this.playback?.suppressOnNextFrame();
    // Back on the tab: fetch at once rather than waiting for the next poll (`fetching` keeps it from overlapping).
    if (!document.hidden) void this.refresh();
  }

  /** `queue`: the stream saw a change; if a fetch is in flight its answer may predate it, so fetch again once it lands. */
  async refresh(queue = false) {
    if (this.destroyed) return;
    if (this.fetching) { if (queue) this.refetch = true; return; }
    this.loadCatalog();
    this.fetching = true;
    try {
      const sentAt = this.lastFetchAt = performance.now();
      const matchId = this.arena?.battle.id ?? '';
      const cursor = this.playback?.throughTick ?? -1;
      const next = await firstValueFrom(this.api.get<any>(`/tournament?afterTick=${cursor}&matchId=${encodeURIComponent(matchId)}`).pipe(timeout(8000), takeUntil(this.destroyed$)));
      const receivedAt = performance.now();
      if (this.destroyed) return;
      if (this.state?.id !== next.id) this.previewTeam = null;
      if (this.state?.match?.id !== next.match?.id || this.preBattle(this.state?.match) !== this.preBattle(next.match)) {
        this.expandedTeams = this.preBattle(next.match) ? new Set([next.match.sideA, next.match.sideB]) : new Set();
        this.foldForNextMatch();
      }
      this.state = next;
      this.pollTiming = { sentAt, receivedAt };
      const serverNow = Date.parse(next.now);
      if (Number.isFinite(serverNow)) this.offset = serverNow - Date.now();
      this.prepareArena();
      if (this.arena && this.playback) {
        const match = next.match;
        this.playback.receive(match.tick, match.events, serverNow, sentAt, receivedAt);
        if (match.phase === 'result' && this.playback.finished(receivedAt)) this.revealResult();
      }
      this.applyOwn(next.match);
      if (!this.resultPending) {
        this.visibleBalance = next.balance;
        if (typeof next.balanceVersion === 'number' && this.character.character()?.soulTokens !== next.balance) {
          this.character.applyPatch({ soulTokens: next.balance, stateVersion: next.balanceVersion });
        }
      }
      this.syncMusic();
    } catch (error) {
      if (!this.destroyed && !this.state) this.showError(error);
    } finally {
      this.fetching = false;
      if (this.refetch && !this.destroyed) { this.refetch = false; void this.refresh(); }
    }
  }

  protected get celebrating(): boolean {
    return this.state?.phase === 'celebration' && !!this.state.champion && !this.resultPending &&
      this.state.match?.phase !== 'cancelled';
  }

  private syncMusic(): void {
    if (this.state?.enabled && !this.destroyed) this.nowPlaying.start(); else this.nowPlaying.stop();
    this.music.setScene(!this.state?.enabled ? null : this.celebrating ? 'champions' : 'radio');
  }

  /** The match still playing back on screen: its result (winner, payouts, ledger) waits for the last fall. */
  protected get resultPending(): boolean {
    return this.state?.match?.phase === 'result' && !!this.arena && this.resultShownFor !== this.arena.battle.id;
  }

  /** The match whose result is on screen: its arena stays behind the scoreboard until the next match opens. */
  private resultShownFor: string | null = null;

  /** The playback has finished: show the result over the arena, to the stands' applause. */
  private revealResult() {
    const id = this.arena?.battle.id;
    if (!id || this.resultShownFor === id) return;
    this.resultShownFor = id;
    this.audio.playCrowd('applause');
  }

  private loadCatalog() {
    if (this.catalogReady || this.catalogLoading) return;
    this.catalogLoading = true;
    void this.catalog.load().then(() => {
      if (this.destroyed) return;
      this.catalogReady = true;
      this.prepareArena();
    }).catch(error => { if (!this.destroyed) this.showError(error); })
      .finally(() => { this.catalogLoading = false; });
  }

  private prepareArena() {
    const match = this.state?.match;
    const current = !!this.arena && this.arena.battle.id === match?.id;
    if (!this.catalogReady || !match?.actors || (match.phase !== 'playing' && !(current && match.phase === 'result'))) {
      this.releaseArena();
      return;
    }
    if (current) return;
    this.focusedFighterId = null;
    this.arena = tournamentArena(match, [...this.state.roster, ...(this.state.defending ?? [])], id => this.catalog.item(id));
    const battle = this.arena.battle;
    this.playback = new TournamentPlayback(battle.startAtMs, battle.endAtMs, battle.tickMs);
    this.playback.receive(match.tick, match.events, Date.parse(this.state.now), this.pollTiming.sentAt, this.pollTiming.receivedAt);
    // The arena may be made when the catalogue lands, after the view: the viewer's own fighter applies here too.
    this.applyOwn(match);
    this.audio.setTournamentEffectsActive(true);
  }

  private releaseArena() {
    this.clearOwn();
    this.arena = null;
    this.resultShownFor = null;
    this.focusedFighterId = null;
    this.playback = null;
    this.audio.setTournamentEffectsActive(false);
  }

  /**
   * The match clock follows the battle on screen (the playback's delayed, monotonic time), like the light, the bombs
   * and the sounds; the server's clock only stands in before the playback exists.
   */
  protected readonly matchClock = () => this.playback?.now(performance.now()) ?? this.serverClock();
  /** The server's clock (the deadlines' time base). */
  protected readonly serverClock = () => Date.now() + this.offset;
  seconds(deadline: string) { return Math.max(0, Math.ceil((Date.parse(deadline) - Date.now() - this.offset) / 1000)); }
  protected previewTeam: string | null = null;
  protected expandedTeams = new Set<string>();
  protected preBattle(match: { phase?: string } | null | undefined): boolean {
    return match?.phase === 'betting' || match?.phase === 'simulating';
  }
  protected cupTeams(): string[] {
    return this.state?.defending ? [...this.colors, 'idle-lords'] : this.colors;
  }
  protected teamName(team: string): string {
    return tournamentTeamName(team, this.state?.defendingStreak);
  }
  /** The wagers tab at the bottom left during the fight: folded when a match opens; it shares the left side with team A's roster. */
  protected wagersOpen = false;
  protected foldForNextMatch(): void { this.wagersOpen = false; }
  protected toggleWagers(): void {
    this.wagersOpen = !this.wagersOpen;
    const left = this.state?.match?.sideA;
    if (this.wagersOpen && left) this.expandedTeams.delete(left);
  }
  protected toggleTeam(team: string): void {
    if (this.expandedTeams.has(team)) this.expandedTeams.delete(team);
    else {
      this.expandedTeams.add(team);
      if (team === this.state?.match?.sideA) this.wagersOpen = false;
    }
  }
  @HostListener('document:keydown.escape')
  protected closeTeam(): void {
    if (this.previewTeam) this.previewTeam = null;
    else this.expandedTeams.clear();
  }
  protected bracketRounds() {
    const bracket: Array<{ sideA: string; sideB: string; winner?: 'a' | 'b' }> = this.state?.bracket ?? [];
    const winner = (index: number) => {
      const match = bracket[index];
      return match?.winner && !(this.resultPending && index === bracket.length - 1)
        ? match.winner === 'a' ? match.sideA : match.sideB : null;
    };
    return [
      { title: this.locale.t('Quarterfinals'), pairs: [0, 1, 2, 3].map(index => [this.colors[index * 2], this.colors[index * 2 + 1]]) },
      { title: this.locale.t('Semifinals'), pairs: [[winner(0), winner(1)], [winner(2), winner(3)]] },
      { title: this.locale.t('Final'), pairs: [[winner(4), winner(5)]] },
      ...(this.state?.defending ? [{ title: this.locale.t('Title defense'), pairs: [[winner(6), 'idle-lords']] }] : []),
    ].map((round, column) => ({
      title: round.title,
      matches: round.pairs.map((pair, index) => {
        const ordinal = [0, 4, 6, 7][column] + index;
        const match = bracket[ordinal];
        return { teams: match ? [match.sideA, match.sideB] : pair, winner: winner(ordinal), current: ordinal === bracket.length - 1 };
      }),
    }));
  }
  fighters(team: string) {
    return team === 'idle-lords' ? this.state?.defending ?? [] : (this.state?.roster ?? []).filter((fighter: any) => fighter.team === team);
  }
  protected focusedFighter() {
    const id = this.focusedFighterId;
    if (!id) return null;
    return this.state?.roster?.find((fighter: { id: string }) => fighter.id === id) ??
      this.state?.defending?.find((fighter: { id: string }) => fighter.id === id) ?? null;
  }

  protected eliminated(team: string): boolean {
    const bracket = this.state?.bracket ?? [];
    return bracket.some((round: { winner?: 'a' | 'b'; sideA: string; sideB: string }, index: number) =>
      !(this.resultPending && index === bracket.length - 1) &&
      ((round.winner === 'a' && round.sideB === team) || (round.winner === 'b' && round.sideA === team)));
  }

  pool(side: string): number {
    return (this.state?.match?.bets ?? []).filter((bet: any) => bet.side === side).reduce((sum: number, bet: any) => sum + Number(bet.amount ?? 0), 0);
  }
  /** The house stake on this side, when no player bet there. */
  /** Soul Tokens for the header: the tournament's own balance once polled, else the Character store. */
  protected headerBalance(): number | undefined { return this.visibleBalance ?? this.character.character()?.soulTokens; }
  protected houseOn(side: string): boolean { return !!this.state?.match?.bets?.some((bet: any) => bet.side === side && bet.house); }
  /** After a match: every wager with its gain or loss, for everyone to see. */
  protected ledger(): TournamentLedgerRow[] {
    const match = this.state?.match;
    if (!match?.ledger || this.resultPending) return [];
    return match.ledger.map((row: any) => ({
      name: row.house ? this.locale.t('The house') : row.name ?? '—', house: !!row.house,
      team: row.side === 'a' ? match.sideA : match.sideB, amount: Number(row.amount), net: Number(row.payout) - Number(row.amount),
    }));
  }
  /** Whether a drawn, unlocked player still has setup to do (a dot on the Battle Setup tab). */
  protected setupPending(): boolean {
    const self = this.character.character()?.id;
    return this.state?.phase === 'preparation' && (this.state?.roster ?? []).some((fighter: any) => fighter.id === self && fighter.locked === false);
  }
  odds(side: string) {
    const wagered = this.pool(side);
    const other = this.pool(side === 'a' ? 'b' : 'a');
    if (!wagered) return '—';
    return (other ? (wagered + other) * (1 - this.state.match.rakeBps / 10000) / wagered : 1).toFixed(2) + '×';
  }
  async bet(side: 'a' | 'b') { await this.submit('/tournament/bet', { matchId: this.state.match.id, side, amount: this.amount }); }
  private async submit(path: string, body: unknown) {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try { await firstValueFrom(this.api.post(path, body).pipe(timeout(8000), takeUntil(this.destroyed$))); await this.refresh(); }
    catch (error) { if (!this.destroyed) this.showError(error); }
    finally { this.busy = false; }
  }
  private showError(error: any) {
    const message = error?.error?.message;
    this.error = Array.isArray(message) ? message.join(' · ') : message ?? 'A operação do torneio falhou.';
  }
}
