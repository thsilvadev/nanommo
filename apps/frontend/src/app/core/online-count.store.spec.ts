import { TestBed } from '@angular/core/testing';
import { OnlineCountStore } from './online-count.store';

describe('OnlineCountStore', () => {
  beforeEach(() => localStorage.removeItem('nanommo.onlineCount'));
  afterEach(() => localStorage.removeItem('nanommo.onlineCount'));

  it('never shows zero: you are online yourself', () => {
    const store = TestBed.inject(OnlineCountStore);
    expect(store.count()).toBe(1);
    store.set(0);
    expect(store.count()).toBe(1);
  });

  it('keeps the last known number for the next chat and the next visit', () => {
    TestBed.inject(OnlineCountStore).set(3);
    expect(localStorage.getItem('nanommo.onlineCount')).toBe('3');
    TestBed.resetTestingModule();
    expect(TestBed.inject(OnlineCountStore).count()).toBe(3);
  });

  it('ignores junk from the socket or storage', () => {
    localStorage.setItem('nanommo.onlineCount', 'abc');
    const store = TestBed.inject(OnlineCountStore);
    expect(store.count()).toBe(1);
    store.set(NaN); store.set(-4);
    expect(store.count()).toBe(1);
    store.set(7.8);
    expect(store.count()).toBe(7);
  });
});
