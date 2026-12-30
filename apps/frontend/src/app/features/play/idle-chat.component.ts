import { CommonModule } from '@angular/common';
import { OnlineCountStore } from '../../core/online-count.store';
import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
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
import type { ChatItem } from '../../core/chat-items';
import { PartyStore } from '../../core/party.store';
import { SocialStore } from '../../core/social.store';
import { errorCode, socialText } from '../../core/social-text';
import { isTypingTarget } from '../../shared/typing-target';
import { parseChatCommand, whisperTargetWhileTyping } from './chat/chat-command';
import { ChatDraftStore, MAX_CHAT_LENGTH } from './chat/chat-draft.store';
import { ChatLineComponent } from './chat/chat-line.component';

type SendChannel = 'global' | 'whisper' | 'party';
const CHANNELS = ['global', 'whisper', 'party', 'journal', 'crafts', 'market'] as const;
/** Lines kept of each channel, and while the player reads further up: nothing leaves from above what is being read. */
const KEPT_LINES = 40, KEPT_WHILE_READING = 200;

type ChatRow = {
  id: string;
  channel: typeof CHANNELS[number];
  message: string;
  sentAt: string;
  username?: string;
  characterId?: string;
  senderCharacterId?: string;
  targetName?: string;
  items?: ChatItem[];
  severity?: 'success' | 'error' | 'tournament';
  /** `server_announce` (yellow, also on screen) or `event_find` (yellow, chat only). */
  type?: string;
  key?: string;
  params?: Record<string, unknown>;
};

@Component({
  selector: 'app-idle-chat',
  standalone: true,
  imports: [CommonModule, ChatLineComponent],
  templateUrl: './idle-chat.component.html',
  styleUrl: './idle-chat.component.css',
  styles: [`
    .chat-toggle { align-self:center; flex:none; width:26px; height:18px; padding:0; background:#17110d; border:1px solid #c49a50; border-radius:3px; color:#ffd36a; font:10px/16px Arial; cursor:pointer; text-shadow:none; }
    .chat-toggle:hover { background:#3a2815; }
    .chat-toggle:focus-visible { outline:2px solid #ffd36a; outline-offset:1px; }
    .chat-unread { color:#ffd36a; font:bold 11px Arial; letter-spacing:0; white-space:nowrap; }
    .chat-history.chat-closed { display:none; }
    .chat-new { align-self:center; flex:none; margin:-26px 0 2px; z-index:1; padding:3px 12px; background:#3a2815; border:1px solid #c49a50; border-radius:10px; color:#ffd36a; font:12px Arial; cursor:pointer; text-shadow:none; }
    .chat-channel { display:flex; flex:none; }
    .chat-compose .chat-channel button { min-width:0; padding:0 9px; background:#17110d; border:1px solid #493521; color:#a8926f; font:12px Arial; cursor:pointer; }
    .chat-compose .chat-channel button[aria-pressed=true] { background:#3a2815; border-color:#c49a50; color:#ffd36a; }
    .chat-compose .chat-channel button.party-channel[aria-pressed=true] { background:#12302b; border-color:#4fa596; color:#8fe3d2; }
    .chat-compose input.to-party { border-color:#4fa596 !important; color:#a9efe0; }
    .chat-compose input.to-one { border-color:#d86aa9 !important; background:#2d1022 !important; color:#ffc4e4; }
    .chat-compose .to-name { flex:none; min-width:0; max-width:45%; padding:0 8px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; background:#2d1022; border-color:#d86aa9; color:#ff9ed2; }
    .chat-row.whisper-row b, .chat-row.whisper-row span { color:#ff9ed2; }
    .chat-row.party-row b, .chat-row.party-row span { color:#8fe3d2; }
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
  readonly draft = inject(ChatDraftStore);
  readonly party = inject(PartyStore);
  private readonly social = inject(SocialStore);
  private readonly me = computed(() => this.characters.character()?.id ?? null);
  private readonly inParty = computed(() => this.party.party()?.id ?? null);
  /** Who sent me the last private message: `/r` answers them. */
  readonly replyTo = computed(() => this.messages().filter(row => row.channel === 'whisper' && !!row.senderCharacterId && row.senderCharacterId !== this.me() && !this.social.isBlocked(row.senderCharacterId)).at(-1)?.username ?? null);
  readonly typedTarget = computed(() => whisperTargetWhileTyping(this.draft.text()));
  readonly whisperTarget = computed(() => this.typedTarget() ?? this.draft.to());
  readonly placeholder = computed(() => this.draft.to() ? this.locale.t('Message {name}…').replace('{name}', this.draft.to()!) : this.locale.t(this.draft.channel() === 'party' ? 'Message the group…' : 'Message Global…'));
  /** Scrolled up to read. */
  private readonly reading = signal(false);
  /** Something arrived below what is being read. */
  readonly newBelow = signal(false);
  readonly sending = signal(false);
  readonly error = signal('');
  readonly fontSizeLevel = signal(Math.max(0, Math.min(2, Number(localStorage.getItem('nanommo.chat.font-size') ?? 0) || 0)));
  readonly visibleMessages = computed(() => this.messages()
    .filter(row => (row.channel !== 'journal' || this.journalEnabled()) && (row.channel !== 'crafts' || this.craftsEnabled()) && (row.channel !== 'market' || this.marketEnabled()))
    .filter(row => !this.social.isBlocked(row.senderCharacterId))
    .slice(this.reading() ? -KEPT_WHILE_READING : -KEPT_LINES));
  private readonly subscriptions: Subscription[] = [];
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
    effect(() => {
      const party = this.inParty(), known = this.party.loaded();
      untracked(() => { if (party) void this.loadPartyHistory(); else if (known) this.draft.leaveParty(); });
    }, { allowSignalWrites: true });
    effect(() => { const me = this.me(); if (me) untracked(() => this.draft.writtenBy(me)); }, { allowSignalWrites: true });
    effect(() => { if (this.draft.wantsFocus()) untracked(() => this.focusDraft()); }, { allowSignalWrites: true });
  }

  /** The cursor at the end of the line, as another screen left it. */
  private focusDraft(): void {
    const field = this.field?.nativeElement;
    if (!field) return; // ngAfterViewInit comes back here
    this.draft.wantsFocus.set(false);
    field.value = this.draft.text();
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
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
    this.draft.onScreen.set(true);
    this.socket.connect();
    this.subscriptions.push(this.socket.on<ChatRow>('chat:message').subscribe(row => this.append(row)));
    this.subscriptions.push(this.socket.on<{ connectedUsersOnline: number }>('chat:connectedUsers').subscribe(payload => {
      this.onlineCount.set(Number(payload?.connectedUsersOnline));
    }));
    this.subscriptions.push(this.socket.on<ChatRow>('chat:journal').subscribe(row => this.append({ ...row, channel: 'journal' })));
    this.subscriptions.push(this.notices.notices$.subscribe(notice => this.appendLocal(notice.message, notice.severity)));
    this.subscriptions.push(this.socket.on<{ candidateName?: string | null; reason?: string; mode?: string }>('party:inviteDeclined').subscribe(notice => {
      const text = notice?.mode === 'request'
        ? notice.reason === 'expired' ? '{name} did not answer your request to join the group.' : notice.reason === 'cancelled' ? 'Your request to join the group is no longer valid.' : '{name} declined your request to join the group.'
        : notice?.reason === 'expired' ? '{name} did not answer the invite.' : '{name} declined the invite.';
      this.notices.error(this.locale.t(text).replace('{name}', notice?.candidateName || '?'));
    }));
    this.subscriptions.push(this.socket.onConnectionState().subscribe(state => {
      if (state === 'connected') { void this.loadHistory(); if (this.inParty()) void this.loadPartyHistory(); void this.gmTeleport.refreshFor(this.characters.character()?.id); }
    }));
    void this.loadHistory();
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.scrollToBottom();
    if (this.draft.wantsFocus()) setTimeout(() => this.focusDraft());
  }

  ngOnDestroy(): void { this.draft.onScreen.set(false); for (const subscription of this.subscriptions) subscription.unsubscribe(); }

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

  /** Only what was said since I joined; the server knows which group. */
  private async loadPartyHistory(): Promise<void> {
    const rows = await this.api.get<ChatRow[]>('/chat/history/party?limit=40').toPromise().catch(() => null);
    if (!rows?.length) return;
    this.merge(rows);
    if (!this.reading()) this.scrollToBottom();
  }

  private async readHistory(): Promise<void> {
    const [globalResult, systemResult, craftResult, marketResult, whisperResult] = await Promise.all([
      this.api.get<ChatRow[]>('/chat/history/global?limit=40').toPromise()
        .then(rows => ({ rows: rows ?? [], error: '' }))
        .catch(error => this.historyFailure(error, 'Unable to load Global chat history.')),
      this.api.get<ChatRow[]>('/chat/history/journal?limit=40').toPromise()
        .then(rows => ({ rows: rows ?? [], error: '' }))
        .catch(error => this.historyFailure(error, 'Unable to load System history.')),
      this.api.get<ChatRow[]>('/chat/history/crafts?limit=40').toPromise().then(rows => ({ rows: rows ?? [], error: '' })).catch(error => this.historyFailure(error, 'Unable to load Crafts history.')),
      this.api.get<ChatRow[]>('/chat/history/market?limit=40').toPromise().then(rows => ({ rows: rows ?? [], error: '' })).catch(error => this.historyFailure(error, 'Unable to load Market history.')),
      this.api.get<ChatRow[]>('/chat/history/whisper?limit=40').toPromise().then(rows => ({ rows: rows ?? [], error: '' })).catch(error => this.historyFailure(error, 'Unable to load private messages.')),
    ]);
    this.merge([
      ...globalResult.rows,
      ...craftResult.rows,
      ...marketResult.rows,
      ...whisperResult.rows,
      ...systemResult.rows.map(row => ({ ...row, channel: 'journal' as const })),
    ]);
    this.error.set([globalResult.error, systemResult.error, craftResult.error, marketResult.error, whisperResult.error].filter(Boolean).join(' '));
    if (systemResult.rows.some(row => row.severity === 'error')) this.showJournal();
    if (!this.reading()) this.scrollToBottom();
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

  /** The channel shown again, without moving what is being read. */
  private showJournal(): void {
    this.journalEnabled.set(true);
    localStorage.setItem('nanommo.chat.journal.enabled', 'true');
  }

  onScroll(): void {
    const el = this.history?.nativeElement;
    if (!el) return;
    const reading = el.scrollHeight - el.scrollTop - el.clientHeight > 8;
    if (reading === this.reading()) return;
    this.reading.set(reading);
    if (!reading) { this.newBelow.set(false); this.merge([]); this.scrollToBottom(); }
  }

  onDraftInput(event: Event): void {
    const field = event.target as HTMLInputElement;
    const before = field.value.length - (field.selectionStart ?? field.value.length);
    const caret = this.draft.set(field.value, field.selectionStart ?? field.value.length);
    // An item lost a piece and left whole.
    if (caret !== null) { field.value = this.draft.text(); field.setSelectionRange(caret, caret); }
    const replyTo = this.replyTo();
    if (replyTo && this.draft.addressReply(replyTo)) {
      field.value = this.draft.text();
      field.setSelectionRange(field.value.length - before, field.value.length - before);
    }
    if (!field.value.trim()) this.draft.askBeforeGlobal.set(false);
    this.open.set(true);
  }

  /** Backspace with nothing written leaves the private talk. Held down to erase a line, it stops there: a new press leaves. */
  protected onBackspace(event: Event): void {
    if (!this.draft.to() || (event.target as HTMLInputElement).value || (event as KeyboardEvent).repeat) return;
    event.preventDefault();
    this.draft.to.set(null);
  }

  /** The same, by the name before the field: phones do not always tell of a backspace with nothing to erase. */
  protected leaveWhisper(): void { this.draft.to.set(null); this.field?.nativeElement.focus(); }

  async send(): Promise<void> {
    const wire = this.draft.wire();
    const text = wire.message.trim();
    if (!text || this.sending()) return;
    const command = parseChatCommand(text);
    if (command?.kind === 'whisper') {
      if (!command.target || !command.body) { this.notices.error(this.locale.t('Write /pm, the name and the message.')); return; }
      return this.sendLine('whisper', command.body, wire.items, command.target);
    }
    if (command?.kind === 'reply') {
      const target = this.replyTo();
      if (!target) { this.notices.error(this.locale.t('Nobody sent you a private message yet.')); return; }
      // Whoever wrote after `/r` was typed: the player sees the name before anything goes.
      if (!this.draft.addressReply(target)) { this.draft.set('/r '); this.draft.addressReply(target); }
      this.notices.info(this.locale.t('Your answer goes to {name}. Press Enter again to send it.').replace('{name}', target));
      return;
    }
    if (command?.kind === 'block') {
      if (!command.name) { this.notices.error(this.locale.t('Write /block and the name.')); return; }
      if (!await this.social.block(command.name)) return;
      this.draft.clear();
      if (this.draft.to()?.toLowerCase() === command.name.toLowerCase()) this.draft.to.set(null);
      return;
    }
    // Any other slash command is a local intent: it never reaches a channel.
    if (text.startsWith('/')) { this.draft.clear(); await this.runCommand(text); return; }
    const to = this.draft.to();
    if (to) return this.sendLine('whisper', text, wire.items, to);
    if (this.draft.askBeforeGlobal() && this.draft.channel() === 'global') {
      this.draft.askBeforeGlobal.set(false);
      this.notices.error(this.locale.t('You left the group, so this line would go to the Global chat. Press Enter again to send it.'));
      return;
    }
    return this.sendLine(this.draft.channel(), text, wire.items);
  }

  private async sendLine(channel: SendChannel, message: string, items: string[], target?: string): Promise<void> {
    if (message.length > MAX_CHAT_LENGTH) { this.error.set('Messages may contain at most 200 characters.'); return; }
    if (!this.socket.connected) { this.error.set('Chat is disconnected; message was not sent.'); return; }
    this.sending.set(true);
    this.error.set('');
    try {
      const result: any = await this.socket.emit<any>('chat:send', { channel, message, ...(target ? { target } : {}), ...(items.length ? { items } : {}) });
      if (result?.error || result?.success === false) throw new Error(String(result?.error ?? 'Message was rejected.'));
      const accepted: any = result?.message?.id ? result.message : result;
      if (!accepted?.id || accepted?.channel !== channel || typeof accepted?.message !== 'string' || !accepted?.sentAt) {
        throw new Error('The server did not confirm this message; it was not added to chat.');
      }
      this.append(accepted);
      this.draft.clear();
      if (target) this.draft.to.set(target);
      this.scrollToBottom();
    } catch (error: any) {
      if (error?.message === 'PROHIBITED_CHAT_MESSAGE') {
        this.draft.clear();
        this.notices.error(this.locale.t('Wash your mouth out with soap!'));
        return;
      }
      // The text stays, to be corrected or sent later.
      const known = socialText(this.locale, errorCode(error), target);
      if (known) this.notices.error(known);
      else this.error.set(error?.message ?? 'Message was not accepted.');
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
    this.appendLocal(message, 'success');
    this.scrollToBottom();
  }

  private appendLocalError(message: string): void { this.appendLocal(message, 'error'); }

  private appendLocal(message: string, severity: 'error' | 'success'): void {
    if (!this.journalEnabled()) this.showJournal();
    this.append({ id: `local-notice-${Date.now()}-${++this.noticeSeq}`, channel: 'journal', severity, message, sentAt: new Date().toISOString() });
  }

  rowLabel(row: ChatRow): string {
    const name = row.username || 'Unknown';
    if (row.channel !== 'whisper') return name;
    return row.senderCharacterId === this.me()
      ? this.locale.t('To {name}:').replace('{name}', row.targetName || '?')
      : this.locale.t('From {name}:').replace('{name}', name);
  }
  /** Who a click on the name writes to: the other person of the line. My own name writes to nobody. */
  writeTo(row: ChatRow): string | null { return (row.senderCharacterId !== this.me() ? row.username : row.channel === 'whisper' ? row.targetName : null) || null; }
  /** Somebody wrote it: the name comes before the text. */
  hasAuthor(row: ChatRow): boolean { return (row.channel === 'global' || row.channel === 'whisper' || row.channel === 'party') && !this.isAnnounce(row); }

  isAnnounce(row: ChatRow): boolean { return row.type === 'server_announce' || row.type === 'event_find' || row.type === 'essence_find'; }

  /** Server announcements are localized from their key, the lines only the server writes from their sentence; what a player said shows as sent. */
  rowText(row: ChatRow): string {
    if (!row.key) return ['journal', 'crafts', 'market'].includes(row.channel) ? this.locale.journalText(row.message) : row.message;
    const mapName = (id: string) => this.catalog.mapList()?.find((m: any) => m?.id === id)?.name ?? id;
    return formatServerAnnounce(row, this.locale.locale(), (id) => this.catalog.itemName(id), mapName);
  }
  trackRow(_index: number, row: ChatRow): string { return row.id; }

  private append(row: ChatRow): void {
    if (!row || typeof row.message !== 'string' || !(CHANNELS as readonly string[]).includes(row.channel)) return;
    const isSystemError = row.channel === 'journal' && row.severity === 'error';
    const known = this.messages().some(message => message.id === row.id);
    this.merge([row]);
    // Important System errors show even when the player had hidden System.
    if (isSystemError && !this.journalEnabled()) this.showJournal();
    const arrived = !known && this.visibleMessages().some(message => message.id === row.id);
    if (this.closed() && arrived) this.unread.update(count => count + 1);
    if (this.reading()) { if (arrived) this.newBelow.set(true); }
    else if (this.viewReady) this.scrollToBottom();
  }

  private merge(rows: ChatRow[]): void {
    const all = new Map<string, ChatRow>();
    for (const row of [...this.messages(), ...rows]) {
      if (!row?.id || !row.sentAt || typeof row.message !== 'string') continue;
      all.set(row.id, { ...row, channel: CHANNELS.includes(row.channel) ? row.channel : 'global' });
    }
    const merged = [...all.values()].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt) || a.id.localeCompare(b.id));
    const kept = this.reading() ? KEPT_WHILE_READING : KEPT_LINES;
    const wanted = new Set(CHANNELS.flatMap(channel => merged.filter(row => row.channel === channel).slice(-kept)));
    this.messages.set(merged.filter(row => wanted.has(row)));
  }

  /** The button under what is being read. */
  toNewest(): void { this.newBelow.set(false); this.scrollToBottom(); }

  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      const el = this.history?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
        this.reading.set(false); this.newBelow.set(false);
      }
    });
  }
}
