import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { PatchNotesComponent } from './patch-notes.component';
import { PatchNoteEntry, PatchNotesService } from '../../core/patch-notes.service';
import { LocaleService } from '../../core/locale.service';

const entry = (version: string, en: string, pt: string): PatchNoteEntry => ({
  version, date: '2026-12-10T12:00:00.000Z', pr: 1,
  notes: { title: { en, pt }, body: { en: 'Body **bold**\n\n- item', pt: 'Corpo' } },
});

describe('PatchNotesComponent', () => {
  const posts = signal<PatchNoteEntry[]>([]);

  function render() {
    TestBed.configureTestingModule({
      imports: [PatchNotesComponent],
      providers: [{ provide: PatchNotesService, useValue: { posts, load: () => Promise.resolve() } }],
    });
    const fixture = TestBed.createComponent(PatchNotesComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    posts.set([entry('0.2.47', 'New arena', 'Arena nova'), entry('0.2.45', 'Old', 'Antigo')]);
  });

  it('renders one article per post with the English title and version', () => {
    const fixture = render();
    TestBed.inject(LocaleService).setLocale('en-US');
    fixture.detectChanges();
    const articles = fixture.nativeElement.querySelectorAll('article');
    expect(articles.length).toBe(2);
    expect(articles[0].querySelector('h2').textContent).toContain('New arena');
    expect(articles[0].textContent).toContain('v0.2.47');
    expect(articles[0].querySelector('strong').textContent).toBe('bold');
  });

  it('switches to Portuguese with the locale', () => {
    const fixture = render();
    TestBed.inject(LocaleService).setLocale('pt-BR');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('article h2').textContent).toContain('Arena nova');
  });

  it('shows the empty state when there are no posts', () => {
    posts.set([]);
    const fixture = render();
    TestBed.inject(LocaleService).setLocale('en-US');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No patch notes yet.');
  });
});
