import { conditionScopeOf, legacyItemTarget, lineTargetSide, skillTargetOf } from '@nanommo/shared';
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
  skills?: Array<{ id: string; target?: string; targets?: readonly string[] }>;
  iconOf: (action: GambitLine['action']) => string | null;
  warning: (line: GambitLine) => string;
}

export function gambitToneOfScope(scope: string | undefined): GambitCardTone {
  return scope === 'Self' || scope === 'Ally' ? 'ally' : 'foe';
}

/**
 * The side that colours a line, in the arena and in the editor: its first Ally or Foe condition, else its own; a line
 * that looks at both an ally and a foe takes the side its action lands on.
 */
export function gambitLineScope(line: GambitLine, conditions: Array<{ id: string; scope: string }>, skills: Array<{ id: string; target?: string; targets?: readonly string[] }> = []): string | undefined {
  const rows: any[] = line.conditions ?? [];
  const scopes = rows.map(row => conditions.find(c => c.id === row.id)?.scope);
  const first = scopes.find(scope => scope === 'Ally' || scope === 'Foe') ?? scopes[0];
  if (!scopes.includes('Ally') || !scopes.includes('Foe')) return first;
  const action: any = line.action;
  const params = action?.params ?? {};
  const skillId = params.skillId ?? action?.skillId;
  const side = lineTargetSide(action?.id ?? action?.type, rows, {
    itemTarget: params.target ?? action?.target ?? legacyItemTarget(rows.map(row => String(row.id)), undefined),
    skillTarget: skillTargetOf(skills.find(skill => skill.id === skillId), params.target, rows),
  }) ?? conditionScopeOf(rows.find(row => conditionScopeOf(row.id) !== 'self')?.id);
  return side === 'self' ? 'Self' : side === 'ally' ? 'Ally' : 'Foe';
}

export function gambitToneOf(line: GambitLine, conditions: Array<{ id: string; scope: string }>, skills?: Array<{ id: string; target?: string; targets?: readonly string[] }>): GambitCardTone {
  return gambitToneOfScope(gambitLineScope(line, conditions, skills));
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
        tone: gambitToneOf(line, ctx.conditions, ctx.skills),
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
