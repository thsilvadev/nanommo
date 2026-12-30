/** What the Bestiary shows of each monster, from the player's kills and the catalogues. No screen here. */

/** The kill that unlocks the last page. The server stops counting there (BESTIARY_LAST_KILL). */
export const LAST_KILL = 5;
/** Kills each part of the page asks for. A monster only fought (0) shows its name, its level and what is told of it. */
export const UNLOCKS = { maps: 1, drops: 2, nature: 3, stats: 4, chances: 5 } as const;

export interface BestiaryRow { monsterId: string; kills: number }
export interface BestiaryDrop { itemId: string; name: string; percent: number }
export interface BestiaryPlace { mapId: string; name: string; percent: number }
export interface BestiaryMonster { id: string; name: string; level: number; kills: number; monster: any; places: BestiaryPlace[]; drops: BestiaryDrop[] }

/** A drop the server only turns into an item when it falls. */
export const RANDOM_CONSUMABLE = 'item_consumable_random_map_tier';

/** Lower case, without accents: "bestia" finds "Béstia". */
export const plain = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** The monsters this character has fought, weakest first. */
export function knownMonsters(rows: BestiaryRow[], monsters: any[], maps: any[], itemName: (id: string) => string, randomConsumable: string): BestiaryMonster[] {
  const kills = new Map(rows.map(row => [row.monsterId, Math.min(LAST_KILL, Number(row.kills))]));
  return monsters.filter(monster => kills.has(monster.id)).map(monster => ({
    id: monster.id, name: monster.name, level: Number(monster.level), kills: kills.get(monster.id)!, monster,
    places: maps.flatMap(map => (map.monsters ?? []).filter((m: any) => m.monsterId === monster.id && Number(m.presenceRate) > 0)
      .map((m: any) => ({ mapId: map.id, name: map.name, percent: Number(m.presenceRate) }))).sort((a, b) => b.percent - a.percent),
    drops: (monster.drops ?? []).map((drop: any) => ({ itemId: drop.itemId, name: drop.itemId === RANDOM_CONSUMABLE ? randomConsumable : itemName(drop.itemId), percent: Number(drop.chance) * 100 }))
      .sort((a: BestiaryDrop, b: BestiaryDrop) => b.percent - a.percent),
  })).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

/** How many monsters there are to find: those that live on some map, and any this character met that no longer does. */
export function countToFind(rows: BestiaryRow[], maps: any[]): number {
  const ids = new Set(rows.map(row => row.monsterId));
  for (const map of maps) for (const m of map.monsters ?? []) if (Number(m.presenceRate) > 0) ids.add(m.monsterId);
  return ids.size;
}

/** By the monster's name, or by an item it drops when its drops are already known. In alphabetical order. */
export function findMonsters(known: BestiaryMonster[], term: string): BestiaryMonster[] {
  const wanted = plain(term);
  if (!wanted) return known;
  return known.filter(m => plain(m.name).includes(wanted) || (m.kills >= UNLOCKS.drops && m.drops.some(drop => plain(drop.name).includes(wanted))))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Ids of the skills a monster uses: what it always has, then what its own Gambit casts. */
export function monsterSkillIds(monster: any): string[] {
  const ids = new Set<string>(Array.isArray(monster?.passiveSkills) ? monster.passiveSkills : []);
  for (const line of monster?.gambit ?? []) {
    const action = line?.action ?? {}, id = String(action.skillId ?? action.params?.skillId ?? '');
    if ((action.type === 'use_skill' || action.id === 'use_skill') && id) ids.add(id);
  }
  return [...ids];
}
