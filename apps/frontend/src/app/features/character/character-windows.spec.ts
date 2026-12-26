import { Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { CatalogService } from '../../core/catalog.service';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { ProgressionStore } from '../../core/progression.store';
import { VendorStore } from '../../core/vendor.store';
import { AttributesWindowComponent } from './attributes-window.component';
import { EmblemsWindowComponent } from './emblems-window.component';
import { MasteryWindowComponent } from './mastery-window.component';
import { ProfessionsWindowComponent } from './professions-window.component';
import { QuestsWindowComponent } from './quests-window.component';

const HERO = { id: 'hero', level: 10, stateVersion: 1, unspentAttributePoints: 3, str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5, ownedEmblems: ['pre_alpha'], selectedEmblem: null, gatheringXp: 0 };
const SKILLS = [
  { id: 'heavy_swing', name: 'Heavy Swing', kind: 'active', category: 'sword', node: 1, maxRank: 5 },
  { id: 'brutality', name: 'Brutality', kind: 'passive', category: 'sword', node: 2, maxRank: 5, prerequisite: { skillId: 'heavy_swing', rank: 5 } },
];
const QUEST = { id: 'q1', title: 'Rats', description: 'Kill rats', giverNpcName: 'William', turnInNpcName: 'Loren', canTurnIn: true, objectives: [{ id: 'kill_rats', type: 'kill', progress: 2, required: 5 }], rewards: { gold: 10 } };

describe('Character windows', () => {
  let vendor: any, character: any, api: any, progression: ProgressionStore, locale: LocaleService;
  const opened: ComponentFixture<unknown>[] = [];
  const settle = async (f: ComponentFixture<unknown>) => { for (let i = 0; i < 4; i++) { f.detectChanges(); await Promise.resolve(); } f.detectChanges(); };
  const open = async <T>(type: Type<T>) => { const f = TestBed.createComponent(type); opened.push(f); await settle(f); return f; };
  const el = (f: ComponentFixture<unknown>, selector: string) => f.nativeElement.querySelector(selector) as HTMLElement;
  const all = (f: ComponentFixture<unknown>, selector: string) => Array.from(f.nativeElement.querySelectorAll(selector)) as HTMLElement[];
  const click = async (f: ComponentFixture<unknown>, element: HTMLElement) => { element.click(); await settle(f); };

  beforeEach(() => {
    localStorage.removeItem('nanommo.mastery.weapon.hero');
    character = { character: signal<any>(HERO), spend: jasmine.createSpy('spend').and.resolveTo(HERO), load: jasmine.createSpy('load').and.resolveTo(), applyRealtimeSnapshot: jasmine.createSpy('snapshot') };
    const answers: Record<string, unknown> = {
      '/characters/weapon-proficiency': [{ weaponType: 'sword', level: 7, xp: 3_957, spentSkillPoints: 4, skillRanks: { heavy_swing: 4 } }],
      '/quests': { active: [QUEST], completed: [] }, '/town/npcs/uncle_phillip/cooking': { progress: { level: 2, xp: 30 } },
    };
    api = { get: jasmine.createSpy('get').and.callFake((path: string) => of(answers[path])), post: jasmine.createSpy('post').and.callFake(() => of({})) };
    vendor = { availableQuestNotifications: signal<any[]>([]), questInteraction: signal<any>(null), refreshAvailableQuestNotifications: jasmine.createSpy('available').and.resolveTo(), loadQuestStateOnly: jasmine.createSpy('dialogue').and.resolveTo() };
    TestBed.configureTestingModule({ providers: [
      { provide: VendorStore, useValue: vendor },
      { provide: CharacterStore, useValue: character }, { provide: ApiService, useValue: api }, { provide: BattleStore, useValue: { lastResolved: signal(null) } },
      { provide: InventoryStore, useValue: { load: jasmine.createSpy('inventory').and.resolveTo() } },
      { provide: BrowserNotificationsService, useValue: { hasAcknowledged: () => true } },
      { provide: CombatActionsStore, useValue: { busy: () => false, attributes: () => null } },
      { provide: CatalogService, useValue: { items: signal([]), skills: signal(SKILLS), itemName: (id: string) => id, itemIcon: () => '', npcPriceData: { getCookingRecipes: () => [], getBlacksmithRecipes: () => [], getAlchemyRecipes: () => [] } } },
    ] });
    locale = TestBed.inject(LocaleService); locale.setLocale('en-US');
    progression = TestBed.inject(ProgressionStore);
  });
  afterEach(() => { opened.splice(0).forEach((f) => f.destroy()); locale.setLocale('en-US'); });

  describe('Attributes', () => {
    const plus = (f: ComponentFixture<unknown>, key: string) => el(f, `[data-attribute="${key}"] .more`);

    it('keeps the points chosen when closed and opened again, and applies them', async () => {
      let f = await open(AttributesWindowComponent);
      await click(f, plus(f, 'str')); await click(f, plus(f, 'str'));
      expect(el(f, '.points').textContent).toContain('1 point');
      f.destroy();
      f = await open(AttributesWindowComponent);
      expect(el(f, '[data-attribute="str"] .value').textContent).toContain('7');
      await click(f, el(f, '.apply'));
      expect(character.spend).toHaveBeenCalledWith({ str: 2 });
      expect(progression.attributeDraft()).toEqual({});
    });

    it('never offers more than the points there are', async () => {
      const f = await open(AttributesWindowComponent);
      for (let i = 0; i < 5; i++) await click(f, plus(f, 'vit'));
      expect(progression.attributeDraft()).toEqual({ vit: 3 });
      expect((plus(f, 'vit') as HTMLButtonElement).disabled).toBeTrue();
    });

    it('keeps the points and shows the reason when the server refuses, in this window only', async () => {
      character.spend.and.rejectWith({ error: { message: 'Nope' } });
      const f = await open(AttributesWindowComponent), other = await open(EmblemsWindowComponent);
      await click(f, plus(f, 'str')); await click(f, el(f, '.apply'));
      expect(el(f, '.error').textContent).toContain('Nope');
      expect(progression.attributeDraft()).toEqual({ str: 1 });
      expect(el(other, '.error')).toBeNull();
      expect((el(other, '.emblem-choice') as HTMLButtonElement).disabled).toBeFalse();
    });

    it('explains each attribute in a tooltip that can leave the window', async () => {
      const f = await open(AttributesWindowComponent);
      expect(all(f, '[data-attribute] .item-tooltip').length).toBe(6);
    });
  });

  describe('Mastery', () => {
    const skill = (f: ComponentFixture<unknown>, id: string) => el(f, `[data-skill="${id}"] button`);

    it('keeps the ranks chosen when closed and opened again, and applies them', async () => {
      let f = await open(MasteryWindowComponent);
      await click(f, skill(f, 'heavy_swing')); await click(f, skill(f, 'brutality'));
      f.destroy();
      f = await open(MasteryWindowComponent);
      expect(skill(f, 'brutality').getAttribute('aria-label')).toContain('1 / 5');
      api.post.and.returnValue(of({ category: 'sword', level: 7, xp: 3_957, spentSkillPoints: 6, skillRanks: { heavy_swing: 5, brutality: 1 } }));
      await click(f, el(f, '.apply'));
      expect(api.post).toHaveBeenCalledWith('/characters/mastery/apply', { category: 'sword', targetRanks: { heavy_swing: 5, brutality: 1 } });
      expect(progression.masteryDraft()).toEqual({ sword: {} });
      expect(progression.masteryRows()['sword'].skillRanks).toEqual({ heavy_swing: 5, brutality: 1 });
      expect(progression.masteryPoints('sword')).toBe(1);
    });

    it('keeps the ranks chosen when the server refuses', async () => {
      api.post.and.returnValue(throwError(() => ({ error: { message: 'Too fast' } })));
      const f = await open(MasteryWindowComponent);
      await click(f, skill(f, 'heavy_swing')); await click(f, el(f, '.apply'));
      expect(el(f, '.error').textContent).toContain('Too fast');
      expect(progression.masteryDraft()).toEqual({ sword: { heavy_swing: 5 } });
    });
  });

  it('Emblems: chooses one', async () => {
    api.post.and.returnValue(of({ ...HERO, stateVersion: 2, selectedEmblem: 'pre_alpha' }));
    const f = await open(EmblemsWindowComponent);
    await click(f, all(f, '.emblem-choice')[1]);
    expect(api.post).toHaveBeenCalledWith('/characters/emblem', { emblem: 'pre_alpha' });
    expect(character.applyRealtimeSnapshot).toHaveBeenCalled();
  });

  describe('Quests and professions', () => {
    const reads = (path: string) => api.get.calls.allArgs().filter(([p]: [string]) => p === path).length;

    it('professions are read every time they open', async () => {
      for (let i = 1; i <= 2; i++) {
        const professions = await open(ProfessionsWindowComponent);
        expect(reads('/town/npcs/uncle_phillip/cooking')).toBe(i);
        professions.destroy();
      }
    });

    it('quests open again on the known list, and ask the server only when something changed', async () => {
      (await open(QuestsWindowComponent)).destroy();
      let f = await open(QuestsWindowComponent);
      expect(reads('/quests')).toBe(1);
      expect(el(f, '.quest-card').textContent).toContain('Rats');
      f.destroy();
      character.character.set({ ...HERO, stateVersion: 9 });
      const answer = new Subject<any>(); api.get.and.returnValue(answer);
      f = await open(QuestsWindowComponent);
      expect(reads('/quests')).toBe(2);
      expect(f.nativeElement.textContent).withContext('the list stays while the answer comes').not.toContain('Loading');
      expect(el(f, '.quest-card').textContent).toContain('Rats');
      answer.next({ active: [], completed: [] }); answer.complete(); await settle(f);
      expect(el(f, '.quest-card')).toBeNull();
    });

    it('never show the quests of another character', async () => {
      (await open(QuestsWindowComponent)).destroy();
      api.get.and.returnValue(new Subject());
      character.character.set({ ...HERO, id: 'other' }); TestBed.flushEffects();
      const f = await open(QuestsWindowComponent);
      expect(el(f, '.quest-card')).toBeNull();
    });

    it('are read again, once, after a burst of changes to the character while open', async () => {
      const f = await open(QuestsWindowComponent);
      jasmine.clock().install();
      try {
        for (const stateVersion of [2, 3, 4]) { character.character.set({ ...HERO, stateVersion }); f.detectChanges(); }
        jasmine.clock().tick(1500);
        expect(reads('/quests')).toBe(2);
        character.character.set({ ...HERO, stateVersion: 5 }); f.detectChanges(); f.destroy();
        jasmine.clock().tick(1500);
        expect(reads('/quests')).withContext('not after closing').toBe(2);
      } finally { jasmine.clock().uninstall(); }
    });

    it('show a quest taken from an NPC while they are open', async () => {
      const f = await open(QuestsWindowComponent);
      jasmine.clock().install();
      try {
        vendor.availableQuestNotifications.set([]); f.detectChanges(); jasmine.clock().tick(1500);
        expect(reads('/quests')).toBe(2);
        vendor.questInteraction.set({ kind: 'active' }); f.detectChanges(); jasmine.clock().tick(1500);
        expect(reads('/quests')).toBe(3);
      } finally { jasmine.clock().uninstall(); }
    });

    it('tell the NPC panel when a quest is abandoned', async () => {
      const f = await open(QuestsWindowComponent);
      await click(f, el(f, '.abandon'));
      expect(vendor.refreshAvailableQuestNotifications).toHaveBeenCalled();
      expect(vendor.loadQuestStateOnly).toHaveBeenCalled();
    });

    it('turns a quest in and refreshes what it changed; the reason stays when it fails', async () => {
      const f = await open(QuestsWindowComponent);
      await click(f, el(f, '.turn-in'));
      expect(api.post).toHaveBeenCalledWith('/quests/q1/turn-in', {});
      expect(character.load).toHaveBeenCalled();
      expect(reads('/quests')).toBe(2);
      await settle(f);
      api.post.and.returnValue(throwError(() => ({ error: { message: 'Bag full' } })));
      await click(f, el(f, '.abandon'));
      expect(el(f, '.error').textContent).toContain('Bag full');
      expect(el(f, '.quest-card').textContent).toContain('Rats');
    });

    it('does not say there are no quests before the answer', async () => {
      api.get.and.returnValue(new Subject());
      const f = await open(QuestsWindowComponent);
      expect(el(f, '.quest-empty')).toBeNull();
      expect(f.nativeElement.textContent).toContain('Loading');
    });

    it('shows the cooking level that came from the kitchen', async () => {
      const f = await open(ProfessionsWindowComponent);
      expect(el(f, '[data-profession="cooking"]').textContent).toContain('Level 2');
    });
  });

  it('speaks Portuguese', async () => {
    locale.setLocale('pt-BR');
    const text = async (type: Type<unknown>) => (await open(type)).nativeElement.textContent as string;
    expect(await text(AttributesWindowComponent)).toContain('3 pontos para gastar');
    expect(await text(MasteryWindowComponent)).toContain('Armas');
    expect(await text(QuestsWindowComponent)).toMatch(/Missões Ativas[\s\S]*Você recebeu de William[\s\S]*Entregue para Loren/);
    expect(await text(ProfessionsWindowComponent)).toContain('Culinária');
    expect(await text(EmblemsWindowComponent)).toContain('Sem emblema');
  });
});
