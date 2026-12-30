import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import type { TownRosterEntry } from '@nanommo/shared';
import { CatalogService } from '../../../core/catalog.service';
import { ChatNoticeService } from '../../../core/chat-notice.service';
import { CharacterStore } from '../../../core/game.store';
import { SocialStore } from '../../../core/social.store';
import { ChatDraftStore } from '../chat/chat-draft.store';
import { PartyStore } from '../../../core/party.store';
import { TownPlayerCardComponent } from './town-player-card.component';

const entry = (characterId: string, extra: Partial<TownRosterEntry> = {}): TownRosterEntry => ({
  characterId, name: characterId.toUpperCase(), level: 3, appearance: null, sex: 'male', heightCm: 180, seed: 1, online: true,
  sleeping: null, wakeFrom: null, lastSeenAt: '2026-11-18T00:00:00.000Z', ...extra,
});

describe('TownPlayerCardComponent', () => {
  let party: { members: ReturnType<typeof signal<any[]>>; invite: jasmine.Spy; lastErrorCode: ReturnType<typeof signal<string>>; error: ReturnType<typeof signal<string>> };
  let notices: ChatNoticeService;
  let social: any, blocked: ReturnType<typeof signal<boolean>>, friend: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    try { localStorage.setItem('nanommo.locale', 'en-US'); } catch { /* ignore */ }
    party = { members: signal<any[]>([]), invite: jasmine.createSpy('invite').and.resolveTo(true), lastErrorCode: signal(''), error: signal('') };
    blocked = signal(false); friend = signal(false);
    social = { busy: signal(false), isBlocked: () => blocked(), isFriend: () => friend(), addFriend: jasmine.createSpy('addFriend'), block: jasmine.createSpy('block'), unblock: jasmine.createSpy('unblock') };
    TestBed.configureTestingModule({
      imports: [TownPlayerCardComponent],
      providers: [
        { provide: PartyStore, useValue: party },
        { provide: SocialStore, useValue: social },
        { provide: CharacterStore, useValue: { character: signal({ id: 'hero' }) } },
        { provide: CatalogService, useValue: { item: (id: string) => (id === 'sword_1' ? { weaponType: 'sword' } : id === 'shield_1' ? { weaponType: 'shield' } : undefined) } },
      ],
    });
    notices = TestBed.inject(ChatNoticeService);
  });

  function render(target: TownRosterEntry) {
    const fixture = TestBed.createComponent(TownPlayerCardComponent);
    fixture.componentRef.setInput('entry', target);
    fixture.detectChanges();
    return fixture;
  }
  const actions = (fixture: any): HTMLButtonElement[] => [...fixture.nativeElement.querySelectorAll('button.town-action')];
  const labels = (fixture: any) => actions(fixture).map((b) => b.textContent!.trim());
  const items = (fixture: any) => actions(fixture).filter((b) => b.textContent!.trim() === 'Invite to group');
  const members = (...ids: string[]) => ids.map((characterId, orderIndex) => ({ characterId, orderIndex }));

  it('shows name and level', () => {
    const text = render(entry('ana', { level: 12 })).nativeElement.textContent;
    expect(text).toContain('ANA');
    expect(text).toContain('Lv 12');
  });

  it('maps hand gear to weapon types for the avatar', () => {
    const fixture = render(entry('ana', { mainHandItemId: 'sword_1', offHandItemId: 'shield_1', dominantHand: 'left' }));
    expect(fixture.componentInstance.hands()).toEqual({ main: 'sword', off: 'shield' });
  });

  it('offers "Invite to group" for another online player', () => {
    const fixture = render(entry('ana'));
    expect(items(fixture).length).toBe(1);
    expect(items(fixture)[0].disabled).toBeFalse();
  });

  it('target = me → no action', () => {
    expect(labels(render(entry('hero')))).toEqual([]);
  });

  it('target already in my group → no invite', () => {
    party.members.set(members('hero', 'ana'));
    expect(items(render(entry('ana'))).length).toBe(0);
  });

  it('my group has 5 members → no invite', () => {
    party.members.set(members('hero', 'a', 'b', 'c', 'd'));
    expect(items(render(entry('ana'))).length).toBe(0);
  });

  it('offline target → invite disabled with the "offline" hint', () => {
    const fixture = render(entry('ana', { online: false }));
    expect(items(fixture)[0].disabled).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('offline');
  });

  it('invites through the PartyStore', async () => {
    const fixture = render(entry('ana'));
    items(fixture)[0].click();
    await fixture.whenStable();
    expect(party.invite).toHaveBeenCalledWith({ candidateId: 'ana' });
  });

  it('CANDIDATE_ALREADY_IN_PARTY → red chat line "The character is already in a group."', async () => {
    party.invite.and.callFake(async () => { party.lastErrorCode.set('CANDIDATE_ALREADY_IN_PARTY'); party.error.set('CANDIDATE ALREADY IN PARTY'); return false; });
    const spy = spyOn(notices, 'error');
    const fixture = render(entry('ana'));
    items(fixture)[0].click();
    await fixture.whenStable();
    expect(spy).toHaveBeenCalledWith('The character is already in a group.');
  });

  it('another error → red chat line with the mapped message', async () => {
    party.invite.and.callFake(async () => { party.lastErrorCode.set('PARTY_SAME_MAP_REQUIRED'); return false; });
    const spy = spyOn(notices, 'error');
    const fixture = render(entry('ana'));
    items(fixture)[0].click();
    await fixture.whenStable();
    expect(spy).toHaveBeenCalledWith('Both characters must be on the same map.');
  });

  it('private message, friendship and block from the card', () => {
    const fixture = render(entry('ana')), click = (label: string) => { actions(fixture).find((b) => b.textContent!.trim() === label)!.click(); fixture.detectChanges(); };
    expect(labels(fixture)).toEqual(['Invite to group', 'Private message', 'Add friend', 'Block']);
    click('Private message'); click('Add friend'); click('Block');
    expect(TestBed.inject(ChatDraftStore).text()).toBe('/pm ANA ');
    expect(social.addFriend).toHaveBeenCalledOnceWith('ANA');
    expect(social.block).toHaveBeenCalledOnceWith('ANA');
    friend.set(true); fixture.detectChanges();
    expect(labels(fixture)).toEqual(['Invite to group', 'Private message', 'Block']);
    blocked.set(true); friend.set(false); fixture.detectChanges();
    expect(labels(fixture)).toEqual(['Unblock']);
    click('Unblock');
    expect(social.unblock).toHaveBeenCalledOnceWith('ana');
  });

  it('a busy player is told by name', async () => {
    party.invite.and.callFake(async () => { party.lastErrorCode.set('TARGET_BUSY'); return false; });
    const spy = spyOn(notices, 'error'), fixture = render(entry('ana'));
    items(fixture)[0].click();
    await fixture.whenStable();
    expect(spy).toHaveBeenCalledWith('ANA is busy. Try again in a moment.');
  });
});
