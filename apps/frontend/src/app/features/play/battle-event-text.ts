import { elementName } from '../../core/element-names';

/** One readable vocabulary for live solo, shared and historical battle logs. */
export function battleEventText(event: any, actor: string, target: string, name: (id: string, kind: string) => string, locale?: string, own = false): string {
  const e = { ...event, ...(event.payload ?? {}) };
  // The rank of Elemental Infusion is the element it puts on the weapon.
  const infusion = elementName(e.infusedElement, locale === 'pt-BR');
  const skill = (e.skillId ? name(String(e.skillId), 'skill') : locale === 'pt-BR' ? 'uma skill' : 'a skill') + (infusion ? `: ${infusion}` : e.skillRank !== undefined ? ` ${locale === 'pt-BR' ? 'nv.' : 'lv'} ${e.skillRank}` : '');
  const statusId = e.statusId ?? e.status ?? e.statusApplied;
  const status = statusId ? name(String(statusId), 'status') : locale === 'pt-BR' ? 'um efeito' : 'an effect';
  const pt = locale === 'pt-BR';
  // Whatever a skill or a thrown item tried on someone no skill has any effect on (Whirlwind).
  if (e.reason === 'no_effect') {
    const what = e.itemId ? name(String(e.itemId), 'item') || (pt ? 'um item' : 'an item') : skill;
    return pt ? `${what} de ${actor} não teve efeito nenhum em ${target}.` : `${actor}'s ${what} has no effect on ${target}.`;
  }
  if (e.action === 'use_skill' && e.spBurned !== undefined) {
    if (Number(e.damage) > 0) return pt ? `${skill} de ${actor} queimou ${e.spBurned} de SP de ${target} e causou ${e.damage} de dano.` : `${actor}'s ${skill} burns ${e.spBurned} SP of ${target} for ${e.damage} damage.`;
    return pt ? `${skill} de ${actor} queimou ${e.spBurned} de SP de ${target}, mas não causou dano nenhum.` : `${actor}'s ${skill} burns ${e.spBurned} SP of ${target}, but it does no damage at all.`;
  }
  if (e.action === 'use_skill' && e.cooldownsCut) return pt ? `${skill} de ${actor} encurtou as recargas de ${target}.` : `${actor}'s ${skill} shortens the cooldowns of ${target}.`;
  // A blow on someone who takes no damage now (Frost Heart), or none from magic (Null Rune).
  if (e.immune === true && ['attack', 'use_skill', 'splash'].includes(e.action)) {
    if (e.action === 'attack') return pt ? `${actor} acertou ${target}, mas não causou dano nenhum.` : `${actor} hits ${target}, but it does no damage at all.`;
    return pt ? `${actor} usou ${skill} em ${target}, mas não causou dano nenhum.` : `${actor}'s ${skill} hits ${target}, but it does no damage at all.`;
  }
  switch (e.action) {
    case 'target': case 'target_changed': return pt ? `${actor} mirou em ${target}.` : `${actor} targets ${target}.`;
    case 'target_lost': return locale === 'pt-BR' ? `${actor} perdeu ${target} de vista.` : `${actor} loses sight of ${target}.`;
    case 'flee_start': return locale === 'pt-BR' ? `${actor} está tentando fugir.` : `${actor} is trying to get away.`;
    case 'flee_cancel': return locale === 'pt-BR' ? `A fuga de ${actor} foi interrompida.` : `${actor}'s escape was stopped.`;
    // Its rank does not suffer what was tried on it.
    case 'immune':
      if (e.effect === 'push') return pt ? `Ninguém consegue empurrar ${target}.` : `Nobody can push ${target}.`;
      if (e.effect === 'pull') return pt ? `Ninguém consegue puxar ${target}.` : `Nobody can pull ${target}.`;
      return pt ? `${target} é imune a ${name(String(e.effect), 'status')}.` : `${target} is immune to ${name(String(e.effect), 'status')}.`;
    case 'flee_fail':
      if (e.cause === 'root') return pt ? `As raízes não deixaram ${actor} fugir.` : `The roots kept ${actor} from getting away.`;
      return locale === 'pt-BR' ? `${actor} não conseguiu fugir.` : `${actor} failed to get away.`;
    case 'flee_success': return locale === 'pt-BR' ? `${actor} escapou.` : `${actor} got away.`;
    case 'cast_start': return pt ? `${actor} começou a conjurar ${skill}.` : `${actor} begins casting ${skill}.`;
    case 'cast_cancel': case 'cast_cancelled': return pt ? `A conjuração de ${skill} de ${actor} foi interrompida.` : `${actor}'s ${skill} was interrupted.`;
    case 'status_apply': case 'status_applied': case 'status_refreshed': case 'status_stack_applied': return pt ? (actor === target ? `${actor} recebeu o efeito ${status}.` : `${actor} aplicou ${status} em ${target}.`) : `${actor} applies ${status} to ${target}.`;
    case 'status_expire': case 'status_expired': case 'status_ended':
      if (e.revealed) return locale === 'pt-BR' ? `${target} foi descoberto.` : `${target} is revealed!`;
      return pt ? `${status} de ${target} acabou.` : `${target}'s ${status} expires.`;
    case 'status_stack_lessened': return pt ? `${status} de ${target} enfraqueceu (acúmulos: ${e.remainingStacks ?? e.stackCount ?? 0}).` : `${target}'s ${status} fades (${e.remainingStacks ?? e.stackCount ?? 0} stacks).`;
    case 'status_damage': return pt ? `${target} tomou ${Number(e.damage ?? 0)} de dano de ${status}.` : `${target} takes ${Number(e.damage ?? 0)} ${status} damage.`;
    case 'attack':
      // Riposte: no miss, the blow was met.
      if (e.parried) return pt ? `${target} aparou o ataque de ${actor}!` : `${target} parries ${actor}'s attack!`;
      if (pt) return e.hit === false || Number(e.damage ?? 0) === 0 ? `${actor} errou ${target}!` : `${actor} acertou ${target} e causou ${e.damage} de dano${e.crit ? ' — CRÍTICO!' : '.'}`;
      return e.hit === false || Number(e.damage ?? 0) === 0 ? `${actor} misses ${target}!` : `${actor} hits ${target} for ${e.damage} damage${e.crit ? ' — CRITICAL!' : '.'}`;
    case 'use_skill':
      // Necromastery, outside its owner's turn.
      if (e.reaction) return pt ? `${actor} guardou a alma de ${target} com ${skill}.` : `${actor} keeps the soul of ${target} with ${skill}.`;
      // Execute on someone with too much HP left.
      if (e.reason === 'too_healthy') return pt ? `${target} ainda tem vida demais: ${skill} de ${actor} não fez nada.` : `${target} is too healthy: ${actor}'s ${skill} does nothing.`;
      if (pt) return `${actor} usou ${skill}${target === actor ? '' : ` em ${target}`}${Number(e.damage) > 0 ? ` e causou ${e.damage} de dano` : ''}${Number(e.healAmount) > 0 ? ` e ${target === actor || Number(e.damage) > 0 ? 'recuperou' : 'curou'} ${e.healAmount} de HP` : ''}.`;
      return `${actor} uses ${skill} on ${target}${Number(e.damage) > 0 ? ` for ${e.damage} damage` : ''}${Number(e.healAmount) > 0 ? ` and restores ${e.healAmount} HP` : ''}.`;
    // A monster of its own kind or a worn essence: life drawn from the blow, DEF or damage given back.
    case 'lifesteal': return pt ? `${actor} recuperou ${e.healAmount} de HP com ${skill}.` : `${actor} gets ${e.healAmount} HP back with ${skill}.`;
    case 'reflect':
      if (e.skillId) return pt ? `${skill} de ${actor} devolveu ${Number(e.damage ?? 0)} de dano a ${target}.` : `${actor}'s ${skill} returns ${Number(e.damage ?? 0)} damage to ${target}.`;
      return pt ? `${actor} devolveu ${Number(e.damage ?? 0)} de dano a ${target}.` : `${actor} returns ${Number(e.damage ?? 0)} damage to ${target}.`;
    // Guardian Link: the actor was hit, and the target takes part of it.
    case 'damage_shared': return pt ? `${target} tomou ${Number(e.damage ?? 0)} de dano no lugar de ${actor}.` : `${target} takes ${Number(e.damage ?? 0)} damage in place of ${actor}.`;
    case 'splash':
      // Savior's Martyr on the rest of the party.
      if (Number(e.healAmount) > 0) return pt ? `${skill} de ${actor} também curou ${target} em ${e.healAmount} de HP.` : `${actor}'s ${skill} also restores ${e.healAmount} HP to ${target}.`;
      // From what the skill left on the ground or let fly: nobody else was hit first.
      if (e.groundId !== undefined || e.projectileId !== undefined) return pt ? `${skill} de ${actor} atingiu ${target} e causou ${Number(e.damage ?? 0)} de dano.` : `${actor}'s ${skill} hits ${target} for ${Number(e.damage ?? 0)} damage.`;
      return pt ? `${skill} de ${actor} também atingiu ${target} e causou ${Number(e.damage ?? 0)} de dano.` : `${actor}'s ${skill} also hits ${target} for ${Number(e.damage ?? 0)} damage.`;
    case 'ground_start': return pt ? `${skill} de ${actor} tomou o chão.` : `${actor}'s ${skill} covers the ground.`;
    case 'ground_end': return pt ? `${skill} de ${actor} acabou.` : `${actor}'s ${skill} is over.`;
    case 'channel_end':
      return pt ? `${actor} não conseguiu manter ${skill}.` : `${actor} could not keep ${skill} going.`;
    case 'use_item':
      if (pt) return `${actor} usou ${name(String(e.itemId ?? ''), 'item') || 'um item'}${target && target !== actor ? ` em ${target}` : ''}${Number(e.healAmount) > 0 ? ` e recuperou ${e.healAmount} de HP` : ''}${Number(e.spGain) > 0 ? ` e ${e.spGain} de SP` : ''}.`;
      return `${actor} uses ${name(String(e.itemId ?? ''), 'item') || 'an item'}${target && target !== actor ? ` on ${target}` : ''}${Number(e.healAmount) > 0 ? ` and restores ${e.healAmount} HP` : ''}${Number(e.spGain) > 0 ? ` and ${e.spGain} SP` : ''}.`;
    case 'steal': {
      const item = name(String(e.itemId ?? ''), 'item') || (pt ? 'um item' : 'an item');
      if (own) return locale === 'pt-BR' ? `Você roubou ${item}.` : `You stole ${item}.`;
      return locale === 'pt-BR' ? `${actor} roubou ${item}.` : `${actor} stole ${item}.`;
    }
    case 'regen': {
      if (pt) {
        if (e.hpGain != null || e.spGain != null) return `${actor} regenerou ${[Number(e.hpGain) > 0 ? `${e.hpGain} de HP` : '', Number(e.spGain) > 0 ? `${e.spGain} de SP` : ''].filter(Boolean).join(' e ') || '0 de HP'}.`;
        return `${actor} regenerou ${Number(e.amount ?? 0)} de ${String(e.resource ?? 'HP').replace(/_regen$/, '').toUpperCase()}.`;
      }
      if (e.hpGain != null || e.spGain != null) return `${actor} regenerates ${[Number(e.hpGain) > 0 ? `${e.hpGain} HP` : '', Number(e.spGain) > 0 ? `${e.spGain} SP` : ''].filter(Boolean).join(' and ') || '0 HP'}.`;
      return `${actor} regenerates ${Number(e.amount ?? 0)} ${String(e.resource ?? 'HP').replace(/_regen$/, '').toUpperCase()}.`;
    }
    case 'sp_regen': return pt ? `${actor} regenerou ${Number(e.amount ?? 0)} de SP.` : `${actor} regenerates ${Number(e.amount ?? 0)} SP.`;
    case 'move': {
      const from = e.from?.column ?? e.fromGridPosition?.column ?? e.fromPosition;
      const to = e.to?.column ?? e.toGridPosition?.column ?? e.toPosition;
      const rowDelta = Math.abs(Number(e.to?.row ?? e.toGridPosition?.row ?? 0) - Number(e.from?.row ?? e.fromGridPosition?.row ?? 0));
      const spaces = Number(e.spacesMoved ?? Math.max(rowDelta, Math.abs(Number(to ?? 0) - Number(from ?? 0))));
      const arrow = to > from ? ' →' : to < from ? ' ←' : e.direction === 'right' || e.direction === 1 ? ' →' : e.direction === 'left' || e.direction === -1 ? ' ←' : '';
      if (e.reason === 'pull') {
        if (locale === 'pt-BR') {
          const withSkill = e.sourceSkillId ? ` com ${name(String(e.sourceSkillId), 'skill')}` : '';
          return `${actor} puxou ${target}${withSkill} por ( ${spaces} ) ${spaces === 1 ? 'casa' : 'casas'}.`;
        }
        const pulledBy = e.sourceSkillId ? `${actor}'s ${name(String(e.sourceSkillId), 'skill')}` : actor;
        return `${pulledBy} pulls ${target} for ( ${spaces} ) ${spaces === 1 ? 'space' : 'spaces'}.`;
      }
      if (e.reason === 'push' || e.reason === 'violent_shot_push') {
        if (pt) return `${actor} empurrou ${target} por ( ${spaces} ) ${spaces === 1 ? 'casa' : 'casas'}.`;
        const pushArrow = arrow === ' →' ? ' -->' : arrow === ' ←' ? ' <--' : '';
        return `${actor} pushes ${target} for ( ${spaces} ) ${spaces === 1 ? 'space' : 'spaces'}${pushArrow}.`;
      }
      const casas = `( ${spaces} ) ${spaces === 1 ? 'casa' : 'casas'}`, away = `( ${spaces} ) ${spaces === 1 ? 'space' : 'spaces'}`;
      if (e.reason === 'charge') return pt ? `${actor} correu ${casas} para cima de ${target}.` : `${actor} charges ${away} at ${target}.`;
      if (e.reason === 'blink') return pt ? `${actor} se teleportou para ${casas} de distância.` : `${actor} blinks ${away} away.`;
      if (e.reason === 'shove') return pt ? `${actor} tirou o corpo de ${target} do caminho.` : `${actor} moves ${target}'s body out of the way.`;
      if (e.reason === 'knockback') {
        const thrownBy = e.sourceSkillId ? name(String(e.sourceSkillId), 'skill') : '';
        if (pt) return thrownBy ? `${thrownBy} de ${actor} jogou ${target} ${casas} para trás.` : `${actor} jogou ${target} ${casas} para trás.`;
        return `${thrownBy ? `${actor}'s ${thrownBy}` : actor} throws ${target} ${away} back.`;
      }
      return pt ? `${actor} andou ${casas}${arrow}.` : `${actor} moves ( ${spaces} ) ${spaces === 1 ? 'space' : 'spaces'}${arrow}.`;
    }
    case 'servant_join': return pt ? `${actor} entrou na luta!` : `${actor} joins the fight!`;
    case 'ko': return pt ? `${actor} caiu!` : `${actor} is knocked out!`;
    case 'revive': return pt ? `${target} voltou à batalha!` : `${target} returns to battle!`;
    default: return `${actor}: ${String(e.action ?? 'battle event').replace(/_/g, ' ')}.`;
  }
}
/** Name of one side of a solo battle event; 'raid' is the helper that joined the main monster, 'servant' the character's own. */
export function battleSideName(side: string | undefined, names: { character: string; monster: string; raid?: string | null; servant?: string | null }): string {
  return side === 'character' ? names.character : side === 'servant' && names.servant ? names.servant : side === 'raid' ? names.raid ?? names.monster : names.monster;
}
export function battleEventTone(event: any): string {
  const e = { ...event, ...(event.payload ?? {}) };
  const foe = e.actor === 'monster' || e.actor === 'raid';
  if (foe && ['regen', 'sp_regen'].includes(e.action)) return 'foe-regen';
  if (['regen', 'sp_regen', 'revive'].includes(e.action) || Number(e.healAmount) > 0 && !Number(e.damage)) return 'healing';
  if (['attack', 'use_skill', 'splash', 'reflect', 'status_damage'].includes(e.action) && Number(e.damage) > 0) return foe ? 'incoming' : 'outgoing'; // my blows and my allies' (party) are outgoing
  // Its actor is whoever was being hit.
  if (e.action === 'damage_shared') return foe ? 'outgoing' : 'incoming';
  if (String(e.action).startsWith('status')) return 'status';
  if (['cast_start', 'use_skill', 'use_item', 'steal'].includes(e.action) || String(e.action).startsWith('flee')) return 'skill';
  return 'muted';
}
export function visibleBattleEvent(event: any): boolean {
  // The skill's own line already says it: `ground_start`, `channel_start` and a projectile's way are for the arena.
  if (['range_blocked', 'action_suppressed', 'ground_start', 'channel_start', 'projectile_start', 'projectile_end'].includes(event.action)) return false;
  // Already standing when the fight began: it was told when it was raised.
  if (event.action === 'servant_join') return Number(event.tick ?? 0) > 0;
  // The soul that takes its place has its own line.
  if (event.action === 'status_expire' && (event.replaced ?? event.payload?.replaced)) return false;
  // Ran its course, or its caster fell: `ground_end` and `ko` have their own lines.
  if (event.action === 'channel_end') return !['done', 'death'].includes(event.cause ?? event.payload?.cause);
  if (event.action !== 'regen' && event.action !== 'sp_regen') return true;
  const e = { ...event, ...(event.payload ?? {}) };
  return Number(e.hpGain ?? 0) > 0 || Number(e.spGain ?? 0) > 0 || Number(e.amount ?? 0) > 0;
}
