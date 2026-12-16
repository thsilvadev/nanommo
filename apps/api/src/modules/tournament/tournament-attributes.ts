import { Mulberry32 } from '@nanommo/shared';

const ATTRIBUTES = ['str', 'agi', 'dex', 'vit', 'int', 'luk'] as const;
type Attribute = typeof ATTRIBUTES[number];
export type TournamentAttributes = Record<Attribute, number>;

/** The guaranteed part of the pool: equipment bonuses, cut proportionally (largest remainder) when they pass 490. */
export function reservedAttributePoints(bonuses: Partial<TournamentAttributes>): TournamentAttributes {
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
  return Object.fromEntries(ATTRIBUTES.map((key, index) => [key, points[index]])) as TournamentAttributes;
}

/** Distribute 490 points after reserving equipment bonuses, without exceeding the pool; the rest is split uniformly. */
export function tournamentAttributes(bonuses: Partial<TournamentAttributes>, seed: string): TournamentAttributes {
  const reserved = reservedAttributePoints(bonuses);
  const points = ATTRIBUTES.map(key => reserved[key]);
  const remaining = 490 - points.reduce((sum, value) => sum + value, 0);
  const rng = new Mulberry32(seed);
  // Stars and bars: choose 5 distinct bar positions among remaining + 5 slots, so every way of splitting the free
  // points over the six attributes is equally likely (a lopsided 300/40/... build is as likely as an even one).
  const slots = remaining + ATTRIBUTES.length - 1;
  const bars = new Set<number>();
  while (bars.size < ATTRIBUTES.length - 1) bars.add(rng.nextInt(0, slots));
  const cuts = [-1, ...[...bars].sort((a, b) => a - b), slots];
  for (let index = 0; index < ATTRIBUTES.length; index++) points[index] += cuts[index + 1] - cuts[index] - 1;
  return Object.fromEntries(ATTRIBUTES.map((key, index) => [key, points[index] + 5])) as TournamentAttributes;
}
