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
import { PartyStore } from '../../core/party.store';
import { SocialStore } from '../../core/social.store';
import { ChatDraftStore } from './chat/chat-draft.store';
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
    expect(get.calls.count()).toBe(5);
    response.next([]); response.complete(); await loading;
  });

  it('honors Retry-After instead of retrying every history on every reconnect', async () => {
    let now = 1_000_000;
    spyOn(Date, 'now').and.callFake(() => now);
    const get = jasmine.createSpy('get').and.returnValue(throwError(() => new HttpErrorResponse({
      status: 429, headers: new HttpHeaders({ 'Retry-After': '15' }),
    })));
    TestBed.overrideProvider(ApiService, { useValue: { get } });
    const chat = create(); await chat.loadHistory();
    expect(get.calls.count()).toBe(5);
    now += 14_999; await chat.loadHistory();
    expect(get.calls.count()).toBe(5);
    now++; get.and.returnValue(of([])); await chat.loadHistory();
    expect(get.calls.count()).toBe(10);
    expect(chat.error()).toBe('');
  });

  it('backs off for a minute when a 429 does not expose Retry-After', async () => {
    let now = 1_000_000;
    spyOn(Date, 'now').and.callFake(() => now);
    const get = jasmine.createSpy('get').and.returnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    TestBed.overrideProvider(ApiService, { useValue: { get } });
    const chat = create(); await chat.loadHistory();
    now += 59_999; await chat.loadHistory();
    expect(get.calls.count()).toBe(5);
    now++; get.and.returnValue(of([])); await chat.loadHistory();
    expect(get.calls.count()).toBe(10);
  });

  it('/sleep in town calls TownStore.sleep and never sends to global chat', async () => {
    town.isTown.and.returnValue(true);
    const chat = create();
    chat.draft.set('/sleep');
    await chat.send();
    expect(town.isTown).toHaveBeenCalledWith('map_town');
    expect(town.sleep).toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalledWith('chat:send', jasmine.anything());
    expect(chat.draft.text()).toBe('');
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
    expect(chat.draft.text()).toBe('');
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

describe('IdleChatComponent private messages, group and reading', () => {
  let fixture: any, chat: IdleChatComponent, el: HTMLElement, incoming: Subject<any>, sent: any[], reply: (payload: any) => any, party: ReturnType<typeof signal<any>>, loaded: ReturnType<typeof signal<any>>, character: ReturnType<typeof signal<any>>, history: Record<string, any[]>;
  let serial = 0;
  const me = { senderCharacterId: 'hero', username: 'Hero' }, ana = { senderCharacterId: 'ana', username: 'Ana' };
  const line = (channel: string, message: string, extra: any = ana) => ({ id: `row-${++serial}`, channel, message, sentAt: new Date(Date.now() - 1_000_000 + serial).toISOString(), ...extra });
  const settle = async () => { fixture.detectChanges(); await new Promise((done) => requestAnimationFrame(() => setTimeout(done))); fixture.detectChanges(); };
  const receive = async (row: any) => { incoming.next(row); await settle(); };
  const field = () => el.querySelector<HTMLInputElement>('.chat-compose input')!;
  const type = (text: string) => { field().value = text; field().dispatchEvent(new Event('input')); fixture.detectChanges(); };
  const send = async (text?: string) => { if (text !== undefined) type(text); await chat.send(); await settle(); };
  const rows = () => Array.from(el.querySelectorAll('.chat-row')).map((row) => row.textContent!.replace(/^[\d:]+/, '').trim());

  beforeEach(async () => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('nanommo.chat')) localStorage.removeItem(key);
    incoming = new Subject(); sent = []; history = {}; party = signal<any>(null); loaded = signal(true); character = signal<any>({ id: 'hero' });
    reply = (payload) => line(payload.channel, payload.message, { ...me, targetName: payload.target, items: payload.items && [{ itemId: 'mat_herbs' }] });
    TestBed.configureTestingModule({
      imports: [IdleChatComponent],
      providers: [
        { provide: ApiService, useValue: { get: (path: string) => of(history[/history\/(\w+)/.exec(path)?.[1] ?? ''] ?? []), post: (_path: string, body: any) => of([{ characterId: body.name.toLowerCase(), name: body.name }]) } },
        { provide: GameSocketService, useValue: { connected: true, connect() {}, on: (event: string) => event === 'chat:message' ? incoming : new Subject(), onConnectionState: () => new Subject(), emit: async (event: string, payload: any) => { sent.push([event, payload]); return reply(payload); } } },
        { provide: TownStore, useValue: { isTown: () => false } },
        { provide: CharacterStore, useValue: { character } },
        { provide: PartyStore, useValue: { party, loaded } },
      ],
    });
    TestBed.inject(LocaleService).setLocale('en-US');
    fixture = TestBed.createComponent(IdleChatComponent); chat = fixture.componentInstance; el = fixture.nativeElement;
    document.body.append(el);
    await settle();
  });
  afterEach(() => { TestBed.inject(ChatDraftStore).clear(); el.remove(); });

  it('a click on a name writes /pm to that person; mine and the System lines have nobody to write to', async () => {
    await receive(line('global', 'oi, gente'));
    await receive(line('global', 'oi', me));
    await receive(line('journal', 'You found a Slime.', {}));
    const names = Array.from(el.querySelectorAll<HTMLButtonElement>('.author'));
    expect(names.map((name) => name.textContent)).toEqual(['Ana']);
    type('tudo bem?'); names[0].click(); fixture.detectChanges();
    expect(field().value).withContext('what was written becomes the message').toBe('/pm Ana tudo bem?');
    expect(sent).toEqual([]);
    await receive(line('whisper', 'segredo', { ...me, targetName: 'Bob' }));
    type(''); Array.from(el.querySelectorAll<HTMLButtonElement>('.author')).at(-1)!.click(); fixture.detectChanges();
    expect(field().value).withContext('mine to Bob: writes to Bob again').toBe('/pm Bob ');
  });

  it('turns pink with /pm, the name and a space, and shows both sides of the talk', async () => {
    type('/pm Ana'); expect(field().classList).not.toContain('to-one');
    type('/pm Ana '); expect(field().classList).toContain('to-one');
    await send('/pm Ana oi');
    expect(sent).toEqual([['chat:send', { channel: 'whisper', message: 'oi', target: 'Ana' }]]);
    await receive(line('whisper', 'oi, Hero', { ...ana, targetName: 'Hero' }));
    expect(rows()).toEqual(['To Ana:oi', 'From Ana:oi, Hero']);
    expect(el.querySelectorAll('.whisper-row').length).toBe(2);
    expect(field().value).toBe('');
    type('/r '); expect(field().classList).toContain('to-one');
    expect(field().value).withContext('who gets it is on the screen').toBe('/pm Ana ');
    await send('/r já vou');
    expect(sent.at(-1)).toEqual(['chat:send', { channel: 'whisper', message: 'já vou', target: 'Ana' }]);
  });

  it('after a private message the next lines go to the same person, until Backspace on the empty field', async () => {
    const backspace = (repeat = false) => { const event = new KeyboardEvent('keydown', { key: 'Backspace', repeat, cancelable: true }); field().dispatchEvent(event); fixture.detectChanges(); };
    const tag = () => el.querySelector<HTMLElement>('.to-name');
    await send('/pm Ana oi');
    expect([field().value, tag()?.textContent, field().classList.contains('to-one')]).toEqual(['', 'To Ana:', true]);
    await send('tudo bem?');
    expect(sent.at(-1)).toEqual(['chat:send', { channel: 'whisper', message: 'tudo bem?', target: 'Ana' }]);
    type('x'); backspace(); expect(tag()).withContext('it erases the letter first').toBeTruthy();
    type(''); backspace(true); expect(tag()).withContext('still held from erasing').toBeTruthy();
    type('/pm Bob '); expect(tag()).withContext('Bob is in the field').toBeNull();
    await send('/pm Bob oi'); expect(tag()!.textContent).toBe('To Bob:');
    reply = () => ({ success: false, error: 'TARGET_OFFLINE' }); await send('ainda aí?');
    expect([field().value, tag()?.textContent]).withContext('refused: nothing is lost').toEqual(['ainda aí?', 'To Bob:']);
    reply = (payload) => line(payload.channel, payload.message, me);
    type(''); backspace(); expect([tag(), field().classList.contains('to-one')]).toEqual([null, false]);
    await send('oi gente'); expect(sent.at(-1)).toEqual(['chat:send', { channel: 'global', message: 'oi gente' }]);
  });

  it('leaves the private talk by the name or by a channel, back to the group; another character does not find it', async () => {
    const draft = TestBed.inject(ChatDraftStore), pressed = () => Array.from(el.querySelectorAll('.chat-channel button')).map((b) => b.getAttribute('aria-pressed'));
    party.set({ id: 'p' }); await settle(); el.querySelector<HTMLButtonElement>('.party-channel')!.click();
    await send('/pm Ana oi'); expect(pressed()).toEqual(['false', 'false']);
    el.querySelector<HTMLButtonElement>('.to-name')!.click(); await settle();
    expect([draft.to(), pressed()]).toEqual([null, ['false', 'true']]);
    await send('/pm Ana oi'); el.querySelector<HTMLButtonElement>('.chat-channel button')!.click(); await settle();
    expect([draft.to(), pressed()]).toEqual([null, ['true', 'false']]);
    await send('/pm Ana oi'); character.set({ id: 'someone-else' }); await settle();
    expect(draft.to()).toBeNull();
  });

  it('/r answers whoever wrote before it was typed, not whoever writes meanwhile', async () => {
    await receive(line('whisper', 'oi', { ...ana, targetName: 'Hero' }));
    type('/r segredo');
    await receive(line('whisper', 'e aí', { senderCharacterId: 'bob', username: 'Bob', targetName: 'Hero' }));
    await send();
    expect(sent).toEqual([['chat:send', { channel: 'whisper', message: 'segredo', target: 'Ana' }]]);
    // Typed with nobody to answer: the first one who writes is not sent it by surprise.
    TestBed.inject(ChatDraftStore).clear(); fixture.componentInstance.messages.set([]);
    type('/r oi');
    await receive(line('whisper', 'olá', { senderCharacterId: 'bob', username: 'Bob', targetName: 'Hero' }));
    await send();
    expect([sent.length, field().value]).toEqual([1, '/pm Bob oi']);
    TestBed.inject(ChatDraftStore).clear();
    await send('/r');
    expect([sent.length, field().value]).toEqual([1, '/pm Bob ']);
  });

  it('a line for the group asks before going to the Global, even in another group or after another page', async () => {
    party.set({ id: 'p' }); await settle();
    el.querySelector<HTMLButtonElement>('.party-channel')!.click();
    type('segredo do grupo');
    party.set(null); await settle();
    party.set({ id: 'other' }); await settle();
    fixture.destroy(); fixture = TestBed.createComponent(IdleChatComponent); chat = fixture.componentInstance; el = fixture.nativeElement; document.body.append(el); await settle();
    await send();
    expect([sent.length, field().value]).toEqual([0, 'segredo do grupo']);
    // Choosing where it goes is an answer.
    party.set(null); await settle(); party.set({ id: 'p' }); await settle();
    el.querySelector<HTMLButtonElement>('.party-channel')!.click();
    party.set(null); await settle(); party.set({ id: 'p' }); await settle();
    el.querySelector<HTMLButtonElement>('.chat-channel button')!.click();
    await send();
    expect(sent.at(-1)).toEqual(['chat:send', { channel: 'global', message: 'segredo do grupo' }]);
  });

  it('before the group is known the line stays for the group', async () => {
    TestBed.inject(ChatDraftStore).channel.set('party');
    loaded.set(false); party.set(null); await settle();
    expect(TestBed.inject(ChatDraftStore).channel()).toBe('party');
    loaded.set(true); await settle();
    expect(TestBed.inject(ChatDraftStore).channel()).toBe('global');
  });

  it('another character on this browser starts with an empty line', async () => {
    const draft = TestBed.inject(ChatDraftStore);
    type('/pm Ana segredo'); await settle();
    character.set(null); await settle();
    expect(draft.text()).toBe('/pm Ana segredo');
    character.set({ id: 'someone-else', name: 'Other' }); await settle();
    expect([draft.text(), draft.channel()]).toEqual(['', 'global']);
  });

  it('says what is missing, and never sends a private line to the Global', async () => {
    for (const text of ['/r oi', '/pm', '/pm Ana', '/block']) await send(text);
    expect(sent).toEqual([]);
    expect(rows()).toEqual(['Nobody sent you a private message yet.', 'Write /pm, the name and the message.', 'Write /pm, the name and the message.', 'Write /block and the name.']);
  });

  it('keeps the text when the server refuses, and says why', async () => {
    reply = () => ({ success: false, error: 'TARGET_OFFLINE' });
    await send('/pm Ana oi');
    expect([field().value, rows()]).toEqual(['/pm Ana oi', ['Ana is offline.']]);
    TestBed.inject(ChatDraftStore).clear();
    TestBed.inject(ChatDraftStore).addItem({ id: 'row', itemId: 'mat_herbs' });
    reply = () => ({ success: false, error: 'CHAT_ITEM_GONE' });
    await send();
    expect(sent.at(-1)).toEqual(['chat:send', { channel: 'global', message: '[[0]]', items: ['row'] }]);
    expect(field().value).toBe('[mat_herbs]');
  });

  it('shows an item of the line as a name that can be focused, with its card', async () => {
    await receive(line('global', 'vendo [[0]] barato', { ...ana, items: [{ itemId: 'mat_herbs', instanceData: null }] }));
    const item = el.querySelector<HTMLElement>('.chat-item')!;
    expect(item.textContent).toContain('[mat_herbs]');
    expect(item.tabIndex).toBe(0);
    expect(item.querySelector('app-item-tooltip')).toBeTruthy();
    expect(rows()[0]).toMatch(/^Anavendo \[mat_herbs\].* barato$/s);
  });

  it('offers Global or Group only in a group; leaving it asks before the text goes to the Global', async () => {
    expect(el.querySelector('.chat-channel')).toBeNull();
    history['party'] = [line('party', 'bem-vindo')];
    party.set({ id: 'p' }); await settle();
    expect(rows()).toEqual(['Anabem-vindo']);
    el.querySelector<HTMLButtonElement>('.party-channel')!.click();
    await send('vamos?');
    expect(sent.at(-1)).toEqual(['chat:send', { channel: 'party', message: 'vamos?' }]);
    type('segredo do grupo');
    party.set(null); await settle();
    expect(el.querySelector('.chat-channel')).toBeNull();
    await send();
    expect([sent.length, field().value]).toEqual([1, 'segredo do grupo']);
    expect(rows().at(-1)).toContain('You left the group');
    await send();
    expect(sent.at(-1)).toEqual(['chat:send', { channel: 'global', message: 'segredo do grupo' }]);
  });

  it('never moves what is being read further up', async () => {
    for (let i = 0; i < 40; i++) incoming.next(line('global', `antiga ${i}`));
    await settle();
    const box = el.querySelector<HTMLElement>('.chat-history')!;
    const atEnd = () => box.scrollHeight - box.scrollTop - box.clientHeight <= 8;
    expect(atEnd()).toBeTrue();
    box.scrollTop = 200; box.dispatchEvent(new Event('scroll')); await settle();
    const read = Array.from(box.querySelectorAll<HTMLElement>('.chat-row')).find((row) => row.getBoundingClientRect().top >= box.getBoundingClientRect().top)!;
    const top = read.getBoundingClientRect().top;
    TestBed.inject(ChatNoticeService).error('Inventory is full');
    for (let i = 0; i < 60; i++) incoming.next(line('global', `nova ${i}`));
    await settle(); await settle();
    expect(box.scrollTop).toBe(200);
    expect(read.isConnected).toBeTrue();
    expect(read.getBoundingClientRect().top).toBeCloseTo(top, 0);
    expect(box.querySelectorAll('.chat-row').length).toBe(101);
    el.querySelector<HTMLButtonElement>('.chat-new')!.click(); await settle(); await settle();
    expect(atEnd()).toBeTrue();
    expect(el.querySelector('.chat-new')).toBeNull();
    expect(box.querySelectorAll('.chat-row').length).toBe(40);
    await receive(line('global', 'seguindo'));
    expect(atEnd()).toBeTrue();
  });

  it('keeps at most 200 lines while reading', async () => {
    for (let i = 0; i < 40; i++) incoming.next(line('global', `antiga ${i}`));
    await settle();
    const box = el.querySelector<HTMLElement>('.chat-history')!;
    box.scrollTop = 0; box.dispatchEvent(new Event('scroll')); await settle();
    for (let i = 0; i < 230; i++) incoming.next(line('global', `nova ${i}`));
    await settle();
    expect(box.querySelectorAll('.chat-row').length).toBe(200);
  });

  it('/block hides at once what that player wrote', async () => {
    await receive(line('global', 'spam')); await receive(line('global', 'oi', { senderCharacterId: 'bia', username: 'Bia' }));
    await send('/block Ana');
    expect(sent).toEqual([]);
    expect(rows()).toEqual(['Biaoi', 'You blocked Ana.']);
    expect(TestBed.inject(SocialStore).isBlocked('ana')).toBeTrue();
  });
});
