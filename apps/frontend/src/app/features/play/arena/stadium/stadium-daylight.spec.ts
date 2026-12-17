import { stadiumDaylight, torchLight } from './stadium-daylight';
import { TORCH_SPOTS } from './stadium-layout';

const red = (hex: string) => parseInt(hex.slice(1, 3), 16), blue = (hex: string) => parseInt(hex.slice(5, 7), 16);

describe('stadiumDaylight', () => {
  it('is noon for the first 90 s (and with no clock)', () => {
    const noon = stadiumDaylight(0);
    expect(noon.sun).toEqual({ color: '#fff3dc', intensity: 2.7 });
    expect(noon.hemi).toEqual({ sky: '#e4f1ff', ground: '#8a9a5c', intensity: 1.5 });
    expect(noon.sky).toEqual({ zenith: '#0f63d8', mid: '#3f9cf0', horizon: '#a8d8f4' });
    expect(noon.background).toBe('#a8d8f4');
    expect([noon.dusk, noon.night]).toEqual([0, 0]);
    expect(noon.moon).toEqual({ visible: 0, intensity: 0 });
    expect(stadiumDaylight(89_999)).toEqual(noon);
    expect(stadiumDaylight(null)).toEqual(noon);
  });

  it('sets the sun from 90 s to 150 s: warm light, dimmer half way', () => {
    const sunset = stadiumDaylight(120_000);
    expect(red(sunset.sun.color)).toBeGreaterThan(blue(sunset.sun.color) + 60);
    expect(sunset.sun.intensity).toBeLessThan(2.7);
    expect(sunset.dusk).toBeCloseTo(0.5, 5);
    expect(sunset.night).toBe(0);
    expect(stadiumDaylight(150_000).dusk).toBe(1);
  });

  it('is a moonlit night from 150 s to 210 s: cold light from the moon, the moon in full', () => {
    const night = stadiumDaylight(150_000);
    expect(night.night).toBe(1);
    expect(stadiumDaylight(209_999).night).toBe(1);
    expect(night.sun.color).toBe('#9fb4ff');
    expect(night.sun.intensity).toBeGreaterThan(0.55 * 2);
    expect(blue(night.sun.color)).toBeGreaterThan(red(night.sun.color));
    expect(stadiumDaylight(180_000).moon).toEqual({ visible: 1, intensity: 1 });
  });

  it('dawns from 210 s to 240 s and is noon again in sudden death', () => {
    const noon = stadiumDaylight(0), night = stadiumDaylight(180_000), dawn = stadiumDaylight(225_000);
    expect(dawn.sun.intensity).toBeGreaterThan(night.sun.intensity);
    expect(dawn.sun.intensity).toBeLessThan(noon.sun.intensity);
    expect(dawn.night).toBe(0);
    expect(dawn.sky).not.toEqual(stadiumDaylight(120_000).sky);
    for (const at of [240_000, 300_000]) {
      expect(stadiumDaylight(at).sun).toEqual(noon.sun);
      expect(stadiumDaylight(at).moon.visible).toBe(0);
    }
  });

  it('raises the moon during the sunset', () => {
    const early = stadiumDaylight(100_000).moon.visible, late = stadiumDaylight(140_000).moon.visible;
    expect(late).toBeGreaterThan(early);
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThan(1);
  });
});

describe('torchLight', () => {
  it('lights the torches one after another from 145 s (5 s before nightfall), each over half a second', () => {
    expect(torchLight(144_900, 0)).toBe(0);
    expect(torchLight(145_300, 0)).toBeGreaterThan(0);
    expect(torchLight(145_250, 0)).toBeCloseTo(0.5, 5);
    expect(torchLight(145_500, 0)).toBe(1);
    expect(torchLight(145_300, 3)).toBe(0);
    expect(torchLight(null, 0)).toBe(0);
    for (let i = 0; i < TORCH_SPOTS.length; i++) expect(torchLight(200_000, i)).toBe(1);
  });

  it('puts them out in reverse order between 225 s and 240 s', () => {
    const last = TORCH_SPOTS.length - 1;
    for (let i = 0; i <= last; i++) expect(torchLight(225_000, i)).toBe(1);
    const t = [...Array(TORCH_SPOTS.length).keys()].map((i) => torchLight(232_000, i));
    expect(t[last]).toBeLessThan(t[0]);
    for (const at of [240_000, 400_000]) for (let i = 0; i <= last; i++) expect(torchLight(at, i)).toBe(0);
  });
});
