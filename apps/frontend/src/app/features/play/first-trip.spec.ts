import { confirmedDeparture, FirstTrip, firstTripHint } from './first-trip';

describe('first trip guidance', () => {
  const context = { eligible: true, ready: true, busy: false, choice: 'town' as const, waited: false };
  it('waits before pointing to the map but points to the destination as soon as the map opens', () => {
    expect(firstTripHint(context)).toBeNull();
    expect(firstTripHint({ ...context, waited: true })).toBe('map-button');
    expect(firstTripHint({ ...context, choice: 'map' })).toBe('destination');
  });
  it('stays out of conversations, game loading and completed or skipped trips', () => {
    expect(firstTripHint({ ...context, waited: true, busy: true })).toBeNull();
    expect(firstTripHint({ ...context, ready: false, choice: 'map' })).toBeNull();
    expect(firstTripHint({ ...context, eligible: false, choice: 'map' })).toBeNull();
  });
  it('requires a changed location or an accepted movement intent instead of just an HTTP success', () => {
    const source = { currentMapId: 'map_town' };
    expect(confirmedDeparture(source, source.currentMapId)).toBeFalse();
    expect(confirmedDeparture({ ...source, pendingMapTransition: { destinationMapId: 'map_town' } }, source.currentMapId)).toBeFalse();
    expect(confirmedDeparture({ ...source, travelIntent: { destinationMapId: 'map_green_grounds_0' } }, source.currentMapId)).toBeTrue();
    expect(confirmedDeparture({ currentMapId: 'map_green_grounds_0' }, source.currentMapId)).toBeTrue();
  });
});

describe('first trip preference', () => {
  const id = 'first-trip-test';
  const key = 'nanommo:first-trip:' + id;
  beforeEach(() => localStorage.removeItem(key));
  afterEach(() => localStorage.removeItem(key));

  it('remembers completion per character and lets the guide reopen it explicitly', () => {
    const trip = new FirstTrip();
    expect(trip.eligible(id, true)).toBeTrue();
    expect(trip.eligible(id, false)).toBeFalse();
    trip.finish(id);
    expect(new FirstTrip().eligible(id, true)).toBeFalse();
    expect(trip.eligible('another-character', true)).toBeTrue();
    trip.replay(id);
    expect(trip.eligible(id, false)).toBeTrue();
    trip.finish(id);
    expect(trip.eligible(id, true)).toBeFalse();
  });
});
