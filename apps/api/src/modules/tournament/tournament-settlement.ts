export type TournamentSide = 'a' | 'b';
export interface TournamentBet { id: string; team: TournamentSide; amount: number }
export interface TournamentSettlement { rake: number; payouts: Array<{ betId: string; amount: number }> }

/** Pure pari-mutuel calculation; balances are applied separately in a transaction. */
export function settlePool(bets: TournamentBet[], winner: TournamentSide, rakeBps: number): TournamentSettlement {
  if (!['a', 'b'].includes(winner) || !Number.isInteger(rakeBps) || rakeBps < 0 || rakeBps > 10000) throw new Error('Invalid settlement parameters');
  const ids = new Set<string>();
  for (const bet of bets) {
    if (!bet.id || ids.has(bet.id) || !['a', 'b'].includes(bet.team) || !Number.isSafeInteger(bet.amount) || bet.amount <= 0) throw new Error('Invalid bet');
    ids.add(bet.id);
  }
  const total = bets.reduce((sum, bet) => sum + BigInt(bet.amount), 0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Pool exceeds safe integer');
  const winning = bets.filter(bet => bet.team === winner);
  const losing = bets.filter(bet => bet.team !== winner);
  if (!winning.length || !losing.length) return { rake: 0, payouts: bets.map(bet => ({ betId: bet.id, amount: bet.amount })) };
  const rake = total * BigInt(rakeBps) / 10000n;
  const distributable = total - rake;
  const winningTotal = winning.reduce((sum, bet) => sum + BigInt(bet.amount), 0n);
  const shares = winning.map(bet => ({ id: bet.id, amount: distributable * BigInt(bet.amount) / winningTotal, remainder: distributable * BigInt(bet.amount) % winningTotal }));
  let remainder = distributable - shares.reduce((sum, share) => sum + share.amount, 0n);
  const ordered = [...shares].sort((a, b) => a.remainder === b.remainder ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.remainder > b.remainder ? -1 : 1);
  for (const share of ordered) { if (remainder === 0n) break; share.amount++; remainder--; }
  const amounts = new Map(shares.map(share => [share.id, Number(share.amount)]));
  return { rake: Number(rake), payouts: bets.map(bet => ({ betId: bet.id, amount: amounts.get(bet.id) ?? 0 })) };
}
