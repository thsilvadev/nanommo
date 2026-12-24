import type { GambitLine } from '../../../../core/game.models';
import { gambitToneOfScope } from './gambit-card-model';
import { isSelectorCondition, skillTargetOf } from '@nanommo/shared';
import { ELEMENT_NAMES } from '../../../../core/catalog.service';

export interface SentencePart { text: string; tone: 'plain' | 'ally' | 'foe' | 'value' }

export interface GambitSentenceContext {
  conditions: any[];
  skills: any[];
  items: any[];
  t: (en: string) => string;
  /** Optional localized status name; falls back to the id. */
  statusName?: (id: string) => string;
  /** Optional localized skill / item names (catalogue name, then id, without them). */
  skillName?: (id: string) => string;
  itemName?: (id: string) => string;
}

/**
 * One whole sentence per condition, so each language keeps its own word order and grammar (LocaleService holds the pt
 * ones). [..] is the scope word, coloured by its side; {value} is highlighted.
 */
export function gambitConditionTemplate(def: { id: string; label?: string; scope?: string }, params: any): string {
  const scope = def.scope === 'Self' ? '[Self]' : def.scope === 'Ally' ? '[Ally]' : '[Foe]';
  const resource = /_(hp|sp)$/.exec(def.id);
  if (/^(self|ally|foe)_(hp|sp)$/.test(def.id) && resource) return `When ${scope} ${resource[1].toUpperCase()} ${params?.comparator === 'gt' ? 'above' : 'below'} {value}`;
  const ko = params?.status === 'ko';
  if (def.id.endsWith('_has_status')) return `When ${scope} ${ko ? 'is KO' : 'has {value}'}`;
  if (def.id.endsWith('_missing_status')) return `When ${scope} ${ko ? 'is not KO' : 'does not have {value}'}`;
  if (def.id === 'self_surrounded') return 'When {value} or more foes are next to [Self]';
  if (def.id === 'foe_in_range') return 'When [Foe] is at range {value}';
  if (def.id === 'foe_element_weak') return 'When [Foe] {value}-weak';
  // Conditions without parameters: the catalogue label without its "Scope: " prefix.
  return `When ${scope} ${String(def.label ?? def.id).replace(/^[^:]*:\s*/, '')}`;
}

/**
 * What a Foe or Ally condition says about one subject, so two of them name it once ("a Foe with 3 Freeze and below 30%
 * HP"). Selectors are said as the pick among those left by the other condition.
 */
export function gambitPredicateTemplate(def: { id: string; label?: string }, params: any): string {
  const resource = /_(hp|sp)$/.exec(def.id);
  if (/^(ally|foe)_(hp|sp)$/.test(def.id) && resource) return `${params?.comparator === 'gt' ? 'above' : 'below'} {value} ${resource[1].toUpperCase()}`;
  const ko = params?.status === 'ko';
  if (def.id.endsWith('_has_status')) return ko ? 'knocked out' : 'with {value}';
  if (def.id.endsWith('_missing_status')) return ko ? 'not knocked out' : 'without {value}';
  if (def.id === 'foe_in_range') return 'at range {value}';
  if (def.id === 'foe_element_weak') return 'weak to {value}';
  if (def.id === 'foe_party_leader_target') return "that is the leader's target";
  if (def.id === 'foe_not_targeted_by_ally') return 'that no ally is targeting';
  if (def.id === 'ally_targeted_by_foe') return 'targeted by a foe';
  if (def.id === 'ally_targeted_by_ally') return 'targeted by another ally';
  if (def.id === 'foe_targeting_leader') return 'targeting the leader';
  if (def.id === 'foe_targeting_self') return 'targeting you';
  const name = String(def.label ?? def.id).replace(/^[^:]*:\s*/, '');
  if (isSelectorCondition(def.id)) return `picking the ${name}`;
  return name.replace(/^is /, '');
}

/** Readable line, e.g. "When Foe HP below 30%, use Fire Bolt rank 2". Every fixed word goes through `t`. */
export function gambitLineSentence(line: GambitLine, ctx: GambitSentenceContext): SentencePart[] {
  const { t } = ctx;
  const parts: SentencePart[] = [];
  const plain = (text: string) => { if (text) parts.push({ text, tone: 'plain' }); };
  const fill = (template: string, values: Record<string, string>, tone: SentencePart['tone'] = 'plain') => {
    for (const piece of template.split(/(\[[^\]]+\]|\{\w+\})/)) {
      if (piece.startsWith('[')) parts.push({ text: piece.slice(1, -1), tone });
      else if (piece.startsWith('{')) parts.push({ text: values[piece.slice(1, -1)] ?? '', tone: 'value' });
      else plain(piece);
    }
  };

  const conditions: any[] = line.conditions ?? [];
  const defs = conditions.map(cond => ctx.conditions.find(c => c.id === cond.id));
  const valueOf = (def: any, p: any): string => def.id === 'foe_element_weak' ? t(String(p.element ?? ''))
    : /_status$/.test(def.id) ? (Number(p.stacks) > 1 ? p.stacks + ' ' : '') + (ctx.statusName?.(String(p.status)) ?? String(p.status))
    : `${p.value ?? 0}${p.unit === 'percent' ? '%' : ''}`;
  const always = !conditions.length || conditions.every(cond => cond.id === 'always');
  const shared = conditions.length === 2 && defs[0]?.scope === defs[1]?.scope && (defs[0]?.scope === 'Foe' || defs[0]?.scope === 'Ally');
  if (always) {
    plain(t('Always') + ' ');
  } else if (shared) {
    // One foe or ally meets both: name it once. A selector goes last, as the pick among those left.
    const order = isSelectorCondition(conditions[0].id) ? [1, 0] : [0, 1];
    const picks = isSelectorCondition(conditions[order[1]].id);
    const scope = defs[0]!.scope!;
    const article = scope === 'Ally' ? 'an' : 'a';
    const frame = t(`When there is ${article} [${scope}] {first}${picks ? ',' : ' and'} {second}`);
    for (const piece of frame.split(/(\{first\}|\{second\})/)) {
      if (piece !== '{first}' && piece !== '{second}') { fill(piece, {}, gambitToneOfScope(scope)); continue; }
      const i = order[piece === '{first}' ? 0 : 1];
      const p = conditions[i].params ?? conditions[i];
      fill(t(gambitPredicateTemplate(defs[i]!, p)), { value: valueOf(defs[i], p) });
    }
    plain(', ');
  } else {
    conditions.forEach((cond, i) => {
      if (i > 0) plain(' ' + t('and') + ' ');
      // The second condition goes on in lower case: "… and when …".
      const joined = (sentence: string) => i > 0 ? sentence.charAt(0).toLowerCase() + sentence.slice(1) : sentence;
      const def = defs[i];
      // Legacy/unknown condition (upon_death, ...): no scope word.
      if (!def) return fill(joined(t('When [Special condition]')), {}, 'foe');
      const p = cond.params ?? cond;
      fill(joined(t(gambitConditionTemplate(def, p))), { value: valueOf(def, p) }, gambitToneOfScope(def.scope));
    });
    plain(', ');
  }

  const action: any = line.action;
  const params = action?.params ?? {};
  const kind = action?.id ?? action?.type;
  if (kind === 'use_skill') {
    const id = params.skillId ?? action.skillId;
    const rank = params.skillRank ?? action.skillRank;
    const skill = ctx.skills.find(s => s.id === id);
    const name = id != null && ctx.skillName ? ctx.skillName(String(id)) : skill?.name ?? String(id ?? '');
    // A rank that is an element (Elemental Infusion), and a skill the line aims by itself (Time Rune).
    const element = ELEMENT_NAMES[skill?.effect?.elementByRank?.[Number(rank) - 1]];
    const on = skill?.targets ? ({ self: ' on yourself', ally: ' on an ally', foe: ' on a foe' } as Record<string, string>)[skillTargetOf(skill, params.target, conditions)!] : '';
    fill(t((element ? 'use {name}: {element}' : rank !== undefined ? 'use {name} rank {rank}' : 'use {name}') + on), { name, rank: String(rank), element: element ? t(element) : '' });
  } else if (kind === 'use_item') {
    const id = params.itemId ?? action.itemId;
    fill(t('use {name}'), { name: id != null && ctx.itemName ? ctx.itemName(String(id)) : ctx.items.find(i => i.id === id)?.name ?? String(id ?? '') });
  } else {
    plain(t('gambit.attack'));
  }
  return parts;
}
