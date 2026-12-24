import type { CatalogService } from '../core/catalog.service';
import type { LocaleService } from '../core/locale.service';

/**
 * "{monster} of {owner}": the name of a necromancer's servant, by its id in the fight. No list of fighters has it, its
 * `servant_join` says what it is and whose. Null for anyone else.
 */
export function servantLabel(events: readonly any[] | undefined, id: string | undefined, owner: (id: string) => string, catalog: CatalogService, locale: LocaleService): string | null {
  const join = id?.startsWith('servant:') ? events?.find((e) => e.action === 'servant_join' && e.actorId === id) : undefined;
  if (!join) return null;
  const { monsterId, name }: any = { ...join, ...join.payload };
  return servantName(locale.localized(catalog.monster(monsterId), 'name', name), owner(join.targetIds?.[0]), locale);
}
export function servantName(monster: string, owner: string, locale: LocaleService): string {
  return locale.t('{monster} of {owner}').replace(/\{(monster|owner)\}/g, (_, key) => (key === 'monster' ? monster : owner));
}
