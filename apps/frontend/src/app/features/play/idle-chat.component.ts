import { CommonModule } from '@angular/common';
import { OnlineCountStore } from '../../core/online-count.store';
import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, effect, inject, input, model, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { GameSocketService } from '../../core/game.socket.service';
import { ChatNoticeService } from '../../core/chat-notice.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { TownStore } from '../../core/town.store';
import { CatalogService } from '../../core/catalog.service';
import { GmTeleportStore } from '../../core/gm-teleport.store';
import { formatServerAnnounce } from '../../core/server-announce-text';
import { isTypingTarget } from '../../shared/typing-target';

type ChatRow = {
  id: string;
  channel: 'global' | 'journal' | 'crafts' | 'market';
  message: string;
  sentAt: string;
  username?: string;
  characterId?: string;
  severity?: 'success' | 'error' | 'tournament';
  /** `server_announce` (yellow, also on screen) or `event_find` (yellow, chat only). */
  type?: string;
  key?: string;
  params?: Record<string, unknown>;
};

@Component({
  selector: 'app-idle-chat',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './idle-chat.component.html',
  styleUrl: './idle-chat.component.css',
  styles: [`
    .chat-toggle { align-self:center; flex:none; width:26px; height:18px; padding:0; background:#17110d; border:1px solid #c49a50; border-radius:3px; color:#ffd36a; font:10px/16px Arial; cursor:pointer; text-shadow:none; }
    .chat-toggle:hover { background:#3a2815; }
    .chat-toggle:focus-visible { outline:2px solid #ffd36a; outline-offset:1px; }
    .chat-unread { color:#ffd36a; font:bold 11px Arial; letter-spacing:0; white-space:nowrap; }
    .chat-history.chat-closed { display:none; }
    /* The world map is bright: text alone would not read there. */
    :host(.over-map) .idle-chat:not(:hover):not(:focus-within) { background:linear-gradient(90deg,#100d0bc4,#100d0ba0 55%,#100d0b38) border-box; }
  `],
  host: { '(document:keydown)': 'onKey($event)', '(document:pointerdown)': 'focusByPointer = true' },
})
export class IdleChatComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('history') history?: ElementRef<HTMLDivElement>;
  @ViewChild('field') field?: ElementRef<HTMLInputElement>;
  /** Over the Play canvas the chat can be closed down to its title and message field. */
  readonly collapsible = input(false);
  readonly open = model(true);
  readonly closed = computed(() => this.collapsible() && !this.open());
  /** Messages that arrived while closed. */
  readonly unread = signal(0);
  protected focusByPointer = false;
  readonly messages = signal<ChatRow[]>([]);
  private readonly onlineCount = inject(OnlineCountStore);
  readonly connectedUsersOnline = this.onlineCount.count;
  readonly craftsEnabled = signal(localStorage.getItem('nanommo.chat.crafts.enabled') !== 'false');
  setCraftsEnabled(enabled: boolean): void { this.craftsEnabled.set(enabled); localStorage.setItem('nanommo.chat.crafts.enabled', String(enabled)); if (enabled) this.scrollToBottom(); }
  readonly journalEnabled = signal(localStorage.getItem('nanommo.chat.journal.enabled') !== 'false');
  readonly marketEnabled = signal(localStorage.getItem('nanommo.chat.market.enabled') !== 'false');
  setMarketEnabled(enabled: boolean): void { this.marketEnabled.set(enabled); localStorage.setItem('nanommo.chat.market.enabled', String(enabled)); if (enabled) this.scrollToBottom(); }
  readonly draft = signal('');
  readonly sending = signal(false);
  readonly error = signal('');
  readonly fontSizeLevel = signal(Math.max(0, Math.min(2, Number(localStorage.getItem('nanommo.chat.font-size') ?? 0) || 0)));
  readonly visibleMessages = computed(() => this.messages()
    .filter(row => (row.channel !== 'journal' || this.journalEnabled()) && (row.channel !== 'crafts' || this.craftsEnabled()) && (row.channel !== 'market' || this.marketEnabled()))
    .slice(-40));
  private readonly subscriptions: Subscription[] = [];
  private wasAtBottom = true;
  private viewReady = false;
  private noticeSeq = 0;
  private historyInFlight: Promise<void> | null = null;
  private historyRetryAt = 0;
  private readonly notices = inject(ChatNoticeService);
  private readonly town = inject(TownStore);
  private readonly characters = inject(CharacterStore);
  protected readonly locale = inject(LocaleService);
  private readonly catalog = inject(CatalogService);
  private readonly gmTeleport = inject(GmTeleportStore);

  constructor(private readonly api: ApiService, private readonly socket: GameSocketService) {
    effect(() => { if (!this.closed()) { this.unread.set(0); this.scrollToBottom(); } }, { allowSignalWrites: true });
  }

  /** Over the canvas, Enter goes to the message field (letters are window keys) and Esc leaves it. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Tab') this.focusByPointer = false;
    const field = this.field?.nativeElement;
    if (!field || !this.collapsible()) return;
    if (event.key === 'Escape' && event.target === field) { field.blur(); return; }
    if (event.key !== 'Enter' || event.repeat || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (isTypingTarget(event.target) || document.querySelector('[aria-modal="true"]')) return;
    // A button reached with Tab keeps its Enter; one merely clicked before does not.
    if (!this.focusByPointer && event.target instanceof Element && event.target.closest('button, a, [tabindex]')) return;
    event.preventDefault();
    field.focus();
  }

  ngOnInit(): void {
    this.socket.connect();
    this.subscriptions.push(this.socket.on<ChatRow>('chat:message').subscribe(row => this.append(row)));
    this.subscriptions.push(this.socket.on<{ connectedUsersOnline: number }>('chat:connectedUsers').subscribe(payload => {
      this.onlineCount.set(Number(payload?.connectedUsersOnline));
    }));
    this.subscriptions.push(this.socket.on<ChatRow>('chat:journal').subscribe(row => this.append({ ...row, channel: 'journal' })));
    this.subscriptions.push(this.notices.notices$.subscribe(notice => this.appendLocalError(notice.message)));
    this.subscriptions.push(this.socket.on<{ candidateName?: string | null; reason?: string }>('party:inviteDeclined').subscribe(notice => {
      const text = notice?.reason === 'expired' ? '{name} did not answer the invite.' : '{name} declined the invite.';
      this.notices.error(this.locale.t(text).replace('{name}', notice?.candidateName || '?'));
    }));
    this.subscriptions.push(this.socket.onConnectionState().subscribe(state => {
      if (state === 'connected') { void this.loadHistory(); void this.gmTeleport.refreshFor(this.characters.character()?.id); }
    }));
    void this.loadHistory();
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.scrollToBottom();
  }

  ngOnDestroy(): void { for (const subscription of this.subscriptions) subscription.unsubscribe(); }

  loadHistory(): Promise<void> {
    if (this.historyInFlight) return this.historyInFlight;
    if (Date.now() < this.historyRetryAt) return Promise.resolve();
    const pending = this.readHistory().finally(() => {
      if (this.historyInFlight === pending) this.historyInFlight = null;
    });
    this.historyInFlight = pending;
    return pending;
  }

  private historyFailure(error: any, message: string): { rows: ChatRow[]; error: string } {
    if (error?.status === 429) {
      const now = Date.now();
      const retryAfter = error.headers?.get('Retry-After');
      const seconds = retryAfter == null ? NaN : Number(retryAfter);
      const until = Number.isFinite(seconds) ? now + Math.max(0, seconds) * 1000 : Date.parse(retryAfter ?? '');
      // Cross-origin responses may not expose Retry-After. Match the default server window then.
      this.historyRetryAt = Math.max(this.historyRetryAt, Number.isFinite(until) && until > now ? until : now + 60_000);
    }
    return { rows: [], error: message };
  }

  private async readHistory(): Promise<void> {
    const followBottom = this.wasAtBottom;
    const [globalResult, systemResult, craftResult, marketResult] = await Promise.all([
      this.api.get<ChatRow[]>('/chat/history/global?limit=40').toPromise()
        .then(rows => ({ rows: rows ?? [], error: '' }))
        .catch(error => this.historyFailure(error, 'Unable to load Global chat history.')),
      this.api.get<ChatRow[]>('/chat/history/journal?limit=40').toPromise()
        .then(rows => ({ rows: rows ?? [], error: '' }))
        .catch(error => this.historyFailure(error, 'Unable to load System history.')),
      this.api.get<ChatRow[]>('/chat/history/crafts?limit=40').toPromise().then(rows => ({ rows: rows ?? [], error: '' })).catch(error => this.historyFailure(error, 'Unable to load Crafts history.')),
      this.api.get<ChatRow[]>('/chat/history/market?limit=40').toPromise().then(rows => ({ rows: rows ?? [], error: '' })).catch(error => this.historyFailure(error, 'Unable to load Market history.')),
    ]);
    this.merge([
      ...globalResult.rows,
      ...craftResult.rows,
      ...marketResult.rows,
      ...systemResult.rows.map(row => ({ ...row, channel: 'journal' as const })),
    ]);
    this.error.set([globalResult.error, systemResult.error, craftResult.error, marketResult.error].filter(Boolean).join(' '));
    if (systemResult.rows.some(row => row.severity === 'error')) {
      this.setChannelEnabled('journal', true);
    } else if (followBottom) {
      this.scrollToBottom();
    }
  }

  changeFontSize(delta: number): void {
    const next = Math.max(0, Math.min(2, this.fontSizeLevel() + delta));
    this.fontSizeLevel.set(next);
    localStorage.setItem('nanommo.chat.font-size', String(next));
    this.scrollToBottom();
  }

  setJournalEnabled(enabled: boolean): void {
    this.setChannelEnabled('journal', enabled);
  }

  /** Shared activation behavior for channel toggles, so future channels follow the same UX. */
  private setChannelEnabled(channel: ChatRow['channel'], enabled: boolean): void {
    if (channel === 'journal') {
      this.journalEnabled.set(enabled);
      localStorage.setItem('nanommo.chat.journal.enabled', String(enabled));
    }
    if (enabled) this.scrollToBottom();
  }

  onScroll(): void {
    const el = this.history?.nativeElement;
    if (el) this.wasAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 8;
  }

  onDraftInput(event: Event): void { this.draft.set((event.target as HTMLInputElement).value); this.open.set(true); }

  async send(): Promise<void> {
    const text = this.draft().trim();
    if (!text || this.sending()) return;
    // Slash commands are local intents: they never reach the Global channel.
    if (text.startsWith('/')) { this.draft.set(''); await this.runCommand(text); return; }
    if (text.length > 200) { this.error.set('Messages may contain at most 200 characters.'); return; }
    if (!this.socket.connected) { this.error.set('Chat is disconnected; message was not sent.'); return; }
    this.sending.set(true);
    this.error.set('');
    try {
      const result: any = await this.socket.emit<any>('chat:send', { channel: 'global', message: text });
      if (result?.error || result?.success === false) throw new Error(String(result?.error ?? 'Message was rejected.'));
      const accepted: any = result?.message?.id ? result.message : result;
      if (!accepted?.id || accepted?.channel !== 'global' || typeof accepted?.message !== 'string' || !accepted?.sentAt) {
        throw new Error('The server did not confirm this message; it was not added to chat.');
      }
      this.append(accepted);
      this.draft.set('');
    } catch (error: any) {
      if (error?.message === 'PROHIBITED_CHAT_MESSAGE') {
        this.draft.set('');
        this.notices.error(this.locale.t('Wash your mouth out with soap!'));
      } else {
        this.error.set(error?.message ?? 'Message was not accepted.');
      }
    } finally {
      this.sending.set(false);
    }
  }

  private async runCommand(text: string): Promise<void> {
    const command = text.slice(1).trim().split(/\s+/)[0].toLowerCase();
    if (command !== 'sleep' && command !== 'dance' && command !== 'sit') { await this.runServerCommand(text); return; }
    const notInTown = command === 'sleep' ? 'You can only sleep in town.' : 'You can only do that in town.';
    if (!this.town.isTown(this.characters.character()?.currentMapId)) { this.notices.error(this.locale.t(notInTown)); return; }
    try {
      if (command === 'sleep') await this.town.sleep();
      else await this.town.emote(command);
    } catch (error: any) {
      const code = String(error?.message ?? '');
      this.notices.error(this.locale.t(code === 'NOT_IN_TOWN' ? notInTown : code || 'Unknown command.'));
    }
  }

  /**
   * Any other slash command goes to the server as a GM command. Accounts that are
   * not GMs (and unknown commands) get UNKNOWN_COMMAND, shown like before; a GM
   * sees the answer as a System line.
   */
  private async runServerCommand(text: string): Promise<void> {
    if (!this.socket.connected) { this.error.set('Chat is disconnected; message was not sent.'); return; }
    let reply: { success?: boolean; message?: string; error?: string } | null = null;
    try { reply = await this.socket.emit<any>('gm:command', { line: text }); } catch { reply = null; }
    if (reply?.success && typeof reply.message === 'string') {
      if (text.slice(1).trim().split(/\s+/)[0].toLowerCase() === 'teleport') await this.gmTeleport.refreshFor(this.characters.character()?.id);
      this.appendLocalNotice(reply.message); return;
    }
    const error = reply?.error;
    if (!error || error === 'UNKNOWN_COMMAND') { this.notices.error(this.locale.t('Unknown command.')); return; }
    this.appendLocalError(error);
  }

  /** A System line that is not an error (GM command answers); shown even if System was hidden. */
  private appendLocalNotice(message: string): void {
    this.append({ id: `local-notice-${Date.now()}-${++this.noticeSeq}`, channel: 'journal', severity: 'success', message, sentAt: new Date().toISOString() });
    if (!this.journalEnabled()) this.setChannelEnabled('journal', true);
    this.scrollToBottom();
  }

  private appendLocalError(message: string): void {
    this.append({ id: `local-notice-${Date.now()}-${++this.noticeSeq}`, channel: 'journal', severity: 'error', message, sentAt: new Date().toISOString() });
  }

  rowLabel(row: ChatRow): string { return row.username || 'Unknown'; }

  isAnnounce(row: ChatRow): boolean { return row.type === 'server_announce' || row.type === 'event_find' || row.type === 'essence_find'; }

  /** Server announcements are localized from their key; everything else shows as sent. */
  rowText(row: ChatRow): string {
    if (!row.key) return row.channel === 'journal' ? this.locale.journalText(row.message) : row.message;
    const mapName = (id: string) => this.catalog.mapList()?.find((m: any) => m?.id === id)?.name ?? id;
    return formatServerAnnounce(row, this.locale.locale(), (id) => this.catalog.itemName(id), mapName);
  }
  trackRow(_index: number, row: ChatRow): string { return row.id; }

  private append(row: ChatRow): void {
    if (!row || typeof row.message !== 'string' || !(['global', 'journal', 'crafts', 'market'] as string[]).includes(row.channel)) return;
    const follow = this.wasAtBottom;
    const isSystemError = row.channel === 'journal' && row.severity === 'error';
    const known = this.messages().some(message => message.id === row.id);
    this.merge([row]);
    if (this.closed() && !known && this.visibleMessages().some(message => message.id === row.id)) this.unread.update(count => count + 1);
    if (isSystemError) {
      // Important System errors must be visible even when the user had hidden System
      // or scrolled up; activate the channel and bring the newest message into view.
      const wasEnabled = this.journalEnabled();
      this.setChannelEnabled('journal', true);
      if (wasEnabled) this.scrollToBottom();
    } else if (follow && this.viewReady) {
      this.scrollToBottom();
    }
  }

  private merge(rows: ChatRow[]): void {
    const all = new Map<string, ChatRow>();
    for (const row of [...this.messages(), ...rows]) {
      if (!row?.id || !row.sentAt || typeof row.message !== 'string') continue;
      const channel: ChatRow['channel'] = row.channel === 'journal' || row.channel === 'crafts' || row.channel === 'market' ? row.channel : 'global';
      all.set(row.id, { ...row, channel });
    }
    const merged = [...all.values()].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt) || a.id.localeCompare(b.id));
    const globalRows = merged.filter(row => row.channel === 'global').slice(-40);
    const journalRows = merged.filter(row => row.channel === 'journal').slice(-40);
    const craftRows = merged.filter(row => row.channel === 'crafts').slice(-40);
    const marketRows = merged.filter(row => row.channel === 'market').slice(-40);
    this.messages.set([...globalRows, ...journalRows, ...craftRows, ...marketRows].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt) || a.id.localeCompare(b.id)));
  }

  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      const el = this.history?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
        this.wasAtBottom = true;
      }
    });
  }
}
