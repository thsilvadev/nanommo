/**
 * Types shared by the Angular town-scene component and the three.js runtime.
 * Must not import three.js: the component is eager, the runtime is lazy.
 */
import { InjectionToken } from '@angular/core';
import type { NpcMarks } from '../../../core/quest-guide.store';
import type { FaunaSoundName } from './town-fauna';
import type { TownEventVase, TownFaunaLeg, TownRosterEntry, TownSceneDef } from '@nanommo/shared';
import { isWebglAvailable } from '../../../shared/character-viewer/character-viewer.component';

/** A click-to-move destination: world (x, z), its level (a deck id, null = the ground) and that level's height. */
export interface TownWalkPoint { x: number; z: number; level: string | null; y: number }

export interface TownPick { kind: 'npc' | 'character' | 'vase' | 'shop' | 'fauna'; id: string }

/** Time from the start of the attack swing to its contact frame: the vase shatters (and sounds) then. */
export const VASE_CONTACT_MS = 280;

export interface TownSceneRuntimeInit {
  def: TownSceneDef;
  /** Server clock (ms); every client derives the same poses from it. */
  now: () => number;
  assetBase: string;
  catalogUrl?: string;
  npcNames: Record<string, string>;
  /** NPCs of this town (the map's `npcIds` in maps.json). A wanderer (William) is drawn only when listed here. */
  npcIds?: string[];
  selfId: string | null;
  /** A church bell strike on the hour (church-bell.ts), once per strike as it happens: `strike` of `of`. */
  onChurchBell?: (strike: number, of: number) => void;
  /** A town animal's sound (town-fauna), already scaled by its distance to the camera target. */
  onFaunaSound?: (name: FaunaSoundName, opts: { volume: number; rate: number }) => void;
  /** Where the animal models live (default: `assetBase` with `character/` → `fauna/`). */
  faunaBase?: string;
}

export interface TownSceneRuntimeHandle {
  /** `partyIds`: drawn before strangers when the device's draw cap (town-draw-cap) applies. */
  setCharacters(entries: TownRosterEntry[], selfId: string | null, partyIds?: Set<string>): void;
  /** Pixel coordinates relative to the scene element. */
  pick(x: number, y: number): TownPick | null;
  /**
   * Where a click at a pixel walks to: world (x, z) and its navigation level (a deck id such as Caelum's wall top,
   * or null for the ground), or null off the town.
   */
  walkPoint(x: number, y: number): TownWalkPoint | null;
  /** Local marker for a click-to-move (`y`: the height of the level it lands on). */
  markDestination(x: number, z: number, y?: number): void;
  setSelection(target: TownPick | null): void;
  /** The camera goes to stand in front of this NPC; null brings it back to where it was. */
  talkTo?(npcId: string | null): void;
  /** It is there, or on its way; dragging and the wheel do nothing meanwhile. */
  talking?(): boolean;
  setNpcMarks?(marks: NpcMarks): void;
  /** Smashing Spree vases to show (null fades them out). A subset of the shown set hides the missing ones. */
  setVases(vases: TownEventVase[] | null): void;
  /** Town animals' current legs (server-driven, TownStore.fauna); never pickable. */
  setFauna?(legs: readonly TownFaunaLeg[]): void;
  /** Break a vase: the attacker swings, the vase shatters at contact. Returns where it stood, or null if unknown/already broken. */
  breakVase(vaseId: string, byCharacterId: string, prize: boolean): [number, number] | null;
  setHoveredVase(vaseId: string | null): void;
  /** Chat line said by a character in this town: a speech bubble over its head. */
  say(characterId: string, text: string): void;
  /** The light of a character of this town who went up a level (`text`: the level, in the player's language). */
  levelUp?(characterId: string, text: string): void;
  /** World (x, z) of the local character now (from positionAt), or null. */
  selfPosition(): [number, number] | null;
  /** Hidden scene (map view): stop the render loop; showing it again resumes it. */
  setActive(active: boolean): void;
  /** Pixels at the bottom of the view covered by the chat: the camera centres on what is left above them. */
  setBottomInset?(px: number): void;
  screenPositionOf(kind: 'npc' | 'character', id: string): [number, number] | null;
  /** World (x, z) where an NPC or character stands now (a wanderer's live position), or null. */
  worldPositionOf(kind: 'npc' | 'character', id: string): [number, number] | null;
  /** Navigation level an NPC or character is on now (a deck id, e.g. Caelum's wall top), or null for the ground. */
  levelOf(kind: 'npc' | 'character', id: string): string | null;
  pan(dxPx: number, dyPx: number): void;
  zoom(factor: number, atPx?: [number, number]): void;
  resize(): void;
  dispose(): void;
}

export interface TownSceneEnv {
  webglAvailable: () => boolean;
  loadScene: (mapId: string) => Promise<TownSceneDef | null>;
  createRuntime: (host: HTMLElement, init: TownSceneRuntimeInit) => Promise<TownSceneRuntimeHandle>;
  assetBase?: string;
  /** Warms three.js, the town catalogue and the character/NPC models in the background. */
  /** Downloads/prepares what towns need (loading screen); reports progress as settled tasks. */
  preload?: (onProgress?: (done: number, total: number) => void) => Promise<void>;
}

let scenes: Promise<TownSceneDef[]> | null = null;
/** Town scene catalogue mirror, fetched once (only when a town scene opens). */
export function loadTownScenes(url = '/data/town_scenes.json'): Promise<TownSceneDef[]> {
  if (!scenes) {
    const pending = fetch(url).then((response) => {
      if (!response.ok) throw new Error('Unable to load the town scenes');
      return response.json() as Promise<{ towns: TownSceneDef[] }>;
    }).then((catalog) => catalog.towns ?? []);
    scenes = pending;
    pending.catch(() => { if (scenes === pending) scenes = null; });
  }
  return scenes;
}

let preloading: Promise<void> | null = null;
/**
 * Background warm-up when the game connects, so opening a town (or switching
 * back to it) does not wait for downloads: the lazy three.js chunks (town and NPC portrait), the town
 * catalogue and the shared models. Once per page; failures are ignored (the
 * scene loads them again when it opens). Across reloads, the browser's HTTP
 * cache keeps them (see vercel.json headers).
 */
export function preloadTownScene(assetBase: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  if (!preloading) {
    preloading = (async () => {
      if (!isWebglAvailable()) return;
      const [runtime] = await Promise.all([import('./town-runtime'), loadTownScenes(), import('./npc-portrait-runtime')]);
      await runtime.warmTownAssets(assetBase, undefined, onProgress);
    })().catch(() => { preloading = null; });
  }
  return preloading;
}

export const TOWN_SCENE_ENV = new InjectionToken<TownSceneEnv>('TOWN_SCENE_ENV', {
  providedIn: 'root',
  factory: () => ({
    webglAvailable: isWebglAvailable,
    loadScene: async (mapId: string) => (await loadTownScenes()).find((t) => t.mapId === mapId) ?? null,
    // three.js (and the runtime) load only when a town scene is shown.
    createRuntime: async (host, init) => (await import('./town-runtime')).createTownRuntime(host, init),
    assetBase: '/assets/character/',
    preload: (onProgress?: (done: number, total: number) => void) => preloadTownScene('/assets/character/', onProgress),
  }),
});
