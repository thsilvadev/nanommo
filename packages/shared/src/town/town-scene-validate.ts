import { TownNav, balconyContains, balconyStairsFoot, deckContains } from './town-nav';
import { TOWN_FAUNA_SPECIES } from './town-fauna';
import { buildingContains, buildingDoorFacesCamera, buildingOf } from './town-building';
import {
  TOWN_DECK_PROP_KINDS, TOWN_DECOR_KINDS, TOWN_DECOR_LOW_KINDS, TOWN_GIANT_TREE_VARIANTS, TOWN_HOUSE_VARIANTS, TOWN_PARAPET_MAX_HEIGHT, TOWN_PAVED_PATTERNS, TOWN_TABLE_SET_VARIANTS, TOWN_GROUND_PATTERNS, TOWN_OBSTACLE_KINDS, TOWN_WANDERER_NPC_IDS,
  type TownDecor, type TownSceneDef,
} from './town-scene.types';

export const TOWN_MIN_FREE_CELLS = 2500;
export const TOWN_MIN_POIS = 16;
/** Every NPC stands within this distance of a POI, so players "go to the NPC". */
export const TOWN_NPC_POI_MAX_DIST = 3;

interface MapsCatalogLike { maps?: { id: string; type?: string; npcIds?: string[] }[] }

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Validates `town_scenes.json` against `maps.json`. Returns human-readable
 * errors (empty when valid). Shared by the API boot (DataService), the
 * catalogue validator script and the contract tests.
 */
export interface ValidateTownScenesOptions {
  /** NPC ids that give quests (quests.json giverNpcId); only they may stand in a building. Omitted: that rule is skipped. */
  questGiverIds?: ReadonlySet<string>;
  /** Item ids of items.json; fauna `follows.itemId` must be one. Omitted: that rule is skipped. */
  itemIds?: ReadonlySet<string>;
}

export function validateTownScenes(
  catalog: unknown,
  mapsCatalog: MapsCatalogLike | null | undefined,
  opts: ValidateTownScenesOptions = {},
): string[] {
  const errors: string[] = [];
  const towns = (catalog as { towns?: TownSceneDef[] } | null)?.towns;
  if (!Array.isArray(towns)) return ['town_scenes.json must define a towns array'];
  const maps = new Map((mapsCatalog?.maps ?? []).map(m => [m.id, m]));
  const seen = new Set<string>();

  for (const def of towns) {
    const id = def?.mapId;
    const at = `town scene ${id}`;
    if (!id || seen.has(id)) { errors.push(`Duplicate or missing town scene mapId: ${id}`); continue; }
    seen.add(id);
    const map = maps.get(id);
    if (!map) { errors.push(`${at}: mapId does not exist in maps.json`); continue; }
    if (map.type !== 'town') errors.push(`${at}: map is not a town`);
    if (!Number.isInteger(def.size?.w) || !Number.isInteger(def.size?.h) || def.size.w < 8 || def.size.h < 8) {
      errors.push(`${at}: size must be integer w/h >= 8`);
      continue;
    }
    const badObstacle = (def.obstacles ?? []).find(o => !TOWN_OBSTACLE_KINDS.includes(o?.kind) || !isNum(o.x) || !isNum(o.z)
      || (o.kind === 'giant_tree' && o.variant !== undefined && !(TOWN_GIANT_TREE_VARIANTS as readonly unknown[]).includes(o.variant))
      || (o.kind === 'table_set' && o.variant !== undefined && !(TOWN_TABLE_SET_VARIANTS as readonly unknown[]).includes(o.variant))
      || (o.kind === 'house' && o.variant !== undefined && !(TOWN_HOUSE_VARIANTS as readonly unknown[]).includes(o.variant))
      || (o.kind === 'banner' && ((o.variant !== undefined && !isHex(o.variant)) || o.w !== undefined || o.d !== undefined))
      || (o.availableUntil !== undefined && !Number.isFinite(Date.parse(o.availableUntil)))
      || (o.kind === 'city_wall' && o.variant !== undefined && o.variant !== 'gate')
      || (o.towers !== undefined && typeof o.towers !== 'boolean' && o.towers !== 'start' && o.towers !== 'end')
      || (o.roofColor !== undefined && !isHex(o.roofColor))
      || (o.front !== undefined && !['n', 's', 'e', 'w'].includes(o.front))
      || (o.flowerBoxes !== undefined && typeof o.flowerBoxes !== 'boolean')
      || (o.kind === 'balcony' && (!isNum(o.w) || !isNum(o.d) || !isNum(o.height) || !['n', 's', 'e', 'w'].includes(o.stairs as string))));
    if (!Array.isArray(def.obstacles) || badObstacle) { errors.push(`${at}: invalid obstacle ${JSON.stringify(badObstacle)}`); continue; }
    const badWall = def.obstacles.find(o => (o.kind === 'city_wall' || o.kind === 'parapet')
      && (!isNum(o.w) || !isNum(o.d) || o.w <= 0 || o.d <= 0 || (o.height !== undefined && (!isNum(o.height) || o.height <= 0))
        || (o.kind === 'parapet' && (o.height ?? 0) > TOWN_PARAPET_MAX_HEIGHT)));
    if (badWall) {
      errors.push(`${at}: ${badWall.kind} at (${badWall.x},${badWall.z}) needs w and d > 0${badWall.kind === 'parapet' ? ` and a height <= ${TOWN_PARAPET_MAX_HEIGHT}` : ''}`);
      continue;
    }
    const groundErrors = (ground: TownSceneDef['ground'] | undefined, label: string) => {
      const mix = ground?.mix;
      if (mix != null && (typeof mix.color !== 'string' || typeof mix.accent !== 'string' || !isNum(mix.coverage) || mix.coverage < 0 || mix.coverage > 1)) {
        errors.push(`${at}: ${label}.mix needs color, accent and a coverage in 0..1`);
      }
      if (ground?.edge != null && typeof ground.edge !== 'string') errors.push(`${at}: ${label}.edge must be a colour`);
      const sq = ground?.square;
      if (sq != null) {
        const half = isNum(sq.side) ? sq.side / 2 : 0;
        // Rotated square: its bounding half-extent (|cos|+|sin|) * half must stay inside the town.
        const rad = isNum(sq.rot) ? (sq.rot * Math.PI) / 180 : 0;
        const reach = half * (Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad)));
        if (!isNum(sq.cx) || !isNum(sq.cz) || !isNum(sq.side) || sq.side <= 0 || !isNum(sq.rot) || sq.pattern !== 'herringbone'
          || !Array.isArray(sq.tones) || sq.tones.length !== 3 || !sq.tones.every(isHex)) {
          errors.push(`${at}: ${label}.square needs cx, cz, side > 0, rot, pattern herringbone and 3 hex tones`);
        } else if (sq.cx - reach < 0 || sq.cx + reach > def.size.w || sq.cz - reach < 0 || sq.cz + reach > def.size.h) {
          errors.push(`${at}: ${label}.square must lie inside the town`);
        }
        const curb = sq.curb;
        if (curb != null && (!isNum(curb.width) || curb.width <= 0 || curb.width > 1 || !isNum(curb.height) || curb.height <= 0 || curb.height > 0.4
          || !isHex(curb.color) || !isNum(curb.gap) || curb.gap < 0 || curb.gap >= sq.side)) {
          errors.push(`${at}: ${label}.square.curb needs width in (0, 1], height in (0, 0.4], a hex colour and a gap in [0, side)`);
        }
      }
      for (const paved of ground?.paved ?? []) {
        const poly = paved?.poly;
        if (!Array.isArray(poly) || poly.length < 3 || !poly.every(p => Array.isArray(p) && isNum(p[0]) && isNum(p[1]))
          || !(TOWN_PAVED_PATTERNS as readonly unknown[]).includes(paved.pattern)
          || !Array.isArray(paved.tones) || paved.tones.length !== 3 || !paved.tones.every(isHex)) {
          errors.push(`${at}: ${label}.paved needs a poly of >= 3 numeric points, pattern herringbone or cobble and 3 hex tones`);
        } else if (poly.some(([x, z]) => x < 0 || z < 0 || x > def.size.w || z > def.size.h)) {
          errors.push(`${at}: ${label}.paved polygon must lie inside the town`);
        }
      }
      for (const path of ground?.paths ?? []) {
        if (!Array.isArray(path?.points) || path.points.length < 2 || !path.points.every(p => Array.isArray(p) && isNum(p[0]))
          || !path.points.every(p => isNum(p[1])) || !isNum(path.width) || path.width <= 0 || !isHex(path.color)) {
          errors.push(`${at}: ${label}.paths needs >= 2 numeric points, a width > 0 and a hex color`);
        }
      }
    };
    const buildingErrors = validateBuildings(def, at);
    if (buildingErrors.length) { errors.push(...buildingErrors); continue; }
    groundErrors(def.ground, 'ground');
    if (def.decor != null) validateDecor(def.decor, def.size, at, errors, groundErrors);
    if (!isNum(def.spawn?.x) || !isNum(def.spawn?.z)) { errors.push(`${at}: spawn must have x/z`); continue; }

    const nav = new TownNav(def);
    const cell = (x: number, z: number) => Math.floor(z) * def.size.w + Math.floor(x);
    const free = (x: number, z: number) => !nav.blocked(Math.floor(x), Math.floor(z));
    if (nav.freeCellCount() < TOWN_MIN_FREE_CELLS) errors.push(`${at}: only ${nav.freeCellCount()} free cells (< ${TOWN_MIN_FREE_CELLS})`);
    if (!free(def.spawn.x, def.spawn.z)) errors.push(`${at}: spawn is blocked`);
    const reach = nav.reachableFrom(def.spawn.x, def.spawn.z);
    const deckErrors = validateDecks(def, at, nav, reach);
    errors.push(...deckErrors);

    for (const o of def.obstacles) {
      if (o.kind !== 'building') continue;
      let inside = false;
      const reachOut = Math.ceil(o.shape === 'round' ? o.r! : Math.hypot(o.w!, o.d!) / 2) + 1;
      for (let cz = Math.floor(o.z - reachOut); cz <= Math.ceil(o.z + reachOut) && !inside; cz++) {
        for (let cx = Math.floor(o.x - reachOut); cx <= Math.ceil(o.x + reachOut); cx++) {
          if (cx < 0 || cz < 0 || cx >= def.size.w || cz >= def.size.h) continue;
          if (buildingContains(o, cx + 0.5, cz + 0.5) && reach.has(cell(cx + 0.5, cz + 0.5))) { inside = true; break; }
        }
      }
      if (!inside) errors.push(`${at}: building ${o.id} has no interior cell reachable from spawn (check the door)`);
    }

    const pois = Array.isArray(def.pointsOfInterest) ? def.pointsOfInterest : [];
    if (pois.length < TOWN_MIN_POIS) errors.push(`${at}: ${pois.length} points of interest (< ${TOWN_MIN_POIS})`);
    const poiIds = new Set<string>();
    for (const poi of pois) {
      if (!poi?.id || poiIds.has(poi.id)) errors.push(`${at}: duplicate or missing POI id ${poi?.id}`);
      poiIds.add(poi?.id);
      if (!isNum(poi?.x) || !isNum(poi?.z) || !isNum(poi.radius) || poi.radius <= 0 || !isNum(poi.weight) || poi.weight <= 0) {
        errors.push(`${at}: POI ${poi?.id} needs numeric x/z and positive radius/weight`);
        continue;
      }
      if (poi.level != null) {
        const deck = (def.decks ?? []).find(d => d?.id === poi.level);
        if (!deck) errors.push(`${at}: POI ${poi.id} is on level ${poi.level}, which is not a deck of this town`);
        else if (!deckContains(deck, poi.x, poi.z) || !nav.walkableOn(deck.id, poi.x, poi.z, def.spawn.x, def.spawn.z)) {
          errors.push(`${at}: POI ${poi.id} does not lie on deck ${deck.id}`);
        }
        continue;
      }
      if (!free(poi.x, poi.z)) errors.push(`${at}: POI ${poi.id} is blocked`);
      else if (!reach.has(cell(poi.x, poi.z))) errors.push(`${at}: POI ${poi.id} is unreachable from spawn`);
    }

    const npcIds = new Set(map.npcIds ?? []);
    const spots = def.npcSpots ?? {};
    for (const npcId of npcIds) {
      // Wanderers walk (town-wander): a spot would draw a second, standing copy of them.
      if ((TOWN_WANDERER_NPC_IDS as readonly string[]).includes(npcId)) {
        if (spots[npcId]) errors.push(`${at}: NPC ${npcId} wanders (town-wander) and must have no npcSpot`);
        continue;
      }
      const spot = spots[npcId];
      if (!spot || !isNum(spot.x) || !isNum(spot.z) || !isNum(spot.facing)) { errors.push(`${at}: NPC ${npcId} has no npcSpot`); continue; }
      if (spot.y != null && (!isNum(spot.y) || spot.y < 0)) { errors.push(`${at}: NPC ${npcId} spot y must be a number >= 0`); continue; }
      if (isNum(spot.y) && spot.y > 0) {
        // Up on a balcony: the spot itself is blocked ground; players walk to the stairs foot.
        const balcony = def.obstacles.find(o => balconyContains(o, spot.x, spot.z));
        if (!balcony) { errors.push(`${at}: NPC ${npcId} is elevated (y=${spot.y}) but not on a balcony`); continue; }
        const foot = balconyStairsFoot(balcony);
        if (!free(foot.x, foot.z)) errors.push(`${at}: NPC ${npcId} balcony stairs foot is blocked`);
        else if (!reach.has(cell(foot.x, foot.z))) errors.push(`${at}: NPC ${npcId} balcony stairs foot is unreachable from spawn`);
        if (!pois.some(p => Math.hypot(p.x - foot.x, p.z - foot.z) <= TOWN_NPC_POI_MAX_DIST)) {
          errors.push(`${at}: NPC ${npcId} has no POI within ${TOWN_NPC_POI_MAX_DIST}u of its balcony stairs foot`);
        }
        continue;
      }
      if (spot.interior == null) {
        const hosting = def.obstacles.find(o => buildingContains(o, spot.x, spot.z));
        if (hosting) errors.push(`${at}: NPC ${npcId} stands inside building ${hosting.id} but its npcSpot has no interior tag`);
      }
      if (spot.interior != null) {
        const building = buildingOf(def, spot.interior);
        if (!building) errors.push(`${at}: NPC ${npcId} interior ${spot.interior} is not a building of this town`);
        else if (!buildingContains(building, spot.x, spot.z)) errors.push(`${at}: NPC ${npcId} spot is not inside building ${spot.interior}`);
        if (npcId === 'storage') errors.push(`${at}: NPC storage must stand outside (no interior)`);
        else if (opts.questGiverIds && !opts.questGiverIds.has(npcId)) {
          errors.push(`${at}: NPC ${npcId} is in building ${spot.interior} but gives no quest (only quest givers may be interior NPCs)`);
        }
      }
      if (!free(spot.x, spot.z)) errors.push(`${at}: NPC ${npcId} spot is blocked`);
      else if (!reach.has(cell(spot.x, spot.z))) errors.push(`${at}: NPC ${npcId} spot is unreachable from spawn`);
      if (!pois.some(p => Math.hypot(p.x - spot.x, p.z - spot.z) <= TOWN_NPC_POI_MAX_DIST)) {
        errors.push(`${at}: NPC ${npcId} has no POI within ${TOWN_NPC_POI_MAX_DIST}u`);
      }
    }
    for (const npcId of Object.keys(spots)) if (!npcIds.has(npcId)) errors.push(`${at}: npcSpot ${npcId} is not an NPC of this town`);
    errors.push(...validateFauna(def, at, free, (x, z) => reach.has(cell(x, z)), opts.itemIds));
  }
  return errors;
}

function validateFauna(
  def: TownSceneDef, at: string,
  free: (x: number, z: number) => boolean, reachable: (x: number, z: number) => boolean,
  itemIds: ReadonlySet<string> | undefined,
): string[] {
  const errors: string[] = [];
  if (def.fauna === undefined) return errors;
  if (!Array.isArray(def.fauna)) return [`${at}: fauna must be an array`];
  const ids = new Set<string>();
  for (const a of def.fauna) {
    const where = `${at}: fauna ${a?.id}`;
    if (typeof a?.id !== 'string' || !a.id) { errors.push(`${at}: a fauna entry needs an id`); continue; }
    if (ids.has(a.id)) errors.push(`${at}: duplicate fauna id ${a.id}`);
    ids.add(a.id);
    if (!(TOWN_FAUNA_SPECIES as readonly unknown[]).includes(a.species)) errors.push(`${where} has an unknown species ${a.species}`);
    const home = a.home;
    if (!isNum(home?.x) || !isNum(home?.z) || !isNum(home?.radius) || home.radius <= 0) {
      errors.push(`${where} home needs numeric x/z and a radius > 0`);
    } else if (!free(home.x, home.z)) errors.push(`${where} home (${home.x},${home.z}) is blocked (must be a free cell)`);
    else if (!reachable(home.x, home.z)) errors.push(`${where} home (${home.x},${home.z}) is unreachable from spawn`);
    if (a.pen != null) {
      if (!isNum(a.pen.x) || !isNum(a.pen.z)) errors.push(`${where} pen needs numeric x/z`);
      else if (a.pen.x >= 0 && a.pen.x <= def.size.w && a.pen.z >= 0 && a.pen.z <= def.size.h) {
        errors.push(`${where} pen (${a.pen.x},${a.pen.z}) must lie outside the walkable square`);
      }
    } else if (a.species === 'chicken') errors.push(`${where}: a chicken needs a pen to fly into`);
    if (a.follows == null && a.species === 'cat') errors.push(`${where}: a cat needs follows (the item it is drawn to)`);
    if ((a.species === 'macaw' || a.species === 'monkey') && (!Array.isArray(a.perches) || a.perches.length < 3)) {
      errors.push(`${where}: a ${a.species} needs at least 3 perches`);
    }
    if (a.follows != null) {
      if (typeof a.follows.itemId !== 'string' || !a.follows.itemId) errors.push(`${where} follows needs an itemId`);
      else if (itemIds && !itemIds.has(a.follows.itemId)) errors.push(`${where} follows ${a.follows.itemId}, which is not in items.json`);
    }
    if (a.perches !== undefined && (!Array.isArray(a.perches) || a.perches.some(p => !isNum(p?.x) || !isNum(p?.z) || !isNum(p?.y) || p.y < 0))) {
      errors.push(`${where} perches need numeric x/z and y >= 0`);
    }
    if (a.pair !== undefined && typeof a.pair !== 'boolean') errors.push(`${where} pair must be a boolean`);
  }
  return errors;
}

function validateDecks(def: TownSceneDef, at: string, nav: TownNav, reach: Set<number>): string[] {
  const errors: string[] = [];
  if (def.decks === undefined) return errors;
  if (!Array.isArray(def.decks)) return [`${at}: decks must be an array`];
  const ids = new Set<string>();
  const point = (p: unknown): p is { x: number; z: number } => isNum((p as { x?: unknown })?.x) && isNum((p as { z?: unknown })?.z);
  for (const deck of def.decks) {
    const where = `${at}: deck ${deck?.id}`;
    if (typeof deck?.id !== 'string' || !deck.id) { errors.push(`${at}: a deck needs an id`); continue; }
    if (ids.has(deck.id)) errors.push(`${where} has a duplicate id`);
    ids.add(deck.id);
    if (!isNum(deck.y) || deck.y <= 0) errors.push(`${where} needs a y > 0`);
    if (!Array.isArray(deck.rects) || deck.rects.length === 0) { errors.push(`${where} needs at least one rect`); continue; }
    for (const r of deck.rects) {
      if (!isNum(r?.x) || !isNum(r?.z) || !isNum(r?.w) || !isNum(r?.d) || r.w <= 0 || r.d <= 0) errors.push(`${where} rect needs numeric x/z and w/d > 0`);
      else if (r.x < 0 || r.z < 0 || r.x + r.w > def.size.w || r.z + r.d > def.size.h) errors.push(`${where} rect must lie inside the town`);
    }
    if ((deck.noStop ?? []).some(poly => !Array.isArray(poly) || poly.length < 3 || !poly.every(p => Array.isArray(p) && isNum(p[0]) && isNum(p[1])))) {
      errors.push(`${where} noStop needs polygons of >= 3 numeric points`);
      continue;
    }
    for (const prop of deck.props ?? []) {
      if (!(TOWN_DECK_PROP_KINDS as readonly unknown[]).includes(prop?.kind) || !isNum(prop?.x) || !isNum(prop?.z) || (prop.rot !== undefined && !isNum(prop.rot))) {
        errors.push(`${where} has an invalid prop ${JSON.stringify(prop)}`);
      }
    }
    const stair = deck.stair;
    if (!point(stair?.door) || !point(stair?.landing) || !isNum(stair?.ms) || stair.ms <= 0) { errors.push(`${where} stair needs a door, a landing and ms > 0`); continue; }
    const { door, landing } = stair;
    if (nav.blocked(Math.floor(door.x), Math.floor(door.z)) || !reach.has(Math.floor(door.z) * def.size.w + Math.floor(door.x))) {
      errors.push(`${where} stair door (${door.x},${door.z}) must be a free ground cell reachable from spawn`);
    }
    if (!deckContains(deck, landing.x, landing.z) || !nav.walkableOn(deck.id, landing.x, landing.z, def.spawn.x, def.spawn.z)) {
      errors.push(`${where} stair landing (${landing.x},${landing.z}) must lie inside the deck`);
    }
  }
  return errors;
}

function validateBuildings(def: TownSceneDef, at: string): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const o of def.obstacles) {
    if (o.kind !== 'building') continue;
    const where = `${at}: building ${o.id}`;
    if (typeof o.id !== 'string' || !o.id) errors.push(`${at}: building at (${o.x},${o.z}) needs an id`);
    else if (ids.has(o.id)) errors.push(`${where} has a duplicate id`);
    else ids.add(o.id);
    if (o.shape !== 'rect' && o.shape !== 'round') errors.push(`${where} shape must be rect or round`);
    else if (o.shape === 'round' ? !isNum(o.r) || o.r <= 0 : !isNum(o.w) || !isNum(o.d) || o.w <= 0 || o.d <= 0) {
      errors.push(`${where} needs ${o.shape === 'round' ? 'r' : 'w and d'} > 0`);
    }
    if (!isNum(o.wallHeight) || o.wallHeight <= 0) errors.push(`${where} needs a wallHeight > 0`);
    if (o.wallThickness != null && (!isNum(o.wallThickness) || o.wallThickness <= 0)) errors.push(`${where} wallThickness must be > 0`);
    if (!isNum(o.door?.angleDeg) || !isNum(o.door?.width) || o.door.width <= 0) errors.push(`${where} needs a door { angleDeg, width > 0 }`);
    else if (!buildingDoorFacesCamera(o)) errors.push(`${where} door must face screen-south (angleDeg within 45 deg of 45), got ${o.door.angleDeg}`);
  }
  return errors;
}

function validateDecor(
  decor: TownDecor,
  size: { w: number; h: number },
  at: string,
  errors: string[],
  groundErrors: (ground: TownSceneDef['ground'] | undefined, label: string) => void,
): void {
  const skirt = decor.skirt;
  if (!isNum(skirt?.extent) || skirt.extent < 64) errors.push(`${at}: decor.skirt.extent must be >= 64`);
  if (typeof skirt?.fadeTo !== 'string') errors.push(`${at}: decor.skirt.fadeTo must be a colour`);
  if (!skirt?.ground || typeof skirt.ground.base !== 'string' || typeof skirt.ground.accent !== 'string'
    || !(TOWN_GROUND_PATTERNS as readonly string[]).includes(skirt.ground.pattern)) {
    errors.push(`${at}: decor.skirt.ground needs base, accent and a valid pattern`);
  } else groundErrors(skirt.ground, 'decor.skirt.ground');
  for (const region of skirt?.regions ?? []) {
    if (!Array.isArray(region?.poly) || region.poly.length < 3 || !region.poly.every(p => Array.isArray(p) && isNum(p[0]) && isNum(p[1])) || !isHex(region.color)) {
      errors.push(`${at}: decor.skirt.regions need a poly of >= 3 numeric points and a hex color`);
    }
  }

  const inside = (x: number, z: number) => x >= 0 && x <= size.w && z >= 0 && z <= size.h;
  const lowOnly = (kind: string) => TOWN_DECOR_LOW_KINDS.includes(kind);
  const knownKind = (kind: string, where: string) => {
    if (!TOWN_DECOR_KINDS.includes(kind)) errors.push(`${at}: ${where} has unknown decor kind ${kind}`);
  };

  for (const zone of decor.zones ?? []) {
    const where = `decor zone ${zone?.id}`;
    const shape = zone?.shape as { poly?: [number, number][]; ring?: { inner: number; outer: number } } | undefined;
    const scatter = Array.isArray(zone?.scatter) ? zone.scatter : [];
    if (shape?.poly) {
      if (!Array.isArray(shape.poly) || shape.poly.length < 3) errors.push(`${at}: ${where} poly needs at least 3 points`);
      else {
        const bad = shape.poly.find(p => !Array.isArray(p) || !isNum(p[0]) || !isNum(p[1]));
        if (bad) errors.push(`${at}: ${where} has an invalid poly point`);
        else {
          const hit = shape.poly.find(p => inside(p[0], p[1]));
          if (hit && scatter.some(sc => !lowOnly(sc.kind))) {
            errors.push(`${at}: ${where} has a point inside the square (${hit[0]},${hit[1]}) but scatters non-low kinds`);
          }
        }
      }
    } else if (shape?.ring) {
      if (!isNum(shape.ring.inner) || !isNum(shape.ring.outer) || shape.ring.inner < 0 || shape.ring.outer <= shape.ring.inner) {
        errors.push(`${at}: ${where} ring needs 0 <= inner < outer`);
      }
    } else errors.push(`${at}: ${where} needs a poly or ring shape`);
    for (const sc of scatter) {
      knownKind(sc?.kind, where);
      if (!isNum(sc?.density) || sc.density <= 0 || sc.density > 0.2) errors.push(`${at}: ${where} density must be in (0, 0.2]`);
      if (!Array.isArray(sc?.scale) || !isNum(sc.scale[0]) || !isNum(sc.scale[1]) || sc.scale[0] > sc.scale[1]) {
        errors.push(`${at}: ${where} scale must be [min, max] with min <= max`);
      }
    }
  }
  for (const prop of decor.props ?? []) {
    const where = `decor prop ${prop?.kind}`;
    knownKind(prop?.kind, where);
    if (!isNum(prop?.x) || !isNum(prop?.z)) errors.push(`${at}: ${where} needs numeric x/z`);
    else if (inside(prop.x, prop.z) && !lowOnly(prop.kind)) {
      errors.push(`${at}: ${where} at (${prop.x},${prop.z}) is inside the square (only low kinds allowed)`);
    }
    if (prop?.to !== undefined && (!Array.isArray(prop.to) || prop.to.length !== 2 || !prop.to.every(isNum))) errors.push(`${at}: ${where} to must be [x, z]`);
    if (prop?.heights !== undefined && (!Array.isArray(prop.heights) || prop.heights.length !== 2 || !prop.heights.every(h => isNum(h) && h > 0))) {
      errors.push(`${at}: ${where} heights must be two positive numbers`);
    }
  }
}
