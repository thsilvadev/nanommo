import type { GambitLine } from '../../../../core/game.models';

export type GambitCardGroup = 'attack' | 'cast';
/** ally = blue (Self/Ally scope), foe = red (Foe scope and anything unknown/legacy). */
export type GambitCardTone = 'ally' | 'foe';

export interface GambitCard {
  id: string;
  index: number;
  group: GambitCardGroup;
  tone: GambitCardTone;
  action: 'attack' | 'use_skill' | 'use_item';
  skillId?: string;
  itemId?: string;
  icon: string | null;
  enabled: boolean;
  warning: string;
  line: GambitLine;
}

export interface GambitCardContext {
  conditions: Array<{ id: string; scope: string }>;
  iconOf: (action: GambitLine['action']) => string | null;
  warning: (line: GambitLine) => string;
}

export function gambitToneOfScope(scope: string | undefined): GambitCardTone {
  return scope === 'Self' || scope === 'Ally' ? 'ally' : 'foe';
}

/** Red as soon as one condition looks at a foe (or is unknown/legacy). */
export function gambitToneOf(line: GambitLine, conditions: Array<{ id: string; scope: string }>): GambitCardTone {
  const tones = (line.conditions ?? []).map(cond => gambitToneOfScope(conditions.find(c => c.id === cond.id)?.scope));
  return tones.length && tones.every(tone => tone === 'ally') ? 'ally' : 'foe';
}

export function buildGambitCards(lines: GambitLine[], ctx: GambitCardContext): GambitCard[] {
  return [...lines]
    .sort((a, b) => a.priority - b.priority)
    .map((line, index) => {
      const action: any = line.action;
      const params = action?.params ?? {};
      const type = action?.id ?? action?.type;
      const kind: GambitCard['action'] = type === 'use_skill' || type === 'use_item' ? type : 'attack';
      return {
        id: line.id ?? 'idx:' + index,
        index,
        group: kind === 'attack' ? 'attack' : 'cast',
        tone: gambitToneOf(line, ctx.conditions),
        action: kind,
        skillId: kind === 'use_skill' ? (params.skillId ?? action.skillId) : undefined,
        itemId: kind === 'use_item' ? (params.itemId ?? action.itemId) : undefined,
        icon: ctx.iconOf(line.action),
        enabled: line.enabled !== false,
        warning: ctx.warning(line),
        line
      };
    });
}
