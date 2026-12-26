/** What drinking or eating an item sounds like, in a fight, from the backpack and in the tournament. It must import nothing. */
export type ConsumableSound = 'eat' | 'potion_drink' | 'use_tonic' | 'use_fairy_in_a_bottle';

/** Tonics whose id does not start with `tonic_` or `super_tonic_`. */
const TONICS = new Set(['antidote', 'deadly_poison']);

export function consumableSound(itemId: string): ConsumableSound | null {
  if (itemId.startsWith('food_')) return 'eat';
  if (itemId === 'fairy_in_a_bottle') return 'use_fairy_in_a_bottle';
  if (/^(super_)?tonic_/.test(itemId) || TONICS.has(itemId)) return 'use_tonic';
  if (itemId.startsWith('pot_') || itemId.includes('potion') || itemId.includes('elixir')) return 'potion_drink';
  return null;
}
