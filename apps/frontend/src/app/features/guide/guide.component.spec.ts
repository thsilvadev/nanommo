import { TestBed } from '@angular/core/testing';
import { GAME_WINDOWS } from '../../core/game-windows.store';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { GAME_WINDOW_DEFS } from '../play/windows/game-window-defs';
import { GuideComponent } from './guide.component';

describe('Guide', () => {
  afterEach(() => TestBed.inject(LocaleService).setLocale('en-US'));

  it('lists the shortcuts, with every window and its key', () => {
    TestBed.configureTestingModule({ imports: [GuideComponent], providers: [{ provide: GAME_WINDOWS, useValue: GAME_WINDOW_DEFS }, { provide: CharacterStore, useValue: { character: () => null } }] });
    TestBed.inject(LocaleService).setLocale('pt-BR');
    const fixture = TestBed.createComponent(GuideComponent);
    fixture.detectChanges();
    const topic = Array.from(fixture.nativeElement.querySelectorAll('details') as NodeListOf<HTMLElement>).find((row) => row.querySelector('summary')!.textContent === 'Atalhos')!;
    const text = topic.querySelector('.answer')!.textContent!;
    const rows = Array.from(topic.querySelectorAll('tr')).map((row) => Array.from(row.children).map((cell) => cell.textContent!.trim()));
    for (const def of GAME_WINDOW_DEFS) expect(rows.some(([key]) => key === def.key.toUpperCase())).withContext(def.key).toBeTrue();
    expect(rows).toContain(['F', 'Amigos']);
    for (const shortcut of ['Ctrl+clique', 'Shift+clique', '/pm', '/r', '/block', 'Enter']) expect(text).toContain(shortcut);
    expect(text).not.toContain('{');
  });

  it('leaves no notation on the screen, and every shortcut to a part leads somewhere', () => {
    TestBed.configureTestingModule({ imports: [GuideComponent], providers: [{ provide: GAME_WINDOWS, useValue: GAME_WINDOW_DEFS }, { provide: CharacterStore, useValue: { character: () => null } }] });
    for (const locale of ['pt-BR', 'en-US'] as const) {
      TestBed.inject(LocaleService).setLocale(locale);
      const fixture = TestBed.createComponent(GuideComponent);
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      for (const answer of Array.from(page.querySelectorAll('.answer'))) expect(answer.textContent).not.toMatch(/\*\*|`| \| /);
      const scrolled: string[] = [];
      page.querySelectorAll<HTMLElement>('[data-guide]').forEach((part) => part.scrollIntoView = () => { scrolled.push(part.dataset['guide']!); });
      page.querySelectorAll<HTMLElement>('nav button').forEach((button) => button.click());
      expect(scrolled).toEqual(['first-steps', 'combat', 'attributes', 'cast', 'elements', 'towns', 'idle-lords']);
    }
  });
});
