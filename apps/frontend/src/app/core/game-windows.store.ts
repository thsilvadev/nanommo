import { Injectable, InjectionToken, Type, computed, inject, signal } from '@angular/core';

/** The windows of the game shell. A new one: its id here and an entry in game-window-defs.ts. */
export type GameWindowId = 'inventory' | 'character' | 'mastery' | 'professions' | 'quests' | 'emblems' | 'friends';
export interface WindowPoint { x: number; y: number }
export interface GameWindowDef {
  id: GameWindowId;
  /** A LocaleService key. */
  title: string;
  /** What its button calls it, when that is not the title (also a LocaleService key). */
  button?: string;
  /** Lower-case key that opens and closes it. */
  key: string;
  icon: string;
  width: number;
  /** Instead of `width`, when the size depends on the account (the bag grows with its slots). */
  widthFor?(slots: { inventory: number }): number;
  /** Below 600 px of screen it takes the whole width, at the left edge. */
  fillsPhone?: boolean;
  openByDefault: boolean;
  /** Stays in the DOM, hidden, while closed (the inventory: items can be dropped into it as it opens). */
  keepMounted: boolean;
  /** Router path, without query. */
  availableOn(path: string): boolean;
  defaultPosition(canvas: DOMRect, width: number, viewHeight: number): WindowPoint;
  load(): Promise<Type<unknown>>;
}
export const GAME_WINDOWS = new InjectionToken<readonly GameWindowDef[]>('GAME_WINDOWS', { providedIn: 'root', factory: () => [] });

interface WindowMemory { open: boolean; at: WindowPoint | null }
const STORAGE_KEY = 'nanommo.windows.v1';

/** Which windows are open, where they were moved to and which is in front; remembered per browser. */
@Injectable({ providedIn: 'root' })
export class GameWindowsStore {
  readonly defs = inject(GAME_WINDOWS);
  private readonly memory = signal<Record<string, WindowMemory>>(this.read());
  /** Ids from back to front. */
  private readonly stack = signal<readonly GameWindowId[]>(this.defs.map((d) => d.id));
  private readonly _path = signal('');
  readonly path = this._path.asReadonly();
  readonly available = computed(() => this.defs.filter((d) => d.availableOn(this._path())));

  setPath(url: string): void { this._path.set(url.split(/[?#]/)[0]); }
  /** The remembered state: true also on a page where the window is not available. */
  isOpen(id: GameWindowId): boolean { return this.memory()[id]?.open ?? false; }
  /** Where the player put it; null until they move it. */
  position(id: GameWindowId): WindowPoint | null { return this.memory()[id]?.at ?? null; }
  order(id: GameWindowId): number { return this.stack().indexOf(id); }

  isAvailable(id: GameWindowId): boolean { return this.available().some((def) => def.id === id); }

  open(id: GameWindowId): void { this.bringToFront(id); this.patch(id, { open: true }); }
  close(id: GameWindowId): void { this.patch(id, { open: false }); }
  toggle(id: GameWindowId): void { if (this.isOpen(id)) this.close(id); else this.open(id); }
  move(id: GameWindowId, at: WindowPoint): void { this.patch(id, { at: { x: at.x, y: at.y } }); }
  bringToFront(id: GameWindowId): void {
    if (this.stack().at(-1) !== id) this.stack.update((ids) => [...ids.filter((other) => other !== id), id]);
  }

  private patch(id: GameWindowId, change: Partial<WindowMemory>): void {
    this.memory.update((all) => ({ ...all, [id]: { ...all[id], ...change } }));
    try {
      const stored = Object.fromEntries(Object.entries(this.memory()).map(([key, value]) => [key, { open: value.open, ...value.at }]));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch { /* storage blocked: remembered until the page closes */ }
  }

  private read(): Record<string, WindowMemory> {
    let stored: any = null;
    try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'); } catch { /* blocked or damaged: defaults */ }
    return Object.fromEntries(this.defs.map((def) => {
      const row = stored?.[def.id];
      return [def.id, {
        open: typeof row?.open === 'boolean' ? row.open : def.openByDefault,
        at: Number.isFinite(row?.x) && Number.isFinite(row?.y) ? { x: row.x, y: row.y } : null,
      }];
    }));
  }
}
