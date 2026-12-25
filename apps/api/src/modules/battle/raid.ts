import { calculateFleeChancePercent, fleeChance, Mulberry32 } from '@nanommo/shared';

export interface DodgeRoll { monsterId: string; chance: number; roll: number }

/**
 * Pre-combat dodge while gathering or traveling, against the main monster and the raider (if any) that came with
 * it: every aggressive one must be slipped past. Passive monsters never start a fight by themselves.
 */
export function rollPreCombatDodge(foes: any[], moveSpeed: number, luk: number, seed: string): {
  avoided: boolean; aggressive: boolean; rolls: DodgeRoll[];
  /** Monster the System feed talks about: the first aggressive one, or the main monster. */
  noticed: any;
} {
  const rolls: DodgeRoll[] = [];
  let avoided = true;
  foes.forEach((foe, index) => {
    if (foe?.isAggressive !== true) return;
    const chance = calculateFleeChancePercent(moveSpeed, Number(foe.moveSpd ?? 0), luk);
    const roll = new Mulberry32(index === 0 ? seed : `${seed}:raid`).nextPercent();
    rolls.push({ monsterId: String(foe.id), chance, roll });
    if (roll >= chance) avoided = false;
  });
  return { avoided, aggressive: rolls.length > 0, rolls, noticed: foes.find((foe) => foe?.isAggressive === true) ?? foes[0] };
}

/** One roll per living monster aiming at the character; a single lost roll fails the escape. Held by roots (`rooted`), every chance is 0. */
export function rollBattleFlee(foes: Array<{ moveSpeed: number }>, moveSpeed: number, luk: number, seed: string, rooted = false): {
  escaped: boolean; /** Combined chance of beating every roll. */ chance: number; rolls: number[];
} {
  const chances = foes.map((foe) => fleeChance({ moveSpeed, luk, rooted }, foe.moveSpeed));
  const rolls = foes.map((_foe, index) => new Mulberry32(index === 0 ? seed : `${seed}:foe-${index}`).nextPercent());
  return {
    escaped: chances.every((chance, index) => rolls[index] < chance),
    chance: chances.length === 1 ? chances[0] : Math.round(chances.reduce((total, chance) => total * chance / 100, 100) * 100) / 100,
    rolls,
  };
}
