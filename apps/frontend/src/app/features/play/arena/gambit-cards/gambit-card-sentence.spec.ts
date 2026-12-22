import { gambitLineSentence } from './gambit-card-sentence';
import type { GambitLine } from '../../../../core/game.models';

const conditions = [
  { id: 'foe_hp', scope: 'Foe', label: 'Foe: HP …' }, { id: 'self_hp', scope: 'Self', label: 'Self: HP …' },
  { id: 'foe_nearest', scope: 'Foe', label: 'Foe: nearest' }, { id: 'self_has_status', scope: 'Self', label: 'Self: Status = …' }
];
const skills = [{ id: 'fire_bolt', name: 'Fire Bolt' }];
const items = [{ id: 'potion', name: 'Potion' }];
const t = (s: string) => 'pt:' + s;

describe('gambitLineSentence', () => {
  const line = {
    priority: 1,
    conditions: [{ id: 'foe_hp', params: { comparator: 'lt', unit: 'percent', value: 30 } }],
    action: { id: 'use_skill', params: { skillId: 'fire_bolt', skillRank: 2 } }
  } as unknown as GambitLine;

  it('colors the scope word, value, skill name and rank', () => {
    const parts = gambitLineSentence(line, { conditions, skills, items, t });
    expect(parts).toContain({ text: 'pt:Foe', tone: 'foe' });
    expect(parts).toContain({ text: '30%', tone: 'value' });
    expect(parts).toContain({ text: 'Fire Bolt', tone: 'value' });
    expect(parts).toContain({ text: '2', tone: 'value' });
  });
  it('names skills and items through the given localized names, falling back to the catalogue name', () => {
    const named = { conditions, skills, items, t, skillName: (id: string) => 'loc:' + id, itemName: (id: string) => 'loc:' + id };
    expect(gambitLineSentence(line, named)).toContain({ text: 'loc:fire_bolt', tone: 'value' });
    const itemLine = { ...line, action: { id: 'use_item', params: { itemId: 'potion' } } } as unknown as GambitLine;
    expect(gambitLineSentence(itemLine, named)).toContain({ text: 'loc:potion', tone: 'value' });
    expect(gambitLineSentence(itemLine, { conditions, skills, items, t })).toContain({ text: 'Potion', tone: 'value' });
  });
  it('uses ally tone for Self', () => {
    const l = { ...line, conditions: [{ id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 5 } }] } as GambitLine;
    expect(gambitLineSentence(l, { conditions, skills, items, t })[1]).toEqual({ text: 'pt:Self', tone: 'ally' });
  });
  it('renders legacy and unknown conditions without a scope word', () => {
    const mk = (id: string) => ({ priority: 1, conditions: [{ id, params: {} }], action: { id: 'attack' } }) as unknown as GambitLine;
    const ctx = { conditions, skills, items, t };
    expect(gambitLineSentence(mk('always'), ctx).map(p => p.text)).toEqual(['pt:When ', 'pt:Always', ', ', 'pt:attack']);
    expect(gambitLineSentence(mk('upon_death'), ctx).map(p => p.text)).toEqual(['pt:When ', 'pt:Special condition', ', ', 'pt:attack']);
  });
  it('translates every fixed fragment', () => {
    const lines = [
      line,
      { priority: 1, conditions: [{ id: 'foe_nearest', params: {} }], action: { id: 'attack' } },
      { priority: 1, conditions: [{ id: 'self_has_status', params: { status: 'burn' } }], action: { id: 'use_item', params: { itemId: 'potion' } } },
      { priority: 1, conditions: [], action: { id: 'attack' } }
    ] as unknown as GambitLine[];
    for (const l of lines) {
      for (const p of gambitLineSentence(l, { conditions, skills, items, t, statusName: s => s })) {
        if (p.tone === 'value') continue;
        const letters = p.text.replace(/pt:/g, '').match(/[A-Za-z]/);
        expect(!letters || p.text.startsWith('pt:') || p.text.startsWith(' pt:') || p.text.includes('pt:')).withContext(p.text).toBeTrue();
        expect(p.text.replace(/pt:[A-Za-z' ]+/g, '').replace(/\b(HP|SP)\b/g, '').match(/[A-Za-z]/)).withContext(p.text).toBeNull();
      }
    }
  });
});
