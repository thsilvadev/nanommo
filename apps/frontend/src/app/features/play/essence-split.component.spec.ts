import { OverlayContainer } from '@angular/cdk/overlay';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import type { TownNpc } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { ChatNoticeService } from '../../core/chat-notice.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { TownStore } from '../../core/town.store';
import { VendorStore } from '../../core/vendor.store';
import { GameAudioService } from '../../shared/game-audio.service';
import { EssenceSplitComponent } from './essence-split.component';

const zefa: TownNpc = { id: 'dona_zefa', name: 'Dona Zefa', location: 'town', types: ['essence_split'], essenceSplit: { priceByTier: { 2: 40000, 3: 100000, 4: 200000 } } };
const bagged = (id: string, itemId: string, instanceData: any) => ({ id, characterId: 'c', location: 'inventory' as const, slotIndex: 0, itemId, quantity: 1, instanceData });

describe('Dona Zefa, separating essences', () => {
  const sword = bagged('s', 'sword', { refinementLevel: 9, essences: ['bee'] });
  const greatsword = bagged('g', 'greatsword', { essences: ['bee', 'wolf'] });
  const plain = bagged('p', 'sword', { refinementLevel: 3 });
  let fixture: ComponentFixture<EssenceSplitComponent>, overlay: HTMLElement;
  let items: ReturnType<typeof signal<any[]>>, character: ReturnType<typeof signal<any>>, post: jasmine.Spy, applied: jasmine.Spy;
  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  const text = (selector: string) => Array.from(overlay.querySelectorAll<HTMLElement>(selector)).map(el => el.textContent!.replace(/\s+/g, ' ').trim());
  const click = async (selector: string, index = 0) => { overlay.querySelectorAll<HTMLElement>(selector)[index].click(); await settle(); };
  const final = () => overlay.querySelector<HTMLButtonElement>('.final')!;

  function create(rows: any[], gold = 500000, locale: 'pt-BR' | 'en-US' = 'en-US') {
    items = signal(rows); character = signal({ gold });
    post = jasmine.createSpy('post').and.returnValue(of({ split: {}, snapshot: { stateVersion: 2 } }));
    applied = jasmine.createSpy('applyMutationSnapshot');
    TestBed.configureTestingModule({ imports: [EssenceSplitComponent], providers: [
      { provide: ApiService, useValue: { post } },
      { provide: InventoryStore, useValue: { items, equipment: signal([]), load: async () => {}, applyMutationSnapshot: applied } },
      { provide: CharacterStore, useValue: { character, load: async () => {} } },
      { provide: TownStore, useValue: {} }, { provide: BrowserNotificationsService, useValue: {} },
      { provide: ChatNoticeService, useValue: { error: () => {} } }, { provide: GameAudioService, useValue: { play: () => {} } },
    ] });
    TestBed.inject(LocaleService).locale.set(locale);
    TestBed.inject(CatalogService).items.set([
      { id: 'sword', name: 'Long Sword', type: 'equipment', tier: 3, slot: 'mainHand', weaponType: 'sword' },
      { id: 'greatsword', name: 'Big Sword', type: 'equipment', tier: 2, slot: 'mainHand', weaponType: 'greatsword', twoHanded: true },
      { id: 'bee', name: 'Mutant Bee Essence', type: 'essence' }, { id: 'wolf', name: 'Dire Wolf Essence', type: 'essence' },
    ] as any);
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
    fixture = TestBed.createComponent(EssenceSplitComponent);
    fixture.componentRef.setInput('npc', zefa);
    document.body.appendChild(fixture.nativeElement);
    fixture.autoDetectChanges(); // rendered by the app, as in the game: focus moves after its render
  }
  async function open() { fixture.nativeElement.querySelector('button').click(); await settle(); }
  afterEach(() => { fixture.destroy(); fixture.nativeElement.remove(); });

  it('says there is nothing to do when no piece in the bag holds an essence', () => {
    create([plain], 0, 'pt-BR');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
    expect(fixture.nativeElement.querySelector('.spoken').textContent).toContain('Não tem nada grudado');
  });

  it('shows only the pieces with an essence, the two choices, each loss and the price', async () => {
    create([sword, plain, greatsword]); await open();
    expect(text('.piece > span:first-of-type')).toEqual(['Long Sword +9', 'Big Sword']);
    expect(text('.gold')).toEqual(['You have 500,000 gold.']);
    expect(overlay.querySelector('.final')).toBeNull();
    await click('.piece');
    expect(text('.card-title')).toEqual(['Keep the equipment', 'Keep the essence']);
    expect(text('.loss')).toEqual(['You lose Mutant Bee Essence for good.', 'You lose Long Sword +9 for good, refinement and all.']);
    expect(text('.price')).toEqual(['Price: 100,000 gold', 'Price: 100,000 gold']);
    expect(final().disabled).withContext('nothing chosen yet').toBeTrue();
    await click('.card-title', 1);
    expect(final().textContent).toContain('Destroy Long Sword +9');
    await click('.card-title', 0);
    expect(final().textContent).toContain('Destroy Mutant Bee Essence');
  });

  it('sends what the player saw, once, and lets her say it is done', async () => {
    create([sword], 500000, 'pt-BR'); await open(); await click('.piece'); await click('.card-title', 1);
    expect(final().textContent).toContain('Destruir Long Sword +9');
    final().click(); final().click(); await settle();
    expect(post).toHaveBeenCalledOnceWith('/town/essence/split', { inventoryItemId: 's', itemId: 'sword', instanceData: sword.instanceData, keep: 'essence' });
    expect(applied).toHaveBeenCalledOnceWith({ stateVersion: 2 });
    items.set([]); await settle();
    expect(text('.spoken')).toEqual(['Pronto. O equipamento não aguentou, mas o que estava grudado nele é seu de novo.']);
    expect(overlay.querySelector('.cards')).toBeNull();
  });

  it('with two essences the lost one is chosen by hand', async () => {
    create([greatsword]); await open(); await click('.piece'); await click('.card-title');
    expect(final().disabled).toBeTrue();
    await click('.which button', 1);
    expect(text('.card')[0]).toContain('Big Sword stays in your bag and keeps Mutant Bee Essence.');
    expect(final().textContent).toContain('Destroy Dire Wolf Essence');
    final().click(); await settle();
    expect(post.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ keep: 'equipment', essenceId: 'wolf' }));
  });

  it('without the gold the button stays off and says how much is missing', async () => {
    create([sword], 99000, 'pt-BR'); await open(); await click('.piece'); await click('.card-title', 1);
    expect(final().disabled).toBeTrue();
    expect(text('.price small')).toEqual(['Faltam 1.000 de ouro.', 'Faltam 1.000 de ouro.']);
  });

  it('shows a refusal in the player\'s language and keeps the window open', async () => {
    create([greatsword], 500000, 'pt-BR'); await open(); await click('.piece'); await click('.card-title', 1);
    post.and.returnValue(throwError(() => ({ status: 400, error: { code: 'ESSENCE_SPLIT_ROOM', message: 'There is no room in your bag for both essences. Free a slot first.' } })) as Observable<any>);
    final().click(); await settle();
    expect(text('.refusal')).toEqual(['As duas essências não cabem na sua mochila. Libere um espaço antes.']);
    expect(final().disabled).toBeFalse();
  });

  it('drops the choice when the piece in that slot changes', async () => {
    create([sword]); await open(); await click('.piece'); await click('.card-title', 1);
    items.set([{ ...sword, instanceData: { essences: ['bee'] } }]); await settle();
    expect(overlay.querySelector('.final')).toBeNull();
  });

  it('shows which essences are in each piece, to tell two of the same apart', async () => {
    create([{ ...greatsword, id: 'a' }, { ...greatsword, id: 'b', instanceData: { essences: ['wolf'] } }]); await open();
    const held = Array.from(overlay.querySelectorAll('.piece')).map(piece => Array.from(piece.querySelectorAll<HTMLImageElement>('.held img')).map(img => img.alt));
    expect(held).toEqual([['Mutant Bee Essence', 'Dire Wolf Essence'], ['Dire Wolf Essence']]);
  });

  it('keeps the keyboard in the window after the answer, and gives it back on closing', async () => {
    create([sword, greatsword]); await open(); await click('.piece'); await click('.card-title', 1);
    final().focus(); final().click(); items.set([greatsword]); await settle();
    expect(document.activeElement).withContext('her line').toBe(overlay.querySelector('.spoken'));
    await click('.close');
    expect(document.activeElement).withContext('the button that opened it').toBe(fixture.nativeElement.querySelector('button'));

    await open(); await click('.piece'); await click('.card-title', 1);
    final().focus(); final().click(); items.set([]); await settle();
    await click('.close');
    expect(document.activeElement).withContext('nothing left to separate: her line in the panel').toBe(fixture.nativeElement.querySelector('.spoken'));
  });

  it('a refusal leaves the keyboard on the button to try again', async () => {
    create([greatsword]); await open(); await click('.piece'); await click('.card-title', 1);
    post.and.returnValue(throwError(() => ({ status: 400, error: { message: 'You do not have enough gold.' } })) as Observable<any>);
    final().focus(); final().click(); await settle();
    expect(document.activeElement).toBe(final());
  });

  it('Escape with the window closed leaves the keyboard where it is', async () => {
    create([sword]);
    const field = document.body.appendChild(document.createElement('input')); field.focus();
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle();
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it('closes with Escape, also after the piece it had focus on is gone', async () => {
    create([sword]); await open(); await click('.piece'); await click('.card-title', 1);
    final().click(); items.set([]); await settle();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle();
    expect(overlay.querySelector('.split')).toBeNull();
  });

  it('puts the cards side by side, or stacked on a narrow screen, never wider than the window', async () => {
    create([greatsword]); await open(); await click('.piece');
    const [a, b] = Array.from(overlay.querySelectorAll('.card')).map(card => card.getBoundingClientRect());
    if (innerWidth > 560) expect(b.top).toBe(a.top); else expect(b.top).toBeGreaterThanOrEqual(a.bottom);
    const box = overlay.querySelector('.split')!;
    expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
  });
});
