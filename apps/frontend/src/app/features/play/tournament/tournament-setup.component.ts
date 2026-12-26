import { EssenceGlowDirective } from '../../../shared/essence-glow.directive';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnDestroy, OnInit, Output, ViewChild, inject } from '@angular/core';
import { grantedSkills, isBannedFromTournament, resolveEssences, unmetEquipmentRequirement, validateHandLoadout, type GrantedSkill } from '@nanommo/shared';
import { Subject, firstValueFrom, takeUntil, timeout } from 'rxjs';
import { ApiService } from '../../../core/api.service';
import { CatalogService } from '../../../core/catalog.service';
import { CharacterStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { GambitEditorComponent } from '../../gambit/gambit-editor.component';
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

export const GEAR_SLOTS = [
  { id: 'head', label: 'Head' }, { id: 'cape', label: 'Cape' },
  { id: 'body', label: 'Body' }, { id: 'shoes', label: 'Boots' },
  { id: 'mainHand', label: 'Main hand' }, { id: 'offHand', label: 'Off hand' },
  { id: 'accessoryLeft', label: 'Left accessory' }, { id: 'accessoryRight', label: 'Right accessory' },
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
  imports: [EssenceGlowDirective, CommonModule, GambitEditorComponent, TournamentPadlockComponent],
  templateUrl: './tournament-setup.component.html', styleUrl: './tournament-setup.component.css',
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
  protected readonly courtesySlots = [
    { category: 'potions', label: 'Potion 1', uses: 4 }, { category: 'potions', label: 'Potion 2', uses: 4 },
    { category: 'tonics', label: 'Tonic', uses: 1 }, { category: 'super_tonics', label: 'Super tonic', uses: 1 },
  ];
  protected pickedSlot: string | null = null;
  protected openCourtesySlot: number | null = null;
  protected openDietSlot: number | null = null;
  /** Gambit skills outside a preparation: every skill counts as learned (the tournament rolls Mastery at the draw). */
  private fullMastery: SetupMastery[] = [];

  async ngOnInit() {
    try {
      await this.catalog.load();
      const categories = new Map<string, Record<string, number>>();
      for (const skill of this.catalog.skills() as Array<{ id: string; category?: string; maxRank?: number }>) {
        if (!skill.category || ['monster', 'essence'].includes(skill.category)) continue;
        categories.set(skill.category, { ...(categories.get(skill.category) ?? {}), [skill.id]: Number(skill.maxRank ?? 5) });
      }
      this.fullMastery = [...categories].map(([category, ranks]) => ({ category, ranks }));
      await this.load(true);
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

  protected get locked(): boolean { return !!this.state?.preparation?.locked; }
  protected get inPreparation(): boolean { return !!this.state?.preparation; }
  protected get mastery(): SetupMastery[] { return this.state?.preparation?.mastery ?? this.fullMastery; }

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
  protected foodRegen(id: string): string {
    const effect = (this.catalog.item(id) as { effect?: { hpRegenPerTenTicks?: number; spRegenPerTenTicks?: number } } | undefined)?.effect;
    // ★★★ adds +3 to each regeneration the food grants.
    return `+${Number(effect?.hpRegenPerTenTicks ?? 0) + 3} HP · +${Number(effect?.spRegenPerTenTicks ?? 0) + 3} SP / 10 s`;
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
  protected gearGuarantee(option: GearOption): string | null {
    const data = option.instanceData as { rolledAttribute?: string; rolledValue?: number } | undefined;
    const attribute = data?.rolledAttribute?.toUpperCase() ?? '';
    const value = Number(data?.rolledValue ?? 0);
    return ['STR', 'AGI', 'DEX', 'VIT', 'INT', 'LUK'].includes(attribute) && Number.isInteger(value) && value > 0
      ? '+' + value + ' ' + attribute : null;
  }

  protected gearLabel(option: GearOption): string {
    const name = this.catalog.itemName(option.itemId, option.instanceData);
    const guarantee = this.gearGuarantee(option);
    return guarantee ? name + ' · ' + this.locale.t('{attribute} reserved in the draw').replace('{attribute}', guarantee) : name;
  }

  protected gearInventory(): GearOption[] { return this.eligibility().map(row => row.option); }
  protected equippedOption(slot: string): GearOption | undefined { return this.state?.options.find(option => option.id === this.gear[slot]); }
  protected canEquip(option: GearOption, slot: string): boolean {
    return this.eligibility().find(row => row.option.id === option.id)?.slots.includes(slot) ?? false;
  }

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
    this.pickedSlot = slot;
    this.autosave.schedule();
  }
  protected unequip(): void {
    if (this.pickedSlot && !this.locked) { delete this.gear[this.pickedSlot]; this.autosave.schedule(); }
  }
  protected dragGear(event: DragEvent, option: GearOption): void {
    if (!event.dataTransfer || this.locked) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(GEAR_DRAG_TYPE, option.id);
  }
  protected allowGearDrop(event: DragEvent): void {
    if (!this.locked && event.dataTransfer?.types.includes(GEAR_DRAG_TYPE)) event.preventDefault();
  }
  protected dropGear(event: DragEvent, slot: string): void {
    event.preventDefault();
    const option = this.gearInventory().find(row => row.id === event.dataTransfer?.getData(GEAR_DRAG_TYPE));
    if (option) this.equip(option, slot);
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
  protected seconds(deadline: string) { return Math.max(0, Math.ceil((Date.parse(deadline) - Date.now() - this.offset) / 1000)); }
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
