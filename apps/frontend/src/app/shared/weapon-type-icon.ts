/** Weapon types with their own line icon (assets/ui/weapon-types, same stroke as the other UI icons). */
const WEAPON_TYPE_ICONS = new Set(['sword', 'greatsword', 'dagger', 'bow', 'staff', 'rod', 'shield', 'rune', 'unarmed', 'others']);

/** Icon of a weapon type (Mastery category); an unknown type falls back to the generic weapon. */
export function weaponTypeIcon(type: string | null | undefined): string {
  return type && WEAPON_TYPE_ICONS.has(type) ? `/assets/ui/weapon-types/${type}.svg` : '/assets/ui/weapon.svg';
}
