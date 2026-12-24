import { TestBed } from '@angular/core/testing';
import { LocaleService } from '../../../../core/locale.service';
import { gambitConditionTemplate, gambitLineSentence } from './gambit-card-sentence';
import type { GambitLine } from '../../../../core/game.models';

const conditions = [
  { id: 'foe_hp', scope: 'Foe', label: 'Foe: HP …' }, { id: 'self_hp', scope: 'Self', label: 'Self: HP …' },
  { id: 'foe_in_range', scope: 'Foe', label: 'Foe: in range' },
];
const skills = [{ id: 'fire_bolt', name: 'Fire Bolt' }];
const items = [{ id: 'potion', name: 'Potion' }];
const attack = { id: 'attack' };
const fire = { id: 'use_skill', params: { skillId: 'fire_bolt' } };
const make = (condition: any, action: any = fire) => ({ priority: 1, conditions: condition ? [condition] : [], action }) as unknown as GambitLine;
const text = (line: GambitLine, ctx: any) => gambitLineSentence(line, ctx).map(p => p.text).join('');

describe('gambitLineSentence', () => {
  const en = { conditions, skills, items, t: (s: string) => s };
  const hp = make({ id: 'foe_hp', params: { comparator: 'lt', unit: 'percent', value: 30 } }, { id: 'use_skill', params: { skillId: 'fire_bolt', skillRank: 2 } });

  it('colors the scope word, value, skill name and rank', () => {
    const parts = gambitLineSentence(hp, en);
    expect(parts.map(p => p.text).join('')).toBe('When Foe HP below 30%, use Fire Bolt rank 2');
    for (const part of [{ text: 'Foe', tone: 'foe' }, { text: '30%', tone: 'value' }, { text: 'Fire Bolt', tone: 'value' }, { text: '2', tone: 'value' }]) expect(parts).toContain(part as any);
    expect(gambitLineSentence(make({ id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 5 } }), en)).toContain({ text: 'Self', tone: 'ally' });
  });
  it('names the element of Elemental Infusion and who Time Rune is for', () => {
    const rune = [{ id: 'elemental_infusion', name: 'Elemental Infusion', effect: { elementByRank: ['fire', 'water', 'earth', 'wind'] } }, { id: 'time_rune', name: 'Time Rune', target: 'any', targets: ['self', 'ally', 'foe'] }];
    const said = (params: object) => gambitLineSentence(make({ id: 'foe_hp', params: { comparator: 'lt', unit: 'percent', value: 30 } }, { id: 'use_skill', params }), { ...en, skills: rune }).map((p) => p.text).join('').split(', ')[1];
    expect(said({ skillId: 'elemental_infusion', skillRank: 2 })).toBe('use Elemental Infusion: Water');
    expect(said({ skillId: 'time_rune', skillRank: 2, target: 'self' })).toBe('use Time Rune rank 2 on yourself');
    expect(said({ skillId: 'time_rune', target: 'ally' })).toBe('use Time Rune on an ally');
    expect(said({ skillId: 'time_rune' })).withContext('a line without a target follows its condition').toBe('use Time Rune on a foe');
  });
  it('says the range is exact, as the engine checks it', () => {
    expect(text(make({ id: 'foe_in_range', params: { value: '3' } }), en)).toBe('When Foe is at range 3, use Fire Bolt');
  });
  it('names skills and items through the given localized names, falling back to the catalogue name', () => {
    const named = { ...en, skillName: (id: string) => 'loc:' + id, itemName: (id: string) => 'loc:' + id };
    const potion = make(null, { id: 'use_item', params: { itemId: 'potion' } });
    expect(gambitLineSentence(hp, named)).toContain({ text: 'loc:fire_bolt', tone: 'value' });
    expect(gambitLineSentence(potion, named)).toContain({ text: 'loc:potion', tone: 'value' });
    expect(gambitLineSentence(potion, en)).toContain({ text: 'Potion', tone: 'value' });
  });

  describe('in Portuguese', () => {
    let pt: any;
    beforeEach(async () => {
      const locale = TestBed.inject(LocaleService);
      spyOn(locale, 'locale').and.returnValue('pt-BR');
      const catalog = await fetch('/data/gambit_catalog.json').then(r => r.json());
      pt = { conditions: catalog.conditions, skills, items, t: (s: string) => locale.t(s), statusName: () => 'Poison' };
    });

    it('reads like something a person would say', () => {
      const cases: Array<[any, any, string]> = [
        [{ id: 'foe_in_range', params: { value: '0' } }, fire, 'Quando um Inimigo estiver a 0 de distância, usar Fire Bolt'],
        [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 30 } }, { id: 'use_item', params: { itemId: 'potion' } }, 'Quando seu HP estiver abaixo de 30%, usar Potion'],
        [{ id: 'self_missing_status', params: { status: 'poison' } }, fire, 'Quando você estiver sem Poison, usar Fire Bolt'],
        [{ id: 'ally_has_status', params: { status: 'ko' } }, fire, 'Quando um Aliado estiver nocauteado, usar Fire Bolt'],
        [{ id: 'foe_element_weak', params: { element: 'fire' } }, fire, 'Quando um Inimigo tiver fraqueza a fogo, usar Fire Bolt'],
        [{ id: 'foe_nearest', params: {} }, attack, 'Mirando o Inimigo mais próximo, atacar'],
        [{ id: 'upon_death', params: {} }, fire, 'Quando uma condição especial for atendida, usar Fire Bolt'],
        [{ id: 'always', params: {} }, attack, 'Sempre atacar'],
        [null, attack, 'Sempre atacar'],
      ];
      for (const [condition, action, expected] of cases) expect(text(make(condition, action), pt)).toBe(expected);
    });

    it('has its own sentence for every condition of the catalogue', () => {
      const seen: string[] = [];
      for (const def of pt.conditions) {
        for (const params of [{ comparator: 'lt', value: 1, status: 'poison', element: 'fire' }, { comparator: 'gt', value: 1, status: 'ko', element: 'holy' }]) {
          const template = gambitConditionTemplate(def, params);
          expect(pt.t(template)).withContext(template).not.toBe(template);
          expect(/\{value\}/.test(pt.t(template))).withContext(template).toBe(/\{value\}/.test(template));
          seen.push(text(make({ id: def.id, params }), pt));
        }
      }
      expect(seen.length).toBeGreaterThan(70);
      expect(seen.filter(s => /\b(When|Foe|Ally|Self|MP)\b|[[\]{}]/.test(s))).toEqual([]);
    });
  });
});
