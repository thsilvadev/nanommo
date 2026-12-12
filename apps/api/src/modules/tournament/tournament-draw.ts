import { Mulberry32 } from '@nanommo/shared';

export interface TournamentCandidate { id: string; online: boolean }
export interface TournamentBot { id: string }
export interface DrawnCompetitor { id: string; kind: 'player' | 'bot' }

/** Draw without replacement. Presence changes weights, never eligibility. */
export function drawTournament(players: TournamentCandidate[], bots: TournamentBot[], championIds: string[], seed: string, slots = 40): DrawnCompetitor[] {
  if (!Number.isInteger(slots) || slots < 1) throw new Error('Invalid tournament slot count');
  const excluded = new Set(championIds);
  const seen = new Set<string>();
  const candidates = players.filter(player => {
    if (excluded.has(player.id) || seen.has(player.id)) return false;
    seen.add(player.id);
    return true;
  }).sort((a, b) => a.id.localeCompare(b.id));
  const availableBots = bots.filter(bot => {
    if (excluded.has(bot.id) || seen.has(bot.id)) return false;
    seen.add(bot.id);
    return true;
  }).sort((a, b) => a.id.localeCompare(b.id));
  if (candidates.length + availableBots.length < slots) throw new Error('Not enough eligible players and bots');
  const rng = new Mulberry32(seed);
  const result: DrawnCompetitor[] = [];
  while (result.length < slots && candidates.length) {
    const total = candidates.reduce((sum, candidate) => sum + (candidate.online ? 3 : 2), 0);
    let ticket = rng.nextInt(0, total);
    let index = 0;
    while (index < candidates.length - 1 && ticket >= (candidates[index].online ? 3 : 2)) {
      ticket -= candidates[index].online ? 3 : 2;
      index++;
    }
    result.push({ id: candidates.splice(index, 1)[0].id, kind: 'player' });
  }
  while (result.length < slots) {
    const index = rng.nextInt(0, availableBots.length);
    result.push({ id: availableBots.splice(index, 1)[0].id, kind: 'bot' });
  }
  // Randomize placement, independently of player-first selection priority.
  for (let i = result.length - 1; i > 0; i--) {
    const j = rng.nextInt(0, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
