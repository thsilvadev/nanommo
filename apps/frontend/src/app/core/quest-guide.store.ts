import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { CatalogService } from './catalog.service';
import { BrowserNotificationsService } from './browser-notifications.service';
import { CharacterStore, InventoryStore } from './game.store';
import type { InventoryItem } from './game.models';
import { QuestsStore } from './quests.store';
import { VendorStore } from './vendor.store';

/** Over an NPC's head: a new quest (yellow !), one under way (grey !), one ready to hand in (yellow ?). */
export type NpcMark = 'available' | 'active' | 'ready';
export type NpcMarks = Readonly<Record<string, NpcMark>>;

export interface TrackedObjective { id: string; done: boolean; type: string; npcText?: any; lines: { itemId?: string; have: number; need: number }[]; raw: any }
export interface TrackedQuest { id: string; questId: string; ready: boolean; quest: any; objectives: TrackedObjective[] }

/** What is still missing for the first weapon; null once the character owns one. */
export interface FirstWeaponGoal { gold: number; price: number; partsWorth: number }

/** Remembered per character: whoever has owned a weapon and sold it is not looking for the first one. */
const WEAPON_OWNED_KEY = 'nanommo:first-weapon:';
const WEAPON_SELLER = 'blacksmith_loren';
const RELOAD_DELAY_MS = 400;

const RANK: Record<NpcMark, number> = { active: 0, available: 1, ready: 2 };
/** The mark each NPC wears: what can be handed in beats what can be taken, which beats what is under way. */
export function npcMarks(offered: readonly string[], active: readonly TrackedQuest[]): NpcMarks {
  const marks: Record<string, NpcMark> = {};
  const put = (npcId: string | undefined, mark: NpcMark) => { if (npcId && (!marks[npcId] || RANK[mark] > RANK[marks[npcId]])) marks[npcId] = mark; };
  for (const row of active) put(row.quest.turnInNpcId, row.ready ? 'ready' : 'active');
  for (const npcId of offered) put(npcId, 'available');
  return marks;
}

/** A quest's progress with the bag as it is now: the server's list is only read when quests change. */
export function trackQuest(quest: any, bag: readonly InventoryItem[], questOnly: (itemId: string) => boolean): TrackedQuest {
  const owned = (itemId: string) => bag.filter(row => row.itemId === itemId && (!questOnly(itemId) || (row.instanceData as any)?.questInstanceId === quest.id))
    .reduce((sum, row) => sum + Number(row.quantity), 0);
  const objectives = (quest.objectives ?? []).map((raw: any): TrackedObjective => {
    const lines = raw.type === 'deliver_items' ? (raw.items ?? []).map((item: any) => ({ itemId: item.itemId, have: owned(item.itemId), need: Number(item.quantity) }))
      : raw.itemId && raw.requiredItems !== undefined ? [{ itemId: raw.itemId, have: owned(raw.itemId), need: Number(raw.requiredItems) }]
      : [{ have: Number(raw.ownedItems ?? raw.progress ?? 0), need: Number(raw.requiredItems ?? raw.required ?? 1) }];
    return { id: raw.id, type: raw.type, raw, lines, done: lines.length > 0 && lines.every((line: { have: number; need: number }) => line.have >= line.need) };
  });
  return { id: quest.id, questId: quest.questId, quest, objectives, ready: objectives.length > 0 && objectives.every((o: TrackedObjective) => o.done) };
}

function hadWeapon(characterId: string): boolean {
  try { return localStorage.getItem(WEAPON_OWNED_KEY + characterId) === '1'; } catch { return false; }
}
function rememberWeapon(characterId: string): void {
  try { localStorage.setItem(WEAPON_OWNED_KEY + characterId, '1'); } catch { /* Storage off: the goal only looks at what is owned now. */ }
}

@Injectable({ providedIn: 'root' })
export class QuestGuideStore {
  private readonly character = inject(CharacterStore);
  private readonly inventory = inject(InventoryStore);
  private readonly catalog = inject(CatalogService);
  private readonly quests = inject(QuestsStore);
  private readonly vendor = inject(VendorStore);
  private readonly notifications = inject(BrowserNotificationsService);

  private readonly bag = computed(() => this.inventory.items().filter(row => row.location === 'inventory'));

  readonly active = computed<TrackedQuest[]>(() => (this.quests.state()?.active ?? [])
    .map(quest => trackQuest(quest, this.bag(), id => (this.catalog.item(id) as any)?.questOnly === true)));

  /** Quests this character can take and has not looked at yet. */
  readonly offered = computed<any[]>(() => this.vendor.availableQuestNotifications()
    .filter((quest: any) => !this.notifications.hasAcknowledged('quest:' + quest.id)));

  readonly marks = computed<NpcMarks>(() => npcMarks(this.offered().map(quest => String(quest.giverNpcId)), this.active()));

  private isWeapon(itemId: string) { return (this.catalog.item(itemId) as any)?.slot === 'mainHand'; }
  private readonly ownsWeapon = computed(() => this.inventory.equipment().some(row => row.slot === 'mainHand')
    || this.inventory.items().some(row => this.isWeapon(row.itemId)));

  /** At any level, until a weapon reaches the character: bought, traded, mailed or dropped. */
  readonly firstWeapon = computed<FirstWeaponGoal | null>(() => {
    const character = this.character.character();
    if (!character || this.inventory.state() !== 'loaded' || !this.catalog.items().length) return null;
    if (this.ownsWeapon() || hadWeapon(character.id)) return null;
    const vendor = (this.catalog.npcCatalog().find((npc: any) => npc.id === WEAPON_SELLER) as any)?.vendor;
    const prices = (vendor?.sellStock ?? []).filter((row: any) => this.isWeapon(row.itemId)).map((row: any) => Number(row.price)).filter((price: number) => price > 0);
    if (!prices.length) return null;
    const rate = Number(vendor.buyRatePercent ?? 0) / 100;
    const partsWorth = this.bag().reduce((sum, row) => {
      const item = this.catalog.item(row.itemId) as any;
      return item?.type === 'monster_part' ? sum + Number(row.quantity) * Math.floor(Number(item.marketBasePrice ?? 0) * rate) : sum;
    }, 0);
    return { gold: Number(character.gold ?? 0), price: Math.min(...prices), partsWorth };
  });

  constructor() {
    effect(() => {
      const id = this.character.character()?.id;
      if (id && this.inventory.state() === 'loaded' && this.ownsWeapon()) rememberWeapon(id);
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seen = '';
    effect(() => {
      const character = this.character.character();
      if (!character) return;
      // Taking or handing in a quest changes these; the bag is followed live. Only an objective the bag cannot tell
      // (a number of kills) needs the server again after each battle.
      const kills = (this.quests.state()?.active ?? []).some((quest: any) => (quest.objectives ?? []).some((o: any) => o.type !== 'deliver_items' && !o.itemId));
      const now = JSON.stringify([character.id, this.vendor.availableQuestNotifications().map((q: any) => q.id), this.vendor.questInteraction()?.kind ?? null, kills ? character.stateVersion : 0]);
      if (now === seen) return;
      seen = now;
      untracked(() => { clearTimeout(timer); timer = setTimeout(() => void this.quests.load().catch(() => { /* The next change asks again. */ }), RELOAD_DELAY_MS); });
    });
  }
}
