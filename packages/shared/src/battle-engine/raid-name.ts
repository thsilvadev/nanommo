/**
 * What to call the second monster of a raid: numbered when it has the name of the one it joins, so the two can be told
 * apart. Presentation only; frozen logs keep the plain name.
 */
export function raiderName(raider: string, main: string | null | undefined): string {
  return raider === main ? `${raider} 2` : raider;
}
