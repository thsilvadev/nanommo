/**
 * The tournament is watched with a delay: the API only reveals what has already happened, in
 * polls, and the arena launches projectiles before their hit. The delay covers a poll (850 ms),
 * the slowest flight (600 ms, vfx/vfx-recipes.ts) and the network.
 */
export const TOURNAMENT_DELAY_MS = 1800;
/** Time for the last fighter to fall before the result shows. */
export const TOURNAMENT_TAIL_MS = 1200;
/** Corrections of the server clock smaller than this are network noise, and would make the fight hop. */
const CLOCK_NOISE_MS = 250;

/** When the scene of this match (its state while `playing`) is over, in server time. */
export const sceneEndsAtMs = (playing: { deadline: string }): number => Date.parse(playing.deadline) + TOURNAMENT_DELAY_MS + TOURNAMENT_TAIL_MS;

export function steadyOffset(current: number | null, measured: number): number {
  return current !== null && Math.abs(measured - current) < CLOCK_NOISE_MS ? current : measured;
}

/**
 * What to show for a fresh server state: while the scene of a match is still running, its result
 * (winner, payout, bracket, new balance) waits. `shown`: the state on screen.
 */
export function withoutSpoilers(next: any, shown: any, serverNowMs: number): any {
  const playing = shown?.match;
  if (playing?.phase !== 'playing' || next.match?.id !== playing.id || next.match.phase === 'playing') return next;
  if (next.match.phase !== 'result' || serverNowMs >= sceneEndsAtMs(playing)) return next;
  return { ...next, match: { ...playing, bets: next.match.bets }, bracket: shown.bracket, balance: shown.balance, balanceVersion: shown.balanceVersion };
}
