import { TestBed } from '@angular/core/testing';
import { defaultAppearance } from '@nanommo/shared';
import { CHARACTER_VIEWER_ENV } from '../../../shared/character-viewer/character-viewer.component';
import { CatalogService } from '../../../core/catalog.service';
import { TournamentShowcaseComponent } from './tournament-showcase.component';

const COLORS = ['yellow', 'green', 'white', 'black', 'purple', 'brown', 'blue', 'red'];
const look = { appearance: defaultAppearance(), sex: 'male', heightCm: 180, dominantHand: 'right' as const };
const roster = COLORS.flatMap((team) => [0, 1, 2, 3, 4].map((i) => ({ id: `${team}-${i}`, name: `${team} ${i}`, team, main: ['bow'], look })));

describe('TournamentShowcaseComponent', () => {
  async function render(side: 'left' | 'right', secondsLeft: number, fighters: any[] = roster) {
    await TestBed.configureTestingModule({
      imports: [TournamentShowcaseComponent],
      providers: [
        { provide: CHARACTER_VIEWER_ENV, useValue: { assetBase: '/assets/character/', webglAvailable: () => false } },
        { provide: CatalogService, useValue: { item: () => ({ weaponType: 'bow' }) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(TournamentShowcaseComponent);
    const now = 9_000_000;
    fixture.componentRef.setInput('side', side);
    fixture.componentRef.setInput('roster', fighters);
    fixture.componentRef.setInput('colors', COLORS);
    fixture.componentRef.setInput('deadline', new Date(now + secondsLeft * 1000).toISOString());
    fixture.componentRef.setInput('clock', () => now);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the fighter whose 10 s slot is running, on its side', async () => {
    const left = await render('left', 137);
    expect(left.querySelector('.showcase-name')?.textContent).toContain('green 1');
    expect(left.querySelector('app-character-viewer')).not.toBeNull();
    expect(left.querySelector('.showcase-count')?.textContent).toContain('7/20');
    expect(left.querySelector('[data-team]')?.getAttribute('data-team')).toBe('green');
  });

  it('starts the right box with the first fighter of the fifth team', async () => {
    const right = await render('right', 200);
    expect(right.querySelector('.showcase-name')?.textContent).toContain('purple 0');
    expect(right.querySelector('.showcase-weapon')?.getAttribute('src')).toContain('bow');
  });

  it('shows the clenched-fist icon for a fighter with no weapon', async () => {
    const bare = roster.map((fighter) => ({ ...fighter, main: [] }));
    const right = await render('right', 200, bare);
    expect(right.querySelector('.showcase-weapon')?.getAttribute('src')).toContain('unarmed');
  });
});
