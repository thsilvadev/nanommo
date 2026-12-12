import { TestBed } from '@angular/core/testing';
import { defaultAppearance } from '@nanommo/shared';
import { TournamentUnitCardComponent } from './tournament-unit-card.component';
import { TournamentPortraits } from './tournament-portraits';
import type { ArenaBattle } from '../arena/arena.types';

describe('TournamentUnitCardComponent', () => {
  const look = { sex: 'male', heightCm: 175, appearance: defaultAppearance(), dominantHand: 'right' };
  const fighter = {
    id: 'a', name: 'Aria', main: ['bow'], look, gear: [], attributes: { dex: 32 },
    mastery: [{ category: 'bow', ranks: { violent_shot: 3, other: 0 } }], courtesy: ['pot_hp_large'],
  };
  function create(focused: boolean) {
    TestBed.configureTestingModule({ imports: [TournamentUnitCardComponent], providers: [
      { provide: TournamentPortraits, useValue: { get: async () => 'data:image/png;base64,iVBORw0KGgo=' } },
    ] });
    const fixture = TestBed.createComponent(TournamentUnitCardComponent);
    fixture.componentRef.setInput('fighter', fighter);
    fixture.componentRef.setInput('focused', focused);
    fixture.detectChanges();
    return fixture;
  }
  it('shows eight equipment slots, attributes and learned skills in the expanded build', () => {
    const fixture = create(true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Aria');
    expect(el.textContent).toContain('DEX');
    expect(el.querySelectorAll('[data-slot]').length).toBe(8);
    expect(el.querySelector('[data-skill="violent_shot"] b')?.textContent).toBe('3');
    expect(el.querySelector('[data-skill="other"]')).toBeNull();
  });
  it('uses spectator time and actor ID for displayed cooldowns', () => {
    const fixture = create(true);
    const battle: ArenaBattle = {
      id: 'match', endAtMs: 22000, actors: [], flee: null, outcome: null, selfId: '', mapId: '',
      startAtMs: 10000, tickMs: 500, events: ['a','b'].map((actorId, tick) => ({
        actorId, targetIds: [], action: 'use_skill', tick: tick + 2, payload: { skillId: 'violent_shot', cooldown: { key: 'skill:violent_shot', durationTicks: actorId === 'a' ? 10 : 60 } },
      })),
    };
    fixture.componentRef.setInput('battle', battle);
    fixture.componentRef.setInput('now', () => 11500);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-skill="violent_shot"] .remaining')?.textContent).toBe('5s');
    battle.events.push({ actorId: 'b', action: 'tournament_restart', targetIds: ['a','b'], tick: 4, payload: {} });
    fixture.componentRef.setInput('now', () => 12000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-skill="violent_shot"] .remaining')).toBeNull();
  });
});
