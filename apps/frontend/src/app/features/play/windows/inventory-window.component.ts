import { ChangeDetectionStrategy, Component, effect, inject, untracked, viewChild } from '@angular/core';
import { GameWindowsStore } from '../../../core/game-windows.store';
import { InventoryGrid } from '../components';

/** The bag: the game's one InventoryGrid inside a window (its sort button sits in the title bar, see inventory-grid.css). */
@Component({
  selector: 'app-inventory-window', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [InventoryGrid],
  template: '<app-inventory-grid class="in-window" />',
  styles: [':host { display: flex; flex-direction: column; min-height: 0; }'],
})
export class InventoryWindowComponent {
  private readonly windows = inject(GameWindowsStore);
  private readonly grid = viewChild.required(InventoryGrid);

  constructor() {
    // The item menu floats outside the window: closing the bag closes it too.
    effect(() => { if (!this.windows.isOpen('inventory')) untracked(() => this.grid().menuItemId.set(null)); }, { allowSignalWrites: true });
  }
}
