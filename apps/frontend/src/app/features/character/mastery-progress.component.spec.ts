import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { CatalogService } from '../../core/catalog.service';
import { BattleStore, CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { ProgressionStore } from '../../core/progression.store';
import { MasteryWindowComponent } from './mastery-window.component';

describe('Mastery cumulative XP progress and authoritative refresh', () => {
  // Thresholds from the current curve (MASTERY_LEVEL_XP_THRESHOLDS): Level 7 starts at 3,837 XP,
  // Level 8 at 5,037 and the Level 20 cap at 37,987.
  it('derives relative XP, Level 7 and available points from each server snapshot', async () => {
    const row = { weaponType: 'greatsword', level: 6, xp: 3_836, spentSkillPoints: 6, skillRanks: { heavy_swing: 5 } };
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
    expect(await shows([row])).toEqual([6, 1_049, 1_050, 3_836, 0]);
    // As after a battle that crosses the Level 7 boundary.
    expect(await shows([{ ...row, level: 7, xp: 3_957 }])).toEqual([7, 120, 1_200, 3_957, 1]);
    expect(progression.masteryRows()['greatsword'].skillRanks).toEqual({ heavy_swing: 5 });
    expect((await shows([{ ...row, level: 20, xp: 37_987, spentSkillPoints: 20 }]))).toEqual([20, 0, 0, 37_987, 0]);
    localStorage.removeItem('nanommo.mastery.weapon.hero');
  });

  it('shows the XP and its bar, and at the cap "Max level" with a full bar', async () => {
    let rows = [{ weaponType: 'sword', level: 7, xp: 4_137, spentSkillPoints: 0, skillRanks: {} }];
    TestBed.configureTestingModule({ imports: [MasteryWindowComponent], providers: [
      { provide: CharacterStore, useValue: { character: signal({ id: 'hero' }) } }, { provide: BattleStore, useValue: { lastResolved: signal(null) } },
      { provide: CatalogService, useValue: { items: signal([]), skills: signal([]) } }, { provide: ApiService, useValue: { get: () => of(rows) } },
      { provide: BrowserNotificationsService, useValue: {} },
    ] });
    const fixture = TestBed.createComponent(MasteryWindowComponent), locale = TestBed.inject(LocaleService);
    const shows = async (next: typeof rows) => {
      rows = next; await TestBed.inject(ProgressionStore).loadMastery();
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      return [host.querySelector('h3 small')!.textContent!.trim(), host.querySelector<HTMLElement>('.bar i')!.style.width];
    };
    expect(await shows(rows)).toEqual([`${locale.t('Level')} 7 · 300/1200 XP`, '25%']);
    expect(await shows([{ ...rows[0], level: 20, xp: 37_987 }])).toEqual([`${locale.t('Level')} 20 · ${locale.t('Max level')}`, '100%']);
    localStorage.removeItem('nanommo.mastery.weapon.hero');
  });
});
