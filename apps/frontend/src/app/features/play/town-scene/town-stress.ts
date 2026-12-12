/**
 * Dev-only stress scene: `?townStress=<n>` adds `n` synthetic wanderers to the
 * town roster (seeded appearance, random gear from the item catalogue), to
 * measure the scene with a full town. Production builds never read the URL.
 */
import { APPEARANCE_TRAITS, Mulberry32, mulberry32Seed, type AppearanceCatalog, type CharacterAppearance, type TownRosterEntry, type VisibleEquipment } from '@nanommo/shared';
import { environment } from '../../../../environments/environment';

/** Upper bound of the stress feed (the server roster caps at 200). */
const MAX_STRESS = 500;
/** Slots the 3D model wears (gear-manifest), the only ones a stress entry fills. */
const VISIBLE_SLOTS = ['head', 'body', 'cape', 'shoes', 'mainHand', 'offHand'] as const;
type VisibleSlot = typeof VISIBLE_SLOTS[number];

export interface TownStressItem { id: string; slot: string; twoHanded?: boolean }

/** `n` from `?townStress=<n>`; always 0 in production builds (the URL is not read there). */
export function townStressCount(search?: string): number {
  if (environment.production) return 0;
  const raw = new URLSearchParams(search ?? globalThis.location?.search ?? '').get('townStress');
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_STRESS) : 0;
}

/**
 * `n` synthetic roster entries, the same for the same `n` (seeded per index):
 * appearance within the catalogue, a body height, and each visible slot worn
 * with a chance from the equipment of `items` (a two-handed main hand leaves
 * the off hand empty). They wander like idle players (no move, own seed).
 */
export function townStressEntries(n: number, now: number, catalog: AppearanceCatalog, items: TownStressItem[]): TownRosterEntry[] {
  const bySlot = new Map<VisibleSlot, TownStressItem[]>();
  for (const item of items) {
    if (!(VISIBLE_SLOTS as readonly string[]).includes(item.slot)) continue;
    const list = bySlot.get(item.slot as VisibleSlot) ?? [];
    list.push(item);
    bySlot.set(item.slot as VisibleSlot, list);
  }
  return Array.from({ length: n }, (_, i) => {
    const seed = mulberry32Seed(`town-stress:${i}`);
    const prng = new Mulberry32(seed);
    const pick = (count: number) => Math.min(count - 1, Math.floor(prng.next() * count));
    const sex = prng.next() < 0.5 ? 'female' : 'male';
    const appearance = { v: 1 } as CharacterAppearance;
    for (const trait of APPEARANCE_TRAITS) appearance[trait] = pick(Math.max(1, catalog[sex][trait]?.length ?? 1));
    const equipment: VisibleEquipment = {};
    let twoHanded = false;
    for (const slot of VISIBLE_SLOTS) {
      const list = bySlot.get(slot);
      if (!list?.length || prng.next() < 0.3 || (slot === 'offHand' && twoHanded)) continue;
      const item = list[pick(list.length)];
      equipment[slot] = item.id;
      if (slot === 'mainHand') twoHanded = !!item.twoHanded;
    }
    return {
      characterId: `town-stress-${i}`, name: `Stress ${i + 1}`, level: 1 + pick(60), appearance, sex,
      heightCm: sex === 'female' ? 155 + pick(20) : 165 + pick(25), seed, online: true, sleeping: null, wakeFrom: null,
      move: null, emote: null, lastSeenAt: new Date(now).toISOString(), equipment,
    };
  });
}

/** The stress entries for `?townStress=<n>` (dev only), or [] when off. Reads the item catalogue. */
export async function loadTownStress(now: number, catalog: AppearanceCatalog, itemsUrl = '/data/items.json'): Promise<TownRosterEntry[]> {
  const n = townStressCount();
  if (!n) return [];
  const items = await fetch(itemsUrl).then((r) => r.json()).then((d: { equipment?: TownStressItem[] }) => d.equipment ?? []).catch(() => []);
  return townStressEntries(n, now, catalog, items);
}
