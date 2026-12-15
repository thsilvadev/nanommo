export type TournamentSide = 'a' | 'b';
export interface TournamentBet { id: string; team: TournamentSide; amount: number }
export interface TournamentSettlement {
  rake: number;
  payouts: Array<{ betId: string; amount: number }>;
  /** Sides the house covered (no player bet there). */
  houseSides: TournamentSide[];
  /** Soul Tokens the house paid to winners (created), and player stakes it took (destroyed). */
  houseLoss: number;
  houseGain: number;
}

/**
 * The house stakes this many Soul Tokens on every side no player bet on, so a lone bettor has someone to beat.
 * Only a bet of at least this much on the winning side shares the house stake. 0 turns the house off.
 */
export const HOUSE_BET_ST = 20;

/** Pure pari-mutuel calculation; balances are applied separately in a transaction. */
export function settlePool(bets: TournamentBet[], winner: TournamentSide, rakeBps: number, houseBet = HOUSE_BET_ST): TournamentSettlement {
  if (!['a', 'b'].includes(winner) || !Number.isInteger(rakeBps) || rakeBps < 0 || rakeBps > 10000) throw new Error('Invalid settlement parameters');
  const ids = new Set<string>();
  for (const bet of bets) {
    if (!bet.id || ids.has(bet.id) || !['a', 'b'].includes(bet.team) || !Number.isSafeInteger(bet.amount) || bet.amount <= 0) throw new Error('Invalid bet');
    ids.add(bet.id);
  }
  const total = bets.reduce((sum, bet) => sum + BigInt(bet.amount), 0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Pool exceeds safe integer');
  if (!Number.isSafeInteger(houseBet) || houseBet < 0) throw new Error('Invalid house bet');
  const winning = bets.filter(bet => bet.team === winner);
  const losing = bets.filter(bet => bet.team !== winner);
  const refund = (houseSides: TournamentSide[] = []) => ({ rake: 0, payouts: bets.map(bet => ({ betId: bet.id, amount: bet.amount })), houseSides, houseLoss: 0, houseGain: 0 });
  if (!bets.length) return refund(houseBet ? ['a', 'b'] : []);
  if (!winning.length || !losing.length) {
    if (!houseBet) return refund();
    const houseSides: TournamentSide[] = [winning.length ? (winner === 'a' ? 'b' : 'a') : winner];
    if (!winning.length) {
      // The house won: the player stakes are gone.
      return { rake: 0, payouts: bets.map(bet => ({ betId: bet.id, amount: 0 })), houseSides, houseLoss: 0, houseGain: Number(total) };
    }
    // The house lost: its stake goes to the winners who bet at least as much, by stake, at least 1 each.
    const eligible = winning.filter(bet => bet.amount >= houseBet);
    const eligibleTotal = eligible.reduce((sum, bet) => sum + BigInt(bet.amount), 0n);
    const stake = BigInt(houseBet);
    const parts = eligible.map(bet => ({ id: bet.id, amount: stake * BigInt(bet.amount) / eligibleTotal, remainder: stake * BigInt(bet.amount) % eligibleTotal }));
    for (const part of parts) if (part.amount < 1n) part.amount = 1n;
    let left = stake - parts.reduce((sum, part) => sum + part.amount, 0n);
    for (const part of [...parts].sort((a, b) => a.remainder === b.remainder ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.remainder > b.remainder ? -1 : 1)) {
      if (left <= 0n) break;
      part.amount++; left--;
    }
    const extra = new Map(parts.map(part => [part.id, Number(part.amount)]));
    const houseLoss = parts.reduce((sum, part) => sum + Number(part.amount), 0);
    return { rake: 0, payouts: bets.map(bet => ({ betId: bet.id, amount: bet.amount + (extra.get(bet.id) ?? 0) })), houseSides, houseLoss, houseGain: 0 };
  }
  const rake = total * BigInt(rakeBps) / 10000n;
  const distributable = total - rake;
  const winningTotal = winning.reduce((sum, bet) => sum + BigInt(bet.amount), 0n);
  const shares = winning.map(bet => ({ id: bet.id, amount: distributable * BigInt(bet.amount) / winningTotal, remainder: distributable * BigInt(bet.amount) % winningTotal }));
  let remainder = distributable - shares.reduce((sum, share) => sum + share.amount, 0n);
  const ordered = [...shares].sort((a, b) => a.remainder === b.remainder ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.remainder > b.remainder ? -1 : 1);
  for (const share of ordered) { if (remainder === 0n) break; share.amount++; remainder--; }
  const amounts = new Map(shares.map(share => [share.id, Number(share.amount)]));
  return { rake: Number(rake), payouts: bets.map(bet => ({ betId: bet.id, amount: amounts.get(bet.id) ?? 0 })), houseSides: [], houseLoss: 0, houseGain: 0 };
}

export interface TournamentBettor { name: string | null; amount: number; house?: true }
/** The wager window's per-team lists: biggest stake first (ties by name), the house stake last. */
export function groupBettors(rows: Array<{ name: string | null; side: TournamentSide; amount: number | string }>,
  houseSides: TournamentSide[], houseStake: number): Record<TournamentSide, TournamentBettor[]> {
  const grouped: Record<TournamentSide, TournamentBettor[]> = { a: [], b: [] };
  for (const row of rows) grouped[row.side]?.push({ name: row.name ?? null, amount: Number(row.amount) });
  for (const side of ['a', 'b'] as TournamentSide[]) {
    grouped[side].sort((x, y) => y.amount - x.amount || (x.name ?? '').localeCompare(y.name ?? ''));
    if (houseSides.includes(side)) grouped[side].push({ name: null, amount: houseStake, house: true });
  }
  return grouped;
}
