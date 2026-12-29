import type { TownFaunaDef } from './town-fauna';
import type { CharacterAppearance, Sex } from '../appearance';
import { essenceIds } from '../item-instance';
import type { WornStatus } from '../battle-engine/worn-statuses';

export const TOWN_OBSTACLE_KINDS = [
  'tree', 'tall_tree', 'fountain', 'house', 'hut', 'tent', 'pillar', 'pyramid_wall', 'lamp', 'rock', 'fence',
  'balcony', 'tower', 'campfire', 'altar', 'well', 'building', 'giant_tree',
  // Sierra: table + chairs (circle), bench / garden bed / forge shed / water (rects).
  'table_set', 'bench', 'garden_bed', 'shed', 'water',
  // Caelum: high city wall (rect, crenellated, optional corner towers), low parapet (rect, <= 1.5 m), banner pole (circle).
  'city_wall', 'parapet', 'banner',
  // Seasonal: Santa's lit tree (circle).
  'christmas_tree',
  // The Teleporter's big magic stone (circle).
  'waystone',
] as const;
export type ObstacleKind = typeof TOWN_OBSTACLE_KINDS[number];

export interface TownObstacle {
  kind: ObstacleKind;
  x: number;
  z: number;
  /** Circle footprint radius. */
  r?: number;
  /** Rectangle footprint (used when both `w` and `d` are present). */
  w?: number;
  d?: number;
  /** Rectangle rotation in degrees around Y. */
  rot?: number;
  height?: number;
  /**
   * `giant_tree`: crown shape 0..2 (default 0); its `r` is the trunk plus buttresses (default 1.6).
   * `table_set`: 'tavern' (default) or 'bistro' (round table, checkered cloth); `r` defaults to 1.3.
   * `house`: 'stone' (cream stone, slate roof) or 'stone_turret' (the same with a conical turret on a corner).
   * `banner`: the cloth colour (hex). `city_wall`: 'gate' draws a big gate in its inner face.
   */
  variant?: number | string;
  /**
   * `balcony` only: side of the stairs in the obstacle's local frame (before
   * `rot`): 'e' = +x, 'w' = -x, 's' = +z, 'n' = -z.
   */
  stairs?: TownStairsSide;
  /** `building` only: unique within the town. */
  id?: string;
  /** `building` only: `rect` uses w/d/rot, `round` uses r. */
  shape?: 'rect' | 'round';
  /** `building` only: visible wall height (tower: total height). */
  wallHeight?: number;
  /** `building` only: wall thickness (default 0.5). */
  wallThickness?: number;
  /** `building` only: outward direction in world xz, degrees, 0 = +z, 90 = +x (npcSpots.facing convention). */
  door?: { angleDeg: number; width: number };
  style?: 'tower' | 'church' | 'tavern' | 'oca' | 'house';
  /** `building` / `house`: hex roof colour. */
  roofColor?: string;
  /** `house`: local side carrying the door and windows (same convention as `stairs`). */
  front?: TownStairsSide;
  /** `house`: flower boxes under the windows. */
  flowerBoxes?: boolean;
  /** `city_wall`: round towers at both ends (true), or only at the start (-length) or end (+length) of its long axis. */
  towers?: boolean | 'start' | 'end';
  /**
   * Seasonal scenery (ISO instant): no longer drawn once it passes. Its footprint stays blocked, on the server and on
   * every client alike, until the entry leaves the catalogue: walks are computed from one shared grid.
   */
  availableUntil?: string;
}

export const TOWN_TABLE_SET_VARIANTS = ['tavern', 'bistro'] as const;
export const TOWN_GIANT_TREE_VARIANTS = [0, 1, 2] as const;
export const TOWN_HOUSE_VARIANTS = ['stone', 'stone_turret'] as const;
/** A `parapet` is at most this tall (characters behind it stay in view). */
export const TOWN_PARAPET_MAX_HEIGHT = 1.5;
export const TOWN_PAVED_PATTERNS = ['herringbone', 'cobble'] as const;
export type TownPavedPattern = typeof TOWN_PAVED_PATTERNS[number];
/** A paved polygon over the ground (world points, inside the town). */
export interface TownPaved { poly: [number, number][]; pattern: TownPavedPattern; tones: [string, string, string] }

export type TownStairsSide = 'n' | 's' | 'e' | 'w';

export interface TownPoi {
  id: string;
  x: number;
  z: number;
  radius: number;
  weight: number;
  lookAt?: [number, number];
  /** A raised deck (`TownDeck.id`) the POI stands on; absent = the ground. */
  level?: string;
}

/**
 * A raised walkable level (Caelum: the top of the high walls). Its walk grid
 * has the ground's 1-unit cells, free only where the cell centre lies inside
 * one of `rects`. The only way up or down is the stair: walk to `door` on the
 * ground, vanish for `ms`, appear at `landing` on the deck (and back).
 */
export interface TownDeck {
  id: string;
  /** Height of the walkway, world units. */
  y: number;
  /** Axis-aligned walkable strips; (x, z) is the min corner. */
  rects: { x: number; z: number; w: number; d: number }[];
  stair: { door: { x: number; z: number }; landing: { x: number; z: number }; ms: number };
  /** Polygons people may cross but never stop in (Caelum: inside the gatehouse, where nobody would see them). */
  noStop?: [number, number][][];
  /** Archer-post decor standing on the walkway; visual only (never blocks). `rot` in degrees, 0 faces +z. */
  props?: { kind: TownDeckPropKind; x: number; z: number; rot?: number }[];
}
export const TOWN_DECK_PROP_KINDS = ['quiver', 'target', 'torch'] as const;
export type TownDeckPropKind = typeof TOWN_DECK_PROP_KINDS[number];

/** A point on a navigation level (`level` null or absent = the ground). */
export interface TownPoint { x: number; z: number; level?: string | null }

/** One step of a level-aware route (`TownNav.route`). */
export type TownRouteStep =
  | { kind: 'walk'; level: string | null; y: number; path: [number, number][] }
  | { kind: 'stairs'; from: string | null; to: string | null; ms: number; door: { x: number; z: number }; landing: { x: number; z: number }; y0: number; y1: number };

export const TOWN_GROUND_PATTERNS = ['cobblestone', 'dirt', 'grass', 'stone', 'meadow'] as const;
export type TownGroundPattern = typeof TOWN_GROUND_PATTERNS[number];
export type TownLightingPreset = 'day' | 'night' | 'dusk' | 'sunshaft';

/** NPCs that walk around the town (town-wander) instead of standing on an `npcSpot`. */
export const TOWN_WANDERER_NPC_IDS = ['william'] as const;

/** Visual-only scenery kinds (frontend-owned list, mirrored here for validation). */
export const TOWN_DECOR_KINDS: readonly string[] = [
  'tree', 'trunk', 'bigleaf', 'sprout', 'bush', 'fern', 'shrub', 'tuft', 'flowers', 'stump', 'deadtree', 'mossrock',
  'rock', 'crag', 'fence', 'snow', 'puddle', 'peak', 'hill', 'knoll', 'column', 'wall', 'arch',
  // A giant rainforest trunk under its canopy (Kwaiouá).
  'sapopema',
  // Camp props (Outpost): tall, so outside the walkable square only.
  'palisade', 'tent', 'cart',
  // Sierra: farm and village props (`water`: a flat stretch of stream beyond the square).
  'windmill', 'wheat', 'coop', 'bridge', 'bunting', 'clothesline', 'water',
  // Caelum outskirts: snow-capped pine, ruined barrack, black mud pond.
  'pine', 'shack', 'mudpond',
];
export type TownDecorKind = string;
/** Low kinds that may sit inside the walkable square without hiding the town. */
export const TOWN_DECOR_LOW_KINDS: readonly string[] = ['sprout', 'tuft', 'flowers', 'fern', 'puddle', 'snow', 'bunting', 'clothesline', 'bridge', 'water', 'mudpond'];

export interface TownDecorScatter { kind: string; density: number /* per m² */; scale: [number, number]; minGap: number; tint?: string }
/** `ring`: a band measured outward from the square's edge, in metres (inner 0 = the border). */
export interface TownDecorZone {
  id: string;
  shape: { poly: [number, number][] } | { ring: { inner: number; outer: number } };
  seed: string;
  scatter: TownDecorScatter[];
}
export interface TownDecorProp {
  kind: string; x: number; z: number; rot?: number; scale?: number; tint?: string;
  /** `bunting` / `clothesline`: the span runs from (x, z) to `to` (rot is then ignored). */
  to?: [number, number];
  /** `bunting` / `clothesline`: rope height (m) at (x, z) and at `to` (default 3.2 and 3.2 / 2 and 2). */
  heights?: [number, number];
}
export interface TownDecor {
  skirt: {
    extent: number; ground: TownSceneDef['ground']; fadeTo: string;
    /** Parts of the skirt painted another colour (Caelum: snow south-west, dark earth south-east), blended over ~8 m at their edges. */
    regions?: { poly: [number, number][]; color: string }[];
  };
  zones?: TownDecorZone[];
  props?: TownDecorProp[];
}

export interface TownSceneDef {
  mapId: string;
  size: { w: number; h: number };
  ground: {
    base: string;
    accent: string;
    pattern: TownGroundPattern;
    /** Patches of grass blended over the base ground (Sierra: green over clay). */
    mix?: { color: string; accent: string; coverage: number };
    /** The square's ground darkens to this colour towards its border (Kwaiouá: into the skirt's own colour, seamless). */
    edge?: string;
    /** A paved square (screen-aligned when `rot` is 45) over the ground. */
    square?: {
      cx: number; cz: number; side: number; rot: number; pattern: 'herringbone'; tones: [string, string, string];
      /** Visual stone curb (meio-fio) on the square's border, open for `gap` metres at each edge's midpoint (where the paths come in). */
      curb?: { width: number; height: number; color: string; gap: number };
    };
    /** Paved polygons (avenues, streets, plazas); `square` is drawn as one more herringbone entry. */
    paved?: TownPaved[];
    /** Dirt paths drawn over the ground. */
    paths?: { points: [number, number][]; width: number; color: string }[];
  };
  lighting: {
    preset: TownLightingPreset;
    ambient: string;
    ambientIntensity: number;
    sun: { color: string; intensity: number; dir: [number, number, number] } | null;
    points: { x: number; z: number; color: string; intensity: number; range: number }[];
    /** Overhead spot light; `angleDeg` is the half-angle of the cone (three.js SpotLight.angle). */
    spot: { x: number; z: number; color: string; intensity: number; angleDeg: number; height: number } | null;
  };
  fog: { color: string; near: number; far: number };
  obstacles: TownObstacle[];
  /**
   * `facing` in degrees around Y; 0 faces +Z (same convention as TownPose.facing).
   * `y` > 0 puts the NPC up on a `balcony` (the walk grid stays 2D: nobody
   * climbs; the NPC's POI sits by the stairs foot).
   */
  npcSpots: Record<string, { x: number; z: number; facing: number; y?: number; /** building id the NPC stands in */ interior?: string }>;
  pointsOfInterest: TownPoi[];
  spawn: { x: number; z: number };
  /** Raised walkable levels joined to the ground by a stair door (Caelum's wall top). */
  decks?: TownDeck[];
  /** Visual-only scenery around the square; never in TownNav, POIs or the API. */
  decor?: TownDecor;
  /** Server-driven animals (cidades vivas §10); absent = none. */
  fauna?: TownFaunaDef[];
}

export interface TownSleep { at: number /* epoch ms */ }
export interface TownWakeFrom { x: number; z: number; at: number /* epoch ms */; /** Deck it woke on (absent = the ground). */ level?: string | null }
/**
 * Click-to-move: walk from (fromX, fromZ) to (toX, toZ) starting at `at`,
 * stand there TOWN_MOVE_RESUME_MS, then wander again from that point.
 * `lookAt`: what to face on arrival (the NPC that was clicked).
 */
export interface TownMove {
  fromX: number; fromZ: number; toX: number; toZ: number; at: number /* epoch ms */; lookAt?: [number, number] | null;
  /** Navigation level of each end (a `TownDeck.id`); absent or null = the ground. */
  fromLevel?: string | null;
  toLevel?: string | null;
}
export const TOWN_EMOTES = ['dance', 'sit'] as const;
export type TownEmoteKind = typeof TOWN_EMOTES[number];
/** `/dance`, `/sit`: held where the character was at `at`, with no time limit. */
export interface TownEmote { kind: TownEmoteKind; at: number /* epoch ms */ }

/** Equipment slots shown on the 3D character (accessories are not). */
export const VISIBLE_EQUIPMENT_SLOTS = ['head', 'body', 'cape', 'shoes', 'mainHand', 'offHand'] as const;
export type VisibleEquipmentSlot = typeof VISIBLE_EQUIPMENT_SLOTS[number];
/** Item id per visible slot (absent = empty slot). */
export type VisibleEquipment = Partial<Record<VisibleEquipmentSlot, string>>;
/** Refinement level per visible slot (absent = +0). */
export type VisibleRefinement = Partial<Record<VisibleEquipmentSlot, number>>;
/** The colours a visible piece shines in: one per essence it holds, two at most (absent = none). Which essence it is stays private. */
export type VisibleEssence = Partial<Record<VisibleEquipmentSlot, string[]>>;
/** What is read of an essence's item: its colour. */
export interface EssenceItem { essence?: { color?: string } }
type EssenceColorSource = (id: string) => EssenceItem | null | undefined;
/** The colour of each essence in a piece (`essence.color` in items.json), in the order they went in; empty without one. */
export function essenceColors(instanceData: unknown, item: EssenceColorSource): string[] {
  return essenceIds(instanceData).flatMap((id) => { const color = item(id)?.essence?.color; return color ? [color] : []; });
}
export function visibleEssence(worn: ReadonlyArray<{ slot: string; itemId: string; instanceData?: unknown }>, item: EssenceColorSource): VisibleEssence {
  const out: VisibleEssence = {};
  for (const slot of VISIBLE_EQUIPMENT_SLOTS) {
    const row = worn.find((piece) => piece.slot === slot), colors = row ? essenceColors(row.instanceData, item) : [];
    if (colors.length) out[slot] = colors;
  }
  return out;
}
/** How a refined 3D piece shines: 0 not at all, 1 (+10) reflects, 2 (+11) also has an outline, 3 (+12) also glows, with sparks and stars. */
export type RefineGlint = 0 | 1 | 2 | 3;
export function refineGlint(level: number | null | undefined): RefineGlint {
  return Math.max(0, Math.min(3, Math.floor(Number(level) || 0) - 9)) as RefineGlint;
}
/** The tier of an equipment item from its id (`..._t3`); the few without that ending are tier 1. */
export function equipmentTierOf(itemId: string | null | undefined): number {
  return Number(/_t(\d+)$/.exec(itemId ?? '')?.[1] ?? 1);
}

export interface TownRosterEntry {
  characterId: string;
  name: string;
  selectedEmblem?: string | null;
  profileVersion?: number;
  level: number;
  appearance: CharacterAppearance | null;
  /** Body to render (null until the character went through the creator). */
  sex: Sex | null;
  heightCm: number | null;
  seed: number;
  online: boolean;
  sleeping: TownSleep | null;
  wakeFrom: TownWakeFrom | null;
  /** Last click-to-move (absent on older servers / lazy entries). */
  move?: TownMove | null;
  emote?: TownEmote | null;
  /** Server time the character entered this town (spawn effect); absent when unknown. */
  joinedAt?: number | null;
  /** Grows on every change of this entry's town state: a client keeps the highest one it saw. */
  rev?: number;
  lastSeenAt: string;
  /** Hand gear shown on the selected-player card (item ids; the client maps them to weapon types). */
  dominantHand?: 'right' | 'left';
  mainHandItemId?: string | null;
  offHandItemId?: string | null;
  /** Every visible slot's item (the 3D model wears them); absent on older servers. */
  equipment?: VisibleEquipment;
  /** Refinement of the visible slots (only refined ones); absent on older servers. */
  refinement?: VisibleRefinement;
  /** Tier of the visible pieces with an essence; absent on older servers. */
  essence?: VisibleEssence;
  /** Souls it holds (Necromastery): as many skulls circle it. Absent on older servers. */
  souls?: number;
  /** Buffs and debuffs still on it, drawn around it until each one's `until`. Absent on older servers. */
  statuses?: WornStatus[];
  /** Player shop bubble: set only with a shop title and an active Market listing; absent on older servers. */
  shop?: TownShop | null;
}

export interface TownShop {
  title: string;
  /** Epoch ms of the latest active listing expiry: the bubble hides on its own after it. */
  until: number;
}

export interface TownPose {
  x: number;
  z: number;
  /** Radians around Y; 0 faces +Z (atan2(dx, dz)). */
  facing: number;
  /** `stairs`: inside a deck's stair (not drawn). */
  state: 'walk' | 'idle' | 'sleep' | 'stairs' | TownEmoteKind;
  /** Height of the feet: the level's `y` (0 on the ground), in between while in the stairs. */
  y?: number;
  /** Navigation level (`TownDeck.id`); null = the ground. During `stairs`, the level being left until halfway, then the one ahead. */
  level?: string | null;
  /** `stairs` only: the levels being left and reached, and the time already spent inside. */
  stair?: { from: string | null; to: string | null; elapsedMs: number };
}
