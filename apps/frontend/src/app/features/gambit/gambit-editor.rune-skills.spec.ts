import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GambitEditorComponent } from './gambit-editor.component';
import { ApiService } from '../../core/api.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { LocaleService, type GameLocale } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';

const SKILLS = [
  { id: 'elemental_infusion', name: 'Elemental Infusion', category: 'rune', kind: 'active', target: 'self', effect: { elementByRank: ['fire', 'water', 'earth', 'wind'] } },
  { id: 'null_rune', name: 'Null Rune', category: 'rune', kind: 'active', target: 'any', targets: ['self', 'ally'] },
  { id: 'time_rune', name: 'Time Rune', category: 'rune', kind: 'active', target: 'any', targets: ['self', 'ally', 'foe'] },
  { id: 'dispel', name: 'Dispel', category: 'rune', kind: 'active', target: 'any' },
];
const CONDITIONS = [
  { id: 'self_hp', scope: 'Self', params: [] }, { id: 'ally_hp', scope: 'Ally', params: [] },
  { id: 'foe_hp', scope: 'Foe', params: [] }, { id: 'foe_nearest', scope: 'Foe', params: [] },
];

describe('Gambit editor: Elemental Infusion and Time Rune', () => {
  afterEach(() => localStorage.clear());
  async function setup(line: any, language: GameLocale = 'en-US') {
    await TestBed.configureTestingModule({ imports: [GambitEditorComponent], providers: [
      { provide: ApiService, useValue: { get: (url: string) => of(url === '/gambits' ? [{ id: 'page', title: 'Page', lines: [line] }] : [{ weaponType: 'rune', skillRanks: { elemental_infusion: 3, null_rune: 2, time_rune: 2, dispel: 1 } }]) } },
      { provide: CharacterStore, useValue: { character: () => ({}) } }, { provide: InventoryStore, useValue: { load: async () => {}, equipment: () => [] } },
      { provide: CatalogService, useValue: { load: async () => {}, gambits: () => ({ conditions: CONDITIONS, actions: [{ id: 'attack', label: 'Attack', params: [] }, { id: 'use_skill', label: 'Use skill...', params: [{ name: 'skillId', type: 'skillRef' }, { name: 'skillRank', type: 'number', optional: true }] }] }), items: () => [], skills: () => SKILLS } },
      { provide: CombatActionsStore, useValue: { feedback: () => [], serverActions: () => [], page: () => null, busy: () => false } }, { provide: PartyStore, useValue: { actions: () => [] } }, { provide: BrowserNotificationsService, useValue: { hasAcknowledged: () => true, acknowledge: async () => {} } },
    ] }).compileComponents();
    TestBed.inject(LocaleService).setLocale(language);
    const f = TestBed.createComponent(GambitEditorComponent);
    const settle = async () => { f.detectChanges(); await f.whenStable(); f.detectChanges(); };
    await settle(); await settle();
    const select = (css: string) => f.nativeElement.querySelector(css) as HTMLSelectElement | null;
    const labels = (css: string) => Array.from(select(css)?.options ?? []).map((o) => o.textContent!.trim());
    const pick = async (css: string, label: string) => { const el = select(css)!; el.value = Array.from(el.options).find((o) => o.textContent!.trim() === label)!.value; el.dispatchEvent(new Event('change')); await settle(); };
    return { f, line: f.componentInstance.lines()[0] as any, editor: f.componentInstance, select, labels, pick, settle };
  }
  const skillLine = (condition: string, params: any = {}, ...more: string[]) => ({ priority: 1, conditions: [condition, ...more].map((id) => ({ id, params: {} })), action: { id: 'use_skill', params }, enabled: true });
  const RANK = '.skill-rank-selector', TARGET = '.skill-target-selector';

  it('names the ranks of Elemental Infusion by their element, only the learned ones, in both languages', async () => {
    const { labels, pick, line, select } = await setup(skillLine('self_hp'));
    expect(labels(RANK).filter((l) => l.startsWith('Elemental'))).toEqual(['Elemental Infusion: Fire', 'Elemental Infusion: Water', 'Elemental Infusion: Earth']);
    await pick(RANK, 'Elemental Infusion: Water');
    expect(line.action.params).toEqual({ skillId: 'elemental_infusion', skillRank: 2 });
    expect(select(TARGET)).toBeNull();
    TestBed.resetTestingModule();
    const pt = await setup(skillLine('self_hp', { skillId: 'elemental_infusion', skillRank: 4 }), 'pt-BR');
    expect(pt.labels(RANK).filter((l) => l.startsWith('Elemental'))).toEqual(['Elemental Infusion: Fogo', 'Elemental Infusion: Água', 'Elemental Infusion: Terra', 'Elemental Infusion: Vento (indisponível)']);
  });

  it('asks who Time Rune is for: oneself, an ally or a foe, starting from the side of the condition', async () => {
    const { labels, pick, line, select } = await setup(skillLine('foe_hp'));
    await pick(RANK, 'Time Rune lv 2');
    expect(labels(TARGET)).toEqual(['On me', 'On an ally', 'On a foe']);
    expect(line.action.params).toEqual({ skillId: 'time_rune', skillRank: 2, target: 'foe' });
    await pick(TARGET, 'On me');
    expect(line.action.params).toEqual({ skillId: 'time_rune', skillRank: 2, target: 'self' });
    await pick(RANK, 'Time Rune lv 1');
    expect(line.action.params).withContext('another rank keeps the target').toEqual({ skillId: 'time_rune', skillRank: 1, target: 'self' });
    await pick(RANK, 'Null Rune lv 1');
    expect(labels(TARGET)).withContext('never a foe').toEqual(['On me', 'On an ally']);
    expect(select(TARGET)!.selectedOptions[0].textContent!.trim()).toBe('On me');
    await pick(RANK, 'Dispel lv 1');
    expect(line.action.params).toEqual({ skillId: 'dispel', skillRank: 1 });
    expect(select(TARGET)).withContext('the side of its conditions, as always').toBeNull();
  });

  it('keeps to the side of a "nearest" on a line with two conditions, and the target when the condition changes', async () => {
    const { editor, labels, line, settle } = await setup(skillLine('foe_hp', { skillId: 'time_rune', skillRank: 1, target: 'ally' }));
    editor.addCondition(line); editor.changeCondition(line, 1, 'ally_hp'); await settle();
    expect(line.action.params.target).toBe('ally');
    expect(editor.firstConditionPicks(line)).withContext('the line itself says who').toBeFalse();
    line.action.params.target = 'foe'; editor.changeCondition(line, 1, 'foe_nearest'); await settle();
    expect(labels(TARGET)).toEqual(['On a foe']);
    expect(line.action.params).toEqual({ skillId: 'time_rune', skillRank: 1, target: 'foe' });
  });

  it('opens a saved line as it was: no target written, nothing to save', async () => {
    const saved = skillLine('ally_hp', { skillId: 'time_rune', skillRank: 1 });
    const { editor, select, line } = await setup(saved);
    expect(select(TARGET)!.selectedOptions[0].textContent!.trim()).toBe('On an ally');
    expect(line.action.params).toEqual({ skillId: 'time_rune', skillRank: 1 });
    expect(editor.pageDirty('page')).toBeFalse();
  });

  it('says it in Portuguese too', async () => {
    const { labels } = await setup(skillLine('self_hp', { skillId: 'time_rune', skillRank: 1, target: 'self' }), 'pt-BR');
    expect(labels(TARGET)).toEqual(['Em mim', 'Em um aliado', 'Em um inimigo']);
  });
});
