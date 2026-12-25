import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { CatalogService } from '../../core/catalog.service';
import { BattleStore, CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { gambitLineWarning } from '../gambit/gambit-line-warning';
import { MasteryWindowComponent } from './mastery-window.component';

const REGENERATE = { id: 'essence_regenerate', name: 'Regenerate', category: 'essence', kind: 'active', target: 'self', maxRank: 5, spCost: 150, cooldownTicks: 60, baseCastTicks: 0,
  description: 'Heals you.', descriptionPt: 'Cura você.', effect: { type: 'self_heal', healPercentMaxHpByRank: [0.05, 0.1, 0.15, 0.2, 0.25] } };
const LIFESTEAL = { id: 'essence_lifesteal', name: 'Lifesteal', category: 'essence', kind: 'passive', maxRank: 3, description: 'Drains.', descriptionPt: 'Drena.', byRank: [{ healPercent: 5 }, { healPercent: 10 }, { healPercent: 15 }] };
const ITEMS = [
  { id: 'essence_boneknight', name: 'Bone Knight Essence', essence: { skill: { id: 'essence_regenerate', level: 2 } } }, { id: 'knight_armor', name: 'Knight Armor' },
  { id: 'essence_giantmosquito', name: 'Giant Carapanã Essence', essence: { skill: { id: 'essence_lifesteal', level: 1 } } }, { id: 'saber', name: 'Saber' },
];
const GRANTED = [
  { id: 'essence_regenerate', level: 2, maxLevel: 5, kind: 'active', sourceItemId: 'knight_armor' },
  { id: 'essence_lifesteal', level: 1, maxLevel: 3, kind: 'passive', sourceItemId: 'saber' },
];

describe('Mastery "Others"', () => {
  const current = signal<any>(null);
  let locale: LocaleService;

  beforeEach(() => {
    localStorage.removeItem('nanommo.mastery.weapon.hero');
    TestBed.configureTestingModule({ imports: [MasteryWindowComponent], providers: [
      { provide: CharacterStore, useValue: { character: current } },
      { provide: CatalogService, useValue: { items: signal(ITEMS), skills: signal([REGENERATE, LIFESTEAL]), weaponCurve: signal([]), statusEffect: () => undefined, item: (id: string) => ITEMS.find((i) => i.id === id), itemName: (id: string) => ITEMS.find((i) => i.id === id)?.name ?? id } },
      { provide: BattleStore, useValue: { lastResolved: signal(null) } }, { provide: ApiService, useValue: { get: () => of([]) } },
      { provide: BrowserNotificationsService, useValue: { hasAcknowledged: () => true } },
    ] });
    locale = TestBed.inject(LocaleService);
  });
  afterEach(() => { locale.locale.set('en-US'); localStorage.removeItem('nanommo.mastery.weapon.hero'); });

  const open = (grantedSkills: any[], language: 'en-US' | 'pt-BR' = 'en-US'): HTMLElement => {
    locale.locale.set(language);
    current.set({ id: 'hero', grantedSkills });
    const fixture = TestBed.createComponent(MasteryWindowComponent);
    fixture.detectChanges();
    fixture.componentInstance.selectWeapon('others');
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const text = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('is the ninth entry of the weapon list, with no level, points or Apply', () => {
    const page = open(GRANTED), entries = page.querySelectorAll('.weapon');
    expect(entries.length).toBe(9);
    expect(text(entries[8])).toBe('Others');
    expect(page.querySelector('.apply')).toBeNull();
  });

  it('lists actives and passives with the numbers of their level and the piece they come from', () => {
    const page = open(GRANTED), others = page.querySelector('app-mastery-others')!;
    expect(Array.from(others.querySelectorAll('h4')).map(text)).toEqual(['Active skills', 'Passive skills']);
    const regenerate = text(others.querySelector('[data-skill=essence_regenerate]'));
    expect(regenerate).toContain('Level 2 / 5');
    expect(regenerate).toContain('HP restored 10%');
    expect(regenerate).toContain('SP 150');
    expect(regenerate).toContain('Cooldown 30 s');
    expect(regenerate).toContain('From Bone Knight Essence, in Knight Armor');
    expect(text(others.querySelector('[data-skill=essence_lifesteal]'))).toContain('5%');
  });

  it('speaks Portuguese', () => {
    const page = open(GRANTED, 'pt-BR');
    expect(text(page.querySelectorAll('.weapon')[8])).toBe('Outras');
    expect(text(page.querySelector('[data-skill=essence_regenerate]'))).toContain('Vem da Bone Knight Essence, na Knight Armor');
  });

  it('says what to do when no essence gives a skill', () => {
    expect(text(open([]).querySelector('app-mastery-others'))).toBe('Put an essence in your gear to see its skills here.');
  });

  it('the Gambit warns once the piece is off, and not while it is worn', () => {
    const line: any = { conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId: 'essence_regenerate', skillRank: 2 } } };
    const context: any = { skills: [REGENERATE], items: [], mastery: [], equippedWeaponTypes: [], granted: GRANTED };
    expect(gambitLineWarning(line, context)).toBe('');
    expect(gambitLineWarning(line, { ...context, granted: [] })).toBe('This skill comes from an essence you are not wearing. The Gambit skips this line until you put it back on.');
  });
});
