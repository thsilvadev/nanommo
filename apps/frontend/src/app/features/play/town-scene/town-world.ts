/**
 * Builds a town from its catalogue entry: ground, obstacle primitives, lights
 * and fog. The same obstacle list is rasterised by the shared TownNav, so what
 * you see is what blocks.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Mulberry32, TOWN_STAIRS_LENGTH, obstacleRadius, type TownDeck, type TownObstacle, type TownSceneDef } from '@nanommo/shared';
import { TOWN_MEADOW, buildTownDecor, groundCanvasTexture } from './town-decor';
import { applyMeadow } from '../../../shared/scenery/meadow-shader';
import { buildPaths, buildPaved, buildSquare, buildSquareCurb } from './town-paving';
import { makeFadeable } from './town-fade';
import { EMBER_EMITTER_MIN_R, TownEmbers } from './town-embers';
import { BUILDING_BRAZIER_LIGHT, CHURCH_BELL_PIVOT, buildBuilding, buildingFadeMaterials } from './town-buildings';
import { churchBellAngle } from './church-bell';
import { buildChristmasTree } from './town-christmas-tree';
import { buildWaystone } from './town-waystone';
import { sceneryGeometry } from '../../../shared/scenery/scenery-geometry';
import { ARENA_TRUNK_HEIGHT_M } from '../arena/arena-prop-layout';

/** Sierra's well pinwheel: a toy on a stick above the roof, its top at this height (m); the bunting leaves from it. */
export const WELL_PINWHEEL_HEIGHT_M = 4.4;
export const WELL_PINWHEEL = 'well-pinwheel';
const WELL_PINWHEEL_COLORS = ['#e8524a', '#f2c230', '#3f8fdc', '#4cb86a'];
/** Spin (rad) at a moment: a steady turn with a slow gust on top, one deterministic function of the clock. */
export function pinwheelAngle(nowMs: number): number {
  return nowMs * 0.0042 + 2.2 * Math.sin(nowMs / 2900) + 0.8 * Math.sin(nowMs / 1170);
}

export interface TownWorld {
  group: THREE.Group;
  lights: THREE.Light[];
  /** The one light that casts shadows (sun, moon or the Aramaia sunshaft). */
  mainLight: THREE.DirectionalLight | THREE.SpotLight | null;
  fog: THREE.Fog;
  background: THREE.Color;
  /**
   * Tall obstacles that dim when they hide your character (town-fade), each with its world box and own materials.
   * A `building` has one entry with only its roof and wall-front materials, tagged with its `buildingId`
   * (the interiors' reveal composes with the occlusion fade per building).
   */
  fadeables: Array<{ box: THREE.Box3; materials: THREE.Material[]; buildingId?: string }>;
  /** A church whose bell strikes the hours (church-bell.ts): the runtime reports the strikes for the sound. */
  hasChurchBell: boolean;
  /** `city_wall` objects: a click raycasts them first (their `wall-top` walkway is a deck in Caelum). */
  walls: THREE.Object3D[];
  /** Fine-patterned textures (the paved square) that should sample at the renderer's max anisotropy. */
  anisotropic: THREE.Texture[];
  /** Animates what moves on its own (campfire flames), from the shared clock. */
  update(nowMs: number): void;
  dispose(): void;
}

const SHADOW_MAP_SIZE = 1024;
/** Obstacle kinds that dim when they stand between the camera and your character (spec §5.2). */
/** Tall obstacles: the close-up camera hides one standing in front of the characters (low props stay drawn). */
export const CLOSE_UP_HIDDEN_KINDS: ReadonlySet<string> = new Set(['house', 'hut', 'tower', 'pillar', 'pyramid_wall', 'balcony', 'tree', 'tall_tree', 'giant_tree', 'building', 'shed', 'christmas_tree', 'waystone']);
/** Obstacles that dither see-through while they hide your character: the tall ones and Sierra's well. */
const FADEABLE_KINDS: ReadonlySet<string> = new Set([...CLOSE_UP_HIDDEN_KINDS, 'well']);
/** A shed's roof overhangs its (blocking) footprint by this much at the front: the smith stands under it. */
export const SHED_OVERHANG_M = 1.8;
/** How far past the walkable square the shadow box reaches when a town has decor. */
const DECOR_SHADOW_MARGIN_M = 8;
/** Point lights sit this high; a campfire's own light sits lower, among the flames. */
const POINT_LIGHT_HEIGHT = 3;
const CAMPFIRE_LIGHT_HEIGHT = 1.2;
/** A campfire light's distance decay: softer than other point lights, so a big fire's warmth reaches far without burning the middle. */
const CAMPFIRE_LIGHT_DECAY = 1;
/** From this radius a campfire is a bonfire: its light sits high (2 × r) to cover the clearing. */
const BONFIRE_MIN_R = 3;
/** A campfire's default radius (TownNav); flames, stones, logs and the light's height scale by r / this. */
const DEFAULT_CAMPFIRE_R = 1.2;

/** Campfire flicker (0.7..1): same clock in, same light out, on every client. */
export function campfireFlicker(nowMs: number): number {
  return 0.85 + 0.15 * Math.sin(nowMs * 0.011) * Math.sin(nowMs * 0.0047 + 1.3);
}

interface Palette { wall: string; roof: string; wood: string; leaf: string; stone: string; thatch: string; cloth: string; water: string }

const PALETTES: Record<TownSceneDef['lighting']['preset'], Palette> = {
  // Moonlit: cooler, bluer greys (the campfire's warm light paints the centre back).
  night: { wall: '#8a93a8', roof: '#46426a', wood: '#54483e', leaf: '#2a5240', stone: '#767f96', thatch: '#80775c', cloth: '#6e5a8e', water: '#3a6aaa' },
  day: { wall: '#d8c39a', roof: '#a8553a', wood: '#7a5636', leaf: '#5f9a3e', stone: '#9a9487', thatch: '#c9a85e', cloth: '#c96a4a', water: '#5aa0d8' },
  dusk: { wall: '#b08a5e', roof: '#7a5a34', wood: '#6a4a2c', leaf: '#3f6a2e', stone: '#8a7f6e', thatch: '#b8954e', cloth: '#a8543a', water: '#4a7aa0' },
  sunshaft: { wall: '#8f7a5a', roof: '#6e5c44', wood: '#5a4632', leaf: '#4a6a34', stone: '#8a785c', thatch: '#9a8450', cloth: '#8a4a32', water: '#3a6a80' },
};

export function buildTownWorld(def: TownSceneDef): TownWorld {
  const group = new THREE.Group();
  group.name = `town:${def.mapId}`;
  const owned: Array<{ dispose(): void }> = [];
  const palette = PALETTES[def.lighting.preset] ?? PALETTES.day;
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const key = color + JSON.stringify(extra);
    let m = materials.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, flatShading: true, ...extra }); materials.set(key, m); owned.push(m); }
    return m;
  };
  const geo = <T extends THREE.BufferGeometry>(g: T) => { owned.push(g); return g; };

  // Ground.
  const groundTexture = groundCanvasTexture(def);
  owned.push(groundTexture);
  const ground = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(def.size.w, def.size.h)),
    new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 1, metalness: 0 }),
  );
  owned.push(ground.material as THREE.Material);
  if (def.ground.pattern === 'meadow') applyMeadow(ground.material as THREE.Material, TOWN_MEADOW, { worldSpace: true });
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(def.size.w / 2, 0, def.size.h / 2);
  ground.receiveShadow = true;
  ground.name = 'ground';
  group.add(ground);

  // Grass blended over the ground (one texture for the whole town, drawn just above it).
  const mixTexture = groundMixTexture(def);
  if (mixTexture) {
    owned.push(mixTexture);
    const mixMaterial = new THREE.MeshStandardMaterial({
      map: mixTexture, transparent: true, roughness: 1, metalness: 0, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    owned.push(mixMaterial);
    const overlay = new THREE.Mesh(geo(new THREE.PlaneGeometry(def.size.w, def.size.h)), mixMaterial);
    overlay.rotation.x = -Math.PI / 2;
    overlay.position.set(def.size.w / 2, 0.01, def.size.h / 2);
    overlay.receiveShadow = true;
    overlay.userData['noShadow'] = true;
    overlay.name = 'ground-mix';
    group.add(overlay);
  }

  // The ground darkening towards the square's border (Kwaiouá), lit like the ground, one texture for the whole square.
  const edgeTexture = groundEdgeTexture(def);
  if (edgeTexture) {
    owned.push(edgeTexture);
    const edgeMaterial = new THREE.MeshStandardMaterial({
      map: edgeTexture, transparent: true, roughness: 1, metalness: 0, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    owned.push(edgeMaterial);
    const edge = new THREE.Mesh(geo(new THREE.PlaneGeometry(def.size.w, def.size.h)), edgeMaterial);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(def.size.w / 2, 0.015, def.size.h / 2);
    edge.receiveShadow = true;
    edge.userData['noShadow'] = true;
    edge.name = 'ground-edge';
    group.add(edge);
  }

  // A paved square and dirt paths over the ground (Sierra): the paving texture takes the renderer's anisotropy (town-runtime).
  const anisotropic: THREE.Texture[] = [];
  if (def.ground.paths?.length) {
    const paths = buildPaths(def.ground.paths);
    owned.push(paths.geometry, paths.material as THREE.Material);
    group.add(paths);
  }
  if (def.ground.paved?.length) {
    const paved = buildPaved(def.ground.paved);
    owned.push(paved);
    anisotropic.push(...paved.textures);
    group.add(paved.group);
  }
  if (def.ground.square) {
    const square = buildSquare(def.ground.square);
    const squareMap = (square.material as THREE.MeshStandardMaterial).map!;
    owned.push(square.geometry, square.material as THREE.Material, squareMap);
    anisotropic.push(squareMap);
    group.add(square);
    const curb = buildSquareCurb(def.ground.square);
    if (curb) {
      owned.push(curb.geometry, curb.material as THREE.Material);
      group.add(curb);
    }
  }

  // Decor (visual only): the skirt of ground beyond the square and the scenery round it. Towns without it are unchanged.
  let decorUpdate: ((nowMs: number) => void) | null = null;
  if (def.decor) {
    const decor = buildTownDecor(def);
    owned.push(decor);
    group.add(decor.group);
    decorUpdate = decor.update;
  }

  const animators: Animator[] = [];
  let hasChurchBell = false;
  const own = <T extends { dispose(): void }>(item: T) => { owned.push(item); return item; };
  const fadeables: TownWorld['fadeables'] = [];
  const walls: THREE.Object3D[] = [];
  for (const obstacle of def.obstacles) {
    // A fadeable obstacle draws with its own clones of the cached materials, so fading one house never fades its look-alikes.
    // A building clones only its roof and wall-front materials itself (town-buildings), so it skips the generic clones.
    const building = obstacle.kind === 'building';
    const fadeable = FADEABLE_KINDS.has(obstacle.kind) && !building;
    const clones = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const obstacleMat: MatFn = !fadeable ? mat : (color, extra) => {
      const shared = mat(color, extra);
      let clone = clones.get(shared);
      if (!clone) { clone = own(shared.clone()); makeFadeable(clone); clones.set(shared, clone); }
      return clone;
    };
    const object = buildObstacle(obstacle, palette, obstacleMat, geo, own, animators, { x: def.size.w / 2, z: def.size.h / 2 });
    // Fewer draw calls: the obstacle's static meshes merge per material (and building part).
    if (MERGED_KINDS.has(obstacle.kind)) mergeStaticMeshes(object, geo);
    const churchBell = object.getObjectByName(CHURCH_BELL_PIVOT);
    if (churchBell) {
      hasChurchBell = true;
      animators.push((now) => { churchBell.rotation.x = churchBellAngle(now); });
    }
    object.position.set(obstacle.x, 0, obstacle.z);
    // TownNav maps world offsets to local with R(+rot); three's rotation.y = +rot is the inverse map, so mesh and grid agree.
    object.rotation.y = ((obstacle.rot ?? 0) * Math.PI) / 180;
    object.traverse(child => { if ((child as THREE.Mesh).isMesh && !child.userData['noShadow']) { child.castShadow = true; child.receiveShadow = true; } });
    group.add(object);
    if (obstacle.kind === 'city_wall') walls.push(object);
    if (fadeable) {
      object.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(object);
      // A cone barely fills its box: the whole box would fade the tree for anyone just standing beside it.
      if (obstacle.kind === 'christmas_tree') box.expandByVector(new THREE.Vector3((box.min.x - box.max.x) * 0.2, 0, (box.min.z - box.max.z) * 0.2));
      fadeables.push({ box, materials: [...clones.values()] });
    } else if (building && FADEABLE_KINDS.has('building')) {
      object.updateMatrixWorld(true);
      fadeables.push({ box: new THREE.Box3().setFromObject(object), materials: buildingFadeMaterials(object), buildingId: obstacle.id });
    }
  }

  for (const deck of def.decks ?? []) {
    const details = deckDetails(def, deck, mat, geo);
    details.castShadow = details.receiveShadow = true;
    group.add(details);
  }

  // Lights.
  const lights: THREE.Light[] = [];
  const l = def.lighting;
  // Floor keeps characters near dark edges (Aramaia) readable; the catalogue's relative darkness still shows.
  const ambient = new THREE.HemisphereLight(l.ambient, def.ground.accent, Math.max(0.4, l.ambientIntensity * 2.2));
  lights.push(ambient);
  let mainLight: TownWorld['mainLight'] = null;
  if (l.sun) {
    const sun = new THREE.DirectionalLight(l.sun.color, l.sun.intensity * 2);
    const dir = new THREE.Vector3(...l.sun.dir).normalize();
    const center = new THREE.Vector3(def.size.w / 2, 0, def.size.h / 2);
    sun.position.copy(center).addScaledVector(dir, -60);
    sun.target.position.copy(center);
    // With decor, the shadow box widens only to the square + DECOR_SHADOW_MARGIN_M (corner to corner,
    // as the box turns with the sun): far decor gets no shadow, and the 1024 map keeps its detail.
    const half = def.decor
      ? (Math.max(def.size.w, def.size.h) / 2 + DECOR_SHADOW_MARGIN_M) * Math.SQRT2
      : Math.max(def.size.w, def.size.h) * 0.75;
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 160 });
    lights.push(sun);
    group.add(sun.target);
    mainLight = sun;
  }
  if (l.spot) {
    const spot = new THREE.SpotLight(l.spot.color, l.spot.intensity * 400, l.spot.height * 3, (l.spot.angleDeg * Math.PI) / 180, 0.65, 1.4);
    spot.position.set(l.spot.x, l.spot.height, l.spot.z);
    spot.target.position.set(l.spot.x, 0, l.spot.z);
    group.add(spot.target);
    lights.push(spot);
    mainLight = mainLight ?? spot;
  }
  // A catalogue point light standing on a campfire becomes that fire's flickering light.
  const campfires = def.obstacles.filter(o => o.kind === 'campfire');
  const flickering: Array<{ light: THREE.PointLight; base: number }> = [];
  for (const p of l.points) {
    const fire = campfires.find(o => Math.hypot(o.x - p.x, o.z - p.z) <= (obstacleRadius(o) ?? 1));
    // A campfire's light falls off softly (spec §6: the bonfire lights most of the town), other point lights as before.
    const point = new THREE.PointLight(p.color, p.intensity * 25, p.range, fire ? CAMPFIRE_LIGHT_DECAY : 1.6);
    // A bonfire's light sits high over its tall flames (2 × its radius): from low down it would only graze the
    // ground and never reach the square's edge; from up there it falls on the whole clearing.
    const fireR = fire ? (obstacleRadius(fire) ?? DEFAULT_CAMPFIRE_R) : 0;
    point.position.set(p.x, fire ? Math.max(CAMPFIRE_LIGHT_HEIGHT, fireR >= BONFIRE_MIN_R ? fireR * 2 : CAMPFIRE_LIGHT_HEIGHT) : POINT_LIGHT_HEIGHT, p.z);
    // Only the main light (sun/moon/sunshaft) casts shadows; a campfire's light never does.
    point.castShadow = false;
    if (fire) { point.name = 'campfire-light'; flickering.push({ light: point, base: point.intensity }); }
    lights.push(point);
  }
  // A building's brazier light shares the campfire flicker (it already lives in the building's group).
  group.traverse(child => { if (child.name === BUILDING_BRAZIER_LIGHT) flickering.push({ light: child as THREE.PointLight, base: (child as THREE.PointLight).intensity }); });
  const flames: THREE.Object3D[] = [];
  group.traverse(child => { if (child.name === 'flame') flames.push(child); });
  if (mainLight) {
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    mainLight.shadow.bias = -0.0015;
  }
  for (const light of lights) group.add(light);

  const fog = new THREE.Fog(def.fog.color, def.fog.near, def.fog.far);
  const background = new THREE.Color(def.fog.color);
  return {
    group, lights, mainLight, fog, background, fadeables, walls, anisotropic, hasChurchBell,
    update: (nowMs: number) => {
      const k = campfireFlicker(nowMs);
      for (const f of flickering) f.light.intensity = f.base * k;
      for (const [i, flame] of flames.entries()) {
        flame.scale.y = campfireFlicker(nowMs + i * 173);
        flame.rotation.y = Math.sin(nowMs * 0.003 + i * 2.1) * 0.35;
        flame.rotation.z = Math.sin(nowMs * 0.0042 + i * 1.3) * 0.08;
      }
      for (const animate of animators) animate(nowMs);
      decorUpdate?.(nowMs);
    },
    dispose: () => {
      for (const item of owned) item.dispose();
      for (const light of lights) (light as THREE.Light & { shadow?: THREE.LightShadow }).shadow?.map?.dispose();
    },
  };
}

type MatFn = (color: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
type GeoFn = <T extends THREE.BufferGeometry>(g: T) => T;
type OwnFn = <T extends { dispose(): void }>(item: T) => T;
/** Moves part of an obstacle from the shared clock (same input, same pose on every client). */
type Animator = (nowMs: number) => void;

const GOLDEN = 0.6180339887;
const frac = (v: number) => v - Math.floor(v);

/** Light streaks on transparent blue: scrolled to make water move. */
function waterTexture(color: string | null): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  if (color) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
  } else {
    // Falling streams: soft vertical bands on transparent.
    for (let x = 0; x < size; x += 8) {
      const band = ctx.createLinearGradient(x, 0, x + 8, 0);
      band.addColorStop(0, 'rgba(190,225,255,0)');
      band.addColorStop(0.5, 'rgba(190,225,255,0.85)');
      band.addColorStop(1, 'rgba(190,225,255,0)');
      ctx.fillStyle = band;
      ctx.fillRect(x, 0, 8, size);
    }
  }
  const rng = new Mulberry32('town:water');
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 14; i++) {
    ctx.lineWidth = 1 + rng.next() * 2;
    const x = rng.next() * size;
    const y = rng.next() * size;
    const len = 8 + rng.next() * 18;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 3, y + len / 2, x, y + len);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, y = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.y = y;
  return m;
}

/** Low-poly primitive per obstacle kind (footprint = the one TownNav blocks). */
function buildObstacle(o: TownObstacle, p: Palette, mat: MatFn, geo: GeoFn, own: OwnFn, animators: Animator[], centre: { x: number; z: number } = { x: 36, z: 36 }): THREE.Object3D {
  // A building is its own model (walls, door gap, roof, interior); `mat` is the shared cache here (no generic clones).
  if (o.kind === 'building') return buildBuilding(o, { mat, geo, own, palette: p });
  const g = new THREE.Group();
  g.name = `obstacle:${o.kind}`;
  const r = obstacleRadius(o) ?? 1;
  const w = o.w ?? r * 2;
  const d = o.d ?? r * 2;
  switch (o.kind) {
    case 'tree':
    case 'tall_tree': {
      const h = o.height ?? (o.kind === 'tall_tree' ? 12 : 5);
      const trunkH = h * (o.kind === 'tall_tree' ? 0.55 : 0.4);
      g.add(mesh(geo(new THREE.CylinderGeometry(r * 0.22, r * 0.32, trunkH, 6)), mat(p.wood), trunkH / 2));
      const crown = o.kind === 'tall_tree'
        ? geo(new THREE.ConeGeometry(r * 2.1, h - trunkH + 1, 7))
        : geo(new THREE.IcosahedronGeometry(r * 1.6, 0));
      g.add(mesh(crown, mat(p.leaf), trunkH + (h - trunkH) / 2));
      break;
    }
    case 'christmas_tree': {
      g.add(buildChristmasTree(r, o.height ?? 5.2, mat, geo, animators));
      break;
    }
    case 'waystone': {
      g.add(buildWaystone(r, o.height ?? 3.6, mat, geo, animators));
      break;
    }
    case 'giant_tree': {
      g.add(giantTree(o, mat, geo));
      break;
    }
    case 'fountain': {
      nobleFountain(g, r, p, mat, geo, own, animators);
      break;
    }
    case 'city_wall': {
      cityWall(g, o, w, d, centre, mat, geo);
      break;
    }
    case 'parapet': {
      // A low, wide wall with a lighter capstone overhanging both faces: its top reads from the camera.
      const h = Math.min(o.height ?? 1.2, 1.5);
      const capH = 0.16;
      g.add(mesh(geo(new THREE.BoxGeometry(w, h - capH, d)), mat('#c9bea8'), (h - capH) / 2));
      g.add(mesh(geo(new THREE.BoxGeometry(w + 0.3, capH, d + 0.3)), mat('#e4dccb'), h - capH / 2));
      break;
    }
    case 'banner': {
      banner(g, o, mat, geo, animators);
      break;
    }
    case 'house': {
      // Small per-house variations (wall height, roof shape/height/overhang, colours), fixed by its position.
      const v = houseVariation(o);
      const stone = o.variant === 'stone' || o.variant === 'stone_turret';
      const wallBase = stone ? STONE_HOUSE_WALL : p.wall;
      const h = (o.height ?? 5) * v.height;
      const wallH = h * 0.6;
      g.add(mesh(geo(new THREE.BoxGeometry(w, wallH, d)), mat(v.wall(wallBase)), wallH / 2));
      // The roof overhangs every wall and starts a little below their top, so no wall corner pokes out.
      const roofH = (h - wallH) * v.roofHeight;
      const roofW = w + 2 * v.overhang * v.stretchX;
      const roofD = d + 2 * v.overhang * v.stretchZ;
      const roofGeo = geo(v.gable ? gableRoofGeometry(roofW, roofD, roofH) : hipRoofGeometry(roofW, roofD, roofH));
      // Drop the roof below the wall top only as far as the slope still covers the wall line.
      const overhangMin = v.overhang * Math.min(v.stretchX, v.stretchZ);
      const eaveDrop = Math.min(ROOF_EAVE_DROP, (0.5 * roofH * overhangMin) / (Math.min(roofW, roofD) / 2));
      const roofBase = wallH - eaveDrop;
      const roofColor = o.roofColor ?? v.roof(stone ? STONE_HOUSE_ROOF : p.roof);
      const roof = mesh(roofGeo, mat(roofColor, { side: THREE.DoubleSide }), roofBase);
      roof.name = 'roof';
      g.add(roof);
      if (v.gable) {
        // Close the gable ends with wall under the roof slopes.
        const end = geo(gableEndGeometry(w, d, roofW, roofD, roofH, eaveDrop));
        for (const side of [-1, 1]) {
          const gableEnd = mesh(end, mat(v.wall(wallBase), { side: THREE.DoubleSide }), roofBase);
          if (w >= d) { gableEnd.rotation.y = Math.PI / 2; gableEnd.position.x = side * w / 2; }
          else gableEnd.position.z = side * d / 2;
          g.add(gableEnd);
        }
      }
      houseFront(g, o, w, d, wallH, p, mat, geo);
      if (stone) stoneHouseDetails(g, o, w, d, wallH, h, roofColor, mat, geo);
      break;
    }
    case 'table_set': {
      if (o.variant === 'bistro') bistroTable(g, o, r, mat, geo, own);
      else tavernTable(g, r, mat, geo);
      break;
    }
    case 'bench': {
      // A wooden seat and back on iron legs, the back on local -z.
      const iron = mat('#3a3a40', { metalness: 0.5, roughness: 0.5 });
      const slat = mat('#9a6a3e');
      for (const dz of [-0.12, 0, 0.12]) g.add(mesh(geo(new THREE.BoxGeometry(w, 0.05, 0.1)), slat, 0.45)).children.at(-1)!.position.z = dz * Math.min(1, d / 0.6);
      const back = mesh(geo(new THREE.BoxGeometry(w, 0.32, 0.05)), slat, 0.78);
      back.position.z = -Math.min(d / 2, 0.3) + 0.03;
      g.add(back);
      for (const sx of [-1, 1]) {
        const leg = mesh(geo(new THREE.BoxGeometry(0.06, 0.45, Math.min(d, 0.6))), iron, 0.225);
        leg.position.x = sx * (w / 2 - 0.12);
        g.add(leg);
        const upright = mesh(geo(new THREE.BoxGeometry(0.05, 0.5, 0.05)), iron, 0.7);
        upright.position.set(sx * (w / 2 - 0.12), 0.7, -Math.min(d / 2, 0.3) + 0.03);
        g.add(upright);
      }
      break;
    }
    case 'garden_bed': {
      // A low stone border round soil and mixed flowers.
      const border = mat('#b8ad98');
      const t = 0.18, bh = 0.32;
      for (const sz of [-1, 1]) g.add(mesh(geo(new THREE.BoxGeometry(w, bh, t)), border, bh / 2)).children.at(-1)!.position.z = sz * (d / 2 - t / 2);
      for (const sx of [-1, 1]) g.add(mesh(geo(new THREE.BoxGeometry(t, bh, d - 2 * t)), border, bh / 2)).children.at(-1)!.position.x = sx * (w / 2 - t / 2);
      g.add(mesh(geo(new THREE.BoxGeometry(w - 2 * t, 0.22, d - 2 * t)), mat('#5a4030'), 0.11));
      const rng = new Mulberry32(`garden_bed:${o.x}:${o.z}`);
      const tones = ['#e86a8a', '#f2c94c', '#ffffff', '#b07ad8', '#ef8a4a'];
      const blossom = sceneryGeometry('blossom');
      const sprout = sceneryGeometry('sprout');
      const count = Math.max(6, Math.round((w - 2 * t) * (d - 2 * t) * 5));
      for (let i = 0; i < count; i++) {
        const fx = (rng.next() - 0.5) * (w - 2 * t - 0.2), fz = (rng.next() - 0.5) * (d - 2 * t - 0.2);
        const leaf = mesh(sprout, mat('#5f8f44', { vertexColors: true, side: THREE.DoubleSide }), 0.22);
        leaf.position.set(fx, 0.22, fz);
        leaf.scale.setScalar(1.4 + rng.next());
        leaf.userData['noShadow'] = true;
        g.add(leaf);
        const flower = mesh(blossom, mat(tones[Math.floor(rng.next() * tones.length)], { vertexColors: true, side: THREE.DoubleSide }), 0.3 + rng.next() * 0.12);
        flower.position.x = fx + 0.05; flower.position.z = fz - 0.05;
        flower.scale.setScalar(1.1 + rng.next() * 0.6);
        flower.userData['noShadow'] = true;
        g.add(flower);
      }
      break;
    }
    case 'shed': {
      // An open forge roof: 4 posts on the footprint's corners and a plank roof sloping down to the front (local +z),
      // overhanging it by SHED_OVERHANG_M so the smith stands under it on a free cell; a brick hearth at the back.
      const h = o.height ?? 3;
      const z0 = -d / 2 - 0.25, z1 = d / 2 + SHED_OVERHANG_M;
      const y0 = h, y1 = h - 0.45;
      // Post height under the roof line at local z.
      const front = y0 + ((y1 - y0) * (d / 2 - 0.15 - z0)) / (z1 - z0);
      const post = geo(new THREE.BoxGeometry(0.16, 1, 0.16));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const ph = sz < 0 ? y0 + ((y1 - y0) * (-d / 2 + 0.15 - z0)) / (z1 - z0) : front;
        const m = mesh(post, mat(p.wood), ph / 2);
        m.scale.y = ph;
        m.position.set(sx * (w / 2 - 0.15), ph / 2, sz * (d / 2 - 0.15));
        g.add(m);
      }
      const slope = Math.atan2(y0 - y1, z1 - z0);
      const roofLen = Math.hypot(z1 - z0, y0 - y1);
      const roof = mesh(geo(new THREE.BoxGeometry(w + 0.5, 0.1, roofLen)), mat(o.roofColor ?? '#7a5a3c'), (y0 + y1) / 2 + 0.05);
      roof.position.z = (z0 + z1) / 2;
      roof.rotation.x = slope;
      roof.name = 'roof';
      g.add(roof);
      for (let i = -2; i <= 2; i++) {
        const plank = mesh(geo(new THREE.BoxGeometry(0.04, 0.02, roofLen)), mat('#5a3e28'), (y0 + y1) / 2 + 0.11);
        plank.position.set((i * (w + 0.5)) / 5, (y0 + y1) / 2 + 0.11, (z0 + z1) / 2);
        plank.rotation.x = slope;
        g.add(plank);
      }
      const hearth = mesh(geo(new THREE.BoxGeometry(Math.min(2, w * 0.5), 0.9, Math.min(1.2, d * 0.45))), mat('#9a5a44'), 0.45);
      hearth.position.z = -d / 2 + 0.75;
      g.add(hearth);
      const coals = mesh(geo(new THREE.BoxGeometry(Math.min(1.6, w * 0.4), 0.08, Math.min(0.8, d * 0.3))), mat('#ff5a1a', { emissive: '#ff4a10', emissiveIntensity: 1.3 }), 0.93);
      coals.position.z = -d / 2 + 0.75;
      coals.userData['noShadow'] = true;
      g.add(coals);
      const chimney = mesh(geo(new THREE.CylinderGeometry(0.16, 0.2, h + 0.4 - 0.9, 6)), mat('#4a4a4e', { metalness: 0.4 }), 0.9 + (h + 0.4 - 0.9) / 2);
      chimney.position.z = -d / 2 + 0.6;
      g.add(chimney);
      break;
    }
    case 'water': {
      // A stream stretch: a muddy bed, an animated water surface, stones along the banks.
      g.add(mesh(geo(new THREE.BoxGeometry(w, 0.04, d)), mat('#6a5a40'), 0.01));
      const map = own(waterTexture(p.water));
      map.repeat.set(Math.max(1, w / 2), Math.max(1, d / 2));
      const surfaceMat = own(new THREE.MeshStandardMaterial({ color: '#ffffff', map, roughness: 0.15, emissive: p.water, emissiveIntensity: 0.15, transparent: true, opacity: 0.92 }));
      const surface = mesh(geo(new THREE.PlaneGeometry(w, d)), surfaceMat, 0.05);
      surface.rotation.x = -Math.PI / 2;
      surface.name = 'water-surface';
      surface.userData['noShadow'] = true;
      g.add(surface);
      const rng = new Mulberry32(`water:${o.x}:${o.z}`);
      const long = w >= d ? 'x' : 'z';
      const len = Math.max(w, d), across = Math.min(w, d);
      const stone = geo(new THREE.DodecahedronGeometry(0.22, 0));
      for (let i = 0; i < Math.round(len * 1.2); i++) for (const side of [-1, 1]) {
        if (rng.next() < 0.35) continue;
        const st = mesh(stone, mat(p.stone), 0.06);
        const along = -len / 2 + rng.next() * len, off = side * (across / 2 + 0.05);
        if (long === 'x') st.position.set(along, 0.06, off); else st.position.set(off, 0.06, along);
        st.scale.set(0.7 + rng.next() * 0.8, 0.5 + rng.next() * 0.5, 0.7 + rng.next() * 0.8);
        g.add(st);
      }
      animators.push((now) => { if (long === 'z') map.offset.y = frac(now * 0.00012); else map.offset.x = frac(now * 0.00012); });
      break;
    }
    case 'hut': {
      const v = houseVariation(o);
      const h = (o.height ?? 4.5) * v.height;
      const roofH = h * 0.62 * v.roofHeight;
      g.add(mesh(geo(new THREE.CylinderGeometry(r * 0.92, r, h * 0.42, 10)), mat(v.wall(p.wood)), h * 0.21));
      const roof = mesh(geo(new THREE.ConeGeometry(r * (1.18 + v.overhang * 0.15), roofH, 10)), mat(v.roof(p.thatch)), h * 0.42 - 0.08 + roofH / 2);
      roof.name = 'roof';
      g.add(roof);
      break;
    }
    case 'tent': {
      const v = houseVariation(o);
      const h = (o.height ?? 3) * v.height;
      g.add(mesh(geo(new THREE.ConeGeometry(r * 1.1, h, 4)), mat(o.roofColor ?? v.roof(p.cloth)), h / 2));
      break;
    }
    case 'pillar': {
      const h = o.height ?? 6;
      g.add(mesh(geo(new THREE.CylinderGeometry(r * 0.85, r, h, 8)), mat(p.stone), h / 2));
      g.add(mesh(geo(new THREE.BoxGeometry(r * 2.2, 0.4, r * 2.2)), mat(p.stone), h + 0.2));
      break;
    }
    case 'pyramid_wall': {
      const h = o.height ?? 6;
      const tiers = 3;
      for (let i = 0; i < tiers; i++) {
        const shrink = 1 - i * 0.18;
        const tierH = h / tiers;
        g.add(mesh(geo(new THREE.BoxGeometry(Math.max(0.5, w - (1 - shrink) * Math.min(w, d)), tierH, Math.max(0.5, d * shrink))), mat(p.wall), tierH * i + tierH / 2));
      }
      break;
    }
    case 'lamp': {
      const h = o.height ?? 3.2;
      g.add(mesh(geo(new THREE.CylinderGeometry(0.08, 0.12, h, 6)), mat(p.wood), h / 2));
      g.add(mesh(geo(new THREE.OctahedronGeometry(0.28, 0)), mat('#ffd98a', { emissive: '#ffcf7a', emissiveIntensity: 1.6 }), h + 0.1));
      break;
    }
    case 'rock': {
      const rock = mesh(geo(new THREE.DodecahedronGeometry(r, 0)), mat(p.stone), r * 0.45);
      rock.scale.y = 0.6;
      g.add(rock);
      break;
    }
    case 'balcony': {
      // Platform on posts, slatted railing, stairs on the `stairs` side (local frame, like TownNav).
      const h = o.height ?? 3;
      g.add(mesh(geo(new THREE.BoxGeometry(w, 0.3, d)), mat(p.wood), h - 0.15));
      const post = geo(new THREE.BoxGeometry(0.3, h, 0.3));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(post, mat(p.wood), h / 2)).position.set(sx * (w / 2 - 0.2), h / 2, sz * (d / 2 - 0.2));
      const dir: Record<string, [number, number]> = { e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] };
      const [ux, uz] = dir[o.stairs ?? 'e'];
      const railH = 0.9;
      const slat = geo(new THREE.BoxGeometry(0.08, railH, 0.08));
      const edges: Array<{ along: 'x' | 'z'; fixed: number; len: number; stairsSide: boolean }> = [
        { along: 'x', fixed: -d / 2, len: w, stairsSide: uz === -1 },
        { along: 'x', fixed: d / 2, len: w, stairsSide: uz === 1 },
        { along: 'z', fixed: -w / 2, len: d, stairsSide: ux === -1 },
        { along: 'z', fixed: w / 2, len: d, stairsSide: ux === 1 },
      ];
      for (const e of edges) {
        const count = Math.round(e.len / 0.45);
        for (let i = 0; i <= count; i++) {
          const t = -e.len / 2 + (e.len * i) / count;
          if (e.stairsSide && Math.abs(t) < 1.05) continue; // opening for the stairs
          const s = g.add(mesh(slat, mat(p.wood), h + railH / 2)).children.at(-1)!;
          if (e.along === 'x') s.position.set(t, h + railH / 2, e.fixed); else s.position.set(e.fixed, h + railH / 2, t);
        }
        for (const half of e.stairsSide ? [-1, 1] : [0]) {
          const len = e.stairsSide ? e.len / 2 - 1 : e.len;
          const centre = e.stairsSide ? half * (1 + len / 2) : 0;
          const rail = mesh(geo(new THREE.BoxGeometry(e.along === 'x' ? len : 0.12, 0.1, e.along === 'x' ? 0.12 : len)), mat(p.wood), h + railH);
          if (e.along === 'x') rail.position.set(centre, h + railH, e.fixed); else rail.position.set(e.fixed, h + railH, centre);
          g.add(rail);
        }
      }
      const edge = ux !== 0 ? w / 2 : d / 2;
      const steps = Math.max(4, Math.round(h / 0.32));
      const run = TOWN_STAIRS_LENGTH / steps;
      for (let i = 0; i < steps; i++) {
        const stepH = h * (steps - i) / steps;
        const along = edge + run * (i + 0.5);
        const step = mesh(geo(new THREE.BoxGeometry(ux !== 0 ? run : 2, stepH, ux !== 0 ? 2 : run)), mat(p.stone), stepH / 2);
        step.position.set(ux * along, stepH / 2, uz * along);
        g.add(step);
      }
      break;
    }
    case 'tower': {
      // Three tapering stone stretches; battlements only at the very top (never on screen).
      const h = o.height ?? 90;
      const radii = [r, r * 0.86, r * 0.74];
      const tierH = h / radii.length;
      radii.forEach((radius, i) => {
        const next = radii[i + 1] ?? radius * 0.96;
        g.add(mesh(geo(new THREE.CylinderGeometry(next, radius, tierH, 14)), mat(p.stone), tierH * i + tierH / 2));
        g.add(mesh(geo(new THREE.CylinderGeometry(radius + 0.15, radius + 0.15, 0.5, 14)), mat(p.wall), tierH * (i + 1) - 0.25));
      });
      const top = radii.at(-1)! * 0.96;
      const merlon = geo(new THREE.BoxGeometry(0.8, 1.2, 0.8));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.add(mesh(merlon, mat(p.stone), h + 0.6)).children.at(-1)!.position.set(Math.cos(a) * (top - 0.4), h + 0.6, Math.sin(a) * (top - 0.4));
      }
      const door = mesh(geo(new THREE.BoxGeometry(1.4, 2.4, 0.3)), mat('#2a1d14'), 1.2);
      door.position.z = r - 0.1;
      g.add(door);
      break;
    }
    case 'campfire': {
      // Everything scales with the fire's radius (the catalogue's default campfire is r = 1.2).
      const k = r / DEFAULT_CAMPFIRE_R;
      // The stone ring is one merged mesh (one draw call however many stones).
      const stoneCount = Math.max(9, Math.round(9 * k * 0.9));
      const stones = Array.from({ length: stoneCount }, (_, i) => {
        const a = (i / stoneCount) * Math.PI * 2;
        const size = 0.22 * Math.max(1, k * 0.6) * (1 + 0.18 * Math.sin(i * 2.3));
        const stone = new THREE.DodecahedronGeometry(size, 0);
        stone.scale(1, 0.7, 1);
        stone.rotateY(a * 3.1);
        stone.translate(Math.cos(a) * r * 0.85, size * 0.55, Math.sin(a) * r * 0.85);
        return stone;
      });
      const ring = mesh(geo(mergeGeometries(stones)!), mat(p.stone));
      for (const stone of stones) stone.dispose();
      ring.name = 'campfire-stones';
      g.add(ring);
      const log = geo(new THREE.CylinderGeometry(0.1 * k, 0.12 * k, r * 1.3, 6));
      const logCount = k >= 2 ? 5 : 3;
      for (let i = 0; i < logCount; i++) {
        const l = mesh(log, mat(p.wood), 0.16 * k);
        l.rotation.set(Math.PI / 2 - 0.25, (i * Math.PI) / (logCount === 3 ? 3 : 2.5), 0, 'YXZ');
        g.add(l);
      }
      const flameDefs: Array<[string, number, number, number, number]> = [
        ['#ff6a1a', 0.45, 1.1, 0, 0], ['#ff9a2e', 0.32, 0.85, 0.15, 0.1], ['#ffd34a', 0.2, 0.6, -0.1, -0.08],
      ];
      if (r >= EMBER_EMITTER_MIN_R) {
        // A bonfire: a cloud of additive embers rising from it (town-embers).
        const emitter = own(new TownEmbers(r));
        g.add(emitter.points);
        animators.push((now) => emitter.update(now));
      } else {
        // Embers rising in a loose spiral, each on its own phase of the clock.
        const emberGeo = geo(new THREE.OctahedronGeometry(0.09, 0));
        const emberMat = own(new THREE.MeshBasicMaterial({ color: '#ffc04d', toneMapped: false }));
        const embers = Array.from({ length: 10 }, (_, i) => {
          const ember = mesh(emberGeo, emberMat, 0.3);
          ember.name = 'ember';
          ember.userData['noShadow'] = true;
          g.add(ember);
          return { ember, seed: i };
        });
        animators.push((now) => {
          for (const { ember, seed } of embers) {
            const phase = frac(now / 1700 + seed * GOLDEN);
            const angle = seed * 2.399 + phase * 3.2;
            const spread = 0.12 + phase * 0.45;
            ember.position.set(Math.cos(angle) * spread, 0.35 + phase * 2.6, Math.sin(angle) * spread);
            ember.scale.setScalar(Math.max(0.05, 1 - phase));
          }
        });
      }
      for (const [color, radius, height, fx, fz] of flameDefs) {
        const flame = mesh(geo(new THREE.ConeGeometry(radius * k, height * k, 7)), mat(color, { emissive: color, emissiveIntensity: 0.9, roughness: 1, toneMapped: false }), 0);
        // Pivot at the base so the flicker grows the flame upwards.
        flame.geometry.translate(0, (height * k) / 2, 0);
        flame.position.set(fx * k, 0.2 * k, fz * k);
        flame.name = 'flame';
        flame.userData['noShadow'] = true;
        g.add(flame);
      }
      break;
    }
    case 'altar': {
      // Concentric ring stairs up to a round altar; a thin pyramid, a sphere on top, pebbles in orbit.
      const steps = 4;
      const stepH = 0.35;
      const stepIn = Math.min(0.75, (r * 0.5) / steps);
      for (let i = 0; i < steps; i++) {
        const radius = r - stepIn * i;
        g.add(mesh(geo(new THREE.CylinderGeometry(radius, radius, stepH, 40)), mat(i % 2 ? p.wall : p.stone), stepH * i + stepH / 2));
      }
      const deck = stepH * steps;
      const spire = o.height ?? 5;
      const pyramid = mesh(geo(new THREE.ConeGeometry(0.42, spire, 4)), mat(p.stone, { emissive: p.stone, emissiveIntensity: 0.25 }), deck + spire / 2);
      pyramid.rotation.y = Math.PI / 4;
      g.add(pyramid);
      const orbCentre = deck + spire + 0.5;
      g.add(mesh(geo(new THREE.SphereGeometry(0.5, 24, 16)), mat('#ffe39a', { emissive: '#ffcf5a', emissiveIntensity: 0.9, roughness: 0.3 }), orbCentre));
      const pebbleGeo = geo(new THREE.DodecahedronGeometry(0.11, 0));
      const pebbles = Array.from({ length: 7 }, (_, i) => {
        const pebble = mesh(pebbleGeo, mat(p.stone), orbCentre);
        pebble.name = 'altar-pebble';
        g.add(pebble);
        return { pebble, radius: 0.85 + (i % 3) * 0.18, tilt: -0.6 + ((i * GOLDEN) % 1) * 1.2, speed: 0.0011 + (i % 4) * 0.00025, phase: i * 2.399 };
      });
      animators.push((now) => {
        for (const { pebble, radius, tilt, speed, phase } of pebbles) {
          const a = phase + now * speed;
          const x = Math.cos(a) * radius;
          const flatZ = Math.sin(a) * radius;
          pebble.position.set(x, orbCentre + flatZ * Math.sin(tilt), flatZ * Math.cos(tilt));
          pebble.rotation.set(a * 1.7, a * 1.3, 0);
        }
      });
      break;
    }
    case 'well': {
      // Stone well with dark water, two posts, a little gable roof and a bell swinging under it.
      const h = o.height ?? 3;
      g.add(mesh(geo(new THREE.CylinderGeometry(r, r * 1.04, 0.8, 18)), mat(p.stone), 0.4));
      const rim = mesh(geo(new THREE.TorusGeometry(r * 0.88, 0.14, 8, 24)), mat(p.stone), 0.82);
      rim.rotation.x = Math.PI / 2;
      g.add(rim);
      const water = mesh(geo(new THREE.CircleGeometry(r * 0.76, 20)), mat('#1f3a52', { roughness: 0.1, emissive: '#10283a', emissiveIntensity: 0.4 }), 0.81);
      water.rotation.x = -Math.PI / 2;
      g.add(water);
      const post = geo(new THREE.BoxGeometry(0.18, h, 0.18));
      for (const side of [-1, 1]) g.add(mesh(post, mat(p.wood), h / 2)).children.at(-1)!.position.set(side * (r + 0.05), h / 2, 0);
      const beamY = h - 0.25;
      g.add(mesh(geo(new THREE.BoxGeometry(2 * r + 0.5, 0.16, 0.16)), mat(p.wood), beamY));
      const roofW = 2 * r + 1;
      const panel = geo(new THREE.BoxGeometry(roofW, 0.1, 1.05));
      for (const side of [-1, 1]) {
        const half = mesh(panel, mat(p.roof), h + 0.28);
        half.position.z = side * 0.4;
        half.rotation.x = side * 0.6;
        g.add(half);
      }
      // A colourful toy pinwheel on a stick above the ridge, facing the town camera (yaw 45°); the bunting starts at its stick.
      const stickH = WELL_PINWHEEL_HEIGHT_M - h;
      g.add(mesh(geo(new THREE.CylinderGeometry(0.035, 0.045, stickH, 6)), mat(p.wood), h + stickH / 2));
      const wheel = new THREE.Group();
      wheel.name = WELL_PINWHEEL;
      wheel.position.set(0, WELL_PINWHEEL_HEIGHT_M, 0);
      const facingCamera = new THREE.Group();
      facingCamera.rotation.y = Math.PI / 4;
      facingCamera.position.copy(wheel.position);
      wheel.position.set(0, 0, 0.06);
      facingCamera.add(wheel);
      g.add(facingCamera);
      // Each blade: a triangle from the hub out to the tip and folded back to the next quarter's edge, as a paper pinwheel.
      const blade = new THREE.BufferGeometry();
      const R = 0.55;
      blade.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, R, 0, 0.0, R * 0.72, R * 0.72, -0.12, 0, 0, 0, R * 0.72, R * 0.72, -0.12, 0, R * 0.42, 0], 3));
      blade.computeVertexNormals();
      const bladeGeo = geo(blade);
      WELL_PINWHEEL_COLORS.forEach((color, k) => {
        const piece = new THREE.Mesh(bladeGeo, mat(color, { side: THREE.DoubleSide, roughness: 0.6 }));
        piece.rotation.z = (k * Math.PI) / 2;
        wheel.add(piece);
      });
      wheel.add(mesh(geo(new THREE.SphereGeometry(0.07, 10, 6)), mat('#f4ead2'), 0));
      animators.push((now) => { wheel.rotation.z = -pinwheelAngle(now); });
      break;
    }
    case 'fence': {
      const h = o.height ?? 1;
      g.add(mesh(geo(new THREE.BoxGeometry(w, 0.12, Math.max(0.08, d * 0.5))), mat(p.wood), h * 0.75));
      g.add(mesh(geo(new THREE.BoxGeometry(w, 0.12, Math.max(0.08, d * 0.5))), mat(p.wood), h * 0.35));
      const posts = Math.max(2, Math.round(w / 1.5) + 1);
      const post = geo(new THREE.BoxGeometry(0.14, h, 0.14));
      for (let i = 0; i < posts; i++) g.add(mesh(post, mat(p.wood), h / 2)).position.x = -w / 2 + (w * i) / (posts - 1);
      break;
    }
  }
  return g;
}

/** Kinds whose static meshes merge per material (no animator holds one of their meshes). */
const MERGED_KINDS: ReadonlySet<string> = new Set(['house', 'table_set', 'bench', 'garden_bed', 'shed', 'building', 'banner', 'parapet']);
/** Named objects that stay their own meshes: animated (flames, bell, water), looked up by name, or tested. */
const KEEP_SEPARATE: ReadonlySet<string> = new Set([CHURCH_BELL_PIVOT, WELL_PINWHEEL, 'fountain-water', 'fountain-ripple', 'flame', 'water-surface', 'door', 'roof', 'checkered-cloth', 'flower-box', 'banner-cloth', 'turret-roof', BUILDING_BRAZIER_LIGHT]);

/**
 * Merges an obstacle's static meshes that share a material (and, in a building, a part) into one mesh each,
 * in the obstacle's own frame (call it before placing the obstacle). Subtrees named in KEEP_SEPARATE stay.
 */
function mergeStaticMeshes(root: THREE.Object3D, geo: GeoFn): void {
  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert();
  const toRoot = new THREE.Matrix4();
  const kept = (o: THREE.Object3D) => { for (let a: THREE.Object3D | null = o; a && a !== root; a = a.parent) if (KEEP_SEPARATE.has(a.name)) return true; return false; };
  const buckets = new Map<string, Array<{ mesh: THREE.Mesh; geometry: THREE.BufferGeometry }>>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || kept(m)) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(toRoot.multiplyMatrices(rootInverse, m.matrixWorld));
    const material = m.material as THREE.MeshStandardMaterial;
    if (!material.map && !material.alphaMap && g.getAttribute('uv')) g.deleteAttribute('uv');
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g = g as THREE.BufferGeometry;
    const key = `${material.uuid}|${m.userData['part'] ?? ''}|${m.userData['noShadow'] ? 1 : 0}|${Object.keys(g.attributes).sort().join(',')}`;
    const list = buckets.get(key);
    if (list) list.push({ mesh: m, geometry: g }); else buckets.set(key, [{ mesh: m, geometry: g }]);
  });
  for (const list of buckets.values()) {
    if (list.length < 2) { list[0].geometry.dispose(); continue; }
    const merged = mergeGeometries(list.map((e) => e.geometry));
    for (const e of list) e.geometry.dispose();
    if (!merged) continue;
    const first = list[0].mesh;
    const mesh = new THREE.Mesh(geo(merged), first.material);
    mesh.name = 'merged';
    mesh.userData = { ...first.userData };
    for (const e of list) e.mesh.removeFromParent();
    root.add(mesh);
  }
}

/** Local frame of a house side ('s' = +z, 'n' = -z, 'e' = +x, 'w' = -x, as `stairs`): outward normal and along-wall axis. */
function sideFrame(front: 'n' | 's' | 'e' | 'w', w: number, d: number): { out: THREE.Vector3; along: THREE.Vector3; offset: number; width: number; yaw: number } {
  switch (front) {
    case 'n': return { out: new THREE.Vector3(0, 0, -1), along: new THREE.Vector3(-1, 0, 0), offset: d / 2, width: w, yaw: Math.PI };
    case 'e': return { out: new THREE.Vector3(1, 0, 0), along: new THREE.Vector3(0, 0, -1), offset: w / 2, width: d, yaw: Math.PI / 2 };
    case 'w': return { out: new THREE.Vector3(-1, 0, 0), along: new THREE.Vector3(0, 0, 1), offset: w / 2, width: d, yaw: -Math.PI / 2 };
    default: return { out: new THREE.Vector3(0, 0, 1), along: new THREE.Vector3(1, 0, 0), offset: d / 2, width: w, yaw: 0 };
  }
}

/** A house's door on its `front` (+z when unset), and windows with flower boxes on that side when it is set. */
function houseFront(g: THREE.Group, o: TownObstacle, w: number, d: number, wallH: number, p: Palette, mat: MatFn, geo: GeoFn): void {
  const f = sideFrame(o.front ?? 's', w, d);
  const at = (alongM: number, y: number, outM: number) => f.out.clone().multiplyScalar(f.offset + outM).addScaledVector(f.along, alongM).setY(y);
  const door = mesh(geo(new THREE.BoxGeometry(Math.min(1.1, f.width * 0.25), wallH * 0.55, 0.12)), mat(p.wood), wallH * 0.275);
  door.position.copy(at(0, wallH * 0.275, 0.03));
  door.rotation.y = f.yaw;
  door.name = 'door';
  g.add(door);
  if (!o.front) return;
  const glass = mat('#3a4652', { roughness: 0.3 });
  const frame = mat('#f4efe4');
  const box = mat('#7a5236');
  const blooms = ['#e86a8a', '#f2c94c', '#ffffff', '#ef8a4a', '#b07ad8'];
  const slots = f.width >= 4.2 ? [-0.32, 0.32] : f.width >= 2.6 ? [0.3] : [];
  slots.forEach((k, i) => {
    const along = k * f.width;
    const y = wallH * 0.58;
    const pane = mesh(geo(new THREE.BoxGeometry(0.8, 0.7, 0.06)), frame, y);
    pane.position.copy(at(along, y, 0.03));
    pane.rotation.y = f.yaw;
    g.add(pane);
    const inner = mesh(geo(new THREE.BoxGeometry(0.62, 0.54, 0.07)), glass, y);
    inner.position.copy(at(along, y, 0.04));
    inner.rotation.y = f.yaw;
    g.add(inner);
    if (!o.flowerBoxes) return;
    const fb = new THREE.Group();
    fb.name = 'flower-box';
    fb.position.copy(at(along, y - 0.47, 0.16));
    fb.rotation.y = f.yaw;
    fb.add(mesh(geo(new THREE.BoxGeometry(0.9, 0.18, 0.24)), box, 0));
    for (let b = 0; b < 4; b++) {
      const bloom = mesh(geo(new THREE.IcosahedronGeometry(0.09, 0)), mat(blooms[(b + i * 2 + Math.round(o.x + o.z)) % blooms.length]), 0.14);
      bloom.position.x = -0.3 + b * 0.2;
      bloom.userData['noShadow'] = true;
      fb.add(bloom);
    }
    g.add(fb);
  });
}

/** A square wooden tavern table with four stools and a mug (footprint radius `r`). */
function tavernTable(g: THREE.Group, r: number, mat: MatFn, geo: GeoFn): void {
  const wood = mat('#8a5a32'), dark = mat('#5a3a22');
  g.add(mesh(geo(new THREE.BoxGeometry(0.95, 0.08, 0.95)), wood, 0.76));
  const leg = geo(new THREE.BoxGeometry(0.08, 0.72, 0.08));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(leg, dark, 0.36)).children.at(-1)!.position.set(sx * 0.38, 0.36, sz * 0.38);
  const seat = geo(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 8));
  const stoolLeg = geo(new THREE.CylinderGeometry(0.04, 0.05, 0.44, 5));
  const reach = Math.min(r - 0.25, 0.85);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const stool = new THREE.Group();
    stool.position.set(Math.sin(a) * reach, 0, Math.cos(a) * reach);
    stool.add(mesh(seat, wood, 0.47));
    stool.add(mesh(stoolLeg, dark, 0.22));
    g.add(stool);
  }
  const mug = mesh(geo(new THREE.CylinderGeometry(0.06, 0.055, 0.14, 8)), mat('#c9a06a'), 0.87);
  mug.position.set(0.15, 0.87, -0.1);
  g.add(mug);
  const foam = mesh(geo(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 8)), mat('#f4ead0'), 0.95);
  foam.position.set(0.15, 0.95, -0.1);
  g.add(foam);
}

/** Red/white checkered cloth (shared by every bistro table built in one town: the caller owns it). */
function checkeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    ctx.fillStyle = (i + j) % 2 ? '#f6f1e8' : '#c8443c';
    ctx.fillRect(i * 8, j * 8, 8, 8);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  return texture;
}

/** One checkered cloth material per built town (keyed by the town's `own`). */
const CLOTH_BY_WORLD = new WeakMap<OwnFn, THREE.MeshStandardMaterial>();

/** A round bistro table under a red/white checkered cloth, with two or three chairs with backs. */
function bistroTable(g: THREE.Group, o: TownObstacle, r: number, mat: MatFn, geo: GeoFn, own: OwnFn): void {
  const iron = mat('#2f3a36', { metalness: 0.4, roughness: 0.5 });
  g.add(mesh(geo(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 6)), iron, 0.36));
  g.add(mesh(geo(new THREE.CylinderGeometry(0.28, 0.32, 0.04, 10)), iron, 0.02));
  let clothMat = CLOTH_BY_WORLD.get(own);
  if (!clothMat) { clothMat = own(new THREE.MeshStandardMaterial({ map: own(checkeredTexture()), roughness: 0.95 })); CLOTH_BY_WORLD.set(own, clothMat); }
  const cloth = mesh(geo(new THREE.CylinderGeometry(0.5, 0.56, 0.2, 14, 1)), clothMat, 0.68);
  cloth.name = 'checkered-cloth';
  g.add(cloth);
  const chairWood = mat('#d9c7a1');
  const chairs = Math.abs(Math.round(o.x * 7 + o.z * 3)) % 2 ? 3 : 2;
  const reach = Math.min(r - 0.25, 0.85);
  for (let k = 0; k < chairs; k++) {
    const a = (k * Math.PI * 2) / chairs + 0.4;
    const chair = new THREE.Group();
    chair.position.set(Math.sin(a) * reach, 0, Math.cos(a) * reach);
    chair.rotation.y = a + Math.PI;
    chair.add(mesh(geo(new THREE.BoxGeometry(0.4, 0.05, 0.4)), chairWood, 0.45));
    const back = mesh(geo(new THREE.BoxGeometry(0.4, 0.42, 0.05)), chairWood, 0.68);
    back.position.z = -0.18;
    chair.add(back);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) chair.add(mesh(geo(new THREE.BoxGeometry(0.04, 0.45, 0.04)), iron, 0.225)).children.at(-1)!.position.set(sx * 0.17, 0.225, sz * 0.17);
    g.add(chair);
  }
}


/** Caelum's stone houses: cream stone walls under slate roofs (unless the catalogue gives a roofColor). */
const STONE_HOUSE_WALL = '#ece3cf';
const STONE_HOUSE_ROOF = '#5f7a99';

/** Front steps and, for `stone_turret`, a round turret with a conical slate roof on the front-left corner. */
function stoneHouseDetails(g: THREE.Group, o: TownObstacle, w: number, d: number, wallH: number, h: number, roofColor: string, mat: MatFn, geo: GeoFn): void {
  const f = sideFrame(o.front ?? 's', w, d);
  // Two shallow steps before the door, inside the footprint's clearance.
  for (const [i, depth] of [0.38, 0.2].entries()) {
    const step = mesh(geo(new THREE.BoxGeometry(Math.min(2, f.width * 0.4), 0.14, depth)), mat('#cfc4ab'), 0.07 + i * 0.14);
    step.position.copy(f.out.clone().multiplyScalar(f.offset + depth / 2)).setY(0.07 + i * 0.14);
    step.rotation.y = f.yaw;
    g.add(step);
  }
  // Corner stones up both front corners.
  const quoin = geo(new THREE.BoxGeometry(0.34, 0.3, 0.34));
  for (const side of [-1, 1]) for (let y = 0.3; y < wallH - 0.2; y += 0.6) {
    const q = mesh(quoin, mat('#cfc4ab'), y);
    q.position.copy(f.out.clone().multiplyScalar(f.offset - 0.12).addScaledVector(f.along, side * (f.width / 2 - 0.12))).setY(y);
    g.add(q);
  }
  if (o.variant !== 'stone_turret') return;
  const tr = Math.min(1.1, f.width * 0.18);
  const turretH = Math.max(wallH + 1.2, h * 0.95);
  const corner = f.out.clone().multiplyScalar(f.offset - tr * 0.35).addScaledVector(f.along, -(f.width / 2 - tr * 0.35));
  const body = mesh(geo(new THREE.CylinderGeometry(tr, tr * 1.05, turretH, 12)), mat('#e2d8c1'), turretH / 2);
  body.position.set(corner.x, turretH / 2, corner.z);
  g.add(body);
  const cone = mesh(geo(new THREE.ConeGeometry(tr * 1.3, tr * 2.6, 12)), mat(roofColor, { side: THREE.DoubleSide }), turretH + tr * 1.3);
  cone.position.set(corner.x, turretH + tr * 1.3 - 0.05, corner.z);
  cone.name = 'turret-roof';
  g.add(cone);
  const slit = mesh(geo(new THREE.BoxGeometry(0.16, 0.6, 0.06)), mat('#3a4652', { roughness: 0.3 }), turretH * 0.72);
  slit.position.copy(corner.clone().addScaledVector(f.out, tr * 0.98)).setY(turretH * 0.72);
  slit.rotation.y = f.yaw;
  g.add(slit);
}

/** Box geometry centred at (x, y, z) (merge-ready: indexed, with uv). */
function boxAt(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const b = new THREE.BoxGeometry(w, h, d);
  b.translate(x, y, z);
  return b;
}

/** Merges throw-away part geometries into one mesh (disposing the parts). */
function mergedMesh(parts: THREE.BufferGeometry[], material: THREE.Material, geo: GeoFn, name: string): THREE.Mesh {
  const merged = mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p)))!;
  for (const p of parts) p.dispose();
  const m = new THREE.Mesh(geo(merged), material);
  m.name = name;
  return m;
}

/** City wall stone colours (cream-grey, a darker plinth and walkway). */
const WALL_STONE = '#d3c8b2';
const WALL_PLINTH = '#b3a68e';
const WALL_WALK = '#bdb19b';
const WALL_SLATE = '#56708f';
/** Merlons every this many metres along a city wall's outer edge. */
const MERLON_STEP_M = 1.6;

/**
 * A high city wall on a `w × d` rect: its thin axis is the thickness, its long axis the length. A battered
 * plinth, the stone body, a walkway slab on top (`wall-top`, S10 raycasts it), crenellations on the outer edge
 * (the side away from the town centre), a low lip on the inner edge, arrow slits, round towers with slate cones
 * at both ends (`towers`), and a gate in the inner face (`variant: 'gate'`). Each part is one merged mesh.
 */
function cityWall(g: THREE.Group, o: TownObstacle, w: number, d: number, centre: { x: number; z: number }, mat: MatFn, geo: GeoFn): void {
  const H = o.height ?? 14;
  const alongX = w >= d;
  const L = alongX ? w : d, T = alongX ? d : w;
  // Local thin axis in world: x → (cos rot, -sin rot), z → (sin rot, cos rot) (three's rotation.y = +rot).
  const rad = ((o.rot ?? 0) * Math.PI) / 180;
  const thin = alongX ? [Math.sin(rad), Math.cos(rad)] : [Math.cos(rad), -Math.sin(rad)];
  const outer = (o.x - centre.x) * thin[0] + (o.z - centre.z) * thin[1] >= 0 ? 1 : -1;
  // Part at (along l, across t) with size (sizeL × h × sizeT), in the wall's local frame.
  const part = (sizeL: number, h: number, sizeT: number, l: number, y: number, t: number) =>
    alongX ? boxAt(sizeL, h, sizeT, l, y, t) : boxAt(sizeT, h, sizeL, t, y, l);
  const plinthH = 2.2, slabH = 0.3;
  g.add(mergedMesh([
    part(L, H - slabH, T, 0, (H - slabH) / 2, 0),
    // String courses on both faces.
    part(L, 0.25, T + 0.24, 0, H * 0.55, 0),
    part(L, 0.3, T + 0.3, 0, H - slabH - 0.15, 0),
    // A low lip on the walkway's inner edge.
    part(L, 0.5, 0.35, 0, H + 0.25, -outer * (T / 2 - 0.175)),
  ], mat(WALL_STONE), geo, 'wall-body'));
  // The plinth stops either side of a gate (its doors stand on the ground, not behind a ledge).
  const gateHalf = o.variant === 'gate' ? Math.min(6, L * 0.4) / 2 + 0.9 : 0;
  const plinth: THREE.BufferGeometry[] = [];
  for (const [from, to] of gateHalf ? [[-L / 2, -gateHalf], [gateHalf, L / 2]] : [[-L / 2, L / 2]]) {
    plinth.push(part(to - from, plinthH, T + 0.9, (from + to) / 2, plinthH / 2, 0), part(to - from, 0.4, T + 1.2, (from + to) / 2, 0.2, 0));
  }
  g.add(mergedMesh(plinth, mat(WALL_PLINTH), geo, 'wall-plinth'));
  const top = mesh(geo(alongX ? new THREE.BoxGeometry(L, slabH, T) : new THREE.BoxGeometry(T, slabH, L)), mat(WALL_WALK), H - slabH / 2);
  top.name = 'wall-top';
  g.add(top);
  // Crenellations on the outer edge: a breastwork and merlons on it.
  const merlons: THREE.BufferGeometry[] = [part(L, 0.7, 0.7, 0, H + 0.35, outer * (T / 2 - 0.35))];
  const count = Math.floor(L / MERLON_STEP_M);
  for (let i = 0; i < count; i++) {
    const l = -L / 2 + (L - (count - 1) * MERLON_STEP_M) / 2 + i * MERLON_STEP_M;
    merlons.push(part(0.9, 0.9, 0.7, l, H + 0.7 + 0.45, outer * (T / 2 - 0.35)));
  }
  g.add(mergedMesh(merlons, mat(WALL_STONE), geo, 'wall-merlons'));
  // Arrow slits on both faces every ~7 m (dark).
  const slits: THREE.BufferGeometry[] = [];
  for (let l = -L / 2 + 5; l < L / 2 - 4; l += 7) for (const side of [-1, 1]) slits.push(part(0.22, 1.3, 0.1, l, H * 0.72, side * (T / 2 + 0.02)));
  if (slits.length) g.add(mergedMesh(slits, mat('#2b2622'), geo, 'wall-slits'));
  if (o.variant === 'gate') {
    // A big arched gate on the inner face: dark double doors under a lighter stone arch.
    const gw = Math.min(6, L * 0.4), gh = Math.min(8, H * 0.55);
    const t = -outer * (T / 2 + 0.06);
    g.add(mergedMesh([part(gw, gh, 0.14, 0, gh / 2, t)], mat('#4a3424'), geo, 'wall-gate'));
    const arch: THREE.BufferGeometry[] = [part(0.9, gh + 0.6, 0.4, -gw / 2 - 0.45, (gh + 0.6) / 2, t), part(0.9, gh + 0.6, 0.4, gw / 2 + 0.45, (gh + 0.6) / 2, t), part(gw + 1.8, 0.9, 0.4, 0, gh + 0.45, t)];
    const studs: THREE.BufferGeometry[] = [];
    for (let i = 1; i < 4; i++) studs.push(part(gw, 0.12, 0.2, 0, (gh * i) / 4, t - outer * 0.05));
    studs.push(part(0.12, gh, 0.2, 0, gh / 2, t - outer * 0.05));
    g.add(mergedMesh(arch, mat('#e6dcc6'), geo, 'wall-gate-arch'));
    g.add(mergedMesh(studs, mat('#2f2f33', { metalness: 0.5, roughness: 0.5 }), geo, 'wall-gate-iron'));
  }
  if (!o.towers) return;
  // Round towers at both ends (inset by half the thickness), crenellated, under slate cones.
  // As wide as the wall (its base 0.3 m wider): the tower stays within the footprint's nav clearance.
  const tr = T / 2, th = H + 3.5;
  const bodies: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [];
  for (const end of o.towers === 'start' ? [-1] : o.towers === 'end' ? [1] : [-1, 1]) {
    const l = end * (L / 2 - T / 2);
    const [x, z] = alongX ? [l, 0] : [0, l];
    const body = new THREE.CylinderGeometry(tr, tr + 0.3, th, 16);
    body.translate(x, th / 2, z);
    bodies.push(body);
    const ring = new THREE.CylinderGeometry(tr + 0.35, tr + 0.35, 0.5, 16);
    ring.translate(x, th - 0.25, z);
    bodies.push(ring);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      bodies.push(boxAt(0.8, 1, 0.6, x + Math.cos(a) * (tr + 0.1), th + 0.5, z + Math.sin(a) * (tr + 0.1)));
    }
    const cone = new THREE.ConeGeometry(tr * 0.9, tr * 2.2, 16);
    cone.translate(x, th + tr * 1.1 + 0.2, z);
    roofs.push(cone);
  }
  g.add(mergedMesh(bodies, mat(WALL_STONE), geo, 'wall-tower'));
  g.add(mergedMesh(roofs, mat(WALL_SLATE), geo, 'wall-tower-roof'));
}

/** True when (x, z) lies over an axis-aligned city wall's footprint. */
const overWall = (o: TownObstacle, x: number, z: number) =>
  o.kind === 'city_wall' && !o.rot && Math.abs(x - o.x) <= (o.w ?? 0) / 2 && Math.abs(z - o.z) <= (o.d ?? 0) / 2;

/**
 * What a deck (Caelum's wall top, S10) adds to its wall, as ONE vertex-coloured mesh (one draw call): the big
 * arched door of its stair in the wall's inner face, the passages where the walkway goes through the gatehouse,
 * and the archer posts' quivers, straw targets and torches.
 */
function deckDetails(def: TownSceneDef, deck: TownDeck, mat: MatFn, geo: GeoFn): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const at = new THREE.Matrix4();
  /** Adds a local part (+z = front) painted `color`, placed at (x, y, z) turned `yaw`. */
  const place = (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, yaw: number) => {
    const flat = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
    const c = new THREE.Color(color);
    const colors = new Float32Array(flat.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(flat.applyMatrix4(at.makeRotationY(yaw).setPosition(x, y, z)));
  };
  /** A round-headed opening `w` wide and `h` high at its crown, its dark inside `front` m out of the local z = 0 face, its stone frame proud of it. */
  const arch = (w: number, h: number, front: number, frame: number, x: number, y: number, z: number, yaw: number) => {
    const outline = (half: number, top: number) => {
      const s = new THREE.Shape();
      s.moveTo(-half, 0);
      s.lineTo(-half, top - half);
      s.absarc(0, top - half, half, Math.PI, 0, true);
      s.lineTo(half, 0);
      s.closePath();
      return s;
    };
    const dark = new THREE.ShapeGeometry(outline(w / 2, h), 12);
    dark.translate(0, 0, front);
    place(dark, '#14100d', x, y, z, yaw);
    const ring = outline(w / 2 + frame, h + frame);
    ring.holes.push(outline(w / 2, h));
    place(new THREE.ExtrudeGeometry(ring, { depth: front + 0.3, bevelEnabled: false, curveSegments: 12 }), '#e6dcc6', x, y, z, yaw);
    // Keystone.
    place(boxAt(0.5, frame + 0.35, front + 0.42, 0, h + frame / 2, (front + 0.42) / 2), '#cfc2a6', x, y, z, yaw);
  };

  // The stair door: in the wall face between the ground door and the landing, clear of the plinth (0.6 m proud).
  const { door, landing } = deck.stair;
  const length = Math.hypot(door.x - landing.x, door.z - landing.z) || 1;
  const out = [(door.x - landing.x) / length, (door.z - landing.z) / length];
  const yaw = Math.atan2(out[0], out[1]);
  let back = 0;
  while (back < length && !def.obstacles.some((o) => overWall(o, door.x - out[0] * back, door.z - out[1] * back))) back += 0.05;
  const face = [door.x - out[0] * back, door.z - out[1] * back];
  arch(3.6, 5.4, 0.64, 0.6, face[0], 0, face[1], yaw);
  // The first steps, just visible in the dark.
  for (let i = 0; i < 3; i++) place(boxAt(3.5, 0.28 * (i + 1), 0.05, 0, 0.14 * (i + 1), 0.67 - i * 0.008), ['#6b6152', '#4a4238', '#2e2822'][i], face[0], 0, face[1], yaw);

  // The gatehouse stands higher than the walkway and across it: an opening where each strip meets its inner face.
  const cx = def.size.w / 2, cz = def.size.h / 2;
  for (const gate of def.obstacles) {
    if (gate.kind !== 'city_wall' || gate.variant !== 'gate' || (gate.height ?? 14) < deck.y + 3) continue;
    const alongX = gate.w! >= gate.d!;
    const rad = ((gate.rot ?? 0) * Math.PI) / 180;
    const thin = alongX ? [Math.sin(rad), Math.cos(rad)] : [Math.cos(rad), -Math.sin(rad)];
    const inner = (cx - gate.x) * thin[0] + (cz - gate.z) * thin[1] >= 0 ? 1 : -1;
    const n = [thin[0] * inner, thin[1] * inner];
    const t = Math.min(gate.w!, gate.d!) / 2;
    for (const r of deck.rects) {
      const alongZ = r.d >= r.w;
      const mid = alongZ ? r.x + r.w / 2 : r.z + r.d / 2;
      const across = alongZ ? n[1] : n[0];
      if (Math.abs(across) < 0.1) continue;
      const x = alongZ ? mid : gate.x + (t - (mid - gate.z) * n[1]) / n[0];
      const z = alongZ ? gate.z + (t - (mid - gate.x) * n[0]) / n[1] : mid;
      if (x < r.x || x > r.x + r.w || z < r.z || z > r.z + r.d) continue;
      arch(2.4, 2.7, 0.16, 0.35, x, deck.y, z, Math.atan2(n[0], n[1]));
    }
  }

  for (const prop of deck.props ?? []) {
    const turn = ((prop.rot ?? 0) * Math.PI) / 180;
    const add = (g: THREE.BufferGeometry, color: string) => place(g, color, prop.x, deck.y, prop.z, turn);
    if (prop.kind === 'quiver') {
      // A barrel-like quiver of arrows, fletchings up.
      add(new THREE.CylinderGeometry(0.2, 0.16, 0.7, 8).translate(0, 0.35, 0), '#6a4426');
      add(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 8).translate(0, 0.66, 0), '#c99a2e');
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2, ax = Math.cos(a) * 0.1, az = Math.sin(a) * 0.1;
        add(boxAt(0.03, 0.5, 0.03, ax, 0.85, az), '#b08a5a');
        add(boxAt(0.09, 0.16, 0.03, ax, 1.05, az), i % 2 ? '#b23a34' : '#e8e2d4');
      }
    } else if (prop.kind === 'target') {
      // A round straw butt on two legs with painted rings and a couple of arrows in it.
      for (const side of [-1, 1]) add(boxAt(0.09, 1.5, 0.09, side * 0.42, 0.75, -0.16), '#6a4a2c');
      const disc = (r: number, d: number, z: number, color: string) => add(new THREE.CylinderGeometry(r, r, d, 18).rotateX(Math.PI / 2).translate(0, 1.15, z), color);
      disc(0.68, 0.24, 0, '#d8b563');
      disc(0.5, 0.03, 0.125, '#efe8d8');
      disc(0.34, 0.03, 0.14, '#b23a34');
      disc(0.15, 0.03, 0.155, '#e9c54a');
      for (const [ax, ay] of [[0.08, 1.22], [-0.22, 1.02]]) {
        add(boxAt(0.03, 0.03, 0.55, ax, ay, 0.4), '#8a6a42');
        add(boxAt(0.11, 0.11, 0.12, ax, ay, 0.62), '#e8e2d4');
      }
    } else {
      // A torch in an iron hook on the breastwork (its flame is paint: no light, no extra draw call).
      add(boxAt(0.08, 0.08, 0.4, 0, 1.25, 0.1), '#2f3036');
      add(new THREE.CylinderGeometry(0.07, 0.05, 0.8, 6).translate(0, 1.45, 0.28), '#5a3a22');
      add(new THREE.ConeGeometry(0.16, 0.45, 7).translate(0, 2.05, 0.28), '#ff9a2e');
      add(new THREE.ConeGeometry(0.09, 0.26, 7).translate(0, 1.98, 0.36), '#ffe08a');
    }
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  const details = new THREE.Mesh(geo(merged), mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
  details.name = 'deck-details';
  return details;
}

/**
 * A banner post (Caelum's avenue): a thin iron pole with a gold finial and a cross bar, and a cloth in
 * `variant` hanging from it that sways from the shared clock (thin: never an occluder, never fades).
 */
function banner(g: THREE.Group, o: TownObstacle, mat: MatFn, geo: GeoFn, animators: Animator[]): void {
  const h = o.height ?? 6;
  const color = typeof o.variant === 'string' ? o.variant : '#2a4a8a';
  const iron = mat('#2f3036', { metalness: 0.5, roughness: 0.5 });
  const gold = mat('#d9b04a', { metalness: 0.6, roughness: 0.35 });
  g.add(mesh(geo(new THREE.CylinderGeometry(0.06, 0.09, h, 6)), iron, h / 2));
  g.add(mesh(geo(new THREE.CylinderGeometry(0.18, 0.22, 0.3, 8)), iron, 0.15));
  g.add(mesh(geo(new THREE.SphereGeometry(0.12, 8, 6)), gold, h + 0.1));
  const bar = mesh(geo(new THREE.BoxGeometry(1.2, 0.06, 0.06)), iron, h - 0.2);
  g.add(bar);
  const pivot = new THREE.Group();
  pivot.position.set(0, h - 0.24, 0.07);
  const clothGeo = geo(new THREE.PlaneGeometry(1, 2.4, 2, 4));
  clothGeo.translate(0, -1.2, 0);
  // A swallow-tail cut: the bottom middle vertex rises.
  const pos = clothGeo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -2.39 && Math.abs(pos.getX(i)) < 0.01) pos.setY(i, -2.0);
  const cloth = mesh(clothGeo, mat(color, { side: THREE.DoubleSide, flatShading: false }), 0);
  cloth.name = 'banner-cloth';
  const emblem = mesh(geo(new THREE.CircleGeometry(0.26, 6)), mat('#e8c25a', { side: THREE.DoubleSide, metalness: 0.3 }), -0.9);
  emblem.position.z = 0.01;
  cloth.add(emblem);
  pivot.add(cloth);
  g.add(pivot);
  const phase = (o.x * 0.37 + o.z * 0.61) % (Math.PI * 2);
  animators.push((now) => {
    cloth.rotation.x = 0.09 * Math.sin(now * 0.0019 + phase) + 0.03 * Math.sin(now * 0.0047 + phase * 2);
    cloth.rotation.z = 0.025 * Math.sin(now * 0.0013 + phase);
  });
}

/**
 * Caelum's noble fountain, sized by its footprint radius `r`: a low iron railing on the rim, flower beds in
 * eight arcs inside it, an octagonal stone basin with animated water and ripples, a pedestal with an upper
 * bowl spilling a thin curtain, and an original low-poly knight statue on top (primitives only).
 */
function nobleFountain(g: THREE.Group, r: number, p: Palette, mat: MatFn, geo: GeoFn, own: OwnFn, animators: Animator[]): void {
  const k = r / 3;
  const stone = mat('#e2d9c4');
  const basinR = r * 0.58, surface = 0.55;
  // Octagonal basin, its rim, and the stone apron round it.
  const basinParts: THREE.BufferGeometry[] = [];
  const oct = (rt: number, rb: number, h: number, y: number) => { const c = new THREE.CylinderGeometry(rt, rb, h, 8); c.rotateY(Math.PI / 8); c.translate(0, y, 0); return c; };
  basinParts.push(oct(basinR, basinR * 1.04, 0.6, 0.3), oct(basinR + 0.18, basinR + 0.18, 0.14, 0.63), oct(r * 0.66, r * 0.66, 0.06, 0.03));
  // Pedestal: plinth, shaft, the upper bowl, and the statue's base block.
  const shaftTop = surface + 1.9 * k;
  const plinth = new THREE.CylinderGeometry(0.62 * k, 0.72 * k, 0.5, 8); plinth.translate(0, surface + 0.25, 0); basinParts.push(plinth);
  const shaft = new THREE.CylinderGeometry(0.3 * k, 0.36 * k, shaftTop - surface - 0.5, 8); shaft.translate(0, surface + 0.5 + (shaftTop - surface - 0.5) / 2, 0); basinParts.push(shaft);
  const bowl = new THREE.CylinderGeometry(1.0 * k, 0.45 * k, 0.3, 12); bowl.translate(0, surface + 1.1 * k, 0); basinParts.push(bowl);
  basinParts.push(boxAt(0.8 * k, 0.35 * k, 0.8 * k, 0, shaftTop + 0.175 * k, 0));
  g.add(mergedMesh(basinParts, stone, geo, 'fountain-stone'));

  const basinMap = own(waterTexture(p.water));
  basinMap.repeat.set(3, 3);
  const basinMat = own(new THREE.MeshStandardMaterial({ color: '#ffffff', map: basinMap, roughness: 0.15, emissive: p.water, emissiveIntensity: 0.2, transparent: true, opacity: 0.88 }));
  const water = mesh(geo(new THREE.CircleGeometry(basinR - 0.05, 8, Math.PI / 8)), basinMat, surface + 0.02);
  water.rotation.x = -Math.PI / 2;
  water.name = 'fountain-water';
  water.userData['noShadow'] = true;
  g.add(water);
  const bowlY = surface + 1.1 * k + 0.16;
  const bowlWater = mesh(geo(new THREE.CircleGeometry(0.9 * k, 12)), basinMat, bowlY);
  bowlWater.rotation.x = -Math.PI / 2;
  bowlWater.userData['noShadow'] = true;
  g.add(bowlWater);
  const curtainMap = own(waterTexture(null));
  curtainMap.repeat.set(3, 1);
  const curtainMat = own(new THREE.MeshStandardMaterial({ color: '#ffffff', map: curtainMap, emissive: p.water, emissiveIntensity: 0.3, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
  const curtainH = bowlY - surface;
  const curtain = mesh(geo(new THREE.CylinderGeometry(1.0 * k, 1.25 * k, curtainH, 16, 1, true)), curtainMat, surface + curtainH / 2);
  curtain.name = 'fountain-curtain';
  curtain.userData['noShadow'] = true;
  g.add(curtain);
  const ringGeo = geo(new THREE.RingGeometry(0.92, 1, 32));
  const ripples = [0, 1, 2].map(() => {
    const ring = mesh(ringGeo, own(new THREE.MeshBasicMaterial({ color: '#e8f6ff', transparent: true, depthWrite: false })), surface + 0.04);
    ring.rotation.x = -Math.PI / 2;
    ring.name = 'fountain-ripple';
    ring.userData['noShadow'] = true;
    g.add(ring);
    return ring;
  });
  animators.push((now) => {
    curtainMap.offset.y = frac(now * 0.0007);
    basinMap.offset.set(frac(now * 0.00004), frac(now * 0.00006));
    ripples.forEach((ring, i) => {
      const phase = frac(now / 2600 + i / ripples.length);
      const radius = 1.3 * k + phase * (basinR - 1.4 * k);
      ring.scale.set(radius, radius, 1);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - phase);
    });
  });

  // The knight (about 2 m × k): legs, tabard, chest, arms, a helmed head, a sword raised, a kite shield.
  const bronze = mat('#93a493', { metalness: 0.3, roughness: 0.55 });
  const sy = shaftTop + 0.35 * k;
  const s = (v: number) => v * k;
  const knight: THREE.BufferGeometry[] = [
    boxAt(s(0.2), s(0.8), s(0.24), s(-0.14), sy + s(0.4), 0), boxAt(s(0.2), s(0.8), s(0.24), s(0.14), sy + s(0.4), 0),
    boxAt(s(0.6), s(0.5), s(0.32), 0, sy + s(1.0), 0),
    boxAt(s(0.66), s(0.5), s(0.36), 0, sy + s(1.45), 0),
    boxAt(s(0.18), s(0.6), s(0.18), s(-0.42), sy + s(1.35), 0),
    boxAt(s(0.18), s(0.62), s(0.18), s(0.42), sy + s(1.78), 0),
    boxAt(s(0.08), s(1.5), s(0.04), s(0.42), sy + s(2.6), 0),
    boxAt(s(0.4), s(0.08), s(0.1), s(0.42), sy + s(1.95), 0),
  ];
  const head = new THREE.SphereGeometry(s(0.2), 8, 6); head.translate(0, sy + s(1.92), 0); knight.push(head);
  const helm = new THREE.ConeGeometry(s(0.22), s(0.3), 8); helm.translate(0, sy + s(2.18), 0); knight.push(helm);
  const shield = new THREE.CylinderGeometry(s(0.32), s(0.06), s(0.8), 6); shield.scale(1, 1, 0.15); shield.translate(s(-0.52), sy + s(1.2), s(0.16)); knight.push(shield);
  const statue = mergedMesh(knight, bronze, geo, 'fountain-statue');
  // The statue faces the bottom of the screen (world +x +z).
  statue.rotation.y = Math.PI / 4;
  g.add(statue);

  // Flower beds: eight arcs between the basin apron and the railing, with a low stone curb, soil and blooms.
  const inner = r * 0.68, outer = r * 0.92;
  const beds = new THREE.Group();
  beds.name = 'fountain-beds';
  const soil: THREE.BufferGeometry[] = [], curbs: THREE.BufferGeometry[] = [];
  const blooms: THREE.BufferGeometry[][] = [[], [], [], []];
  const tones = ['#e86a8a', '#f2c94c', '#ffffff', '#b07ad8'];
  const rng = new Mulberry32(`fountain-beds:${r}`);
  const gap = 0.18;
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2 + gap / 2, len = (Math.PI * 2) / 8 - gap;
    const ring = new THREE.RingGeometry(inner, outer, 6, 1, a0, len);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, 0.2, 0);
    soil.push(ring);
    for (const rr of [inner, outer]) {
      const curb = new THREE.CylinderGeometry(rr, rr, 0.22, 6, 1, true, a0 + Math.PI / 2, len);
      curb.translate(0, 0.11, 0);
      curbs.push(curb);
    }
    for (let b = 0; b < Math.round(7 * k); b++) {
      const a = a0 + rng.next() * len, rad = inner + 0.15 + rng.next() * (outer - inner - 0.3);
      const bloom = new THREE.IcosahedronGeometry(0.13 + rng.next() * 0.06, 0);
      bloom.translate(Math.cos(a) * rad, 0.32, -Math.sin(a) * rad);
      blooms[Math.floor(rng.next() * tones.length)].push(bloom);
    }
  }
  beds.add(mergedMesh(soil, mat('#5a4030', { side: THREE.DoubleSide }), geo, 'fountain-soil'));
  beds.add(mergedMesh(curbs, mat('#cfc4ab', { side: THREE.DoubleSide }), geo, 'fountain-curbs'));
  blooms.forEach((list, i) => { if (list.length) { const m = mergedMesh(list, mat(tones[i]), geo, 'fountain-blooms'); m.userData['noShadow'] = true; beds.add(m); } });
  g.add(beds);

  // Low iron railing on the rim: posts with spear tips and two rails.
  const iron = mat('#2f3036', { metalness: 0.5, roughness: 0.5 });
  const railR = r * 0.96;
  const railing: THREE.BufferGeometry[] = [];
  const posts = Math.max(24, Math.round(railR * 9));
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2;
    railing.push(boxAt(0.05, 0.7, 0.05, Math.cos(a) * railR, 0.35, Math.sin(a) * railR));
    const tip = new THREE.ConeGeometry(0.05, 0.12, 4); tip.translate(Math.cos(a) * railR, 0.76, Math.sin(a) * railR); railing.push(tip);
  }
  for (const y of [0.2, 0.6]) { const rail = new THREE.TorusGeometry(railR, 0.025, 4, 48); rail.rotateX(Math.PI / 2); rail.translate(0, y, 0); railing.push(rail); }
  g.add(mergedMesh(railing, iron, geo, 'fountain-railing'));
}

/** The roof starts this far below the top of the walls. */
export const ROOF_EAVE_DROP = 0.12;

export interface HouseVariation {
  height: number;
  roofHeight: number;
  overhang: number;
  stretchX: number;
  stretchZ: number;
  gable: boolean;
  wall: (base: string) => string;
  roof: (base: string) => string;
}

/** Giant tree crown greens (dark rainforest canopy), picked per lump. */
const GIANT_CROWN_GREENS = ['#1f3a24', '#233f26', '#284428', '#2d4a2a'];
/** Giant tree bark tint over the trunk's baked shading. */
const GIANT_BARK = '#7a6450';

/**
 * A giant rainforest tree: the arena's buttressed sapopema trunk under a dark, flattened crown. Built in the
 * trunk's own frame (ARENA_TRUNK_HEIGHT_M tall) and scaled uniformly to `height`, so it grows in every
 * direction alike. The crown (and the trunk's turn) vary per tree from its x,z; `variant` picks the crown shape.
 */
function giantTree(o: TownObstacle, mat: MatFn, geo: GeoFn): THREE.Group {
  const body = new THREE.Group();
  body.name = 'giant_tree:body';
  const rng = new Mulberry32(`giant_tree:${o.x}:${o.z}`);
  const between = (a: number, b: number) => a + (b - a) * rng.next();
  // The trunk geometry is shared and cached by the scenery module: never handed to `geo` (which disposes).
  const trunk = mesh(sceneryGeometry('trunk'), mat(GIANT_BARK, { vertexColors: true }));
  trunk.name = 'giant_tree:trunk';
  // The trunk stops inside the crown (its cut top would show through the lumps otherwise).
  trunk.scale.y = 0.9;
  body.add(trunk);
  const H = ARENA_TRUNK_HEIGHT_M;
  // Lumps as [x, y, z, radius, squash] in the 30 m frame; every crown top stays at or under H.
  const lumps: Array<[number, number, number, number, number]> = [];
  const variant = o.variant ?? 0;
  if (variant === 1) {
    // Layered: three tiers narrowing upwards.
    lumps.push([0, H - 8.5, 0, 8, 0.38], [between(-1, 1), H - 4.6, between(-1, 1), 6, 0.42], [between(-0.4, 0.4), H - 1.2, between(-0.4, 0.4), 3.8, 0.5]);
  } else if (variant === 2) {
    // Umbrella: one wide flat canopy with lobes round its rim.
    lumps.push([0, H - 1.8, 0, 9, 0.3]);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + between(0, 1.2); lumps.push([Math.cos(a) * 6.8, H - 3.4, Math.sin(a) * 6.8, between(4, 5.2), 0.34]); }
  } else {
    // Round: a big middle lump with smaller ones round it.
    lumps.push([0, H - 3, 0, 7.2, 0.5]);
    const n = 4 + Math.floor(rng.next() * 3);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + between(0, 1.2); lumps.push([Math.cos(a) * 5.6, H - 5.6 + between(-0.8, 0.8), Math.sin(a) * 5.6, between(3.8, 5.2), 0.5]); }
    for (let k = 0; k < 2; k++) { const a = between(0, Math.PI * 2); lumps.push([Math.cos(a) * 2.6, H - 1.2, Math.sin(a) * 2.6, between(3, 3.8), 0.55]); }
  }
  const parts = lumps.map(([x, y, z, r, squash], k) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const pos = g.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const s = 1 + 0.18 * Math.sin(Math.round(v.x * 100) * 12.9898 + Math.round(v.y * 100) * 78.233 + Math.round(v.z * 100) * 37.719 + k * 3.1);
      pos.setXYZ(i, v.x * s, v.y * s * squash, v.z * s);
    }
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    const base = new THREE.Color(GIANT_CROWN_GREENS[Math.floor(rng.next() * GIANT_CROWN_GREENS.length)]);
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      // Lit on top, dark beneath.
      const up = Math.max(0, Math.min(1, (pos.getY(i) - (y - r * squash)) / (2 * r * squash)));
      const l = 0.6 + 0.6 * up;
      colors.set([base.r * l, base.g * l, base.b * l], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });
  const crownGeometry = geo(mergeGeometries(parts)!);
  for (const part of parts) part.dispose();
  crownGeometry.computeVertexNormals();
  const crown = mesh(crownGeometry, mat('#ffffff', { vertexColors: true }));
  crown.name = 'giant_tree:crown';
  body.add(crown);
  body.rotation.y = rng.next() * Math.PI * 2;
  body.scale.setScalar((o.height ?? 18) / H);
  return body;
}

/** Deterministic small variations of one house (same house, same look, on every client). */
export function houseVariation(o: Pick<TownObstacle, 'x' | 'z'>): HouseVariation {
  const rng = new Mulberry32(`house:${o.x}:${o.z}`);
  const between = (a: number, b: number) => a + (b - a) * rng.next();
  const height = between(0.92, 1.1);
  const roofHeight = between(0.85, 1.25);
  const overhang = between(0.45, 0.7);
  const stretchX = between(0.9, 1.15);
  const stretchZ = between(0.9, 1.15);
  const gable = rng.next() < 0.45;
  const wallShift = [between(-0.015, 0.015), between(-0.06, 0.06), between(-0.05, 0.05)] as const;
  const roofShift = [between(-0.04, 0.04), between(-0.12, 0.12), between(-0.08, 0.08)] as const;
  const shift = (base: string, [hh, ss, ll]: readonly [number, number, number]) => `#${new THREE.Color(base).offsetHSL(hh, ss, ll).getHexString()}`;
  return { height, roofHeight, overhang, stretchX, stretchZ, gable, wall: (b) => shift(b, wallShift), roof: (b) => shift(b, roofShift) };
}

function triangles(positions: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Hip roof over a w×d rectangle (base at y=0, centred): a ridge along the longer
 * side, trapezoids on the long sides and triangles on the short ones (a square
 * gives a pyramid). Built straight on the rectangle, so it never skews.
 */
export function hipRoofGeometry(w: number, d: number, h: number): THREE.BufferGeometry {
  const alongX = w >= d;
  const a = (alongX ? w : d) / 2;
  const b = (alongX ? d : w) / 2;
  const r = Math.max(0, a - b);
  // Local frame: long axis = u, short = v; map (u, y, v) to (x, y, z).
  const P = (u: number, y: number, v: number) => (alongX ? [u, y, v] : [v, y, u]);
  const c1 = P(-a, 0, -b), c2 = P(a, 0, -b), c3 = P(a, 0, b), c4 = P(-a, 0, b);
  const r1 = P(-r, h, 0), r2 = P(r, h, 0);
  const tris = [
    // long sides
    c1, r1, r2, c1, r2, c2,
    c3, r2, r1, c3, r1, c4,
    // ends
    c2, r2, c3,
    c4, r1, c1,
  ];
  return triangles(tris.flat());
}

/** Gable roof over a w×d rectangle: two slopes meeting at a ridge along the longer side, open ends. */
export function gableRoofGeometry(w: number, d: number, h: number): THREE.BufferGeometry {
  const alongX = w >= d;
  const a = (alongX ? w : d) / 2;
  const b = (alongX ? d : w) / 2;
  const P = (u: number, y: number, v: number) => (alongX ? [u, y, v] : [v, y, u]);
  const c1 = P(-a, 0, -b), c2 = P(a, 0, -b), c3 = P(a, 0, b), c4 = P(-a, 0, b);
  const r1 = P(-a, h, 0), r2 = P(a, h, 0);
  return triangles([c1, r1, r2, c1, r2, c2, c3, r2, r1, c3, r1, c4].flat());
}

/**
 * Wall piece closing one gable end, in the XY plane (x across the house's short
 * side), from the roof base up to just under the slopes.
 */
export function gableEndGeometry(w: number, d: number, roofW: number, roofD: number, roofH: number, drop: number): THREE.BufferGeometry {
  const half = Math.min(w, d) / 2;
  const roofHalf = Math.min(roofW, roofD) / 2;
  const slopeAt = (t: number) => roofH * (1 - Math.abs(t) / roofHalf) - 0.03;
  const shape = new THREE.Shape();
  shape.moveTo(-half, -drop);
  shape.lineTo(half, -drop);
  shape.lineTo(half, slopeAt(half));
  shape.lineTo(0, slopeAt(0));
  shape.lineTo(-half, slopeAt(-half));
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/**
 * Grass patches over the whole town (not tiled, so no repeating pattern): an
 * alpha mask from smooth value noise, with grass strokes inside the patches.
 */
/**
 * `ground.edge` over the square: clear in the middle, opaque at the border (so the square meets a skirt of
 * that colour without a seam), rising between, a blend of the square's and the circle's distance (soft corners).
 */
export function groundEdgeTexture(def: TownSceneDef): THREE.CanvasTexture | null {
  const color = def.ground.edge;
  if (!color) return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const c = new THREE.Color(color);
  const [r, g, b] = [c.r, c.g, c.b].map((v) => Math.round(v * 255));
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    // Pixel centres, but the outermost row/column reaches the border itself (u, v = ±1).
    const u = Math.max(-1, Math.min(1, ((i + 0.5) / size) * 2 - 1)) * (size / (size - 1));
    const v = Math.max(-1, Math.min(1, ((j + 0.5) / size) * 2 - 1)) * (size / (size - 1));
    const d = 0.7 * Math.max(Math.abs(u), Math.abs(v)) + 0.3 * Math.min(1, Math.hypot(u, v));
    const t = Math.max(0, Math.min(1, (d - 0.42) / 0.56));
    const k = (j * size + i) * 4;
    image.data[k] = r; image.data[k + 1] = g; image.data[k + 2] = b;
    image.data[k + 3] = Math.round(Math.pow(t, 1.4) * 255);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function groundMixTexture(def: TownSceneDef): THREE.CanvasTexture | null {
  const mix = def.ground.mix;
  if (!mix) return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = new Mulberry32(`${def.mapId}:ground-mix`);
  // Value noise on a few octaves, from a seeded lattice.
  const octaves = [8, 16, 32].map((cells) => ({ cells, grid: Array.from({ length: (cells + 1) * (cells + 1) }, () => rng.next()) }));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (u: number, v: number) => {
    let sum = 0, weight = 0, amp = 1;
    for (const { cells, grid } of octaves) {
      const x = u * cells, y = v * cells;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      const fx = smooth(x - x0), fy = smooth(y - y0);
      const at = (i: number, j: number) => grid[Math.min(cells, j) * (cells + 1) + Math.min(cells, i)];
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
      const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
      sum += (top * (1 - fy) + bottom * fy) * amp;
      weight += amp;
      amp *= 0.5;
    }
    return sum / weight;
  };
  const coverage = Math.max(0, Math.min(1, mix.coverage));
  const threshold = 1 - coverage; // noise is ~uniform around 0.5; centre the cut on the coverage
  const cut = 0.5 + (threshold - 0.5) * 0.5;
  const image = ctx.createImageData(size, size);
  const base = new THREE.Color(mix.color);
  const accent = new THREE.Color(mix.accent);
  const alphaAt = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const n = noise(i / size, j / size);
    const alpha = Math.max(0, Math.min(1, (n - cut) / 0.12));
    alphaAt[j * size + i] = alpha;
    const k = (j * size + i) * 4;
    const tint = Math.max(0, Math.min(1, (n - cut) * 4));
    image.data[k] = (base.r * (1 - tint) + accent.r * tint) * 255;
    image.data[k + 1] = (base.g * (1 - tint) + accent.g * tint) * 255;
    image.data[k + 2] = (base.b * (1 - tint) + accent.b * tint) * 255;
    image.data[k + 3] = alpha * 255;
  }
  ctx.putImageData(image, 0, 0);
  // Blades: short strokes inside the patches, a few spilling onto the clay at their edges.
  for (let i = 0; i < 9000; i++) {
    const x = rng.next() * size, y = rng.next() * size;
    const alpha = alphaAt[Math.floor(y) * size + Math.floor(x)];
    if (alpha <= 0.05 && rng.next() > 0.04) continue;
    ctx.globalAlpha = (0.2 + rng.next() * 0.35) * Math.max(0.3, alpha);
    ctx.fillStyle = rng.next() < 0.5 ? mix.accent : mix.color;
    ctx.fillRect(x, y, 1, 1 + rng.next() * 1.5);
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
