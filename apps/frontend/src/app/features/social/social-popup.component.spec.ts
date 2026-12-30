import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';
import { UiClockService } from '../../core/ui-clock.service';
import { SocialStore } from '../../core/social.store';
import { SocialPopupComponent } from './social-popup.component';

describe('SocialPopupComponent', () => {
  const now = Date.parse('2026-11-26T20:00:00Z');
  const invites = signal<any[]>([]);
  const store = { invites, busy: signal(false), accept: jasmine.createSpy('accept'), cancelInvite: jasmine.createSpy('cancelInvite') };
  const social = { request: signal<any>(null), busy: signal(false), answer: jasmine.createSpy('answer') };
  const offer = (extra: any = {}) => ({ id: 'inv', inviterId: 'x', candidateId: 'hero', inviterName: 'Xena', status: 'offered', expiresAt: new Date(now + 45_000).toISOString(), mode: 'manual', ...extra });

  beforeEach(() => {
    invites.set([]); social.request.set(null); social.answer.calls.reset();
    store.accept.calls.reset(); store.cancelInvite.calls.reset();
    TestBed.configureTestingModule({
      imports: [SocialPopupComponent],
      providers: [
        { provide: PartyStore, useValue: store },
        { provide: SocialStore, useValue: social },
        { provide: CharacterStore, useValue: { character: () => ({ id: 'hero' }) } },
        { provide: LocaleService, useValue: { t: (v: string) => v } },
        { provide: UiClockService, useValue: { now: signal(now) } },
      ],
    });
  });

  function render() { const f = TestBed.createComponent(SocialPopupComponent); f.detectChanges(); return f; }

  it('shows an offer addressed to me with accept and decline', () => {
    invites.set([offer()]);
    const f = render();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('.invite-popup')?.textContent).toContain('Xena invites you to a group.');
    expect(el.textContent).toContain('45s');
    const [accept, decline] = Array.from(el.querySelectorAll('button')) as HTMLButtonElement[];
    accept.click(); decline.click();
    expect(store.accept).toHaveBeenCalledWith('inv');
    expect(store.cancelInvite).toHaveBeenCalledWith('inv');
  });

  it('asks the leader about whoever wants to join, and not whoever asked', () => {
    const request = { mode: 'request', candidateName: 'Yuri' };
    invites.set([offer({ ...request, inviterId: 'leader', candidateId: 'hero' })]);
    expect(render().nativeElement.querySelector('.invite-popup')).toBeNull();
    invites.set([offer({ ...request, inviterId: 'hero', candidateId: 'y' })]);
    const el: HTMLElement = render().nativeElement;
    expect(el.textContent).toContain('Yuri wants to join your group.');
    el.querySelector('button')!.click();
    expect(store.accept).toHaveBeenCalledWith('inv');
  });

  it('stays in front of a game window, so it can be answered', () => {
    invites.set([offer()]);
    const el: HTMLElement = render().nativeElement;
    const bag = document.createElement('div');
    bag.style.cssText = 'position:fixed;inset:0;z-index:900';
    document.body.append(bag);
    for (const button of Array.from(el.querySelectorAll('button'))) {
      const box = button.getBoundingClientRect();
      expect(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)).toBe(button);
    }
    bag.remove();
  });

  it('shows nothing for invites I sent, accepted ones or expired offers', () => {
    invites.set([offer({ inviterId: 'hero', candidateId: 'y' }), offer({ status: 'accepted' }), offer({ expiresAt: new Date(now - 1).toISOString() })]);
    expect(render().nativeElement.querySelector('.invite-popup')).toBeNull();
  });

  it('shows a friend request the same way, with the seconds left and no bar', () => {
    social.request.set({ id: 'f', name: 'Ana', expiresAt: new Date(now + 12_000).toISOString() });
    const el: HTMLElement = render().nativeElement;
    expect(el.querySelector('p')!.textContent).toBe('Ana sent you a friend request.');
    expect(el.querySelector('small')!.textContent).toBe('12s');
    expect(el.querySelector('progress, [role=progressbar]')).toBeNull();
    const [accept, decline] = Array.from(el.querySelectorAll('button')) as HTMLButtonElement[];
    accept.click(); decline.click();
    expect(social.answer.calls.allArgs()).toEqual([[true], [false]]);
    social.request.set({ id: 'f', name: 'Ana', expiresAt: new Date(now - 1).toISOString() });
    expect(render().nativeElement.querySelector('.invite-popup')).toBeNull();
  });
});
