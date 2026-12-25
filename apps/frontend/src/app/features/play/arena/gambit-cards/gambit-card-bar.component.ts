import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, ViewChild, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { TOWN_MAP_ID } from '@nanommo/shared';
import { ApiService } from '../../../../core/api.service';
import { CatalogService } from '../../../../core/catalog.service';
import { CharacterStore, InventoryStore } from '../../../../core/game.store';
import { LocaleService } from '../../../../core/locale.service';
import type { GambitLine } from '../../../../core/game.models';
import { gambitLineWarning, type GambitWarningContext } from '../../../gambit/gambit-line-warning';
import type { ArenaBattle } from '../arena.types';
import { buildGambitCards, type GambitCard } from './gambit-card-model';
import { gambitLineSentence, type SentencePart } from './gambit-card-sentence';
import { gambitDecisions, projectGambitCards } from './gambit-card-timeline';
import { GambitCardsStore } from './gambit-cards.store';

/** A press that moves more than this is not a click (no toggle); a drag starts only past DRAG_START_PX. */
const CLICK_SLOP_PX = 2;
const DRAG_START_PX = 6;
/** A drop this far outside the row still counts as on it; further away it cancels. */
const DROP_MARGIN_PX = 28;
const UNDO_MS = 5_000;
const NOTICE_MS = 4_000;
/** A failed read of the skill ranks is tried again after this, while the grind cards are on. */
const MASTERY_RETRY_MS = 5_000;

interface Press { id: string; pointerId: number; x: number; y: number; moved: number }

/**
 * The gambit cards over the arena: one card per line of the player's own page, in order. Each decision of the
 * player's character sweeps a light across them and lifts the line that fired while its action plays.
 *
 * The card list, tooltip, toggle and drag use normal Angular bindings off the store; the sweep is painted by the
 * arena's HUD loop (`paint`, ~30 Hz) straight to the DOM, like the names and bars. Hidden unless the battle on
 * screen is the player's own (grind, or a tournament match their fighter is in) and not in town.
 */
@Component({
  selector: 'app-gambit-card-bar', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gambit-card-bar.component.html', styleUrl: './gambit-card-bar.component.css',
  host: {
    '[attr.data-mode]': 'store.mode()',
    '[style.--gambit-card-count]': 'cards().length',
    // The arena stage and the map behind it drag, zoom and click on their own: the bar keeps its presses.
    '(pointerdown)': '$event.stopPropagation()', '(click)': '$event.stopPropagation()', '(wheel)': '$event.stopPropagation()',
  },
})
export class GambitCardBarComponent {
  readonly active = input(false);
  readonly mapId = input<string | null>(null);
  /** A spectator arena (the tournament's): never drives the grind cards. */
  readonly spectating = input(false);

  protected readonly store = inject(GambitCardsStore);
  protected readonly locale = inject(LocaleService);
  private readonly catalog = inject(CatalogService);
  private readonly inventory = inject(InventoryStore);
  private readonly character = inject(CharacterStore);
  private readonly api = inject(ApiService);
  private readonly zone = inject(NgZone);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  @ViewChild('row', { static: true }) private row!: ElementRef<HTMLElement>;
  @ViewChild('light', { static: true }) private light!: ElementRef<HTMLElement>;

  /** Start of the battle on screen (grind): which lines it plays and what is pending for it. */
  private readonly battleStartAtMs = signal<number | null>(null);
  /** Skill ranks, null until read: rank and weapon ⚠️ are skipped while unknown (no false alarm on every activation). */
  private readonly mastery = signal<GambitWarningContext['mastery'] | null>(null);

  protected readonly cards = computed<GambitCard[]>(() => {
    const lines = this.store.displayedFor(this.battleStartAtMs());
    const tournament = this.store.mode() === 'tournament';
    const skills = this.catalog.skills(), items = this.catalog.items();
    const mastery = this.mastery();
    const warningCtx: GambitWarningContext = {
      skills, items, mastery: mastery ?? [], t: (en) => this.locale.t(en),
      equippedWeaponTypes: this.inventory.equipment().map((row) => (this.catalog.item(row.itemId) as { weaponType?: string } | undefined)?.weaponType).filter((w): w is string => !!w),
      granted: this.character.character()?.grantedSkills,
      stock: {},
      level: (this.character.character() as { level?: number } | null)?.level,
    };
    for (const row of this.inventory.items()) if (row.location !== 'warehouse') warningCtx.stock![row.itemId] = (warningCtx.stock![row.itemId] ?? 0) + Number(row.quantity ?? 0);
    return buildGambitCards(lines, {
      conditions: this.catalog.gambits().conditions,
      skills,
      iconOf: (action: any) => {
        const params = action?.params ?? {};
        const kind = action?.id ?? action?.type;
        if (kind === 'use_skill') return `/assets/ui/skill-icons/${params.skillId ?? action.skillId}.svg`;
        if (kind === 'use_item') return this.catalog.itemIcon(params.itemId ?? action.itemId);
        return null;
      },
      // The locked tournament copy was checked when it was locked, against the fighter's own gear: no bag warnings there.
      // Skill lines only warn about rank and weapon, both read from the ranks: none until they are known.
      warning: (line: GambitLine) => tournament || (mastery === null && ((line.action as any)?.id ?? (line.action as any)?.type) === 'use_skill') ? '' : gambitLineWarning(line, warningCtx),
    });
  });

  /** Screen-reader text of each card: its position and sentence, off / ⚠️ state. */
  protected readonly labels = computed(() => new Map(this.cards().map((card) => [card.id,
    `${card.index + 1}. ${this.sentence(card).map((p) => p.text).join('')}${card.enabled ? '' : ' · ' + this.locale.t('Turned off')}${card.warning ? ' · ⚠️ ' + card.warning : ''}`])));

  protected readonly hoveredId = signal<string | null>(null);
  /** The card being dragged and the gap it would drop into (0…n), null while the pointer is outside the row. */
  protected readonly drag = signal<{ id: string; slot: number | null } | null>(null);
  protected readonly undoOpen = signal(false);
  protected readonly notice = signal(false);

  protected readonly tooltip = computed(() => {
    const id = this.hoveredId();
    const cards = this.cards();
    const index = cards.findIndex((c) => c.id === id);
    if (index < 0 || this.drag()) return null;
    const card = cards[index];
    const t = (en: string) => this.locale.t(en);
    const parts = this.sentence(card);
    const state: string[] = [];
    if (!card.enabled) state.push(t('Turned off'));
    if (this.store.isPending(card.id, this.battleStartAtMs())) state.push(t('Changed · applies from the next battle'));
    const hint = this.store.readOnly() ? t('Locked for this tournament') : t(card.enabled ? 'Click to turn off · Drag to reorder' : 'Click to turn on · Drag to reorder');
    return {
      index, parts, state, warning: card.warning, hint,
      position: t('Line {n} of {m}').replace('{n}', String(index + 1)).replace('{m}', String(cards.length)),
    };
  });

  private press: Press | null = null;
  private suppressClick = false;
  private shown = false;
  private readonly painted = new WeakMap<HTMLElement, string>();
  private lastLight = '';
  private undoTimer: ReturnType<typeof setTimeout> | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private masteryTimer: ReturnType<typeof setTimeout> | null = null;
  private masteryLoading = false;
  private destroyed = false;

  constructor() {
    this.host.hidden = true;
    // A hidden arena stops the HUD loop: hide the bar with it.
    effect(() => { if (!this.active()) untracked(() => this.paint(null, 0)); });
    // The player's own arena shown → the grind cards follow the active page; a spectator arena never touches them.
    effect(() => {
      if (this.spectating()) return;
      const on = this.active();
      untracked(() => this.store.setGrindActive(on));
    });
    // Skill ranks for the ⚠️ badges ("rank not learned", "weapon not equipped"), read when the grind cards come on.
    effect(() => {
      if (this.store.mode() !== 'grind') return;
      untracked(() => this.loadMastery());
    });
    inject(DestroyRef).onDestroy(() => {
      if (!this.spectating()) this.store.setGrindActive(false);
      if (this.undoTimer) clearTimeout(this.undoTimer);
      if (this.noticeTimer) clearTimeout(this.noticeTimer);
      if (this.masteryTimer) clearTimeout(this.masteryTimer);
      this.destroyed = true;
    });
  }

  /** Reads the skill ranks (each activation refreshes them); a failure keeps what was known and retries while in grind. */
  private loadMastery(): void {
    if (this.masteryLoading) return;
    this.masteryLoading = true;
    if (this.masteryTimer) { clearTimeout(this.masteryTimer); this.masteryTimer = null; }
    void this.api.get<GambitWarningContext['mastery']>('/characters/weapon-proficiency').toPromise()
      .then((rows) => this.mastery.set(rows ?? []), () => {
        if (this.destroyed) return;
        this.masteryTimer = setTimeout(() => { this.masteryTimer = null; if (this.store.mode() === 'grind') this.loadMastery(); }, MASTERY_RETRY_MS);
      })
      .finally(() => { this.masteryLoading = false; });
  }

  /** The HUD loop (~30 Hz, outside Angular): shows or hides the bar and writes the sweep onto the cards. */
  paint(battle: ArenaBattle | null, nowMs: number): void {
    const visible = this.visibleFor(battle);
    if (visible !== this.shown) {
      this.shown = visible;
      this.host.hidden = !visible;
      if (!visible && (this.drag() || this.hoveredId())) this.zone.run(() => { this.drag.set(null); this.hoveredId.set(null); this.press = null; });
    }
    if (!visible) return;
    // Between battles (grind): the current lines at rest; no sweep, flash or pending mark.
    const startAtMs = !battle || battle.tournament ? null : battle.startAtMs;
    if (startAtMs !== this.battleStartAtMs()) this.zone.run(() => this.battleStartAtMs.set(startAtMs));
    const cards = this.cards();
    const frames = projectGambitCards(cards, battle ? gambitDecisions(battle, battle.selfId, cards) : [], nowMs);
    const elements = new Map<string, HTMLElement>();
    for (const el of Array.from(this.row.nativeElement.querySelectorAll<HTMLElement>('.gambit-card'))) elements.set(el.dataset['cardId'] ?? '', el);
    let lit = -1;
    frames.forEach((frame, index) => {
      if (frame.lit && lit < 0) lit = index;
      const el = elements.get(frame.id);
      if (!el) return;
      // Flashing beats faded; a faded card never looks lit (the light marker passes over it).
      const faded = frame.faded && !frame.flashing;
      const pending = this.store.isPending(frame.id, startAtMs);
      const key = `${frame.lift}|${frame.flashing}|${faded}|${pending}`;
      if (this.painted.get(el) === key) return;
      this.painted.set(el, key);
      el.classList.toggle('is-up', frame.lift === 'up');
      el.classList.toggle('is-dip', frame.lift === 'dip');
      el.classList.toggle('is-flashing', frame.flashing);
      el.classList.toggle('is-faded', faded);
      el.classList.toggle('is-pending', pending);
    });
    const light = lit < 0 ? 'off' : String(lit);
    if (light !== this.lastLight) {
      this.lastLight = light;
      const marker = this.light.nativeElement;
      marker.classList.toggle('is-on', lit >= 0);
      if (lit >= 0) marker.style.setProperty('--lit-index', String(lit));
    }
  }

  /**
   * Grind (own arena, outside town): always, between battles too (the lines at rest). Tournament: only while the
   * battle on screen has the viewer's character as an actor.
   */
  private visibleFor(battle: ArenaBattle | null): boolean {
    if (!this.active() || !this.cards().length) return false;
    if (this.mapId() === TOWN_MAP_ID || battle?.mapId === TOWN_MAP_ID) return false;
    const mode = this.store.mode();
    if (!battle) return mode === 'grind' && !this.spectating();
    if (!battle.selfId || !battle.actors.some((a) => a.id === battle.selfId)) return false;
    return battle.tournament ? mode === 'tournament' : mode === 'grind' && !this.spectating();
  }

  protected onPointerDown(event: PointerEvent, card: GambitCard): void {
    if (event.button !== 0) return;
    this.press = { id: card.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
    this.suppressClick = false;
    try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* a synthetic pointer cannot be captured */ }
  }

  protected onPointerMove(event: PointerEvent): void {
    const press = this.press;
    if (!press || press.pointerId !== event.pointerId) return;
    press.moved = Math.max(press.moved, Math.hypot(event.clientX - press.x, event.clientY - press.y));
    if (press.moved < DRAG_START_PX || this.store.readOnly()) return;
    if (!this.drag()) this.hoveredId.set(null);
    this.drag.set({ id: press.id, slot: this.slotAt(event.clientX, event.clientY) });
  }

  protected onPointerUp(event: PointerEvent): void {
    const press = this.press;
    if (!press || press.pointerId !== event.pointerId) return;
    this.press = null;
    this.suppressClick = press.moved > CLICK_SLOP_PX;
    const drag = this.drag();
    if (!drag) return;
    this.drag.set(null);
    const slot = event.type === 'pointerup' ? this.slotAt(event.clientX, event.clientY) : null;
    if (slot === null) return;
    const from = this.cards().findIndex((c) => c.id === drag.id);
    const to = slot > from ? slot - 1 : slot;
    // The store may refuse (read-only, a line it does not show): then nothing changed and nothing is said.
    if (from < 0 || to === from || !this.store.move(drag.id, to)) return;
    this.openUndo();
    this.showNotice();
  }

  protected onClick(card: GambitCard): void {
    if (this.suppressClick) { this.suppressClick = false; return; }
    if (this.store.readOnly()) return;
    void this.store.toggle(card.id).then((result) => { if (result === 'saved') this.showNotice(); });
  }

  protected undo(): void {
    this.store.undoMove();
    this.undoOpen.set(false);
    this.showNotice();
  }

  /** The gap (0…n) under a point of the row, or null outside it (a drop there cancels). */
  private slotAt(x: number, y: number): number | null {
    const row = this.row.nativeElement.getBoundingClientRect();
    if (x < row.left - DROP_MARGIN_PX || x > row.right + DROP_MARGIN_PX || y < row.top - DROP_MARGIN_PX || y > row.bottom + DROP_MARGIN_PX) return null;
    const cards = Array.from(this.row.nativeElement.querySelectorAll<HTMLElement>('.gambit-card'));
    const index = cards.findIndex((el) => { const r = el.getBoundingClientRect(); return x < r.left + r.width / 2; });
    return index < 0 ? cards.length : index;
  }

  private openUndo(): void {
    this.undoOpen.set(true);
    if (this.undoTimer) clearTimeout(this.undoTimer);
    this.undoTimer = setTimeout(() => this.undoOpen.set(false), UNDO_MS);
  }

  /** The battle on screen keeps its lines: say the change applies from the next one. */
  private showNotice(): void {
    this.notice.set(true);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.set(false), NOTICE_MS);
  }

  private sentence(card: GambitCard): SentencePart[] {
    return gambitLineSentence(card.line, {
      conditions: this.catalog.gambits().conditions, skills: this.catalog.skills(), items: this.catalog.items(), t: (en) => this.locale.t(en),
      statusName: (status) => this.locale.localized(this.catalog.statusEffect(status), 'name', status),
      skillName: (id) => this.locale.localized(this.catalog.skills().find((s: any) => s.id === id), 'name', id),
      itemName: (id) => this.locale.localized(this.catalog.item(id), 'name', id),
    });
  }
}
