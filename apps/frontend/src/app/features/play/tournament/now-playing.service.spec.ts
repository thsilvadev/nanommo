import { fakeAsync, tick, TestBed, discardPeriodicTasks } from '@angular/core/testing';
import { NowPlayingService, nextPollDelayMs, parseRainwave } from './now-playing.service';
import { RAINWAVE_FIXTURE } from './now-playing.fixture';

describe('parseRainwave', () => {
  it('reads "album - title" and the end time in ms', () => {
    expect(parseRainwave(RAINWAVE_FIXTURE)).toEqual({ text: 'Super Mario 3D World - Sprawling Savannah', endsAtMs: 1797364118000 });
  });
  it('returns null for unexpected JSON', () => {
    expect(parseRainwave({})).toBeNull();
    expect(parseRainwave(null)).toBeNull();
    expect(parseRainwave('x')).toBeNull();
    expect(parseRainwave({ sched_current: { end: 1, songs: [{ title: '', albums: [{ name: 'A' }] }] } })).toBeNull();
    expect(parseRainwave({ sched_current: { end: 1, songs: [{ title: null, albums: [{ name: 'A' }] }] } })).toBeNull();
    expect(parseRainwave({ sched_current: { end: 1, songs: [] } })).toBeNull();
  });
});

describe('nextPollDelayMs', () => {
  const now = 1_000_000;
  it('clamps between 10 s and 60 s, end + 2 s', () => {
    expect(nextPollDelayMs(now + 3000, now)).toBe(10_000);
    expect(nextPollDelayMs(now + 30_000, now)).toBe(32_000);
    expect(nextPollDelayMs(now + 300_000, now)).toBe(60_000);
    expect(nextPollDelayMs(null, now)).toBe(60_000);
  });
});

describe('NowPlayingService', () => {
  let fetchSpy: jasmine.Spy;
  let service: NowPlayingService;
  const ok = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [NowPlayingService] });
    service = TestBed.inject(NowPlayingService);
    fetchSpy = spyOn(window, 'fetch');
  });
  afterEach(() => service.stop());

  it('publishes the track and polls again near the song end', fakeAsync(() => {
    const end = Date.now() / 1000 + 30;
    fetchSpy.and.returnValue(ok({ sched_current: { ...RAINWAVE_FIXTURE.sched_current, end } }));
    service.start(); tick(0);
    expect(service.track()).toBe('Super Mario 3D World - Sprawling Savannah');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    tick(31_000); expect(fetchSpy).toHaveBeenCalledTimes(1);
    tick(2_000); expect(fetchSpy).toHaveBeenCalledTimes(2);
    service.stop();
  }));

  it('a network error leaves the track null and retries once in 60 s, no loop', fakeAsync(() => {
    fetchSpy.and.returnValue(Promise.reject(new Error('down')));
    service.start(); tick(0);
    expect(service.track()).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    tick(59_000); expect(fetchSpy).toHaveBeenCalledTimes(1);
    tick(1_000); expect(fetchSpy).toHaveBeenCalledTimes(2);
    service.stop();
  }));

  it('clears a previous track when the API breaks, and ignores unexpected JSON', fakeAsync(() => {
    fetchSpy.and.returnValues(ok(RAINWAVE_FIXTURE), ok({ nope: 1 }));
    service.start(); tick(0);
    expect(service.track()).not.toBeNull();
    tick(60_000);
    expect(service.track()).toBeNull();
    service.stop();
  }));

  it('aborts a slow request after 8 s and falls back to the 60 s retry', fakeAsync(() => {
    fetchSpy.and.callFake((_u: string, init: RequestInit) => new Promise((_res, rej) => {
      init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    }));
    service.start(); tick(7_999);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    tick(1); tick(0);
    expect(service.track()).toBeNull();
    tick(59_999); expect(fetchSpy).toHaveBeenCalledTimes(1);
    tick(1); expect(fetchSpy).toHaveBeenCalledTimes(2);
    service.stop();
  }));

  it('stop() cancels the timer; start() twice does not double up; sends no credentials', fakeAsync(() => {
    fetchSpy.and.returnValue(Promise.reject(new Error('down')));
    service.start(); service.start(); tick(0);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.calls.mostRecent().args[0]).toBe('https://rainwave.cc/api4/info?sid=1');
    expect(fetchSpy.calls.mostRecent().args[1].credentials).toBe('omit');
    service.stop();
    tick(120_000);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  }));
});
