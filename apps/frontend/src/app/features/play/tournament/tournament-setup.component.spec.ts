import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../../core/api.service';
import { CatalogService } from '../../../core/catalog.service';
import { CharacterStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { TournamentSetupComponent } from './tournament-setup.component';

const ITEMS: any = {
  sword: { id: 'sword', name: 'Sword', type: 'equipment', slot: 'mainHand', weaponType: 'sword' },
  helm: { id: 'helm', name: 'Helm', type: 'equipment', slot: 'head' },
  ring: { id: 'ring', name: 'Ring', type: 'equipment', slot: 'accessory' },
};
const FOOD = { id: 'bread', name: 'Bread', type: 'consumable', effect: { hpRegenPerTenTicks: 4, spRegenPerTenTicks: 1 } };
const SKILLS = [
  { id: 'bash', name: 'Bash', category: 'sword', maxRank: 5 }, { id: 'rally', name: 'Rally', category: 'sword', maxRank: 5 },
];

describe('TournamentSetupComponent', () => {
  async function setup(over: any = {}, locale: 'pt-BR' | 'en-US' = 'en-US') {
    const state = {
      saved: true, gear: [{ id: 'i-sword', slot: 'mainHand', itemId: 'sword' }], courtesy: [], diet: [], foods: [], gambits: [], preparation: null,
      options: [{ id: 'i-sword', itemId: 'sword', location: 'equipped' }, { id: 'i-helm', itemId: 'helm', location: 'inventory' },
        { id: 'i-ring', itemId: 'ring', location: 'inventory', instanceData: { rolledAttribute: 'STR', rolledValue: 20 } }], ...over,
    };
    const api = {
      get: jasmine.createSpy('get').and.callFake((url: string) => of(url === '/characters/weapon-proficiency' ? [{ weaponType: 'sword', level: 3, skillRanks: { bash: 2 } }] : state)),
      put: jasmine.createSpy('put').and.returnValue(of({ saved: true })),
    };
    await TestBed.configureTestingModule({ imports: [TournamentSetupComponent], providers: [
      { provide: ApiService, useValue: api },
      { provide: CharacterStore, useValue: { character: () => ({ name: 'Ana', level: 10, str: 9, dominantHand: 'right' }) } },
    ] }).compileComponents();
    TestBed.inject(LocaleService).locale.set(locale);
    const catalog = TestBed.inject(CatalogService);
    spyOn(catalog, 'load').and.resolveTo(undefined as any);
    spyOn(catalog, 'item').and.callFake((id: any) => id === 'bread' ? FOOD : ITEMS[id]);
    spyOn(catalog, 'items').and.returnValue([]);
    spyOn(catalog, 'skills').and.returnValue(SKILLS as any);
    const f = TestBed.createComponent(TournamentSetupComponent);
    f.detectChanges();
    // Not whenStable: the screen polls for as long as it is open.
    for (let turn = 0; turn < 3; turn++) await new Promise(resolve => setTimeout(resolve));
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    const click = (selector: string) => { el.querySelector<HTMLElement>(selector)!.click(); f.detectChanges(); };
    const tiles = () => Array.from(el.querySelectorAll<HTMLElement>('.gear-tile')).map(tile => tile.dataset['gear']);
    return { f, el, api, click, tiles, component: f.componentInstance as any };
  }

  it('offers the Gambit only the skills in the player\'s own Mastery', async () => {
    const { component } = await setup();
    expect(component.mastery).toEqual([{ category: 'sword', level: 3, ranks: { bash: 2 } }]);
  });

  it('warns about a saved row whose skill the player does not have', async () => {
    const line = (skillId: string) => ({ action: { id: 'use_skill', params: { skillId, skillRank: 1 } } });
    const { component } = await setup({ gambits: [line('bash'), line('rally')] });
    expect(component.unavailableGambitRows()).toEqual([2]);
  });

  it('uses the server\'s Mastery during a preparation', async () => {
    const mastery = [{ category: 'sword', level: 9, ranks: { rally: 1 } }];
    const { component } = await setup({ preparation: { tournamentId: 't', deadline: new Date(Date.now() + 9e4).toISOString(), locked: false, mastery, alert: false } });
    expect(component.mastery).toEqual(mastery);
  });

  it('shows only what fits the clicked slot, and everything again', async () => {
    const { click, tiles } = await setup();
    expect(tiles()).toEqual(['i-sword', 'i-helm', 'i-ring']);
    click('[data-slot=head]');
    expect(tiles()).toEqual(['i-helm']);
    click('.show-all');
    expect(tiles().length).toBe(3);
  });

  it('dresses the fighter with a click on a piece, and undresses it with ×', async () => {
    const { el, click, component } = await setup();
    click('[data-gear=i-helm]');
    expect(component.wornEquipment()).toEqual({ head: 'helm', mainHand: 'sword' });
    expect(el.querySelector('[data-gear=i-helm]')!.classList).toContain('worn');
    el.querySelector<HTMLElement>('[data-slot=head]')!.parentElement!.querySelector<HTMLElement>('.slot-clear')!.click();
    expect(component.wornEquipment()).toEqual({ mainHand: 'sword' });
  });

  it('changes nothing once locked', async () => {
    const { el, click, component } = await setup({ preparation: { tournamentId: 't', deadline: new Date(Date.now() + 9e4).toISOString(), locked: true, mastery: [], alert: false } });
    click('[data-gear=i-helm]'); click('[data-slot=head]'); click('[data-courtesy="0"]'); click('[data-food="0"]');
    expect(component.wornEquipment()).toEqual({ mainHand: 'sword' });
    expect(component.pickedSlot).toBeNull();
    expect(el.querySelector('.choices')).toBeNull();
    expect(el.querySelector('.slot-clear')).toBeNull();
  });

  it('shows in the food\'s card what it gives with the tournament\'s three stars', async () => {
    const { el } = await setup({ diet: ['bread'], foods: ['bread'] });
    const values = Array.from(el.querySelectorAll('[data-food="0"] .card-rows dd')).map(value => value.textContent);
    expect(values).toEqual(['+7 every 10 seconds', '+4 every 10 seconds']);
  });

  it('speaks Portuguese, down to the attribute of a piece', async () => {
    const { el } = await setup({}, 'pt-BR');
    const titles = Array.from(el.querySelectorAll('h4')).map(title => title.textContent!.trim());
    expect(titles).toEqual(['Como funciona o seu lutador', 'Equipamento de torneio', 'Escolha seu equipamento', 'Escolha seus consumíveis', 'Escolha sua dieta ★★★']);
    expect(el.querySelector('.gear-rules')!.textContent).toContain('Seu personagem original segue inalterado e livre para atividades.');
    expect(el.querySelector('[data-gear=i-ring] .gear-tile-attribute')!.textContent).toBe('+20 FOR');
  });
});
