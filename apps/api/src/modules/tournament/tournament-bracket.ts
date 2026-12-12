export const TOURNAMENT_COLORS = ['yellow', 'green', 'white', 'black', 'purple', 'brown', 'blue', 'red'] as const;
export type TournamentTeam = typeof TOURNAMENT_COLORS[number] | 'idle-lords';

export function nextTournamentMatch(winners: TournamentTeam[], defendingChampion: boolean): [TournamentTeam, TournamentTeam] | null {
  const opening: Array<[TournamentTeam, TournamentTeam]> = [
    ['yellow', 'green'], ['white', 'black'], ['purple', 'brown'], ['blue', 'red'],
  ];
  const opponentsAt = (index: number): [TournamentTeam, TournamentTeam] | null => {
    if (index < 4) return opening[index];
    if (index === 4) return [winners[0], winners[1]];
    if (index === 5) return [winners[2], winners[3]];
    if (index === 6) return [winners[4], winners[5]];
    if (index === 7 && defendingChampion) return [winners[6], 'idle-lords'];
    return null;
  };
  winners.forEach((winner, index) => {
    if (!opponentsAt(index)?.includes(winner)) throw new Error('Invalid tournament match winner');
  });
  return opponentsAt(winners.length);
}
