/** What drinking or eating an item sounds like, in a fight, from the backpack and in the tournament. It must import nothing. */
export type ConsumableSound = 'eat' | 'potion_drink' | 'use_tonic' | 'super_tonic' | 'use_fairy_in_a_bottle';


export function consumableSound(itemId: string): ConsumableSound | null {
  if (itemId.startsWith('food_')) return 'eat';
  if (itemId === 'fairy_in_a_bottle') return 'use_fairy_in_a_bottle';
  if (itemId.startsWith('super_tonic_') || itemId === 'deadly_poison') return 'super_tonic';
  if (itemId.startsWith('tonic_') || itemId === 'antidote') return 'use_tonic';
  if (itemId.startsWith('pot_') || itemId.includes('potion') || itemId.includes('elixir')) return 'potion_drink';
  return null;
}
