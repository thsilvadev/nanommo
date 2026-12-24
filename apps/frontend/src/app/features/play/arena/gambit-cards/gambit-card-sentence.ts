import type { GambitLine } from '../../../../core/game.models';
import { gambitToneOfScope } from './gambit-card-model';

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
  const always = !conditions.length || conditions.every(cond => cond.id === 'always');
  if (always) {
    plain(t('Always') + ' ');
  } else {
    conditions.forEach((cond, i) => {
      if (i > 0) plain(' ' + t('and') + ' ');
      // The second condition goes on in lower case: "… and when …".
      const joined = (sentence: string) => i > 0 ? sentence.charAt(0).toLowerCase() + sentence.slice(1) : sentence;
      const def = ctx.conditions.find(c => c.id === cond.id);
      // Legacy/unknown condition (upon_death, ...): no scope word.
      if (!def) return fill(joined(t('When [Special condition]')), {}, 'foe');
      const p = cond.params ?? cond;
      const value = def.id === 'foe_element_weak' ? t(String(p.element ?? ''))
        : /_status$/.test(def.id) ? (Number(p.stacks) > 1 ? p.stacks + ' ' : '') + (ctx.statusName?.(String(p.status)) ?? String(p.status))
        : `${p.value ?? 0}${p.unit === 'percent' ? '%' : ''}`;
      fill(joined(t(gambitConditionTemplate(def, p))), { value }, gambitToneOfScope(def.scope));
    });
    plain(', ');
  }

  const action: any = line.action;
  const params = action?.params ?? {};
  const kind = action?.id ?? action?.type;
  if (kind === 'use_skill') {
    const id = params.skillId ?? action.skillId;
    const rank = params.skillRank ?? action.skillRank;
    const name = id != null && ctx.skillName ? ctx.skillName(String(id)) : ctx.skills.find(s => s.id === id)?.name ?? String(id ?? '');
    fill(t(rank !== undefined ? 'use {name} rank {rank}' : 'use {name}'), { name, rank: String(rank) });
  } else if (kind === 'use_item') {
    const id = params.itemId ?? action.itemId;
    fill(t('use {name}'), { name: id != null && ctx.itemName ? ctx.itemName(String(id)) : ctx.items.find(i => i.id === id)?.name ?? String(id ?? '') });
  } else {
    plain(t('gambit.attack'));
  }
  return parts;
}
