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
  ];
  beforeAll(async () => { catalog = await fetch('/data/gambit_catalog.json').then(r => r.json()); });

  async function mount(line: any, locale: 'en-US' | 'pt-BR' = 'en-US') {
    const page = { id: 'p', slotIndex: 0, title: 'Page', lines: [line] };
    const empty = () => [];
    TestBed.configureTestingModule({
      imports: [GambitEditorComponent],
      providers: [
        { provide: ApiService, useValue: {} },
        { provide: CombatActionsStore, useValue: { serverActions: signal([]), feedback: signal([]), busy: () => false, page: () => null, acknowledge: () => undefined } },
        { provide: PartyStore, useValue: { actions: signal([]) } },
        { provide: CharacterStore, useValue: { character: () => ({ level: 9, knownItemIds: items.map(i => i.id), activeGambitPageId: 'p' }) } },
        { provide: InventoryStore, useValue: { items: empty, equipment: empty, load: async () => undefined } },
        { provide: BrowserNotificationsService, useValue: { hasAcknowledged: () => true, acknowledge: async () => undefined } },
        { provide: CatalogService, useValue: { gambits: () => catalog, items: () => items, skills: () => skills, item: (id: string) => items.find(i => i.id === id), statusEffect: (id: string) => ({ name: id, stackable: id === 'freeze' }), load: async () => undefined } },
      ],
    });
    spyOn(TestBed.inject(LocaleService), 'locale').and.returnValue(locale);
    const fixture = TestBed.createComponent(GambitEditorComponent);
    const editor = fixture.componentInstance;
    spyOn(editor, 'load').and.resolveTo();
    editor.pages.set([page as any]);
    editor.mastery.set([{ weaponType: 'staff', skillRanks: { blizzard: 1, heal: 1, ward: 1 } }]);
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

  it('says "+ E" in Portuguese', async () => {
    const { el } = await mount(line([hp('foe')]), 'pt-BR');
    expect(el.querySelector('.add-condition')!.textContent!.trim()).toBe('+ E');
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
    expect(editor.skillOptions(both).map((s: any) => s.id)).toEqual(['blizzard', 'ward']);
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

  it('reads both conditions on the Gambit card, joined by "e"', async () => {
    await mount(line([hp('foe')]), 'pt-BR');
    const locale = TestBed.inject(LocaleService);
    const ctx = { conditions: catalog.conditions, skills, items, t: (s: string) => locale.t(s), statusName: () => 'Freeze' };
    const two = line([{ id: 'foe_has_status', params: { status: 'freeze', stacks: 3 } }, { id: 'foe_hp', params: { comparator: 'gt', unit: 'percent', value: 30 } }], { id: 'use_skill', params: { skillId: 'blizzard' } });
    expect(gambitLineSentence(two as any, ctx).map(p => p.text).join(''))
      .toBe('Quando um Inimigo estiver com 3 Freeze e quando o HP de um Inimigo estiver acima de 30%, usar Blizzard');
    const surrounded = line([{ id: 'self_surrounded', params: { value: 2 } }]);
    expect(gambitLineSentence(surrounded as any, ctx).map(p => p.text).join('')).toBe('Quando 2 ou mais inimigos estiverem colados em você, atacar');
    expect(gambitToneOf(line([hp('self'), hp('foe')]) as any, catalog.conditions)).toBe('foe');
  });
});
