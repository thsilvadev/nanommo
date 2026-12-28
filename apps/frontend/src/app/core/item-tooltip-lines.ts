import { unmetEquipmentRequirement } from '@nanommo/shared';
import type { EssenceDefinition } from '@nanommo/shared';
import { essenceEffects, essencePlace } from './essence-text';

/**
 * One fact about an item. `label` + `value` read on their own (Market and mail join them in a sentence);
 * the flags say where the item's card (`ItemTooltipComponent`) puts them.
 */
export interface ItemLine {
  label: string; value: string;
  /** Under the name: type, tier, requirements. `short` is what the card writes there. */
  meta?: boolean; short?: string; requirement?: boolean;
  /** A whole sentence of its own. */
  note?: boolean; warning?: boolean;
  good?: boolean; bad?: boolean;
  /** The essence in one of the gear's sockets, and its name; or a socket still free. */
  essenceId?: string; essenceName?: string; freeSocket?: boolean;
  /** The skill an essence gives; the card draws its own block for it. */
  skillId?: string;
  originalValue?: string; rolledAttribute?: boolean; rolledStat?: boolean;
  comparison?: boolean; comparisonHeader?: boolean; comparisonPositive?: boolean; comparisonNegative?: boolean;
}
export interface Wearer { level: number; str: number }
export interface ItemLinesContext {
  portuguese?: boolean;
  /** Marks the requirements this character does not meet. */
  wearer?: Wearer;
  /** Shown before it exists: says what crafting it may add and what fits the other hand. */
  crafting?: boolean;
  /** A text only for what the numbers below cannot say. */
  note?: string;
  stats?: ItemLine[];
  /** Professions whose recipes ask for it. */
  professions?: string[];
  skill?: (id: string) => any;
  statusName?: (id: string) => string;
}

/** Level and STR asked by gear (to wear it) or level asked by a potion (to drink it). Without a wearer nothing is marked. */
export function requirementLines(item: any, context: Pick<ItemLinesContext, 'portuguese' | 'wearer'> = {}): ItemLine[] {
  const lines: ItemLine[] = [], pt = context.portuguese;
  if (item?.type !== 'equipment' && item?.type !== 'consumable') return lines;
  const add = (label: string, short: string, need: { levelReq?: number; strReq?: number }) => {
    const value = need.levelReq ?? need.strReq;
    if (value == null) return;
    const unmet = context.wearer && unmetEquipmentRequirement(need, context.wearer);
    lines.push({ label, value: String(value), short: `${short} ${value}`, meta: true, requirement: true, ...(unmet ? { warning: true } : {}) });
  };
  add(pt ? 'Nível necessário' : 'Required level', pt ? 'Nível' : 'Level', { levelReq: item.levelReq });
  if (item.type === 'equipment') add(pt ? 'FOR necessária' : 'Required STR', pt ? 'FOR' : 'STR', { strReq: item.strReq });
  return lines;
}

/** Deliberate player-facing fields only. Never serialize arbitrary catalogue metadata. */
export function itemLines(item: any, context: ItemLinesContext = {}): ItemLine[] {
  if (!item) return [];
  const t = (en: string, pt: string) => context.portuguese ? pt : en;
  const lines: ItemLine[] = [];
  const row = (label: string, value: string) => { if (value) lines.push({ label, value }); };
  const sentence = (value: string) => { if (value) lines.push({ label: '', value, note: true }); };
  const meta = (label: string, value: string, short = value) => lines.push({ label, value, short, meta: true });
  const names: Record<string, string> = {
    sword: t('Sword', 'Espada'), greatsword: t('Greatsword', 'Espada de duas mãos'), dagger: t('Dagger', 'Adaga'), bow: t('Bow', 'Arco'), staff: t('Staff', 'Cajado'), rod: t('Rod', 'Bastão'),
    shield: t('Shield', 'Escudo'), rune: t('Rune', 'Runa'), head: t('Headgear', 'Elmo'), cape: t('Cape', 'Capa'), body: t('Body armor', 'Armadura'),
    feet: t('Footwear', 'Botas'), shoes: t('Footwear', 'Botas'), accessory: t('Accessory', 'Acessório'),
  };
  const effect = item.effect ?? {}, type = t('Type', 'Tipo');

  if (item.type === 'equipment') {
    meta(type, names[item.weaponType] ?? names[item.slot] ?? t('Equipment', 'Equipamento'));
    if (item.twoHanded && item.weaponType !== 'greatsword') meta(t('Handling', 'Empunhadura'), t('Two hands', 'Duas mãos'));
    if (item.tier != null) meta('Tier', String(item.tier), 'T' + item.tier);
    lines.push(...requirementLines(item, context));
    sentence(context.note ?? '');
    lines.push(...context.stats ?? []);
    if (context.crafting) {
      const roll = item.randomRollOnCraft, attributes: Record<string, string> = { STR: t('STR', 'FOR'), AGI: 'AGI', DEX: t('DEX', 'DES'), VIT: 'VIT', INT: 'INT', LUK: t('LUK', 'SOR') };
      const pool = (roll?.enabled ? roll.attributesPool ?? [] : []).map((id: string) => attributes[id]).filter(Boolean);
      if (pool.length) row(t('Crafted bonus', 'Bônus de fabricação'), t(`+${roll.min} to +${roll.max} in one of ${pool.join(', ')}`, `+${roll.min} a +${roll.max} em ${pool.slice(0, -1).join(', ')}${pool.length > 1 ? ' ou ' : ''}${pool.at(-1)}`));
      row(t('Other hand', 'Outra mão'), (item.allowedOffHandTypes ?? []).map((id: string) => names[id]).filter(Boolean).join(', '));
    }
    return lines;
  }

  if (item.type === 'essence') {
    const essence: EssenceDefinition | undefined = item.essence;
    meta(type, t('Essence', 'Essência'));
    if (!essence) return lines;
    const place = essencePlace(essence, !!context.portuguese);
    meta(t('Goes in', 'Serve em'), place + t(', T2 or higher', ', T2 ou superior'), place + ' T2+');
    for (const { text, good } of essenceEffects(essence, !!context.portuguese)) lines.push({ label: '', value: text, ...(good === undefined ? {} : good ? { good } : { bad: true }) });
    const skill = essence.skill && context.skill?.(essence.skill.id);
    if (skill) lines.push({ label: skill.name, value: `${t('Lv.', 'Nv.')} ${essence.skill!.level}`, skillId: skill.id });
    return lines;
  }

  // An explicit category wins; the effect type only decides for items without one.
  const category = item.alchemyCategory ?? (['revive_full_cleanse', 'revive_ally'].includes(effect.type) ? 'super_tonics'
    : ['heal_hp', 'heal_sp', 'heal_hp_sp', 'cure_status'].includes(effect.type) ? 'potions' : effect.type === 'apply_status' ? 'tonics' : undefined);
  const [kind, others] = ({
    super_tonics: [t('Super Tonic', 'Super Tônico'), t('all Super Tonics', 'todos os Super Tônicos')],
    potions: [t('Potion', 'Poção'), t('all Potions', 'todas as Poções')],
    tonics: [t('Tonic', 'Tônico'), t('all Tonics', 'todos os Tônicos')],
  } as Record<string, [string, string]>)[category] ?? [];
  const rarity = ({ common: t('common', 'comum'), rare: t('rare', 'rara') } as Record<string, string>)[item.rarity];
  meta(type, item.type === 'food' ? t('Food', 'Comida') : kind ?? (item.type === 'monster_part' ? t('Monster part', 'Parte de monstro') + (rarity ? ': ' + rarity : '') : t('Material', 'Material')));
  lines.push(...requirementLines(item, context));
  sentence(context.note ?? '');

  const seconds = Number(effect.durationSeconds ?? 0), minutes = seconds / 60;
  const span = seconds >= 60 && Number.isInteger(minutes) ? t(`${minutes} minute${minutes === 1 ? '' : 's'}`, `${minutes} minuto${minutes === 1 ? '' : 's'}`) : t(`${seconds} seconds`, `${seconds} segundos`);
  const known: Record<string, string> = { poison: t('Poison', 'Veneno'), bleed: 'Bleed', freeze: 'Freeze', stun: 'Stun' };
  const status = known[effect.status] ?? (context.statusName?.(effect.status) || t('the harmful effect', 'o efeito negativo'));
  const boost = (factor: number, en: string, pt: string) => factor === 2 ? t(`Doubles ${en}`, `Dobra ${pt}`) : t(`Multiplies ${en} by ${factor}`, `Multiplica ${pt} por ${factor}`);
  switch (effect.type) {
    case 'heal_hp': sentence(t(`Restores ${effect.amount} HP`, `Recupera ${effect.amount} de HP`)); break;
    case 'heal_sp': sentence(t(`Restores ${effect.amount} SP`, `Recupera ${effect.amount} de SP`)); break;
    case 'heal_hp_sp': sentence(t(`Restores ${effect.hpAmount} HP and ${effect.spAmount} SP`, `Recupera ${effect.hpAmount} de HP e ${effect.spAmount} de SP`)); break;
    case 'cure_status': sentence(t(`Cures ${status}`, `Cura ${status}`)); break;
    case 'revive_full_cleanse': sentence(t('When you fall, your Gambit brings you back with full HP and 0 SP. All your buffs and debuffs are removed.', 'Quando você cai, seu Gambit traz você de volta com o HP cheio e 0 de SP. Todos os seus buffs e debuffs são removidos.')); break;
    case 'revive_ally': sentence(t(`Brings a fallen ally back with ${effect.hpPercent ?? 50}% HP and ${effect.spPercent ?? 50}% SP. Their buffs and debuffs stay.`, `Traz de volta um aliado caído com ${effect.hpPercent ?? 50}% do HP e ${effect.spPercent ?? 50}% do SP. Os buffs e debuffs dele continuam.`)); break;
    case 'food_buff': {
      const every = t(' every 10 seconds', ' a cada 10 segundos');
      if (effect.hpRegenPerTenTicks) lines.push({ label: 'HP', value: `+${effect.hpRegenPerTenTicks}${every}` });
      if (effect.spRegenPerTenTicks) lines.push({ label: 'SP', value: `+${effect.spRegenPerTenTicks}${every}` });
      break;
    }
    case 'apply_status':
      if (effect.damagePerTick) {
        const every = Number(effect.damageIntervalTicks ?? 2) / 2;
        sentence(t(`Throw it at a foe with your Gambit: ${status} deals ${effect.damagePerTick} magic damage every ${every} seconds.`, `Jogue em um inimigo pelo Gambit: o ${status} causa ${effect.damagePerTick} de dano mágico a cada ${every} segundos.`));
      }
      if (effect.defBonus) sentence(t(`Raises Defense by ${effect.defBonus}`, `Aumenta a Defesa em ${effect.defBonus}`));
      if (effect.mdefBonus) sentence(t(`Raises Magic Defense by ${effect.mdefBonus}`, `Aumenta a Defesa Mágica em ${effect.mdefBonus}`));
      if (effect.attackSpeedMultiplier) sentence(boost(effect.attackSpeedMultiplier, 'Attack Speed', 'a Velocidade de Ataque'));
      if (effect.castTimeReductionMultiplier) sentence(boost(effect.castTimeReductionMultiplier, 'Cast Time Reduction', 'a Redução do Tempo de Conjuração'));
      break;
  }
  // A cure that also wards: its duration is how long it keeps the status away.
  if (seconds > 0) row(effect.type === 'cure_status' && effect.grantStatus ? t(`Protection against ${status}`, `Proteção contra ${status}`) : effect.type === 'food_buff' ? t('Digestion', 'Digestão') : t('Duration', 'Duração'), span);
  const cooldown = Number(item.cooldownInSeconds ?? item.cooldownSeconds ?? 0);
  if (cooldown > 0) row(t('Cooldown', 'Recarga'), t(`${cooldown} seconds`, `${cooldown} segundos`) + (others ? t(`, shared by ${others}`, `, vale para ${others}`) : ''));

  const trades: Record<string, string> = { cooking: t('Cooking', 'Culinária'), alchemy: t('Alchemy', 'Alquimia'), blacksmithing: t('Blacksmithing', 'Ferraria'), equipment_refinement: t('Refining', 'Refino'), quest_objective: t('Quests', 'Missões'), quest_turn_in: t('Quests', 'Missões') };
  row(t('Used in', 'Usado em'), [...new Set([...context.professions ?? [], ...item.usableFor ?? []].map((id: string) => trades[id]).filter(Boolean))].join(', '));
  return lines;
}
