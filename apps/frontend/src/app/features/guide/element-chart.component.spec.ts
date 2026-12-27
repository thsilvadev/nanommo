import { TestBed } from '@angular/core/testing';
import { LocaleService } from '../../core/locale.service';
import { ElementChartComponent } from './element-chart.component';

describe('ElementChartComponent', () => {
  it('shows the multipliers of the battle, in the player\'s language', () => {
    TestBed.configureTestingModule({ imports: [ElementChartComponent] });
    TestBed.inject(LocaleService).locale.set('pt-BR');
    const fixture = TestBed.createComponent(ElementChartComponent);
    fixture.detectChanges();
    const rows = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')).map(row => Array.from(row.children).map(cell => cell.textContent!.trim()));
    // Columns: earth, water, fire, wind, holy, shadow.
    expect(rows[0]).toEqual(['Terra', '×0,5', '×1', '×0,75', '×1,5', '×1', '×1']);
    expect(rows[2]).toEqual(['Fogo', '×1,5', '×0,75', '×0,5', '×1', '×1', '×1']);
    expect(rows[4]).toEqual(['Sagrado', '×1', '×1', '×1', '×1', '×0,5', '×1,5']);
    expect(rows[5]).toEqual(['Sombras', '×1', '×1', '×1', '×1', '×1,5', '×0,5']);
    expect(fixture.nativeElement.querySelectorAll('td.strong').length).toBe(6);
  });
});
