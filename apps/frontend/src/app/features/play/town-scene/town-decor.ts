/**
 * A town's visual-only decor (`TownSceneDef.decor`): a skirt of ground beyond the 72×72 walkable square
 * and scattered scenery round it (and low kinds inside it). Nothing here blocks: decor never enters
 * TownNav, POIs or vases, and the API never reads it.
 *
 * Every kind is one InstancedMesh (instance colour tints the per-vertex shading, as ArenaProps does);
 * positions come from Mulberry32 seeded per zone, so every client lays the same town out.
 */
import * as THREE from 'three';
import { Mulberry32, TOWN_DECOR_KINDS, TOWN_DECOR_LOW_KINDS, mulberry32Seed, type TownDecorZone, type TownSceneDef } from '@nanommo/shared';
import { BUNTING_HEIGHT_M, CLOTHESLINE_HEIGHT_M, KNOLL_SINK_M, WINDMILL_HUB, loadSceneryModels, sceneryGeometry, spanGeometry, windmillSailAngle, type SceneryKind } from '../../../shared/scenery/scenery-geometry';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MODEL_PROPS, type ArenaPropKind } from '../arena/arena-prop-layout';
import { applyMeadow, type MeadowParams } from '../../../shared/scenery/meadow-shader';

export interface DecorInstance {
  kind: string; x: number; z: number; rotY: number; scale: number; tint: string | null;
  /** `bunting` / `clothesline` props: the span's far end and rope heights. */
  to?: [number, number]; heights?: [number, number];
}
const SPAN_KINDS = new Set(['bunting', 'clothesline']);

export interface TownDecorBuilt {
  group: THREE.Group;
  /**
   * Counted over what is built so far: the modelled kinds (props.glb) join once `loaded` settles, so
   * read these after `await loaded` for the full town.
   */
  readonly triangles: number;
  readonly drawCalls: number;
  /** Turns what moves on its own (windmill sails) from the shared clock. */
  update(nowMs: number): void;
  /** Settles once the modelled kinds are in (or failed to load: the town is drawn without them). */
  loaded: Promise<void>;
  dispose(): void;
}

/** Skirt ground mesh: a grid this fine (m) keeps the fade smooth round the square's corners. */
const SKIRT_CELL_M = 4;
/** The skirt sits just under the square's own ground (they never overlap; this only hides the seam). */
const SKIRT_Y = -0.01;
/** Metres per tile of the ground pattern (the square's texture repeats every 6 m too). */
const GROUND_TILE_M = 6;
/** `meadow` ground: the Green Grounds grass tile (tools/arena-assets), one tile every this many metres. */
export const MEADOW_GROUND_URL = '/assets/arena/green_grounds/ground.webp';
export const MEADOW_TILE_M = 4;
/** The Green Grounds dry patches (arena-scenery LIGHTS.green_grounds.meadow). */
export const TOWN_MEADOW: MeadowParams = { dry: '#caa44e', cover: 0.33, scale: 9 };
/** Rejection-sampling budget per wanted instance. */
const ATTEMPTS_PER_INSTANCE = 30;

/**
 * Instance colour of a kind when the catalogue gives none: most procedural kinds bake only grey shading
 * per vertex, so they need a hue (values picked from the arena regions). Kinds with baked colours
 * (tree, fence) stay white.
 */
const DEFAULT_TINT: Record<string, string> = {
  trunk: '#6b5a48', bigleaf: '#4a7a3e', sprout: '#5f8f44', bush: '#2e4a20', fern: '#5f8f4f', shrub: '#5a7a4c',
  tuft: '#6f8f5a', flowers: '#ffffff', stump: '#9a8a7a', deadtree: '#a08c78', mossrock: '#9aa090', rock: '#8c7c62',
  crag: '#8c6a4c', snow: '#c8ced6', puddle: '#101218', peak: '#e8eaee', hill: '#8c6040', knoll: '#84aa42',
  column: '#d8d0c0', wall: '#c8bca8', arch: '#d8d0c0', tree: '#ffffff', fence: '#ffffff', sapopema: '#ffffff',
};

const isLow = (kind: string) => TOWN_DECOR_LOW_KINDS.includes(kind);
const inSquare = (def: TownSceneDef, x: number, z: number) => x >= 0 && x <= def.size.w && z >= 0 && z <= def.size.h;
/** Distance (m) from (x, z) to the walkable square (0 inside or on its edge). */
function distanceToSquare(def: TownSceneDef, x: number, z: number): number {
  return Math.hypot(Math.max(0, -x, x - def.size.w), Math.max(0, -z, z - def.size.h));
}

interface ZoneShape { contains(x: number, z: number): boolean; area: number; box: [number, number, number, number] }

function zoneShape(def: TownSceneDef, zone: TownDecorZone): ZoneShape {
  const { w, h } = def.size;
  if ('ring' in zone.shape) {
    const { inner, outer } = zone.shape.ring;
    // Area of the square grown by r (rounded corners), minus the inner one.
    const grown = (r: number) => w * h + 2 * r * (w + h) + Math.PI * r * r;
    return {
      // A band outside the square only: inner 0 starts at the border, never inside.
      contains: (x, z) => { if (inSquare(def, x, z)) return false; const d = distanceToSquare(def, x, z); return d >= inner && d <= outer; },
      area: grown(outer) - grown(inner),
      box: [-outer, -outer, w + outer, h + outer],
    };
  }
  const poly = zone.shape.poly;
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
    area += x0 * z1 - x1 * z0;
  }
  const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]);
  return {
    contains: (x, z) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i], [xj, zj] = poly[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    },
    area: Math.abs(area) / 2,
    box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
  };
}

/** One zone's instances: Poisson-ish rejection sampling (uniform candidates, refused when too close). */
function zoneLayout(def: TownSceneDef, zone: TownDecorZone): DecorInstance[] {
  const shape = zoneShape(def, zone);
  const rng = new Mulberry32(mulberry32Seed(zone.seed));
  const [x0, z0, x1, z1] = shape.box;
  // Grid of accepted points, cells as wide as the zone's largest gap: neighbours are one cell away at most.
  const cell = Math.max(1, ...zone.scatter.map(s => s.minGap));
  const grid = new Map<string, Array<{ x: number; z: number; gap: number }>>();
  const key = (i: number, j: number) => `${i},${j}`;
  const clear = (x: number, z: number, gap: number) => {
    const ci = Math.floor(x / cell), cj = Math.floor(z / cell);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      for (const p of grid.get(key(i, j)) ?? []) if (Math.hypot(p.x - x, p.z - z) < Math.max(gap, p.gap)) return false;
    }
    return true;
  };
  const out: DecorInstance[] = [];
  for (const scatter of zone.scatter) {
    if (!TOWN_DECOR_KINDS.includes(scatter.kind)) continue;
    const wanted = Math.round(scatter.density * shape.area);
    const low = isLow(scatter.kind);
    let placed = 0;
    for (let attempt = 0; attempt < wanted * ATTEMPTS_PER_INSTANCE && placed < wanted; attempt++) {
      const x = x0 + rng.next() * (x1 - x0), z = z0 + rng.next() * (z1 - z0);
      if (!shape.contains(x, z) || (!low && inSquare(def, x, z)) || !clear(x, z, scatter.minGap)) continue;
      const k = key(Math.floor(x / cell), Math.floor(z / cell));
      const cellList = grid.get(k);
      if (cellList) cellList.push({ x, z, gap: scatter.minGap }); else grid.set(k, [{ x, z, gap: scatter.minGap }]);
      const [smin, smax] = scatter.scale;
      out.push({ kind: scatter.kind, x, z, rotY: rng.next() * Math.PI * 2, scale: smin + rng.next() * (smax - smin), tint: scatter.tint ?? null });
      placed++;
    }
  }
  return out;
}

/** Pure + deterministic: same def → same list (Mulberry32 per zone seed). Honors density, minGap (Poisson-ish rejection), zone shape, and never places inside the walkable square except low kinds. */
export function decorLayout(def: TownSceneDef): DecorInstance[] {
  const decor = def.decor;
  if (!decor) return [];
  const out: DecorInstance[] = [];
  for (const zone of decor.zones ?? []) out.push(...zoneLayout(def, zone));
  for (const p of decor.props ?? []) {
    if (!TOWN_DECOR_KINDS.includes(p.kind) || (!isLow(p.kind) && inSquare(def, p.x, p.z))) continue;
    out.push({
      kind: p.kind, x: p.x, z: p.z, rotY: ((p.rot ?? 0) * Math.PI) / 180, scale: p.scale ?? 1, tint: p.tint ?? null,
      ...(p.to ? { to: p.to } : {}), ...(p.heights ? { heights: p.heights } : {}),
    });
  }
  return out;
}

/** 0 at the square's edge, 1 at `extent` metres out (smoothstep, so the fade has no hard start or end). */
function skirtFade(def: TownSceneDef, x: number, z: number): number {
  const extent = def.decor?.skirt.extent ?? 0;
  if (extent <= 0) return 1;
  const t = Math.min(1, distanceToSquare(def, x, z) / extent);
  return t * t * (3 - 2 * t);
}

/** Ground colour at world (x,z): playable texture inside, skirt colour outside, lerping to fadeTo with distance from the square edge. */
export function skirtColorAt(def: TownSceneDef, x: number, z: number): string {
  const skirt = def.decor?.skirt;
  if (!skirt || inSquare(def, x, z)) return def.ground.base;
  // Same space as the shader's mix (linear working colours), so this is what the skirt shows.
  return `#${new THREE.Color(skirt.ground.base).lerp(new THREE.Color(skirt.fadeTo), skirtFade(def, x, z)).getHexString()}`;
}

/**
 * The skirt: a ring of ground round the square (the square keeps its own plane and texture), from
 * -extent to size + extent. A ring rather than one big plane under the square: the two never overlap,
 * so there is no z-fighting at any zoom (y = -0.01 only hides the seam), and the square's ground and
 * its grass overlay stay exactly as they were. The texture tiles on world metres like the square's, so
 * the pattern runs on across the edge; a per-vertex `skirtFade` mixes it towards `fadeTo`.
 */
function skirtMesh(def: TownSceneDef): THREE.Mesh {
  const skirt = def.decor!.skirt;
  const { w, h } = def.size;
  const steps = (from: number, to: number) => {
    const n = Math.max(1, Math.ceil((to - from) / SKIRT_CELL_M));
    return Array.from({ length: n }, (_, i) => from + ((to - from) * i) / n);
  };
  // Painted regions need vertices along the square's sides too (else one quad spans its whole width).
  const across = (n: number) => (skirt.regions?.length ? steps(0, n) : steps(0, n).slice(0, 1));
  const xs = [...steps(-skirt.extent, 0), ...across(w), ...steps(w, w + skirt.extent), w + skirt.extent];
  const zs = [...steps(-skirt.extent, 0), ...across(h), ...steps(h, h + skirt.extent), h + skirt.extent];
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], fades: number[] = [], index: number[] = [];
  const regions = skirt.regions ?? [];
  const regionColors = regions.map(r => new THREE.Color(r.color));
  const painted: number[] = [];
  for (const z of zs) for (const x of xs) {
    positions.push(x, SKIRT_Y, z);
    normals.push(0, 1, 0);
    uvs.push(x / GROUND_TILE_M, -z / GROUND_TILE_M);
    fades.push(skirtFade(def, x, z));
    if (!regions.length) continue;
    // Each region fades in over SKIRT_REGION_FEATHER_M round its edge; where two meet, their colours blend at
    // full strength (no half-painted seam between neighbours).
    let sum = 0, r = 0, g = 0, b = 0;
    regions.forEach((region, i) => { const w = regionWeight(region.poly, x, z); sum += w; r += w * regionColors[i].r; g += w * regionColors[i].g; b += w * regionColors[i].b; });
    if (sum > 0) painted.push(r / sum, g / sum, b / sum, Math.min(1, sum)); else painted.push(0, 0, 0, 0);
  }
  const at = (i: number, j: number) => j * xs.length + i;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    if (xs[i] >= 0 && xs[i + 1] <= w && zs[j] >= 0 && zs[j + 1] <= h) continue; // the walkable square
    // (x0,z0) → (x0,z1) → (x1,z0) winds facing +y.
    // With painted regions the quads split along x = z (their borders run that way at the square's corners).
    if (regions.length) index.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j));
    else index.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('skirtFade', new THREE.Float32BufferAttribute(fades, 1));
  if (regions.length) geometry.setAttribute('skirtRegion', new THREE.Float32BufferAttribute(painted, 4));
  geometry.setIndex(index);

  const texture = groundCanvasTexture({ ...def, ground: skirt.ground });
  // The UVs are already in GROUND_TILE_M tiles (a meadow tiles every MEADOW_TILE_M).
  const tiles = skirt.ground.pattern === 'meadow' ? GROUND_TILE_M / MEADOW_TILE_M : 1;
  texture.repeat.set(tiles, tiles);
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 1, metalness: 0 });
  const fadeColor = { value: new THREE.Color(skirt.fadeTo) };
  // Painted regions keep the pattern's light and dark (relative to the skirt's base) in their own colour.
  const base = new THREE.Color(skirt.ground.base);
  const baseLuma = { value: Math.max(0.03, base.r * 0.299 + base.g * 0.587 + base.b * 0.114) };
  const hasRegions = regions.length > 0;
  material.onBeforeCompile = (shader) => {
    shader.uniforms['skirtFadeColor'] = fadeColor;
    shader.uniforms['skirtBaseLuma'] = baseLuma;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float skirtFade;\nvarying float vSkirtFade;${hasRegions ? '\nattribute vec4 skirtRegion;\nvarying vec4 vSkirtRegion;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSkirtFade = skirtFade;${hasRegions ? '\nvSkirtRegion = skirtRegion;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 skirtFadeColor;\nuniform float skirtBaseLuma;\nvarying float vSkirtFade;${hasRegions ? '\nvarying vec4 vSkirtRegion;' : ''}`)
      // A painted region keeps its own colour out to the skirt's edge (the scene fog still takes the distance).
      .replace('#include <map_fragment>', `#include <map_fragment>${hasRegions
        ? '\nfloat skirtLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\nvec3 skirtPainted = vSkirtRegion.rgb * clamp(0.75 + 0.25 * skirtLuma / skirtBaseLuma, 0.6, 1.25);'
        : ''}\ndiffuseColor.rgb = mix(diffuseColor.rgb, skirtFadeColor, vSkirtFade);${hasRegions ? '\ndiffuseColor.rgb = mix(diffuseColor.rgb, skirtPainted, vSkirtRegion.a);' : ''}`);
  };
  material.customProgramCacheKey = () => (hasRegions ? 'town-skirt-regions' : 'town-skirt');
  if (skirt.ground.pattern === 'meadow') applyMeadow(material, TOWN_MEADOW, { worldSpace: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'decor-skirt';
  mesh.receiveShadow = true;
  return mesh;
}

/** A skirt region fades in over this many metres, centred on its edge. */
const SKIRT_REGION_FEATHER_M = 8;

/** 0..1 weight of a skirt region at (x, z): 1 well inside, 0 well outside, smooth across the edge. */
function regionWeight(poly: [number, number][], x: number, z: number): number {
  let inside = false, dist = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const ex = xi - xj, ez = zi - zj, len2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - xj) * ex + (z - zj) * ez) / len2));
    dist = Math.min(dist, Math.hypot(x - (xj + t * ex), z - (zj + t * ez)));
  }
  const signed = inside ? dist : -dist;
  const t = Math.max(0, Math.min(1, signed / SKIRT_REGION_FEATHER_M + 0.5));
  return t * t * (3 - 2 * t);
}

const triangleCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/**
 * Builds the decor synchronously; modelled kinds (props.glb) are added when their download settles
 * (never after dispose). Decor casts no shadow: one InstancedMesh per kind cannot cast near the square
 * and not far from it, and the shadow box only reaches the square + 8 m (town-world); it still receives
 * the town's shadows.
 */
export function buildTownDecor(def: TownSceneDef): TownDecorBuilt {
  const group = new THREE.Group();
  group.name = 'town-decor';
  // Double-sided: fronds and leaves are single sheets. Lambert takes the scene fog.
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const skirt = def.decor ? skirtMesh(def) : null;
  if (skirt) group.add(skirt);
  const meshes: THREE.InstancedMesh[] = [];
  let disposed = false;

  const byKind = new Map<string, DecorInstance[]>();
  for (const item of decorLayout(def)) {
    const list = byKind.get(item.kind);
    if (list) list.push(item); else byKind.set(item.kind, [item]);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  const addKind = (kind: string, geometry: THREE.BufferGeometry, items: DecorInstance[]) => {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.name = `decor:${kind}`;
    const sink = kind === 'knoll' ? KNOLL_SINK_M : 0;
    items.forEach((item, i) => {
      mesh.setMatrixAt(i, m.compose(p.set(item.x, -sink, item.z), q.setFromAxisAngle(up, item.rotY), s.setScalar(item.scale)));
      mesh.setColorAt(i, color.set(item.tint ?? DEFAULT_TINT[kind] ?? '#ffffff'));
    });
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    meshes.push(mesh);
  };
  const isModel = (kind: string) => MODEL_PROPS.has(kind as ArenaPropKind);
  // Spans (bunting, clothesline with a `to`) are built per prop and merged into one mesh per kind (their own geometry).
  const spans: THREE.Mesh[] = [];
  for (const kind of SPAN_KINDS) {
    const items = byKind.get(kind) ?? [];
    const spanned = items.filter(item => item.to);
    if (!spanned.length) continue;
    byKind.set(kind, items.filter(item => !item.to));
    if (!byKind.get(kind)!.length) byKind.delete(kind);
    const fallback = kind === 'bunting' ? BUNTING_HEIGHT_M : CLOTHESLINE_HEIGHT_M;
    const parts = spanned.map(item => {
      const [tx, tz] = item.to!;
      const [h0, h1] = item.heights ?? [fallback, fallback];
      const g = spanGeometry(kind as 'bunting' | 'clothesline', Math.max(0.5, Math.hypot(tx - item.x, tz - item.z)), h0, h1);
      // Local +x runs to `to`: rotation.y = atan2(-dz, dx).
      g.rotateY(Math.atan2(-(tz - item.z), tx - item.x));
      g.translate(item.x, 0, item.z);
      return g;
    });
    const merged = mergeGeometries(parts)!;
    for (const part of parts) part.dispose();
    const span = new THREE.Mesh(merged, material);
    span.name = `decor:${kind}`;
    span.receiveShadow = true;
    group.add(span);
    spans.push(span);
  }
  for (const [kind, items] of byKind) if (!isModel(kind)) addKind(kind, sceneryGeometry(kind as SceneryKind), items);
  // Windmill sails: one instanced mesh turned from the shared clock about each windmill's hub.
  const windmills = byKind.get('windmill') ?? [];
  let sails: THREE.InstancedMesh | null = null;
  const sailBase: THREE.Matrix4[] = [];
  if (windmills.length) {
    sails = new THREE.InstancedMesh(sceneryGeometry('windmill_sails'), material, windmills.length);
    sails.name = 'decor:windmill_sails';
    sails.castShadow = false;
    sails.receiveShadow = true;
    windmills.forEach((item, i) => {
      sailBase.push(new THREE.Matrix4().compose(p.set(item.x, 0, item.z), q.setFromAxisAngle(up, item.rotY), s.setScalar(item.scale))
        .multiply(new THREE.Matrix4().makeTranslation(...WINDMILL_HUB)));
      sails!.setColorAt(i, color.set(item.tint ?? '#ffffff'));
    });
    group.add(sails);
    meshes.push(sails);
  }
  const spin = new THREE.Matrix4(), sailMatrix = new THREE.Matrix4();
  const update = (nowMs: number) => {
    if (!sails) return;
    spin.makeRotationZ(windmillSailAngle(nowMs));
    sailBase.forEach((base, i) => sails!.setMatrixAt(i, sailMatrix.multiplyMatrices(base, spin)));
    sails.instanceMatrix.needsUpdate = true;
  };
  update(0);
  const modelled = [...byKind].filter(([kind]) => isModel(kind));
  const loaded = !modelled.length ? Promise.resolve() : loadSceneryModels().then((geometries) => {
    if (disposed) return;
    for (const [kind, items] of modelled) { const g = geometries.get(kind as SceneryKind); if (g) addKind(kind, g, items); }
  }).catch(() => undefined);

  return {
    group,
    get triangles() {
      return (skirt ? triangleCount(skirt.geometry) : 0) + meshes.reduce((n, mesh) => n + triangleCount(mesh.geometry) * mesh.count, 0)
        + spans.reduce((n, span) => n + triangleCount(span.geometry), 0);
    },
    get drawCalls() { return (skirt ? 1 : 0) + meshes.length + spans.length; },
    update,
    loaded,
    dispose: () => {
      disposed = true;
      group.removeFromParent();
      material.dispose();
      // InstancedMesh.dispose frees its instance buffers only: the scenery geometries are shared and cached.
      for (const mesh of meshes) mesh.dispose();
      for (const span of spans) span.geometry.dispose();
      if (skirt) {
        skirt.geometry.dispose();
        const skirtMaterial = skirt.material as THREE.MeshStandardMaterial;
        skirtMaterial.map?.dispose();
        skirtMaterial.dispose();
      }
    },
  };
}

/** Tiled ground pattern drawn once on a canvas (deterministic per town): the square's ground and the skirt's. */
export function groundCanvasTexture(def: TownSceneDef): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = new Mulberry32(`${def.mapId}:ground`);
  ctx.fillStyle = def.ground.base;
  ctx.fillRect(0, 0, size, size);
  const accent = def.ground.accent;
  switch (def.ground.pattern) {
    case 'cobblestone': {
      const cell = 32;
      ctx.strokeStyle = accent; ctx.lineWidth = 3;
      for (let y = 0; y < size; y += cell) {
        const offset = (y / cell) % 2 ? cell / 2 : 0;
        for (let x = -cell; x < size + cell; x += cell) {
          ctx.globalAlpha = 0.35 + rng.next() * 0.4;
          ctx.fillStyle = rng.next() < 0.5 ? accent : def.ground.base;
          roundRect(ctx, x + offset + 2, y + 2, cell - 4, cell - 4, 7);
          ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
        }
      }
      break;
    }
    case 'stone': {
      const cell = 64;
      ctx.strokeStyle = accent; ctx.lineWidth = 4;
      for (let y = 0; y < size; y += cell) for (let x = 0; x < size; x += cell) {
        ctx.globalAlpha = 0.25 + rng.next() * 0.35;
        ctx.fillStyle = accent; ctx.fillRect(x, y, cell, cell);
        ctx.globalAlpha = 1; ctx.strokeRect(x + 1, y + 1, cell - 2, cell - 2);
      }
      break;
    }
    case 'grass':
    case 'dirt': {
      const marks = def.ground.pattern === 'grass' ? 900 : 500;
      for (let i = 0; i < marks; i++) {
        ctx.globalAlpha = 0.25 + rng.next() * 0.45;
        ctx.fillStyle = accent;
        const x = rng.next() * size, y = rng.next() * size;
        if (def.ground.pattern === 'grass') ctx.fillRect(x, y, 1.5, 3 + rng.next() * 4);
        else { ctx.beginPath(); ctx.arc(x, y, 1 + rng.next() * 3, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      break;
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  const tile = def.ground.pattern === 'meadow' ? MEADOW_TILE_M : GROUND_TILE_M;
  texture.repeat.set(def.size.w / tile, def.size.h / tile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // A meadow shows the base colour until the Green Grounds grass tile is in (a missing file keeps it plain).
  if (def.ground.pattern === 'meadow') {
    new THREE.ImageLoader().load(MEADOW_GROUND_URL, (image) => {
      // A new size: free the GL texture (its storage was allocated for the placeholder canvas) before the re-upload.
      texture.image = image; texture.dispose(); texture.needsUpdate = true;
    }, undefined, () => undefined);
  }
  return texture;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
