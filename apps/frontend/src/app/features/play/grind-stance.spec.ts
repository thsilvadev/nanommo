import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';
import { GrindComponent } from './grind.component';

describe('Stance while traveling', () => {
  const trip = { kind: 'route', routeMapIds: ['a', 'b'] };
  function setup(character: any) {
    const current = signal<any>({ id: 'me', status: 'grinding', lastGrindStance: 'hunting', travelIntent: null, ...character });
    const post = jasmine.createSpy('post').and.returnValue(of({ character: { travelIntent: null } }));
    TestBed.configureTestingModule({ imports: [GrindComponent], providers: [
      { provide: ApiService, useValue: { get: () => of([]), post } },
      { provide: CharacterStore, useValue: { character: current, applyConfirmedStance: (stance: string, response: any) => current.update((c: any) => ({ ...c, ...response, lastGrindStance: stance })) } },
      { provide: PartyStore, useValue: { party: () => null } },
      { provide: LocaleService, useValue: { t: (value: string) => value, fill: (text: string, slots: any) => text.replace(/\{(\w+)\}/g, (_, key) => String(slots[key])), decimal: (value: unknown) => String(value) } },
    ] });
    TestBed.overrideComponent(GrindComponent, { set: { imports: [CommonModule, FormsModule], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(GrindComponent);
    fixture.detectChanges();
    const button = (name: string) => fixture.nativeElement.querySelector(`.grind-mode-select [data-stance="${name}"]`) as HTMLElement;
    const on = () => ['Hunting', 'Gathering', 'Traveling'].filter((name) => { fixture.detectChanges(); return button(name).classList.contains('active'); });
    const pressed = () => ['Hunting', 'Gathering'].map((name) => button(name).getAttribute('aria-pressed'));
    const click = async (name: string) => { button(name).click(); await fixture.whenStable(); fixture.detectChanges(); };
    return { current, post, on, pressed, click };
  }

  it('shows only Traveling on the way, and the kept stance again on arrival', () => {
    const { current, on, pressed } = setup({ travelIntent: trip });
    expect(on()).toEqual(['Traveling']);
    expect(pressed()).toEqual(['false', 'false']);
    current.update((c: any) => ({ ...c, travelIntent: null }));
    expect(on()).toEqual(['Hunting']);
    expect(pressed()).toEqual(['true', 'false']);
  });

  it('either stance ends the trip, the kept one included', async () => {
    const { post, on, click } = setup({ travelIntent: trip });
    await click('Hunting');
    expect(post).toHaveBeenCalledOnceWith('/maps/stance', { stance: 'hunting' });
    expect(on()).toEqual(['Hunting']);
    const other = setupAgain({ travelIntent: trip });
    await other.click('Gathering');
    expect(other.post).toHaveBeenCalledOnceWith('/maps/stance', { stance: 'gathering' });
    expect(other.on()).toEqual(['Gathering']);
  });
  function setupAgain(character: any) { TestBed.resetTestingModule(); return setup(character); }

  it('does nothing on the current stance while standing', async () => {
    const { post, click } = setup({});
    await click('Hunting');
    expect(post).not.toHaveBeenCalled();
  });
});
