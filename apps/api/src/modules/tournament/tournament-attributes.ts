import { Mulberry32 } from '@nanommo/shared';

const ATTRIBUTES = ['str', 'agi', 'dex', 'vit', 'int', 'luk'] as const;
type Attribute = typeof ATTRIBUTES[number];
export type TournamentAttributes = Record<Attribute, number>;

/** Distribute 490 points after reserving equipment bonuses, without exceeding the pool. */
export function tournamentAttributes(bonuses: Partial<TournamentAttributes>, seed: string): TournamentAttributes {
  const values = ATTRIBUTES.map(key => {
    const value = bonuses[key] ?? 0;
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid ${key} bonus`);
    return BigInt(value);
  });
  const total = values.reduce((sum, value) => sum + value, 0n);
  const points = values.map(value => total > 490n ? Number(value * 490n / total) : Number(value));
  if (total > 490n) {
    let remaining = 490 - points.reduce((sum, value) => sum + value, 0);
    const order = values.map((value, index) => ({index, remainder: value * 490n % total})).sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
    for (const entry of order) { if (!remaining) break; points[entry.index]++; remaining--; }
  }
  let remaining = 490 - points.reduce((sum, value) => sum + value, 0);
  const rng = new Mulberry32(seed);
  while (remaining-- > 0) points[rng.nextInt(0, ATTRIBUTES.length)]++;
  return Object.fromEntries(ATTRIBUTES.map((key, index) => [key, points[index] + 5])) as TournamentAttributes;
}
