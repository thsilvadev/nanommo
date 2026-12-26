import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ApiService } from '../../../../core/api.service';
import { CharacterStore } from '../../../../core/game.store';
import { CombatActionsStore } from '../../../../core/combat-actions.store';
import { CatalogService } from '../../../../core/catalog.service';
import { ServerClockService } from '../../../../core/server-clock.service';
import { LocaleService } from '../../../../core/locale.service';
import type { GambitLine } from '../../../../core/game.models';
import { GambitCardsStore } from './gambit-cards.store';

const attack = (id: string, priority: number, enabled = true): GambitLine =>
  ({ id, priority, enabled, conditions: [], action: { id: 'attack' } } as any);
const heal = (id: string, priority: number): GambitLine =>
  ({ id, priority, enabled: true, conditions: [], action: { id: 'use_skill', params: { skillId: 'mend' } } } as any);

describe('GambitCardsStore', () => {
  let store: GambitCardsStore;
  let activePage: ReturnType<typeof signal<string | undefined>>;
  let serverLines: GambitLine[];
  let puts: any[];
  let putError: any;
  let confirmAnswer: boolean;
  let confirmCalls: number;
  let nowMs: number;
  let putResponse: any;
  let getGate: Promise<void> | null;
  let getCalls: number;
  let putGate: Promise<void> | null;
  let feedback: ReturnType<typeof signal<any[]>>;

  async function setup(lines: GambitLine[]) {
    serverLines = lines;
    puts = [];
    putError = null;
    confirmAnswer = true;
    confirmCalls = 0;
    nowMs = 1000;
    putResponse = { ok: true };
    getGate = null;
    getCalls = 0;
    putGate = null;
    activePage = signal<string | undefined>('p1');
    feedback = signal<any[]>([]);
    const api: any = {
      get: () => ({ toPromise: async () => { getCalls++; const snapshot = JSON.parse(JSON.stringify(serverLines)); if (getGate) await getGate; return [{ id: 'p1', title: 'One', lines: snapshot }, { id: 'p2', title: 'Two', lines: [attack('z', 1)] }]; } }),
      put: (url: string, body: any) => ({ toPromise: async () => { puts.push({ url, body }); if (putGate) await putGate; if (putError) throw putError; return putResponse; } })
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: CharacterStore, useValue: { character: () => ({ activeGambitPageId: activePage() }) } },
        { provide: CombatActionsStore, useValue: {
          run: (_k: string, _t: any, fn: (id: string) => Promise<any>) => fn('req-' + puts.length),
          feedback, page: (pageId: string, kind?: string) => feedback().find(r => r.target.pageId === pageId && (!kind || r.kind === kind)) ?? null
        } },
        { provide: CatalogService, useValue: { skills: () => [{ id: 'mend', effect: { type: 'self_heal' }, target: 'self' }, { id: 'power_strike', effect: { type: 'physical_damage' }, target: 'foe' }] } },
        { provide: ServerClockService, useValue: { now: () => Date.now() } },
        { provide: LocaleService, useValue: { t: (s: string) => s } }
      ]
    });
    store = TestBed.inject(GambitCardsStore);
    (store as any).now = () => nowMs;
    (store as any).confirmFn = () => { confirmCalls++; return confirmAnswer; };
    store.setGrindActive(true);
    TestBed.flushEffects();
    await store.refresh();
  }

  it('loads the active page lines in grind mode', async () => {
    await setup([attack('a', 1), attack('b', 2)]);
    expect(store.mode()).toBe('grind');
    expect(store.lines().map(l => l.id)).toEqual(['a', 'b']);
  });

  it('coalesces three toggles into one PUT carrying all of them', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2), attack('c', 3)]);
    flushMicrotasks();
    void store.toggle('a'); flushMicrotasks();
    tick(100); void store.toggle('b'); flushMicrotasks();
    tick(100); void store.toggle('c'); flushMicrotasks();
    expect(puts.length).toBe(0);
    tick(1000); flushMicrotasks();
    expect(puts.length).toBe(1);
    expect(puts[0].url).toBe('/gambits/p1');
    expect(puts[0].body.lines.map((l: any) => l.enabled)).toEqual([false, false, false]);
    expect(puts[0].body.clientRequestId).toBeTruthy();
    expect(puts[0].body.title).toBe('One');
  }));

  it('reverts to the server lines and reports when the save fails', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    putError = { error: { message: 'nope' } };
    void store.toggle('b'); flushMicrotasks();
    expect(store.lines()[1].enabled).toBe(false);
    tick(1000); flushMicrotasks();
    expect(store.lines()[1].enabled).toBe(true);
    expect(store.lastError()).toBe('nope');
    expect(store.saving()).toBe(false);
  }));

  it('move rewrites priorities 1..n keeping ids, and undo restores', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2), attack('c', 3)]);
    flushMicrotasks();
    store.move('c', 0);
    expect(store.lines().map(l => [l.id, l.priority])).toEqual([['c', 1], ['a', 2], ['b', 3]]);
    store.undoMove();
    expect(store.lines().map(l => [l.id, l.priority])).toEqual([['a', 1], ['b', 2], ['c', 3]]);
    tick(1000); flushMicrotasks();
    expect(puts.at(-1).body.lines.map((l: any) => l.id)).toEqual(['a', 'b', 'c']);
  }));

  it('guard: disabling the only damage line asks and cancels without saving', fakeAsync(() => {
    void setup([attack('a', 1), heal('h', 2)]);
    flushMicrotasks();
    confirmAnswer = false;
    let result = '';
    void store.toggle('a').then(r => (result = r)); flushMicrotasks();
    expect(confirmCalls).toBe(1);
    expect(result).toBe('cancelled');
    expect(store.lines()[0].enabled).toBe(true);
    tick(2000); flushMicrotasks();
    expect(puts.length).toBe(0);
  }));

  it('guard: does not ask while another damage line stays enabled', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    let result = '';
    void store.toggle('a').then(r => (result = r)); flushMicrotasks();
    expect(confirmCalls).toBe(0);
    expect(result).toBe('saved');
    tick(1000); flushMicrotasks();
  }));

  it('pending: a change is pending only for battles that started before it', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    nowMs = 1000;
    void store.toggle('a'); flushMicrotasks();
    expect(store.isPending('a', 500)).toBe(true);
    expect(store.isPending('a', 2000)).toBe(false);
    expect(store.isPending('b', 500)).toBe(false);
    expect(store.isPending('a', null)).toBe(false);
    nowMs = 3000;
    store.move('b', 0);
    expect(store.isPending('a', 2000)).toBe(true);
    tick(1000); flushMicrotasks();
  }));

  it('page switch keeps the previous lines until a battle starting after the switch plays', async () => {
    await setup([attack('a', 1), attack('b', 2)]);
    nowMs = 5000;
    activePage.set('p2');
    TestBed.flushEffects();
    await store.refresh();
    expect(store.lines().map(l => l.id)).toEqual(['z']);
    expect(store.displayedFor(4000).map(l => l.id)).toEqual(['a', 'b']);
    expect(store.displayedFor(5000).map(l => l.id)).toEqual(['z']);
    expect(store.displayedFor(null).map(l => l.id)).toEqual(['z']);
  });

  it('tournament is read-only', fakeAsync(() => {
    void setup([attack('a', 1)]);
    flushMicrotasks();
    store.setTournament({ actorId: 'me', lines: [attack('t1', 1), attack('t2', 2)] });
    expect(store.mode()).toBe('tournament');
    expect(store.readOnly()).toBe(true);
    expect(store.lines().map(l => l.id)).toEqual(['t1', 't2']);
    let result = '';
    void store.toggle('t1').then(r => (result = r)); flushMicrotasks();
    store.move('t2', 0);
    tick(2000); flushMicrotasks();
    expect(result).toBe('cancelled');
    expect(puts.length).toBe(0);
    expect(store.lines().map(l => l.id)).toEqual(['t1', 't2']);
    store.setTournament(null);
    expect(store.mode()).toBe('grind');
  }));

  it('a stale GET that finishes after a completed save does not overwrite it', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    let release: () => void = () => undefined;
    getGate = new Promise<void>(resolve => { release = resolve; });
    void store.refresh(); flushMicrotasks();
    // the GET above read the old server lines; now a save completes
    void store.toggle('a'); flushMicrotasks();
    tick(1000); flushMicrotasks();
    expect(puts.length).toBe(1);
    release(); flushMicrotasks(); // the stale GET lands after the save completed
    expect(store.lines()[0].enabled).toBe(false);
  }));

  it('an uncertain save keeps the optimistic lines, sets no error and re-reads', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    putError = { combatActionUncertain: true, message: 'timeout' };
    const before = getCalls;
    void store.toggle('b'); flushMicrotasks();
    serverLines = [attack('a', 1), attack('b', 2, false)];
    tick(1000); flushMicrotasks();
    expect(store.lastError()).toBeNull();
    expect(getCalls).toBeGreaterThan(before);
    expect(store.lines()[1].enabled).toBe(false);
  }));

  it('a party-pending save keeps our lines against a refresh until an applied save', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    putResponse = { pending: true, intent: { id: 'i1', status: 'pending' } };
    void store.toggle('b'); flushMicrotasks();
    tick(1000); flushMicrotasks();
    expect(puts.length).toBe(1);
    void store.refresh(); flushMicrotasks();
    expect(store.lines()[1].enabled).withContext('GET shows the old server lines').toBe(false);
  }));

  it('a party-pending save that the server then rejects or cancels lets the next refresh apply', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    putResponse = { pending: true, intent: { id: 'i1', status: 'pending' } };
    void store.toggle('b'); flushMicrotasks();
    tick(1000); flushMicrotasks();
    feedback.set([{ id: 'i1', clientRequestId: 'req-0', kind: 'gambit_update', target: { pageId: 'p1' }, phase: 'queued', local: true }]);
    TestBed.flushEffects(); flushMicrotasks();
    expect(store.lines()[1].enabled).withContext('still pending: our lines stay').toBe(false);
    feedback.set([{ id: 'i1', clientRequestId: 'req-0', kind: 'gambit_update', target: { pageId: 'p1' }, phase: 'failed', message: 'Change cancelled', local: true }]);
    TestBed.flushEffects(); flushMicrotasks();
    expect(store.lines()[1].enabled).withContext('the server never applied it: back to its lines').toBe(true);
    serverLines = [attack('a', 1, false), attack('b', 2)];
    void store.refresh(); flushMicrotasks();
    expect(store.lines()[0].enabled).withContext('later refreshes apply too').toBe(false);
  }));

  it('move reports whether it changed the order', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    expect(store.move('a', 0)).toBe(false);
    expect(store.move('missing', 0)).toBe(false);
    expect(store.move('b', 0)).toBe(true);
    store.setTournament({ actorId: 'me', lines: [attack('t1', 1), attack('t2', 2)] });
    expect(store.move('t2', 0)).toBe(false);
    tick(1000); flushMicrotasks();
  }));

  it('an edit made while a failing save is in flight is lost with the revert, and the error is shown', fakeAsync(() => {
    void setup([attack('a', 1), attack('b', 2)]);
    flushMicrotasks();
    let release: () => void = () => undefined;
    putGate = new Promise<void>(resolve => { release = resolve; });
    putError = { error: { message: 'rejected' } };
    void store.toggle('a'); flushMicrotasks();
    tick(1000); flushMicrotasks();
    expect(puts.length).toBe(1);
    void store.toggle('b'); flushMicrotasks();
    expect(store.lines().map(l => l.enabled)).toEqual([false, false]);
    release(); flushMicrotasks();
    expect(store.lastError()).toBe('rejected');
    expect(store.lines().map(l => l.enabled)).toEqual([true, true]);
  }));

  describe('with a save waiting for the battle to end', () => {
    const row = (o: any = {}) => ({ id: 'i1', clientRequestId: 'req-0', kind: 'gambit_update', target: { pageId: 'p1' }, phase: 'queued', local: true, ...o });
    const saveB = () => {
      putResponse = { pending: true, intent: { id: 'i1', status: 'pending' } };
      void store.toggle('b'); flushMicrotasks(); tick(1000); flushMicrotasks();
      feedback.set([row()]); TestBed.flushEffects(); flushMicrotasks();
    };

    it('takes more clicks: each batch sends the whole page', fakeAsync(() => {
      void setup([attack('a', 1), attack('b', 2), attack('c', 3)]); flushMicrotasks();
      saveB();
      void store.toggle('c'); flushMicrotasks(); tick(1000); flushMicrotasks();
      expect(puts.length).toBe(2);
      expect(puts[1].body.lines.map((l: any) => l.enabled)).toEqual([true, false, false]);
      expect(store.lastError()).toBeNull();
      expect(store.lines().map((l) => l.enabled)).toEqual([true, false, false]);
    }));

    it('a refused extra edit goes back to what is queued, not to the old page', fakeAsync(() => {
      void setup([attack('a', 1), attack('b', 2), attack('c', 3)]); flushMicrotasks();
      saveB();
      putError = { error: { message: 'nope' } };
      void store.toggle('c'); flushMicrotasks(); tick(1000); flushMicrotasks();
      feedback.set([row({ id: 'req-1', clientRequestId: 'req-1', phase: 'failed' })]); TestBed.flushEffects(); flushMicrotasks();
      expect(store.lines().map((l) => l.enabled)).toEqual([true, false, true]);
    }));

    it('reads the server again once it was applied', fakeAsync(() => {
      void setup([attack('a', 1), attack('b', 2)]); flushMicrotasks();
      saveB();
      const before = getCalls;
      serverLines = [attack('a', 1), attack('b', 2, false)];
      feedback.set([]); TestBed.flushEffects(); flushMicrotasks();
      expect(getCalls).toBe(before + 1);
      expect(store.lines()[1].enabled).toBe(false);
    }));

    it('shows and builds on an edit queued elsewhere (the editor, or before a reload)', fakeAsync(() => {
      void setup([attack('a', 1), attack('b', 2)]); flushMicrotasks();
      feedback.set([row({ local: false, target: { pageId: 'p1', draft: { title: 'One', lines: [attack('a', 1, false), attack('b', 2)] } } })]);
      TestBed.flushEffects(); flushMicrotasks();
      expect(store.lines().map((l) => l.enabled)).toEqual([false, true]);
    }));
  });

  it('the arena coming back reads the pages again only when they are old or were edited elsewhere', fakeAsync(() => {
    void setup([attack('a', 1)]); flushMicrotasks();
    const reads = () => { const before = getCalls; store.setGrindActive(false); store.setGrindActive(true); flushMicrotasks(); return getCalls - before; };
    expect(reads()).toBe(0);
    tick(61_000);
    expect(reads()).toBe(1);
    store.setGrindActive(false); store.invalidate(); flushMicrotasks();
    expect(reads()).toBe(1);
  }));
});
