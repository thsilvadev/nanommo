import { TestBed } from '@angular/core/testing';
import { defaultAppearance } from '@nanommo/shared';
import { TournamentUnitCardComponent } from './tournament-unit-card.component';
import { TournamentPortraits } from './tournament-portraits';
import type { ArenaBattle } from '../arena/arena.types';
import { CatalogService } from '../../../core/catalog.service';

describe('TournamentUnitCardComponent', () => {
  const look = { sex: 'male', heightCm: 175, appearance: defaultAppearance(), dominantHand: 'right' };
  const fighter = {
    id: 'a', name: 'Aria', main: ['bow'], look, gear: [{ slot: 'mainHand', itemId: 'equip_bow_t1' }], attributes: { dex: 32 },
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
  it('shows a spectator only the weapon type icons of the main weapons', () => {
    TestBed.configureTestingModule({ imports: [TournamentUnitCardComponent], providers: [
      { provide: TournamentPortraits, useValue: { get: async () => null } },
    ] });
    const fixture = TestBed.createComponent(TournamentUnitCardComponent);
    fixture.componentRef.setInput('fighter', { id: 'b', name: 'Bo', main: ['greatsword', 'mystery'] });
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    const icons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.weapons img')).map(img => img.getAttribute('src'));
    expect(icons).toEqual(['/assets/ui/weapon-types/greatsword.svg', '/assets/ui/weapon.svg']);
    expect((fixture.nativeElement as HTMLElement).querySelector('.build')).toBeNull();
  });
  it('shows eight equipment slots, attributes and learned skills in the expanded build', () => {
    const fixture = create(true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Aria');
    expect(el.textContent).toContain('DEX');
    expect(el.querySelectorAll('[data-slot]').length).toBe(8);
    expect(el.querySelector('[data-skill="violent_shot"] b')?.textContent).toBe('3');
    expect(el.querySelector('[data-skill="other"]')).toBeNull();
  });
  it('lists only the skills of the weapons in hand, with tooltips even when read-only', () => {
    TestBed.configureTestingModule({ imports: [TournamentUnitCardComponent], providers: [
      { provide: TournamentPortraits, useValue: { get: async () => null } },
    ] });
    const catalog = TestBed.inject(CatalogService);
    spyOn(catalog, 'item').and.callFake(((id: string) => id === 'equip_staff_t1' ? { id, weaponType: 'staff' } : undefined) as never);
    const fixture = TestBed.createComponent(TournamentUnitCardComponent);
    fixture.componentRef.setInput('fighter', { ...fighter, locked: true, gear: [{ slot: 'mainHand', itemId: 'equip_staff_t1' }],
      mastery: [{ category: 'staff', ranks: { fire_ball: 2, fire_blast: 1 } }, { category: 'dagger', ranks: { double_strike: 2 } }],
      diet: ['food_stew'] });
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-skill="fire_ball"]')).not.toBeNull();
    expect(el.querySelector('[data-skill="fire_blast"]')).not.toBeNull();
    expect(el.querySelector('[data-skill="double_strike"]')).toBeNull();
    expect(el.querySelectorAll('[role="tooltip"]').length).toBeGreaterThan(0);
    expect(el.querySelector('.lock.locked app-tournament-padlock')).not.toBeNull();
    expect(el.querySelector('.weapons img[data-weapon-type="staff"]')?.getAttribute('src')).toBe('/assets/ui/weapon-types/staff.svg');
    expect(el.querySelector('.weapon')).toBeNull();
    expect(el.textContent).toContain('★★★');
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
  it('names whose Madness is on the followed fighter, and drops it on a restart', () => {
    const fixture = create(true);
    const lit = { hp: 9, sp: 9, statusEffects: [{ type: 'madness', foesMdefPenalty: 15, expiresAtTick: 100 }] }, plain = { hp: 9, sp: 9, statusEffects: [] };
    const actor = (id: string, team: 'a' | 'b', name: string) => ({ id, team, name }) as ArenaBattle['actors'][number];
    const battle: ArenaBattle = {
      id: 'match', endAtMs: 60000, actors: [actor('a', 'a', 'Aria'), actor('c', 'a', 'Caio'), actor('b', 'b', 'Bruna')], flee: null, outcome: null, selfId: '', mapId: '', startAtMs: 10000, tickMs: 500,
      events: [{ tick: 1, actorId: 'b', targetIds: ['b'], action: 'status_apply', payload: {}, actorStates: { a: plain, b: lit, c: { ...lit } } }],
    };
    const names = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('app-combat-timers strong')).map(x => x.textContent);
    fixture.componentRef.setInput('battle', battle);
    fixture.componentRef.setInput('now', () => 11500);
    fixture.detectChanges();
    expect(names()).toEqual([jasmine.stringMatching(/^madness (of|de) Bruna$/i)]);
    battle.events.push({ tick: 4, actorId: 'b', action: 'tournament_restart', targetIds: ['a', 'b', 'c'], payload: {} });
    fixture.componentRef.setInput('now', () => 12000);
    fixture.detectChanges();
    expect(names()).toEqual([]);
  });
  describe('gear influence and unarmed', () => {
    function card(f: object) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [TournamentUnitCardComponent], providers: [
        { provide: TournamentPortraits, useValue: { get: async () => null } },
      ] });
      const fixture = TestBed.createComponent(TournamentUnitCardComponent);
      fixture.componentRef.setInput('fighter', f);
      fixture.componentRef.setInput('focused', true);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }
    it('lists the gear influence in the fixed attribute order', () => {
      const el = card({ ...fighter, gearInfluence: { dex: 4, str: 12 } });
      const box = el.querySelector('.gear-influence');
      expect(box?.textContent).toContain('Gear influence:');
      expect(Array.from(box!.querySelectorAll('li')).map(li => li.textContent?.trim())).toEqual(['STR +12', 'DEX +4']);
    });
    it('shows a dash when the gear adds nothing', () => {
      expect(card({ ...fighter, gearInfluence: {} }).querySelector('.gear-influence')?.textContent).toContain('—');
    });
    it('has no gear influence block when the build is hidden', () => {
      expect(card({ ...fighter }).querySelector('.gear-influence')).toBeNull();
    });
    it('shows the clenched-fist icon when no weapon is in hand', () => {
      const el = card({ ...fighter, gear: [] });
      const img = el.querySelector('.weapons img[data-weapon-type="unarmed"]');
      expect(img?.getAttribute('src')).toBe('/assets/ui/weapon-types/unarmed.svg');
      expect(img?.getAttribute('title')).toBe('Unarmed');
      expect(el.querySelector('.weapons .weapon')).toBeNull();
    });
  });
});
