import { fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { AutosaveQueue, type AutosaveStatus } from './autosave-queue';

describe('AutosaveQueue', () => {
  let now = 0;
  const clock = () => now;
  const advance = (ms: number) => { now += ms; tick(ms); flushMicrotasks(); };

  beforeEach(() => { now = 0; });

  it('a burst of edits goes out as one save after they pause', fakeAsync(() => {
    let sent = 0;
    const queue = new AutosaveQueue(async () => { sent++; }, undefined, 700, 2500, clock);
    for (let i = 0; i < 5; i++) { queue.schedule(); advance(200); }
    expect(sent).toBe(0);
    advance(700);
    expect(sent).toBe(1);
    expect(queue.status).toBe('saved');
    queue.dispose();
  }));

  it('a long burst still saves every maxWait instead of waiting for a pause', fakeAsync(() => {
    let sent = 0;
    const queue = new AutosaveQueue(async () => { sent++; }, undefined, 700, 2500, clock);
    for (let i = 0; i < 30; i++) { queue.schedule(); advance(300); } // 9 s of edits, never a 700 ms pause
    expect(sent).toBeGreaterThanOrEqual(3);
    expect(sent).toBeLessThanOrEqual(4);
    queue.dispose();
  }));

  it('one request at a time: edits during a save go out together right after it, with the latest state', fakeAsync(() => {
    let state = 0;
    const payloads: number[] = [];
    let release: () => void = () => undefined;
    const queue = new AutosaveQueue(() => { payloads.push(state); return new Promise<void>(resolve => { release = resolve; }); }, undefined, 700, 2500, clock);
    state = 1; queue.schedule(); advance(700);
    expect(payloads).toEqual([1]);
    state = 2; queue.schedule(); advance(100);
    state = 3; queue.schedule(); advance(2000);
    expect(payloads).withContext('still waiting on the first request').toEqual([1]);
    expect(queue.busy).toBeTrue();
    release(); flushMicrotasks(); advance(700);
    expect(payloads).toEqual([1, 3]);
    release(); flushMicrotasks();
    expect(queue.busy).toBeFalse();
    queue.dispose();
  }));

  it('a failed save is not retried on its own; the next edit sends again', fakeAsync(() => {
    let calls = 0;
    let fail = true;
    const statuses: AutosaveStatus[] = [];
    const queue = new AutosaveQueue(async () => { calls++; if (fail) throw new Error('rejected'); }, s => statuses.push(s), 700, 2500, clock);
    queue.schedule(); advance(700);
    expect(queue.status).toBe('error');
    advance(10_000);
    expect(calls).toBe(1);
    fail = false;
    queue.schedule(); advance(700);
    expect(calls).toBe(2);
    expect(statuses).toEqual(['pending', 'saving', 'error', 'pending', 'saving', 'saved']);
    queue.dispose();
  }));

  it('flush sends the pending batch at once and resolves when nothing is left', fakeAsync(() => {
    let sent = 0;
    const queue = new AutosaveQueue(async () => { sent++; }, undefined, 700, 2500, clock);
    queue.schedule();
    let done = false;
    void queue.flush().then(() => { done = true; });
    flushMicrotasks();
    expect(sent).toBe(1);
    expect(done).toBeTrue();
    advance(1000);
    expect(sent).withContext('the debounce timer was cancelled').toBe(1);
    queue.dispose();
  }));
});
