import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService, RANDOM_CONSUMABLE } from '../../core/catalog.service';
import { GameSocketService } from '../../core/game.socket.service';
import { LocaleService } from '../../core/locale.service';
import { MonsterPictureService } from '../play/monster-picture.service';
import { BestiaryComponent } from './bestiary.component';
import { countToFind, findMonsters, knownMonsters, monsterSkillIds, type BestiaryRow } from './bestiary-model';

const monster = (id: string, name: string, level: number, extra: any = {}) => ({ id, name, level, hp: 32, atk: 9, atkSpeedTicks: 14, moveSpd: 40, element: 'fire', isAggressive: true, lore: `About ${name}.`, drops: [], gambit: [], ...extra });
const MONSTERS = [
  monster('mon_bee', 'Abelha', 9), monster('mon_beast', 'Béstia', 5, { drops: [{ itemId: 'essence_beast', chance: 0.0005 }, { itemId: RANDOM_CONSUMABLE, chance: 0.02 }] }),
  monster('mon_slime', 'Slime', 1, { drops: [{ itemId: 'mat_glue', chance: 0.05 }], passiveSkills: ['skill_soft'], gambit: [{ action: { type: 'use_skill', skillId: 'skill_spit' } }, { action: { type: 'attack' } }] }),
  monster('mon_lost', 'Perdido', 70),
];
const MAPS = [
  { id: 'map_a', name: 'Campo', monsters: [{ monsterId: 'mon_slime', presenceRate: 20 }, { monsterId: 'mon_bee', presenceRate: 0 }] },
  { id: 'map_b', name: 'Bosque', monsters: [{ monsterId: 'mon_slime', presenceRate: 62.5 }, { monsterId: 'mon_beast', presenceRate: 100 }] },
];
const ITEMS: Record<string, string> = { mat_glue: 'Cola', essence_beast: 'Essência da Béstia', [RANDOM_CONSUMABLE]: 'Consumível aleatório' };
const known = (rows: BestiaryRow[]) => knownMonsters(rows, MONSTERS, MAPS, id => ITEMS[id]);

describe('bestiary model', () => {
  it('keeps only the fought ones, weakest first, places and drops by chance, kills up to five', () => {
    const list = known([{ monsterId: 'mon_beast', kills: 0 }, { monsterId: 'mon_slime', kills: 9 }, { monsterId: 'mon_gone', kills: 2 }]);
    expect(list.map(m => [m.id, m.kills])).toEqual([['mon_slime', 5], ['mon_beast', 0]]);
    expect(list[0].places).toEqual([{ mapId: 'map_b', name: 'Bosque', percent: 62.5 }, { mapId: 'map_a', name: 'Campo', percent: 20 }]);
    expect(list[1].drops.map(d => d.name)).toEqual(['Consumível aleatório', 'Essência da Béstia']);
  });
  it('counts the ones that live somewhere, and those already met', () => {
    expect(countToFind([], MAPS)).toBe(2);
    expect(countToFind([{ monsterId: 'mon_slime', kills: 1 }, { monsterId: 'mon_lost', kills: 1 }], MAPS)).toBe(3);
  });
  it('finds without accents, and by an item only when its drops are known', () => {
    const two = known([{ monsterId: 'mon_beast', kills: 2 }, { monsterId: 'mon_slime', kills: 1 }]);
    expect(findMonsters(two, ' bestia ').map(m => m.id)).toEqual(['mon_beast']);
    expect(findMonsters(two, 'essencia da').map(m => m.id)).toEqual(['mon_beast']);
    expect(findMonsters(two, 'cola')).withContext('one kill does not know the drops').toEqual([]);
    expect(findMonsters(two, '').length).toBe(2);
    expect(findMonsters(two, 's').map(m => m.name)).withContext('alphabetical').toEqual(['Béstia', 'Slime']);
  });
  it('takes the skills from what it always has and from its own Gambit', () => {
    expect(monsterSkillIds(MONSTERS[2])).toEqual(['skill_soft', 'skill_spit']);
    expect(monsterSkillIds(null)).toEqual([]);
  });
});

describe('BestiaryComponent', () => {
  let rows: BestiaryRow[], fails: boolean, reads: number, battle: Subject<any>, params: BehaviorSubject<any>, fixture: any, el: HTMLElement;
  const settle = async () => { fixture.detectChanges(); await new Promise(done => setTimeout(done)); fixture.detectChanges(); };
  const open = async () => { fixture = TestBed.createComponent(BestiaryComponent); el = fixture.nativeElement; await settle(); };
  const locked = () => Array.from(el.querySelectorAll('.box')).map(box => box.classList.contains('locked'));
  const type = async (text: string) => { const input = el.querySelector('input')!; input.value = text; input.dispatchEvent(new Event('input')); await settle(); };

  beforeEach(() => {
    rows = [{ monsterId: 'mon_slime', kills: 5 }, { monsterId: 'mon_beast', kills: 1 }]; fails = false; reads = 0;
    battle = new Subject(); params = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({ providers: [
      { provide: ApiService, useValue: { get: () => { reads++; return fails ? throwError(() => new Error('off')) : of({ entries: rows }); } } },
      { provide: GameSocketService, useValue: { on: () => battle } },
      { provide: ActivatedRoute, useValue: { queryParamMap: params } },
      { provide: Router, useValue: { navigate: async (_: any, extras: any) => { params.next(convertToParamMap(extras.queryParams.m ? extras.queryParams : {})); return true; } } },
      { provide: MonsterPictureService, useValue: { url: () => null } },
      { provide: CatalogService, useValue: { load: async () => {}, monsters: signal(MONSTERS), maps: signal(MAPS), skills: signal([{ id: 'skill_spit', name: 'Spit', description: 'Spits.' }]), itemName: (id: string) => ITEMS[id], itemIcon: () => '/assets/ui/bag.svg', itemTitleClass: () => '' } },
    ] });
    TestBed.overrideComponent(BestiaryComponent, { set: { imports: [], schemas: [CUSTOM_ELEMENTS_SCHEMA] } });
    TestBed.inject(LocaleService).setLocale('en-US');
  });
  afterEach(() => fixture.destroy());

  it('lists who was fought, and a card opens its page', async () => {
    await open();
    expect(el.querySelector('header p')!.textContent).toBe('2 of 2 creatures found');
    expect(Array.from(el.querySelectorAll('.card small')).map(small => small.textContent)).toEqual(['Level 1 · 5 kills', 'Level 5 · 1 kill']);
    el.querySelector<HTMLButtonElement>('.card')!.click(); await settle();
    expect(el.querySelector('h2')!.textContent).toBe('Slime');
    expect(locked()).toEqual([false, false, false, false]);
    expect(el.textContent).toContain('62.5%'); expect(el.textContent).toContain('5%');
    el.querySelector<HTMLButtonElement>('.back')!.click(); await settle();
    expect(el.querySelectorAll('.card').length).toBe(2);
  });

  it('each kill unlocks one more box, and the chances come at the fifth', async () => {
    params.next(convertToParamMap({ m: 'mon_slime' }));
    for (const [kills, boxes] of [[0, [true, true, true, true]], [1, [false, true, true, true]], [2, [false, true, true, false]], [3, [false, false, true, false]], [4, [false, false, false, false]]] as [number, boolean[]][]) {
      rows = [{ monsterId: 'mon_slime', kills }]; fixture?.destroy(); await open();
      expect(locked()).withContext(`${kills} kills: maps, nature, stats, drops`).toEqual(boxes);
      expect(el.textContent).withContext(`${kills} kills`).not.toContain('62.5%');
      expect(el.querySelectorAll('.unknown').length).toBe(boxes.filter(Boolean).length);
    }
  });

  it('a search that leaves one opens it while typing; leaving none says so', async () => {
    await open();
    await type('sli'); expect(el.querySelector('h2')!.textContent).toBe('Slime');
    await type('cola'); expect(el.querySelector('h2')!.textContent).toBe('Slime');
    await type('essencia'); expect(el.querySelector('.none')).withContext('its drops are not known yet').toBeTruthy();
    await type(''); expect(el.querySelectorAll('.card').length).toBe(2);
  });

  it('a battle that ends brings the new kill to the open page', async () => {
    params.next(convertToParamMap({ m: 'mon_beast' })); await open();
    expect(locked()[3]).toBeTrue();
    rows = [{ monsterId: 'mon_beast', kills: 2 }]; battle.next({}); await settle();
    expect(locked()[3]).toBeFalse(); expect(reads).toBe(2);
  });

  it('nothing fought yet, and a failure with a way to try again', async () => {
    rows = []; await open();
    expect(el.querySelector('.none')!.textContent).toContain('have not fought');
    fixture.destroy(); fails = true; await open();
    expect(el.querySelector('[role=alert]')).toBeTruthy();
    fails = false; el.querySelector<HTMLButtonElement>('[role=alert] button')!.click(); await settle();
    expect(el.querySelector('[role=alert]')).toBeNull();
  });
});
