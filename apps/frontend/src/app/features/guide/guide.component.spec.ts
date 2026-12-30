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
    const text = topic.querySelector('p')!.textContent!;
    for (const def of GAME_WINDOW_DEFS) expect(text).toContain(`(${def.key.toUpperCase()})`);
    expect(text).toContain('Amigos (F)');
    for (const shortcut of ['Ctrl+clique', 'Shift+clique', '/pm', '/r', '/block', 'Enter']) expect(text).toContain(shortcut);
    expect(text).not.toContain('{');
  });
});
