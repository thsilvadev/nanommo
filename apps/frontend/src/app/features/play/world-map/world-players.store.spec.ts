import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { ApiService } from '../../../core/api.service';
import { SocialStore } from '../../../core/social.store';
import { WorldPlayersStore } from './world-players.store';

describe('WorldPlayersStore', () => {
  const player = (id: string) => ({ characterId: id, name: id, level: 1, partyId: null, look: null });
  const flush = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
  it('reads on opening and every 15 s, not on each zoom, and keeps nothing of another character', async () => {
    jasmine.clock().install(); jasmine.clock().mockDate(new Date(2026, 11, 29));
    try {
      let answer: any = of({ maps: [{ mapId: 'm', total: 3, offline: 1, online: [player('ana'), player('bia')] }] }), reads = 0;
      const blocked = signal<string[]>([]);
      TestBed.configureTestingModule({ providers: [
        { provide: ApiService, useValue: { get: () => { reads++; return answer; } } },
        { provide: SocialStore, useValue: { isBlocked: (id: string) => blocked().includes(id) } },
      ] });
      const store = TestBed.inject(WorldPlayersStore);
      store.start('me'); await flush();
      expect([reads, store.maps()[0].total]).toEqual([1, 3]);
      blocked.set(['bia']);
      expect([store.maps()[0].total, store.maps()[0].online.map((p) => p.name)]).toEqual([2, ['ana']]);
      store.stop(); jasmine.clock().tick(5000); store.start('me');
      expect(reads).withContext('zoomed out and in').toBe(1);
      answer = throwError(() => new Error('down'));
      jasmine.clock().tick(15_000); await flush();
      expect([reads, store.maps().length]).withContext('a failed read keeps what was there').toEqual([2, 1]);
      const late = new Subject(); answer = late;
      jasmine.clock().tick(15_000);
      answer = of({ maps: [] }); store.start('other');
      late.next({ maps: [{ mapId: 'm', total: 9, offline: 9, online: [] }] }); late.complete(); await flush();
      expect([reads, store.maps()]).toEqual([4, []]);
      store.stop(); jasmine.clock().tick(60_000); expect(reads).toBe(4);
    } finally { jasmine.clock().uninstall(); }
  });
});
