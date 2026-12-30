import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../core/api.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore, PartyView } from '../../core/party.store';
import { UiClockService } from '../../core/ui-clock.service';
import { CharacterFaceService } from './arena/character-face.service';
import { PartyFaceService } from './arena/party-face.service';
import { CombatTimersService } from './combat-timers.service';
import { PartyPanelComponent } from './party-panel.component';

describe('PartyPanelComponent', () => {
  const allyLook = { sex: 'female', heightCm: 165, appearance: { hair: 'a' } } as any;
  const party = signal<PartyView | null>(null);
  const store = { party, battle: signal(null), members: computed(() => party()?.members ?? []), invites: signal([]), actions: signal([]), autoPartyEnabled: signal(false), busy: signal(false), error: signal(''), connection: signal('connected'), leave: jasmine.createSpy('leave'), kick: jasmine.createSpy('kick'), reorder: jasmine.createSpy('reorder'), setAuto: jasmine.createSpy('setAuto'), transferLeader: jasmine.createSpy('transferLeader'), lastErrorCode: signal('') };
  const setParty = (kind: 'manual' | 'auto', allyLeaving = false) => party.set({ id: 'p', revision: 1, kind, leaderCharacterId: 'hero', mapId: 'map', members: [
    { characterId: 'hero', name: 'Hero', level: 47, orderIndex: 0, pendingLeave: false, hp: 10, sp: 5, maxHp: 10, maxSp: 5, statusEffects: [], look: { sex: 'male', heightCm: 180, appearance: { hair: 'b' } } as any },
    { characterId: 'ally', name: 'Ally', orderIndex: 1, pendingLeave: allyLeaving, hp: 10, sp: 5, maxHp: 10, maxSp: 5, statusEffects: [], look: allyLook },
  ] } as any);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PartyPanelComponent], providers: [
      { provide: PartyStore, useValue: store }, { provide: ApiService, useValue: {} },
      { provide: CharacterStore, useValue: { character: () => ({ id: 'hero', name: 'Hero' }) } },
      { provide: LocaleService, useValue: { t: (value: string) => value, fill: (text: string, slots: any) => text.replace(/\{(\w+)\}/g, (_, key) => String(slots[key])), decimal: (value: unknown) => String(value) } },
      { provide: UiClockService, useValue: { now: signal(Date.now()) } },
      { provide: CombatTimersService, useValue: { member: () => [], own: () => [] } },
      { provide: CharacterFaceService, useValue: { url: () => 'data:image/png;base64,ME' } },
      { provide: PartyFaceService, useValue: { face: (look: unknown) => (look === allyLook ? 'data:image/png;base64,ALLY' : null) } },
    ] }).compileComponents();
  });

  it('a request to join waits here for whoever asked, by the name of the leader; the leader answers in the popup', () => {
    party.set(null);
    const request = { id: 'r', mode: 'request', status: 'offered', inviterId: 'lia', inviterName: 'Lia', candidateId: 'hero', candidateName: 'Hero', expiresAt: '' };
    (store.invites as any).set([request]);
    const fixture = TestBed.createComponent(PartyPanelComponent); fixture.detectChanges();
    const invite = fixture.nativeElement.querySelector('.invite') as HTMLElement;
    expect(invite.textContent).toContain('Lia');
    expect(invite.textContent).toContain('Waiting for the leader to answer');
    expect(Array.from(invite.querySelectorAll('button')).map((button) => button.textContent!.trim())).toEqual(['Cancel']);
    (store.invites as any).set([{ ...request, inviterId: 'hero', candidateId: 'yuri' }]); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.invite')).toBeNull();
    (store.invites as any).set([]);
  });

  it('marks the group Manual or Auto right next to GROUP, on the tab and the header', () => {
    setParty('manual');
    const fixture = TestBed.createComponent(PartyPanelComponent); fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.party-tabs .kind-badge .kind-label')?.textContent?.trim()).toBe('Manual');
    expect(el.querySelector('.party-panel header .kind-badge .kind-label')?.textContent?.trim()).toBe('Manual');
    setParty('auto'); fixture.detectChanges();
    expect(el.querySelector('.party-panel header .kind-badge .kind-label')?.textContent?.trim()).toBe('Auto');
  });

  it('explains Manual and Auto in a hover hint on the badge', () => {
    setParty('manual');
    const fixture = TestBed.createComponent(PartyPanelComponent); fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.party-panel header .kind-badge .item-tooltip')?.textContent).toContain('the whole group goes along');
    setParty('auto'); fixture.detectChanges();
    expect(el.querySelector('.party-panel header .kind-badge .item-tooltip')?.textContent).toContain('they leave alone');
  });

  it('shows each member level next to the name', () => {
    setParty('manual');
    const fixture = TestBed.createComponent(PartyPanelComponent); fixture.detectChanges();
    const titles = [...fixture.nativeElement.querySelectorAll('.member-title')] as HTMLElement[];
    expect(titles[0].querySelector('.member-level')?.textContent?.trim()).toBe('Lv. 47');
    expect(titles[1].querySelector('.member-level')).toBeNull();
  });

  it('shows a leaving spinner on the member leaving after this battle, and on the GROUP tab', () => {
    setParty('manual', true);
    const fixture = TestBed.createComponent(PartyPanelComponent); fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const cards = el.querySelectorAll('.party-member');
    expect(cards[1].classList).toContain('leaving');
    expect(cards[1].querySelector('.leaving-notice .spinner')).not.toBeNull();
    expect(cards[1].querySelector('.leaving-notice')?.textContent).toContain('Leaving group after this battle');
    expect(cards[0].querySelector('.leaving-notice')).toBeNull();
    expect(el.querySelector('.party-tabs .spinner')).not.toBeNull();
  });

  it('puts a rectangular portrait on every member: my own face, and each ally rendered from their look', () => {
    setParty('manual');
    const fixture = TestBed.createComponent(PartyPanelComponent); fixture.detectChanges();
    const portraits = [...fixture.nativeElement.querySelectorAll('.party-member .member-portrait')] as HTMLImageElement[];
    expect(portraits.map(img => img.getAttribute('src'))).toEqual(['data:image/png;base64,ME', 'data:image/png;base64,ALLY']);
  });
});
