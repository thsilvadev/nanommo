import { signal } from '@angular/core';
import { TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../../../core/api.service';
import { ChatNoticeService } from '../../../../core/chat-notice.service';
import { CharacterStore } from '../../../../core/game.store';
import { LocaleService } from '../../../../core/locale.service';
import { PartyStore } from '../../../../core/party.store';
import { SocialStore } from '../../../../core/social.store';
import { ChatDraftStore } from '../../chat/chat-draft.store';
import { ArenaPassersComponent, PASSERS_EVERY_MS, nameSpots } from './arena-passers.component';
import type { PasserAnchor, PasserPlayer } from './passer-layer';
import { PasserPreference } from './passer-preference.service';

describe('Who runs by: list, names and card', () => {
  const row = (name: string, over = {}) => ({ characterId: name, name, level: 7, weaponType: null, online: true, partyId: null, partyLeaderId: null, partySize: 0, look: { sex: 'male', heightCm: null, appearance: { v: 1 }, dominantHand: 'right', equipment: {}, refinement: null, essence: null, souls: 0 }, ...over });
  let hides: (id: string) => boolean;
  let asked: string[], sent: Array<[string | null, string[]]>, invited: unknown[], anchors: PasserAnchor[], blocked: ReturnType<typeof signal<string[]>>, party: ReturnType<typeof signal<any>>;

  function mount() {
    localStorage.removeItem('nanommo.arenaPassers');
    asked = []; sent = []; invited = []; anchors = []; blocked = signal<string[]>([]); party = signal<any>(null);
    const players = [row('Ana'), row('Bia', { online: false }), row('Mate', { partyId: 'mine' }), row('Nobody', { look: null }), row('Caio', { partyId: 'his', partyLeaderId: 'Ana' })];
    TestBed.configureTestingModule({ imports: [ArenaPassersComponent], providers: [
      { provide: ApiService, useValue: { get: (path: string) => { asked.push(path); return of({ mapId: 'm', players }); } } },
      { provide: CharacterStore, useValue: { character: signal({ id: 'me' }) } },
      { provide: LocaleService, useValue: { t: (s: string) => s } },
      { provide: ChatNoticeService, useValue: { info: () => {}, error: () => {} } },
      { provide: ChatDraftStore, useValue: { whisperTo: () => {} } },
      { provide: SocialStore, useValue: { blockedIds: () => new Set(blocked()), isBlocked: (id: string) => blocked().includes(id), isFriend: () => false, busy: signal(false) } },
      { provide: PartyStore, useValue: { party, busy: signal(false), lastErrorCode: signal(null), invite: async (to: unknown) => { invited.push(to); return true; }, requestJoin: async (id: string) => { invited.push(id); return true; } } },
    ] });
    const fixture = TestBed.createComponent(ArenaPassersComponent);
    fixture.componentRef.setInput('runtime', { setPassers: (mapId: string | null, list: PasserPlayer[], gone: (id: string) => boolean) => { hides = gone; sent.push([mapId, list.map((one) => one.name)]); }, passerAnchors: () => anchors });
    fixture.componentRef.setInput('active', true); fixture.componentRef.setInput('mapId', 'm');
    fixture.detectChanges(); tick(); fixture.detectChanges();
    return fixture;
  }
  const anchor = (player: any, x: number): PasserAnchor => ({ player, x, y: 100, feetY: 150, visible: true });

  it('sends everybody with a body but my group and whoever I block, once a minute while the arena shows', fakeAsync(() => {
    const fixture = mount();
    expect(asked).toEqual(['/maps/current/players?looks=1']);
    expect(sent.at(-1)).toEqual(['m', ['Ana', 'Bia', 'Mate', 'Caio']]);
    party.set({ id: 'mine', leaderCharacterId: 'me', members: [1, 2] }); blocked.set(['Ana']); fixture.detectChanges();
    expect(sent.at(-1)).toEqual(['m', ['Bia', 'Caio']]);
    expect(hides('Ana')).withContext('blocked while running').toBeTrue(); expect(hides('Bia')).toBeFalse();
    tick(PASSERS_EVERY_MS); expect(asked.length).toBe(2);
    fixture.componentRef.setInput('active', false); fixture.detectChanges();
    expect(sent.at(-1)).toEqual([null, []]);
    tick(PASSERS_EVERY_MS); expect(asked.length).toBe(2);
    discardPeriodicTasks();
  }));

  it('stacks the names of a group instead of writing one over the other', () => {
    const at = (name: string, x: number) => anchor(row(name), x);
    expect(nameSpots([at('Ana', 200), at('Bernardo', 222), at('Caio', 244), at('Longe', 500)]).map((spot) => spot.y)).toEqual([100, 88, 100, 100]);
  });

  it('turned off, it reads nothing and nobody comes; the choice is kept', fakeAsync(() => {
    const fixture = mount(), preference = TestBed.inject(PasserPreference);
    preference.toggle(); fixture.detectChanges();
    expect(sent.at(-1)).toEqual([null, []]);
    tick(PASSERS_EVERY_MS); expect(asked.length).toBe(1);
    expect(localStorage.getItem('nanommo.arenaPassers')).toBe('off');
    preference.toggle(); fixture.detectChanges(); expect(asked.length).toBe(2);
    localStorage.removeItem('nanommo.arenaPassers'); discardPeriodicTasks();
  }));

  it('writes their names and opens the card of somebody online, with the invitation', fakeAsync(() => {
    const fixture = mount(), el: HTMLElement = fixture.nativeElement, passers = fixture.componentInstance;
    anchors = [anchor(row('Ana'), 200), anchor(row('Bia', { online: false }), 400)];
    passers.paint();
    expect(Array.from(el.querySelectorAll('.names span')).map((name) => `${name.textContent}|${name.className}`)).toEqual(['Ana|', 'Bia|offline']);
    expect([passers.pick(400, 120), passers.pick(200, 300), passers.pick(260, 120)]).withContext('offline, below, beside').toEqual([false, false, false]);
    expect(passers.pick(210, 120)).toBeTrue(); fixture.detectChanges();
    const buttons = () => Array.from(el.querySelectorAll<HTMLButtonElement>('app-player-popover button'));
    expect(el.querySelector('app-player-popover strong')!.textContent).toBe('Ana');
    expect(buttons().map((button) => button.textContent)).toEqual(['Private message', 'Invite to group', 'Add friend', 'Block']);
    buttons()[1].click(); tick(); fixture.detectChanges();
    expect(invited).toEqual([{ candidateId: 'Ana' }]);
    expect(buttons().length).toBe(0);
    anchors = [anchor(row('Caio', { partyId: 'his' }), 200)]; passers.pick(200, 120); fixture.detectChanges();
    expect(buttons()[1].textContent).toBe('Ask to join their group');
    party.set({ id: 'mine', leaderCharacterId: 'x', members: [1, 2] }); fixture.detectChanges();
    expect(buttons().map((button) => button.textContent)).withContext('nothing to ask').toEqual(['Private message', 'Add friend', 'Block']);
    anchors = []; passers.paint();
    expect(el.querySelectorAll('.names span').length).toBe(0);
    discardPeriodicTasks();
  }));
});
