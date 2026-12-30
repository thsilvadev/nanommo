import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../../../core/catalog.service';
import { ChatNoticeService } from '../../../core/chat-notice.service';
import { LocaleService } from '../../../core/locale.service';
import { ChatDraftStore } from './chat-draft.store';

describe('ChatDraftStore', () => {
  let draft: ChatDraftStore, notices: string[];
  const bow = { id: 'row-bow', itemId: 'Bow', instanceData: { refinementLevel: 10 } }, herb = { id: 'row-herb', itemId: 'Herb' };
  /** What the input would hand over: the new text and the cursor. */
  const type = (text: string) => { const caret = text.indexOf('|'); return draft.set(text.replace('|', ''), caret < 0 ? undefined : caret); };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      { provide: CatalogService, useValue: { itemName: (id: string, data?: any) => id + (data?.refinementLevel ? ` +${data.refinementLevel}` : '') } },
      { provide: LocaleService, useValue: { t: (text: string) => text } },
    ] });
    draft = TestBed.inject(ChatDraftStore);
    notices = [];
    TestBed.inject(ChatNoticeService).notices$.subscribe((notice) => notices.push(notice.message));
    draft.onScreen.set(true);
  });

  it('puts items in the text being written and sends marks and rows in their place', () => {
    type('vendo');
    draft.addItem(bow);
    expect(draft.text()).toBe('vendo [Bow +10]');
    expect(draft.wantsFocus()).toBeTrue();
    type('vendo [Bow +10] e'); draft.addItem(herb);
    expect(draft.wire()).toEqual({ message: 'vendo [[0]] e [[1]]', items: ['row-bow', 'row-herb'] });
    type('Oi! |vendo [Bow +10] e [Herb]');
    expect(draft.wire()).withContext('writing before them').toEqual({ message: 'Oi! vendo [[0]] e [[1]]', items: ['row-bow', 'row-herb'] });
  });

  it('drops the whole item when a piece of its name is erased', () => {
    draft.addItem(bow); type('[Bow +10] e '); draft.addItem(herb);
    expect(type('[Bow +10| e [Herb]')).withContext('backspace').toBe(0);
    expect(draft.text()).toBe(' e [Herb]');
    expect(draft.wire()).toEqual({ message: ' e [[0]]', items: ['row-herb'] });
    type(' e [H|');
    expect([draft.text(), draft.items().length]).toEqual([' e ', 0]);
    draft.addItem(bow); type(' e [Bow x|+10]');
    expect(draft.text()).withContext('writing inside it').toBe(' e x');
  });

  it('keeps the item when the text touches it, even with its own first letter', () => {
    draft.addItem(bow);
    type('[|[Bow +10]');
    expect(draft.wire()).toEqual({ message: '[[[0]]', items: ['row-bow'] });
    type('[[Bow +10]]|');
    expect(draft.wire().items).toEqual(['row-bow']);
  });

  it('sends as plain characters a mark written by hand', () => {
    type('[[0]] ');
    draft.addItem(bow);
    expect(draft.wire()).toEqual({ message: '[0] [[0]]', items: ['row-bow'] });
  });

  it('takes three items, and only what fits', () => {
    for (let i = 0; i < 4; i++) draft.addItem(herb);
    expect([draft.text(), notices]).toEqual(['[Herb] [Herb] [Herb]', ['TOO_MANY_CHAT_ITEMS']]);
    draft.clear(); type('x'.repeat(195)); draft.addItem(herb);
    expect([draft.items().length, notices.at(-1)]).toEqual([0, 'The message has no room for the item.']);
    draft.onScreen.set(false); draft.clear(); draft.addItem(herb);
    expect([draft.text(), notices.at(-1)]).toEqual(['', 'There is no chat on this screen.']);
  });

  it('starts a private message with what was already written, items too', () => {
    type('olha '); draft.addItem(bow);
    draft.whisperTo('Ana');
    expect(draft.text()).toBe('/pm Ana olha [Bow +10]');
    draft.whisperTo('Bia');
    expect(draft.wire()).toEqual({ message: '/pm Bia olha [[0]]', items: ['row-bow'] });
    type('/dance'); draft.whisperTo('Ana');
    expect(draft.text()).toBe('/pm Ana ');
  });
});
