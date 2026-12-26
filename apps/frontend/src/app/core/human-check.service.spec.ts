import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from './api.service';
import { authErrorText } from './auth.store';
import { HumanCheckService } from './human-check.service';

describe('HumanCheckService', () => {
  const service = (siteKey: string | null) => {
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: { get: () => of({ siteKey }) } }] });
    return TestBed.inject(HumanCheckService);
  };

  it('asks nothing while the server has it off', async () => {
    const host = document.createElement('div');
    expect(await service(null).token(host, 'login')).toBeUndefined();
    expect(host.childElementCount).toBe(0);
  });

  it('returns the answer of its form and takes the widget away', async () => {
    const human = service('site-key'), host = document.createElement('div');
    let options: Record<string, unknown> = {};
    const removed: string[] = [];
    (human as unknown as { script: Promise<unknown> }).script = Promise.resolve({
      render: (_: HTMLElement, o: Record<string, unknown>) => { options = o; return 'w1'; },
      execute: () => setTimeout(() => (options['callback'] as (t: string) => void)('answer')),
      remove: (id: string) => removed.push(id),
    });
    expect(await human.token(host, 'register')).toBe('answer');
    expect([options['sitekey'], options['action']]).toEqual(['site-key', 'register']);
    await new Promise((r) => setTimeout(r));
    expect(removed).toEqual(['w1']);
    expect(host.childElementCount).toBe(0);
  });

  it('sends the form without an answer when the script is blocked: the server decides', async () => {
    const human = service('site-key');
    (human as unknown as { load: () => Promise<unknown> }).load = () => Promise.reject(new Error('blocked'));
    expect(await human.token(document.createElement('div'), 'login')).toBeUndefined();
  });

  it('puts the server refusals in the words of the page', () => {
    expect(authErrorText({ status: 401, error: { message: 'Invalid credentials' } }, 'x')).toBe('E-mail, nome ou senha incorretos.');
    expect(authErrorText({ status: 400, error: { message: ['Invalid email format'] } }, 'x')).toBe('E-mail inválido.');
    expect(authErrorText({ status: 429, error: { message: 'ThrottlerException: Too Many Requests' } }, 'x')).toContain('Espere um minuto');
    expect(authErrorText({ status: 429, error: { message: 'Account temporarily locked' } }, 'x')).toContain('15 minutos');
    expect(authErrorText({}, 'x')).toBe('x');
  });
});
