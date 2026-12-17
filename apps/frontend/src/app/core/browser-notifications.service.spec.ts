import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from './api.service';
import { BrowserNotificationsService } from './browser-notifications.service';
import { LocaleService } from './locale.service';

describe('BrowserNotificationsService (settings switch)', () => {
  let api: jasmine.SpyObj<ApiService>;
  let service: BrowserNotificationsService;
  let subscription: { endpoint: string; unsubscribe: jasmine.Spy; toJSON: () => unknown } | null;
  let permission: NotificationPermission;

  beforeEach(() => {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) pending('no push support in this browser');
    api = jasmine.createSpyObj<ApiService>('ApiService', ['get', 'post']);
    api.post.and.returnValue(of({ success: true }));
    api.get.and.returnValue(of({ acknowledged: [], push: { enabled: true, publicKey: 'BAAA' } }));
    subscription = { endpoint: 'https://push.example/abc', unsubscribe: jasmine.createSpy('unsubscribe').and.resolveTo(true), toJSON: () => ({}) };
    permission = 'granted';
    spyOnProperty(Notification, 'permission', 'get').and.callFake(() => permission);
    const registration = { pushManager: { getSubscription: () => Promise.resolve(subscription) } };
    spyOn(navigator.serviceWorker, 'getRegistration').and.resolveTo(registration as unknown as ServiceWorkerRegistration);
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }, { provide: LocaleService, useValue: { locale: () => 'pt-BR' } }] });
    service = TestBed.inject(BrowserNotificationsService);
  });

  it('shows the switch on when this browser already holds a subscription', async () => {
    await service.refresh();
    expect(service.status()).toBe('enabled');
  });

  it('shows the switch off when there is no subscription', async () => {
    subscription = null;
    await service.refresh();
    expect(service.status()).toBe('idle');
  });

  it('shows the blocked notice when the site is denied, without asking', async () => {
    permission = 'denied';
    await service.refresh();
    expect(service.status()).toBe('denied');
  });

  it('switching off unsubscribes the browser and tells the server its endpoint', async () => {
    await service.refresh();
    await service.toggle();
    expect(subscription!.unsubscribe).toHaveBeenCalled();
    expect(api.post).toHaveBeenCalledWith('/notifications/push/unsubscribe', { endpoint: 'https://push.example/abc' });
    expect(service.status()).toBe('idle');
    expect(service.busy()).toBeFalse();
  });

  it('a dismissed permission prompt leaves the switch off rather than "blocked"', async () => {
    subscription = null;
    permission = 'default';
    spyOn(Notification, 'requestPermission').and.resolveTo('default');
    await service.refresh();
    await service.toggle();
    expect(service.status()).toBe('idle');
  });
});
