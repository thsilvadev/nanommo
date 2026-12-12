import { CommonModule } from '@angular/common';
import { Component, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, Subscription, firstValueFrom, takeUntil, timeout } from 'rxjs';
import { BrowserNotificationsService } from '../../../core/browser-notifications.service';
import { GameAudioService } from '../../../shared/game-audio.service';
import { LoginMusicService } from '../../../shared/login-music.service';
import { ApiService } from '../../../core/api.service';
import { BattleStore, CharacterStore } from '../../../core/game.store';
import { CatalogService } from '../../../core/catalog.service';
import { GambitEditorComponent } from '../../gambit/gambit-editor.component';
import { IdleChatComponent } from '../idle-chat.component';
import { ArenaSceneComponent, type ArenaSpectatorSource } from '../arena/arena-scene.component';
import { TOURNAMENT_POLL_MS, TournamentPlayback } from './tournament-playback';
import { tournamentArena, tournamentFrame, type TournamentArena } from './tournament-arena';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, GambitEditorComponent, IdleChatComponent, ArenaSceneComponent],
  templateUrl: './tournament.component.html',
  styleUrl: './tournament.component.css',
})
export class TournamentComponent implements OnInit, OnDestroy {
  private readonly destroyed$ = new Subject<void>();
  private readonly notifications = inject(BrowserNotificationsService);
  private readonly audio = inject(GameAudioService);
  private readonly loginMusic = inject(LoginMusicService);
  private readonly api = inject(ApiService);
  readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);
  private readonly battles = inject(BattleStore);
  private lootSubscription?: Subscription;
  @ViewChild(GambitEditorComponent) private editor?: GambitEditorComponent;
  state: any;
  amount = 10;
  protected visibleBalance: number | undefined;
  error = '';
  busy = false;
  editing = false;
  gear: Record<string, string> = {};
  courtesy = ['', '', '', ''];
  readonly colors = ['yellow', 'green', 'white', 'black', 'purple', 'brown', 'blue', 'red'];
  private polling?: ReturnType<typeof setInterval>;
  private fetching = false;
  private destroyed = false;
  private preparationId = '';
  private playback: TournamentPlayback | null = null;
  arena: TournamentArena | null = null;
  protected focusedFighterId: string | null = null;
  protected catalogReady = false;
  private catalogLoading = false;
  private offset = 0;
  private pollTiming = { sentAt: 0, receivedAt: 0 };
  readonly spectator: ArenaSpectatorSource = {
    now: () => this.playback?.now(performance.now()) ?? 0,
    frame: now => {
      const arena = this.arena, playback = this.playback;
      if (!arena || !playback) return null;
      for (const event of playback.feedback(now)) {
        this.audio.playTournamentEvent(event, arena.weapons.get(event.actorId) ?? []);
      }
      return tournamentFrame(arena, playback.events, now, playback.feedbackAfter);
    },
  };

  ngOnInit() {
    this.lootSubscription = this.battles.observeSessionLoot();
    void this.loginMusic.fadeOut(500);
    void this.notifications.syncExistingSubscription();
    this.onVisibilityChange();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.lootSubscription?.unsubscribe();
    this.destroyed$.next();
    this.destroyed$.complete();
    clearInterval(this.polling);
    this.audio.setTournamentEffectsActive(false);
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    clearInterval(this.polling);
    this.playback?.suppressOnNextFrame();
    this.audio.setTournamentEffectsActive(!document.hidden && !!this.arena);
    if (!document.hidden) {
      void this.refresh();
      this.polling = setInterval(() => void this.refresh(), TOURNAMENT_POLL_MS);
    }
  }

  async refresh() {
    if (this.fetching || this.destroyed) return;
    this.loadCatalog();
    this.fetching = true;
    try {
      const sentAt = performance.now();
      const matchId = this.arena?.battle.id ?? '';
      const cursor = this.playback?.throughTick ?? -1;
      const next = await firstValueFrom(this.api.get<any>(`/tournament?afterTick=${cursor}&matchId=${encodeURIComponent(matchId)}`).pipe(timeout(8000), takeUntil(this.destroyed$)));
      const receivedAt = performance.now();
      if (this.destroyed) return;
      this.state = next;
      this.pollTiming = { sentAt, receivedAt };
      const serverNow = Date.parse(next.now);
      if (Number.isFinite(serverNow)) this.offset = serverNow - Date.now();
      this.prepareArena();
      if (this.arena && this.playback) {
        const match = next.match;
        this.playback.receive(match.tick, match.events, serverNow, sentAt, receivedAt);
        if (match.phase === 'result' && this.playback.finished(receivedAt)) this.releaseArena();
      }
      if (!this.resultPending) {
        this.visibleBalance = next.balance;
        if (typeof next.balanceVersion === 'number' && this.character.character()?.soulTokens !== next.balance) {
          this.character.applyPatch({ soulTokens: next.balance, stateVersion: next.balanceVersion });
        }
      }
      this.restorePreparation();
    } catch (error) {
      if (!this.destroyed && !this.state) this.showError(error);
    } finally { this.fetching = false; }
  }

  protected get resultPending(): boolean {
    return this.state?.match?.phase === 'result' && !!this.arena;
  }

  private loadCatalog() {
    if (this.catalogReady || this.catalogLoading) return;
    this.catalogLoading = true;
    void this.catalog.load().then(() => {
      if (this.destroyed) return;
      this.catalogReady = true;
      this.prepareArena();
      this.restorePreparation();
    }).catch(error => { if (!this.destroyed) this.showError(error); })
      .finally(() => { this.catalogLoading = false; });
  }

  private restorePreparation() {
    const next = this.state;
    if (!this.catalogReady || !next?.preparation || next.id === this.preparationId) return;
    this.preparationId = next.id;
    this.gear = Object.fromEntries(next.preparation.gear.map((row: { slot: string; id: string }) => [row.slot, row.id]));
    const selected: string[] = next.preparation.courtesy;
    const potions = selected.filter(id => this.category(id) === 'potions');
    this.courtesy = [potions[0] ?? '', potions[1] ?? '', selected.find(id => this.category(id) === 'tonics') ?? '',
      selected.find(id => this.category(id) === 'super_tonics') ?? ''];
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
    this.audio.setTournamentEffectsActive(!document.hidden);
  }

  private releaseArena() {
    this.arena = null;
    this.focusedFighterId = null;
    this.playback = null;
    this.audio.setTournamentEffectsActive(false);
  }

  category(id: string): string {
    const item = this.catalog.item(id) as { alchemyCategory?: string } | undefined;
    return item?.alchemyCategory ?? (id.startsWith('pot_') ? 'potions' : '');
  }
  choices(category: string) {
    return this.catalog.items().filter(item => item.type === 'consumable' && !/fairy/i.test(item.id) && this.category(item.id) === category);
  }
  trackOption(_index: number, option: { id: string }) { return option.id; }
  options(slot: string) {
    return (this.state?.preparation?.options ?? []).filter((option: any) => {
      const item = this.catalog.item(option.itemId) as ({ levelReq?: number; slot?: string; secondaryHand?: boolean } | undefined);
      return !!item && (item.levelReq ?? 1) <= this.state.preparation.level &&
        (item.slot === slot || (slot === 'offHand' && item.secondaryHand) ||
          (item.slot === 'accessory' && slot.startsWith('accessory')));
    });
  }
  selectedItems() { return this.courtesy.filter(Boolean); }
  weaponTypes() {
    return ['mainHand', 'offHand'].map(slot => {
      const source = this.options(slot).find((option: any) => option.id === this.gear[slot]);
      return this.catalog.item(source?.itemId)?.weaponType;
    }).filter((type): type is NonNullable<typeof type> => !!type);
  }
  hasAlert() {
    const mastery = this.state?.preparation?.mastery ?? [];
    const weapons = this.weaponTypes();
    return (this.state?.preparation?.gambits ?? []).some((line: any) => {
      if (line.enabled === false) return false;
      const action = line.action;
      if (action?.id === 'use_item') return !this.courtesy.includes(action.params?.itemId ?? action.itemId);
      if (action?.id !== 'use_skill') return false;
      const id = action.params?.skillId ?? action.skillId;
      const skill = this.catalog.skills().find(row => row.id === id);
      const rank = mastery.find((row: any) => row.category === skill?.category)?.ranks?.[id] ?? 0;
      return !skill || !weapons.includes(skill.category) || rank < (action.params?.skillRank ?? action.skillRank ?? 1);
    });
  }
  seconds(deadline: string) { return Math.max(0, Math.ceil((Date.parse(deadline) - Date.now() - this.offset) / 1000)); }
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

  skillName(id: string) { return this.catalog.skills().find(skill => skill.id === id)?.name ?? id; }
  pool(side: string): number { return Number(this.state?.match?.bets.find((bet: any) => bet.side === side)?.amount ?? 0); }
  odds(side: string) {
    const wagered = this.pool(side);
    const other = this.pool(side === 'a' ? 'b' : 'a');
    if (!wagered) return '—';
    return (other ? (wagered + other) * (1 - this.state.match.rakeBps / 10000) / wagered : 1).toFixed(2) + '×';
  }
  async save(lock: boolean) {
    if (lock && this.editor?.page() && this.editor.pageDirty('tournament')) {
      this.error = 'Salve as alterações do Gambit antes de confirmar.';
      return;
    }
    const gear = Object.entries(this.gear).filter(([, id]) => id).map(([slot, id]) => ({ slot, id }));
    await this.submit('/tournament/prepare', { tournamentId: this.state.id, gear, courtesy: this.selectedItems(), lock });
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
