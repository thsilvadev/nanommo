import { Component, computed, inject } from '@angular/core';
import { LocaleService } from '../../core/locale.service';
import { PatchNotesService } from '../../core/patch-notes.service';
import { MdBlock, renderMarkdownLite } from '../../core/markdown-lite';

type PostView = { version: string; date: string; title: string; blocks: MdBlock[] };

@Component({
  selector: 'app-patch-notes',
  standalone: true,
  templateUrl: './patch-notes.component.html',
  styleUrl: './patch-notes.component.css',
})
export class PatchNotesComponent {
  private readonly patchNotes = inject(PatchNotesService);
  readonly locale = inject(LocaleService);

  readonly posts = computed<PostView[]>(() => {
    const locale = this.locale.locale();
    const lang = locale === 'pt-BR' ? 'pt' : 'en';
    return this.patchNotes.posts().map((entry) => ({
      version: entry.version,
      date: new Date(entry.date).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
      title: entry.notes!.title[lang],
      blocks: renderMarkdownLite(entry.notes!.body[lang]),
    }));
  });

  constructor() {
    void this.patchNotes.load();
  }
}
