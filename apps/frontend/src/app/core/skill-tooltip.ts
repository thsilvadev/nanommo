/** Presentation only: describes base effects without predicting combat outcomes. */
export interface SkillTooltipRow { label: string; values: (number | string)[]; unit?: string; icon?: string }
export interface SkillTooltipModel { description: string; note: string; effects: SkillTooltipRow[]; metrics: SkillTooltipRow[] }
/** `groundStatus`: the definition of the status a skill keeps on whoever stands in its area (`effect.groundStatus`). */
export function skillTooltipModel(skill: any, pt = false, groundStatus?: any): SkillTooltipModel {
  const t = (en: string, br: string) => pt ? br : en;
  const e = skill.effect ?? {}, count = Number(skill.maxRank ?? 1);
  const ranks = Array.from({length: count}, (_, i) => i + 1);
  const effects: SkillTooltipRow[] = [], metrics: SkillTooltipRow[] = [];
  const row = (label: string, fn: (rank: number) => number, unit = '') => effects.push({label, values: ranks.map(fn), unit});
  let description = '', note = '';
  // A damage with its own share at each rank is told by the skill's text and the rows below it.
  switch (skill.category === 'essence' ? 'essence' : Array.isArray(e.atkMultiplierByRank ?? e.atkMultiplierPerStackByRank ?? e.defMultiplierByRank) ? 'by_rank' : e.type) {
    case 'essence':
      description = String((pt ? skill.descriptionPt : undefined) ?? skill.description ?? '');
      effects.push(...essenceRows(skill, t)); break;
    case 'magic_damage_light_wisp':
      description = t('Deals Holy magic damage equal to half your Magic Attack, plus the bonus below.', 'Causa dano mágico Sagrado igual à metade do seu Ataque Mágico, mais o bônus abaixo.');
      row(t('Bonus damage','Dano adicional'), r => Number(e.flatPerRank ?? 20) * r); break;
    case 'self_heal': case 'heal':
      description = t(`Restores the HP below, plus 1% of the target’s maximum HP for every complete ${e.matkScaleDenominator ?? 20} Magic Attack you have.`, `Restaura o HP abaixo, mais 1% do HP máximo do alvo para cada ${e.matkScaleDenominator ?? 20} pontos completos do seu Ataque Mágico.`);
      note = t('Healing is limited to missing HP.', 'A cura é limitada ao HP que falta.');
      row(t('Healing','Cura'), r => Number(e.flatPerRank ?? 50) * r, ' HP'); break;
    case 'magic_damage': {
      const percent = Math.round(Number(e.matkMultiplier ?? 1) * 100);
      const area = e.areaCenter === 'target';
      description = percent === 100
        ? area
          ? t('Deals magic damage equal to your Magic Attack, plus the bonus below, to the target and every foe around it (3×3).', 'Causa dano mágico igual ao seu Ataque Mágico, mais o bônus abaixo, ao alvo e a todos os inimigos ao redor dele (3×3).')
          : t('Deals magic damage equal to your Magic Attack, plus the bonus below.', 'Causa dano mágico igual ao seu Ataque Mágico, mais o bônus abaixo.')
        : area
          ? t(`Deals magic damage equal to ${percent}% of your Magic Attack, plus the bonus below, to the target and every foe around it (3×3).`, `Causa dano mágico igual a ${percent}% do seu Ataque Mágico, mais o bônus abaixo, ao alvo e a todos os inimigos ao redor dele (3×3).`)
          : t(`Deals magic damage equal to ${percent}% of your Magic Attack, plus the bonus below.`, `Causa dano mágico igual a ${percent}% do seu Ataque Mágico, mais o bônus abaixo.`);
      row(t('Bonus damage','Dano adicional'), r => Number(e.flatPerRank ?? 0) * r);
      if(e.burnChance) { row(t('Burn chance','Chance de Queimadura'), () => Number(e.burnChance) * 100, '%'); note = t('Burn follows the elemental status rules.', 'A Queimadura segue as regras de status elementais.'); }
      if(e.consumeStatus === 'freeze') { row(t('Extra damage per Freeze stack', 'Dano extra por acúmulo de Freeze'), () => Math.round(Number(e.consumeBonusPerStack) * 100), '%'); note = [note, t('It melts the ice: every stack of Freeze on the target adds damage, and all of them are gone.', 'Ela derrete o gelo: cada acúmulo de Freeze no alvo aumenta o dano, e todos eles somem.')].filter(Boolean).join(' '); }
      if(e.applyStatus === 'freeze') note = t(`Each hit applies 1 stack of Freeze for ${Number(e.statusDurationTicks) / 2} seconds, which lowers Move Speed and Attack Speed.`, `Cada acerto aplica 1 acúmulo de Freeze por ${Number(e.statusDurationTicks) / 2} segundos, que reduz a Velocidade de Movimento e a Velocidade de Ataque.`); break;
    }
    case 'ground_wall': {
      const percent = Math.round(Number(e.matkMultiplier ?? 1) * 100);
      description = t(`Raises a wall of fire 3 cells wide right in front of you. A foe that touches it takes magic damage equal to ${percent}% of your Magic Attack, plus the bonus below, and is thrown back up to ${e.pushCells} cells.`, `Ergue uma parede de fogo de 3 casas bem na sua frente. O inimigo que encostar nela sofre dano mágico igual a ${percent}% do seu Ataque Mágico, mais o bônus abaixo, e é jogado até ${e.pushCells} casas para trás.`);
      row(t('Bonus damage','Dano adicional'), r => Number(e.flatPerRank ?? 0) * r);
      row(t('Duration','Duração'), r => Number(e.durationTicksByRank?.[r-1] ?? 0) / 2, ' s');
      note = t('Your allies walk through it unharmed.', 'Seus aliados passam por ela sem se queimar.'); break;
    }
    case 'channel': {
      const percent = Math.round(Number(e.matkMultiplier ?? 1) * 100), side = Number(e.areaRadius ?? 0) * 2 + 1, seconds = Number(e.durationTicks) / 2, every = Number(e.intervalTicks) / 2;
      const beat = every === 1 ? t('every second', 'a cada segundo') : t(`every ${every} seconds`, `a cada ${every} segundos`);
      description = t(`You hold a storm over a ${side}×${side} area around the target for ${seconds} seconds. Foes inside take magic damage equal to ${percent}% of your Magic Attack, plus the bonus below, ${beat}.`, `Você mantém uma tempestade numa área de ${side}×${side} em volta do alvo por ${seconds} segundos. Quem estiver dentro sofre dano mágico igual a ${percent}% do seu Ataque Mágico, mais o bônus abaixo, ${beat}.`);
      row(t('Bonus damage','Dano adicional'), r => Number(e.flatPerRank ?? 0) * r);
      const slows: Array<[string, string, string]> = [['attackSpeedMultiplier', 'Attack Speed of foes inside', 'Velocidade de Ataque de quem está dentro'], ['castTimeReductionMultiplier', 'Cast Time Reduction of foes inside', 'Redução do Tempo de Conjuração de quem está dentro'], ['moveSpeedMultiplier', 'Move Speed of foes inside', 'Velocidade de Movimento de quem está dentro']];
      for (const [key, en, br] of slows) { const less = Math.round((Number(groundStatus?.[key] ?? 1) - 1) * 100); if (less < 0) row(t(en, br), () => less, '%'); }
      note = t('Your Gambit waits until it ends, potions included. Stun, Silence, a push or a pull ends it early, and the SP does not come back.', 'Seu Gambit espera ela terminar, até para tomar poção. Ela para antes se você tomar Stun ou Silence, ou se for empurrado ou puxado, e o SP não volta.'); break;
    }
    case 'physical_damage':
      description = Number(e.atkMultiplier ?? 1) === 1.1
        ? t('Deals physical damage equal to 110% of your Attack, plus the bonus below, to the target and nearby foes.', 'Causa dano físico igual a 110% do seu Ataque, mais o bônus abaixo, ao alvo e inimigos próximos.')
        : t('Deals physical damage equal to your Attack, plus the bonus below.', 'Causa dano físico igual ao seu Ataque, mais o bônus abaixo.');
      row(t('Bonus damage','Dano adicional'), r => Number(e.flatPerRank ?? 0) * r);
      if(e.applyStatus === 'bleed') note = t('It leaves 1 Bleed on the target, with the damage of your Swordsmanship.', 'Deixa 1 Bleed no alvo, com o dano da sua Swordsmanship.');
      if(e.applyStatus === 'disarm') row(t('Disarm duration','Duração de Desarmar'), r => Number(e.statusDurationTicksByRank?.[r-1] ?? e.statusDurationTicks ?? 0) / 2, ' s'); break;
    case 'blinkstrike':
      description = t('Moves in front of the target and deals guaranteed physical damage equal to your Attack.', 'Move você para a frente do alvo e causa dano físico garantido igual ao seu Ataque.');
      row(t('Attack damage','Dano do Ataque'), () => 100, '%'); break;
    case 'physical_push':
      description = t('Deals physical damage and pushes the target to the farthest reachable end of its row.', 'Causa dano físico e empurra o alvo até a extremidade alcançável mais distante da linha.');
      row(t('Damage','Dano'), r => Number(e.damagePerRank ?? 25)*r);
      note=t(`Reduces target Move Speed by ${Math.round((1-Number(e.targetMoveSpeedMultiplier??1))*100)}% for ${Number(e.targetDebuffDurationTicks??0)/2} seconds.`, `Reduz a Velocidade de Movimento do alvo em ${Math.round((1-Number(e.targetMoveSpeedMultiplier??1))*100)}% por ${Number(e.targetDebuffDurationTicks??0)/2} segundos.`); break;
    case 'bleed_passive':
      description=t('Successful basic attacks may apply Bleed.', 'Ataques básicos bem-sucedidos podem causar Sangramento.');
      row(t('Bleed chance','Chance de Sangramento'), r=>Number(e.chancePerRank)*r*100,'%');
      note=t(`Up to ${e.maxStacks} stacks; each stack deals ${e.damagePerStack} damage every ${Number(e.intervalTicks)/2} seconds.`, `Até ${e.maxStacks} acúmulos; cada um causa ${e.damagePerStack} de dano a cada ${Number(e.intervalTicks)/2} segundos.`); break;
    case 'brutality_passive': description=t('Permanently increases Strength while this mastery is active.', 'Aumenta a Força enquanto esta maestria estiver ativa.'); row(t('Strength','Força'),r=>Number(e.strPerRank)*r); break;
    case 'double_strike_passive': description=t('Each equipped Dagger can add one extra hit to a basic attack.', 'Cada Adaga equipada pode adicionar um golpe extra ao ataque básico.'); row(t('Chance per Dagger','Chance por Adaga'),r=>Number(e.chancePerRank)*r*100,'%'); break;
    case 'fearless_focus_passive': description=t('Bow basic attacks gain Accuracy and Attack, with an additional bonus for each empty space to the target.', 'Ataques básicos com Arco ganham Precisão e Ataque, com um bônus adicional por espaço vazio até o alvo.'); row(t('Accuracy and Attack','Precisão e Ataque'),r=>Number(e.atkPerRank)*r); note=t(`Each empty space adds ${e.atkPerSpace} Attack and ${e.accuracyPerSpace} Accuracy.`, `Cada espaço vazio adiciona ${e.atkPerSpace} de Ataque e ${e.accuracyPerSpace} de Precisão.`); break;
    case 'shield_bash_passive': description=t('An incoming basic attack that lands at melee distance may stun the attacker.', 'Um ataque básico recebido à distância corpo a corpo pode atordoar o atacante.'); row(t('Stun chance','Chance de Atordoamento'),r=>Number(e.chancePerRank)*r*100,'%'); note=t(`Stun lasts ${Number(e.stunDurationTicks)/2} seconds.`, `O Atordoamento dura ${Number(e.stunDurationTicks)/2} segundos.`); break;
    case 'defense_buff': description=t('Temporarily increases Defense.', 'Aumenta temporariamente a Defesa.'); row(t('Defense bonus','Bônus de Defesa'),r=>Number(e.defBonusPerRank)*r); note=t(`Lasts ${Number(e.durationTicks)/2} seconds.`, `Dura ${Number(e.durationTicks)/2} segundos.`); break;
    case 'arcane_dynamo_passive': description=t('Restores SP after each successful basic attack or active skill.', 'Restaura SP após cada ataque básico bem-sucedido ou skill ativa.'); row(t('SP restored','SP restaurado'),r=>Number(e.spRefundPerRank)*r); break;
    case 'magic_barrier': description=t('Creates a barrier that absorbs magic damage.', 'Cria uma barreira que absorve dano mágico.'); row(t('Damage absorbed','Dano absorvido'),r=>Number(e.absorbPerRank)*r); note=t(`Lasts up to ${Number(e.durationTicks)/2} seconds.`, `Dura até ${Number(e.durationTicks)/2} segundos.`); break;
    default: description=String((pt ? skill.descriptionPt : undefined) ?? skill.description ?? skill.effectDescription ?? t('Uses a special ability.', 'Usa uma habilidade especial.'));
      if (Array.isArray(e.atkMultiplierByRank)) row(t('Damage from your Attack','Dano do seu Ataque'), r => Math.round(Number(e.atkMultiplierByRank[r-1]) * 100), '%');
      if (Array.isArray(e.defMultiplierByRank)) {
        effects.push({label: t('Damage from your Attack','Dano do seu Ataque'), values: [Math.round(Number(e.atkMultiplier) * 100)], unit: '%'});
        row(t('Damage from your Defense','Dano da sua Defesa'), r => Math.round(Number(e.defMultiplierByRank[r-1]) * 100), '%');
        if (e.applyStatus === 'stun') effects.push({label: t('Stun duration','Duração do Stun'), values: [Number(e.statusDurationTicks) / 2], unit: ' s'});
      }
      if (Array.isArray(e.burnSpByRank)) row(t('SP burned, and damage','SP queimado, e dano'), r => Number(e.burnSpByRank[r-1]));
      if (Array.isArray(e.cutTicksByRank)) row(t('Time cut from each cooldown','Tempo cortado de cada recarga'), r => Number(e.cutTicksByRank[r-1]) / 2, ' s');
      if (Array.isArray(e.bonusByRank)) row(t('Extra damage of the next skill','Dano a mais da próxima skill'), r => Math.round(Number(e.bonusByRank[r-1]) * 100), '%');
      if (Array.isArray(e.elementByRank)) {
        const names: Record<string, string> = { fire: t('Fire','Fogo'), water: t('Water','Água'), earth: t('Earth','Terra'), wind: t('Wind','Vento') };
        effects.push({label: t('Element','Elemento'), values: e.elementByRank.map((element: string) => names[element] ?? element)}, {label: t('Duration','Duração'), values: [Number(e.durationTicks) / 2], unit: ' s'});
      }
      if (Array.isArray(e.defBonusByRank)) row(t('Defense bonus','Bônus de Defesa'), r => Number(e.defBonusByRank[r-1]));
      if (Array.isArray(e.shareByRank)) row(t('Damage you take in their place','Dano que você toma no lugar do aliado'), r => Math.round(Number(e.shareByRank[r-1]) * 100), '%');
      if (Array.isArray(e.atkMultiplierPerStackByRank)) row(t('Damage from your Attack for each Bleed','Dano do seu Ataque por Bleed'), r => Math.round(Number(e.atkMultiplierPerStackByRank[r-1]) * 100), '%');
      if (Array.isArray(e.lowHpDamageBonusByRank)) row(t('Extra damage with almost no HP left','Dano a mais com o HP quase no fim'), r => Math.round(Number(e.lowHpDamageBonusByRank[r-1]) * 100), '%');
      if (e.killHealPercent) effects.push({label: t('HP recovered on a kill', 'HP recuperado ao derrubar o alvo'), values: [Number(e.killHealPercent)], unit: '%'});
      if (Array.isArray(e.matkMultiplierByRank)) row(t('Damage from your Magic Attack','Dano do seu Ataque Mágico'), r => Math.round(Number(e.matkMultiplierByRank[r-1]) * 100), '%');
      if (e.bonusPerCell) effects.push({label: t('Extra damage for each cell crossed', 'Dano extra por casa percorrida'), values: [Math.round(Number(e.bonusPerCell) * 100)], unit: '%'});
      if (Array.isArray(e.dexBonusByRank)) row('DEX', r => Number(e.dexBonusByRank[r-1]));
      if (Array.isArray(e.agiBonusByRank)) row('AGI', r => Number(e.agiBonusByRank[r-1]));
      if (Array.isArray(e.damageTakenBonusByRank)) row(t('Extra damage the target takes','Dano a mais que o alvo toma'), r => Math.round(Number(e.damageTakenBonusByRank[r-1]) * 100), '%');
      if (Array.isArray(e.defPenaltyByRank)) row(t('Defense taken from the target','Defesa tirada do alvo'), r => Number(e.defPenaltyByRank[r-1]));
      if (Array.isArray(e.attackSpeedMultiplierByRank)) row(t('Attack Speed for your party','Velocidade de Ataque do grupo'), r => Math.round((Number(e.attackSpeedMultiplierByRank[r-1]) - 1) * 100), '%');
      if (Array.isArray(e.statusDurationTicksByRank)) row(e.applyStatus === 'root' ? t('Root duration','Duração do Root') : e.applyStatus === 'stun' ? t('Stun duration','Duração do Stun') : t('Duration','Duração'), r => Number(e.statusDurationTicksByRank[r-1]) / 2, ' s');
      if (Array.isArray(e.chanceByRank)) row(t('Steal chance','Chance de roubo'), r => Math.round(Number(e.chanceByRank[r-1]) * 100), '%');
      if (Array.isArray(e.statusChanceByRank)) { row(t('Chance','Chance'), r => Math.round(Number(e.statusChanceByRank[r-1]) * 100), '%'); row(t('Duration','Duração'), () => Number(e.durationTicks) / 2, ' s'); }
      if (Array.isArray(e.damagePerTickByRank)) row(t('Poison damage','Dano do veneno'), r => Number(e.damagePerTickByRank[r-1]));
      if (Array.isArray(e.foesMdefPenaltyByRank)) row(t('Magic Defense taken from each foe','Defesa Mágica tirada de cada inimigo'), r => Number(e.foesMdefPenaltyByRank[r-1]));
      if (e.type === 'dispel') effects.push({label: t('Debuffs removed from an ally, buffs from a foe', 'Debuffs tirados de um aliado, buffs de um inimigo'), values: [t('All', 'Todos')]});
      if (e.type === 'party_heal') row(t('Maximum HP restored','HP máximo recuperado'), r => Math.round(Number(e.healPercentMaxHpByRank[r-1]) * 100), '%');
      if (e.type === 'revive_skill') row(t('HP on returning','HP ao voltar'), r => Number(e.hpPercentByRank[r-1]), '%');
      if (e.type === 'capture_soul') {
        row(t('Souls held','Almas guardadas'), r => r);
        effects.push({label: t('Magic Attack from each soul', 'Ataque Mágico de cada alma'), values: [`+${Number(e.matkBonus)}`]}, {label: t('Magic Defense from each soul', 'Defesa Mágica de cada alma'), values: [`+${Number(e.mdefPercentBonus)}`]});
      }
      if (e.cooldownFromEnd) note = t('The cooldown starts when the effect ends.', 'A recarga só começa quando o efeito acaba.');
  }
  if (!skill.maxRank) {
    // Monster definitions have their own multipliers and descriptive contracts.
    effects.length = 0; note = '';
    const attack = skill.damageType === 'physical' ? t('Attack','Ataque') : t('Magic Attack','Ataque Mágico');
    description = String((pt ? skill.descriptionPt : undefined) ?? skill.description ?? skill.effectDescription ?? (e.dmgMult !== undefined
      ? t(`Deals damage equal to ${e.dmgMult} times the caster's ${attack}.`, `Causa dano igual a ${e.dmgMult} vezes o ${attack} do conjurador.`)
      : t('Uses a special ability.', 'Usa uma habilidade especial.')));
  }
  if(skill.kind !== 'passive') {
    metrics.push({label:'SP', icon:'mana',values:ranks.map(r=>Number(skill.spCostByRank?.[r-1] ?? (skill.spCostPerRank !== undefined ? skill.spCostPerRank*r : skill.spCost ?? 0)))});
    if (skill.oncePerBattle) metrics.push({label:t('Cooldown','Recarga'),icon:'cooldown',values:[t('Once per fight','Uma vez por luta')]});
    else metrics.push({label:t('Cooldown','Recarga'),icon:'cooldown',unit:' s',values:ranks.map(r=>Number(skill.cooldownTicksByRank?.[r-1] ?? skill.cooldownTicks ?? 0)/2)});
    metrics.push({label:t('Base cast time','Conjuração base'),icon:'cast',unit:' s',values:Array.isArray(skill.baseCastTicksByRank) ? ranks.map(r=>Number(skill.baseCastTicksByRank[r-1])/2) : [Number(skill.baseCastTicks ?? 0)/2]});
    const range = e.type === 'blinkstrike' ? t('Any','Qualquer') : skill.target === 'party' ? t('Your party','Seu grupo') : skill.target === 'self' && skill.maxRange === undefined ? t('Self','Você') : Number(skill.maxRange ?? (skill.ranged ? 7 : 1));
    metrics.push({label:t('Range','Alcance'),icon:'range',values:[range]});
  }
  return {description,note,effects,metrics};
}

/** Label, unit and factor of each number an essence's skill changes by level: `effect.<key>ByRank` of an active, `byRank[].<key>` of a passive. */
const ESSENCE_NUMBERS: Array<[key: string, en: string, br: string, unit: string, factor: number]> = [
  ['atkMultiplier', 'Attack damage', 'Dano do Ataque', '×', 1],
  ['healPercentMaxHp', 'HP restored', 'HP recuperado', '%', 100], ['healPercent', 'Damage turned into HP', 'Dano que vira HP', '%', 1],
  ['reflectPercent', 'Damage returned', 'Dano devolvido', '%', 1], ['returnDefPercent', 'DEF returned', 'DEF devolvida', '%', 1],
  ['matkBonus', 'MATK for each skill', 'MATK por skill', '', 1], ['chance', 'Chance', 'Chance', '%', 100], ['statusChance', 'Chance', 'Chance', '%', 100],
  ['stacks', 'Bleeds', 'Bleeds', '', 1], ['disarmTicks', 'Disarm duration', 'Duração do Disarm', ' s', 0.5],
  ['statusDurationTicks', 'Duration', 'Duração', ' s', 0.5], ['durationTicks', 'Duration', 'Duração', ' s', 0.5],
];
function essenceRows(skill: any, t: (en: string, br: string) => string): SkillTooltipRow[] {
  const e = skill.effect ?? {}, levels: any[] = skill.byRank ?? [];
  const labels: Record<string, [string, string]> = { stun: ['Stun duration', 'Duração do Stun'], silence: ['Silence duration', 'Duração do Silence'] };
  const rows = ESSENCE_NUMBERS.flatMap(([key, en, br, unit, factor]) => {
    // A passive's level without the chance always works (Opening Spear).
    const values = levels.some(level => key in level) ? levels.map(level => level[key] ?? 1) : e[key + 'ByRank'];
    if (!values) return [];
    const [label, rotulo] = key === 'statusDurationTicks' ? labels[e.applyStatus ?? e.status] ?? [en, br] : [en, br];
    return [{ label: t(label, rotulo), values: values.map((value: number) => Math.round(value * factor * 100) / 100), unit }];
  });
  // The one number of an active that no level changes.
  if (e.atkMultiplier) rows.unshift({ label: t('Attack damage', 'Dano do Ataque'), values: [e.atkMultiplier], unit: '×' });
  return rows;
}
