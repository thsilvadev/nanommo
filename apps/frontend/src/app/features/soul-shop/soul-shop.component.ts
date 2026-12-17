import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { type AppearanceCatalog, type CharacterAppearance, type PixConfigView } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { CharacterStore } from '../../core/game.store';
import type { Character } from '../../core/game.models';
import { LocaleService } from '../../core/locale.service';
import { PixDonationDialogComponent } from './pix-donation-dialog.component';
import { CharacterViewerComponent, loadAppearanceCatalog } from '../../shared/character-viewer/character-viewer.component';

type Product = 'inventory' | 'warehouse' | 'gambit' | 'rename' | 'stylist';
const COSTS: Record<Product, number> = { inventory: 5000, warehouse: 5000, gambit: 2000, rename: 25000, stylist: 10000 };
interface ShopItem { id: Product; title: string; text: string; max?: number; unit?: string; current?: (c: Character) => number; }
const UPGRADES: readonly ShopItem[] = [
  { id: 'inventory', title: 'Inventory expansion', text: 'Add 5 inventory slots to your account.', max: 75, unit: 'slots', current: (c) => c.inventoryCapacity ?? 50 },
  { id: 'warehouse', title: 'Warehouse expansion', text: 'Add 5 warehouse slots to your account.', max: 40, unit: 'slots', current: (c) => c.warehouseCapacity ?? 15 },
  { id: 'gambit', title: 'Gambit page', text: 'Add one Gambit page to your account.', max: 25, unit: 'pages', current: (c) => c.gambitPageCapacity ?? 3 },
];
const SERVICES: readonly ShopItem[] = [
  { id: 'rename', title: 'Change name', text: 'Choose a new name for your character.' },
  { id: 'stylist', title: 'Stylist', text: 'Change your hairstyle and hair colour.' },
];
@Component({
  selector: 'app-soul-shop', standalone: true, imports: [CommonModule, CharacterViewerComponent, PixDonationDialogComponent],
  templateUrl: './soul-shop.component.html', styleUrls: ['./arcane.css', './soul-shop.component.css'],
})
export class SoulShopComponent {
  readonly upgrades = UPGRADES; readonly services = SERVICES;
  readonly character = inject(CharacterStore); readonly locale = inject(LocaleService); private readonly api = inject(ApiService);
  readonly product = signal<Product | null>(null); readonly busy = signal(false); readonly error = signal(''); readonly notice = signal('');
  readonly name = signal(''); readonly hair = signal(0); readonly hairColor = signal(0); readonly catalog = signal<AppearanceCatalog | null>(null); readonly previewFailed = signal(false);
  readonly donation = signal<PixConfigView | null>(null); readonly donating = signal(false);
  private requestId = '';
  constructor() { this.api.get<PixConfigView>('/payments/pix/config').subscribe({ next: (config) => this.donation.set(config), error: () => this.donation.set(null) }); }
  readonly appearance = computed<CharacterAppearance | null>(() => { const base = this.character.character()?.appearance; return base ? { ...base, hair: this.hair(), hairColor: this.hairColor() } : null; });
  readonly current = computed(() => { const c = this.character.character(); const p = this.product(); return p === 'inventory' ? c?.inventoryCapacity ?? 50 : p === 'warehouse' ? c?.warehouseCapacity ?? 15 : p === 'gambit' ? c?.gambitPageCapacity ?? 3 : 0; });
  readonly maximum = computed(() => this.product() === 'inventory' ? 75 : this.product() === 'warehouse' ? 40 : this.product() === 'gambit' ? 25 : 0);
  readonly cost = computed(() => COSTS[this.product() ?? 'inventory']);
  price(p: Product) { return `${this.locale.formatNumber(COSTS[p])} ST`; }
  count(item: ShopItem, c: Character) { return item.current?.(c) ?? 0; }
  atMax(item: ShopItem, c: Character) { return item.max !== undefined && this.count(item, c) >= item.max; }
  fill(item: ShopItem, c: Character) { return item.max ? Math.min(100, (this.count(item, c) / item.max) * 100) : 0; }
  readonly valid = computed(() => {
    const c = this.character.character(), p = this.product(); if (!c || !p || c.soulTokens < this.cost()) return false;
    if (p === 'rename') return /^[a-zA-Z0-9]{3,16}$/.test(this.name()) && this.name() !== c.name;
    if (p === 'stylist') return !!this.catalog() && !!c.appearance && (this.hair() !== c.appearance.hair || this.hairColor() !== c.appearance.hairColor);
    return this.current() < this.maximum();
  });
  async open(product: Product) {
    if (this.busy()) return; const c = this.character.character(); if (!c) return;
    this.product.set(product); this.requestId = crypto.randomUUID(); this.error.set(''); this.notice.set(''); this.name.set(c.name);
    this.hair.set(c.appearance?.hair ?? 0); this.hairColor.set(c.appearance?.hairColor ?? 0); this.previewFailed.set(false);
    if (product === 'stylist' && !this.catalog()) try { this.catalog.set(await loadAppearanceCatalog()); } catch { this.error.set(this.locale.t('Could not load the character options. Reload the page to try again.')); }
  }
  close() { if (!this.busy()) { this.product.set(null); this.error.set(''); } }
  options(trait: 'hair' | 'hairColor') { const c = this.character.character(); return c?.sex ? this.catalog()?.[c.sex]?.[trait] ?? [] : []; }
  async confirm() {
    const p = this.product(); if (!p || !this.valid() || this.busy()) return; this.busy.set(true); this.error.set('');
    const path = p === 'rename' ? '/characters/shop/rename' : p === 'stylist' ? '/characters/shop/stylist' : '/characters/shop/expansions';
    const body = p === 'rename' ? { name: this.name(), requestId: this.requestId } : p === 'stylist' ? { hair: this.hair(), hairColor: this.hairColor(), requestId: this.requestId } : { kind: p, requestId: this.requestId };
    try { const updated = await firstValueFrom(this.api.post<Character>(path, body)); this.character.applyRealtimeSnapshot(updated, updated.stateVersion); this.product.set(null); this.notice.set(this.locale.t('Purchase completed')); }
    catch (e: any) { const msg = e?.error?.message; this.error.set(this.locale.t(typeof msg === 'string' ? msg : 'Purchase failed. Please try again.')); }
    finally { this.busy.set(false); }
  }
}
