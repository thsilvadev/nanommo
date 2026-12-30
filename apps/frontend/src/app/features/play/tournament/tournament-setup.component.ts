import { EssenceGlowDirective } from '../../../shared/essence-glow.directive';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnDestroy, OnInit, Output, ViewChild, computed, inject, signal } from '@angular/core';
import { grantedSkills, isBannedFromTournament, resolveEssences, unmetEquipmentRequirement, validateHandLoadout, visibleEssence, type EssenceItem, type GrantedSkill } from '@nanommo/shared';
import { Subject, firstValueFrom, takeUntil, timeout } from 'rxjs';
import { ApiService } from '../../../core/api.service';
import { CatalogService } from '../../../core/catalog.service';
import type { ItemLine } from '../../../core/item-tooltip-lines';
import { CharacterStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { CharacterViewerComponent } from '../../../shared/character-viewer/character-viewer.component';
import type { AnimationSource } from '../../../shared/character-viewer/character-viewer.types';
import { ItemTooltipComponent } from '../../../shared/item-tooltip.component';
import { GambitEditorComponent } from '../../gambit/gambit-editor.component';
import { portraitEquipment, portraitHandTypes, portraitModel, portraitRefinement } from '../character-portrait';
import { TooltipPositionDirective } from '../tooltip-position.directive';
import { TournamentCountdownComponent } from './tournament-countdown.component';
import { TournamentPadlockComponent } from './tournament-padlock.component';
import { AutosaveQueue, autosaveLabel, type AutosaveStatus } from './autosave-queue';

export interface GearOption { id: string; itemId: string; location: string; instanceData?: unknown }
interface SetupMastery { category: string; level?: number; ranks: Record<string, number> }
export interface TournamentSetupState {
  saved: boolean;
  gear: Array<{ id: string; slot: string; itemId: string; instanceData?: unknown }>;
  courtesy: string[];
  diet: string[];
  options: GearOption[];
  foods: string[];
  gambits: any[];
  preparation: { tournamentId: string; deadline: string; locked: boolean; mastery: SetupMastery[]; alert: boolean } | null;
}

const SLOT_ART = '/assets/ui/character-slots/';
export const GEAR_SLOTS = [
  { id: 'head', label: 'Head', icon: SLOT_ART + 'head.png' }, { id: 'cape', label: 'Cape', icon: SLOT_ART + 'cape.png' },
  { id: 'body', label: 'Body', icon: SLOT_ART + 'body.png' }, { id: 'shoes', label: 'Boots', icon: SLOT_ART + 'boots.png' },
  { id: 'mainHand', label: 'Main hand', icon: SLOT_ART + 'hand.png' }, { id: 'offHand', label: 'Off hand', icon: SLOT_ART + 'hand.png' },
  { id: 'accessoryLeft', label: 'Left accessory', icon: SLOT_ART + 'accessory.png' }, { id: 'accessoryRight', label: 'Right accessory', icon: SLOT_ART + 'accessory.png' },
] as const;
type GearSlot = (typeof GEAR_SLOTS)[number];
/** What the player should know about the fighter, one card each: emoji, title, text. */
const FIGHTER_RULES = [
  ['🧬', 'A clone at level 99', 'For the tournament your character is cloned and taken to level 99, whatever their current level. Your original character stays as they are, free for any activity.'],
  ['🎲', 'Attributes by luck', 'Every tournament draws 490 points among STR, AGI, DEX, VIT, INT and LUK.'],
  ['🛡️', 'Gear tips the draw', "A piece's attribute bonus secures points in the draw: +20 STR, 20 points in STR. Refining raises that bonus. Essences also count in the fight; the piece's own ATK and DEF do not."],
  ['⚔️', 'Your skills, your Gambit', 'Your fighter knows the skills you learned in Mastery and fights by the tournament Gambit.'],
] as const;
const GEAR_DRAG_TYPE = 'application/x-nanommo-tournament-gear';
const POLL_MS = 3000;

/**
 * Battle Setup: the saved tournament build, in two sub-tabs: Gear (equipment, courtesy items, courtesy Diet)
 * and Gambit. Every change saves itself, batched (AutosaveQueue). One source with the preparation: while this
 * character is drawn and not locked, a save also updates the running tournament.
 */
@Component({
  standalone: true, selector: 'app-tournament-setup',
  imports: [EssenceGlowDirective, CommonModule, GambitEditorComponent, TournamentPadlockComponent, TournamentCountdownComponent, CharacterViewerComponent, ItemTooltipComponent, TooltipPositionDirective],
  templateUrl: './tournament-setup.component.html', styleUrls: ['./tournament-setup.component.css', './tournament-setup-gear.css', './tournament-setup-courtesy.css'],
})
export class TournamentSetupComponent implements OnInit, OnDestroy {
  @Output() readonly changed = new EventEmitter<void>();
  @ViewChild(GambitEditorComponent) private editor?: GambitEditorComponent;
  private readonly api = inject(ApiService);
  private readonly character = inject(CharacterStore);
  protected readonly catalog = inject(CatalogService);
  protected readonly locale = inject(LocaleService);
  private readonly destroyed$ = new Subject<void>();
  private polling?: ReturnType<typeof setInterval>;
  private offset = 0;
  protected state: TournamentSetupState | null = null;
  protected ready = false;
  protected busy = false;
  protected error = '';
  protected sub: 'gear' | 'gambit' = 'gear';
  protected saveStatus: AutosaveStatus = 'idle';
  private readonly autosave = new AutosaveQueue(() => this.send(), status => { this.saveStatus = status; });
  protected gear: Record<string, string> = {};
  protected courtesy = ['', '', '', ''];
  protected diet = ['', '', ''];
  protected readonly gearSlots = GEAR_SLOTS;
  protected readonly fighterRules = FIGHTER_RULES;
  protected readonly courtesySlots = [
    { category: 'potions', label: 'Potion 1', uses: 4 }, { category: 'potions', label: 'Potion 2', uses: 4 },
    { category: 'tonics', label: 'Tonic', uses: 1 }, { category: 'super_tonics', label: 'Super tonic', uses: 1 },
  ];
  protected pickedSlot: string | null = null;
  protected openCourtesySlot: number | null = null;
  protected openDietSlot: number | null = null;
  /** The player's own Mastery: what a clone drawn now would know. During a preparation the server's copy rules. */
  private ownMastery: SetupMastery[] = [];

  /** The chosen pieces, as the 3D fighter wears them. A signal, so the viewer's inputs change only with the gear. */
  private readonly worn = signal<Array<{ slot: string; itemId: string; instanceData?: unknown }>>([]);
  private readonly itemOf = (id: string) => this.catalog.item(id) as { weaponType?: string; tier?: number } & EssenceItem | undefined;
  protected readonly fighter = computed(() => portraitModel(this.character.character()));
  protected readonly fighterName = computed(() => this.character.character()?.name ?? '');
  protected readonly wornEquipment = computed(() => portraitEquipment(this.worn()));
  protected readonly wornRefinement = computed(() => portraitRefinement(this.worn()));
  protected readonly wornEssence = computed(() => visibleEssence(this.worn(), this.itemOf));
  protected readonly wornHands = computed(() => portraitHandTypes(this.worn(), this.itemOf));
  protected readonly stance: AnimationSource = () => ({ base: this.wornHands().main ? 'CombatIdle' : 'Idle' });
  protected readonly viewerFailed = signal(false);
  /** As in the grind: the character's physical right hand is on the left of the screen. */
  protected readonly dollColumns = computed<[GearSlot[], GearSlot[]]>(() => {
    const slot = (id: GearSlot['id']) => GEAR_SLOTS.find(row => row.id === id)!;
    const [left, right] = this.rightHanded() ? ['mainHand', 'offHand'] as const : ['offHand', 'mainHand'] as const;
    return [[slot('head'), slot(left), slot('cape'), slot('accessoryLeft')], [slot('body'), slot(right), slot('shoes'), slot('accessoryRight')]];
  });
  private readonly rightHanded = computed(() => this.character.character()?.dominantHand !== 'left');
  protected mirrored(slot: string): boolean { return slot === (this.rightHanded() ? 'offHand' : 'mainHand'); }

  async ngOnInit() {
    try {
      await this.catalog.load();
      await Promise.all([this.load(true), this.loadMastery()]);
      // The refresh never overwrites unsent or failed edits.
      this.polling = setInterval(() => { if (!this.autosave.busy && !this.busy && this.saveStatus !== 'error') void this.load(false); }, POLL_MS);
    } catch (error) { this.showError(error); }
  }

  ngOnDestroy() {
    clearInterval(this.polling);
    // Leaving the tab: whatever is still pending goes out now.
    void this.autosave.flush().catch(() => undefined).finally(() => this.autosave.dispose());
    this.destroyed$.next();
    this.destroyed$.complete();
  }

  private async loadMastery() {
    const rows = await firstValueFrom(this.api.get<Array<{ weaponType: string; level?: number; skillRanks?: Record<string, number> }>>('/characters/weapon-proficiency')
      .pipe(timeout(8000), takeUntil(this.destroyed$)), { defaultValue: [] });
    this.ownMastery = (rows ?? []).map(row => ({ category: row.weaponType, level: row.level, ranks: row.skillRanks ?? {} }));
  }
  /** The Gambit offers what the Mastery holds now: points may have been spent since this screen opened. */
  protected openGambit() {
    this.sub = 'gambit';
    void this.loadMastery().catch(() => undefined);
  }

  private async load(reset: boolean) {
    const sentAt = Date.now();
    const next = await firstValueFrom(this.api.get<TournamentSetupState & { now?: string }>('/tournament/setup').pipe(timeout(8000), takeUntil(this.destroyed$)));
    if (!next) return;
    if (next.now) this.offset = Date.parse(next.now) - sentAt;
    const windowChanged = (this.state?.preparation?.tournamentId ?? null) !== (next.preparation?.tournamentId ?? null) ||
      this.state?.preparation?.locked !== next.preparation?.locked;
    this.state = next;
    this.ready = true;
    if (reset || windowChanged) this.restore();
    this.dress();
  }

  private restore() {
    const state = this.state!;
    this.gear = Object.fromEntries(state.gear.map(row => [row.slot, row.id]));
    const potions = state.courtesy.filter(id => this.category(id) === 'potions');
    this.courtesy = [potions[0] ?? '', potions[1] ?? '', state.courtesy.find(id => this.category(id) === 'tonics') ?? '',
      state.courtesy.find(id => this.category(id) === 'super_tonics') ?? ''];
    this.diet = [0, 1, 2].map(index => state.diet[index] ?? '');
    this.pickedSlot = null;
    this.openCourtesySlot = null;
    this.openDietSlot = null;
  }

  private dress() {
    this.worn.set(this.gearSlots.flatMap(({ id }) => {
      const option = this.equippedOption(id);
      return option ? [{ slot: id, itemId: option.itemId, instanceData: option.instanceData }] : [];
    }));
  }

  protected get locked(): boolean { return !!this.state?.preparation?.locked; }
  protected get inPreparation(): boolean { return !!this.state?.preparation; }
  protected get mastery(): SetupMastery[] { return this.state?.preparation?.mastery ?? this.ownMastery; }

  category(id: string): string {
    const item = this.catalog.item(id) as { alchemyCategory?: string } | undefined;
    return item?.alchemyCategory ?? (id.startsWith('pot_') ? 'potions' : '');
  }
  protected choices(category: string) {
    return this.catalog.items().filter(item => item.type === 'consumable' && !isBannedFromTournament(item.id) && this.category(item.id) === category);
  }
  protected foodChoices(index: number): string[] {
    return (this.state?.foods ?? []).filter(id => id === this.diet[index] || !this.diet.includes(id));
  }
  /** What the food regenerates here: ★★★ adds +3 to each regeneration it grants. */
  private foodValues(id: string): [number, number] {
    const effect = (this.catalog.item(id) as { effect?: { hpRegenPerTenTicks?: number; spRegenPerTenTicks?: number } } | undefined)?.effect;
    return [Number(effect?.hpRegenPerTenTicks ?? 0) + 3, Number(effect?.spRegenPerTenTicks ?? 0) + 3];
  }
  protected foodRegen(id: string): string {
    const [hp, sp] = this.foodValues(id);
    return `+${hp} HP · +${sp} SP / 10 s`;
  }
  /** The same numbers for the food's card, whose own are for no stars. Kept, so the card's input does not change on every check. */
  private readonly foodCards = new Map<string, ItemLine[]>();
  protected foodRows(id: string): ItemLine[] {
    const key = this.locale.locale() + id, every = this.locale.t(' every 10 seconds');
    let rows = this.foodCards.get(key);
    if (!rows) this.foodCards.set(key, rows = this.foodValues(id).map((value, index) => ({ label: index ? 'SP' : 'HP', value: `+${value}${every}` })));
    return rows;
  }

  private eligibility() {
    const character = this.character.character();
    const who = { level: Number(character?.level ?? 1), str: Number(character?.str ?? 5) };
    // Worn, or already in the build: the requirement applied when it was chosen (the server agrees).
    const chosen = new Set((this.state?.gear ?? []).map(row => row.id));
    return (this.state?.options ?? []).flatMap(option => {
      const item = this.catalog.item(option.itemId) as ({ levelReq?: number; strReq?: number; slot?: string; secondaryHand?: boolean } | undefined);
      if (!item || (option.location !== 'equipped' && !chosen.has(option.id) && unmetEquipmentRequirement(item, who))) return [];
      const slots = this.gearSlots.map(({ id }) => id as string).filter(slot =>
        item.slot === slot || (slot === 'offHand' && item.secondaryHand === true) || (item.slot === 'accessory' && slot.startsWith('accessory')));
      return slots.length ? [{ option, slots }] : [];
    });
  }
  /** Pieces for the open slot, or all of them. */
  protected shownGear(): GearOption[] {
    const slot = this.pickedSlot;
    return this.eligibility().filter(row => !slot || row.slots.includes(slot)).map(row => row.option);
  }
  protected isWorn(option: GearOption): boolean { return Object.values(this.gear).includes(option.id); }
  protected slotLabel(id: string): string { return this.locale.t(this.gearSlots.find(slot => slot.id === id)?.label ?? id); }
  protected pickSlot(id: string): void { if (!this.locked) this.pickedSlot = this.pickedSlot === id ? null : id; }

  protected gearGuarantee(option: GearOption): string | null {
    const data = option.instanceData as { rolledAttribute?: string; rolledValue?: number } | undefined;
    const attribute = data?.rolledAttribute?.toUpperCase() ?? '';
    const value = Number(data?.rolledValue ?? 0);
    return ['STR', 'AGI', 'DEX', 'VIT', 'INT', 'LUK'].includes(attribute) && Number.isInteger(value) && value > 0
      ? '+' + value + ' ' + this.locale.t(attribute) : null;
  }

  protected gearLabel(option: GearOption): string {
    const name = this.catalog.itemName(option.itemId, option.instanceData);
    const guarantee = this.gearGuarantee(option);
    return guarantee ? name + ' · ' + this.locale.t('{attribute} reserved in the draw').replace('{attribute}', guarantee) : name;
  }

  protected gearInventory(): GearOption[] { return this.eligibility().map(row => row.option); }
  protected equippedOption(slot: string): GearOption | undefined { return this.state?.options.find(option => option.id === this.gear[slot]); }

  protected equip(option: GearOption, destination = this.pickedSlot): void {
    if (this.locked) return;
    const compatible = this.eligibility().find(row => row.option.id === option.id)?.slots ?? [];
    const slot = destination ?? compatible.find(id => !this.gear[id]) ?? compatible[0];
    if (!slot || !compatible.includes(slot)) return;
    const next = { ...this.gear };
    for (const { id } of this.gearSlots) if (id !== slot && next[id] === option.id) delete next[id];
    next[slot] = option.id;
    const item = (id: string) => {
      const row = this.state?.options.find(candidate => candidate.id === id);
      return row ? this.catalog.item(row.itemId) : undefined;
    };
    const main = item(next['mainHand']) as { twoHanded?: boolean } | undefined;
    if (slot === 'mainHand' && main?.twoHanded) delete next['offHand'];
    const errors = validateHandLoadout(main, item(next['offHand']));
    if (errors.length) { this.error = errors.join(' · '); return; }
    this.error = '';
    this.gear = next;
    this.dress();
    this.autosave.schedule();
  }
  protected unequip(slot: string): void {
    if (this.locked || !this.gear[slot]) return;
    delete this.gear[slot];
    this.dress();
    this.autosave.schedule();
  }
  protected dragGear(event: DragEvent, option: GearOption): void {
    if (!event.dataTransfer || this.locked) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(GEAR_DRAG_TYPE, option.id);
    document.dispatchEvent(new Event('nm:drag-start'));
  }
  protected endDrag(): void { document.dispatchEvent(new Event('nm:drag-end')); }
  protected allowGearDrop(event: DragEvent): void {
    if (!this.locked && event.dataTransfer?.types.includes(GEAR_DRAG_TYPE)) event.preventDefault();
  }
  protected dropGear(event: DragEvent, slot: string): void {
    event.preventDefault();
    const option = this.gearInventory().find(row => row.id === event.dataTransfer?.getData(GEAR_DRAG_TYPE));
    if (option) this.equip(option, slot);
  }
  protected toggleCourtesy(index: number): void {
    if (this.locked) return;
    this.openCourtesySlot = this.openCourtesySlot === index ? null : index;
  }
  protected toggleFood(index: number): void {
    if (this.locked) return;
    this.openDietSlot = this.openDietSlot === index ? null : index;
  }
  protected selectCourtesy(index: number, itemId: string): void {
    if (this.locked) return;
    this.courtesy[index] = itemId;
    this.openCourtesySlot = null;
    this.autosave.schedule();
  }
  protected selectFood(index: number, itemId: string): void {
    if (this.locked) return;
    this.diet[index] = itemId;
    this.openDietSlot = null;
    this.autosave.schedule();
  }

  protected selectedItems() { return this.courtesy.filter(Boolean); }
  protected weaponTypes(): string[] {
    return ['mainHand', 'offHand'].map(slot => {
      const source = this.equippedOption(slot);
      return source ? this.catalog.item(source.itemId)?.weaponType : undefined;
    }).filter((type): type is NonNullable<typeof type> => !!type);
  }
  /** Skills of the essences in the chosen gear. */
  protected granted(): GrantedSkill[] {
    const defs = { item: (id: string) => this.catalog.item(id), skill: (id: string) => this.catalog.skills().find(skill => skill.id === id) };
    const pieces = this.gearSlots.flatMap(({ id }) => this.equippedOption(id) ?? []);
    return grantedSkills(resolveEssences(pieces.map(piece => ({ item: this.catalog.item(piece.itemId), instanceData: piece.instanceData })), defs), defs.skill);
  }
  protected unavailableGambitRows(): number[] {
    const weapons = this.weaponTypes(), granted = this.granted();
    const unavailable = (line: any) => {
      if (line.enabled === false) return false;
      const action = line.action;
      if ((action?.id ?? action?.type) === 'use_item') return !this.courtesy.includes(action.params?.itemId ?? action.itemId);
      if ((action?.id ?? action?.type) !== 'use_skill') return false;
      const id = action.params?.skillId ?? action.skillId;
      const skill = this.catalog.skills().find(row => row.id === id);
      const rank = this.mastery.find(row => row.category === skill?.category)?.ranks?.[id] ?? 0;
      const asked = action.params?.skillRank ?? action.skillRank ?? 1;
      if ((granted.find(row => row.id === id)?.level ?? 0) >= asked) return false;
      return !skill || !weapons.includes(skill.category) || rank < asked;
    };
    return (this.state?.gambits ?? []).flatMap((line: any, index: number) => unavailable(line) ? [index + 1] : []);
  }
  protected skillName(id: string): string { return this.catalog.skills().find(skill => skill.id === id)?.name ?? id; }
  /** The server's clock (the deadline's time base). */
  protected readonly serverClock = () => Date.now() + this.offset;
  protected lockTitle(): string {
    if (!this.inPreparation) return this.locale.t('Only during tournament preparation');
    if (this.locked) return this.locale.t('Setup locked for this tournament');
    if (this.unavailableGambitRows().length) return this.locale.t('Fix the Gambit alerts before locking');
    return this.locale.t('Lock in');
  }

  protected saveLabel(): string { return autosaveLabel(this.saveStatus); }

  private payload(lock: boolean) {
    const gear = Object.entries(this.gear).filter(([, id]) => id).map(([slot, id]) => ({ slot, id }));
    return { gear, courtesy: this.selectedItems(), diet: this.diet.filter(Boolean), lock };
  }

  /** One autosave batch: the current Gear sub-tab state. Not cancelled on destroy, so leaving the tab still saves. */
  private async send() {
    this.error = '';
    const sent = this.payload(false);
    try {
      await firstValueFrom(this.api.put('/tournament/setup', sent).pipe(timeout(8000)));
      this.keepSavedGear(sent.gear);
    } catch (error) { this.showError(error); throw error; }
    this.changed.emit();
  }

  /** What the server now counts as already chosen, so a piece just swapped out is judged like any new one. */
  private keepSavedGear(sent: Array<{ slot: string; id: string }>) {
    if (!this.state) return;
    const { options } = this.state;
    this.state = { ...this.state, gear: sent.flatMap(({ slot, id }) => {
      const option = options.find(row => row.id === id);
      return option ? [{ id, slot, itemId: option.itemId, instanceData: option.instanceData }] : [];
    }) };
  }

  /** The padlock: pending edits (Gear and Gambit) go out first, then the lock. */
  protected async lock() {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      await this.editor?.flushTournament();
      await this.autosave.flush();
      await firstValueFrom(this.api.put('/tournament/setup', this.payload(true)).pipe(timeout(8000), takeUntil(this.destroyed$)));
      await this.load(true);
      this.changed.emit();
    } catch (error) { if (!this.error) this.showError(error); }
    finally { this.busy = false; }
  }

  protected async gambitSaved() {
    await this.load(false);
    this.changed.emit();
  }

  private showError(error: any) {
    const message = error?.error?.message;
    this.error = Array.isArray(message) ? message.join(' · ') : this.locale.t(message ?? 'The tournament request failed.');
  }
}
