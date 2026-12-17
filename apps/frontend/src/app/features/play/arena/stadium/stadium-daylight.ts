/**
 * The tournament's clock of light: noon for the first 90 s of a battle, the sun sets until 150 s while the moon rises
 * behind the gate, then it is a moonlit night; the torches round the ring light up one after another from 145 s; from 210 s
 * the day dawns, the torches go out in reverse order and the moon fades, and sudden death (240 s on) is fought at
 * noon. Driven by battle time, so every spectator sees the same sky at the same moment of the fight. Pure (no three.js).
 */
import { TORCH_SPOTS } from './stadium-layout';

const DUSK_FROM_MS = 90_000, NIGHT_AT_MS = 150_000, DAWN_FROM_MS = 210_000, DAY_AT_MS = 240_000;
/** The first torch is lit 5 s before nightfall (145 s), while the sunset's last light fades. */
const TORCHES_FROM_MS = NIGHT_AT_MS - 5_000;
/** Torch `i` starts to burn this long after the first and needs IGNITE_MS to reach full flame. */
const TORCH_STAGGER_MS = 150, IGNITE_MS = 500;
/** At dawn the torches go out in reverse order: the last lit first, one every OUT_STAGGER_MS, each over OUT_MS. */
const OUT_FROM_MS = 225_000, OUT_STAGGER_MS = 1_200, OUT_MS = 1_000;

interface Key { sun: [string, number]; hemi: [string, string, number]; sky: [string, string, string]; background: string }
/** Noon is the stadium as it was built (`TournamentStadium`): bright, high sun over the left shoulder. */
const NOON: Key = { sun: ['#fff3dc', 2.7], hemi: ['#e4f1ff', '#8a9a5c', 1.5], sky: ['#0f63d8', '#3f9cf0', '#a8d8f4'], background: '#a8d8f4' };
const SUNSET: Key = { sun: ['#ff8c42', 1.7], hemi: ['#f2b089', '#6a5040', 0.95], sky: ['#26358a', '#d9694a', '#ffb070'], background: '#ffb070' };
/** Moonlight: cold and blue from the moon behind the gate, strong enough to read the fighters; the torches warm the rim. */
const NIGHT: Key = { sun: ['#9fb4ff', 1.2], hemi: ['#5a68a4', '#262c40', 0.6], sky: ['#040918', '#0d1838', '#26345a'], background: '#26345a' };
/** Dawn: cool pinks and pale gold, softer than the sunset's oranges. */
const DAWN: Key = { sun: ['#ffd9b8', 2.5], hemi: ['#d8c4e4', '#6a6a5a', 1.1], sky: ['#3d5aa8', '#d99ab4', '#ffdcae'], background: '#ffdcae' };

export interface StadiumDaylight {
  /** How far from noon towards night: 0 at noon … 1 at nightfall, back to 0 as the day dawns. */
  dusk: number;
  /** 1 from nightfall (150 s) until dawn (210 s), else 0. */
  night: number;
  /** The directional light: the sun by day, the moonlight by night. */
  sun: { color: string; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  sky: { zenith: string; mid: string; horizon: string };
  background: string;
  /**
   * `visible`: how bright the moon's disc is in the sky (0..1); `intensity`: how much the directional light comes
   * from the moon rather than the sun (0..1, eased).
   */
  moon: { visible: number; intensity: number };
}

function mixHex(a: string, b: string, t: number): string {
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16);
  const channel = (shift: number) => Math.round(((ca >> shift) & 255) + ((((cb >> shift) & 255) - ((ca >> shift) & 255)) * t));
  return '#' + [16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('');
}
const mix = (a: number, b: number, t: number) => Math.round((a + (b - a) * t) * 1000) / 1000;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => v * v * (3 - 2 * v);
/** The light turns towards the moon smoothly: the shadows are drawn again on every frame. */
const eased = (v: number) => Math.round(smooth(clamp01(v)) * 1000) / 1000;

function between(a: Key, b: Key, t: number): Omit<StadiumDaylight, 'dusk' | 'night' | 'moon'> {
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
  if (t >= DAWN_FROM_MS) {
    const dawn = clamp01((t - DAWN_FROM_MS) / (DAY_AT_MS - DAWN_FROM_MS));
    // Smooth: slow at both ends, the dawn colours peak half way (225 s).
    const ease = smooth(dawn);
    const light = ease <= 0.5 ? between(NIGHT, DAWN, ease * 2) : between(DAWN, NOON, ease * 2 - 1);
    return { dusk: 1 - dawn, night: 0, ...light, moon: { visible: Math.round(smooth(clamp01(1 - dawn / 0.6)) * 1000) / 1000, intensity: eased(1 - ease * 2) } };
  }
  const dusk = clamp01((t - DUSK_FROM_MS) / (NIGHT_AT_MS - DUSK_FROM_MS));
  const ease = smooth(dusk);
  const light = ease <= 0.5 ? between(NOON, SUNSET, ease * 2) : between(SUNSET, NIGHT, ease * 2 - 1);
  // The moon rises in the second half of the sunset and the light turns to it as the sun's colours fade.
  return { dusk, night: dusk >= 1 ? 1 : 0, ...light, moon: { visible: Math.round(smooth(clamp01((dusk - 0.3) / 0.7)) * 1000) / 1000, intensity: eased(ease * 2 - 1) } };
}

/** How lit torch `index` is (0..1) at `elapsedMs` of battle. */
export function torchLight(elapsedMs: number | null, index: number): number {
  if (elapsedMs === null || !Number.isFinite(elapsedMs)) return 0;
  const on = clamp01((elapsedMs - TORCHES_FROM_MS - index * TORCH_STAGGER_MS) / IGNITE_MS);
  const off = clamp01((elapsedMs - OUT_FROM_MS - (TORCH_SPOTS.length - 1 - index) * OUT_STAGGER_MS) / OUT_MS);
  return Math.min(on, 1 - off);
}
