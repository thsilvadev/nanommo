import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, firstValueFrom, takeUntil, timeout } from 'rxjs';
import { BrowserNotificationsService } from '../../../core/browser-notifications.service';
import { LoginMusicService } from '../../../shared/login-music.service';
import { ApiService } from '../../../core/api.service';
import { CharacterStore } from '../../../core/game.store';
import { CatalogService } from '../../../core/catalog.service';
import { GambitEditorComponent } from '../../gambit/gambit-editor.component';
import { IdleChatComponent } from '../idle-chat.component';
import { ArenaSceneComponent, type ArenaSpectatorSource } from '../arena/arena-scene.component';
import type { ArenaEvent } from '../arena/arena.types';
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
  private readonly loginMusic = inject(LoginMusicService);
  private readonly api = inject(ApiService);
  readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);
  @ViewChild(GambitEditorComponent) private editor?: GambitEditorComponent;
  state: any;
  amount = 10;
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
  private tick = -1;
  private battleId = '';
  private events: ArenaEvent[] = [];
  arena: TournamentArena | null = null;
  private catalogReady = false;
  private offset = 0;
  readonly spectator: ArenaSpectatorSource = {
    now: () => this.arena
      ? Math.max(this.arena.battle.startAtMs, Math.min(Date.now() + this.offset - 600, this.arena.battle.endAtMs - 1))
      : Date.now(),
    frame: now => this.arena ? tournamentFrame(this.arena, this.events, now) : null,
  };

  ngOnInit() {
    void this.loginMusic.fadeOut(500);
    void this.notifications.syncExistingSubscription();
    void this.catalog.load().then(() => {
      if (this.destroyed) return;
      this.catalogReady = true;
      this.prepareArena();
    }).catch(error => { if (!this.destroyed) this.showError(error); });
    void this.refresh();
    this.polling = setInterval(() => void this.refresh(), 850);
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.destroyed$.next();
    this.destroyed$.complete();
    clearInterval(this.polling);
  }

  async refresh() {
    if (this.fetching || this.destroyed) return;
    this.fetching = true;
    try {
      // A full match is requested upon reconnect or on the first response after a match changes.
      const next = await firstValueFrom(this.api.get<any>(`/tournament?afterTick=${this.tick}`).pipe(timeout(8000), takeUntil(this.destroyed$)));
      if (this.destroyed) return;
      if (next.match?.id !== this.battleId) {
        this.battleId = next.match?.id ?? '';
        this.events = [];
        this.arena = null;
        if (this.tick >= 0 && next.match?.phase === 'playing') {
          this.tick = -1;
          return;
        }
        this.tick = -1;
      }
      this.state = next;
      if (typeof next.balanceVersion === 'number' && this.character.character()?.soulTokens !== next.balance) {
        this.character.applyPatch({ soulTokens: next.balance, stateVersion: next.balanceVersion });
      }
      if (next.now) this.offset = Date.parse(next.now) - Date.now();
      if (next.match?.phase === 'playing') {
        if (next.match.events.length) this.events = [...this.events, ...next.match.events];
        this.tick = next.match.tick;
        this.prepareArena();
      } else {
        this.arena = null;
      }
      if (next.preparation && next.id !== this.preparationId) {
        this.preparationId = next.id;
        this.gear = Object.fromEntries(next.preparation.gear.map((row: any) => [row.slot, row.id]));
        const selected = next.preparation.courtesy as string[];
        const potions = selected.filter(id => this.category(id) === 'potions');
        this.courtesy = [potions[0] ?? '', potions[1] ?? '', selected.find(id => this.category(id) === 'tonics') ?? '',
          selected.find(id => this.category(id) === 'super_tonics') ?? ''];
      }
    } catch (error) {
      if (!this.destroyed && !this.state) this.showError(error);
    } finally { this.fetching = false; }
  }

  private prepareArena() {
    const match = this.state?.match;
    if (!this.catalogReady || match?.phase !== 'playing' || this.arena?.battle.id === match.id) return;
    this.arena = tournamentArena(match, [...this.state.roster, ...(this.state.defending ?? [])], id => this.catalog.item(id));
  }

  category(id: string): string {
    const item = this.catalog.item(id) as { alchemyCategory?: string } | undefined;
    return item?.alchemyCategory ?? (id.startsWith('pot_') ? 'potions' : '');
  }
  choices(category: string) {
    return this.catalog.items().filter(item => item.type === 'consumable' && !/fairy/i.test(item.id) && this.category(item.id) === category);
  }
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
