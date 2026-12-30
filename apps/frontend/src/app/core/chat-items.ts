/** An item shown in a chat line: a copy from when the line was sent. */
export interface ChatItem { itemId: string; instanceData?: any }

/** The text of a line cut at its marks `[[0]]`, `[[1]]`, `[[2]]`, each replaced by its item. A mark without one stays as text. */
export function chatParts(message: string, items: readonly ChatItem[] | null | undefined): (string | ChatItem)[] {
  if (!items?.length) return [message];
  const parts: (string | ChatItem)[] = [];
  let end = 0;
  for (const mark of message.matchAll(/\[\[(\d+)\]\]/g)) {
    const item = items[Number(mark[1])];
    if (!item) continue;
    if (mark.index > end) parts.push(message.slice(end, mark.index));
    parts.push(item);
    end = mark.index + mark[0].length;
  }
  if (end < message.length) parts.push(message.slice(end));
  return parts;
}

/** The same line where only text fits (speech bubbles). */
export function chatPlainText(message: string, items: readonly ChatItem[] | null | undefined, name: (itemId: string, instanceData?: any) => string): string {
  return chatParts(message, items).map((part) => typeof part === 'string' ? part : `[${name(part.itemId, part.instanceData)}]`).join('');
}
