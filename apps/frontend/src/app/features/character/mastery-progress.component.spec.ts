import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { CatalogService } from '../../core/catalog.service';
import { BattleStore, CharacterStore } from '../../core/game.store';
import { ProgressionStore } from '../../core/progression.store';
import { MasteryWindowComponent } from './mastery-window.component';

describe('Mastery cumulative XP progress and authoritative refresh', () => {
  // Thresholds from the current curve (MASTERY_LEVEL_XP_THRESHOLDS): Level 7 starts at 5,382 XP,
  // Level 8 at 8,647 and the Level 10 cap at 21,152.
  it('derives relative XP, Level 7 and available points from each server snapshot', async () => {
    const row = { weaponType: 'greatsword', level: 6, xp: 5_381, spentSkillPoints: 6, skillRanks: { heavy_swing: 5 } };
    let rows = [row];
    TestBed.configureTestingModule({ imports: [MasteryWindowComponent], providers: [
      { provide: CharacterStore, useValue: { character: signal({ id: 'hero' }) } }, { provide: BattleStore, useValue: { lastResolved: signal(null) } },
      { provide: CatalogService, useValue: { items: signal([]), skills: signal([]) } }, { provide: ApiService, useValue: { get: () => of(rows) } },
      { provide: BrowserNotificationsService, useValue: {} },
    ] });
    TestBed.overrideComponent(MasteryWindowComponent, { set: { template: '', imports: [] } });
    const window = TestBed.createComponent(MasteryWindowComponent).componentInstance, progression = TestBed.inject(ProgressionStore);
    TestBed.flushEffects();
    window.selectWeapon('greatsword');
    const shows = async (next: typeof rows) => {
      rows = next; await progression.loadMastery();
      const { level, xpIntoLevel, xpToNextLevel, totalXp } = window.progress();
      return [level, xpIntoLevel, xpToNextLevel, totalXp, window.points()];
    };
    expect(await shows([row])).toEqual([6, 2_126, 2_127, 5_381, 0]);
    // As after a battle that crosses the Level 7 boundary.
    expect(await shows([{ ...row, level: 7, xp: 5_502 }])).toEqual([7, 120, 3_265, 5_502, 1]);
    expect(progression.masteryRows()['greatsword'].skillRanks).toEqual({ heavy_swing: 5 });
    expect((await shows([{ ...row, level: 10, xp: 21_152, spentSkillPoints: 11 }]))).toEqual([10, 0, 0, 21_152, 0]);
    localStorage.removeItem('nanommo.mastery.weapon.hero');
  });
});
