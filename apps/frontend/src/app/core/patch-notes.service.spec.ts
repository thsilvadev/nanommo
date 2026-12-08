import { TestBed } from '@angular/core/testing';
import { PatchNotesService, PatchNoteEntry } from './patch-notes.service';

const notes = (t: string) => ({ title: { pt: t, en: t }, body: { pt: 'b', en: 'b' } });

describe('PatchNotesService', () => {
  let service: PatchNotesService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PatchNotesService);
  });

  it('stays empty and hides the version when the file is missing', async () => {
    spyOn(window, 'fetch').and.resolveTo(new Response('not found', { status: 404 }));
    await service.load();
    expect(service.entries()).toEqual([]);
    expect(service.currentVersion()).toBeNull();
    expect(service.posts()).toEqual([]);
  });

  it('exposes the newest version and only entries with notes as posts', async () => {
    const data: PatchNoteEntry[] = [
      { version: '0.2.47', date: '2026-12-10T00:00:00.000Z', pr: 3, notes: notes('c') },
      { version: '0.2.46', date: '2026-12-09T00:00:00.000Z', pr: 2, notes: null },
      { version: '0.2.45', date: '2026-12-08T00:00:00.000Z', pr: 1, notes: notes('a') },
    ];
    spyOn(window, 'fetch').and.resolveTo(new Response(JSON.stringify(data), { status: 200 }));
    await service.load();
    expect(service.currentVersion()).toBe('0.2.47');
    expect(service.posts().length).toBe(2);
  });

  it('drops malformed entries from a hand-edited file instead of breaking', async () => {
    const data = [null, { version: '0.2.48', notes: { title: { pt: 'x' } } }, { version: '0.2.47', date: '2026-12-10T00:00:00.000Z', pr: 3, notes: notes('c') }, 'junk'];
    spyOn(window, 'fetch').and.resolveTo(new Response(JSON.stringify(data), { status: 200 }));
    await service.load();
    expect(service.currentVersion()).toBe('0.2.48');
    expect(service.posts().map((e) => e.version)).toEqual(['0.2.47']);
  });

  it('survives a network error', async () => {
    spyOn(window, 'fetch').and.rejectWith(new TypeError('offline'));
    await service.load();
    expect(service.currentVersion()).toBeNull();
  });
});
