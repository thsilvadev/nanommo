import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminAllowlistComponent } from './admin-allowlist.component';
import { findEmails } from '../../core/alpha-access';
import { ApiService } from '../../core/api.service';
import { LocaleService } from '../../core/locale.service';

const CSV = '"Carimbo","E-mail","Discord"\n"2026/12/27","Ana@X.test","ana#1"\n"2026/12/28","old@x.test",""\n"2026/12/29","ana@x.test","again"';

describe('AdminAllowlistComponent', () => {
  it('finds each e-mail once in a CSV or loose text', () => {
    expect(findEmails(CSV).map((f) => f.email)).toEqual(['ana@x.test', 'old@x.test']);
    expect(findEmails('a@x.test; <b.c+d@y.com.br>, nope@, e@z.test.').map((f) => f.email)).toEqual(['a@x.test', 'b.c+d@y.com.br', 'e@z.test']);
  });

  it('starts with nobody ticked, marks who is already listed and sends only the ticked ones', async () => {
    const entry = { email: 'old@x.test', addedAt: '2026-12-27T00:00:00.000Z', hasAccount: false, characters: null };
    const get = jasmine.createSpy('get').and.returnValue(of({ enabled: false, entries: [entry] }));
    const post = jasmine.createSpy('post').and.returnValue(of({ added: 1, alreadyListed: 0 }));
    TestBed.configureTestingModule({ imports: [AdminAllowlistComponent], providers: [{ provide: ApiService, useValue: { get, post } }] });
    TestBed.inject(LocaleService).locale.set('en-US');
    const f = TestBed.createComponent(AdminAllowlistComponent);
    f.componentRef.setInput('base', '/one-two-three-four');
    f.detectChanges();
    await f.whenStable();
    f.componentInstance.setText(CSV);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    const button = el.querySelector<HTMLButtonElement>('.add')!;
    expect(button.disabled).toBeTrue();
    const boxes = el.querySelectorAll<HTMLInputElement>('.found tbody input');
    expect(boxes[1].disabled).toBeTrue();
    boxes[0].click(); f.detectChanges();
    button.click();
    await f.whenStable(); f.detectChanges();
    expect(post).toHaveBeenCalledOnceWith('/one-two-three-four/allowlist', { emails: ['ana@x.test'] });
    expect(el.querySelector('.done')!.textContent).toContain('1');
    expect(el.textContent).toContain('ACCESS_ALLOWLIST_ENABLED');
  });
});
