import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BrowserNotificationsService } from './browser-notifications.service';
import { CatalogService } from './catalog.service';
import { CharacterStore, InventoryStore } from './game.store';
import { QuestGuideStore, npcMarks, trackQuest } from './quest-guide.store';
import { QuestsStore } from './quests.store';
import { VendorStore } from './vendor.store';

const row = (itemId: string, quantity: number, extra: any = {}) => ({ id: itemId + quantity, itemId, quantity, location: 'inventory', ...extra }) as any;
const ring = { id: 'q1', questId: 'cecilia_lucky_ring', turnInNpcId: 'cecilia', objectives: [{ id: 'd', type: 'deliver_items', items: [{ itemId: 'gel', quantity: 20 }, { itemId: 'wing', quantity: 20 }] }] };

describe('quest guide', () => {
  it('follows the bag live and is ready only with everything in it', () => {
    const none = () => false;
    expect(trackQuest(ring, [row('gel', 20), row('gel', 3), row('wing', 19)], none).ready).toBeFalse();
    const done = trackQuest(ring, [row('gel', 20), row('wing', 20)], none);
    expect(done.ready).toBeTrue();
    expect(done.objectives[0].lines.map(l => l.have)).toEqual([20, 20]);
    // A quest-only item counts for its own quest.
    const drops = { id: 'q2', objectives: [{ id: 't', type: 'monster_drop', itemId: 'tear', requiredItems: 5 }] };
    expect(trackQuest(drops, [row('tear', 5, { instanceData: { questInstanceId: 'other' } })], () => true).ready).toBeFalse();
    expect(trackQuest(drops, [row('tear', 5, { instanceData: { questInstanceId: 'q2' } })], () => true).ready).toBeTrue();
    expect(trackQuest({ id: 'q3', objectives: [{ id: 'k', type: 'kill', progress: 4, required: 5 }] }, [], none).ready).toBeFalse();
  });

  it('marks: ready beats a new quest, which beats one under way', () => {
    const at = (npc: string, ready: boolean): any => ({ ready, quest: { turnInNpcId: npc } });
    expect(npcMarks([], [at('cecilia', false)])).toEqual({ cecilia: 'active' });
    expect(npcMarks(['cecilia'], [at('cecilia', false)])).toEqual({ cecilia: 'available' });
    expect(npcMarks(['cecilia', 'santa'], [at('cecilia', true)])).toEqual({ cecilia: 'ready', santa: 'available' });
  });

  describe('the first weapon', () => {
    const items = signal<any[]>([]), equipment = signal<any[]>([]), character = signal<any>({ id: 'c', level: 1, gold: 300 });
    const defs: Record<string, any> = { sword: { slot: 'mainHand' }, shield: { slot: 'offHand' }, gel: { type: 'monster_part', marketBasePrice: 90 }, bread: { type: 'food', marketBasePrice: 50 } };
    beforeEach(() => {
      for (const id of ['c', 'other']) localStorage.removeItem('nanommo:first-weapon:' + id);
      items.set([]); equipment.set([]); character.set({ id: 'c', level: 1, gold: 300 });
      TestBed.configureTestingModule({ providers: [
        { provide: CharacterStore, useValue: { character } },
        { provide: InventoryStore, useValue: { items, equipment, state: signal('loaded') } },
        { provide: CatalogService, useValue: { items: signal([{}]), item: (id: string) => defs[id], npcCatalog: signal([{ id: 'blacksmith_loren', vendor: { buyRatePercent: 40, sellStock: [{ itemId: 'shield', price: 500 }, { itemId: 'sword', price: 1000 }] } }]) } },
        { provide: QuestsStore, useValue: { state: signal({ active: [] }), load: async () => {} } },
        { provide: VendorStore, useValue: { availableQuestNotifications: signal([]), questInteraction: signal(null) } },
        { provide: BrowserNotificationsService, useValue: { hasAcknowledged: () => false } },
      ] });
    });

    it('counts the gold and what the monster parts are worth, until a weapon is owned', () => {
      const guide = TestBed.inject(QuestGuideStore);
      items.set([row('gel', 10), row('bread', 5)]);
      expect(guide.firstWeapon()).toEqual({ gold: 300, price: 1000, partsWorth: 360 });
      items.set([row('sword', 1)]);
      expect(guide.firstWeapon()).toBeNull();
      items.set([]); equipment.set([{ slot: 'mainHand', itemId: 'sword' }]);
      expect(guide.firstWeapon()).toBeNull();
    });

    it('is shown at any level, and never again once a weapon was owned', () => {
      character.set({ id: 'c', level: 30, gold: 0 });
      const guide = TestBed.inject(QuestGuideStore);
      expect(guide.firstWeapon()).not.toBeNull();
      items.set([row('sword', 1)]); TestBed.flushEffects();
      items.set([]); character.set({ id: 'c', level: 31, gold: 900 });
      expect(guide.firstWeapon()).toBeNull();
      character.set({ id: 'other', level: 1, gold: 0 });
      expect(guide.firstWeapon()).not.toBeNull();
    });
  });
});
