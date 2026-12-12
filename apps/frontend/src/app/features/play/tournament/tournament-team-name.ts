export function tournamentTeamName(team: string, defendingStreak = 1): string {
  if (team === 'idle-lords') return `Idle Lords (${defendingStreak}x)`;
  return team.charAt(0).toUpperCase() + team.slice(1) + " Team";
}
