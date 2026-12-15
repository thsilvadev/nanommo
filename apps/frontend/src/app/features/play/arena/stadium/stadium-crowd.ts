/**
 * The stands on both sides of the ring and the people in them: one instanced low-poly spectator, dressed per
 * instance, who sways, jumps and throws their arms up in the vertex shader (nothing is computed per frame).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { brickWall } from './stadium-buildings';
import { box, tinted, type StadiumParts } from './stadium-geometry';
import { LAWN_Y, STAND_FROM_Z, STAND_TO_Z, STAND_X, stadiumRandom } from './stadium-layout';
import { STONE_TILE_M } from './stadium-textures';

const ROWS = 13, ROW_RISE_M = 0.66, ROW_DEPTH_M = 0.95, SEAT_M = 0.62;
/** The first row sits behind the wall, high enough to see over it. */
const FIRST_ROW_Y = LAWN_Y + 1.7, FIRST_ROW_X = STAND_X + 0.95;
const WALL_M = 2.6;
/** Stairs between the blocks (world z), kept free. */
const STAIRS_Z: readonly number[] = [-14, 2, 18], STAIR_HALF_M = 0.75;

/** `fan`: 0 neutral, 1 a fan of the match's side A, 2 of side B (they wear the team colour and cheer for it). */
export interface StadiumSeat { x: number; y: number; z: number; yaw: number; size: number; phase: number; shirt: string; skin: string; hair: string; fan: 0 | 1 | 2 }

/** The match's two sides, as the stands see them: team colours (on: 1 during a match) and each side's cheer (0..1). */
export interface CrowdFans {
  on: { value: number }; teamA: { value: THREE.Color }; teamB: { value: THREE.Color };
  swellA: { value: number }; swellB: { value: number };
}
export function crowdFans(): CrowdFans {
  return { on: { value: 0 }, teamA: { value: new THREE.Color() }, teamB: { value: new THREE.Color() }, swellA: { value: 0 }, swellB: { value: 0 } };
}

/** About 35% of the seats are each side's fans, scattered over both stands. */
function fanOf(index: number): 0 | 1 | 2 {
  let h = Math.imul(index + 0x9e37, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  const u = (h >>> 0) / 4294967296;
  return u < 0.35 ? 1 : u < 0.7 ? 2 : 0;
}

const SHIRTS = ['#e8453c', '#f2a33a', '#f6d94f', '#4fae57', '#2f9c95', '#3f7fd8', '#7d5bc7', '#e887b4', '#f5f1e8', '#f5f1e8', '#d9d3c4', '#4c5568', '#a8552f', '#9ccbe8'];
const SKINS = ['#f6cfae', '#eab992', '#d79a6c', '#b0714a', '#8a5436', '#623a26'];
const HAIRS = ['#2a1c18', '#3d2a20', '#1d1a20', '#6b4226', '#a06a30', '#d8a94a', '#b5482a', '#8d8d92'];

/** Every taken seat, the same for everyone who watches. */
export function stadiumSeats(): StadiumSeat[] {
  const random = stadiumRandom(0xc20d), seats: StadiumSeat[] = [];
  const pick = (from: readonly string[]) => from[Math.floor(random() * from.length)];
  for (const side of [-1, 1]) for (let row = 0; row < ROWS; row++) {
    for (let z = STAND_FROM_Z + 0.9; z < STAND_TO_Z - 0.5; z += SEAT_M) {
      if (STAIRS_Z.some((at) => Math.abs(z - at) < STAIR_HALF_M) || random() < 0.07) continue;
      seats.push({
        x: side * (FIRST_ROW_X + row * ROW_DEPTH_M + (random() - 0.5) * 0.2), y: FIRST_ROW_Y + row * ROW_RISE_M, z: z + (random() - 0.5) * 0.16,
        yaw: side * -Math.PI / 2 + (random() - 0.5) * 0.5, size: 0.92 + random() * 0.22, phase: random(),
        shirt: pick(SHIRTS), skin: pick(SKINS), hair: pick(HAIRS), fan: fanOf(seats.length),
      });
    }
  }
  return seats;
}

/** Steps, front wall, stairs and the sloping parapets that close each stand. */
export function buildStands(parts: StadiumParts): void {
  const length = STAND_TO_Z - STAND_FROM_Z, middle = (STAND_TO_Z + STAND_FROM_Z) / 2;
  const top = FIRST_ROW_Y + (ROWS - 1) * ROW_RISE_M, back = FIRST_ROW_X + (ROWS - 0.5) * ROW_DEPTH_M;
  for (const side of [-1, 1]) {
    const turn = new THREE.Matrix4().makeRotationY((-side * Math.PI) / 2).setPosition(side * STAND_X, LAWN_Y, middle);
    brickWall(parts, length, WALL_M, turn);
    for (let row = 0; row < ROWS; row++) {
      const y = FIRST_ROW_Y + row * ROW_RISE_M, x = side * (FIRST_ROW_X + row * ROW_DEPTH_M);
      parts.add('stone', box(ROW_DEPTH_M, ROW_RISE_M + 0.1, length, x, y - ROW_RISE_M - 0.1, middle, { color: row % 2 ? '#a9a9b0' : '#b7b6ba', tile: STONE_TILE_M, foot: 0.6 }));
      for (const z of STAIRS_Z) parts.add('stone', box(ROW_DEPTH_M * 0.5, ROW_RISE_M * 0.5, STAIR_HALF_M * 1.6, x - side * ROW_DEPTH_M * 0.24, y, z, { color: '#dcd6c6', tile: STONE_TILE_M, foot: 0.8 }));
    }
    parts.add('stone', box(0.5, top + 1.3 - LAWN_Y, length, side * (back + 0.25), LAWN_Y, middle, { color: '#f4e7c8', tile: STONE_TILE_M, foot: 0.7 }));
    for (const z of [STAND_FROM_Z, STAND_TO_Z]) {
      const profile = new THREE.Shape([[-0.3, 0], [-0.3, WALL_M], [1.2, WALL_M + 0.5], [back - STAND_X + 0.5, top + 1.3 - LAWN_Y], [back - STAND_X + 0.5, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
      const wall = new THREE.ExtrudeGeometry(profile, { depth: 0.6, bevelEnabled: false });
      const uv = wall.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / STONE_TILE_M, uv.getY(i) / STONE_TILE_M);
      const shaded = tinted(wall, '#f4e7c8', (p) => 0.72 + 0.28 * Math.min(1, p.y / 3)).translate(0, 0, -0.3);
      if (side < 0) shaded.rotateY(Math.PI);
      parts.add('stone', shaded.translate(side * STAND_X, LAWN_Y, z));
      // Its coping follows the slope.
      const run = back - STAND_X - 0.7, rise = top + 1.3 - LAWN_Y - WALL_M - 0.5;
      parts.add('stone', box(Math.hypot(run, rise) + 0.3, 0.26, 1, 0, -0.13, 0, { color: '#fff6de', tile: STONE_TILE_M })
        .rotateZ(side * Math.atan2(rise, run)).translate(side * (STAND_X + 1.2 + run / 2), LAWN_Y + WALL_M + 0.5 + rise / 2, z));
    }
  }
}

/** What a vertex of the spectator is: shirt, skin, hair, or an arm (skin that can be raised). */
const SHIRT = 0, SKIN = 1, HAIR = 2, ARM = 3;
const SHOULDER_M = 0.98;

function spectatorGeometry(): THREE.BufferGeometry {
  const part = (geometry: THREE.BufferGeometry, kind: number, light = (_p: THREE.Vector3) => 1) => {
    const g = tinted(geometry, '#ffffff', light);
    g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(kind), 1));
    g.deleteAttribute('uv');
    return g;
  };
  // Low on purpose: some two thousand of them are on screen (about 90 triangles each).
  const torso = [[0.19, 0.2], [0.27, 0.78], [0.2, 0.96], [0.06, 1.02]].map(([r, y]) => new THREE.Vector2(r, y));
  return mergeGeometries([
    part(new THREE.LatheGeometry(torso, 6).scale(1, 1, 0.72), SHIRT, (p) => 0.55 + 0.45 * Math.min(1, p.y)),
    part(new THREE.SphereGeometry(0.2, 6, 4).translate(0, 1.2, 0.01), SKIN),
    part(new THREE.SphereGeometry(0.235, 6, 2, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.35).translate(0, 1.22, -0.015), HAIR),
    ...[-1, 1].map((side) => part(new THREE.CylinderGeometry(0.055, 0.05, 0.56, 3, 1, true).translate(side * 0.3, SHOULDER_M - 0.26, 0.05), ARM)),
  ])!;
}

/** The spectators. `time` (seconds) moves them; hold it still and they stand still. */
export function buildCrowd(time: { value: number }, fans: CrowdFans = crowdFans()): THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> {
  const seats = stadiumSeats(), geometry = spectatorGeometry();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: false });
  const dress = (name: string, of: (seat: StadiumSeat) => string) => {
    const colors = new Float32Array(seats.length * 3), color = new THREE.Color();
    seats.forEach((seat, i) => color.set(of(seat)).toArray(colors, i * 3));
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(colors, 3));
  };
  dress('shirt', (s) => s.shirt); dress('skin', (s) => s.skin); dress('hair', (s) => s.hair);
  geometry.setAttribute('phase', new THREE.InstancedBufferAttribute(new Float32Array(seats.map((s) => s.phase)), 1));
  geometry.setAttribute('fan', new THREE.InstancedBufferAttribute(new Float32Array(seats.map((s) => s.fan)), 1));
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uTime'] = time;
    shader.uniforms['uFansOn'] = fans.on; shader.uniforms['uTeamA'] = fans.teamA; shader.uniforms['uTeamB'] = fans.teamB;
    shader.uniforms['uSwellA'] = fans.swellA; shader.uniforms['uSwellB'] = fans.swellB;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float part; attribute float phase; attribute float fan; attribute vec3 shirt; attribute vec3 skin; attribute vec3 hair; uniform float uTime;
uniform float uFansOn; uniform vec3 uTeamA; uniform vec3 uTeamB; uniform float uSwellA; uniform float uSwellB;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
vec3 jersey = fan > 1.5 ? uTeamB : fan > 0.5 ? uTeamA : shirt;
vColor *= part < 0.5 ? mix(shirt, jersey, uFansOn) : (part > 1.5 && part < 2.5) ? hair : skin;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
// Everyone cheers now and then on their own, and together when the wave comes down the stand.
float own = smoothstep(0.72, 0.9, sin(uTime * (0.35 + 0.5 * phase) + phase * 43.0));
float wave = smoothstep(0.93, 1.0, sin(uTime * 0.6 - instanceMatrix[3].z * 0.09 + (instanceMatrix[3].x > 0.0 ? 2.0 : 0.0)));
// A team's fans all jump on its cheer.
float swell = uFansOn * (fan > 1.5 ? uSwellB : fan > 0.5 ? uSwellA : 0.0);
float cheer = max(max(own, wave), swell);
if (part > 2.5) transformed.y = mix(transformed.y, ${(2 * SHOULDER_M).toFixed(3)} - transformed.y, cheer);
transformed.y += 0.015 * sin(uTime * 2.1 + phase * 19.0) + 0.14 * cheer * abs(sin(uTime * 5.5 + phase * 6.3));
transformed.x += 0.03 * sin(uTime * 1.3 + phase * 31.0) * transformed.y;`);
  };
  const crowd = new THREE.InstancedMesh(geometry, material, seats.length);
  crowd.name = 'arena:stadium:crowd';
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  seats.forEach((seat, i) => crowd.setMatrixAt(i, matrix.compose(new THREE.Vector3(seat.x, seat.y, seat.z), turn.setFromAxisAngle(up, seat.yaw), new THREE.Vector3().setScalar(seat.size))));
  return crowd;
}
