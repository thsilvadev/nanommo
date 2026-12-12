import { CommonModule } from '@angular/common';
import { Component, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { validateHandLoadout } from '@nanommo/shared';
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
import { GambitEditorComponent } from '../../gambit/gambit-editor.component';
import { IdleChatComponent } from '../idle-chat.component';
import { ArenaSceneComponent, type ArenaSpectatorSource } from '../arena/arena-scene.component';
import { TOURNAMENT_POLL_MS, TournamentPlayback } from './tournament-playback';
import { tournamentArena, tournamentFrame, type TournamentArena } from './tournament-arena';
import { TournamentUnitCardComponent } from './tournament-unit-card.component';
import { TournamentVictoryComponent } from './tournament-victory.component';
import { TournamentBattleIntroComponent } from './tournament-battle-intro.component';
import { tournamentTeamName } from './tournament-team-name';

interface GearOption {
  id: string;
  itemId: string;
  location: string;
  instanceData?: unknown;
}

const GEAR_SLOTS = [
  { id: 'head', label: 'Head' }, { id: 'cape', label: 'Cape' },
  { id: 'body', label: 'Body' }, { id: 'shoes', label: 'Boots' },
  { id: 'mainHand', label: 'Main hand' }, { id: 'offHand', label: 'Off hand' },
  { id: 'accessoryLeft', label: 'Left accessory' }, { id: 'accessoryRight', label: 'Right accessory' },
] as const;
const GEAR_DRAG_TYPE = 'application/x-nanommo-tournament-gear';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, GambitEditorComponent, IdleChatComponent, ArenaSceneComponent,
    TournamentUnitCardComponent, TournamentVictoryComponent, TournamentBattleIntroComponent, GameSettingsComponent],
  providers: [TournamentMusicService],
  templateUrl: './tournament.component.html',
  styleUrls: ['./tournament.component.css', './tournament-bracket.css'],
})
export class TournamentComponent implements OnInit, OnDestroy {
  private readonly destroyed$ = new Subject<void>();
  private readonly notifications = inject(BrowserNotificationsService);
  private readonly audio = inject(GameAudioService);
  private readonly music = inject(TournamentMusicService);
  protected readonly locale = inject(LocaleService);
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
  protected readonly gearSlots = GEAR_SLOTS;
  protected readonly courtesySlots = [
    { category: 'potions', label: 'Potion 1', uses: 4 }, { category: 'potions', label: 'Potion 2', uses: 4 },
    { category: 'tonics', label: 'Tonic', uses: 1 }, { category: 'super_tonics', label: 'Super tonic', uses: 1 },
  ];
  protected pickedSlot: string | null = null;
  protected openCourtesySlot: number | null = null;
  private equipmentChoices: {
    options: GearOption[];
    level: number;
    eligible: GearOption[];
    byId: Map<string, GearOption>;
    slots: Map<string, string[]>;
  } | null = null;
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
    if (document.hidden) this.music.setScene(null);
    else {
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
      if (this.state?.id !== next.id) this.previewTeam = null;
      if (this.state?.match?.id !== next.match?.id || this.preBattle(this.state?.match) !== this.preBattle(next.match)) {
        this.expandedTeams = this.preBattle(next.match) ? new Set([next.match.sideA, next.match.sideB]) : new Set();
      }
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
      this.syncMusic();
      this.restorePreparation();
    } catch (error) {
      if (!this.destroyed && !this.state) this.showError(error);
    } finally { this.fetching = false; }
  }

  protected get celebrating(): boolean {
    return this.state?.phase === 'celebration' && !!this.state.champion && !this.resultPending &&
      this.state.match?.phase !== 'cancelled';
  }

  private syncMusic(): void {
    this.music.setScene(!this.state?.enabled || document.hidden ? null : this.celebrating ? 'champions' : 'radio');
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
    if (!this.catalogReady || !next?.preparation) return;
    const preparationId = next.id + '/' + next.preparation.id;
    if (preparationId === this.preparationId) return;
    this.preparationId = preparationId;
    this.editing = false;
    this.pickedSlot = null;
    this.openCourtesySlot = null;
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
  private availableEquipment() {
    const prep = this.state?.preparation;
    const options: GearOption[] = prep?.options ?? [];
    const level = Number(prep?.level ?? 0);
    if (this.equipmentChoices?.options === options && this.equipmentChoices.level === level) return this.equipmentChoices;
    const eligible: GearOption[] = [];
    const byId = new Map<string, GearOption>();
    const slots = new Map<string, string[]>();
    for (const option of options) {
      const item = this.catalog.item(option.itemId) as ({ levelReq?: number; slot?: string; secondaryHand?: boolean } | undefined);
      if (!item || (item.levelReq ?? 1) > level) continue;
      const compatible = this.gearSlots.map(({ id }) => id).filter(slot =>
        item.slot === slot || (slot === 'offHand' && item.secondaryHand === true) ||
        (item.slot === 'accessory' && slot.startsWith('accessory')));
      if (!compatible.length) continue;
      eligible.push(option);
      byId.set(option.id, option);
      slots.set(option.id, compatible);
    }
    return this.equipmentChoices = { options, level, eligible, byId, slots };
  }

  protected gearInventory(): GearOption[] { return this.availableEquipment().eligible; }
  protected equippedOption(slot: string): GearOption | undefined { return this.availableEquipment().byId.get(this.gear[slot]); }
  protected canEquip(option: GearOption, slot: string): boolean {
    return this.availableEquipment().slots.get(option.id)?.includes(slot) ?? false;
  }

  protected equip(option: GearOption, destination = this.pickedSlot): void {
    if (this.state.preparation.locked) return;
    const compatible = this.availableEquipment().slots.get(option.id) ?? [];
    const slot = destination ?? compatible.find(id => !this.gear[id]) ?? compatible[0];
    if (!slot || !this.canEquip(option, slot)) return;
    const next = { ...this.gear };
    for (const { id } of this.gearSlots) if (id !== slot && next[id] === option.id) delete next[id];
    next[slot] = option.id;
    const item = (id: string) => {
      const option = this.availableEquipment().byId.get(id);
      return option ? this.catalog.item(option.itemId) : undefined;
    };
    const main = item(next['mainHand']) as { twoHanded?: boolean } | undefined;
    if (slot === 'mainHand' && main?.twoHanded) delete next['offHand'];
    const errors = validateHandLoadout(main, item(next['offHand']));
    if (errors.length) {
      this.error = errors.join(' · ');
      return;
    }
    this.error = '';
    this.gear = next;
    this.pickedSlot = slot;
  }

  protected unequip(): void {
    if (this.pickedSlot && !this.state.preparation.locked) delete this.gear[this.pickedSlot];
  }

  protected dragGear(event: DragEvent, option: GearOption): void {
    if (!event.dataTransfer || this.state.preparation.locked) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(GEAR_DRAG_TYPE, option.id);
  }

  protected allowGearDrop(event: DragEvent): void {
    if (!this.state.preparation.locked && event.dataTransfer?.types.includes(GEAR_DRAG_TYPE)) event.preventDefault();
  }

  protected dropGear(event: DragEvent, slot: string): void {
    event.preventDefault();
    const option = this.gearInventory().find(row => row.id === event.dataTransfer?.getData(GEAR_DRAG_TYPE));
    if (option) this.equip(option, slot);
  }

  protected selectCourtesy(index: number, itemId: string): void {
    if (this.state.preparation.locked) return;
    this.courtesy[index] = itemId;
    this.openCourtesySlot = null;
  }

  selectedItems() { return this.courtesy.filter(Boolean); }
  weaponTypes() {
    return ['mainHand', 'offHand'].map(slot => {
      const source = this.equippedOption(slot);
      return source ? this.catalog.item(source.itemId)?.weaponType : undefined;
    }).filter((type): type is NonNullable<typeof type> => !!type);
  }
  unavailableGambitRows(): number[] {
    const mastery = this.state?.preparation?.mastery ?? [];
    const weapons = this.weaponTypes();
    const unavailable = (line: any) => {
      if (line.enabled === false) return false;
      const action = line.action;
      if ((action?.id ?? action?.type) === 'use_item') return !this.courtesy.includes(action.params?.itemId ?? action.itemId);
      if ((action?.id ?? action?.type) !== 'use_skill') return false;
      const id = action.params?.skillId ?? action.skillId;
      const skill = this.catalog.skills().find(row => row.id === id);
      const rank = mastery.find((row: any) => row.category === skill?.category)?.ranks?.[id] ?? 0;
      return !skill || !weapons.includes(skill.category) || rank < (action.params?.skillRank ?? action.skillRank ?? 1);
    };
    return (this.state?.preparation?.gambits ?? []).flatMap((line: any, index: number) => unavailable(line) ? [index + 1] : []);
  }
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
  protected toggleTeam(team: string): void {
    if (this.expandedTeams.has(team)) this.expandedTeams.delete(team);
    else this.expandedTeams.add(team);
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

  protected trackMastery(_index: number, mastery: { category: string }): string { return mastery.category; }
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
