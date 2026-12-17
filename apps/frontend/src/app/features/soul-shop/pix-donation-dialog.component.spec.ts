import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { PIX_PACKAGES, type PixPaymentView } from '@nanommo/shared';
import { PixDonationDialogComponent } from './pix-donation-dialog.component';
import { ApiService } from '../../core/api.service';
import { LocaleService } from '../../core/locale.service';

const view = (over: Partial<PixPaymentView> = {}): PixPaymentView => ({
  id: 'p1', packageId: 'brl_10', amountCents: 1000, soulTokens: 11000, status: 'pending', qrCode: '0002010', qrCodeBase64: 'QUJD',
  ticketUrl: null, expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(), creditedAt: null, ...over,
});

describe('PixDonationDialogComponent', () => {
  let post: jasmine.Spy; let get: jasmine.Spy;
  function setup(packages: any = PIX_PACKAGES, lang: 'pt-BR' | 'en-US' = 'en-US') {
    TestBed.configureTestingModule({ imports: [PixDonationDialogComponent], providers: [{ provide: ApiService, useValue: { post, get } }] });
    TestBed.inject(LocaleService).locale.set(lang);
    const fixture = TestBed.createComponent(PixDonationDialogComponent);
    fixture.componentRef.setInput('packages', packages);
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
    expect((f.nativeElement.querySelector('.pix-qr') as HTMLImageElement).src).toMatch(/^data:image\/png;base64,/);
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
    expect(f.nativeElement.querySelector('.pix-qr')).toBeNull();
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

  it('shows each pack as painted art, one-line amount, base + bonus and a price button', () => {
    const f = setup(PIX_PACKAGES, 'pt-BR'); const el: HTMLElement = f.nativeElement;
    const cards = Array.from(el.querySelectorAll<HTMLElement>('.pix-package'));
    expect(cards[1].querySelector<HTMLImageElement>('.pack-art img')!.getAttribute('src')).toBe('/assets/ui/soul-shop/pack-brl_10.webp');
    expect(cards[1].querySelector('.amount')!.textContent!.trim()).toBe('11.000 ST');
    expect(cards[1].querySelector('.base')!.textContent!.trim()).toBe('10.000 + 1.000 de bônus');
    expect(cards[0].querySelector('.base')).toBeNull();
    expect(cards[5].querySelector('.ribbon')!.textContent!.trim()).toBe('+40%');
    expect(cards[5].querySelector('.price-tag')!.textContent!.replace(/\s/g, ' ').trim()).toBe('R$ 500,00');
    expect(el.textContent).not.toContain('STs');
    expect(el.textContent).toContain('Doe e resgate ST');
  });

  it('labels the CTA with the selected price', () => {
    const f = setup(PIX_PACKAGES, 'pt-BR'); const el: HTMLElement = f.nativeElement;
    (el.querySelectorAll<HTMLElement>('.pix-package')[1]).click(); f.detectChanges();
    const cta = el.querySelector<HTMLButtonElement>('.cta')!;
    expect(cta.disabled).toBeFalse();
    expect(cta.textContent!.replace(/\s/g, ' ').trim()).toBe('Gerar PIX · R$ 10,00');
  });

  it('falls back to a known pile for an unknown package id', () => {
    const f = setup([{ id: 'brl_77', amountCents: 7700, soulTokens: 77000, bonusPercent: 0 }]);
    expect(f.nativeElement.querySelector('.pack-art img').getAttribute('src')).toBe('/assets/ui/soul-shop/pack-brl_25.webp');
  });

  for (const width of [390, 768, 1024, 1440]) {
    it(`fits every pack card without clipping at ${width}px`, () => {
      const f = setup(PIX_PACKAGES, 'pt-BR'); const host: HTMLElement = f.nativeElement;
      const frame = document.createElement('div'); frame.style.width = `${width}px`; frame.style.height = '800px'; frame.style.position = 'relative';
      frame.appendChild(host); document.body.appendChild(frame);
      host.querySelector<HTMLElement>('.modal-backdrop')!.style.position = 'absolute'; f.detectChanges();
      const modal = host.querySelector<HTMLElement>('.shop-modal')!;
      expect(modal.getBoundingClientRect().width).toBeLessThanOrEqual(width);
      for (const card of Array.from(host.querySelectorAll<HTMLElement>('.pix-package'))) {
        expect(card.getBoundingClientRect().right).toBeLessThanOrEqual(modal.getBoundingClientRect().right + 1);
        const box = card.getBoundingClientRect();
        for (const part of Array.from(card.querySelectorAll<HTMLElement>('.amount, .price-tag, .base, .pack-art img'))) {
          const r = part.getBoundingClientRect();
          expect(r.left).toBeGreaterThanOrEqual(box.left - 1, part.className); expect(r.right).toBeLessThanOrEqual(box.right + 1, part.className);
        }
      }
      for (const a of Array.from(host.querySelectorAll<HTMLElement>('.amount'))) expect(a.getClientRects().length).toBe(1);
      for (const a of Array.from(host.querySelectorAll<HTMLElement>('.amount'))) expect(a.offsetHeight).toBeLessThan(40);
      frame.remove();
    });
  }
});
