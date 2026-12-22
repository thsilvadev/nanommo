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

/** Readable line, e.g. "When Foe HP below 30%, use Fire Bolt rank 2". Every fixed word goes through `t`. */
export function gambitLineSentence(line: GambitLine, ctx: GambitSentenceContext): SentencePart[] {
  const { t } = ctx;
  const parts: SentencePart[] = [];
  const plain = (text: string) => parts.push({ text, tone: 'plain' });
  const value = (text: string) => parts.push({ text, tone: 'value' });
  const status = (id: string) => ctx.statusName?.(id) ?? id;

  const conditions = line.conditions ?? [];
  if (!conditions.length) {
    plain(t('Always'));
  } else {
    plain(t('When') + ' ');
    conditions.forEach((cond: any, i: number) => {
      if (i > 0) plain(' ' + t('and') + ' ');
      const def = ctx.conditions.find(c => c.id === cond.id);
      if (!def) {
        // Legacy/unknown condition (always, upon_death, ...): no scope word.
        parts.push({ text: t(cond.id === 'always' ? 'Always' : 'Special condition'), tone: 'foe' });
        return;
      }
      const tone = gambitToneOfScope(def.scope);
      const scopeWord = def.scope === 'Self' ? 'Self' : def.scope === 'Ally' ? 'Ally' : 'Foe';
      const p = cond.params ?? cond;
      parts.push({ text: t(scopeWord), tone });
      const m = /^(self|ally|foe)_(hp|sp)$/.exec(def.id);
      if (m) {
        const unit = p.unit === 'percent' ? '%' : '';
        plain(' ' + m[2].toUpperCase() + ' ' + t(p.comparator === 'gt' ? 'above' : 'below') + ' ');
        value(`${p.value ?? 0}${unit}`);
      } else if (/_has_status$/.test(def.id)) {
        plain(' ' + t('has') + ' '); value(status(String(p.status)));
      } else if (/_missing_status$/.test(def.id)) {
        plain(' ' + t('does not have') + ' '); value(status(String(p.status)));
      } else if (def.id === 'foe_in_range') {
        plain(' ' + t('within range') + ' '); value(String(p.value ?? ''));
      } else if (def.id === 'foe_element_weak') {
        plain(' '); value(t(String(p.element ?? ''))); plain('-' + t('weak'));
      } else {
        // Static conditions: reuse the catalogue label without its "Scope: " prefix.
        plain(' ' + t(String(def.label ?? def.id).replace(/^[^:]*:\s*/, '')));
      }
    });
  }
  plain(', ');

  const action: any = line.action;
  const params = action?.params ?? {};
  const kind = action?.id ?? action?.type;
  if (kind === 'use_skill') {
    const id = params.skillId ?? action.skillId;
    const rank = params.skillRank ?? action.skillRank;
    plain(t('use') + ' ');
    value(id != null && ctx.skillName ? ctx.skillName(String(id)) : ctx.skills.find(s => s.id === id)?.name ?? String(id ?? ''));
    if (rank !== undefined) { plain(' ' + t('rank') + ' '); value(String(rank)); }
  } else if (kind === 'use_item') {
    const id = params.itemId ?? action.itemId;
    plain(t('use') + ' ');
    value(id != null && ctx.itemName ? ctx.itemName(String(id)) : ctx.items.find(i => i.id === id)?.name ?? String(id ?? ''));
  } else {
    plain(t('attack'));
  }
  return parts;
}
