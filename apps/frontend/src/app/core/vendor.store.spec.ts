import { computed, signal } from '@angular/core';
import { VendorStore } from './vendor.store';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ApiService } from './api.service';
import { BrowserNotificationsService } from './browser-notifications.service';
import { CatalogService } from './catalog.service';
import { CharacterStore, InventoryStore } from './game.store';
import { ChatNoticeService } from './chat-notice.service';
import { TownStore } from './town.store';
import { GameAudioService } from '../shared/game-audio.service';

describe('Town NPC selection state', () => {
  // load() now awaits the canonical catalogue before it requests /town/npcs.
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  function makeStore() {
    const store: any = Object.create(VendorStore.prototype);
    store.api = {
      get: jasmine.createSpy('get').and.returnValue({
        toPromise: () => Promise.resolve([
          { id: 'william', name: 'William', location: 'town', types: ['vendor'] },
          { id: 'father_marcelus', name: 'Father Marcelus', location: 'town', types: ['dialogue'] },
          { id: 'blacksmith_loren', name: 'Blacksmith Loren', location: 'town', types: ['vendor'] },
          { id: 'cecilia', name: 'Cecilia', location: 'town', types: [], greeting: 'Fate has brought us together.' },
          { id: 'storage', name: 'Storage', location: 'town', types: ['storage'] },
        ]),
      }),
    };
    store.character = {};
    store.inventory = {};
    store.catalog = {
      load: async () => {},
      townNpcsForMap: (mapId: string) => mapId === 'map_town' ? [
        { id: 'william', name: 'William', location: 'town', types: ['vendor'] },
        { id: 'father_marcelus', name: 'Father Marcelus', location: 'town', types: ['dialogue'] },
        { id: 'blacksmith_loren', name: 'Blacksmith Loren', location: 'town', types: ['vendor'] },
        { id: 'cecilia', name: 'Cecilia', location: 'town', types: [], greeting: 'Fate has brought us together.' },
        { id: 'storage', name: 'Storage', location: 'town', types: ['storage'] },
      ] : mapId === 'town_a' ? [{ id: 'town_a_vendor', name: 'Town A Vendor', location: 'town', types: ['vendor'] }] : mapId === 'town_b' ? [{ id: 'storage', name: 'Storage', location: 'town', types: ['storage'] }] : [],
    };
    store.npcs = signal<any[]>([
      { id: 'william', name: 'William', location: 'town', types: ['vendor'] },
      { id: 'father_marcelus', name: 'Father Marcelus', location: 'town', types: ['dialogue'] },
      { id: 'blacksmith_loren', name: 'Blacksmith Loren', location: 'town', types: ['vendor'] },
      { id: 'cecilia', name: 'Cecilia', location: 'town', types: [], greeting: 'Fate has brought us together.' },
      { id: 'storage', name: 'Storage', location: 'town', types: ['storage'] },
    ]);
    store.dialogue = signal<any>(null);
    store.questInteraction = signal<any>(null);
    store.questSpeechOverride = signal<any>(null);
    store.questBusy = signal(false); store.talkFailure = signal(null);
    store.questInteractionResolved = signal(false);
    store.questInteractionLoading = signal(false);
    store.questInteractionRequestSequence = 0;
    store.selectedNpcId = signal('');
    store.stock = signal<any[]>([]);
    store.sales = signal({});
    store.saleConfirmation = signal(null);
    store.warehouse = signal<any[]>([]);
    store.modal = signal<any>(null);
    store.error = signal<any>(null);
    store.busy = signal(false);
    store.npcLoadSequence = 0;
    // State and collaborators the store gained after these tests were written
    // (Town panel reset, quest discovery acknowledgements, mailbox indicators).
    store.cookingModal = signal(false);
    store.mailboxSendConfirm = signal(false);
    store.respecConfirm = signal(false);
    store.respecError = signal<string | null>(null);
    store.availableQuestNotifications = signal<any[]>([]);
    store.notifications = { acknowledge: jasmine.createSpy('acknowledge').and.returnValue(Promise.resolve()) };
    store.refreshMailboxInbox = jasmine.createSpy('refreshMailboxInbox').and.returnValue(Promise.resolve());
    store.audio = { play: jasmine.createSpy('play') };
    store.selectedNpc = computed(() => store.npcs().find((npc: any) => npc.id === store.selectedNpcId()) ?? null);
    return store;
  }

  it('does not automatically select the first NPC after loading the catalogue', async () => {
    const store = makeStore();
    await store.load();
    expect(store.selectedNpcId()).toBe('');
    expect(store.selectedNpc()).toBeNull();
    expect(store.stock()).toEqual([]);
    expect(store.dialogue()).toBeNull();
  });

  it('resets NPC-specific panel state when Town is entered again', () => {
    const store = makeStore();
    store.selectedNpcId.set('william');
    store.stock.set([{ itemId: 'pot_hp_small' }]);
    store.warehouse.set([{ itemId: 'equip_sword_t1' }]);
    store.dialogue.set({ npcId: 'william', npcText: 'stale' });
    store.questInteraction.set({ kind: 'active', npcText: 'stale quest' });
    store.modal.set({ mode: 'buy', itemId: 'pot_hp_small', quantity: 1, maxQuantity: 1, unitPrice: 10 });
    store.error.set('stale error');

    store.resetForTownEntry();

    expect(store.selectedNpcId()).toBe('');
    expect(store.stock()).toEqual([]);
    expect(store.warehouse()).toEqual([]);
    expect(store.dialogue()).toBeNull();
    expect(store.questInteraction()).toBeNull();
    expect(store.modal()).toBeNull();
    expect(store.error()).toBeNull();
    expect(store.npcs()).toEqual([], 'do not keep William as a fake fallback after a Town reset');
  });

  it('hides an active quest action after speaking once, while preserving other NPC actions', async () => {
    const store = makeStore();
    const clickedAction = {
      type: 'active', questId: 'forest_tears', instanceId: 'instance-1',
      interaction: { kind: 'active', questId: 'forest_tears', instanceId: 'instance-1', action: 'close', npcText: { locales: { 'pt-BR': 'Volte com as lágrimas.', 'en-US': 'Come back with the tears.' } } },
    };
    const otherAction = { type: 'offer', questId: 'another_quest', buttonText: 'Another quest' };
    const initial = { kind: 'select', npcId: 'paje_piata', actions: [clickedAction, otherAction] };
    store.questInteraction.set(initial);

    await store.chooseQuestInteraction(clickedAction);

    expect(store.questSpeechOverride()).toBe(clickedAction.interaction);
    expect(store.questInteraction().kind).toBe('select');
    expect(store.questInteraction().actions).toEqual([otherAction]);

    // Returning to this NPC performs a fresh interaction request, restoring the action.
    store.api.get.and.returnValue({ toPromise: () => Promise.resolve(initial) });
    store.selectedNpcId.set('paje_piata');
    store.questSpeechOverride.set(null);
    store.questInteraction.set(null);
    await store.loadQuestActions('paje_piata');
    expect(store.questInteraction().actions).toEqual([clickedAction, otherAction]);
    expect(store.questSpeechOverride()).toBeNull();
  });

  it('keeps Cecilia’s idle greeting hidden until the quest interaction response resolves', async () => {
    const store = makeStore();
    let resolveInteraction: (value: any) => void = () => {};
    store.api.get.and.callFake((path: string) => ({
      toPromise: () => path.includes('/quests/npc/')
        ? new Promise(resolve => { resolveInteraction = resolve; })
        : Promise.resolve(null),
    } as any));
    store.selectedNpcId.set('cecilia');

    const pending = store.loadSelectedNpc();
    expect(store.questInteractionLoading()).toBeTrue();
    expect(store.questInteractionResolved()).toBeFalse();
    expect(store.selectedNpc()?.greeting).toBe('Fate has brought us together.');

    resolveInteraction({ kind: 'active', title: 'A Lucky Ring', npcText: 'Bring the requested items.' });
    await pending;

    expect(store.questInteractionResolved()).toBeTrue();
    expect(store.questInteraction()?.title).toBe('A Lucky Ring');
    expect(store.questInteractionLoading()).toBeFalse();
  });

  it('retries the catalogue for the newly settled Town when a response races with a map change', async () => {
    const store = makeStore();
    let currentCharacter: any = { currentMapId: 'town_a', status: 'town' };
    store.character = { character: () => currentCharacter };
    const requests: Array<(value: any[]) => void> = [];
    store.api.get.and.callFake((path: string) => ({
      toPromise: () => path === '/town/npcs' ? new Promise(resolve => requests.push(resolve)) : Promise.resolve([]),
    }));

    const oldTownLoad = store.load();
    await flush();
    currentCharacter = { currentMapId: 'town_b', status: 'town' };
    requests[0]([{ id: 'stale_vendor', name: 'Stale Vendor', location: 'town', types: ['vendor'] }]);
    await oldTownLoad;
    await flush();
    expect(requests.length).toBe(2, 'the stale response should trigger a load for the current Town');

    const destinationNpc = [{ id: 'storage', name: 'Storage', location: 'town', types: ['storage'] }];
    requests[1](destinationNpc);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(store.npcs()).toEqual(destinationNpc);
  });

  it('ignores a Town NPC catalogue response from the previous Town after a map change', async () => {
    const store = makeStore();
    let currentCharacter: any = { currentMapId: 'town_a', status: 'town' };
    store.character = { character: () => currentCharacter };
    const requests: Array<(value: any[]) => void> = [];
    store.api.get.and.callFake((path: string) => ({
      toPromise: () => path === '/town/npcs' ? new Promise(resolve => requests.push(resolve)) : Promise.resolve([]),
    }));

    const oldTownLoad = store.load();
    await flush();
    currentCharacter = { currentMapId: 'town_b', status: 'town' };
    store.resetForTownEntry();
    const destinationTownLoad = store.load();
    await flush();

    const destinationNpcs = [{ id: 'destination_vendor', name: 'Destination Vendor', location: 'town', types: ['vendor'] }];
    requests[1](destinationNpcs);
    await destinationTownLoad;
    requests[0]([{ id: 'stale_vendor', name: 'Stale Vendor', location: 'town', types: ['vendor'] }]);
    await oldTownLoad;

    expect(store.npcs()).toEqual(destinationNpcs);
    expect(store.selectedNpcId()).toBe('');
  });

  it('keeps the map-owned NPC list if the live endpoint incorrectly returns an empty array', async () => {
    const store = makeStore();
    store.character = { character: () => ({ currentMapId: 'town_b', status: 'town' }) };
    store.api.get.and.returnValue({ toPromise: () => Promise.resolve([]) });
    await store.load();
    expect(store.npcs()).toEqual([{ id: 'storage', name: 'Storage', location: 'town', types: ['storage'] }]);
    expect(store.error()).toContain('empty list');
  });

  it('keeps the canonical JSON NPC list visible if the live endpoint fails', async () => {
    const store = makeStore();
    store.character = { character: () => ({ currentMapId: 'town_b', status: 'town' }) };
    store.api.get.and.returnValue({ toPromise: () => Promise.reject({ error: { message: 'temporary API error' } }) });
    await store.load();
    expect(store.npcs()).toEqual([{ id: 'storage', name: 'Storage', location: 'town', types: ['storage'] }]);
    expect(store.error()).toBe('temporary API error');
  });

  it('ignores a stock response that arrives after a different NPC was selected', async () => {
    const store = makeStore();
    let resolveStock: (value: any[]) => void = () => {};
    store.api.get.and.returnValue({ toPromise: () => new Promise(resolve => { resolveStock = resolve; }) });
    store.selectedNpcId.set('william');
    const pending = store.loadStock('william');
    store.selectedNpcId.set('cecilia');
    resolveStock([{ itemId: 'pot_hp_small' }]);
    await pending;
    expect(store.stock()).toEqual([]);
  });
});

describe('Quest turn-in with a full bag', () => {
  const full = { error: { code: 'QUEST_REWARD_NO_SPACE', message: 'Free up space to receive your reward.' } };
  function makeStore() {
    const store: any = Object.create(VendorStore.prototype);
    store.api = { post: jasmine.createSpy('post').and.returnValue({ toPromise: () => Promise.reject(full) }) };
    store.notices = { error: jasmine.createSpy('error') };
    store.locale = { t: (text: string) => `t(${text})` };
    store.questBusy = signal(false); store.talkFailure = signal(null); store.error = signal<string | null>(null); store.notifications = { acknowledge: async () => undefined };
    store.questSpeechOverride = signal(null); store.questInteraction = signal(null);
    return store;
  }
  it('the turn-in button shows the red "free up space" notice (chat and screen)', async () => {
    const store = makeStore();
    await store.turnInQuest('instance-1');
    expect(store.notices.error).toHaveBeenCalledWith('t(QUEST_REWARD_NO_SPACE)');
    expect(store.error()).toBe('t(QUEST_REWARD_NO_SPACE)');
  });
  it('turning in from the NPC dialogue shows it too', async () => {
    const store = makeStore();
    store.questInteraction.set({ kind: 'active', action: 'turn_in', instanceId: 'instance-1' });
    await store.chooseQuestInteraction();
    expect(store.notices.error).toHaveBeenCalledWith('t(QUEST_REWARD_NO_SPACE)');
  });
});


describe('An answer that arrives after leaving the NPC', () => {
  it('is not said by the next one', async () => {
    let answer: (value: unknown) => void = () => {};
    const store: any = Object.create(VendorStore.prototype);
    store.selections = 0;
    store.api = { post: () => ({ toPromise: () => new Promise((resolve) => { answer = resolve; }) }) };
    store.character = store.inventory = { load: async () => {} };
    for (const name of ['questBusy', 'busy']) store[name] = signal(false);
    for (const name of ['talkFailure', 'error', 'questSpeechOverride']) store[name] = signal(null);
    store.dialogue = signal<any>({ npcId: 'marcelus', nodeId: 'n' }); store.questInteraction = signal<any>(null);
    const asked = store.chooseDialogue('hi');
    store.selections++; store.dialogue.set(null);
    answer({ npcId: 'marcelus', npcText: 'Bless you.' }); await asked;
    expect(store.dialogue()).toBeNull();
  });

  it('nor is its error', async () => {
    let refuse: (value: unknown) => void = () => {};
    const store: any = Object.create(VendorStore.prototype);
    store.selections = 0;
    store.api = { get: () => ({ toPromise: () => new Promise((_, reject) => { refuse = reject; }) }) };
    store.questBusy = signal(false);
    for (const name of ['talkFailure', 'error', 'questSpeechOverride', 'questInteraction']) store[name] = signal(null);
    const asked = store.startQuestOffer('q');
    store.selections++;
    refuse({ error: { message: 'Too far.' } }); await asked;
    expect([store.talkFailure(), store.error()]).toEqual([null, null]);
  });
});

describe('Whole-stack Vendor sales', () => {
  const potion = { id: 'pot_hp_small', type: 'consumable', stackable: true, marketBasePrice: 5 };
  const william = { id: 'william', types: ['vendor'], buysAnyItem: true, buyRatePercent: 40 };
  const stacks = Array.from({ length: 16 }, (_, i) => ({ id: 'stack-' + i, quantity: i + 1, itemId: potion.id }));
  let store: VendorStore;
  let post: jasmine.Spy;
  let inventorySnapshot: jasmine.Spy;
  let notices: string[];
  let rows: import('@angular/core').WritableSignal<typeof stacks>;

  beforeEach(() => {
    notices = [];
    post = jasmine.createSpy('post');
    inventorySnapshot = jasmine.createSpy('applyMutationSnapshot');
    rows = signal(stacks);
    TestBed.configureTestingModule({ providers: [
      { provide: ApiService, useValue: { post } },
      { provide: CatalogService, useValue: {
        item: () => potion,
        npcPriceData: { getNpcVendor: () => william, getNpcCatalog: () => ({ npcs: [] }), getItemById: () => potion },
      }},
      { provide: CharacterStore, useValue: { character: signal({ currentMapId: 'map_town', status: 'town', gold: 25 }), load: async () => {}, applyPatch: () => {} } },
      { provide: InventoryStore, useValue: { items: rows, load: async () => {}, applyMutationSnapshot: inventorySnapshot } },
      { provide: GameAudioService, useValue: { play: () => {} } },
      { provide: TownStore, useValue: {} },
      { provide: BrowserNotificationsService, useValue: {} },
    ] });
    TestBed.inject(ChatNoticeService).notices$.subscribe(notice => notices.push(notice.message));
    store = TestBed.inject(VendorStore);
    store.npcs.set([william as any]);
    store.selectedNpcId.set(william.id);
  });

  it('stages 12 whole stacks and opens the confirmation without a request', () => {
    stacks.forEach(stack => store.stageSale(stack.id));
    expect(store.saleRows().length).toBe(12);
    expect(store.isStaged(stacks[0].id)).toBeTrue();
    expect(store.isStaged(stacks[12].id)).toBeFalse();
    expect(store.saleTotal()).toBe(156);
    store.reviewSale();
    expect(store.saleConfirmation()?.expectedGold).toBe(156);
    store.closeSaleConfirmation();
    expect(store.saleRows().length).toBe(12);
    expect(post).not.toHaveBeenCalled();
  });

  it('submits one confirmed sale and applies its authoritative inventory', async () => {
    const remaining = stacks.slice(2);
    const snapshot = { inventory: remaining, equipment: [], character: { gold: 31 }, stateVersion: 7 };
    post.and.returnValue(of({ snapshot }));
    store.stageSale(stacks[0].id);
    store.stageSale(stacks[1].id);
    store.reviewSale();
    await store.confirmSale();
    expect(post).toHaveBeenCalledOnceWith('/town/vendor/william/sell-stacks', {
      stacks: stacks.slice(0, 2).map(row => ({ ...row, instanceData: undefined })), expectedGold: 6,
    });
    expect(inventorySnapshot).toHaveBeenCalledOnceWith(snapshot);
    expect(store.saleRows()).toEqual([]);
  });

  it('reports connection failures and keeps unchanged stacks staged for review', async () => {
    post.and.returnValue(throwError(() => ({ status: 0 })));
    store.stageSale(stacks[0].id);
    store.reviewSale();
    await store.confirmSale();
    expect(notices.length).toBe(1);
    expect(store.isStaged(stacks[0].id)).toBeTrue();
    expect(inventorySnapshot).not.toHaveBeenCalled();
    rows.set(stacks.slice(1));
    expect(store.isStaged(stacks[0].id)).toBeFalse();
  });
});
