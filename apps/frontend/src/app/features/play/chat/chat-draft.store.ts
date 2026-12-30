import { Injectable, inject, signal } from '@angular/core';
import { CatalogService } from '../../../core/catalog.service';
import { ChatNoticeService } from '../../../core/chat-notice.service';
import { LocaleService } from '../../../core/locale.service';
import { parseChatCommand } from './chat-command';

export const MAX_CHAT_LENGTH = 200;
export const MAX_CHAT_ITEMS = 3;

/** An item inside the text being written: `[Name]` at `at`. */
interface DraftItem { rowId: string; label: string; at: number }

/** The chat line being written. Any screen can put an item or a name in it; the chat shows and sends it. */
@Injectable({ providedIn: 'root' })
export class ChatDraftStore {
  private readonly catalog = inject(CatalogService);
  private readonly notices = inject(ChatNoticeService);
  private readonly locale = inject(LocaleService);
  readonly text = signal('');
  readonly items = signal<readonly DraftItem[]>([]);
  /** Where a line without a command goes. */
  readonly channel = signal<'global' | 'party'>('global');
  /** Is there a chat on this screen? */
  readonly onScreen = signal(false);
  /** Somebody wrote in the draft from outside: the chat takes the cursor to it. */
  readonly wantsFocus = signal(false);

  clear(): void { this.set(''); }

  /**
   * The whole new text, and where the cursor is in it: what comes after the cursor was already there. An item touched by
   * the change goes away whole, never half a name. Returns where the cursor goes when that happened.
   */
  set(next: string, caret = next.length): number | null {
    const old = this.text();
    let oldEnd = old.length - (next.length - caret), nextEnd = caret;
    if (oldEnd < 0 || old.slice(oldEnd) !== next.slice(caret)) { oldEnd = old.length; nextEnd = next.length; }
    let start = 0;
    while (start < oldEnd && start < nextEnd && old[start] === next[start]) start++;
    const inserted = next.slice(start, nextEnd);
    let from = start, to = oldEnd;
    const kept: DraftItem[] = [];
    for (const item of this.items()) {
      const end = item.at + item.label.length;
      if (item.at < oldEnd && end > start) { from = Math.min(from, item.at); to = Math.max(to, end); }
      else kept.push(item);
    }
    const text = old.slice(0, from) + inserted + old.slice(to);
    const moved = text.length - old.length;
    this.items.set(kept.map((item) => item.at >= to ? { ...item, at: item.at + moved } : item));
    this.text.set(text);
    return text === next ? null : from + inserted.length;
  }

  /** Puts `[Name of the item]` at the end of the text, without sending. `row`: of the bag, or worn. */
  addItem(row: { id: string; itemId: string; instanceData?: unknown }): void {
    if (!this.onScreen()) { this.refuse('There is no chat on this screen.'); return; }
    if (this.items().length >= MAX_CHAT_ITEMS) { this.refuse('TOO_MANY_CHAT_ITEMS'); return; }
    const label = `[${this.catalog.itemName(row.itemId, row.instanceData)}]`;
    const before = this.text() && !/\s$/.test(this.text()) ? `${this.text()} ` : this.text();
    if (before.length + label.length > MAX_CHAT_LENGTH) { this.refuse('The message has no room for the item.'); return; }
    this.text.set(before + label);
    this.items.update((all) => [...all, { rowId: row.id, label, at: before.length }]);
    this.wantsFocus.set(true);
  }

  /** Starts a private message; what was already written becomes its text. */
  whisperTo(name: string): void {
    const command = parseChatCommand(this.text());
    const text = this.text();
    const body = command?.kind === 'whisper' ? text.replace(/^\s*\/pm\s+\S*\s*/i, '') : text.trimStart().startsWith('/') ? '' : text;
    const start = `/pm ${name} `;
    this.set(start + body, start.length);
    this.wantsFocus.set(true);
  }

  /** What goes to the server: the marks `[[0]]`… in place of the names, and the rows behind them. */
  wire(): { message: string; items: string[] } {
    // A player who types a mark by hand means the characters.
    const plain = (text: string) => text.replace(/\[\[(\d+)\]\]/g, '[$1]');
    let message = '', end = 0;
    const items = [...this.items()].sort((a, b) => a.at - b.at);
    items.forEach((item, index) => {
      message += `${plain(this.text().slice(end, item.at))}[[${index}]]`;
      end = item.at + item.label.length;
    });
    return { message: message + plain(this.text().slice(end)), items: items.map((item) => item.rowId) };
  }

  private refuse(message: string): void { this.notices.error(this.locale.t(message)); }
}
