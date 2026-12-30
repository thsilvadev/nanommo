import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { MapPlayer } from '@nanommo/shared';
import { of, throwError } from 'rxjs';
import { ApiService } from '../../../core/api.service';
import { ChatNoticeService } from '../../../core/chat-notice.service';
import { CharacterStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { MapPlayersStore } from '../../../core/map-players.store';
import { PartyStore } from '../../../core/party.store';
import { SocialStore } from '../../../core/social.store';
import { ChatDraftStore } from '../chat/chat-draft.store';
import { inviteState } from './invite-state';
import { PlayersButtonComponent } from './players-button.component';
import { PlayersPanelComponent } from './players-panel.component';

const player = (name: string, extra: Partial<MapPlayer> = {}): MapPlayer =>
  ({ characterId: name.toLowerCase(), name, level: 12, weaponType: 'bow', online: true, partyId: null, partyLeaderId: null, partySize: 0, ...extra });
const grouped = (name: string, partyId = 'p1', extra: Partial<MapPlayer> = {}) => player(name, { partyId, partyLeaderId: 'bia', partySize: 2, ...extra });

describe('inviteState', () => {
  const alone = { partyId: null, leader: false, size: 0 }, leading = { partyId: 'mine', leader: true, size: 3 };
  it('invites, asks the leader, or says why not', () => {
    expect(inviteState(player('Ana'), alone)).toEqual({ kind: 'invite' });
    expect(inviteState(grouped('Bia'), alone)).toEqual({ kind: 'request' });
    expect(inviteState(player('Ana'), leading)).toEqual({ kind: 'invite' });
    expect(inviteState(player('Ana'), { ...leading, leader: false })).toEqual({ kind: 'disabled', reason: 'Only the leader of your group can invite.' });
    expect(inviteState(player('Ana'), { ...leading, size: 5 })).toEqual({ kind: 'disabled', reason: 'Your group is full.' });
    expect(inviteState(grouped('Bia'), leading).kind).toBe('disabled');
    expect(inviteState(grouped('Bia', 'mine'), leading)).toEqual({ kind: 'disabled', reason: 'Already in your group.' });
  });
});

describe('PlayersButtonComponent', () => {
  const button = (count: number) => {
    const fixture = TestBed.createComponent(PlayersButtonComponent);
    fixture.componentRef.setInput('count', count); fixture.detectChanges();
    return fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  };
  it('counts me: never zero, off when I am alone, on with company', () => {
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: {} }] });
    const list = TestBed.inject(MapPlayersStore);
    for (const alone of [0, 1]) {
      const el = button(alone);
      expect([el.textContent!.trim(), el.disabled]).toEqual(['1', true]);
      el.click(); expect(list.open()).toBeFalse();
    }
    const el = button(2);
    expect([el.textContent!.trim(), el.disabled]).toEqual(['2', false]);
    el.click(); expect(list.open()).toBeTrue();
    el.click(); expect(list.open()).toBeFalse();
  });
});

describe('PlayersPanelComponent', () => {
  let players: MapPlayer[], reads: number, mapAnswer: string, party: ReturnType<typeof signal<any>>, calls: any[], ok: boolean, notices: string[], fixture: any, el: HTMLElement, list: MapPlayersStore, fails: boolean;
  const rows = () => Array.from(el.querySelectorAll('li')).map((row) => row.querySelector('strong')?.textContent + ' ' + row.querySelector('small')?.textContent);
  const settle = async () => { fixture.detectChanges(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); fixture.detectChanges(); };
  const open = async () => {
    list = TestBed.inject(MapPlayersStore); list.open.set(true);
    fixture = TestBed.createComponent(PlayersPanelComponent); el = fixture.nativeElement;
    fixture.componentRef.setInput('count', 3); fixture.componentRef.setInput('mapId', 'here');
    document.body.append(el);
    await settle();
  };

  beforeEach(() => {
    players = [player('Ana'), grouped('Bia'), grouped('Caio'), player('Duda', { online: false, weaponType: null })];
    reads = 0; mapAnswer = 'here'; party = signal<any>(null); calls = []; ok = true; notices = []; fails = false;
    TestBed.configureTestingModule({ providers: [
      { provide: ApiService, useValue: { get: () => { reads++; return fails ? throwError(() => new Error('off')) : of({ mapId: mapAnswer, players }); } } },
      { provide: CharacterStore, useValue: { character: signal({ id: 'hero' }) } },
      { provide: PartyStore, useValue: { party, busy: signal(false), lastErrorCode: () => 'PARTY_LEADER_OFFLINE',
        invite: async (who: any) => { calls.push(['invite', who]); return ok; }, requestJoin: async (who: string) => { calls.push(['request', who]); return ok; } } },
    ] });
    TestBed.inject(LocaleService).setLocale('en-US');
    TestBed.inject(ChatNoticeService).notices$.subscribe((notice) => notices.push(notice.message));
  });
  afterEach(() => fixture.destroy());

  it('shows who is here, a group as one block, offline without buttons', async () => {
    await open();
    expect(rows()).toEqual(['Ana Lv 12 · Solo', 'Bia Lv 12 · In a group', 'Caio Lv 12 · In a group', 'Duda Lv 12 · Solo · offline']);
    expect(Array.from(el.querySelectorAll('li')).map((row) => row.querySelectorAll('button').length)).toEqual([3, 3, 3, 0]);
    expect(Array.from(el.querySelectorAll('li')).map((row) => row.classList.contains('with-previous'))).toEqual([false, false, true, false]);
    expect(el.querySelector('.offline strong')!.textContent).toBe('Duda');
    expect(el.matches(':popover-open')).withContext('over the open windows').toBeTrue();
  });

  it('asks who is not a friend yet to be one, once', async () => {
    const asked: string[] = [], friends = signal(['bia']);
    const social = TestBed.inject(SocialStore);
    spyOn(social, 'isFriend').and.callFake((id: string) => friends().includes(id));
    spyOn(social, 'isBlocked').and.callFake((id: any) => id === 'caio');
    spyOn(social, 'addFriend').and.callFake(async (name: string) => { asked.push(name); return ok; });
    await open();
    const buttons = () => Array.from(el.querySelectorAll<HTMLButtonElement>('.befriend'));
    expect(buttons().map((button) => button.title)).withContext('not a friend, not somebody I blocked').toEqual(['Ask Ana to be your friend']);
    ok = false; buttons()[0].click(); await settle();
    expect(buttons()[0].disabled).withContext('refused: can try again').toBeFalse();
    ok = true; buttons()[0].click(); await settle();
    expect([asked, buttons()[0].disabled, buttons()[0].title]).toEqual([['Ana', 'Ana'], true, 'Friend request sent to Ana.']);
    friends.set(['ana', 'bia']); await settle();
    expect(buttons().length).toBe(0);
  });

  it('starts a private message', async () => {
    await open();
    el.querySelector<HTMLButtonElement>('.whisper')!.click();
    expect(TestBed.inject(ChatDraftStore).text()).toBe('/pm Ana ');
    expect(list.open()).toBeFalse();
  });

  it('invites who is alone and asks the leader of who is not', async () => {
    await open();
    const shakes = el.querySelectorAll<HTMLButtonElement>('.invite');
    shakes[0].click(); await settle(); shakes[2].click(); await settle();
    expect(calls).toEqual([['invite', { candidateId: 'ana' }], ['request', 'caio']]);
    expect(notices).toEqual(['Group invitation sent to Ana.', 'You asked to join the group of Caio. Its leader has a minute to answer.']);
    ok = false; shakes[2].click(); await settle();
    expect(notices.at(-1)).withContext('the leader is who is offline').toBe('Bia, who leads the group, is offline.');
  });

  it('in my group: the reason instead of an invitation', async () => {
    party.set({ id: 'mine', leaderCharacterId: 'other', members: [{}, {}] });
    await open();
    const shake = el.querySelector<HTMLButtonElement>('.invite')!;
    expect(shake.getAttribute('aria-disabled')).toBe('true');
    shake.click(); await settle();
    expect([calls, notices]).toEqual([[], ['Only the leader of your group can invite.']]);
  });

  it('reads again when somebody comes or goes and every 10 s, only while open', async () => {
    jasmine.clock().install();
    try {
      await open(); expect(reads).toBe(1);
      players = [player('Ana', { online: false })];
      fixture.componentRef.setInput('count', 2); await settle();
      expect([reads, el.querySelectorAll('button').length]).toEqual([2, 0]);
      jasmine.clock().tick(10_000); expect(reads).toBe(3);
      fixture.destroy(); jasmine.clock().tick(30_000);
      expect([reads, list.open(), list.players()]).toEqual([3, false, null]);
    } finally { jasmine.clock().uninstall(); }
  });

  it('closes on another map and never shows the players of the one before', async () => {
    mapAnswer = 'before'; await open();
    expect(rows().length).toBe(1); expect(el.querySelector('.empty')!.textContent).toContain('Loading');
    fixture.componentRef.setInput('mapId', 'there'); await settle();
    expect([list.open(), list.players()]).toEqual([false, null]);
  });

  it('closes with a click outside, even one the canvas keeps, and with Escape', async () => {
    await open();
    el.querySelector('h2')!.dispatchEvent(new Event('pointerdown', { bubbles: true })); expect(list.open()).toBeTrue();
    const canvas = document.createElement('div'); canvas.addEventListener('pointerdown', (event) => event.stopPropagation()); document.body.append(canvas);
    canvas.dispatchEvent(new Event('pointerdown', { bubbles: true })); canvas.remove();
    expect(list.open()).toBeFalse();
    list.open.set(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(list.open()).toBeFalse();
  });

  it('says when the list could not be read', async () => {
    fails = true; await open();
    expect(el.querySelector('.empty')!.textContent).toContain('Could not load the players.');
  });
});
