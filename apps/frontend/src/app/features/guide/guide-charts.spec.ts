import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { AttributeChartComponent } from './attribute-chart.component';
import { CastTimeChartComponent } from './cast-time-chart.component';

const cells = (page: HTMLElement) => Array.from(page.querySelectorAll('tbody tr')).map((row) => Array.from(row.children).map((cell) => cell.textContent!.replace(/\s+/g, ' ').trim()));

describe('Guide charts', () => {
  afterEach(() => TestBed.inject(LocaleService).setLocale('en-US'));

  it('shows the cast time of the battle for each hundred of CTR, and where the player is', () => {
    const skills = [{ id: 'power_strike', name: 'Power Strike', baseCastTicks: 4 }, { id: 'ice_bolt', name: 'Ice Bolt', baseCastTicks: 8 }, { id: 'fire_ball', name: 'Fire Ball', baseCastTicks: 10 }];
    TestBed.configureTestingModule({ imports: [CastTimeChartComponent], providers: [
      { provide: CatalogService, useValue: { skills: signal(skills) } }, { provide: CharacterStore, useValue: { character: () => ({ castTimeReduction: 199 }) } },
    ] });
    TestBed.inject(LocaleService).setLocale('pt-BR');
    const fixture = TestBed.createComponent(CastTimeChartComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const rows = cells(page);
    expect(rows[0]).toEqual(['0 a 99', '—', '2 s', '4 s', '5 s']);
    expect(rows[1].slice(1)).toEqual(['−0,5 s', '1,5 s', '3,5 s', '4,5 s']);
    expect(rows[4]).toEqual(['400 a 499', '−2 s', 'Na hora', '2 s', '3 s']);
    expect(page.querySelectorAll('tr.own').length).toBe(1);
    expect(page.querySelector('tr.own')!.textContent).toContain('100 a 199');
    expect(page.querySelector('.mine')!.textContent).toMatch(/199\s.*200/s);
    expect(page.textContent).toContain('50 de DES cortam meio segundo');
  });

  it('shows what each attribute gives', () => {
    TestBed.configureTestingModule({ imports: [AttributeChartComponent] });
    TestBed.inject(LocaleService).setLocale('pt-BR');
    const fixture = TestBed.createComponent(AttributeChartComponent);
    fixture.detectChanges();
    const rows = cells(fixture.nativeElement);
    expect(rows.map(([name]) => name)).toEqual(['FOR', 'AGI', 'DES', 'VIT', 'INT', 'SOR']);
    expect(rows[2][2]).toContain('+40 Redução do Tempo de Conjuração');
    expect(rows[3][2]).toContain('+360 HP');
    expect(rows[3][2]).toContain('+1 Regeneração de HP a cada 10 s');
    expect(rows[5][2]).toContain('+6% Crítico');
  });
});
