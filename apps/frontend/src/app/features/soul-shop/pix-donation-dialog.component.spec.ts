import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { PIX_PACKAGES, type PixPaymentView } from '@nanommo/shared';
import { PixDonationDialogComponent } from './pix-donation-dialog.component';
import { ApiService } from '../../core/api.service';

const view = (over: Partial<PixPaymentView> = {}): PixPaymentView => ({
  id: 'p1', packageId: 'brl_10', amountCents: 1000, soulTokens: 11000, status: 'pending', qrCode: '0002010', qrCodeBase64: 'QUJD',
  ticketUrl: null, expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(), creditedAt: null, ...over,
});

describe('PixDonationDialogComponent', () => {
  let post: jasmine.Spy; let get: jasmine.Spy;
  function setup() {
    TestBed.configureTestingModule({ imports: [PixDonationDialogComponent], providers: [{ provide: ApiService, useValue: { post, get } }] });
    const fixture = TestBed.createComponent(PixDonationDialogComponent);
    fixture.componentRef.setInput('packages', PIX_PACKAGES);
    fixture.detectChanges();
    return fixture;
  }
  const flush = async (f: any) => { await Promise.resolve(); await Promise.resolve(); await f.whenStable(); f.detectChanges(); };
  beforeEach(() => { jasmine.clock().install(); post = jasmine.createSpy('post').and.returnValue(of(view())); get = jasmine.createSpy('get').and.returnValue(of(view({ status: 'credited' }))); });
  afterEach(() => jasmine.clock().uninstall());

  it('renders the packages with bonus badges and disables Generate until one is selected', () => {
    const f = setup(); const el: HTMLElement = f.nativeElement;
    expect(el.querySelectorAll('.pix-package').length).toBe(6);
    expect(el.textContent).toContain('+25%');
    const generate = Array.from(el.querySelectorAll('footer button')).find(b => b.textContent!.includes('Generate PIX')) as HTMLButtonElement;
    expect(generate.disabled).toBe(true);
  });

  it('generates a charge, shows the QR, polls until credited and then stops', async () => {
    const f = setup(); f.componentInstance.selected.set('brl_10');
    await f.componentInstance.generate(); f.detectChanges();
    expect(post).toHaveBeenCalledWith('/payments/pix', { packageId: 'brl_10' });
    expect((f.nativeElement.querySelector('img') as HTMLImageElement).src).toMatch(/^data:image\/png;base64,/);
    jasmine.clock().tick(4000); await flush(f);
    expect(get).toHaveBeenCalledWith('/payments/pix/p1');
    expect(f.nativeElement.textContent).toContain('11,000');
    const calls = get.calls.count(); jasmine.clock().tick(8000);
    expect(get.calls.count()).toBe(calls);
  });

  it('shows a generating state while the QR is not ready', async () => {
    post.and.returnValue(of(view({ qrCode: null, qrCodeBase64: null })));
    const f = setup(); f.componentInstance.selected.set('brl_10');
    await f.componentInstance.generate(); f.detectChanges();
    expect(f.nativeElement.querySelector('img')).toBeNull();
    expect(f.nativeElement.textContent).toContain('Generating PIX…');
  });

  it('shows the error copy for a cancelled charge', async () => {
    post.and.returnValue(of(view({ status: 'cancelled', qrCode: null, qrCodeBase64: null })));
    const f = setup(); f.componentInstance.selected.set('brl_10');
    await f.componentInstance.generate(); f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Something went wrong with this payment');
  });

  it('stops polling and emits closed on close', async () => {
    const f = setup(); const closed = jasmine.createSpy('closed'); f.componentInstance.closed.subscribe(closed);
    f.componentInstance.selected.set('brl_10'); await f.componentInstance.generate();
    f.componentInstance.close(); jasmine.clock().tick(4000);
    expect(closed).toHaveBeenCalled(); expect(get).not.toHaveBeenCalled();
  });

  it('does not start polling when closed or destroyed while the create is in flight', async () => {
    for (const end of ['close', 'destroy'] as const) {
      const pending = new Subject<PixPaymentView>(); post.and.returnValue(pending); get.calls.reset();
      const f = setup(); f.componentInstance.selected.set('brl_10');
      const generating = f.componentInstance.generate();
      if (end === 'close') f.componentInstance.close(); else f.destroy();
      pending.next(view()); pending.complete(); await generating;
      jasmine.clock().tick(4000);
      expect(get).not.toHaveBeenCalled();
      TestBed.resetTestingModule();
    }
  });

  it('shows the server error message', async () => {
    post.and.returnValue(throwError(() => ({ error: { message: 'Too many open PIX charges' } })));
    const f = setup(); f.componentInstance.selected.set('brl_10');
    await f.componentInstance.generate(); f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Too many open PIX charges');
  });
});
