import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { ChatNotice, ChatNoticeService } from '../../core/chat-notice.service';
import { GameSocketService } from '../../core/game.socket.service';
import { LocaleService } from '../../core/locale.service';
import { SocialStore } from '../../core/social.store';
import { ChatDraftStore } from '../play/chat/chat-draft.store';
import { FriendsWindowComponent } from './friends-window.component';

const friend = (name: string, online: boolean) => ({ characterId: name.toLowerCase(), name, level: 12, weaponType: 'bow', online, mapId: 'map_town' });

describe('Friends window', () => {
  let api: jasmine.SpyObj<ApiService>, events: Record<string, Subject<any>>, friends: any[], blocks: any[], notices: ChatNotice[], router: jasmine.SpyObj<Router>;
  let fixture: ComponentFixture<FriendsWindowComponent>, el: HTMLElement;
  // The window reads again every 30 s, so the fixture is never "stable".
  const settle = async () => { await new Promise((done) => setTimeout(done)); fixture.detectChanges(); };
  const button = (text: string) => Array.from(el.querySelectorAll('button')).find((row) => row.textContent!.trim().startsWith(text))!;
  const write = async (name: string) => { el.querySelector('input')!.value = name; el.querySelector('form')!.dispatchEvent(new Event('submit')); await settle(); };

  beforeEach(async () => {
    friends = [friend('Bia', false), friend('Caio', true)]; blocks = [{ characterId: 'zed', name: 'Zed' }]; notices = []; events = {};
    api = jasmine.createSpyObj('ApiService', ['get', 'post', 'delete']);
    api.get.and.callFake(((path: string) => of(path === '/social/blocks' ? blocks : { friends, request: null })) as any);
    router = jasmine.createSpyObj('Router', ['navigateByUrl']); router.navigateByUrl.and.resolveTo(true);
    TestBed.configureTestingModule({ imports: [FriendsWindowComponent], providers: [
      { provide: ApiService, useValue: api }, { provide: Router, useValue: router },
      { provide: GameSocketService, useValue: { connect() {}, on: (event: string) => events[event] = new Subject(), onConnectionState: () => new Subject() } },
      { provide: CatalogService, useValue: { mapList: signal([{ id: 'map_town', name: 'Sierra Village' }]) } },
    ] });
    TestBed.inject(LocaleService).setLocale('en-US');
    TestBed.inject(ChatNoticeService).notices$.subscribe((notice) => notices.push(notice));
    TestBed.inject(SocialStore).start();
    fixture = TestBed.createComponent(FriendsWindowComponent); el = fixture.nativeElement;
    fixture.detectChanges(); await settle();
  });
  afterEach(() => TestBed.inject(SocialStore).stop());

  it('lists who is online first, with level, weapon and map; PM only for them', () => {
    const rows = Array.from(el.querySelectorAll('li'));
    expect(rows.map((row) => row.querySelector('strong')!.textContent)).toEqual(['Caio', 'Bia']);
    expect(rows[0].querySelector('small')!.textContent).toBe('Lv 12 · Sierra Village');
    expect(rows[1].querySelector('small')!.textContent).toBe('Lv 12 · offline');
    expect(rows.map((row) => row.textContent!.includes('PM'))).toEqual([true, false]);
    expect(rows[0].querySelector('img')!.getAttribute('src')).toContain('bow');
  });

  it('PM writes the name in the chat, and goes to it from another page', () => {
    button('PM').click();
    expect(TestBed.inject(ChatDraftStore).text()).toBe('/pm Caio ');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/play/grind');
    TestBed.inject(ChatDraftStore).onScreen.set(true);
    button('PM').click();
    expect(router.navigateByUrl).toHaveBeenCalledTimes(1);
  });

  it('asks by name; a busy player comes back in words, and the name stays to try again', async () => {
    api.post.and.returnValue(throwError(() => ({ error: { code: 'TARGET_BUSY', message: 'TARGET_BUSY' } })));
    await write('Ana');
    expect(api.post).toHaveBeenCalledOnceWith('/social/friends', { name: 'Ana' });
    expect(notices).toEqual([{ message: 'Ana is busy. Try again in a moment.', severity: 'error' }]);
    expect(el.querySelector('input')!.value).toBe('Ana');
    api.post.and.returnValue(of({ friends, request: null }));
    await write('Ana');
    expect(notices.at(-1)).toEqual({ message: 'Friend request sent to Ana.', severity: 'success' });
    expect(el.querySelector('input')!.value).toBe('');
  });

  it('removes a friend only on the second click', async () => {
    api.delete.and.returnValue(of({ friends: [friend('Bia', false)], request: null }));
    el.querySelector<HTMLButtonElement>('li .remove')!.click(); fixture.detectChanges();
    expect(api.delete).not.toHaveBeenCalled();
    button('Remove').click(); await settle();
    expect(api.delete).toHaveBeenCalledOnceWith('/social/friends/caio');
    expect(el.querySelectorAll('li').length).toBe(1);
  });

  it('blocks by name and unblocks; who is blocked is no longer a friend', async () => {
    button('Blocked').click(); fixture.detectChanges();
    expect(Array.from(el.querySelectorAll('li strong')).map((row) => row.textContent)).toEqual(['Zed']);
    api.post.and.returnValue(of([...blocks, { characterId: 'caio', name: 'Caio' }]));
    await write('Caio');
    expect(api.post).toHaveBeenCalledOnceWith('/social/blocks', { name: 'Caio' });
    expect(TestBed.inject(SocialStore).friends().map((row) => row.name)).toEqual(['Bia']);
    api.delete.and.returnValue(of([]));
    button('Unblock').click(); await settle();
    expect(api.delete).toHaveBeenCalledOnceWith('/social/blocks/zed');
    expect(el.textContent).toContain('Nobody is blocked.');
  });

  it('hears a request, an answer and any change of the lists', async () => {
    const social = TestBed.inject(SocialStore), request = { id: 'r', name: 'Ana', expiresAt: new Date(Date.now() + 60000).toISOString() };
    events['social:friendRequest'].next(request);
    expect(social.request()).toEqual(request);
    friends = [friend('Ana', true)];
    events['social:changed'].next({ answer: 'accepted', name: 'Ana' }); await settle();
    expect(notices.at(-1)).toEqual({ message: 'Ana accepted your friend request.', severity: 'success' });
    expect(social.friends().map((row) => row.name)).toEqual(['Ana']);
    expect(social.request()).toBeNull();
  });
});
