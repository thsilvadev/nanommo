import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GambitEditorComponent } from './gambit-editor.component';
import { ApiService } from '../../core/api.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { PartyStore } from '../../core/party.store';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';

describe('Gambit action selector', () => {
  const makeLine = (action: any) => ({ priority: 1, enabled: true, conditions: [{ id: 'self_hp', params: {} }], action });
  async function setup(lines: any[], tournament = false, level?: number) {
    const conditions = [{ id: 'self_hp', scope: 'Self', label: 'Self HP', params: [] }];
    const actions = [{ id: 'attack', label: 'Attack current target', params: [] }, { id: 'use_skill', label: 'Use skill...', params: [{ name: 'skillId', type: 'skillRef' }] }, { id: 'use_item', label: 'Use item...', params: [{ name: 'itemId', type: 'itemRef' }] }];
    await TestBed.configureTestingModule({ imports: [GambitEditorComponent], providers: [
      { provide: ApiService, useValue: { get: (url: string) => of(url === '/gambits' ? [{ id: 'page', title: 'Page', lines }] : url === '/gambits/tournament' ? { lines } : []) } },
      { provide: CharacterStore, useValue: { character: () => ({ knownItemIds: ['potion'], level }) } },
      { provide: InventoryStore, useValue: { load: async () => {}, equipment: () => [] } },
      { provide: CatalogService, useValue: { gambits: () => ({ conditions, actions }), items: () => [{ id: 'potion', name: 'Potion', type: 'consumable', effect: { type: 'heal_hp' }, levelReq: 13 }], item: () => null, skills: () => [], load: async () => {} } },
      { provide: CombatActionsStore, useValue: { feedback: () => [], serverActions: () => [], page: () => null, busy: () => false } },
      { provide: PartyStore, useValue: { actions: () => [] } },
      { provide: BrowserNotificationsService, useValue: { hasAcknowledged: () => true, acknowledge: async () => {} } },
    ] }).compileComponents();
    const fixture = TestBed.createComponent(GambitEditorComponent);
    fixture.componentInstance.tournament = tournament;
    await fixture.whenStable(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    return fixture;
  }
  it('marks the exact tournament line referencing a missing courtesy item', async () => {
    const line = makeLine({ id: 'use_item', params: { itemId: 'potion' } });
    const fixture = await setup([makeLine({ id: 'attack' }), line, { ...line, enabled: false }], true);
    const rows = fixture.nativeElement.querySelectorAll('.gambit-line');
    expect(rows.length).toBe(3);
    expect(rows[0].querySelector('.gambit-warning')).toBeNull();
    expect(rows[1].querySelector('.gambit-warning')?.title).toContain('Potion');
    expect(rows[2].querySelector('.gambit-warning')).toBeNull();
    fixture.componentInstance.tournamentItems = ['potion'];
    fixture.detectChanges();
    expect(rows[1].querySelector('.gambit-warning')).toBeNull();
  });
  it('marks a line with a potion above the character level', async () => {
    const fixture = await setup([makeLine({ id: 'use_item', params: { itemId: 'potion' } })], false, 12);
    expect(fixture.nativeElement.querySelector('.gambit-warning')?.title).toBe('You can drink this from level 13.');
  });
  it('keeps the selected action visible after change detection and subsequent edits', async () => {
    const line = makeLine({ id: 'attack' });
    const fixture = await setup([line]);
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('.action-block > select');
    for (const key of ['use_item:self', 'use_skill', 'attack']) {
      select.value = key; select.dispatchEvent(new Event('change')); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      const selectedOption = select.selectedOptions[0];
      fixture.detectChanges();
      expect(select.selectedOptions[0]).withContext('option remains stable during updates: ' + key).toBe(selectedOption);
      expect(select.value).withContext(key).toBe(key);
      expect(fixture.componentInstance.actionKey(line)).toBe(key);
    }
  });
});
