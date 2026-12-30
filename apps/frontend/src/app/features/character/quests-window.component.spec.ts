import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { LocaleService } from '../../core/locale.service';
import { QuestsStore } from '../../core/quests.store';
import { VendorStore } from '../../core/vendor.store';
import { QuestsWindowComponent } from './quests-window.component';

describe('Quests window', () => {
  it('says who to take a finished quest to, wherever I am, and turns nothing in itself', async () => {
    const quest = (id: string, canTurnIn: boolean, objective: object) => ({ id, title: id, description: '', giverNpcName: 'Ana', turnInNpcName: 'Uncle Phillip', canTurnIn, objectives: [{ id: 'o', type: 'kill', progress: 1, required: 1, ...objective }] });
    const posts: string[] = [];
    TestBed.configureTestingModule({ imports: [QuestsWindowComponent], providers: [
      { provide: ApiService, useValue: { post: (path: string) => { posts.push(path); return of({}); } } },
      { provide: CatalogService, useValue: { itemName: (id: string) => id } },
      { provide: VendorStore, useValue: { refreshAvailableQuestNotifications: async () => {}, loadQuestStateOnly: async () => {} } },
      { provide: QuestsStore, useValue: { state: signal({ active: [quest('carry', true, { type: 'deliver_items', items: [] }), quest('hunt', false, { completed: true }), quest('going', false, {})], completed: [] }), fresh: async () => {}, load: async () => {}, signature: signal('') } },
    ] });
    TestBed.inject(LocaleService).setLocale('en-US');
    const fixture = TestBed.createComponent(QuestsWindowComponent); fixture.detectChanges(); await fixture.whenStable();
    const cards = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.quest-card'));
    expect(cards.map((card) => card.querySelector('.ready')?.textContent)).toEqual(['Take the items to Uncle Phillip.', 'Go talk to Uncle Phillip.', undefined]);
    expect(cards.map((card) => Array.from(card.querySelectorAll('button')).map((button) => button.textContent))).toEqual([['Abandon'], ['Abandon'], ['Abandon']]);
    cards[2].querySelector('button')!.click(); await fixture.whenStable();
    expect(posts).toEqual(['/quests/going/abandon']);
  });
});
