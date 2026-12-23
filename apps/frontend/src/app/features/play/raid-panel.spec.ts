import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { simulateBattleV2Solo } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { PartyStore } from '../../core/party.store';
import { UiClockService } from '../../core/ui-clock.service';
import { VendorStore } from '../../core/vendor.store';
import { GameAudioService } from '../../shared/game-audio.service';
import { soloCombatTimers } from '../../shared/combat-timers';
import { damageFeedbackStyle } from '../../shared/battle-feedback-style';
import { BattleLogsComponent } from './battle-logs.component';
import { battleEventTone } from './battle-event-text';
import { GrindInfo } from './components';
import { MONSTER_PICTURE_RENDER } from './monster-picture.service';

const mob = (id: string, name: string, hp: number): any => ({ id, name, level: 9, hp, atk: 20, matk: 1, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, atkSpeedTicks: 6, moveSpd: 80, combatStyle: 'melee', basicAttackDamageType: 'melee', basicAttackRange: 0, drops: [], gambit: [{ conditions: [{ id: 'always' }], action: { id: 'attack' } }] });
const bandit = mob('mon_bandit', 'Bandit', 600), wolf = mob('mon_direwolf', 'Dire Wolf', 300);
const hero: any = { characterId: 'c', characterName: 'Hero', level: 10, hp: 2000, sp: 50, maxHp: 2000, maxSp: 50, atk: 60, matk: 1, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 5, dex: 5, luk: 5, attackSpeed: 200, moveSpeed: 120, skills: {}, skillDefs: {}, statusEffects: [] };
const page: any = { lines: [{ priority: 1, enabled: true, conditions: [{ id: 'foe_nearest' }], action: { id: 'attack' } }] };
const START = Date.now() - 4000;

/** A battle exactly as the server queues it. */
function battle(raider?: any): any {
  const sim = simulateBattleV2Solo(hero, bandit, page, 'seed', { raidMonsterDefinition: raider });
  return { id: 'b1', characterId: 'c', sequenceIndex: 0, tickDurationMs: 500, mapId: 'map', monsterId: 'mon_bandit', startAt: new Date(START).toISOString(), endAt: new Date(START + sim.durationTicks * 500).toISOString(), outcome: sim.outcome, log: { ...sim.log, durationTicks: sim.durationTicks, v2Events: sim.v2Result.events } };
}

describe('a raid in the solo panels', () => {
  const catalog: any = { monster: (id: string) => [bandit, wolf].find((m) => m.id === id) ?? null, statusEffect: () => null, statusEffects: () => [], skills: () => [], item: () => null, items: () => [], itemName: (id: string) => id, itemIcon: () => '', maps: () => [], monsters: () => [bandit, wolf] };
  const now = signal(START);
  function panel(entry: any) {
    const character: any = { id: 'c', name: 'Hero', status: 'grinding', currentMapId: 'map', level: 10, lastGrindStance: 'hunting', diet: [] };
    TestBed.configureTestingModule({ imports: [GrindInfo], providers: [
      { provide: CatalogService, useValue: catalog }, { provide: UiClockService, useValue: { now } },
      { provide: BattleStore, useValue: { active: () => entry, state: () => 'ready', death: () => null, lastResolved: () => null, sessionDrops: () => [] } },
      { provide: CharacterStore, useValue: { character: () => character } }, { provide: InventoryStore, useValue: { items: () => [] } },
      { provide: PartyStore, useValue: { battle: () => null, party: () => null } }, { provide: ApiService, useValue: {} }, { provide: GameAudioService, useValue: { play() {} } },
      { provide: VendorStore, useValue: { modal: () => null, saleConfirmation: () => null } },
      { provide: MONSTER_PICTURE_RENDER, useValue: async () => 'data:image/png;base64,iVBORw0KGgo=' },
    ] });
    const fixture = TestBed.createComponent(GrindInfo);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows the second monster with its own name, level and HP, and names it in the feed', () => {
    const entry = battle(wolf);
    now.set(START + 10_000);
    const { fixture, el } = panel(entry);
    const row = el.querySelector('.raider')!;
    expect(row.querySelector('.raider-name strong')?.textContent).toBe('Dire Wolf Lv.9');
    const at = entry.log.events.filter((e: any) => e.tick <= 20).at(-1).hpRemaining;
    expect(row.querySelector('.raider-name b')?.textContent).toBe(`${at.raid} / 300`);
    expect(el.querySelector('.foe strong')?.textContent).toContain('Bandit');
    const feed = el.querySelector('.event-feed')!.textContent!;
    expect(feed).toContain('Dire Wolf hits Hero');
    expect(feed).toContain('Bandit hits Hero');
    // The end of the fight: one monster down, then both.
    const wolfDies = entry.log.events.find((e: any) => e.hpRemaining.raid <= 0).tick;
    now.set(START + wolfDies * 500);
    fixture.detectChanges();
    expect(el.querySelector('.raider')?.classList).toContain('raider-dead');
    expect(el.querySelector('.raider-name b')?.textContent).toBe('0 / 300');
  });

  it('shows no second row for a lone monster', () => {
    now.set(START + 4000);
    expect(panel(battle()).el.querySelector('.raider')).toBeNull();
  });

  it('keeps the timers of the two monsters apart', () => {
    const entry = battle(wolf);
    const wolfActor = entry.log.header.v2Input.actors.find((a: any) => a.encounterRole === 'raid');
    wolfActor.snapshot.statusEffects = [{ type: 'bleed', appliedAtTick: 0, expiresAtTick: 40 }];
    entry.log.v2Events = []; // engine events would replace the opening statuses
    expect(soloCombatTimers(entry, 'raid', START + 1000).length).toBe(1);
    expect(soloCombatTimers(entry, 'monster', START + 1000).length).toBe(0);
    expect(soloCombatTimers(battle(), 'raid', START + 1000)).toEqual([]);
  });

  it('treats the raider as an enemy in tones and names it in Battle Logs', () => {
    expect(battleEventTone({ actor: 'raid', action: 'attack', damage: 5 })).toBe('incoming');
    expect(battleEventTone({ actor: 'raid', action: 'regen', hpGain: 5 })).toBe('foe-regen');
    expect(damageFeedbackStyle({ target: 'raid', damage: 5 })).toBe('monster-damage');
    const logs: any = Object.create(BattleLogsComponent.prototype);
    const entry = { ...battle(wolf), monsterName: 'Bandit', raidMonsterName: 'Dire Wolf' };
    Object.assign(logs, { locale: { locale: () => 'en-US' }, selected: () => entry, character: { character: () => null }, catalog });
    expect(logs.enemies(entry)).toBe('Bandit, Dire Wolf');
    expect(logs.enemies({ monsterName: 'Bandit' })).toBe('Bandit');
    expect(logs.eventText({ actor: 'raid', target: 'character', action: 'attack', damage: 7, hit: true })).toBe('Dire Wolf hits Hero for 7 damage.');
    expect(logs.eventText({ actor: 'character', target: 'raid', action: 'attack', damage: 7, hit: true })).toBe('Hero hits Dire Wolf for 7 damage.');
    expect(logs.eventText({ actor: 'character', target: 'monster', action: 'attack', damage: 7, hit: true })).toBe('Hero hits Bandit for 7 damage.');
  });

  it('shows a monster that got away as gone, not as alive or dead', () => {
    for (const side of ['raid', 'monster']) {
      const entry = battle(wolf);
      entry.log.events = [...entry.log.events.filter((e: any) => e.tick < 6), { tick: 6, actor: side, target: side, action: 'flee_success', hpRemaining: entry.log.events[0].hpRemaining }];
      now.set(START + 2000);
      TestBed.resetTestingModule();
      const { fixture, el } = panel(entry);
      const block = () => el.querySelector(side === 'raid' ? '.raider' : '.hp-block')!;
      expect(block().classList).withContext('still here').not.toContain('foe-gone');
      now.set(START + 3000);
      fixture.detectChanges();
      expect(block().classList).withContext(side).toContain('foe-gone');
      expect(block().textContent).toContain('Got away');
      expect((block().querySelector('.foe-hp i') as HTMLElement).style.width).toBe('0%');
      const other = el.querySelector(side === 'raid' ? '.hp-block' : '.raider')!;
      expect(other.textContent).not.toContain('Got away');
    }
  });

  it('never calls a defeat an escape in Battle Logs', () => {
    const logs: any = Object.create(BattleLogsComponent.prototype);
    logs.locale = { t: (text: string) => text };
    expect(logs.resultLabel({ outcome: 'win', escaped: true })).toBe('GOT AWAY');
    expect(logs.resultLabel({ outcome: 'loss', escaped: true })).toBe('DEFEAT');
  });
});
