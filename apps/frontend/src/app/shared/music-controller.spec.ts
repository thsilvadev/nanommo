import { MusicController } from './music-controller';

describe('MusicController', () => {
  let controller: MusicController;
  let tracks: any[];
  let frames: Map<number, FrameRequestCallback>;
  let now: number;
  let id: number;
  let createTrack: (src?: string) => any;
  const town = { id: 'town', tracks: ['town.mp3'] };
  const field = { id: 'field', tracks: ['field.mp3', 'field-2.mp3'] };
  const flush = async () => { for (let n = 0; n < 5; n++) await Promise.resolve(); };
  const advance = (ms: number) => {
    now += ms;
    const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(cb => cb(now));
  };
  beforeEach(() => {
    jasmine.clock().install();
    tracks = []; frames = new Map(); now = 0; id = 0;
    spyOn(performance, 'now').and.callFake(() => now);
    spyOn(window, 'requestAnimationFrame').and.callFake(cb => { frames.set(++id, cb); return id; });
    spyOn(window, 'cancelAnimationFrame').and.callFake(frame => { frames.delete(frame); });
    createTrack = function(src?: string) {
      const listeners = new Map<string, Set<EventListener>>();
      const track: any = { src, volume: 0, currentTime: 0, paused: true, ended: false, readyState: 1, duration: 300,
        addEventListener: (name: string, cb: EventListener) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(cb); },
        removeEventListener: (name: string, cb: EventListener) => listeners.get(name)?.delete(cb),
        emit: (name: string) => [...(listeners.get(name) ?? [])].forEach(cb => cb(new Event(name))),
        end: () => { track.paused = true; track.ended = true; track.emit('ended'); },
      };
      track.play = jasmine.createSpy('play').and.callFake(() => { track.paused = false; return Promise.resolve(); });
      track.pause = jasmine.createSpy('pause').and.callFake(() => { track.paused = true; });
      tracks.push(track); return track;
    };
    spyOn(window, 'Audio').and.callFake(createTrack);
    controller = new MusicController('/music/'); controller.setVolume(.7);
  });
  afterEach(() => { controller.destroy(); jasmine.clock().uninstall(); });

  it('fades both sides of a region change and leaves only the destination playing', async () => {
    controller.update(town); await flush(); advance(900);
    controller.update(field); await flush(); advance(425);
    expect(tracks[0].volume).toBeCloseTo(.35); expect(tracks[1].volume).toBeCloseTo(.35);
    expect(controller.state).toBe('transitioning');
    advance(425);
    expect(tracks[0].paused).toBeTrue(); expect(tracks[1].volume).toBeCloseTo(.7);
    expect(controller.state).toBe('playing');
  });
  it('preserves a track and its playback position within one region', async () => {
    controller.update(field); await flush(); advance(900); tracks[0].currentTime = 42;
    controller.update({ ...field }); await flush();
    expect(tracks.length).toBe(1); expect(tracks[0].currentTime).toBe(42);
  });
  it('retries AbortError automatically without a gesture or settings interaction', async () => {
    controller.update(town); await flush(); advance(900);
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); let fail = true;
      track.play.and.callFake(() => { if (fail) { fail = false; return Promise.reject(new DOMException('Interrupted', 'AbortError')); } track.paused = false; return Promise.resolve(); });
      return track;
    });
    controller.update(field); await flush();
    expect(controller.state).toBe('retrying');
    jasmine.clock().tick(250); await flush(); advance(850);
    expect(tracks[0].paused).toBeTrue(); expect(tracks[1].volume).toBe(.7);
  });
  it('never resumes an ended outgoing track or loses the destination gesture retry', async () => {
    controller.update(town); await flush(); advance(900);
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src);
      track.play.and.returnValue(Promise.reject(new DOMException('Gesture required', 'NotAllowedError'))); return track;
    });
    controller.update(field); await flush(); tracks[0].end(); controller.update(field); await flush();
    expect(tracks[0].paused).toBeTrue(); expect(controller.state).toBe('blocked');
    tracks[1].play.and.callFake(() => { tracks[1].paused = false; return Promise.resolve(); });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); await flush(); advance(900);
    expect(tracks[1].volume).toBe(.7); expect(tracks[0].paused).toBeTrue();
  });
  it('disposes late startup completions after A to B to C', async () => {
    controller.update(town); await flush(); advance(900);
    let resolveB!: () => void;
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src);
      if (src?.includes('field.mp3')) track.play.and.returnValue(new Promise<void>(resolve => { resolveB = () => { track.paused = false; resolve(); }; }));
      return track;
    });
    controller.update(field);
    controller.update({ id: 'third', tracks: ['third.mp3'] }); await flush(); advance(850);
    resolveB(); await flush(); advance(2000);
    expect(tracks.filter(t => !t.paused).map(t => t.src)).toEqual(['/music/third.mp3']);
  });
  it('disposes older outgoing tracks when a second transition interrupts the first', async () => {
    controller.update(town); await flush(); advance(900);
    controller.update(field); await flush(); advance(200);
    controller.update({ id: 'third', tracks: ['third.mp3'] }); await flush(); advance(850);
    expect(tracks.filter(t => !t.paused).map(t => t.src)).toEqual(['/music/third.mp3']);
  });
  it('updates gains without cancelling the crossfade, including mute and unmute', async () => {
    controller.update(town); await flush(); advance(900);
    controller.update(field); await flush(); advance(425);
    controller.setVolume(0); expect(tracks.every(t => t.volume === 0)).toBeTrue();
    controller.setVolume(.4);
    expect(tracks[0].volume).toBeCloseTo(.2); expect(tracks[1].volume).toBeCloseTo(.2);
    advance(425); expect(tracks[0].paused).toBeTrue(); expect(tracks[1].volume).toBe(.4);
  });
  it('finishes a suspended animation when the tab becomes visible', async () => {
    controller.update(town); await flush(); advance(900);
    controller.update(field); await flush();
    now += 5000;
    spyOnProperty(document, 'hidden', 'get').and.returnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(tracks[0].paused).toBeTrue(); expect(tracks[1].volume).toBe(.7);
  });
  it('advances and wraps the playlist after natural track endings', async () => {
    controller.update(field); await flush(); advance(900);
    tracks[0].end(); await flush(); advance(900);
    expect(tracks[1].src).toBe('/music/field-2.mp3');
    tracks[1].end(); await flush(); advance(900);
    expect(tracks[2].src).toBe('/music/field.mp3');
    expect(tracks.filter(t => !t.paused).length).toBe(1);
  });
  it('skips unsupported media and stops after all alternatives fail', async () => {
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.play.and.returnValue(Promise.reject(new DOMException('Unsupported', 'NotSupportedError'))); return track;
    });
    controller.update(field); await flush(); await flush();
    for (let n = 0; n < 100; n++) controller.update(field);
    jasmine.clock().tick(60000); await flush();
    expect(tracks.length).toBe(2); expect(controller.state).toBe('exhausted');
    (window.Audio as unknown as jasmine.Spy).and.callFake(createTrack);
    window.dispatchEvent(new Event('online')); await flush(); advance(900);
    expect(tracks.filter(t => !t.paused).length).toBe(1);
  });
  it('bounds repeated transient failures instead of retrying every poll', async () => {
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.play.and.returnValue(Promise.reject(new DOMException('Interrupted', 'AbortError'))); return track;
    });
    controller.update(town); await flush();
    for (const ms of [250, 500, 1000]) { jasmine.clock().tick(ms); await flush(); }
    expect(controller.state).toBe('exhausted'); expect(tracks[0].play).toHaveBeenCalledTimes(4);
    for (let n = 0; n < 100; n++) controller.update(town);
    jasmine.clock().tick(60000); await flush(); expect(tracks.length).toBe(1);
  });
  it('cannot wake a previously silent old-region resume while the destination is blocked', async () => {
    controller.update(town); await flush(); advance(900);
    let complete!: () => void;
    tracks[0].paused = true;
    tracks[0].play.and.returnValue(new Promise<void>(resolve => { complete = () => { tracks[0].paused = false; resolve(); }; }));
    controller.update(town);
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.play.and.returnValue(Promise.reject(new DOMException('Gesture required', 'NotAllowedError'))); return track;
    });
    controller.update(field); await flush(); complete(); await flush(); advance(1000);
    expect(controller.state).toBe('blocked'); expect(tracks[0].paused).toBeTrue();
    expect(tracks[0].volume).toBe(0);
  });
  it('joins an event at its current time after the initial media load failed', async () => {
    let elapsed = 10;
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.play.and.returnValue(Promise.reject(new DOMException('Offline', 'NotSupportedError'))); return track;
    });
    controller.update({ id: 'event', tracks: ['event.mp3'], seekSeconds: () => elapsed }); await flush();
    expect(controller.state).toBe('exhausted');
    elapsed = 70;
    (window.Audio as unknown as jasmine.Spy).and.callFake(createTrack);
    window.dispatchEvent(new Event('online')); await flush(); advance(900);
    expect(tracks[1].currentTime).toBe(70);
    tracks[1].end(); await flush(); expect(tracks[2].currentTime).toBe(0);
  });
  it('recovers autoplay on the first touch release without a second gesture', async () => {
    let activated = false;
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src);
      track.play.and.callFake(() => {
        if (!activated) return Promise.reject(new DOMException('Gesture required', 'NotAllowedError'));
        track.paused = false; return Promise.resolve();
      }); return track;
    });
    controller.update(town); await flush();
    document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
    activated = true;
    document.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch' }));
    await flush(); advance(900);
    expect(tracks[0].paused).toBeFalse(); expect(tracks[0].volume).toBe(.7);
  });
  it('coalesces paused-track recovery and preserves a pending destination', async () => {
    controller.update(town); await flush(); advance(900);
    let complete!: () => void;
    tracks[0].paused = true;
    tracks[0].play.calls.reset();
    tracks[0].play.and.returnValue(new Promise<void>(resolve => { complete = () => { tracks[0].paused = false; resolve(); }; }));
    controller.update(town); controller.update(town);
    expect(tracks[0].play).toHaveBeenCalledTimes(1);
    controller.update(field); await flush(); complete(); await flush(); advance(900);
    expect(tracks[0].paused).toBeTrue(); expect(tracks[1].volume).toBe(.7);
  });
  it('seeks event music at actual startup, including delayed metadata and autoplay retry', async () => {
    let elapsed = 30;
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.readyState = 0;
      track.play.and.returnValue(Promise.reject(new DOMException('Gesture required', 'NotAllowedError'))); return track;
    });
    controller.update({ id: 'event', tracks: ['event.mp3'], seekSeconds: () => elapsed }); await flush();
    elapsed = 70; tracks[0].readyState = 1; tracks[0].emit('loadedmetadata');
    tracks[0].play.and.callFake(() => { tracks[0].paused = false; return Promise.resolve(); });
    document.dispatchEvent(new Event('pointerdown')); await flush(); advance(900);
    expect(tracks[0].currentTime).toBe(70);
    tracks[0].end(); await flush();
    expect(tracks[1].currentTime).toBe(0);
  });
  it('applies an event seek when metadata arrives after a successful play promise', async () => {
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.readyState = 0; return track;
    });
    controller.update({ id: 'event', tracks: ['event.mp3'], seekSeconds: () => 80 }); await flush();
    tracks[0].readyState = 1; tracks[0].emit('loadedmetadata');
    expect(tracks[0].currentTime).toBe(80);
  });
  it('abandons a stalled startup and cannot revive it when play eventually resolves', async () => {
    let complete!: () => void;
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src);
      if (src?.includes('field.mp3')) track.play.and.returnValue(new Promise<void>(resolve => { complete = () => { track.paused = false; resolve(); }; }));
      return track;
    });
    controller.update(field); jasmine.clock().tick(15000); await flush(); advance(900);
    complete(); await flush();
    expect(tracks.filter(t => !t.paused).map(t => t.src)).toEqual(['/music/field-2.mp3']);
  });
  it('cancels scheduled retries when a new region arrives', async () => {
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.play.and.returnValue(Promise.reject(new DOMException('Interrupted', 'AbortError'))); return track;
    });
    controller.update(field); await flush();
    (window.Audio as unknown as jasmine.Spy).and.callFake(createTrack);
    controller.update(town); await flush(); advance(900);
    jasmine.clock().tick(60000); await flush();
    expect(tracks.length).toBe(2); expect(tracks[0].play).toHaveBeenCalledTimes(1);
    expect(tracks[1].volume).toBe(.7);
  });
  it('recovers a media error on the playing track using the next alternative', async () => {
    controller.update(field); await flush(); advance(900);
    tracks[0].emit('error'); await flush(); advance(900);
    expect(tracks[0].paused).toBeTrue(); expect(tracks[1].src).toBe('/music/field-2.mp3');
    expect(tracks[1].volume).toBe(.7);
  });
  it('removes gesture retries and recovery listeners after a blocked track is destroyed', async () => {
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.play.and.returnValue(Promise.reject(new DOMException('Gesture required', 'NotAllowedError'))); return track;
    });
    controller.update(town); await flush(); controller.destroy();
    document.dispatchEvent(new Event('pointerdown')); document.dispatchEvent(new Event('keydown'));
    window.dispatchEvent(new Event('online')); jasmine.clock().tick(60000); await flush();
    expect(tracks[0].play).toHaveBeenCalledTimes(1); expect(controller.state).toBe('disposed');
  });
  it('fades to silence and a later region cancels the old stop', async () => {
    controller.update(town); await flush(); advance(900);
    controller.update(null); advance(300);
    controller.update(field); await flush(); advance(1000);
    expect(tracks[0].paused).toBeTrue(); expect(tracks[1].volume).toBe(.7);
    controller.update(null); advance(850);
    expect(tracks.every(t => t.paused)).toBeTrue(); expect(controller.state).toBe('idle');
  });
  it('cleans all browser listeners, retries and late play completions on destroy', async () => {
    let complete!: () => void;
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track = createTrack(src); track.play.and.returnValue(new Promise<void>(resolve => { complete = () => { track.paused = false; resolve(); }; })); return track;
    });
    controller.update(field); controller.destroy(); complete(); await flush();
    document.dispatchEvent(new Event('pointerdown')); window.dispatchEvent(new Event('online'));
    jasmine.clock().tick(60000); advance(1000);
    expect(tracks.every(t => t.paused && t.volume === 0)).toBeTrue(); expect(tracks.length).toBe(1);
    expect(controller.state).toBe('disposed'); expect(frames.size).toBe(0);
  });
});
