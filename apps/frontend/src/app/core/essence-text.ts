import type { EssenceDefinition } from '@nanommo/shared';
import { skillTooltipModel } from './skill-tooltip';

const STATS: Record<string, [string, string]> = {
  atk: ['ATK', 'de ATK'], def: ['DEF', 'de DEF'], evasion: ['Evasion', 'de evasão'],
  attackSpeed: ['Attack Speed', 'de velocidade de ataque'], moveSpeed: ['Move Speed', 'de velocidade'],
};
const DAMAGE: Record<string, [string, string]> = {
  melee: ['melee damage', 'de dano corpo a corpo'], ranged: ['ranged damage', 'de dano à distância'],
  magic: ['magic damage', 'de dano mágico'], fire: ['Fire damage', 'de dano de Fogo'],
};
const FLAGS: Record<string, [string, string]> = {
  rooted: ["You can't be pushed or pulled", 'Ninguém consegue empurrar nem puxar você'],
  halfSlow: ['Slows take only half as much speed', 'Lentidão tira só metade da velocidade'],
  revealAdjacent: ['Reveals invisible foes right next to you', 'Revela inimigos invisíveis colados em você'],
  rangePlusOne: ['Ranged attacks and skills reach 1 more tile', 'Ataques e skills à distância alcançam 1 célula a mais'],
};
const SLOTS: Record<string, [string, string]> = {
  weapon: ['Weapon', 'Arma'], shield: ['Shield', 'Escudo'], rune: ['Rune', 'Runa'], head: ['Headgear', 'Elmo'], body: ['Body armor', 'Armadura'], shoes: ['Shoes', 'Botas'],
};
const signed = (value: number) => (value > 0 ? '+' : '') + value;

/** The kind of gear it goes in. */
export function essencePlace(essence: EssenceDefinition, pt: boolean): string { return SLOTS[essence.slot][pt ? 1 : 0]; }

/** What an essence does besides a skill, one effect each. `good`: whether it helps, when it can go either way. */
export function essenceEffects(essence: EssenceDefinition, pt: boolean): Array<{ text: string; good?: boolean }> {
  const word = (table: Record<string, [string, string]>, key: string) => table[key][pt ? 1 : 0];
  return [
    ...Object.entries(essence.stats ?? {}).map(([stat, value]) => ({ text: `${signed(value)} ${word(STATS, stat)}`, good: value > 0 })),
    ...Object.entries(essence.damageTaken ?? {}).map(([kind, factor]) => {
      const percent = signed(Math.round((factor - 1) * 100));
      return { text: `${percent}% ${word(DAMAGE, kind)} ${pt ? 'recebido' : 'taken'}`, good: factor < 1 };
    }),
    ...(essence.flags ?? []).map(flag => ({ text: word(FLAGS, flag) })),
  ];
}

/** What an essence does, in one line. */
export function essenceEffect(essence: EssenceDefinition | undefined, skill: (id: string) => any, pt: boolean): string {
  if (!essence) return '';
  const parts = essenceEffects(essence, pt).map(effect => effect.text);
  if (essence.skill) parts.push(`${skill(essence.skill.id)?.name ?? essence.skill.id} ${pt ? 'Nv.' : 'Lv.'} ${essence.skill.level}`);
  return parts.join(' · ');
}

export interface SkillNumber { label: string; value: string; icon?: string }
/** Only one level of a skill: what it does and its numbers there. A row with a single value is the same at every level. */
export function skillAtLevel(definition: any, level: number, pt: boolean): { description: string; numbers: SkillNumber[] } {
  const model = skillTooltipModel(definition, pt);
  return {
    description: [model.description, model.note].filter(Boolean).join(' '),
    numbers: [...model.effects, ...model.metrics].map((row) => ({ label: row.label, value: `${row.values[level - 1] ?? row.values[0]}${row.unit ?? ''}`, ...(row.icon ? { icon: row.icon } : {}) })),
  };
}
