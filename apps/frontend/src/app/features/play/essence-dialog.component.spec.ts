import { OverlayContainer } from '@angular/cdk/overlay';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { CatalogService } from '../../core/catalog.service';
import { ChatNoticeService } from '../../core/chat-notice.service';
import { CharacterStore, InventoryStore, BattleStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { VendorStore } from '../../core/vendor.store';
import { GameAudioService } from '../../shared/game-audio.service';
import { InventoryGrid } from './components';

const bagged = (id: string, itemId: string, slotIndex: number, instanceData: any = null) => ({ id, characterId: 'c', location: 'inventory' as const, slotIndex, itemId, quantity: 1, instanceData });
const SLIME = bagged('slime', 'essence_slime', 0), HELM = bagged('helm', 'helm', 1, { refinementLevel: 3 }), T1 = bagged('cap', 'cap', 2), FULL = bagged('full', 'helm', 3, { essences: ['essence_bat'] }), SWORD = bagged('sword', 'sword', 4);

describe('Using an essence from the bag', () => {
  let fixture: ComponentFixture<InventoryGrid>, overlay: HTMLElement, post: jasmine.Spy, notice: jasmine.Spy, remaining: any[] | null, store: InventoryStore;
  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  const all = (selector: string) => Array.from(overlay.querySelectorAll<HTMLElement>(selector));
  const text = (selector: string) => all(selector).map((el) => el.textContent!.replace(/\s+/g, ' ').trim());
  const click = async (selector: string) => { all(selector)[0].click(); await settle(); };

  function create(rows: any[], answer: Observable<any> = of({ stateVersion: 2, character: {}, equipment: [], inventory: [], intent: undefined }), locale: 'pt-BR' | 'en-US' = 'en-US') {
    remaining = null; notice = jasmine.createSpy('notice');
    post = jasmine.createSpy('post').and.returnValue(answer);
    TestBed.configureTestingModule({ imports: [InventoryGrid], providers: [
      { provide: ApiService, useValue: { post, get: (path: string) => of(path === '/inventory' ? { items: remaining ?? rows, stateVersion: 1 } : []) } },
      { provide: CharacterStore, useValue: { character: signal({ inventoryCapacity: 10, level: 1, str: 1 }), applyRealtimeSnapshot: () => {} } },
      { provide: BattleStore, useValue: { active: () => null } },
      { provide: VendorStore, useValue: { isStaged: () => false, settledTown: () => false, selectedNpc: () => null, firstVendor: () => null, storageNpc: () => null } },
      { provide: BrowserNotificationsService, useValue: {} }, { provide: ChatNoticeService, useValue: { error: notice } }, { provide: GameAudioService, useValue: { play: () => {} } },
    ] });
    TestBed.inject(LocaleService).locale.set(locale);
    TestBed.inject(CatalogService).items.set([
      { id: 'essence_slime', name: 'Slime Essence', type: 'essence', essence: { monsterId: 'mon_slime', slot: 'head', damageTaken: { magic: 0.92, melee: 1.05 } } },
      { id: 'essence_bat', name: 'Field Bat Essence', type: 'essence', essence: { monsterId: 'mon_fieldbat', slot: 'shoes', stats: { moveSpeed: 6 } } },
      { id: 'helm', name: 'Knight Helmet', type: 'equipment', tier: 2, slot: 'head' }, { id: 'cap', name: 'Leather Cap', type: 'equipment', tier: 1, slot: 'head' },
      { id: 'sword', name: 'Sword', type: 'equipment', tier: 2, slot: 'mainHand', weaponType: 'sword' },
    ] as any);
    store = TestBed.inject(InventoryStore);
    (store as any)._items.set(rows);
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
    fixture = TestBed.createComponent(InventoryGrid);
    document.body.appendChild(fixture.nativeElement);
  }
  const open = async () => { await settle(); fixture.nativeElement.querySelector('.item').dispatchEvent(new MouseEvent('dblclick')); await settle(); };
  afterEach(() => { TestBed.inject(LocaleService).locale.set('en-US'); fixture.destroy(); fixture.nativeElement.remove(); });

  it('opens by double click and by "Use essence" of the menu', async () => {
    create([SLIME, HELM]);
    await open();
    expect(text('h2')).toEqual(['Slime Essence']);
    await click('.close');
    expect(all('.use').length).toBe(0);
    fixture.nativeElement.querySelector('.item').click(); await settle();
    const use = all('.item-action-menu button').find((button) => button.textContent!.includes('Use essence'))!;
    use.click(); await settle();
    expect(text('h2')).toEqual(['Slime Essence']);
  });

  it('lists only bag pieces of its slot, and the ones that cannot take it say why', async () => {
    create([SLIME, T1, FULL, SWORD, HELM]);
    await open();
    expect(text('.piece .equipment-title')).toEqual(['Knight Helmet +3', 'Leather Cap', 'Knight Helmet']);
    expect(text('.piece small')).toEqual(['Tier 1 gear cannot hold an essence.', 'That gear cannot hold any more essences.']);
    expect(all('.piece').map((piece) => (piece as HTMLButtonElement).disabled)).toEqual([false, true, true]);
  });

  it('warns that it is for good, and one click sends one request with what the bag shows', async () => {
    const answer = new Subject<any>();
    create([SLIME, HELM], answer);
    await open();
    await click('.piece');
    expect(post).not.toHaveBeenCalled();
    expect(text('.warning')).toEqual(['The essence will be bound to this piece. Later, you can only separate them by losing one of the two.']);
    const final = all('.final')[0]; final.click(); final.click(); fixture.detectChanges(); final.click();
    expect(post).toHaveBeenCalledOnceWith('/equipment/essence/socket', { essenceInventoryItemId: 'slime', essenceItemId: 'essence_slime', equipmentInventoryItemId: 'helm', equipmentItemId: 'helm', equipmentInstanceData: { refinementLevel: 3 }, clientRequestId: jasmine.any(String) });
    answer.next({ stateVersion: 2, character: {}, equipment: [], inventory: [{ ...HELM, instanceData: { refinementLevel: 3, essences: ['essence_slime'] } }] }); answer.complete();
    await settle();
    expect(all('.use').length).toBe(0);
    expect(store.items().length).toBe(1);
  });

  it('says why it was refused, also when the party queue answers with a failed action', async () => {
    create([SLIME, HELM], throwError(() => ({ status: 409, error: { code: 'ESSENCE_GEAR_CHANGED', message: 'That gear changed. Pick it again.' } })), 'pt-BR');
    await open(); await click('.piece'); await click('.final');
    expect(text('.refusal')).toEqual(['Esse equipamento mudou. Escolha de novo.']);
    post.and.returnValue(of({ intent: { id: 'i', status: 'failed', result: { message: 'That gear will be equipped when the battle ends.' } } }));
    await click('.final');
    expect(text('.refusal')).toEqual(['Você já mandou equipar essa peça. Ela entra quando a batalha acabar.']);
  });

  it('when the essence itself is gone, the reason goes to the chat', async () => {
    create([SLIME, HELM], throwError(() => ({ status: 404, error: { message: 'That essence is no longer in your bag.' } })));
    await open(); await click('.piece');
    remaining = [HELM];
    await click('.final');
    expect(all('.use').length).toBe(0);
    expect(notice).toHaveBeenCalledOnceWith('That essence is no longer in your bag.');
  });

  it('when the answer is lost but the essence went in, it closes as done, even with more of them in the bag', async () => {
    create([{ ...SLIME, quantity: 2 }, HELM], throwError(() => ({ name: 'TimeoutError' })));
    await open(); await click('.piece');
    remaining = [SLIME, { ...HELM, instanceData: { refinementLevel: 3, essences: ['essence_slime'] } }];
    await click('.final');
    expect(all('.use').length).toBe(0);
    expect(notice).not.toHaveBeenCalled();
    await store.actions.recover(); await settle();
    expect(post).toHaveBeenCalledTimes(1);
    expect(store.actions.item('essence_slime', 'slime')).toBeNull();
  });

  it('when the answer is lost and nothing is sure, it never says that it failed', async () => {
    create([SLIME, HELM], throwError(() => ({ status: 503 })), 'pt-BR');
    await open(); await click('.piece'); await click('.final');
    expect(all('.use').length).toBe(0);
    expect(notice).toHaveBeenCalledOnceWith('O servidor demorou para responder. A essência ainda pode entrar na peça: confira daqui a pouco.');
  });

  it('in a party it closes and the essence waits in the queue', async () => {
    create([SLIME, HELM], of({ intent: { id: 'i', status: 'pending', target: { itemId: 'essence_slime', inventoryItemId: 'slime' } } }));
    await open(); await click('.piece'); await click('.final');
    expect(all('.use').length).toBe(0);
    expect(store.actions.item('essence_slime', 'slime')?.phase).toBe('queued');
  });

  it('says what to do when no piece can take it', async () => {
    create([SLIME, T1, SWORD], undefined, 'pt-BR');
    await open();
    expect(text('.none')).toEqual(['Nenhuma peça na mochila aceita esta essência. Equipamento T1 não aceita, e o que você está vestindo precisa ser tirado antes.']);
  });

  it('the tooltip of a piece lists its sockets, and the essence says where it goes', () => {
    create([]);
    const catalog = TestBed.inject(CatalogService), lines = (id: string, data?: any) => catalog.itemTooltipLines(id, data).map((line) => [line.label, line.value].filter(Boolean).join(': '));
    expect(lines('helm', { essences: ['essence_slime'] })).toContain('Essence: Slime · -8% magic damage taken · +5% melee damage taken');
    expect(lines('helm')).toContain('Empty socket');
    expect(lines('cap').join()).not.toMatch(/socket|Essence/);
    expect(lines('essence_slime')).toContain('Goes in: Headgear, T2 or higher');
    expect(catalog.craftItemTooltipLines('helm', { essences: ['essence_slime'] }).map((line) => line.label)).toContain('Essence');
    TestBed.inject(LocaleService).locale.set('pt-BR');
    expect(lines('helm')).toContain('Encaixe vazio');
    expect(lines('essence_slime')).toContain('Serve em: Elmo, T2 ou superior');
  });
});
