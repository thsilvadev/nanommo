/**
 * The tournament's clock of light: noon for the first 90 s of a battle, the sun sets until 120 s, then it is night
 * and the torches round the ring light up one after another. Driven by battle time, so every spectator sees the
 * same sky at the same moment of the fight. Pure (no three.js).
 */

const DUSK_FROM_MS = 90_000, NIGHT_AT_MS = 120_000;
/** Torch `i` starts to burn this long after nightfall and needs IGNITE_MS to reach full flame. */
const TORCH_STAGGER_MS = 150, IGNITE_MS = 500;

interface Key { sun: [string, number]; hemi: [string, string, number]; sky: [string, string, string]; background: string }
/** Noon is the stadium as it was built (`TournamentStadium`): bright, high sun over the left shoulder. */
const NOON: Key = { sun: ['#fff3dc', 2.7], hemi: ['#e4f1ff', '#8a9a5c', 1.5], sky: ['#0f63d8', '#3f9cf0', '#a8d8f4'], background: '#a8d8f4' };
const SUNSET: Key = { sun: ['#ff8c42', 1.7], hemi: ['#f2b089', '#6a5040', 0.95], sky: ['#26358a', '#d9694a', '#ffb070'], background: '#ffb070' };
/** Moonlight: dim and blue, enough to read the fighters; the torches do the rest. */
const NIGHT: Key = { sun: ['#8fa6ff', 0.55], hemi: ['#34406e', '#1b2030', 0.5], sky: ['#040918', '#0d1838', '#26345a'], background: '#26345a' };

export interface StadiumDaylight {
  /** 0 at noon … 1 at nightfall. */
  dusk: number;
  /** 0 until nightfall, then 1. */
  night: number;
  sun: { color: string; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  sky: { zenith: string; mid: string; horizon: string };
  background: string;
}

function mixHex(a: string, b: string, t: number): string {
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16);
  const channel = (shift: number) => Math.round(((ca >> shift) & 255) + ((((cb >> shift) & 255) - ((ca >> shift) & 255)) * t));
  return '#' + [16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('');
}
const mix = (a: number, b: number, t: number) => Math.round((a + (b - a) * t) * 1000) / 1000;

function between(a: Key, b: Key, t: number): Omit<StadiumDaylight, 'dusk' | 'night'> {
  if (t <= 0) return between(a, a, 1);
  return {
    sun: { color: t >= 1 ? b.sun[0] : mixHex(a.sun[0], b.sun[0], t), intensity: mix(a.sun[1], b.sun[1], t) },
    hemi: { sky: mixHex(a.hemi[0], b.hemi[0], t), ground: mixHex(a.hemi[1], b.hemi[1], t), intensity: mix(a.hemi[2], b.hemi[2], t) },
    sky: { zenith: mixHex(a.sky[0], b.sky[0], t), mid: mixHex(a.sky[1], b.sky[1], t), horizon: mixHex(a.sky[2], b.sky[2], t) },
    background: mixHex(a.background, b.background, t),
  };
}

/** The light at `elapsedMs` of battle (null: no battle clock, noon). */
export function stadiumDaylight(elapsedMs: number | null): StadiumDaylight {
  const t = elapsedMs === null || !Number.isFinite(elapsedMs) ? 0 : elapsedMs;
  const dusk = Math.max(0, Math.min(1, (t - DUSK_FROM_MS) / (NIGHT_AT_MS - DUSK_FROM_MS)));
  // Smooth: slow at both ends, the sunset colours peak half way.
  const ease = dusk * dusk * (3 - 2 * dusk);
  const light = ease <= 0.5 ? between(NOON, SUNSET, ease * 2) : between(SUNSET, NIGHT, ease * 2 - 1);
  return { dusk, night: dusk >= 1 ? 1 : 0, ...light };
}

/** How lit torch `index` is (0..1) at `elapsedMs` of battle. */
export function torchLight(elapsedMs: number | null, index: number): number {
  if (elapsedMs === null || !Number.isFinite(elapsedMs)) return 0;
  return Math.max(0, Math.min(1, (elapsedMs - NIGHT_AT_MS - index * TORCH_STAGGER_MS) / IGNITE_MS));
}
