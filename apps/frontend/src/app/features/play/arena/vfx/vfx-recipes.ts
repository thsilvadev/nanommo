/**
 * What every skill, battle item, status and basic attack looks like in the arena: data only.
 * The guide is VISUAL_EFFECTS.md (repo root); scripts/validate-visual-effects.js fails the
 * frontend build when a catalogue entry has no recipe here. No three.js, no Angular, no imports:
 * the validator reads this file on its own.
 *
 * Three beats: cast (at the caster, while casting) → travel (caster to target) → impact (at the
 * target, on the event). What stays afterwards is a status aura.
 */

/** Colour = element of the skill. The last ones are for what is not elemental. */
export type VfxColor = 'fire' | 'holy' | 'water' | 'earth' | 'wind' | 'shadow' | 'steel'
  | 'poison' | 'nature' | 'hp' | 'sp' | 'blood' | 'web' | 'smoke' | 'crit' | 'rage' | 'moon' | 'bomb' | 'soul';
/** [light, main, dark] */
export const VFX_PALETTE: Record<VfxColor, readonly [string, string, string]> = {
  fire: ['#ffe27a', '#ff8a1f', '#c9320c'], holy: ['#fffbe0', '#ffd84d', '#d9920f'], water: ['#f0fcff', '#7fd6ff', '#2f7fd0'],
  earth: ['#e8cf9a', '#b98a45', '#6b4a22'], wind: ['#f2fff8', '#8ff0c4', '#37a884'], shadow: ['#e3b8ff', '#9a4be0', '#4a1a80'],
  steel: ['#ffffff', '#dfe8f2', '#8e9bab'], poison: ['#d6ff8a', '#6fd13a', '#2d7a1c'], nature: ['#e4ffb0', '#5fc94f', '#2b7a34'],
  hp: ['#ffd0d0', '#ff4d5a', '#b3162c'], sp: ['#d3ecff', '#4da3ff', '#1c55c9'], blood: ['#e0303a', '#a80f1c', '#5c0610'],
  web: ['#ffffff', '#e9e6da', '#b8b3a0'], smoke: ['#e6e2da', '#b3ada3', '#7a746b'], crit: ['#fffbd0', '#ffe23d', '#f0a010'],
  soul: ['#d8ffc4', '#5cf07a', '#0f7a3c'], rage: ['#ffffff', '#ffffff', '#d8d8d8'], moon: ['#ffffff', '#c9d4ff', '#7f8fe0'],
  /** The tournament's bombs: [red light, red, the dark iron of the ball]. */
  bomb: ['#ffd0c4', '#ff2a1a', '#4a4250'],
};

/** 32 px tiles of the atlas (vfx-atlas.ts draws them). */
export const VFX_TILES = [
  'glow', 'spark', 'ember', 'flame', 'drop', 'bubble', 'puff', 'shard',
  'leaf', 'ring', 'slash', 'beam', 'rock', 'bolt', 'bottle', 'hand',
  'pouch', 'spear', 'dagger', 'stinger', 'web', 'plate', 'rune', 'fairy',
  'claw', 'disarm', 'silence', 'shield', 'mud', 'cell', 'star', 'crack',
  'shell', 'root', 'wisp', 'bomb', 'vine', 'mark',
  'anger',
] as const;
export type VfxTile = typeof VFX_TILES[number];
export type VfxSocket = 'hand' | 'body' | 'head' | 'feet';

interface Common {
  color?: VfxColor;
  /** How long it plays (impacts; a cast piece lasts the cast). Default per kind. */
  ms?: number;
  /** Starts this long after its beat. */
  delay?: number;
  at?: VfxSocket;
}
export type VfxPiece = Common & (
  /** Particles thrown outwards (`rise`: upwards bias in metres). */
  | { kind: 'burst'; tile: VfxTile; n: number; size: number; spread: number; rise?: number }
  /** One flash of light. */
  | { kind: 'flash'; size: number }
  /** A ring that opens (or closes: from > to). `flat`: on the ground. */
  | { kind: 'ring'; from: number; to: number; flat?: boolean; repeat?: number }
  /** Weapon cuts across the body; `angles` in degrees, one per cut. */
  | { kind: 'slash'; size: number; angles: readonly number[]; tile?: 'slash' | 'claw' }
  /** A full turn of the blade around the caster. */
  | { kind: 'sweep'; radius: number }
  /** What a blade held out leaves in the air behind it while its owner turns (`spinMs` of the recipe), out to `radius` metres, and the wind that opens on the ground at each blow (every `everyMs`). */
  | { kind: 'whirl'; radius: number; everyMs: number }
  /** A column of light from the sky. */
  | { kind: 'beam'; width: number }
  /** Particles going up around the body (looping when it lasts). */
  | { kind: 'rise'; tile: VfxTile; n: number; size: number; perStack?: boolean }
  /** Particles falling from the body (looping). */
  | { kind: 'drip'; tile: VfxTile; n: number; size: number; perStack?: boolean }
  /** Two-coloured (`color2`) spiral climbing the body. */
  | { kind: 'spiral'; tile: VfxTile; n: number; size: number; color2?: VfxColor }
  /** Things turning around the body. */
  | { kind: 'orbit'; tile: VfxTile; n: number; size: number; perStack?: boolean; height?: 'body' | 'head' }
  /** A see-through shell around the body (`grow`: it rises from the feet first). */
  | { kind: 'shell'; grow?: boolean; alpha?: number }
  /** Light gathering in the hand, growing as the cast goes on. */
  | { kind: 'gather'; tile: VfxTile; size: number }
  /** Something held (or a single picture shown) at a socket. */
  | { kind: 'sprite'; tile: VfxTile; size: number; spin?: boolean }
  /** An icon beside the head, OSRS style. */
  | { kind: 'icon'; tile: VfxTile }
  /** On the ground under the feet; dust follows when the body moves. */
  | { kind: 'ground'; tile: VfxTile; n: number; size: number }
  /** Threads stuck to the body, one per stack. */
  | { kind: 'threads' }
  /** A jagged line from the caster to the target. */
  | { kind: 'bolt'; tile?: 'bolt' | 'web' }
  /** Wind (or runes) streaking at the arms. */
  | { kind: 'streaks'; tile: VfxTile; n: number; size: number }
  /** A standing fire on its cell (`size`: metres tall): it grows, burns and dies down in place. */
  | { kind: 'blaze'; size: number }
  /** A cell under a snowstorm: a cloud, frost on the ground, flakes driven by the wind, and ice breaking out of it every `everyMs`. */
  | { kind: 'flurry'; everyMs: number }
  /** A bomb sitting on the ground, its red light blinking faster and faster until it blows (bombBlink). */
  | { kind: 'bomb'; size: number }
);

export interface VfxTravel {
  tile: VfxTile | 'arrow'; color?: VfxColor; size: number;
  /** `lob`: thrown high from the stands (the start is up in the seats). `glide`: a flight's step from one cell to the next, level and even. */
  path: 'straight' | 'arc' | 'zigzag' | 'meteor' | 'lob' | 'glide';
  /** Flight time (default VFX_TRAVEL_MS). */
  ms?: number;
  trail?: VfxTile;
  /** Turns while flying instead of pointing ahead. */
  spin?: boolean;
  /** Several in sequence; the last one lands on the hit. */
  n?: number;
  /** Rings of air around it. */
  rings?: boolean;
  /** Goes back to the caster after reaching the target. */
  returns?: boolean;
  /** It is the shield of its caster, whose hand is empty until it is back. */
  held?: true;
}

export interface VfxRecipe {
  color: VfxColor;
  cast?: readonly VfxPiece[];
  travel?: VfxTravel;
  /** What crosses the grid at the server's pace (`projectile_start` … `projectile_end`): over each cell on its own tick. No `travel` then, and `splash` on whoever it hits. */
  flight?: VfxTravel;
  impact?: readonly VfxPiece[];
  /** At the caster, when the skill resolves. */
  self?: readonly VfxPiece[];
  /**
   * The cells the engine hits (same centre and radius as the catalogue: the validator compares them):
   * lit during the last second of the cast, then `pieces` on each cell. `fall`: what comes down on each of them, landing on the hit.
   */
  area?: { center: 'caster' | 'target'; radius: number; pieces: readonly VfxPiece[]; fall?: VfxTravel };
  /** A held skill (channel) whose caster turns on its feet, weapon held out: one turn in this long, each ending on a blow (the catalogue's `intervalTicks`). */
  spinMs?: number;
  /** A charge: on each cell its caster runs over, as it passes. */
  run?: readonly VfxPiece[];
  /** What it leaves lying on the ground (`ground_start` … `ground_end`): on each of those cells, looping for as long as it lasts. */
  ground?: readonly VfxPiece[];
  /** On each extra foe an area skill hits, and on whoever meets what it left on the ground (default: the impact). */
  splash?: readonly VfxPiece[];
  /** Passives and links: at whoever received the status this skill applied, or takes damage through it (Guardian Link). An active skill that heals on a kill: at whoever is healed. */
  proc?: readonly VfxPiece[];
  /** Why there is nothing to see (required when the recipe shows nothing). */
  none?: string;
  /** Why a ranged skill has nothing flying. */
  noTravel?: string;
}

export interface StatusVfx {
  color: VfxColor;
  /** Who yields when more than two looping auras are on one body: control stays first, buffs go first. `free`: never counts. */
  group: 'control' | 'dot' | 'buff' | 'free';
  aura?: readonly VfxPiece[];
  /** The aura takes the colour of the element the status carries (Elemental Infusion). */
  inElement?: true;
  /** When it deals its periodic damage. */
  tick?: readonly VfxPiece[];
  /** When it ends on its own or is used up. */
  end?: readonly VfxPiece[];
  /** Drawn by the actor view instead of as particles. */
  body?: 'stun' | 'ice' | 'block' | 'pulse' | 'veil' | 'souls' | 'servant';
}

export const VFX_TRAVEL_MS = 450;
export const VFX_METEOR_MS = 600;
export const VFX_IMPACT_MS = 450;
export const VFX_WARN_MS = 1000;
export const VFX_AREA_MS = 800;

// ---- basic attacks -----------------------------------------------------------

const CUT: VfxPiece = { kind: 'slash', size: 1.5, angles: [-35], ms: 220 };
const HIT: VfxPiece = { kind: 'burst', tile: 'spark', n: 5, size: 0.28, spread: 0.7, ms: 280 };

/** `melee` and `bow` are the defaults; species that hit from afar have their own (checked by the validator). */
export const BASIC_ATTACK_VFX: Record<string, VfxRecipe> = {
  melee: { color: 'steel', impact: [CUT, HIT] },
  bow: { color: 'steel', travel: { tile: 'arrow', size: 1, path: 'arc', ms: 250 }, impact: [HIT] },
  mon_kwaiouaranger: { color: 'steel', travel: { tile: 'arrow', size: 1, path: 'arc', ms: 250 }, impact: [HIT] },
  mon_duneraider: { color: 'steel', travel: { tile: 'dagger', size: 0.75, path: 'straight', spin: true }, impact: [HIT] },
  mon_giantmosquito: { color: 'blood', travel: { tile: 'stinger', size: 0.6, path: 'straight', ms: 350 }, impact: [{ kind: 'burst', tile: 'drop', n: 4, size: 0.2, spread: 0.5, ms: 300 }] },
  mon_moonleafarcanist: { color: 'moon', travel: { tile: 'wisp', size: 0.65, path: 'straight', trail: 'spark' }, impact: [{ kind: 'flash', size: 1.4, ms: 250 }, { kind: 'burst', tile: 'spark', n: 7, size: 0.25, spread: 0.8, ms: 350 }] },
};

// ---- skills --------------------------------------------------------------------

export const SKILL_VFX: Record<string, VfxRecipe> = {
  // Sword
  swordsmanship: { color: 'blood', proc: [{ kind: 'slash', size: 1.5, angles: [40], ms: 260 }, { kind: 'burst', tile: 'drop', n: 7, size: 0.2, spread: 0.8, rise: 0.4 }] },
  power_strike: {
    color: 'steel', cast: [{ kind: 'gather', tile: 'spark', size: 0.9 }],
    impact: [{ kind: 'slash', size: 3, angles: [-90], ms: 320 }, { kind: 'flash', size: 2, ms: 180 }, { kind: 'burst', tile: 'spark', n: 12, size: 0.35, spread: 1.3 }],
    proc: [{ kind: 'burst', tile: 'drop', n: 7, size: 0.22, spread: 0.9, rise: 0.4, color: 'blood' }],
  },
  // Riposte: the blade goes up. The parry and the blow given back: PARRY_VFX, RIPOSTE_VFX.
  riposte: {
    color: 'steel',
    impact: [{ kind: 'slash', size: 1.8, angles: [90], ms: 320 }, { kind: 'ring', from: 1.6, to: 0.4, ms: 380 }, { kind: 'flash', size: 1.4, ms: 220, at: 'hand' }],
  },
  // Rupture: every wound opens at once.
  rupture: {
    color: 'blood', cast: [{ kind: 'gather', tile: 'drop', size: 0.8 }],
    impact: [{ kind: 'slash', size: 2.4, angles: [-50, 10, 60], ms: 320 }, { kind: 'flash', size: 1.8, ms: 200 }, { kind: 'burst', tile: 'drop', n: 18, size: 0.34, spread: 1.6, rise: 0.7, ms: 550 }, { kind: 'burst', tile: 'drop', n: 8, size: 0.26, spread: 1, rise: -0.3, delay: 90, ms: 450 }],
  },
  // Sunder: the guard breaks like a plate.
  sunder: {
    color: 'steel', cast: [{ kind: 'gather', tile: 'spark', size: 0.8 }],
    impact: [{ kind: 'sprite', tile: 'shield', size: 1.3, ms: 240 }, { kind: 'slash', size: 2, angles: [-70], ms: 260 }, { kind: 'burst', tile: 'plate', n: 9, size: 0.36, spread: 1.4, rise: 0.5, delay: 120, ms: 550 }, { kind: 'burst', tile: 'puff', n: 5, size: 0.4, spread: 0.8, at: 'feet', color: 'smoke', delay: 120 }],
  },
  // Execute: one blow from above with everything in it. Wasted, only its cut shows (vfx-projection).
  execute: {
    color: 'blood', cast: [{ kind: 'gather', tile: 'ember', size: 1.2 }, { kind: 'ground', tile: 'puff', n: 5, size: 0.55, color: 'shadow' }, { kind: 'ring', from: 1.5, to: 0.3, repeat: 3, at: 'hand' }],
    impact: [{ kind: 'slash', size: 3.8, angles: [-90], ms: 380 }, { kind: 'flash', size: 3, ms: 220 }, { kind: 'burst', tile: 'spark', n: 14, size: 0.4, spread: 1.7, color: 'crit' }, { kind: 'burst', tile: 'drop', n: 12, size: 0.3, spread: 1.4, rise: 0.6 }, { kind: 'ring', from: 0.4, to: 3, flat: true, at: 'feet', ms: 450, color: 'smoke' }],
  },
  // Rally: on each of the party as a foe falls.
  rally: { color: 'holy', proc: [{ kind: 'ring', from: 0.4, to: 2, flat: true, at: 'feet', ms: 420 }, { kind: 'rise', tile: 'spark', n: 10, size: 0.3, ms: 650 }, { kind: 'flash', size: 1.6, ms: 220 }] },
  // Greatsword
  brutality: { color: 'steel', none: 'attribute bonus only, nothing happens in battle' },
  heavy_swing: {
    color: 'steel', cast: [{ kind: 'gather', tile: 'spark', size: 0.8 }, { kind: 'ground', tile: 'puff', n: 4, size: 0.5, color: 'earth' }],
    self: [{ kind: 'sweep', radius: 2.9, ms: 420 }],
    impact: [{ kind: 'slash', size: 2.2, angles: [0], ms: 260 }, { kind: 'burst', tile: 'puff', n: 6, size: 0.5, spread: 0.9, color: 'earth', at: 'feet' }, HIT],
  },
  // Whirlwind: three slow turns, the blade at full speed as each of them ends (the blow).
  whirlwind: {
    color: 'steel', spinMs: 2000,
    cast: [{ kind: 'whirl', radius: 3.1, everyMs: 2000 }],
    self: [{ kind: 'ring', from: 2.6, to: 0.6, flat: true, at: 'feet', ms: 400 }, { kind: 'burst', tile: 'puff', n: 8, size: 0.5, spread: 1.3, at: 'feet', ms: 550, color: 'smoke' }],
    splash: [{ kind: 'slash', size: 2.4, angles: [0], ms: 280 }, { kind: 'flash', size: 1.6, ms: 180 }, { kind: 'burst', tile: 'spark', n: 9, size: 0.32, spread: 1.3 }, { kind: 'burst', tile: 'puff', n: 5, size: 0.45, spread: 0.9, color: 'earth', at: 'feet' }],
  },
  // Earthbreaker: the ground gives way on every cell it reaches.
  earthbreaker: {
    color: 'earth', cast: [{ kind: 'gather', tile: 'spark', size: 0.9, color: 'crit' }, { kind: 'ground', tile: 'rock', n: 5, size: 0.4 }],
    self: [{ kind: 'flash', size: 2.4, ms: 200, at: 'feet', color: 'crit' }, { kind: 'ring', from: 0.4, to: 3.6, flat: true, at: 'feet', ms: 480 }, { kind: 'burst', tile: 'puff', n: 10, size: 0.8, spread: 2, at: 'feet', ms: 650, color: 'smoke' }],
    area: { center: 'caster', radius: 1, pieces: [{ kind: 'burst', tile: 'rock', n: 6, size: 0.5, spread: 0.9, rise: 1.5, at: 'feet', ms: 650 }, { kind: 'burst', tile: 'puff', n: 3, size: 0.6, spread: 0.8, at: 'feet', ms: 600 }] },
    impact: [{ kind: 'slash', size: 2.4, angles: [-90], ms: 280, color: 'steel' }, { kind: 'flash', size: 1.5, ms: 180 }, HIT],
  },
  // Blood Rage: blood comes up around the body; the status keeps it boiling.
  blood_rage: {
    color: 'blood',
    impact: [{ kind: 'flash', size: 2.4, ms: 260 }, { kind: 'spiral', tile: 'drop', n: 12, size: 0.32, ms: 700 }, { kind: 'burst', tile: 'drop', n: 14, size: 0.3, spread: 1.4, rise: 0.8, ms: 600 }, { kind: 'ring', from: 0.3, to: 2.2, flat: true, at: 'feet', ms: 420 }],
  },
  // Last Stand: the blow that should have been the last one.
  last_stand: { color: 'crit', proc: [{ kind: 'flash', size: 3, ms: 260 }, { kind: 'ring', from: 0.4, to: 2.6, ms: 480 }, { kind: 'burst', tile: 'spark', n: 16, size: 0.42, spread: 1.7, rise: 0.4, ms: 550 }] },
  // Reaper: a scythe's cut; `proc` is the life of whoever it brought down, taken in.
  reaper: {
    color: 'shadow', cast: [{ kind: 'gather', tile: 'wisp', size: 1 }, { kind: 'rise', tile: 'puff', n: 5, size: 0.45 }],
    impact: [{ kind: 'slash', size: 3.4, angles: [-25], ms: 380 }, { kind: 'flash', size: 2.2, ms: 200 }, { kind: 'burst', tile: 'wisp', n: 7, size: 0.45, spread: 1.3, rise: 0.8, ms: 600 }, { kind: 'burst', tile: 'drop', n: 8, size: 0.26, spread: 1.1, color: 'blood' }],
    proc: [{ kind: 'gather', tile: 'drop', size: 0.28, at: 'body', ms: 360, delay: 330, color: 'blood' }, { kind: 'rise', tile: 'spark', n: 9, size: 0.3, ms: 650, delay: 400, color: 'hp' }, { kind: 'flash', size: 1.6, ms: 240, delay: 420, color: 'hp' }],
  },
  // Dagger
  double_strike: { color: 'steel', impact: [{ kind: 'slash', size: 1.7, angles: [-40], ms: 200 }, { kind: 'slash', size: 1.7, angles: [220], ms: 220, delay: 110 }, HIT] },
  blinkstrike: {
    color: 'shadow', cast: [{ kind: 'rise', tile: 'puff', n: 5, size: 0.45, color: 'shadow' }],
    self: [{ kind: 'burst', tile: 'puff', n: 6, size: 0.6, spread: 0.7, color: 'smoke' }],
    impact: [{ kind: 'slash', size: 2, angles: [-20, 25], ms: 260, color: 'steel' }, HIT], noTravel: 'the caster itself jumps to the target',
  },
  // Shadow Step: smoke closes over the body, and the body fades (the status draws it).
  shadow_step: {
    color: 'shadow',
    impact: [
      { kind: 'burst', tile: 'puff', n: 9, size: 0.55, spread: 0.8, ms: 550, color: 'smoke' }, { kind: 'burst', tile: 'puff', n: 7, size: 0.5, spread: 0.9, rise: -0.4, ms: 550 },
      { kind: 'ring', from: 1.5, to: 0.2, flat: true, at: 'feet', ms: 400 },
    ],
  },
  // Venom Blade: poison runs down the blade, then green drops climb the arm.
  venom_blade: {
    color: 'poison', cast: [{ kind: 'gather', tile: 'drop', size: 0.8 }],
    impact: [{ kind: 'spiral', tile: 'drop', n: 9, size: 0.24, ms: 600 }, { kind: 'slash', size: 1.4, angles: [-60], ms: 260, at: 'hand' }, { kind: 'flash', size: 1.3, ms: 220, at: 'hand' }],
  },
  // Steal: a quick hand at the pockets; the pouch only flies back when something was taken (the `steal` event).
  steal: { color: 'moon', impact: [{ kind: 'sprite', tile: 'hand', size: 0.7, spin: true, ms: 350 }, { kind: 'burst', tile: 'spark', n: 5, size: 0.22, spread: 0.6, ms: 300 }] },
  // Throatchaser: one cut across the throat.
  throatchaser: { color: 'shadow', impact: [{ kind: 'slash', size: 1.8, angles: [0], ms: 240, at: 'head' }, { kind: 'burst', tile: 'puff', n: 5, size: 0.35, spread: 0.6, ms: 350, at: 'head' }, HIT] },
  // Sand in the Eyes: a handful thrown at the face.
  sand_in_the_eyes: {
    color: 'earth', travel: { tile: 'puff', size: 0.5, path: 'arc', ms: 250, trail: 'spark' },
    impact: [{ kind: 'burst', tile: 'puff', n: 10, size: 0.4, spread: 0.8, ms: 450, at: 'head' }, { kind: 'burst', tile: 'spark', n: 8, size: 0.2, spread: 1, ms: 350, at: 'head' }],
  },
  // Bow
  fearless_focus: { color: 'holy', none: 'shown as a small white point on the arrow tip (a little stronger with distance)' },
  violent_shot: {
    color: 'wind', cast: [{ kind: 'gather', tile: 'spark', size: 0.8 }, { kind: 'ring', from: 1, to: 0.3, repeat: 2, at: 'hand' }],
    travel: { tile: 'arrow', size: 1.8, path: 'straight', ms: 300, rings: true },
    impact: [{ kind: 'ring', from: 0.3, to: 2.2, ms: 350 }, { kind: 'burst', tile: 'puff', n: 9, size: 0.5, spread: 1.3, color: 'smoke' }, { kind: 'flash', size: 1.8, ms: 160 }],
  },
  // Concentration: on each of the party (`proc`), and a ring over the cells where nobody stays hidden.
  concentration: {
    color: 'wind', cast: [{ kind: 'gather', tile: 'spark', size: 0.9 }, { kind: 'ring', from: 1.4, to: 0.3, repeat: 3 }],
    impact: [{ kind: 'ring', from: 0.4, to: 3.4, flat: true, at: 'feet', ms: 500 }],
    proc: [{ kind: 'ring', from: 1.6, to: 0.2, at: 'head', ms: 380 }, { kind: 'flash', size: 1.6, ms: 240 }, { kind: 'rise', tile: 'spark', n: 9, size: 0.28, ms: 650 }],
  },
  // Arrow Rain: arrows out of the sky on all nine cells.
  arrow_rain: {
    color: 'steel', cast: [{ kind: 'gather', tile: 'spark', size: 0.9 }, { kind: 'rise', tile: 'spark', n: 6, size: 0.18 }],
    self: [{ kind: 'ring', from: 0.3, to: 1.2, at: 'hand', ms: 260 }],
    impact: [{ kind: 'flash', size: 2, ms: 200 }, { kind: 'burst', tile: 'spark', n: 8, size: 0.3, spread: 1.1 }],
    area: {
      center: 'target', radius: 1, fall: { tile: 'arrow', size: 1.3, path: 'meteor', ms: VFX_METEOR_MS, n: 2, trail: 'spark' },
      pieces: [{ kind: 'burst', tile: 'puff', n: 4, size: 0.4, spread: 0.8, at: 'feet', ms: VFX_AREA_MS, color: 'smoke' }, { kind: 'burst', tile: 'spark', n: 4, size: 0.22, spread: 0.9, rise: 0.5, at: 'feet', ms: VFX_AREA_MS }],
    },
    splash: [{ kind: 'flash', size: 1.5, ms: 200 }, { kind: 'burst', tile: 'spark', n: 6, size: 0.26, spread: 0.9 }],
    noTravel: 'the arrows come down from the sky, on every cell of the area',
  },
  // Pinning Shot: an arrow at the feet; the roots are the status.
  pinning_shot: {
    color: 'nature', cast: [{ kind: 'gather', tile: 'leaf', size: 0.7 }],
    travel: { tile: 'arrow', size: 1.3, path: 'straight', ms: 300, trail: 'leaf' },
    impact: [{ kind: 'flash', size: 1.5, ms: 180 }, { kind: 'burst', tile: 'rock', n: 6, size: 0.24, spread: 0.9, rise: 0.8, at: 'feet', color: 'earth' }, { kind: 'burst', tile: 'leaf', n: 7, size: 0.28, spread: 1, rise: 0.4, at: 'feet' }],
  },
  hunters_mark: {
    color: 'blood',
    impact: [{ kind: 'ring', from: 2.4, to: 0.3, ms: 380 }, { kind: 'sprite', tile: 'mark', size: 1.5, at: 'body', ms: 500, color: 'rage' }, { kind: 'flash', size: 1.4, ms: 220, delay: 300 }],
    noTravel: 'the mark closes in on the target itself',
  },
  // Piercing Shot: the slow arrow (`flight`), and a hit on each foe it goes through.
  piercing_shot: {
    color: 'sp', cast: [{ kind: 'gather', tile: 'wisp', size: 1 }, { kind: 'orbit', tile: 'spark', n: 4, size: 0.24 }, { kind: 'ring', from: 1.3, to: 0.3, repeat: 3, at: 'hand' }],
    self: [{ kind: 'ring', from: 0.3, to: 1.6, at: 'hand', ms: 320 }, { kind: 'flash', size: 1.6, ms: 200, at: 'hand' }],
    flight: { tile: 'arrow', size: 1.4, path: 'glide', trail: 'wisp', rings: true },
    splash: [{ kind: 'flash', size: 2.2, ms: 220 }, { kind: 'ring', from: 0.3, to: 1.7, ms: 350 }, { kind: 'burst', tile: 'spark', n: 10, size: 0.32, spread: 1.3 }],
  },
  // Staff
  fire_ball: {
    color: 'fire', cast: [{ kind: 'gather', tile: 'flame', size: 1 }],
    travel: { tile: 'wisp', size: 1.1, path: 'straight', trail: 'flame' },
    impact: [{ kind: 'flash', size: 2.4, ms: 220 }, { kind: 'burst', tile: 'flame', n: 14, size: 0.85, spread: 1.1, rise: 0.7 }, { kind: 'ring', from: 0.4, to: 1.8 }, { kind: 'burst', tile: 'ember', n: 9, size: 0.2, spread: 1.8, rise: 0.8 }],
  },
  fire_blast: {
    color: 'fire', cast: [{ kind: 'gather', tile: 'flame', size: 1.5 }, { kind: 'ring', from: 0.5, to: 1.3, flat: true, repeat: 5, at: 'feet' }, { kind: 'rise', tile: 'ember', n: 8, size: 0.18 }],
    travel: { tile: 'rock', size: 1.7, path: 'meteor', ms: VFX_METEOR_MS, trail: 'flame', spin: true },
    impact: [{ kind: 'flash', size: 4.5, ms: 260 }, { kind: 'burst', tile: 'flame', n: 18, size: 1.3, spread: 1.6, rise: 1.4, ms: 650 }, { kind: 'burst', tile: 'rock', n: 6, size: 0.3, spread: 1.8, rise: 1.4, ms: 600, color: 'earth' }],
    area: { center: 'target', radius: 1, pieces: [{ kind: 'burst', tile: 'flame', n: 5, size: 1.25, spread: 0.8, rise: 1.5, ms: VFX_AREA_MS, at: 'feet' }, { kind: 'burst', tile: 'ember', n: 3, size: 0.16, spread: 1, rise: 2.4, ms: VFX_AREA_MS, at: 'feet' }] },
    splash: [{ kind: 'flash', size: 2.2, ms: 220 }, { kind: 'burst', tile: 'flame', n: 8, size: 0.6, spread: 0.9, rise: 0.8 }],
  },
  ice_bolt: {
    color: 'water', cast: [{ kind: 'gather', tile: 'shard', size: 0.8 }],
    travel: { tile: 'shard', size: 1, path: 'straight', trail: 'spark' },
    impact: [{ kind: 'flash', size: 1.7, ms: 200 }, { kind: 'burst', tile: 'shard', n: 9, size: 0.34, spread: 1.1, rise: 0.4 }, { kind: 'burst', tile: 'puff', n: 4, size: 0.5, spread: 0.6, at: 'feet' }],
  },
  // Blink: light closes on the body where it stood (`self`) and opens where it now stands (`impact`).
  blink: {
    color: 'sp',
    self: [{ kind: 'ring', from: 1.5, to: 0.1, ms: 300 }, { kind: 'beam', width: 0.7, ms: 300 }, { kind: 'burst', tile: 'spark', n: 9, size: 0.3, spread: 0.9, rise: 0.9 }],
    impact: [{ kind: 'flash', size: 2, ms: 260 }, { kind: 'ring', from: 0.2, to: 1.7, flat: true, at: 'feet' }, { kind: 'burst', tile: 'spark', n: 9, size: 0.3, spread: 1.2, rise: 0.3 }],
  },
  // Fire Wall: three standing fires, one per cell, there until the wall ends.
  fire_wall: {
    color: 'fire', cast: [{ kind: 'gather', tile: 'flame', size: 1.1 }, { kind: 'rise', tile: 'ember', n: 6, size: 0.18 }],
    ground: [{ kind: 'blaze', size: 2.1 }],
    splash: [{ kind: 'flash', size: 2, ms: 220 }, { kind: 'burst', tile: 'flame', n: 10, size: 0.7, spread: 0.9, rise: 0.8 }, { kind: 'burst', tile: 'ember', n: 6, size: 0.18, spread: 1.4, rise: 0.6 }],
    noTravel: 'it rises from the ground in front of the caster',
  },
  // Frost Heart: the ice closes in and shuts on the body (the status draws the block).
  frost_heart: {
    color: 'water',
    impact: [{ kind: 'ring', from: 2.2, to: 0.4, ms: 260 }, { kind: 'flash', size: 2.6, ms: 260 }, { kind: 'burst', tile: 'shard', n: 10, size: 0.3, spread: 1.4, rise: 0.3 }],
  },
  // Blizzard: held for ten seconds. `cast` plays at the caster for as long as it holds; a blast a second, on the cells and on whoever stands there.
  blizzard: {
    color: 'water', cast: [{ kind: 'gather', tile: 'shard', size: 1.2 }, { kind: 'ring', from: 0.4, to: 1.2, flat: true, at: 'feet' }, { kind: 'orbit', tile: 'shard', n: 3, size: 0.26 }],
    impact: [{ kind: 'flash', size: 2.4, ms: 260 }, { kind: 'ring', from: 0.4, to: 3.4, flat: true, at: 'feet', ms: 500 }],
    ground: [{ kind: 'flurry', everyMs: 1000 }],
    splash: [{ kind: 'flash', size: 1.6, ms: 200 }, { kind: 'burst', tile: 'shard', n: 8, size: 0.34, spread: 1, rise: 0.6, ms: 400 }],
    noTravel: 'the storm breaks around the target',
  },
  // Rod
  light_of_heaven: {
    color: 'holy', cast: [{ kind: 'gather', tile: 'spark', size: 0.9 }, { kind: 'rise', tile: 'spark', n: 6, size: 0.22 }],
    impact: [{ kind: 'beam', width: 1.5, ms: 600 }, { kind: 'ring', from: 0.3, to: 1.4, flat: true, at: 'feet', ms: 500 }, { kind: 'rise', tile: 'spark', n: 10, size: 0.28, ms: 600 }],
    noTravel: 'the light comes down on the target',
  },
  wisp_flow: {
    color: 'holy', cast: [{ kind: 'gather', tile: 'wisp', size: 0.9 }, { kind: 'orbit', tile: 'spark', n: 3, size: 0.2 }],
    travel: { tile: 'wisp', size: 0.8, path: 'zigzag', trail: 'spark', ms: 550 },
    impact: [{ kind: 'flash', size: 2, ms: 260 }, { kind: 'burst', tile: 'spark', n: 12, size: 0.32, spread: 1.2 }],
  },
  dispel: {
    color: 'holy', cast: [{ kind: 'gather', tile: 'rune', size: 0.8 }, { kind: 'orbit', tile: 'spark', n: 4, size: 0.2 }],
    // What was on them is pulled out and thrown off.
    impact: [{ kind: 'ring', from: 1.5, to: 0.2, at: 'body', ms: 320 }, { kind: 'flash', size: 1.6, ms: 240, delay: 260 }, { kind: 'burst', tile: 'rune', n: 7, size: 0.32, spread: 1.4, rise: 0.8, ms: 600, delay: 260 }],
    noTravel: 'the seal breaks on the target itself',
  },
  saviors_martyr: {
    color: 'holy', cast: [{ kind: 'gather', tile: 'glow', size: 1.1 }, { kind: 'spiral', tile: 'spark', n: 10, size: 0.22, color2: 'hp' }, { kind: 'ring', from: 1.4, to: 0.4, flat: true, at: 'feet', repeat: 2 }],
    impact: [{ kind: 'beam', width: 1.7, ms: 700 }, { kind: 'ring', from: 0.4, to: 4.5, flat: true, at: 'feet', ms: 800 }, { kind: 'rise', tile: 'spark', n: 12, size: 0.28, ms: 700 }],
    splash: [{ kind: 'beam', width: 1, ms: 600 }, { kind: 'rise', tile: 'spark', n: 8, size: 0.26, ms: 650 }, { kind: 'flash', size: 1.3, ms: 260, color: 'hp' }],
  },
  life_blow: {
    color: 'holy', cast: [{ kind: 'gather', tile: 'glow', size: 1 }, { kind: 'orbit', tile: 'spark', n: 5, size: 0.22, height: 'head' }],
    impact: [{ kind: 'beam', width: 1.8, ms: 900 }, { kind: 'ring', from: 0.2, to: 1.8, flat: true, at: 'feet', ms: 600 }, { kind: 'spiral', tile: 'leaf', n: 14, size: 0.24, ms: 1000, color2: 'nature' }, { kind: 'flash', size: 2.4, ms: 320, delay: 300 }],
    noTravel: 'the breath of life comes down on the fallen',
  },
  // The dark goes out over the whole field, and what stays burns around the caster (the status).
  madness: {
    color: 'shadow', cast: [{ kind: 'gather', tile: 'glow', size: 0.9 }, { kind: 'ring', from: 1.6, to: 0.3, flat: true, at: 'feet', repeat: 2 }],
    impact: [{ kind: 'flash', size: 1.8, ms: 260 }, { kind: 'ring', from: 0.4, to: 5, flat: true, at: 'feet', ms: 800 }, { kind: 'burst', tile: 'flame', n: 9, size: 0.45, spread: 1, rise: 0.9, ms: 600 }, { kind: 'burst', tile: 'puff', n: 9, size: 0.6, spread: 1.3, rise: 0.4, ms: 700 }],
  },
  // The soul rises from the body that fell and goes to its keeper, whom it circles from then on (the status).
  necromastery: {
    color: 'soul', impact: [{ kind: 'flash', size: 1.3, ms: 260 }, { kind: 'rise', tile: 'wisp', n: 6, size: 0.4, ms: 800 }, { kind: 'burst', tile: 'flame', n: 6, size: 0.4, spread: 0.6, rise: 0.8, ms: 600 }],
    travel: { tile: 'wisp', size: 0.8, path: 'arc', ms: 500, returns: true },
  },
  // The souls gather in the hands and go into the ground; `splash` is where the servant comes up out of it.
  necromancer: {
    color: 'soul', cast: [{ kind: 'gather', tile: 'wisp', size: 0.9 }, { kind: 'orbit', tile: 'wisp', n: 2, size: 0.4 }, { kind: 'ring', from: 1.5, to: 0.3, flat: true, at: 'feet', repeat: 2 }],
    impact: [{ kind: 'flash', size: 1.4, ms: 260 }, { kind: 'ring', from: 0.3, to: 2.2, flat: true, at: 'feet', ms: 700 }],
    splash: [{ kind: 'ring', from: 1.6, to: 0.4, flat: true, at: 'feet', ms: 700 }, { kind: 'spiral', tile: 'wisp', n: 10, size: 0.4, ms: 1000 }, { kind: 'burst', tile: 'flame', n: 9, size: 0.5, spread: 0.9, rise: 1, ms: 800, at: 'feet' }, { kind: 'burst', tile: 'puff', n: 8, size: 0.6, spread: 1, rise: 0.4, ms: 700, at: 'feet', color: 'smoke' }],
  },
  // Shield
  shield_bash: { color: 'crit', proc: [{ kind: 'bolt' }, { kind: 'burst', tile: 'star', n: 5, size: 0.4, spread: 0.9, rise: 0.5, at: 'head' }, { kind: 'flash', size: 1.6, ms: 200 }] },
  war_cry: {
    color: 'holy', cast: [{ kind: 'flash', size: 1, at: 'body' }],
    impact: [{ kind: 'ring', from: 0.4, to: 2.4, flat: true, at: 'feet', ms: 500 }, { kind: 'ring', from: 0.3, to: 1.9, at: 'head', ms: 450 }, { kind: 'rise', tile: 'shield', n: 3, size: 0.45, ms: 600 }],
  },
  // Provoke: a roar behind the shield; whoever is caught by it sees red (the mark beside the head).
  provoke: {
    color: 'fire',
    impact: [{ kind: 'flash', size: 2.2, ms: 240 }, { kind: 'ring', from: 0.4, to: 3.4, flat: true, at: 'feet', ms: 460 }, { kind: 'ring', from: 0.4, to: 1.7, at: 'head', ms: 380 }, { kind: 'rise', tile: 'shield', n: 3, size: 0.5, ms: 600, color: 'crit' }],
    // Whoever it does nothing to (Whirlwind).
    splash: [{ kind: 'flash', size: 1.2, ms: 180 }, { kind: 'burst', tile: 'puff', n: 4, size: 0.4, spread: 0.6, at: 'head', ms: 400, color: 'smoke' }],
    area: { center: 'caster', radius: 1, pieces: [{ kind: 'burst', tile: 'anger', n: 2, size: 0.5, spread: 0.4, rise: 1.6, at: 'feet', ms: 700 }, { kind: 'burst', tile: 'puff', n: 2, size: 0.45, spread: 0.6, at: 'feet', ms: 500, color: 'smoke' }] },
  },
  // Guardian Link: a line of light from the guard to the ally; the same line, the other way, each time the guard takes its part (`proc`).
  guardian_link: {
    color: 'holy', noTravel: 'the line itself crosses (proc)', cast: [{ kind: 'gather', tile: 'shield', size: 0.7 }],
    impact: [{ kind: 'shell', grow: true, ms: 650 }, { kind: 'rise', tile: 'shield', n: 3, size: 0.4, ms: 650 }, { kind: 'ring', from: 0.3, to: 1.6, flat: true, at: 'feet', ms: 450 }],
    proc: [{ kind: 'bolt', ms: 320 }, { kind: 'burst', tile: 'shield', n: 3, size: 0.34, spread: 0.7, rise: 0.3, ms: 420 }, { kind: 'flash', size: 1.1, ms: 180 }],
  },
  // Bulwark: planted, the ground cracks under the feet and stone closes around them.
  bulwark: {
    color: 'earth',
    impact: [{ kind: 'ring', from: 2.4, to: 0.5, flat: true, at: 'feet', ms: 380 }, { kind: 'burst', tile: 'rock', n: 10, size: 0.45, spread: 1.2, rise: 0.9, at: 'feet', ms: 600 }, { kind: 'burst', tile: 'puff', n: 7, size: 0.6, spread: 1.2, at: 'feet', ms: 600, color: 'smoke' }, { kind: 'rise', tile: 'shield', n: 2, size: 0.6, ms: 650, color: 'steel' }],
  },
  // Shield Charge: dust on the way (`run`), then the whole weight of it.
  shield_charge: {
    color: 'steel',
    run: [{ kind: 'burst', tile: 'puff', n: 5, size: 0.65, spread: 0.7, rise: 0.3, at: 'feet', ms: 650, color: 'smoke' }],
    impact: [{ kind: 'flash', size: 2.4, ms: 200 }, { kind: 'ring', from: 0.4, to: 2.4, ms: 320 }, { kind: 'sprite', tile: 'shield', size: 1.3, at: 'body', ms: 260 }, { kind: 'burst', tile: 'star', n: 7, size: 0.4, spread: 1.4, rise: 0.4, color: 'crit' }, HIT],
  },
  // Shield Throw: out of the hand, off the target and back onto the arm.
  shield_throw: {
    color: 'steel', cast: [{ kind: 'gather', tile: 'spark', size: 0.8 }],
    travel: { tile: 'shield', size: 1, path: 'straight', ms: 400, spin: true, returns: true, held: true, trail: 'spark', color: 'crit' },
    impact: [{ kind: 'flash', size: 1.8, ms: 180 }, { kind: 'burst', tile: 'star', n: 5, size: 0.4, spread: 1.1, rise: 0.4, color: 'crit' }, HIT],
  },
  // Rune
  // Arcane Dynamo: the blow or the spell feeds the caster, a charge that climbs the body. It plays at every hit: short, and nothing on the foe.
  arcane_dynamo: {
    color: 'sp', self: [{ kind: 'ring', from: 1.3, to: 0.3, flat: true, at: 'feet', ms: 380 }, { kind: 'spiral', tile: 'spark', n: 8, size: 0.42, ms: 620 },
      { kind: 'rise', tile: 'rune', n: 3, size: 0.36, ms: 620 }, { kind: 'flash', size: 1.3, at: 'hand', ms: 260 }],
  },
  magic_barrier: {
    color: 'sp', noTravel: 'the barrier closes around whoever it is for', cast: [{ kind: 'gather', tile: 'rune', size: 0.7 }, { kind: 'orbit', tile: 'rune', n: 3, size: 0.35 }],
    impact: [{ kind: 'shell', grow: true, ms: 600 }, { kind: 'ring', from: 0.4, to: 1.5, flat: true, at: 'feet', ms: 450 }, { kind: 'rise', tile: 'rune', n: 5, size: 0.3, ms: 600 }],
  },
  // Null Rune: the rune drawn under the feet closes on the body, and whatever was on it is wiped away.
  null_rune: {
    color: 'moon', noTravel: 'the rune is drawn on whoever it is for', cast: [{ kind: 'gather', tile: 'rune', size: 0.8 }],
    impact: [{ kind: 'flash', size: 2, ms: 220 }, { kind: 'sprite', tile: 'rune', size: 1.7, at: 'body', ms: 420 }, { kind: 'ring', from: 2.4, to: 0.5, flat: true, at: 'feet', ms: 420 }, { kind: 'ring', from: 1.8, to: 0.4, ms: 380 }, { kind: 'burst', tile: 'puff', n: 7, size: 0.45, spread: 1.4, rise: 0.4, ms: 500, color: 'shadow' }],
  },
  // Mana Burn: a spark that sets the target's own SP alight, blue going up in smoke.
  mana_burn: {
    color: 'sp', cast: [{ kind: 'gather', tile: 'flame', size: 0.9 }, { kind: 'orbit', tile: 'rune', n: 2, size: 0.32 }],
    travel: { tile: 'rune', size: 0.9, path: 'straight', trail: 'flame', spin: true },
    impact: [{ kind: 'flash', size: 1.8, ms: 200 }, { kind: 'rise', tile: 'flame', n: 11, size: 0.55, ms: 750 }, { kind: 'burst', tile: 'bubble', n: 9, size: 0.3, spread: 1.2, rise: 0.6, ms: 500 }, { kind: 'burst', tile: 'puff', n: 5, size: 0.5, spread: 0.6, rise: 1.2, ms: 700, color: 'shadow' }],
  },
  // Elemental Infusion: light runs into the weapon; its colour stays there (status `infused`).
  elemental_infusion: {
    color: 'moon',
    impact: [{ kind: 'sprite', tile: 'star', size: 1.1, at: 'hand', ms: 380, spin: true }, { kind: 'flash', size: 1.3, at: 'hand', ms: 240 }, { kind: 'ring', from: 1.3, to: 0.2, at: 'hand', ms: 340 }, { kind: 'burst', tile: 'spark', n: 9, size: 0.3, spread: 0.9, at: 'hand', ms: 420 }],
  },
  // Overload: more power than the body should hold.
  overload: {
    color: 'crit',
    impact: [{ kind: 'flash', size: 2, ms: 200 }, { kind: 'ring', from: 0.3, to: 1.8, ms: 340 }, { kind: 'spiral', tile: 'spark', n: 14, size: 0.36, color2: 'sp', ms: 600 }, { kind: 'burst', tile: 'rune', n: 6, size: 0.36, spread: 1.1, rise: 0.5, ms: 480 }],
  },
  // Time Rune: hands of light turning back around the body.
  time_rune: {
    color: 'holy', noTravel: 'the rune opens on whoever it is for', cast: [{ kind: 'gather', tile: 'rune', size: 0.8 }],
    impact: [{ kind: 'sprite', tile: 'rune', size: 1.5, at: 'body', ms: 650, spin: true }, { kind: 'ring', from: 1.9, to: 1.5, ms: 650 }, { kind: 'ring', from: 1.9, to: 0.4, flat: true, repeat: 2, at: 'feet', ms: 650 }, { kind: 'orbit', tile: 'spark', n: 6, size: 0.4, ms: 650 }],
  },
  stored_essence: { color: 'sp', none: 'legacy skill, no longer obtainable' },

  // Monsters
  monster_skill_massive_damage: {
    color: 'blood', cast: [{ kind: 'sprite', tile: 'glow', size: 0.9, at: 'head' }, { kind: 'rise', tile: 'puff', n: 4, size: 0.35, color: 'blood' }],
    impact: [{ kind: 'slash', tile: 'claw', size: 2.6, angles: [-25], ms: 420 }, { kind: 'flash', size: 1.8, ms: 160 }, { kind: 'burst', tile: 'drop', n: 10, size: 0.24, spread: 1.2, rise: 0.4 }],
  },
  monster_skill_self_heal: {
    color: 'nature', cast: [{ kind: 'ring', from: 1.2, to: 0.4, flat: true, repeat: 3, at: 'feet' }, { kind: 'gather', tile: 'spark', size: 0.6 }],
    impact: [{ kind: 'spiral', tile: 'spark', n: 14, size: 0.28, ms: 600 }, { kind: 'rise', tile: 'leaf', n: 6, size: 0.26, ms: 600 }],
  },
  monster_skill_stun: {
    color: 'earth', cast: [{ kind: 'ground', tile: 'rock', n: 6, size: 0.22 }, { kind: 'rise', tile: 'puff', n: 4, size: 0.4 }],
    impact: [{ kind: 'flash', size: 1.6, ms: 180 }, { kind: 'burst', tile: 'rock', n: 7, size: 0.3, spread: 1, rise: 0.9 }],
    area: { center: 'caster', radius: 1, pieces: [{ kind: 'sprite', tile: 'crack', size: 2.3, at: 'feet', ms: VFX_AREA_MS }, { kind: 'burst', tile: 'rock', n: 4, size: 0.34, spread: 0.8, rise: 1.5, ms: 650, at: 'feet' }, { kind: 'burst', tile: 'puff', n: 3, size: 0.8, spread: 0.9, rise: 0.4, ms: VFX_AREA_MS, at: 'feet' }] },
  },
  monster_skill_ice_bolt: {
    color: 'water', cast: [{ kind: 'gather', tile: 'shard', size: 0.9 }],
    travel: { tile: 'shard', size: 1, path: 'straight', trail: 'spark' },
    impact: [{ kind: 'flash', size: 1.8, ms: 200 }, { kind: 'burst', tile: 'shard', n: 10, size: 0.36, spread: 1.2, rise: 0.4 }],
  },
  monster_skill_pickpocket: {
    color: 'moon', cast: [{ kind: 'sprite', tile: 'hand', size: 0.7, at: 'hand' }],
    travel: { tile: 'hand', size: 0.8, path: 'straight', returns: true },
    impact: [{ kind: 'burst', tile: 'spark', n: 4, size: 0.2, spread: 0.5, ms: 300 }],
  },
  monster_skill_poison_sting: {
    color: 'poison', cast: [{ kind: 'gather', tile: 'drop', size: 0.6 }],
    travel: { tile: 'stinger', size: 0.8, path: 'straight', ms: 250, trail: 'drop' },
    impact: [{ kind: 'burst', tile: 'drop', n: 9, size: 0.26, spread: 1, rise: 0.3 }, { kind: 'burst', tile: 'bubble', n: 5, size: 0.28, spread: 0.6, rise: 0.8 }],
  },
  monster_skill_scorpion_sting: {
    color: 'poison', cast: [{ kind: 'gather', tile: 'drop', size: 0.6 }],
    travel: { tile: 'stinger', size: 0.8, path: 'straight', ms: 250, trail: 'drop' },
    impact: [{ kind: 'burst', tile: 'drop', n: 9, size: 0.26, spread: 1, rise: 0.3 }, { kind: 'burst', tile: 'bubble', n: 5, size: 0.28, spread: 0.6, rise: 0.8 }],
  },
  monster_skill_opening_spear: {
    color: 'earth', cast: [{ kind: 'sprite', tile: 'spear', size: 2, at: 'hand' }, { kind: 'gather', tile: 'spark', size: 0.7 }],
    travel: { tile: 'spear', size: 2.2, path: 'straight', ms: 250, trail: 'spark' },
    impact: [{ kind: 'flash', size: 2.2, ms: 180 }, { kind: 'burst', tile: 'shard', n: 8, size: 0.3, spread: 1.2 }, { kind: 'burst', tile: 'drop', n: 5, size: 0.2, spread: 0.8, color: 'blood' }],
  },
  monster_skill_arcane_surge: {
    color: 'holy', cast: [{ kind: 'orbit', tile: 'wisp', n: 3, size: 0.5 }, { kind: 'gather', tile: 'spark', size: 0.6 }],
    travel: { tile: 'wisp', size: 0.75, path: 'arc', n: 3, trail: 'spark' },
    impact: [{ kind: 'flash', size: 2.4, ms: 240 }, { kind: 'ring', from: 0.3, to: 1.7, ms: 380 }, { kind: 'burst', tile: 'spark', n: 12, size: 0.32, spread: 1.3 }],
  },
  monster_skill_psychic_overload: {
    color: 'holy', cast: [{ kind: 'ring', from: 0.3, to: 1.1, repeat: 6, at: 'head' }, { kind: 'sprite', tile: 'glow', size: 0.8, at: 'head' }],
    impact: [{ kind: 'ring', from: 2, to: 0.1, repeat: 3, at: 'head', ms: 550 }, { kind: 'burst', tile: 'star', n: 6, size: 0.32, spread: 1, at: 'head', delay: 200 }, { kind: 'flash', size: 1.8, at: 'head', ms: 200, delay: 350 }],
    noTravel: 'it strikes inside the head of the target',
  },
  monster_skill_sting: { color: 'poison', cast: [{ kind: 'gather', tile: 'stinger', size: 0.5 }], impact: [{ kind: 'flash', size: 1.1, at: 'hand', ms: 260 }, { kind: 'burst', tile: 'spark', n: 6, size: 0.24, spread: 0.6, at: 'hand' }] },
  // Moonhush: the moonlight gathers, drifts over and closes on the target's head, where the silence may fall.
  monster_skill_moonhush: {
    color: 'moon', cast: [{ kind: 'gather', tile: 'wisp', size: 0.5 }, { kind: 'ring', from: 1.3, to: 0.3, repeat: 2, at: 'head' }],
    travel: { tile: 'wisp', size: 0.6, path: 'arc', trail: 'glow' },
    impact: [{ kind: 'ring', from: 1.8, to: 0.2, repeat: 2, at: 'head', ms: 500 }, { kind: 'flash', size: 1.5, at: 'head', ms: 260, delay: 300 }],
    // Only when the silence lands (half the casts): the status is what plays it.
    proc: [{ kind: 'burst', tile: 'silence', n: 1, size: 0.6, spread: 0.1, rise: 0.6, at: 'head', ms: 600, delay: 250 }],
  },
  monster_skill_rage: { color: 'rage', cast: [{ kind: 'rise', tile: 'puff', n: 5, size: 0.4, at: 'head' }], impact: [{ kind: 'ring', from: 0.4, to: 2, ms: 400 }, { kind: 'burst', tile: 'puff', n: 8, size: 0.5, spread: 0.9, rise: 0.8, at: 'head' }] },
  // Reveal: an eye of light opens and sweeps the 3x3 around the caster.
  monster_skill_reveal: {
    color: 'crit', cast: [{ kind: 'gather', tile: 'glow', size: 0.6 }, { kind: 'ring', from: 0.4, to: 1.2, repeat: 2, at: 'head' }],
    impact: [{ kind: 'ring', from: 0.3, to: 3, flat: true, at: 'feet', ms: 600 }, { kind: 'flash', size: 2, ms: 260 }, { kind: 'burst', tile: 'spark', n: 14, size: 0.28, spread: 2, ms: 550 }],
  },
  monster_skill_silk_prey: { color: 'web', proc: [{ kind: 'bolt', tile: 'web', ms: 260 }, { kind: 'burst', tile: 'web', n: 4, size: 0.6, spread: 0.4 }] },
  monster_skill_sticky_mud: { color: 'earth', proc: [{ kind: 'burst', tile: 'mud', n: 8, size: 0.34, spread: 0.7, ms: 450 }, { kind: 'burst', tile: 'mud', n: 4, size: 0.5, spread: 0.4, rise: -0.3, ms: 450, at: 'feet' }] },
  monster_skill_silk_snare: { color: 'web', proc: [{ kind: 'bolt', tile: 'web', ms: 550 }, { kind: 'burst', tile: 'web', n: 5, size: 0.7, spread: 0.4, ms: 550 }] },
  monster_skill_greater_poison: { color: 'poison', proc: [{ kind: 'flash', size: 1.5, ms: 220 }, { kind: 'burst', tile: 'drop', n: 12, size: 0.3, spread: 1.1, rise: 0.4, ms: 450 }, { kind: 'burst', tile: 'bubble', n: 6, size: 0.34, spread: 0.6, rise: 0.9, ms: 550 }] },
  monster_skill_flaming_pound: { color: 'fire', proc: [{ kind: 'flash', size: 1.6, ms: 200 }, { kind: 'burst', tile: 'ember', n: 10, size: 0.18, spread: 1.2, rise: 0.6 }, { kind: 'burst', tile: 'flame', n: 5, size: 0.5, spread: 0.5, rise: 0.6 }, { kind: 'burst', tile: 'rock', color: 'earth', n: 6, size: 0.34, spread: 0.6, rise: -0.3, ms: 450, at: 'feet' }] },
  monster_skill_prowess: { color: 'steel', proc: [{ kind: 'ring', from: 1.6, to: 0.4, ms: 350 }, { kind: 'flash', size: 1.2, ms: 220 }] },
  monster_skill_channel: { color: 'holy', proc: [{ kind: 'ring', from: 1.6, to: 0.4, ms: 350 }, { kind: 'flash', size: 1.2, ms: 220 }] },
  // Lifesteal: drops of blood fly from the wound back to whoever struck, and close on it.
  monster_skill_lifesteal: {
    color: 'blood', travel: { tile: 'drop', size: 0.45, path: 'arc', n: 3, ms: 420 },
    self: [{ kind: 'gather', tile: 'drop', size: 0.24, at: 'body', ms: 360, delay: 330 }, { kind: 'flash', size: 1.3, ms: 220, delay: 420, color: 'hp' }],
  },
  // Spines: quills burst out of the one that was struck, into the one that struck it.
  monster_skill_spines: { color: 'earth', proc: [{ kind: 'burst', tile: 'stinger', n: 10, size: 0.6, spread: 1.5, ms: 480 }, { kind: 'burst', tile: 'drop', color: 'blood', n: 5, size: 0.24, spread: 0.8, ms: 400 }, { kind: 'flash', size: 1.3, ms: 160 }] },
  monster_skill_physical_reflection: { color: 'steel', proc: [{ kind: 'flash', size: 1.8, ms: 220 }, { kind: 'burst', tile: 'plate', n: 5, size: 0.4, spread: 0.9 }] },
  monster_skill_magic_reflection: { color: 'shadow', impact: [{ kind: 'shell', grow: true, ms: 450 }, { kind: 'burst', tile: 'spark', n: 8, size: 0.26, spread: 0.9 }] },
};

// An essence's skill looks like the monster's own.
for (const id of ['sting', 'moonhush', 'magic_reflection', 'pickpocket', 'lifesteal', 'channel', 'flaming_pound', 'opening_spear', 'greater_poison', 'physical_reflection', 'spines', 'silk_snare']) SKILL_VFX[`essence_${id}`] = SKILL_VFX[`monster_skill_${id}`];
for (const [id, monster] of [['enraged_strike', 'massive_damage'], ['ground_slam', 'stun'], ['regenerate', 'self_heal']]) SKILL_VFX[`essence_${id}`] = SKILL_VFX[`monster_skill_${monster}`];
// Nobody casts this one: the Rage it leaves is its moment.
SKILL_VFX['essence_rage'] = { color: 'rage', proc: SKILL_VFX['monster_skill_rage'].impact };

// ---- battle items --------------------------------------------------------------

/** An item used on someone else is thrown: this bottle, in the item's colour. */
export const BOTTLE_TRAVEL: VfxTravel = { tile: 'bottle', size: 0.75, path: 'arc', spin: true };
export const BOTTLE_BREAK: VfxPiece = { kind: 'burst', tile: 'shard', n: 6, size: 0.18, spread: 0.8, color: 'steel', ms: 350 };
/** An item used on oneself is drunk. */
export const BOTTLE_DRINK: VfxPiece = { kind: 'sprite', tile: 'bottle', size: 0.65, at: 'head' };
export const VFX_DRINK_MS = 350;

const potion = (color: VfxColor, n: number, size: number): VfxRecipe => ({ color, impact: [{ kind: 'rise', tile: 'bubble', n, size, ms: 600 }, { kind: 'flash', size: 1 + n / 14, ms: 250 }] });
const elixir = (n: number, size: number, extra: readonly VfxPiece[] = []): VfxRecipe => ({ color: 'hp', impact: [{ kind: 'spiral', tile: 'bubble', n, size, color2: 'sp', ms: 600 }, { kind: 'flash', size: 1.5, ms: 250, color: 'moon' }, ...extra] });
const FOOD: VfxRecipe = { color: 'nature', none: 'eaten through the Diet, outside battle' };

export const ITEM_VFX: Record<string, VfxRecipe> = {
  pot_hp_small: potion('hp', 6, 0.22), pot_hp_medium: potion('hp', 10, 0.26), pot_hp_large: potion('hp', 15, 0.32),
  pot_sp_small: potion('sp', 6, 0.22), pot_sp_medium: potion('sp', 10, 0.26), pot_sp_large: potion('sp', 15, 0.32),
  antidote: { color: 'poison', impact: [{ kind: 'rise', tile: 'puff', n: 8, size: 0.45, ms: 600 }, { kind: 'ring', from: 0.4, to: 1.5, ms: 450, color: 'nature' }] },
  elixir: elixir(14, 0.26), elixir_greater: elixir(14, 0.26), greater_elixir: elixir(20, 0.3),
  mega_elixir: elixir(26, 0.32, [{ kind: 'ring', from: 0.3, to: 1.9, flat: true, at: 'feet', color: 'holy', ms: 550 }, { kind: 'ring', from: 0.3, to: 1.6, color: 'holy', ms: 500 }]),
  // Deadly Poison, thrown (the bottle flies by itself): it bursts into green fumes.
  deadly_poison: { color: 'poison', impact: [{ kind: 'burst', tile: 'bubble', n: 12, size: 0.34, spread: 0.9, rise: 0.3, ms: 500 }, { kind: 'burst', tile: 'puff', n: 6, size: 0.5, spread: 0.5, ms: 500 }, { kind: 'ring', from: 0.3, to: 1.5, flat: true, at: 'feet', ms: 450 }] },
  tonic_fontoura: { color: 'earth', impact: [{ kind: 'shell', grow: true, ms: 600 }, { kind: 'rise', tile: 'rock', n: 7, size: 0.26, ms: 600 }] },
  tonic_kombucha: { color: 'shadow', impact: [{ kind: 'shell', grow: true, ms: 600 }, { kind: 'rise', tile: 'bubble', n: 7, size: 0.24, ms: 600 }] },
  tonic_haste_shot: { color: 'wind', impact: [{ kind: 'streaks', tile: 'slash', n: 6, size: 0.7, ms: 600 }, { kind: 'ring', from: 0.3, to: 1.6, ms: 350 }] },
  tonic_capo: { color: 'water', impact: [{ kind: 'streaks', tile: 'rune', n: 6, size: 0.4, ms: 600 }, { kind: 'ring', from: 1.6, to: 0.3, ms: 400 }] },
  fairy_in_a_bottle: { color: 'holy', impact: [{ kind: 'spiral', tile: 'fairy', n: 1, size: 0.6, ms: 900 }, { kind: 'spiral', tile: 'spark', n: 14, size: 0.22, ms: 900 }, { kind: 'beam', width: 1.1, ms: 600, delay: 250 }] },
  super_tonic_sapupema_tea: { color: 'nature', impact: [{ kind: 'sprite', tile: 'root', size: 1.6, at: 'feet', ms: 800 }, { kind: 'spiral', tile: 'leaf', n: 12, size: 0.3, ms: 800 }, { kind: 'ring', from: 0.3, to: 1.5, flat: true, at: 'feet', ms: 500 }] },
  food_bread: FOOD, food_cheese: FOOD, food_blueberry: FOOD, food_herbtea: FOOD, food_honey: FOOD, food_stew: FOOD, food_roast: FOOD,
};

// ---- statuses ------------------------------------------------------------------

export const STATUS_VFX: Record<string, StatusVfx> = {
  stun: { color: 'crit', group: 'free', body: 'stun' },
  freeze: { color: 'water', group: 'free', body: 'ice', end: [{ kind: 'burst', tile: 'shard', n: 6, size: 0.26, spread: 0.8, at: 'feet' }] },
  slow: { color: 'earth', group: 'control', aura: [{ kind: 'ground', tile: 'mud', n: 3, size: 0.8 }] },
  heavy_slow: { color: 'earth', group: 'control', aura: [{ kind: 'ground', tile: 'mud', n: 4, size: 1 }, { kind: 'ground', tile: 'rock', n: 5, size: 0.45 }] },
  // Everyone hits it harder: to be seen from afar, whatever else it has.
  hunters_mark: { color: 'blood', group: 'free', aura: [{ kind: 'icon', tile: 'mark' }] },
  // Half of the reason to strike it now: beside the head, as Disarm.
  sunder: { color: 'earth', group: 'free', aura: [{ kind: 'icon', tile: 'crack' }] },
  // Free: held is held, whatever else is on the body.
  root: { color: 'nature', group: 'free', aura: [{ kind: 'ground', tile: 'vine', n: 5, size: 0.7 }], end: [{ kind: 'burst', tile: 'leaf', n: 7, size: 0.26, spread: 0.8, at: 'feet', ms: 450 }] },
  violent_shot_slow: { color: 'smoke', group: 'control', aura: [{ kind: 'ground', tile: 'puff', n: 4, size: 0.5 }] },
  web_pack: { color: 'web', group: 'control', aura: [{ kind: 'threads' }] },
  sticky_mud: { color: 'earth', group: 'control', aura: [{ kind: 'drip', tile: 'mud', n: 2, size: 0.3, perStack: true }] },
  bleed: { color: 'blood', group: 'dot', aura: [{ kind: 'drip', tile: 'drop', n: 1, size: 0.2, perStack: true }], tick: [{ kind: 'burst', tile: 'drop', n: 6, size: 0.22, spread: 0.6, ms: 350 }] },
  burn: { color: 'fire', group: 'dot', aura: [{ kind: 'rise', tile: 'flame', n: 5, size: 0.42 }], tick: [{ kind: 'burst', tile: 'flame', n: 6, size: 0.45, spread: 0.5, rise: 0.7, ms: 350 }] },
  poison: { color: 'poison', group: 'dot', aura: [{ kind: 'rise', tile: 'bubble', n: 4, size: 0.24 }], tick: [{ kind: 'burst', tile: 'bubble', n: 6, size: 0.26, spread: 0.6, rise: 0.4, ms: 350 }] },
  disarm: { color: 'steel', group: 'free', aura: [{ kind: 'icon', tile: 'disarm' }] },
  silence: { color: 'steel', group: 'free', aura: [{ kind: 'icon', tile: 'silence' }] },
  war_cry_def: { color: 'holy', group: 'free', aura: [{ kind: 'icon', tile: 'shield' }] },
  provoke: { color: 'fire', group: 'buff', aura: [{ kind: 'orbit', tile: 'shield', n: 2, size: 0.42 }, { kind: 'rise', tile: 'spark', n: 3, size: 0.26 }] },
  // Free: whom it is after is what its friends want to know.
  provoked: { color: 'fire', group: 'free', aura: [{ kind: 'icon', tile: 'anger' }] },
  guarded: { color: 'holy', group: 'buff', aura: [{ kind: 'orbit', tile: 'shield', n: 1, size: 0.42 }, { kind: 'shell', alpha: 0.12 }], end: [{ kind: 'burst', tile: 'spark', n: 6, size: 0.24, spread: 0.8, ms: 350 }] },
  // Free: whoever tries to stun it or move it has to see why it stays.
  bulwark: { color: 'earth', group: 'free', aura: [{ kind: 'ground', tile: 'rock', n: 7, size: 0.5 }, { kind: 'shell', alpha: 0.16 }], end: [{ kind: 'burst', tile: 'rock', n: 7, size: 0.34, spread: 0.9, at: 'feet', ms: 450 }] },
  // Free: it lasts for fights on end, and whoever wears it has to see that it still holds.
  magic_barrier: { color: 'sp', group: 'free', aura: [{ kind: 'shell', alpha: 0.7 }, { kind: 'orbit', tile: 'rune', n: 3, size: 0.4 }], end: [{ kind: 'flash', size: 2.2, ms: 220 }, { kind: 'burst', tile: 'bubble', n: 14, size: 0.42, spread: 1.6, ms: 550 }, { kind: 'burst', tile: 'rune', n: 5, size: 0.36, spread: 1.3, ms: 550 }, { kind: 'ring', from: 0.9, to: 2.2, ms: 380 }] },
  // Free: whoever throws magic at it has to see why nothing happens.
  null_rune: { color: 'moon', group: 'free', aura: [{ kind: 'shell', alpha: 0.2 }, { kind: 'orbit', tile: 'rune', n: 4, size: 0.46 }], end: [{ kind: 'burst', tile: 'rune', n: 7, size: 0.32, spread: 1, ms: 420 }] },
  // On the weapon, in the colour of its element.
  infused: { color: 'moon', group: 'free', inElement: true, aura: [{ kind: 'sprite', tile: 'glow', size: 0.8, at: 'hand' }, { kind: 'drip', tile: 'spark', n: 2, size: 0.24, at: 'hand' }] },
  overload: { color: 'crit', group: 'buff', aura: [{ kind: 'streaks', tile: 'bolt', n: 3, size: 0.55 }, { kind: 'rise', tile: 'spark', n: 6, size: 0.32 }] },
  overheated: { color: 'smoke', group: 'free', aura: [{ kind: 'rise', tile: 'puff', n: 5, size: 0.42, at: 'head' }, { kind: 'rise', tile: 'ember', n: 4, size: 0.26, color: 'fire' }] },
  rage: { color: 'rage', group: 'free', body: 'pulse', aura: [{ kind: 'rise', tile: 'puff', n: 3, size: 0.34, at: 'head' }] },
  riposte: { color: 'steel', group: 'buff', aura: [{ kind: 'orbit', tile: 'dagger', n: 2, size: 0.5 }, { kind: 'sprite', tile: 'spark', size: 0.5, at: 'hand', spin: true }] },
  rally: { color: 'holy', group: 'buff', aura: [{ kind: 'streaks', tile: 'slash', n: 3, size: 0.6 }, { kind: 'rise', tile: 'spark', n: 3, size: 0.22 }] },
  // The spin itself says the rest (`spinMs` of the skill); the shell: no skill gets in.
  whirlwind: { color: 'wind', group: 'free', aura: [{ kind: 'shell', alpha: 0.16 }] },
  blood_rage: { color: 'blood', group: 'buff', aura: [{ kind: 'rise', tile: 'flame', n: 5, size: 0.42 }, { kind: 'drip', tile: 'drop', n: 2, size: 0.2 }], end: [{ kind: 'burst', tile: 'puff', n: 5, size: 0.4, spread: 0.6, rise: 0.4, ms: 450, color: 'smoke' }] },
  // Free: whoever is trying to bring it down has to see why it does not fall.
  last_stand: { color: 'crit', group: 'free', aura: [{ kind: 'shell', alpha: 0.32 }, { kind: 'rise', tile: 'spark', n: 6, size: 0.34 }], end: [{ kind: 'ring', from: 1.6, to: 0.3, ms: 350 }, { kind: 'burst', tile: 'spark', n: 8, size: 0.28, spread: 0.9, ms: 400 }] },
  concentrated: { color: 'wind', group: 'buff', aura: [{ kind: 'orbit', tile: 'spark', n: 3, size: 0.42 }, { kind: 'rise', tile: 'spark', n: 4, size: 0.28 }] },
  prowess: { color: 'steel', group: 'buff', aura: [{ kind: 'orbit', tile: 'glow', n: 1, size: 0.34, perStack: true }] },
  magic_prowess: { color: 'holy', group: 'buff', aura: [{ kind: 'orbit', tile: 'wisp', n: 1, size: 0.36, perStack: true }] },
  physical_reflection: { color: 'steel', group: 'buff', aura: [{ kind: 'orbit', tile: 'plate', n: 4, size: 0.5 }] },
  magic_reflection: { color: 'shadow', group: 'buff', aura: [{ kind: 'shell', alpha: 0.22 }, { kind: 'orbit', tile: 'plate', n: 3, size: 0.4 }] },
  tip_of_pain: { color: 'poison', group: 'buff', aura: [{ kind: 'sprite', tile: 'glow', size: 0.6, at: 'hand' }] },
  fontoura: { color: 'earth', group: 'buff', aura: [{ kind: 'rise', tile: 'rock', n: 3, size: 0.24 }] },
  kombucha: { color: 'shadow', group: 'buff', aura: [{ kind: 'rise', tile: 'bubble', n: 3, size: 0.24 }] },
  haste_shot: { color: 'wind', group: 'buff', aura: [{ kind: 'streaks', tile: 'slash', n: 3, size: 0.7 }] },
  capo: { color: 'water', group: 'buff', aura: [{ kind: 'streaks', tile: 'rune', n: 2, size: 0.24 }] },
  // The body itself goes see-through (or away, for its foes).
  invisible: { color: 'smoke', group: 'free', body: 'veil', end: [{ kind: 'burst', tile: 'puff', n: 9, size: 0.6, spread: 0.9, rise: 0.3, ms: 450 }, { kind: 'flash', size: 1.5, ms: 220, color: 'shadow' }] },
  ambush: { color: 'crit', group: 'buff', aura: [{ kind: 'sprite', tile: 'spark', size: 0.45, at: 'hand', spin: true }] },
  venom_blade: { color: 'poison', group: 'buff', aura: [{ kind: 'drip', tile: 'drop', n: 2, size: 0.18, at: 'hand' }, { kind: 'sprite', tile: 'glow', size: 0.45, at: 'hand' }] },
  // Shut inside a block of ice, which shatters when it is over.
  frost_heart: { color: 'water', group: 'free', body: 'block', end: [{ kind: 'flash', size: 2, ms: 220 }, { kind: 'burst', tile: 'shard', n: 16, size: 0.42, spread: 1.5, rise: 0.8, ms: 600 }, { kind: 'burst', tile: 'puff', n: 6, size: 0.6, spread: 0.9, at: 'feet' }] },
  // The storm around it says the rest.
  blizzard: { color: 'water', group: 'free', aura: [{ kind: 'ground', tile: 'puff', n: 4, size: 0.45 }] },
  blind: { color: 'earth', group: 'control', aura: [{ kind: 'orbit', tile: 'puff', n: 3, size: 0.3, height: 'head' }] },
  // Dark flames around whoever carries it: free, so that no other aura hides who is behind the foes' lost defense.
  madness: { color: 'shadow', group: 'free', aura: [{ kind: 'ground', tile: 'puff', n: 5, size: 0.7 }, { kind: 'rise', tile: 'flame', n: 9, size: 0.46 }], end: [{ kind: 'ring', from: 1.8, to: 0.3, flat: true, at: 'feet', ms: 400 }, { kind: 'burst', tile: 'puff', n: 7, size: 0.5, spread: 0.9, rise: 0.6, ms: 500 }] },
  // One skull per soul, drawn around the body by the actor view; free, so that no aura hides how many there are.
  necromastering: { color: 'soul', group: 'free', body: 'souls', end: [{ kind: 'burst', tile: 'wisp', n: 5, size: 0.4, spread: 0.7, rise: 1, ms: 600 }, { kind: 'burst', tile: 'puff', n: 5, size: 0.4, spread: 0.6, rise: 0.4, ms: 500, color: 'smoke' }] },
  // What shows is the servant itself (servant-look.ts), not its owner; `end` is drawn on it as it falls.
  servant: { color: 'soul', group: 'free', body: 'servant', end: [{ kind: 'burst', tile: 'wisp', n: 7, size: 0.45, spread: 0.7, rise: 1.2, ms: 800 }, { kind: 'burst', tile: 'puff', n: 7, size: 0.55, spread: 0.8, rise: 0.4, ms: 700, color: 'smoke' }] },
  antidote_ward: { color: 'nature', group: 'buff', aura: [{ kind: 'orbit', tile: 'glow', n: 2, size: 0.24 }] },
};

// ---- things the engine does that are not in a catalogue ---------------------------

export const REFLECT_VFX = { physical: 'steel', magic: 'shadow' } as const satisfies Record<string, VfxColor>;
export const FIZZLE_VFX: readonly VfxPiece[] = [{ kind: 'burst', tile: 'puff', n: 5, size: 0.4, spread: 0.4, rise: 0.6, at: 'hand', color: 'smoke' }];
/** Two blades meeting, in front of whoever parried. */
export const PARRY_VFX: readonly VfxPiece[] = [{ kind: 'flash', size: 1.8, ms: 180, color: 'crit' }, { kind: 'burst', tile: 'spark', n: 12, size: 0.34, spread: 1.2, ms: 380, color: 'crit' }, { kind: 'slash', size: 1.8, angles: [45], ms: 240, color: 'steel' }];
/** The parried blow, back on whoever struck it. Not the `proc` of the recipe: the stance applies a status of its own, which would play it. */
export const RIPOSTE_VFX: readonly VfxPiece[] = [{ kind: 'slash', size: 2.2, angles: [-30, 30], ms: 280 }, { kind: 'flash', size: 1.8, ms: 200 }, { kind: 'burst', tile: 'spark', n: 10, size: 0.32, spread: 1.2 }];
/** The barrier taking a hit. */
export const ABSORB_VFX: readonly VfxPiece[] = [{ kind: 'shell', alpha: 1, ms: 420, color: 'sp' }, { kind: 'ring', from: 0.7, to: 1.6, ms: 380, color: 'sp' }, { kind: 'burst', tile: 'spark', n: 10, size: 0.36, spread: 1.3, ms: 420, color: 'sp' }];
export const LIGHTNING_VFX: readonly VfxPiece[] = [{ kind: 'beam', width: 0.7, ms: 220, color: 'moon' }, { kind: 'flash', size: 2.6, ms: 180, color: 'moon' }, { kind: 'burst', tile: 'spark', n: 9, size: 0.3, spread: 1.3, color: 'moon' }];
export const STOLEN_TRAVEL: VfxTravel = { tile: 'pouch', size: 0.5, path: 'arc', color: 'earth' };

// Tournament rules v2 sudden death: bombs from the stands (`tournament_bomb_land`, `tournament_bomb_explode`).
/** Thrown from the nearest stand in a high arc, landing on the `tournament_bomb_land` event (no longer than a meteor: the tournament's delay, VISUAL_EFFECTS.md). */
export const TOURNAMENT_BOMB_THROW: VfxTravel = { tile: 'bomb', size: 0.75, path: 'lob', ms: VFX_METEOR_MS, spin: true, color: 'bomb' };
/** The thud of the landing. */
export const TOURNAMENT_BOMB_LAND: readonly VfxPiece[] = [{ kind: 'burst', tile: 'puff', n: 5, size: 0.45, spread: 0.7, rise: 0.2, at: 'feet', ms: 400, color: 'smoke' }];
/** On its cell until it blows; its 3x3 is marked on the ground (in its colour) for as long. */
export const TOURNAMENT_BOMB_FUSE: VfxPiece = { kind: 'bomb', size: 0.8, color: 'bomb' };
/** The blast: Fire Blast's explosion on the bomb's cell, and its flames on each cell of the 3x3. */
export const TOURNAMENT_BOMB_BLAST: VfxRecipe = { color: 'fire', impact: SKILL_VFX['fire_blast'].impact, area: { center: 'target', radius: 1, pieces: SKILL_VFX['fire_blast'].area!.pieces } };

/** A skill or item nobody wrote a recipe for yet: a plain hit, so the arena never breaks (the validator reports it). */
export const FALLBACK_VFX: VfxRecipe = { color: 'steel', impact: [{ kind: 'flash', size: 1.4, ms: 220 }, HIT] };
const own = <T>(table: Record<string, T>, id: string): T | undefined => (Object.prototype.hasOwnProperty.call(table, id) ? table[id] : undefined);
export const skillVfx = (id: string): VfxRecipe => own(SKILL_VFX, id) ?? FALLBACK_VFX;
export const itemVfx = (id: string): VfxRecipe => own(ITEM_VFX, id) ?? FALLBACK_VFX;
export const statusVfx = (id: string): StatusVfx | undefined => own(STATUS_VFX, id);
export function basicAttackVfx(actor: { attackStyle: 'melee' | 'bow'; monsterId: string | null }): VfxRecipe {
  return (actor.monsterId ? own(BASIC_ATTACK_VFX, actor.monsterId) : undefined) ?? BASIC_ATTACK_VFX[actor.attackStyle];
}
