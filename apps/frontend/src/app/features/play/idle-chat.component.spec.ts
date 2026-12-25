import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ApiService } from '../../core/api.service';
import { ChatNoticeService } from '../../core/chat-notice.service';
import { GameSocketService } from '../../core/game.socket.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { TownStore } from '../../core/town.store';
import { IdleChatComponent } from './idle-chat.component';
import { GmTeleportStore } from '../../core/gm-teleport.store';

describe('IdleChatComponent slash commands', () => {
  let socket: any;
  let events: Map<string, Subject<any>>;
  let town: jasmine.SpyObj<TownStore>;
  let character: ReturnType<typeof signal<any>>;

  function create() {
    const fixture = TestBed.createComponent(IdleChatComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    try { localStorage.setItem('nanommo.locale', 'en-US'); } catch { /* ignore */ }
    events = new Map();
    socket = {
      connected: true,
      connect: () => {},
      on: (event: string) => { const s = new Subject(); events.set(event, s); return s; },
      onConnectionState: () => new Subject(),
      emit: jasmine.createSpy('emit').and.resolveTo({}),
    };
    town = jasmine.createSpyObj('TownStore', ['isTown', 'sleep', 'emote']);
    town.sleep.and.resolveTo();
    town.emote.and.resolveTo();
    character = signal<any>({ id: 'hero', currentMapId: 'map_town' });
    TestBed.configureTestingModule({
      imports: [IdleChatComponent],
      providers: [
        { provide: ApiService, useValue: { get: () => of([]) } },
        { provide: GameSocketService, useValue: socket },
        { provide: TownStore, useValue: town },
        { provide: CharacterStore, useValue: { character } },
      ],
    });
  });

  // setLocale persists to localStorage; never leak pt-BR into other specs.
  afterEach(() => {
    try { localStorage.setItem('nanommo.locale', 'en-US'); } catch { /* ignore */ }
    TestBed.inject(LocaleService).setLocale('en-US');
  });

  const errorRows = (chat: IdleChatComponent) => chat.messages().filter(r => r.channel === 'journal' && r.severity === 'error');

  it('shows an essence find in the world chat as a line of the server, in the player\'s language', () => {
    const fixture = TestBed.createComponent(IdleChatComponent);
    fixture.detectChanges();
    const find = { id: 'essence:1', channel: 'global', type: 'essence_find', key: 'essence.found', params: { name: 'Ana', itemId: 'essence_slime' }, message: 'Ana found Slime Essence!', sentAt: new Date().toISOString() };
    events.get('chat:message')!.next(find);
    TestBed.inject(LocaleService).setLocale('pt-BR');
    fixture.detectChanges();
    const row: HTMLElement = fixture.nativeElement.querySelector('.chat-row.announce-row');
    expect(row.querySelector('span')?.textContent).toBe('Ana encontrou essence_slime!');
    expect(row.querySelector('b')).withContext('nobody wrote it').toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.chat-row').length).toBe(1);
  });

  it('shares an in-flight history read when initialization and reconnect overlap', async () => {
    const response = new Subject<any[]>();
    const get = jasmine.createSpy('get').and.returnValue(response);
    TestBed.overrideProvider(ApiService, { useValue: { get } });
    const chat = create();
    const loading = chat.loadHistory();
    expect(get.calls.count()).toBe(4);
    response.next([]); response.complete(); await loading;
  });

  it('honors Retry-After instead of retrying four histories on every reconnect', async () => {
    let now = 1_000_000;
    spyOn(Date, 'now').and.callFake(() => now);
    const get = jasmine.createSpy('get').and.returnValue(throwError(() => new HttpErrorResponse({
      status: 429, headers: new HttpHeaders({ 'Retry-After': '15' }),
    })));
    TestBed.overrideProvider(ApiService, { useValue: { get } });
    const chat = create(); await chat.loadHistory();
    expect(get.calls.count()).toBe(4);
    now += 14_999; await chat.loadHistory();
    expect(get.calls.count()).toBe(4);
    now++; get.and.returnValue(of([])); await chat.loadHistory();
    expect(get.calls.count()).toBe(8);
    expect(chat.error()).toBe('');
  });

  it('backs off for a minute when a 429 does not expose Retry-After', async () => {
    let now = 1_000_000;
    spyOn(Date, 'now').and.callFake(() => now);
    const get = jasmine.createSpy('get').and.returnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    TestBed.overrideProvider(ApiService, { useValue: { get } });
    const chat = create(); await chat.loadHistory();
    now += 59_999; await chat.loadHistory();
    expect(get.calls.count()).toBe(4);
    now++; get.and.returnValue(of([])); await chat.loadHistory();
    expect(get.calls.count()).toBe(8);
  });

  it('/sleep in town calls TownStore.sleep and never sends to global chat', async () => {
    town.isTown.and.returnValue(true);
    const chat = create();
    chat.draft.set('/sleep');
    await chat.send();
    expect(town.isTown).toHaveBeenCalledWith('map_town');
    expect(town.sleep).toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalledWith('chat:send', jasmine.anything());
    expect(chat.draft()).toBe('');
    expect(errorRows(chat).length).toBe(0);
  });

  it('/sleep outside town adds a red System line and enables the journal', async () => {
    town.isTown.and.returnValue(false);
    const chat = create();
    chat.journalEnabled.set(false);
    chat.draft.set('/sleep');
    await chat.send();
    expect(town.sleep).not.toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalled();
    expect(errorRows(chat).map(r => r.message)).toEqual(['You can only sleep in town.']);
    expect(chat.journalEnabled()).toBeTrue();
  });

  it('/dance and /sit in town ask TownStore for the emote, never global chat', async () => {
    town.isTown.and.returnValue(true);
    const chat = create();
    chat.draft.set('/dance');
    await chat.send();
    chat.draft.set('/SIT');
    await chat.send();
    expect(town.emote.calls.allArgs()).toEqual([['dance'], ['sit']]);
    expect(socket.emit).not.toHaveBeenCalledWith('chat:send', jasmine.anything());
    expect(errorRows(chat).length).toBe(0);
  });

  it('/dance outside town is refused with a red System line', async () => {
    town.isTown.and.returnValue(false);
    const chat = create();
    chat.draft.set('/dance');
    await chat.send();
    expect(town.emote).not.toHaveBeenCalled();
    expect(errorRows(chat).map(r => r.message)).toEqual(['You can only do that in town.']);
  });

  it('an unknown command asks the server (GM commands) and shows "Unknown command." when it is not one', async () => {
    socket.emit.and.resolveTo({ success: false, error: 'UNKNOWN_COMMAND' });
    const chat = create();
    chat.draft.set('/xyz');
    await chat.send();
    expect(socket.emit).toHaveBeenCalledOnceWith('gm:command', { line: '/xyz' });
    expect(errorRows(chat).map(r => r.message)).toEqual(['Unknown command.']);
    expect(chat.draft()).toBe('');
  });

  it('a GM command answer shows as a System line, never in global chat', async () => {
    socket.emit.and.resolveTo({ success: true, message: 'Smashing Spree starts in 20 min.' });
    const chat = create();
    chat.setJournalEnabled(false);
    chat.draft.set('/start-event smashing-spree 20');
    await chat.send();
    expect(socket.emit).toHaveBeenCalledOnceWith('gm:command', { line: '/start-event smashing-spree 20' });
    const rows = chat.messages().filter(r => r.channel === 'journal' && r.severity === 'success');
    expect(rows.map(r => r.message)).toEqual(['Smashing Spree starts in 20 min.']);
    expect(chat.journalEnabled()).toBeTrue();
  });

  it('a rejected GM command shows its error and usage in red', async () => {
    socket.emit.and.resolveTo({ success: false, error: '/start-event: Unknown event code.\nUsage: /start-event <event-code> <minutesToEvent>' });
    const chat = create();
    chat.draft.set('/start-event party 5');
    await chat.send();
    expect(errorRows(chat).map(r => r.message)).toEqual(['/start-event: Unknown event code.\nUsage: /start-event <event-code> <minutesToEvent>']);
  });

  it('/teleport updates map mode from the server after each successful toggle', async () => {
    let enabled = true;
    const api = TestBed.inject(ApiService);
    spyOn(api, 'get').and.callFake(((path: string) => of(path === '/maps/gm-teleport-mode' ? { enabled } : [])) as any);
    socket.emit.and.resolveTo({ success: true, message: 'Teleport ON' });
    const chat = create();
    chat.draft.set('/teleport');
    await chat.send();
    expect(TestBed.inject(GmTeleportStore).enabled()).toBeTrue();
    enabled = false;
    chat.draft.set('/TELEPORT');
    await chat.send();
    expect(TestBed.inject(GmTeleportStore).enabled()).toBeFalse();
    expect(socket.emit).not.toHaveBeenCalledWith('chat:send', jasmine.anything());
  });

  it('ChatNoticeService errors become red System lines', () => {
    const chat = create();
    TestBed.inject(ChatNoticeService).error('The character is already in a group.');
    expect(errorRows(chat).map(r => r.message)).toEqual(['The character is already in a group.']);
  });

  it('party:inviteDeclined shows the decline or the timeout, localized', () => {
    TestBed.inject(LocaleService).setLocale('pt-BR');
    const chat = create();
    events.get('party:inviteDeclined')!.next({ inviteId: 'i1', candidateId: 'c', candidateName: 'Ana', reason: 'declined' });
    events.get('party:inviteDeclined')!.next({ inviteId: 'i2', candidateId: 'c', candidateName: 'Bia', reason: 'expired' });
    expect(errorRows(chat).map(r => r.message)).toEqual(['Ana recusou o convite.', 'Bia não respondeu ao convite.']);
  });

  it('plain text still goes to global chat', async () => {
    socket.emit.and.resolveTo({ id: 'm1', channel: 'global', message: 'hi', sentAt: new Date().toISOString() });
    const chat = create();
    chat.draft.set('hi');
    await chat.send();
    expect(socket.emit).toHaveBeenCalledWith('chat:send', { channel: 'global', message: 'hi' });
  });

  it('counts what arrives while closed, not what is hidden or repeated, and forgets it once open', () => {
    const fixture = TestBed.createComponent(IdleChatComponent), chat = fixture.componentInstance;
    fixture.componentRef.setInput('collapsible', true); fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    chat.setMarketEnabled(false);
    const row = (id: string, channel = 'global') => ({ id, channel, message: id, username: 'Ana', sentAt: new Date().toISOString() });
    for (const message of [row('a'), row('a'), row('m', 'market'), row('b')]) events.get('chat:message')!.next(message);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.chat-unread').textContent).toBe('2 new');
    fixture.nativeElement.querySelector('.chat-toggle').click(); fixture.detectChanges();
    expect(chat.open()).toBeTrue();
    expect(fixture.nativeElement.querySelector('.chat-unread')).toBeNull();
    chat.setMarketEnabled(true);
  });
});
