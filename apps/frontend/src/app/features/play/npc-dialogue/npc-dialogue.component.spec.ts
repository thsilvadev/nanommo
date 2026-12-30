import { ApplicationRef, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CatalogService } from '../../../core/catalog.service';
import { LocaleService } from '../../../core/locale.service';
import { VendorStore } from '../../../core/vendor.store';
import { NpcDialogueComponent } from './npc-dialogue.component';
import { NpcSpeechStore } from './npc-speech.store';

const NPCS: Record<string, any> = {
  loren: { id: 'loren', name: 'Loren', types: ['vendor'], greeting: 'Good steel from Caete.' },
  spitz: { id: 'spitz', name: 'Spitz', types: ['vendor'], greeting: 'Good steel from Caete.' },
  storage: { id: 'storage', name: 'Storage', types: ['storage'], greeting: 'no', monologue: 'Safe here.' },
  piata: { id: 'piata', name: 'Piatã', types: ['dialogue', 'alchemy'], greeting: 'never this one' },
  post: { id: 'post', name: 'Mailbox', types: ['mailbox'], greeting: 'no', monologue: 'Your letters.' },
  mute: { id: 'mute', name: 'Mute', types: ['vendor'] },
};

describe('The conversation with an NPC', () => {
  let vendor: any, calls: unknown[][], fixture: ComponentFixture<NpcDialogueComponent>, el: HTMLElement, speech: NpcSpeechStore;
  const $ = <T extends HTMLElement>(selector: string) => el.querySelector<T>(selector);
  const said = () => Array.from(el.querySelectorAll('.said')).map((part) => part.textContent).join('');
  const answers = () => Array.from(el.querySelectorAll<HTMLButtonElement>('.answers button'));
  const letters = (count: number) => { fixture.detectChanges(); jasmine.clock().tick(24 * count); fixture.detectChanges(); TestBed.inject(ApplicationRef).tick(); };
  const talk = (id: string) => { vendor.selectedNpcId.set(id); fixture.detectChanges(); };
  const key = (name: string, target: EventTarget = document.body) => { const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }); target.dispatchEvent(event); fixture.detectChanges(); return event; };

  beforeEach(() => {
    jasmine.clock().install();
    calls = [];
    const selectedNpcId = signal('');
    vendor = {
      talks: signal(0), selectedNpcId, selectedNpc: computed(() => NPCS[selectedNpcId()] ?? null), questSpeechOverride: signal(null), questInteraction: signal(null), dialogue: signal(null),
      talkOnScreen: signal(false), busy: signal(false), questBusy: signal(false), talkError: signal(null), selectNpc: (id: string) => { calls.push(['npc', id]); selectedNpcId.set(id); },
      localized: (row: any, field: string, fallback?: string) => row?.[field] ?? fallback ?? '', localizedInteraction: (row: any, field: string) => row?.[field],
      questActionHasNotification: (action: any) => action.questId === 'new',
      chooseQuestInteraction: async (action?: any) => { calls.push(['quest', action]); }, chooseDialogue: async (id: string) => { calls.push(['dialogue', id]); },
    };
    TestBed.configureTestingModule({ imports: [NpcDialogueComponent], providers: [
      { provide: VendorStore, useValue: vendor },
      { provide: CatalogService, useValue: { mapList: () => [{ name: 'Caete' }], items: signal([]), itemName: (id: string) => id } },
    ] });
    TestBed.inject(LocaleService).setLocale('en-US');
    fixture = TestBed.createComponent(NpcDialogueComponent); speech = TestBed.inject(NpcSpeechStore);
    el = fixture.nativeElement; document.body.append(el);
    fixture.detectChanges();
  });
  afterEach(() => { el.remove(); jasmine.clock().uninstall(); });

  it('says a quest first, then the dialogue, then the greeting', () => {
    talk('piata'); expect(speech.text()).withContext('its dialogue has not arrived').toBe('');
    vendor.dialogue.set({ npcText: 'Hello.' }); expect(speech.text()).toBe('Hello.');
    vendor.questInteraction.set({ kind: 'select', npcText: 'a list', actions: [] }); expect(speech.text()).toBe('Hello.');
    vendor.questSpeechOverride.set({ npcText: 'Any news?' }); expect(speech.text()).toBe('Any news?');
    vendor.questSpeechOverride.set(null); vendor.questInteraction.set({ kind: 'offer', npcText: 'Help me.' }); expect(speech.text()).toBe('Help me.');
    vendor.questInteraction.set(null); vendor.dialogue.set(null);
    talk('storage'); expect(speech.text()).toBe('Safe here.');
    talk('mute'); expect($('.talk')).toBeNull();
    talk(''); expect($('.talk')).toBeNull();
    key('Escape'); expect(calls).withContext('nobody to say goodbye to').toEqual([]);
    expect(vendor.talkOnScreen()).toBeTrue();
  });

  it('speaks letter by letter and starts over with another NPC, even one who says the same', () => {
    talk('loren'); letters(4);
    expect([said(), $('h2')!.textContent, $('.whole')!.textContent]).toEqual(['Good', 'Loren', 'Good steel from Caete.']);
    talk('spitz'); letters(2);
    expect(said()).toBe('Go');
    letters(40);
    expect([said(), speech.typing(), $('.said.name')!.textContent]).toEqual(['Good steel from Caete.', false, 'Caete']);
    letters(10); expect(said()).toBe('Good steel from Caete.');
  });

  it('offers every kind of answer, quests before talk', () => {
    talk('piata'); vendor.dialogue.set({ npcText: 'Hi.', choices: [{ id: 'who', text: 'Who are you?' }, { id: 'alchemy', text: 'Brew' }] });
    const offer = { type: 'offer', questId: 'new', buttonText: 'Tears' }, ready = { type: 'active', instanceId: 'i', buttonText: 'Done', interaction: { action: 'turn_in' } };
    vendor.questInteraction.set({ kind: 'select', actions: [offer, ready] });
    letters(20);
    expect(answers().map((b) => [b.textContent!.trim(), b.classList.contains('primary')])).toEqual([['Tears New', true], ['Done', true], ['Who are you?', false]]);
    answers()[1].click(); answers()[2].click();
    expect(calls).toEqual([['quest', ready], ['dialogue', 'who']]);
    const only = (interaction: any) => { calls.length = 0; vendor.questInteraction.set(interaction); letters(60); const labels = answers().map((b) => b.textContent!.trim()); answers()[0]?.click(); return [labels, calls]; };
    expect(only({ kind: 'offer', npcText: 'Will you?', choices: [{ id: 'yes', text: 'Yes', acceptsQuest: true }, { id: 'no', text: 'No' }] })).toEqual([['Yes', 'No'], [['quest', { id: 'yes' }]]]);
    expect(only({ kind: 'offer', npcText: 'Listen.', buttonText: 'Go on' })).toEqual([['Go on'], [['quest', undefined]]]);
    expect(only({ kind: 'active', action: 'turn_in', npcText: 'You have it?', buttonText: 'Here' })).toEqual([['Here'], [['quest', undefined]]]);
    expect(only({ kind: 'completed', npcText: 'Thank you.', buttonText: 'Bye' })).toEqual([['Bye'], [['quest', undefined]]]);
  });

  it('answers wait, dimmed, for the end of the line; a click or Space brings it', () => {
    talk('piata'); vendor.dialogue.set({ npcText: 'A long line of talk.', choices: [{ id: 'who', text: 'Who are you?' }] });
    letters(3);
    expect(answers()[0].disabled).toBeTrue();
    expect(key(' ').defaultPrevented).toBeTrue();
    expect([said(), answers()[0].disabled]).toEqual(['A long line of talk.', false]);
    vendor.dialogue.set({ npcText: 'Another long line.', choices: [] }); letters(2);
    $('.box')!.click(); fixture.detectChanges();
    expect(said()).toBe('Another long line.');
  });

  it('a click on the box completes the line and never closes it, with answers or without', () => {
    talk('loren'); letters(3); expect(speech.talkingTo()).toBe('loren');
    for (let i = 0; i < 3; i++) { $('.box')!.click(); letters(1); }
    expect([said(), speech.talkingTo()]).toEqual(['Good steel from Caete.', 'loren']);
    expect(key(' ').defaultPrevented).withContext('nothing to complete').toBeFalse();
    talk('piata'); vendor.dialogue.set({ npcText: 'Yes?', choices: [{ id: 'a', text: 'a' }] }); letters(1);
    for (let i = 0; i < 3; i++) { $('.box')!.click(); fixture.detectChanges(); }
    expect([said(), speech.talkingTo(), calls]).toEqual(['Yes?', 'piata', []]);
  });

  it('the x closes the box and keeps the NPC, answers or not; only choosing somebody opens it again', () => {
    talk('piata'); vendor.dialogue.set({ npcText: 'Yes?', choices: [{ id: 'a', text: 'a' }] }); letters(1);
    $('.close')!.click(); letters(1);
    expect([$('.talk'), speech.talkingTo(), vendor.selectedNpcId(), calls]).toEqual([null, '', 'piata', []]);
    expect(vendor.talkOnScreen()).withContext('errors go to the panel').toBeFalse();
    vendor.questInteraction.set({ kind: 'offer', npcText: 'Late news.', buttonText: 'Go on' }); letters(1);
    expect($('.talk')).withContext('what arrives later').toBeNull();
    vendor.questInteraction.set(null); vendor.dialogue.set({ npcText: 'Yes?', choices: [] }); vendor.talks.set(1); letters(2);
    expect([said(), speech.talkingTo()]).toEqual(['Ye', 'piata']);
    $('.close')!.click(); letters(1);
    vendor.dialogue.set(null); talk('spitz'); letters(1); expect(said()).withContext('somebody else speaks').toBe('G');
  });

  it('a still square ends the last line; the arrow moves only when there is another', () => {
    talk('loren'); letters(60);
    const mark = () => [$('.more')!.textContent, getComputedStyle($('.more')!).animationName !== 'none'];
    expect(mark()).toEqual(['■', false]);
    speech.hasNext.set(true); fixture.detectChanges();
    expect($('.more')!.textContent).toBe('▼'); expect($('.more')!.classList).not.toContain('last');
  });

  it('the mailbox does not speak', () => {
    talk('post'); letters(5);
    expect([$('.talk'), speech.talkingTo()]).toEqual([null, '']);
  });

  it('arrows and Enter choose, Esc closes the box and keeps the NPC; Enter only completes a line still being said', () => {
    talk('piata'); vendor.dialogue.set({ npcText: 'Yes?', choices: ['a', 'b', 'c'].map((id) => ({ id, text: id })) });
    letters(1); key('Enter');
    expect([calls, said()]).toEqual([[], 'Yes?']);
    key('ArrowDown'); key('ArrowDown'); key('ArrowDown'); key('ArrowUp');
    expect(answers().map((b) => b.classList.contains('current'))).toEqual([false, false, true]);
    key('Enter'); expect(calls).toEqual([['dialogue', 'c']]);
    key('Escape'); expect([calls.length, $('.talk'), vendor.selectedNpcId()]).toEqual([1, null, 'piata']);
    expect(key('Enter').defaultPrevented).withContext('nobody is talking: the key is the chat\'s').toBeFalse();
  });

  it('leaves the keys to whoever is writing, and Enter to the chat when there is nothing to answer', () => {
    const field = document.createElement('input'); document.body.append(field);
    talk('piata'); vendor.dialogue.set({ npcText: 'Yes?', choices: [{ id: 'a', text: 'a' }] });
    letters(1);
    for (const name of [' ', 'Enter', 'ArrowDown', 'Escape']) expect(key(name, field).defaultPrevented).withContext(name).toBeFalse();
    expect([calls, speech.typing()]).toEqual([[], true]);
    field.remove();
    const other = document.createElement('div'); document.body.append(other);
    other.innerHTML = '<input type="range"><input type="checkbox"><div class="game-window"><button>x</button></div>';
    speech.reveal(); fixture.detectChanges();
    for (const target of Array.from(other.querySelectorAll('input, button'))) for (const name of ['ArrowDown', 'Enter', 'Escape']) expect(key(name, target).defaultPrevented).withContext(`${name} on ${target.outerHTML}`).toBeFalse();
    expect(calls).toEqual([]);
    other.innerHTML = '<div class="settings-menu"></div>'; key('Escape');
    expect(calls).withContext('the open menu closes first').toEqual([]);
    other.remove();
    vendor.dialogue.set(null); talk('loren'); letters(60);
    expect(key('Enter').defaultPrevented).toBeFalse();
  });

  it('shows why a quest could not be turned in, and it can be tried again', () => {
    talk('piata'); vendor.questInteraction.set({ kind: 'active', action: 'turn_in', npcText: 'You have it?', buttonText: 'Here' });
    letters(40); vendor.talkError.set('Free up space.'); fixture.detectChanges();
    expect($('.error')!.textContent).toBe('Free up space.');
    expect(answers()[0].disabled).toBeFalse();
  });

  // 706 px: the middle of a 1366 px window.
  it('stays above the chat, off the buttons on the right, and scrolls a long line inside', () => {
    const page = document.createElement('div'); document.body.append(page); page.append(el);
    const layout = (width: number, height: number, inset: number) => {
      page.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
      fixture.componentRef.setInput('bottomInset', inset); fixture.detectChanges();
      return { box: $('.box')!.getBoundingClientRect(), options: $('.answers')!.getBoundingClientRect(), line: $('.speech')! };
    };
    talk('piata'); vendor.dialogue.set({ npcText: 'A line that goes on. '.repeat(80), choices: [{ id: 'a', text: 'I see.' }] });
    fixture.detectChanges(); speech.reveal();
    for (const inset of [198, 64]) {
      const { box, options, line } = layout(706, 570, inset);
      expect(box.bottom).toBeLessThanOrEqual(570 - inset);
      expect(options.right).toBeLessThanOrEqual(706 - 76);
      expect(options.left).toBeGreaterThan(box.right);
      expect(box.top).withContext('the name plate stays on the screen').toBeGreaterThanOrEqual(130);
      expect(line.scrollHeight).toBeGreaterThan(line.clientHeight);
    }
    // The next line starts at its beginning.
    layout(706, 570, 198);
    const line = $('.speech')!; line.scrollTop = 999;
    vendor.dialogue.set({ npcText: 'Another one that goes on. '.repeat(60), choices: [] }); letters(3);
    expect(line.scrollTop).toBe(0);
    letters(600); expect(line.scrollTop).withContext('follows the letters').toBeGreaterThan(0);
    line.scrollTop = 0; speech.reveal(); fixture.detectChanges();
    expect(line.scrollTop).withContext('completing keeps the place').toBe(0);
    vendor.dialogue.update((d: any) => ({ ...d, choices: [{ id: 'a', text: 'I see.' }] })); fixture.detectChanges();
    const narrow = layout(520, 700, 0);
    expect(narrow.options.top).toBeGreaterThan(narrow.box.bottom);
    page.remove();
  });
});
