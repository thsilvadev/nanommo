/**
 * An aura on its caster that weakens its foes (Madness: `foesMdefPenalty`, points of MDEF). It is read from the casters
 * every time and never written on the foes, so it starts, ends and is dispelled in one place. The screens read it here too.
 */
export interface FoeAuraCaster { hp: number; statusEffects?: any[] }

/** The one that counts among those standing on the other side: the most points, the first of a tie. */
export function strongestFoeAura<T extends FoeAuraCaster>(casters: readonly T[], tick: number): { caster: T; status: any } | null {
  let best: { caster: T; status: any } | null = null;
  for (const caster of casters) if (caster.hp > 0) for (const status of caster.statusEffects ?? [])
    if (Number(status.foesMdefPenalty ?? 0) > Number(best?.status.foesMdefPenalty ?? 0) && Number(status.expiresAtTick ?? Infinity) > tick) best = { caster, status };
  return best;
}
