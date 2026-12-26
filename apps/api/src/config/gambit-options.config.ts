/**
 * GAMBIT_TWO_CONDITIONS_ENABLED=true lets players put a second condition ("+ And") on a Gambit line.
 * Off by default. It only rules what can be saved: the engine always reads both conditions of a line that has them.
 */
export function gambitTwoConditionsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.GAMBIT_TWO_CONDITIONS_ENABLED === 'true';
}
