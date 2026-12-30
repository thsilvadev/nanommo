import { BadRequestException } from '@nestjs/common';
import { containsProhibitedLanguage } from '../moderation/language-filter';

export const MAX_CHAT_ITEMS = 3;
export const MAX_CHAT_LENGTH = 200;
const MARK = /\[\[(\d+)\]\]/g;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** An item shown in a line, as it was when the line was sent: selling or refining it later changes nothing here. */
export interface ChatItem { itemId: string; instanceData: Record<string, unknown> | null }

/** What a player may write, in any channel. Item marks count towards the length. */
export function chatText(message: unknown): string {
  const text = typeof message === 'string' ? message.trim() : '';
  if (!text) throw new BadRequestException('Message cannot be empty');
  if (text.length > MAX_CHAT_LENGTH) throw new BadRequestException('Message cannot exceed 200 characters');
  if (containsProhibitedLanguage(text)) throw new BadRequestException('PROHIBITED_CHAT_MESSAGE');
  return text;
}

/**
 * The items behind the marks `[[0]]`, `[[1]]`, `[[2]]` of a line. `rowIds` are inventory or equipped rows of the writer;
 * anything else, or a row that is gone, refuses the message.
 */
export async function resolveChatItems(
  db: { query(sql: string, parameters: unknown[]): Promise<any[]> }, characterId: string, text: string, rowIds: unknown,
): Promise<ChatItem[]> {
  const ids = rowIds === undefined || rowIds === null ? [] : rowIds;
  if (!Array.isArray(ids)) throw new BadRequestException('CHAT_ITEM_GONE');
  if (ids.length > MAX_CHAT_ITEMS) throw new BadRequestException('TOO_MANY_CHAT_ITEMS');
  const marks = new Set([...text.matchAll(MARK)].map(match => Number(match[1])));
  if (marks.size !== ids.length || [...marks].some(mark => mark >= ids.length)) throw new BadRequestException('CHAT_ITEM_GONE');
  if (!ids.length) return [];
  if (ids.some(id => typeof id !== 'string' || !UUID.test(id))) throw new BadRequestException('CHAT_ITEM_GONE');
  const rows = await db.query(`SELECT id, "itemId", "instanceData" FROM inventory_items WHERE "characterId" = $1 AND id = ANY($2::uuid[])
    UNION ALL SELECT id, "itemId", "instanceData" FROM equipped_items WHERE "characterId" = $1 AND id = ANY($2::uuid[])`, [characterId, ids]);
  const byId = new Map(rows.map(row => [row.id, { itemId: row.itemId as string, instanceData: row.instanceData ?? null }]));
  return ids.map((id: string) => {
    const item = byId.get(id.toLowerCase());
    if (!item) throw new BadRequestException('CHAT_ITEM_GONE');
    return item;
  });
}
