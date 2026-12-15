import { stadiumDaylight, torchLight } from './stadium-daylight';

const red = (hex: string) => parseInt(hex.slice(1, 3), 16), blue = (hex: string) => parseInt(hex.slice(5, 7), 16);

describe('stadiumDaylight', () => {
  it('is noon for the first 90 s (and with no clock)', () => {
    const noon = stadiumDaylight(0);
    expect(noon.sun).toEqual({ color: '#fff3dc', intensity: 2.7 });
    expect(noon.hemi).toEqual({ sky: '#e4f1ff', ground: '#8a9a5c', intensity: 1.5 });
    expect(noon.sky).toEqual({ zenith: '#0f63d8', mid: '#3f9cf0', horizon: '#a8d8f4' });
    expect(noon.background).toBe('#a8d8f4');
    expect([noon.dusk, noon.night]).toEqual([0, 0]);
    expect(stadiumDaylight(89_999)).toEqual(noon);
    expect(stadiumDaylight(null)).toEqual(noon);
  });

  it('sets the sun at 105 s: warm light, dimmer', () => {
    const sunset = stadiumDaylight(105_000);
    expect(red(sunset.sun.color)).toBeGreaterThan(blue(sunset.sun.color) + 60);
    expect(sunset.sun.intensity).toBeLessThan(2.7);
    expect(sunset.dusk).toBeGreaterThan(0.4);
    expect(sunset.night).toBe(0);
  });

  it('is night from 120 s on, also long after the end', () => {
    const night = stadiumDaylight(120_000);
    expect(night.night).toBe(1);
    expect(night.sun.intensity).toBeLessThan(0.8);
    expect(blue(night.sun.color)).toBeGreaterThan(red(night.sun.color));
    expect(stadiumDaylight(400_000)).toEqual(night);
  });
});

describe('torchLight', () => {
  it('lights the torches one after another from 120 s, each over half a second', () => {
    expect(torchLight(119_900, 0)).toBe(0);
    expect(torchLight(120_500, 0)).toBe(1);
    expect(torchLight(120_250, 0)).toBeCloseTo(0.5, 5);
    expect(torchLight(120_300, 3)).toBe(0);
    expect(torchLight(null, 0)).toBe(0);
    expect(torchLight(900_000, 7)).toBe(1);
  });
});
