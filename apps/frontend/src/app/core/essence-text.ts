import type { EssenceDefinition } from '@nanommo/shared';
import type { CraftTooltipLine } from './craft-item-tooltip';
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

/** What an essence does, in one line. */
export function essenceEffect(essence: EssenceDefinition | undefined, skill: (id: string) => any, pt: boolean): string {
  if (!essence) return '';
  const word = (table: Record<string, [string, string]>, key: string) => table[key][pt ? 1 : 0], parts: string[] = [];
  for (const [stat, value] of Object.entries(essence.stats ?? {})) parts.push(`${signed(value)} ${word(STATS, stat)}`);
  for (const [kind, factor] of Object.entries(essence.damageTaken ?? {})) {
    const percent = signed(Math.round((factor - 1) * 100));
    parts.push(pt ? `${percent}% ${word(DAMAGE, kind)} recebido` : `${percent}% ${word(DAMAGE, kind)} taken`);
  }
  for (const flag of essence.flags ?? []) parts.push(word(FLAGS, flag));
  if (essence.skill) {
    const definition = skill(essence.skill.id);
    parts.push(`${definition?.name ?? essence.skill.id}, ${pt ? 'nível' : 'level'} ${essence.skill.level} / ${definition?.maxRank ?? essence.skill.level}`);
  }
  return parts.join(' · ');
}

/** Only one level of a skill: what it does and its numbers there. A row with a single value is the same at every level. */
export function skillAtLevel(definition: any, level: number, pt: boolean): { description: string; numbers: Array<{ label: string; value: string }> } {
  const model = skillTooltipModel(definition, pt);
  return {
    description: [model.description, model.note].filter(Boolean).join(' '),
    numbers: [...model.effects, ...model.metrics].map((row) => ({ label: row.label, value: `${row.values[level - 1] ?? row.values[0]}${row.unit ?? ''}` })),
  };
}

/** The essence's own tooltip: where it goes, what it does and, when that is a skill, the skill. */
export function essenceLines(item: any, skill: (id: string) => any, pt: boolean): CraftTooltipLine[] {
  const essence: EssenceDefinition | undefined = item?.essence;
  if (!essence) return [];
  const lines: CraftTooltipLine[] = [
    { label: pt ? 'Serve em' : 'Goes in', value: SLOTS[essence.slot][pt ? 1 : 0] + (pt ? ', T2 ou superior' : ', T2 or higher') },
    { label: pt ? 'Efeito' : 'Effect', value: essenceEffect(essence, skill, pt) },
  ];
  const definition = essence.skill && skill(essence.skill.id);
  if (definition) {
    const { description, numbers } = skillAtLevel(definition, essence.skill!.level, pt);
    lines.push({ label: definition.name, value: description }, { label: '', value: numbers.map((row) => `${row.label}: ${row.value}`).join(' · ') });
  }
  return lines;
}
