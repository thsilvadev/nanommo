import { STAND_FROM_Z, STAND_TO_Z, STAND_X } from './stadium-layout';
import { stadiumSeats } from './stadium-crowd';

describe('stadium crowd', () => {
  const seats = stadiumSeats();

  it('fills both stands, the same way every time, within the triangle budget', () => {
    expect(stadiumSeats()).toEqual(seats);
    const left = seats.filter((s) => s.x < 0).length;
    expect(left).toBeGreaterThan(900);
    expect(seats.length - left).toBeGreaterThan(900);
    expect(seats.length).toBeLessThan(2600);
  });

  it('sits everyone behind the walls, facing the ring', () => {
    for (const seat of seats) {
      expect(Math.abs(seat.x)).toBeGreaterThan(STAND_X);
      expect(seat.z).toBeGreaterThan(STAND_FROM_Z); expect(seat.z).toBeLessThan(STAND_TO_Z);
      expect(Math.sign(Math.sin(seat.yaw))).toBe(-Math.sign(seat.x));
    }
  });
});
