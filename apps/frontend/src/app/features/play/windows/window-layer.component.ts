import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, Type, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { GameWindowDef, GameWindowId, GameWindowsStore, WindowPoint } from '../../../core/game-windows.store';
import { CharacterStore, InventoryStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { isHotkeyPress } from '../../../shared/typing-target';
import { clampWindow } from './window-geometry';

/**
 * Draws the game's windows over the whole play screen: open/close keys, dragging by the title bar, which one is in
 * front. What a window is lives in game-window-defs.ts; what is open and where lives in GameWindowsStore.
 *
 * A window is placed with left/top on purpose. A transform (or filter, contain, will-change) on it or on anything
 * around it would trap the `position: fixed` pieces of its content inside the window.
 */
@Component({
  selector: 'app-window-layer', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgComponentOutlet],
  template: `
    @for (def of shown(); track def.id) {
      <section class="game-window" role="dialog" aria-modal="false" [attr.data-window-id]="def.id" [attr.aria-label]="locale.t(def.title)"
        [class.is-closed]="!store.isOpen(def.id)" [style.width.px]="widthOf(def)" [style.z-index]="store.order(def.id) + 1"
        [style.left.px]="places()[def.id]?.x" [style.top.px]="places()[def.id]?.y"
        [style.max-height]="'max(240px, calc(100dvh - ' + ((places()[def.id]?.y ?? 0) + 8) + 'px))'" (pointerdown)="store.bringToFront(def.id)">
        <header class="game-window__bar" (pointerdown)="startMove(def, $event)" (pointermove)="onMove($event)" (pointerup)="endMove($event)" (pointercancel)="endMove($event)">
          <strong>{{ locale.t(def.title) }}</strong>
          <button type="button" class="game-window__close" [attr.aria-label]="locale.t('Close')" (click)="store.close(def.id)">×</button>
        </header>
        <div class="game-window__body">
          @if (contents()[def.id]; as content) { <ng-container *ngComponentOutlet="content" /> }
        </div>
      </section>
    }`,
  styles: [`
    /* Above the page, below the blocking dialogs and the CDK overlays (1000 and up). */
    :host { position: fixed; inset: 0; z-index: 900; pointer-events: none; }
    .game-window { position: absolute; display: flex; flex-direction: column; box-sizing: border-box;
      pointer-events: auto; background: #17100c; border: 1px solid #8b6a3b; box-shadow: 0 8px 28px #000c; color: #dfcfb3; }
    /* Hidden, not removed: a drop list inside keeps its real place, so it can take an item as the window opens. */
    .game-window.is-closed { visibility: hidden; }
    .game-window__bar { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 30px; padding: 0 4px 0 9px;
      background: #21170f; border-bottom: 1px solid #493521; cursor: grab; user-select: none; touch-action: none; }
    .game-window__bar:active { cursor: grabbing; }
    .game-window__bar strong { color: #b99759; font: 400 16px Arial, sans-serif; letter-spacing: 1px; }
    .game-window__close { width: 26px; height: 26px; padding: 0; border: 0; background: transparent; color: #b99759; font: 22px/1 Arial, sans-serif; cursor: pointer; }
    .game-window__close:hover { color: #ffdda0; }
    .game-window__close:focus-visible { outline: 2px solid #d0a552; outline-offset: -2px; }
    .game-window__body { flex: 0 1 auto; display: flex; flex-direction: column; min-height: 0; overflow: auto; padding: 6px; }
  `],
})
export class WindowLayerComponent {
  /** Where the game canvas is now: windows open over it the first time. */
  readonly canvas = input.required<() => DOMRect>();
  /** Off while the game is still loading. */
  readonly keys = input(true);
  protected readonly store = inject(GameWindowsStore);
  protected readonly locale = inject(LocaleService);
  private readonly inventory = inject(InventoryStore);
  private readonly character = inject(CharacterStore);

  /** The browser's size; null until the page around the layer is laid out. */
  private readonly view = signal<{ w: number; h: number } | null>(null);
  protected readonly contents = signal<Partial<Record<GameWindowId, Type<unknown>>>>({});
  private readonly loading = new Set<GameWindowId>();
  private readonly moving = signal<{ id: GameWindowId; pointer: number; grabX: number; grabY: number; at: WindowPoint; moved: boolean } | null>(null);

  protected readonly shown = computed(() => this.view() ? this.store.available().filter((def) => def.keepMounted || this.store.isOpen(def.id)) : []);
  protected readonly places = computed(() => {
    const view = this.view(), moving = this.moving(), places: Partial<Record<GameWindowId, WindowPoint>> = {};
    if (view) for (const def of this.shown()) {
      const wanted = moving?.id === def.id ? moving.at : this.store.position(def.id) ?? def.defaultPosition(this.canvas()(), this.widthOf(def), view.h);
      const at = clampWindow(wanted, this.widthOf(def), view);
      places[def.id] = this.fills(def) ? { x: 0, y: at.y } : at;
    }
    return places;
  });

  private fills(def: GameWindowDef): boolean { return !!def.fillsPhone && (this.view()?.w ?? 600) < 600; }
  protected widthOf(def: GameWindowDef): number { 
    if (this.fills(def)) return this.view()!.w;
    return def.widthFor?.({ inventory: this.character.character()?.inventoryCapacity ?? 50 }) ?? def.width;
  }

  constructor() {
    afterNextRender(() => this.measure());
    effect(() => { for (const def of this.shown()) untracked(() => void this.loadContent(def)); });
  }

  @HostListener('window:resize')
  protected measure(): void { this.view.set({ w: window.innerWidth, h: window.innerHeight }); }

  private async loadContent(def: GameWindowDef): Promise<void> {
    if (this.contents()[def.id] || this.loading.has(def.id)) return;
    this.loading.add(def.id);
    try {
      const content = await def.load();
      this.contents.update((all) => ({ ...all, [def.id]: content }));
    } catch { /* offline: tried again the next time the windows change (opening it again) */ }
    finally { this.loading.delete(def.id); }
  }

  protected startMove(def: GameWindowDef, event: PointerEvent): void {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    const at = this.places()[def.id];
    if (!at) return;
    this.moving.set({ id: def.id, pointer: event.pointerId, grabX: event.clientX - at.x, grabY: event.clientY - at.y, at, moved: false });
    try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* a synthetic pointer cannot be captured */ }
  }

  protected onMove(event: PointerEvent): void {
    const moving = this.moving();
    if (moving?.pointer !== event.pointerId) return;
    this.moving.set({ ...moving, moved: true, at: { x: event.clientX - moving.grabX, y: event.clientY - moving.grabY } });
  }

  protected endMove(event: PointerEvent): void {
    const moving = this.moving();
    if (moving?.pointer !== event.pointerId) return;
    const at = this.places()[moving.id];
    if (moving.moved && at) this.store.move(moving.id, at);
    this.moving.set(null);
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (!this.keys() || !isHotkeyPress(event)) return;
    const key = event.key?.toLowerCase();
    const def = this.store.available().find((candidate) => candidate.key === key);
    if (!def || this.inventory.draggedItemId() !== null) return;
    event.preventDefault();
    this.store.toggle(def.id);
  }
}
