import { BadRequestException } from '@nestjs/common';
import { containsProhibitedLanguage } from '../moderation/language-filter';

/** Longest shop title ("lojinha"), counted after trimming. Matches the `shopTitle` column. */
export const SHOP_TITLE_MAX_LENGTH = 40;

/**
 * Validates a shop title: trims, collapses whitespace runs and returns null for
 * an empty title (that clears it). Line breaks, non-strings, titles over 40
 * characters and prohibited language (the chat filter) are refused with a 400.
 */
export function normalizeShopTitle(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string' || /[\r\n]/.test(raw)) throw new BadRequestException('SHOP_TITLE_INVALID');
  const title = raw.trim().replace(/\s+/g, ' ');
  if (!title) return null;
  if ([...title].length > SHOP_TITLE_MAX_LENGTH) throw new BadRequestException('SHOP_TITLE_TOO_LONG');
  if (containsProhibitedLanguage(title)) throw new BadRequestException('PROHIBITED_SHOP_TITLE');
  return title;
}
