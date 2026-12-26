import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { LocaleService } from '../../core/locale.service';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { PartyStore } from '../../core/party.store';
import { ApiService } from '../../core/api.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { gambitLineSentence } from '../play/arena/gambit-cards/gambit-card-sentence';
import { gambitToneOf } from '../play/arena/gambit-cards/gambit-card-model';
import { GambitEditorComponent } from './gambit-editor.component';

describe('GambitEditorComponent — two conditions per line', () => {
  let catalog: any;
  const items: any[] = [
    { id: 'mega_elixir', name: 'Mega Elixir', type: 'consumable', effect: { type: 'heal_hp_sp' } },
    { id: 'super_tonic_sapupema_tea', name: 'Tea', type: 'consumable', effect: { type: 'revive_ally' } },
  ];
  const skills = [
    { id: 'blizzard', name: 'Blizzard', kind: 'active', category: 'staff', target: 'foe' },
    { id: 'heal', name: 'Heal', kind: 'active', category: 'staff', target: 'ally' },
    { id: 'ward', name: 'Ward', kind: 'active', category: 'staff', target: 'self' },
    { id: 'light', name: 'Light', kind: 'active', category: 'staff', target: 'any' },
    { id: 'life_blow', name: 'Life Blow', kind: 'active', category: 'staff', target: 'ally', effect: { type: 'revive_skill' } },
    { id: 'martyr', name: 'Martyr', kind: 'active', category: 'staff', target: 'party', effect: { type: 'party_heal' } },
    { id: 'necromastery', name: 'Necromastery', kind: 'active', category: 'staff', target: 'foe', effect: { type: 'capture_soul' } },
  ];
  beforeAll(async () => { catalog = await fetch('/data/gambit_catalog.json').then(r => r.json()); });

  async function mount(line: any, locale: 'en-US' | 'pt-BR' = 'en-US', options: () => Promise<any> = async () => ({ twoConditions: true })) {
    const page = { id: 'p', slotIndex: 0, title: 'Page', lines: [line] };
    const empty = () => [];
    TestBed.configureTestingModule({
      imports: [GambitEditorComponent],
      providers: [
        { provide: ApiService, useValue: { get: (path: string) => ({ toPromise: () => path === '/gambits/options' ? options() : Promise.reject(new Error(path)) }) } },
        { provide: CombatActionsStore, useValue: { serverActions: signal([]), feedback: signal([]), busy: () => false, page: () => null, acknowledge: () => undefined } },
        { provide: PartyStore, useValue: { actions: signal([]) } },
        { provide: CharacterStore, useValue: { character: () => ({ level: 9, knownItemIds: items.map(i => i.id), activeGambitPageId: 'p' }) } },
        { provide: InventoryStore, useValue: { items: empty, equipment: empty, load: async () => undefined } },
        { provide: BrowserNotificationsService, useValue: { hasAcknowledged: () => true, acknowledge: async () => undefined } },
        { provide: CatalogService, useValue: { gambits: () => catalog, items: () => items, skills: () => skills, item: (id: string) => items.find(i => i.id === id), statusEffect: (id: string) => ({ name: id, stackable: id === 'freeze' || id === 'bleed', maxStacks: id === 'freeze' ? 3 : id === 'bleed' ? 5 : undefined }), load: async () => undefined } },
      ],
    });
    spyOn(TestBed.inject(LocaleService), 'locale').and.returnValue(locale);
    const fixture = TestBed.createComponent(GambitEditorComponent);
    const editor = fixture.componentInstance;
    spyOn(editor, 'load').and.resolveTo();
    editor.pages.set([page as any]);
    editor.mastery.set([{ weaponType: 'staff', skillRanks: { blizzard: 1, heal: 1, ward: 1, light: 1 } }]);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    return { fixture, editor, line: page.lines[0], el: fixture.nativeElement as HTMLElement };
  }
  const hp = (scope: string) => ({ id: `${scope}_hp`, params: { comparator: 'lt', unit: 'percent', value: 30 } });
  const line = (conditions: any[], action: any = { id: 'attack' }) => ({ priority: 1, conditions, action, enabled: true });
  const blocks = (el: HTMLElement) => el.querySelectorAll('.condition-block').length;

  it('adds a second condition with "+ And" and removes it again', async () => {
    const { fixture, el, line: l } = await mount(line([hp('foe')]));
    expect(blocks(el)).toBe(1);
    const add = el.querySelector<HTMLButtonElement>('.add-condition')!;
    expect(add.textContent!.trim()).toBe('+ And');
    add.click(); fixture.detectChanges();
    expect(blocks(el)).toBe(2);
    expect(l.conditions.length).toBe(2);
    expect(el.querySelector('.add-condition')).toBeNull();
    el.querySelector<HTMLButtonElement>('.remove-condition')!.click(); fixture.detectChanges();
    expect(l.conditions).toEqual([hp('foe')]);
  });

  it('offers "+ And" only when the server allows it; a saved second condition can still be taken off', async () => {
    for (const options of [async () => ({ twoConditions: false }), async () => null, () => Promise.reject(new Error('offline'))]) {
      const { fixture, el, line: l } = await mount(line([hp('foe'), hp('self')]), 'en-US', options);
      expect(blocks(el)).toBe(2);
      el.querySelector<HTMLButtonElement>('.remove-condition')!.click(); fixture.detectChanges();
      expect(l.conditions).toEqual([hp('foe')]);
      expect(el.querySelector('.add-condition')).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('says "+ E" in Portuguese', async () => {
    const { el } = await mount(line([hp('foe')]), 'pt-BR');
    expect(el.querySelector('.add-condition')!.textContent!.trim()).toBe('+ E');
  });

  it('speaks Portuguese in the action menu, the skill list and the item list', async () => {
    const texts = (el: Element | null) => Array.from(el!.querySelectorAll('option')).map(o => o.textContent!.trim());
    const { fixture, editor, el, line: l } = await mount(line([hp('foe')], { id: 'use_skill', params: { skillId: 'blizzard', skillRank: 3 } }), 'pt-BR');
    expect(texts(el.querySelector('.action-block select'))).toEqual(['Atacar o alvo atual', 'Usar habilidade...', 'Usar item no inimigo...', 'Usar item em mim...']);
    expect(texts(el.querySelector('.skill-rank-selector'))).toEqual(['Escolha a habilidade...', 'Blizzard nv. 1', 'Ward nv. 1', 'Light nv. 1', 'Blizzard nv. 3 (indisponível)']);
    editor.changeAction(l, 'use_item:self'); fixture.detectChanges();
    expect(texts(el.querySelector('.action-block .param-row select'))[0]).toBe('Escolha o item...');
    expect(editor.actionChoicesForLine(line([hp('ally')])).map(a => a.label)).toContain('Usar item no aliado...');
  });

  it('keeps both conditions when it prepares the page to be saved', async () => {
    const { editor, line: l } = await mount(line([{ id: 'foe_has_status', params: { status: 'freeze', stacks: 3 } }, hp('foe')]));
    editor.normalizeLegacyLines();
    expect(l.conditions.map((c: any) => c.id)).toEqual(['foe_has_status', 'foe_hp']);
  });

  it('offers no second condition on a KO line, and no KO status once there are two', async () => {
    const ko = await mount(line([{ id: 'self_has_status', params: { status: 'ko' } }], { id: 'use_item', params: { target: 'self' } }));
    expect(ko.el.querySelector('.add-condition')).toBeNull();
    const status = catalog.conditions.find((c: any) => c.id === 'self_has_status').params[0];
    const self = { id: 'self_has_status', params: {} };
    expect(ko.editor.specValues(status, line([hp('foe'), self]), self)).not.toContain('ko');
    expect(ko.editor.specValues(status, line([self]), self)).toContain('ko');
  });

  it('offers only one lowest/highest/nearest/furthest condition per line', async () => {
    const { editor } = await mount(line([hp('foe')]));
    const l = line([{ id: 'foe_nearest', params: {} }, hp('foe')]);
    expect(editor.conditionsForScope('Foe', l, 1).map((c: any) => c.id)).not.toContain('foe_lowest_hp');
    expect(editor.conditionsForScope('Foe', l, 0).map((c: any) => c.id)).toContain('foe_lowest_hp');
  });

  it('offers skills and items of either side', async () => {
    const { editor } = await mount(line([hp('foe')]));
    const both = line([hp('self'), hp('foe')], { id: 'use_skill', params: {} });
    expect(editor.skillOptions(both).map((s: any) => s.id)).toEqual(['blizzard', 'ward', 'light']);
    expect(editor.itemTargetsForLine(both)).toEqual(['foe', 'self']);
    expect(editor.conditionScope(both)).toBe('Foe');
    const allyFoe = line([hp('ally'), hp('foe')], { id: 'use_item', params: { target: 'foe', itemId: 'mega_elixir' } });
    expect(editor.itemTargetsForLine(allyFoe)).toEqual(['ally', 'self', 'foe']);
    expect(editor.itemOptionsForLine(allyFoe).map((i: any) => i.id)).toEqual(['mega_elixir']);
  });

  it('does not offer attack with "cannot attack", and moves the line off it', async () => {
    const { editor, line: l } = await mount(line([hp('foe')]));
    editor.changeCondition(l as any, 0, 'self_cannot_attack');
    expect(l.action.id).toBe('use_skill');
    expect(editor.actionChoicesForLine(l).map((c: any) => c.key)).not.toContain('attack');
  });

  it('asks for stacks only of a status that stacks, and starts "surrounded" at 2', async () => {
    const { editor, line: l } = await mount(line([{ id: 'foe_has_status', params: { status: 'freeze' } }]));
    const names = () => editor.paramSpecs(l.conditions[0], 'condition', l).map((s: any) => s.name);
    expect(names()).toEqual(['status', 'stacks']);
    editor.setParam(l.conditions[0], 'stacks', 3);
    editor.setParam(l.conditions[0], 'status', 'stun');
    expect(names()).toEqual(['status']);
    expect(l.conditions[0].params).toEqual({ status: 'stun' });
    editor.changeCondition(l as any, 0, 'self_surrounded');
    expect(l.conditions[0]).toEqual({ id: 'self_surrounded', params: { value: 2 } });
  });

  it('speaks Portuguese in the condition dropdown and its parameters', async () => {
    const { el } = await mount(line([{ id: 'foe_has_status', params: { status: 'freeze' } }, { id: 'self_hp', params: { comparator: 'lt', unit: 'value', value: 1 } }]), 'pt-BR');
    const locale = TestBed.inject(LocaleService);
    for (const def of catalog.conditions) expect(locale.t(def.label)).withContext(def.id).not.toBe(def.label);
    expect(Array.from(el.querySelectorAll('.condition-select optgroup')).slice(0, 3).map((g: any) => g.label)).toEqual(['Você', 'Aliado', 'Inimigo']);
    expect(el.querySelector('.condition-column')!.textContent).toContain('Inimigo: com o status');
    expect(Array.from(el.querySelectorAll('.condition-column label > span')).map(s => s.textContent!.trim())).toEqual(['Status', 'Mín. de acúmulos', 'Operador', 'Unidade', 'Valor']);
    expect(el.querySelector('.condition-column')!.textContent).toContain('Valor fixo');
  });

  it('says which condition picks the target, only for an either-side skill on an Ally + Foe line', async () => {
    const light = { id: 'use_skill', params: { skillId: 'light', skillRank: 1 } };
    const { el } = await mount(line([hp('ally'), hp('foe')], light), 'pt-BR');
    expect(el.querySelector('.target-hint')!.textContent!.trim()).toBe('A primeira condição escolhe o alvo.');
    const editor = TestBed.createComponent(GambitEditorComponent).componentInstance;
    expect(editor.firstConditionPicks(line([hp('self'), hp('foe')], light))).toBeFalse();
    expect(editor.firstConditionPicks(line([hp('ally'), hp('foe')]))).toBeFalse();
  });

  it('does not offer a selector of the other side than the action targets, nor an action off its side', async () => {
    const { editor } = await mount(line([hp('foe')]));
    const ids = (l: any, scope: string, index = 1) => editor.conditionsForScope(scope, l, index).map((c: any) => c.id);
    expect(ids(line([hp('foe'), hp('ally')]), 'Ally')).not.toContain('ally_lowest_hp');
    expect(ids(line([hp('foe'), hp('ally')], { id: 'use_skill', params: {} }), 'Ally')).toContain('ally_lowest_hp');
    expect(ids(line([hp('ally'), hp('foe')], { id: 'use_skill', params: { skillId: 'heal' } }), 'Foe')).not.toContain('foe_nearest');
    expect(ids(line([hp('foe')]), 'Ally', 0)).withContext('one condition is free').toContain('ally_lowest_hp');
    const picked = line([{ id: 'ally_lowest_hp', params: {} }, hp('foe')], { id: 'use_skill', params: {} });
    expect(editor.actionChoicesForLine(picked).map((c: any) => c.key)).toEqual(['use_skill', 'use_item:ally']);
    expect(editor.skillOptions(picked).map((s: any) => s.id)).toEqual(['heal', 'light']);
  });

  it('clears an action the changed conditions no longer allow', async () => {
    const { editor } = await mount(line([hp('foe')]));
    const l: any = line([hp('self'), hp('foe')], { id: 'use_skill', params: { skillId: 'blizzard', skillRank: 1 } });
    editor.removeCondition(l, 1);
    expect(l.action).toEqual({ id: 'use_skill', params: {} });
    const kept: any = line([hp('self'), hp('foe')], { id: 'use_skill', params: { skillId: 'blizzard', skillRank: 1 } });
    editor.removeCondition(kept, 0);
    expect(kept.action.params.skillId).toBe('blizzard');
    editor.changeCondition(kept, 0, 'ally_hp');
    expect(kept.action).toEqual({ id: 'use_skill', params: {} });
    const item: any = line([hp('foe'), hp('ally')], { id: 'use_item', params: { target: 'foe', itemId: 'mega_elixir' } });
    editor.changeCondition(item, 1, 'ally_lowest_hp');
    expect(item.action.params.target).toBe('ally');
    expect(editor.firstConditionPicks(item)).toBeFalse();
  });

  it('keeps stacks and adjacent foes within what can happen', async () => {
    const { editor, line: l } = await mount(line([{ id: 'foe_has_status', params: { status: 'bleed' } }]));
    const c = () => l.conditions[0];
    editor.setParam(c(), 'stacks', 9);
    expect(c().params.stacks).toBe(5);
    editor.setParam(c(), 'status', 'freeze');
    expect(c().params.stacks).toBe(3);
    editor.changeCondition(l as any, 0, 'self_surrounded');
    editor.setParam(c(), 'value', 12);
    expect(c().params.value).toBe(8);
  });

  it('colours an Ally + Foe line by its target, in the editor and on the card alike', async () => {
    const { editor } = await mount(line([hp('foe')]));
    const cases: Array<[any[], any, string, string]> = [
      [[hp('ally'), hp('foe')], { id: 'attack' }, 'Foe', 'foe'],
      [[hp('foe'), hp('ally')], { id: 'use_skill', params: { skillId: 'heal' } }, 'Ally', 'ally'],
      [[hp('ally'), hp('foe')], { id: 'use_skill', params: { skillId: 'light' } }, 'Ally', 'ally'],
      [[hp('ally'), hp('foe')], { id: 'use_item', params: { target: 'self' } }, 'Self', 'ally'],
      [[hp('self'), hp('foe')], { id: 'attack' }, 'Foe', 'foe'],
      [[hp('foe')], { id: 'use_item', params: { target: 'self' } }, 'Foe', 'foe'],
    ];
    for (const [conditions, action, scope, tone] of cases) {
      const l = line(conditions, action);
      expect(editor.conditionScope(l)).toBe(scope);
      expect(gambitToneOf(l as any, catalog.conditions, skills)).toBe(tone as any);
    }
  });

  it('translates the server refusals', async () => {
    await mount(line([hp('foe')]), 'pt-BR');
    const locale = TestBed.inject(LocaleService);
    for (const message of ['A lowest, highest, nearest or furthest condition must be about who the action targets.', 'This status does not stack that high.', 'Adjacent foes go from 2 to 8.', 'Choose which element this skill puts on your weapon.',
      'action "use_skill" requires param "skillId"', 'action "use_item" requires param "itemId"']) expect(locale.t(message)).not.toBe(message);
  });

  describe('on the Gambit card', () => {
    const blizzard = { id: 'use_skill', params: { skillId: 'blizzard' } };
    const freeze = { id: 'foe_has_status', params: { status: 'freeze', stacks: 3 } };
    const low = hp('foe');
    const sentence = (conditions: any[], t: (s: string) => string) => gambitLineSentence(line(conditions, blizzard) as any,
      { conditions: catalog.conditions, skills, items, t, statusName: () => 'Freeze' }).map(p => p.text).join('');
    const en = (s: string) => s;
    let pt: (s: string) => string;
    beforeEach(() => {
      const locale = TestBed.inject(LocaleService);
      spyOn(locale, 'locale').and.returnValue('pt-BR');
      pt = s => locale.t(s);
    });

    it('names a shared foe or ally once', () => {
      expect(sentence([freeze, low], pt)).toBe('Quando houver um Inimigo com 3 Freeze e com menos de 30% de HP, usar Blizzard');
      expect(sentence([freeze, low], en)).toBe('When there is a Foe with 3 Freeze and below 30% HP, use Blizzard');
      expect(sentence([hp('ally'), { id: 'ally_has_status', params: { status: 'ko' } }], pt)).toBe('Quando houver um Aliado com menos de 30% de HP e nocauteado, usar Blizzard');
      expect(sentence([hp('ally'), { id: 'ally_targeted_by_foe' }], en)).toBe('When there is an Ally below 30% HP and targeted by a foe, use Blizzard');
      expect(sentence([{ id: 'foe_lowest_hp' }, freeze], pt)).toBe('Quando houver um Inimigo com 3 Freeze, escolhendo o de menor HP, usar Blizzard');
      expect(sentence([freeze, { id: 'foe_nearest' }], en)).toBe('When there is a Foe with 3 Freeze, picking the nearest, use Blizzard');
    });

    it('keeps two sides as two whole sentences', () => {
      expect(sentence([hp('self'), low], pt)).toBe('Quando seu HP estiver abaixo de 30% e quando o HP de um Inimigo estiver abaixo de 30%, usar Blizzard');
    });

    it('has a phrase for every Foe and Ally condition of the catalogue', () => {
      for (const def of catalog.conditions.filter((c: any) => c.scope !== 'Self')) {
        for (const status of ['poison', 'ko']) {
          const conditions = [{ id: def.id, params: { comparator: 'gt', value: 1, status, element: 'fire' } }, hp(def.scope.toLowerCase())];
          const english = sentence(conditions, en), portuguese = sentence(conditions, pt);
          expect(english).withContext(def.id).toContain('When there is');
          expect(portuguese).withContext(def.id).toContain('Quando houver um');
          expect(portuguese).withContext(def.id).not.toMatch(/picking| with | below | above |targeting|knocked|casting| that /);
        }
      }
    });
  });

  it('offers Life Blow only on Ally: Status = KO, and a party skill on Self and Ally lines', async () => {
    const { editor, line: l } = await mount(line([hp('ally')], { id: 'use_skill', params: {} }));
    editor.mastery.set([{ weaponType: 'staff', skillRanks: { life_blow: 1, martyr: 1 } }]);
    const ko = (scope: string) => ({ id: `${scope}_has_status`, params: { status: 'ko' } });
    const offered = (conditions: any[]) => { l.conditions = conditions; return editor.skillChoices(l).map((c: any) => c.skillId); };
    expect(offered([hp('ally')])).toEqual(['martyr']);
    expect(offered([hp('self')])).toEqual(['martyr']);
    expect(offered([hp('foe')])).toEqual([]);
    expect(offered([ko('ally')])).toEqual(['life_blow', 'martyr']);
    expect(offered([ko('ally'), hp('self')])).toEqual(['life_blow', 'martyr']);
    expect(offered([ko('foe')])).toEqual([]);
  });

  it('offers Necromastery only on Foe: Status = KO, alone or with a second condition', async () => {
    const { editor, line: l } = await mount(line([hp('foe')], { id: 'use_skill', params: {} }));
    editor.mastery.set([{ weaponType: 'staff', skillRanks: { necromastery: 1 } }]);
    const ko = (scope: string) => ({ id: `${scope}_has_status`, params: { status: 'ko' } });
    const offered = (conditions: any[]) => { l.conditions = conditions; return editor.skillChoices(l).map((c: any) => c.skillId); };
    expect(offered([hp('foe')])).toEqual([]);
    expect(offered([ko('ally')])).toEqual([]);
    expect(offered([ko('foe')])).toEqual(['necromastery']);
    expect(offered([ko('foe'), hp('self')])).toEqual(['necromastery']);
  });

  it('joins two sides on the Gambit card with "e"', async () => {
    await mount(line([hp('foe')]), 'pt-BR');
    const locale = TestBed.inject(LocaleService);
    const ctx = { conditions: catalog.conditions, skills, items, t: (s: string) => locale.t(s) };
    const surrounded = line([{ id: 'self_surrounded', params: { value: 2 } }]);
    expect(gambitLineSentence(surrounded as any, ctx).map(p => p.text).join('')).toBe('Quando 2 ou mais inimigos estiverem colados em você, atacar');
    expect(gambitToneOf(line([hp('self'), hp('foe')]) as any, catalog.conditions)).toBe('foe');
  });
});
