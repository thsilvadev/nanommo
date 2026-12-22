import { attributePreview, PREVIEW_STATS } from './attribute-preview';
import { weaponTypeIcon } from '../../shared/weapon-type-icon';
import { EmblemIconComponent } from '../../shared/emblem-icon.component';
import type { Character } from '../../core/game.models';
import { SkillTooltipComponent } from '../../shared/skill-tooltip.component';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { ActionStateComponent } from '../../shared/action-state.component';
import { elementalResistances } from '@nanommo/shared';
import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, computed, inject, signal, effect, untracked } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CdkDrag, CdkDropList, CdkDragDrop, CdkDragStart } from '@angular/cdk/drag-drop';
import { Router } from '@angular/router';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { CatalogService, ELEMENT_NAMES } from '../../core/catalog.service';
import { ApiService } from '../../core/api.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { LocaleService } from '../../core/locale.service';
import { skillRangeLabel } from '../../core/skill-range';
import { GambitEditorComponent } from '../gambit/gambit-editor.component';
import { InventoryGrid } from '../play/components';
import { TooltipPositionDirective } from '../play/tooltip-position.directive';
import { professionTooltip, ProfessionId, ProfessionTooltip } from './profession-tooltip';
import { availableMasterySkillPoints, masteryLevelForXp, masteryProgressForXp, gatheringProgressForXp } from '@nanommo/shared';

@Component({ selector: 'app-character-page', standalone: true, imports: [EmblemIconComponent, SkillTooltipComponent, CommonModule, ActionStateComponent, GambitEditorComponent, InventoryGrid, CdkDrag, CdkDropList, TooltipPositionDirective], templateUrl: './character-page.component.html', styleUrl: './character-page.component.css', styles: [`.skill-tree{display:flex;flex-direction:column;align-items:center;gap:28px;padding:22px 8px}.skill-node{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;min-width:150px;text-align:center;}.skill-node:not(:first-child)::before{content:'';position:absolute;bottom:100%;height:29px;width:2px;background:#64748b}.skill-icon{width:72px;height:72px;padding:3px;border-radius:8px;background:#0b1220;display:grid;place-items:center;cursor:pointer}.skill-icon img{width:64px;height:64px;object-fit:contain}.skill-node.unlocked .skill-icon{}.skill-node.pending .skill-icon{border-color:#4ade80;box-shadow:0 0 0 2px #14532d}.skill-node.locked .skill-icon{filter:grayscale(1);opacity:.65}.skill-node .pending-rank{color:#4ade80}.skill-node .mastery-tooltip{display:none;position:absolute;z-index:100;top:78px;left:50%;transform:translateX(-50%);min-width:230px;max-width:300px;padding:10px;background:#120d09;border:1px solid #80613a;box-shadow:0 4px 14px #000;color:#c9b79a;white-space:normal;text-align:left;pointer-events:none;gap:6px}.skill-node:hover .mastery-tooltip,.skill-node:focus-within .mastery-tooltip{display:flex}.mastery-tooltip strong{color:#e1cfad;font:20px Georgia}.mastery-tooltip span{font:14px Arial;line-height:1.35;color:#c9b79a}.nm-floating-tooltip .mastery-tooltip-description strong{color:#e6c778;font:inherit;font-weight:700}.mastery-actions{justify-content:center;gap:10px}.professions-page{flex:1;min-height:0}.professions-panel{max-width:900px;margin:auto}.profession-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 10px;border-bottom:1px solid #3d2b1b}.profession-row>div:first-child{display:flex;flex:1;align-items:baseline;justify-content:space-between;gap:16px}.profession-row strong{color:#e0cba7;font:22px Georgia}.profession-row span{color:#a99472;font:15px Arial;white-space:nowrap}.profession-progress{width:32%;height:9px;background:#0b0907;border:1px solid #493521}.profession-progress i{display:block;height:100%;background:#c49a50}@media(max-width:650px){.profession-row{align-items:stretch;flex-direction:column;gap:8px}.profession-row>div:first-child{align-items:flex-start;flex-direction:column;gap:5px}.profession-progress{width:100%}}`, `.quests-page{display:grid;grid-template-columns:1.55fr 1fr;gap:12px}.quests-panel h2{font:20px Georgia;color:#e3c98e;border-bottom:1px solid #62472d;padding-bottom:9px}.quest-card,.completed-quest{padding:12px 4px;border-bottom:1px solid #3d2b1b}.quest-card header{display:flex;justify-content:space-between;gap:10px}.quest-card h3{margin:0 0 5px;color:#e0cba7;font:17px Georgia,serif}.quest-card header p{margin:0;color:#c0ad8e;font:13px Arial,sans-serif;line-height:1.45}.quest-card header>span{color:#d3a765;font:11px Arial;white-space:nowrap}.quest-meta,.quest-rewards{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0;color:#a99472;font:12px Arial,sans-serif}.quest-meta b{color:#dfc998;font-weight:600}.quest-objective{display:grid;grid-template-columns:minmax(70px,.8fr) minmax(0,1.2fr) 8px;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid #2b2117;color:#a99577;font:12px Arial,sans-serif}.quest-objective b{color:#e0cba7;font:12px Arial,sans-serif;font-weight:600;text-align:right}.quest-objective i{width:7px;height:7px;border:1px solid #87683e;border-radius:50%}.quest-objective i.done{background:#78a86e;border-color:#78a86e}.quest-rewards strong{color:#a99472;font-weight:700;text-transform:uppercase;letter-spacing:.5px}.quest-rewards span{color:#dfc178}.quest-card footer{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}.quest-card footer button{border:1px solid #62472d;background:#21170f;color:#b9a17e;padding:7px 11px;font:12px Arial,sans-serif;cursor:pointer}.quest-card footer .gold-btn{background:#5a421f;color:#f1d69a}.completed-quest{display:flex;flex-direction:column;gap:5px}.completed-quest strong{font:16px Georgia,serif;color:#e0cba7}.completed-quest span{font:12px Arial,sans-serif;color:#a99472}.quest-empty{color:#a99472;font:13px Arial,sans-serif}@media(max-width:760px){.quests-page{grid-template-columns:1fr}.quest-card header{flex-direction:column}.quest-card header>span{white-space:normal}.sheet-tabs button{font-size:17px;padding:9px 5px}}`] })
export class CharacterPageComponent implements OnInit {
    readonly actions=inject(CombatActionsStore);
    readonly character = inject(CharacterStore); readonly inventory = inject(InventoryStore); readonly battle = inject(BattleStore); readonly catalog = inject(CatalogService); readonly api = inject(ApiService); readonly notifications = inject(BrowserNotificationsService); readonly locale = inject(LocaleService); private readonly router = inject(Router); private readonly route = inject(ActivatedRoute); readonly equipmentTargetIds = ['character-page-slot-head', 'character-page-slot-body', 'character-page-slot-mainHand', 'character-page-slot-offHand', 'character-page-slot-shoes', 'character-page-slot-cape', 'character-page-slot-accessoryLeft', 'character-page-slot-accessoryRight']; readonly weaponIcon = weaponTypeIcon; readonly masteryCategories: Array<[string, string]> = [['sword', 'Sword'], ['greatsword', 'Greatsword'], ['dagger', 'Dagger'], ['bow', 'Bow'], ['staff', 'Staff'], ['rod', 'Rod'], ['shield', 'Shield'], ['rune', 'Rune']];
    @Input() tab = 'character'; questState = signal<any|null>(null); weaponLevels = signal<Record<string, number>>({}); masteryRows = signal<Record<string, any>>({}); selectedWeapon = signal('sword'); pending = signal<Record<string, number>>({}); pendingMastery = signal<Record<string, Record<string, number>>>({}); saving = signal(false); error = signal<string | null>(null); selectedItem = signal<any | null>(null);
    attrs = [['str', 'STR'], ['agi', 'AGI'], ['dex', 'DEX'], ['vit', 'VIT'], ['int', 'INT'], ['luk', 'LUK']];
    slots = [['head', 'Head', 'helmet'], ['body', 'Body', 'armor'], ['mainHand', 'Main Hand', 'sword'], ['offHand', 'Off Hand', 'shield'], ['shoes', 'Shoes', 'boots'], ['cape', 'Cape', 'cape'], ['accessoryLeft', 'Accessory L', 'ring'], ['accessoryRight', 'Accessory R', 'ring']];
    /** Whose remembered mastery weapon is showing, and a choice made before the character had loaded. */
    private weaponOf: string | null = null; private pickedEarly = false;
    constructor() {
      effect(() => {
        const id = this.character.character()?.id;
        if (!id || id === this.weaponOf) return;
        this.weaponOf = id;
        if (this.pickedEarly) { this.pickedEarly = false; untracked(() => this.rememberWeapon(id)); return; }
        let saved: string | null = null;
        try { saved = localStorage.getItem('nanommo.mastery.weapon.' + id); } catch { /* storage blocked: the first weapon */ }
        this.selectedWeapon.set(this.masteryCategories.find(([type]) => type === saved)?.[0] ?? this.masteryCategories[0][0]);
      }, { allowSignalWrites: true });
      void this.catalog.load(); void this.inventory.load(); effect(() => { if (this.battle.lastResolved()) void this.loadWeaponLevels() });
    }
    private rememberWeapon(characterId: string) { try { localStorage.setItem('nanommo.mastery.weapon.' + characterId, this.selectedWeapon()); } catch { /* storage blocked: only this page remembers */ } }
    ngOnInit() { this.route.queryParamMap.subscribe(q => { const t = q.get('tab') || this.route.snapshot.data['defaultTab']; if (t === 'gambits' || t === 'mastery' || t === 'character' || t === 'professions' || t === 'quests' || t === 'emblems') this.tab = t; }); void this.loadWeaponLevels(); if(this.tab==='professions')void this.loadCookingProgress(); if(this.tab==='quests')void this.loadQuests(); }
    async loadQuests() { try { this.questState.set(await this.api.get<any>('/quests').toPromise() ?? null); } catch (e:any) { this.error.set(e?.error?.message ?? 'Unable to load quests'); } }
    questObjectiveLabel(objective:any) { const description = objective.description || objective.descriptionLocales ? this.locale.localized(objective,'description',objective.description) : this.locale.t(String(objective.type??'objective').replace(/_/g,' ')); if(objective.type==='deliver_items') return description+' — '+(objective.items??[]).map((x:any)=>x.owned+'/'+x.quantity+' '+this.catalog.itemName(x.itemId)).join(', '); if(objective.type==='monster_drop' && objective.ownedItems !== undefined) return description+' — '+objective.ownedItems+'/'+objective.requiredItems; return description+' — '+objective.progress+'/'+objective.required; }
    questDeadline(value:any) { const at=Date.parse(String(value??'')); return Number.isFinite(at) ? new Date(at).toLocaleString() : ''; }
    async abandonQuest(instance:any) { this.saving.set(true); this.error.set(null); try { await this.api.post('/quests/'+instance.id+'/abandon',{}).toPromise(); await this.loadQuests(); } catch(e:any) { this.error.set(e?.error?.message??'Unable to abandon quest'); } finally { this.saving.set(false); } }
    async turnInQuest(instance:any) { this.saving.set(true); this.error.set(null); try { await this.api.post('/quests/'+instance.id+'/turn-in',{}).toPromise(); await Promise.all([this.loadQuests(),this.inventory.load(),this.character.load()]); } catch(e:any) { this.error.set(e?.error?.message??'Unable to turn in quest'); } finally { this.saving.set(false); } }
    async loadWeaponLevels() { try { const rows = await this.api.get<Array<{ weaponType: string; level: number }>>('/characters/weapon-proficiency').toPromise(); this.weaponLevels.set(Object.fromEntries((rows ?? []).map(r => [r.weaponType, r.level]))); this.masteryRows.set(Object.fromEntries((rows ?? []).map((r: any) => [r.weaponType, r]))) } catch { this.weaponLevels.set({}) } }
    cookingProgress = signal<any | null>(null);
    async loadCookingProgress() { try { const state = await this.api.get<any>('/town/npcs/uncle_phillip/cooking').toPromise(); this.cookingProgress.set(state?.progress ?? null); } catch { this.cookingProgress.set(null); } }
    gatheringProgress() { const c:any=this.character.character(); const xp=Number(c?.gatheringXp??0); const progress=gatheringProgressForXp(xp); return {level:Math.max(1,Number(c?.gatheringLevel??progress.level)),xpIntoLevel:progress.xpIntoLevel,xpToNextLevel:progress.xpToNextLevel}; }
    private professionThreshold(level:number) { const known=[0,20,44,78,128,328,828,1578]; if(level<=1)return 0; if(known[level-1]!==undefined)return known[level-1];let total=known[known.length-1],increment=known[known.length-1]-known[known.length-2];for(let current=known.length;current<level;current++){increment=Math.floor(increment*1.5);total+=increment;}return total; }
    private professionProgress(levelValue:any,xpValue:any) { const level=Math.max(1,Number(levelValue??1)),xp=Math.max(0,Number(xpValue??0)),current=this.professionThreshold(level),next=this.professionThreshold(level+1);return {level,xpIntoLevel:Math.max(0,xp-current),xpToNextLevel:Math.max(1,next-current)}; }
    professionRows() { const char:any=this.character.character()??{}; const g=this.gatheringProgress(); const c0=this.cookingProgress(); const c=this.professionProgress(c0?.level??char.cookingLevel,c0?.xp??char.cookingXp);const b=this.professionProgress(char.blacksmithLevel,char.blacksmithXp);const a=this.professionProgress(char.alchemyLevel,char.alchemyXp);return [{id:'gathering' as const,name:'Gathering',...g},{id:'cooking' as const,name:'Cooking',...c},{id:'blacksmith' as const,name:'Blacksmith',...b},{id:'alchemy' as const,name:'Alchemy',...a}].map(row=>({...row,tooltip:this.professionTooltipFor(row.id,row.level)})); }
    /** Rows are rebuilt on every read; keep the DOM (and its open tooltip) stable across change detection. */
    trackProfession(_:number,row:{id:ProfessionId}) { return row.id; }
    professionTooltipFor(id:ProfessionId,level:number):ProfessionTooltip { const data=this.catalog.npcPriceData; const recipes=id==='cooking'?data.getCookingRecipes():id==='blacksmith'?data.getBlacksmithRecipes():id==='alchemy'?data.getAlchemyRecipes():[]; return professionTooltip(id,level,recipes,itemId=>this.catalog.itemIcon(itemId,false),itemId=>this.catalog.itemName(itemId)); }
    gatheringEstimateText(perResource:string) { return this.locale.t('Roughly one resource per {time} in an empty 25-sized map. The bigger and more crowded the map, the longer it takes.').replace('{time}',perResource); }
    weaponRows() { return this.masteryCategories }
    weaponHasAvailablePoints(type: string) { const row = this.masteryRows()[type] ?? {}; return availableMasterySkillPoints(masteryLevelForXp(Number(row.xp ?? 0)), Number(row.spentSkillPoints ?? 0)) > 0; }
    hasAnyMasteryPoints() { return Object.keys(this.masteryRows()).some(type => this.weaponHasAvailablePoints(type)); }
    hasGambitDiscoveries() {
        const known = new Set((this.character.character() as any)?.knownItemIds ?? []);
        const newItems = this.catalog.items().some((item: any) => known.has(item.id) && item.type === 'consumable' && !String(item.id).startsWith('food_') && !this.notifications.hasAcknowledged('gambit:item:' + item.id));
        const newSkills = this.catalog.skills().some((skill: any) => skill.kind === 'active' && Number(this.masteryRows()[skill.category]?.skillRanks?.[skill.id] ?? 0) > 0 && !this.notifications.hasAcknowledged('gambit:skill:' + skill.id));
        return newItems || newSkills;
    }
    skillName(id: string) { return this.catalog.skills().find((skill: any) => skill.id === id)?.name ?? String(id ?? '').replace(/_/g, ' ') }
    skillRange(skill: any): string | null { return skillRangeLabel(skill); }
    skillDescriptionHtml(skill: any) { const escaped = String(skill.effectDescription ?? skill.description ?? 'No description available.').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); return escaped.replace(/(\d+(?:[.,]\d+)?(?:\s*[×x–-]\s*\d+(?:[.,]\d+)?)*\s*%?)/g, '<strong>$1</strong>') }

    skillIcon(skill: any) { return '/assets/ui/skill-icons/' + skill.id + '.svg' }
    masterySkills() { return this.catalog.skills().filter((s: any) => s.category === this.selectedWeapon() && !s.hidden && !s.deprecated) }
    persistedSkillRank(skill: any) { return Number(this.masteryRows()[this.selectedWeapon()]?.skillRanks?.[skill.id] ?? 0) }
    skillRank(skill: any) { return Number(this.draftRanks()[skill.id] ?? 0) }
    draftRanks() { const saved = this.masteryRows()[this.selectedWeapon()]?.skillRanks ?? {}; const draft = this.pendingMastery()[this.selectedWeapon()] ?? {}; const ids = new Set(this.masterySkills().map((skill: any) => skill.id)); return Object.fromEntries([...Object.entries(saved), ...Object.entries(draft)].filter(([id]) => ids.has(id))) }
    draftPoints() { return Object.values(this.draftRanks()).reduce<number>((sum, rank) => sum + Number(rank || 0), 0) }
    masteryProgress() { const row = this.masteryRows()[this.selectedWeapon()]; return masteryProgressForXp(Number(row?.xp ?? 0)); }
    masteryLevel() { return this.masteryProgress().level; }
    getXpToNextLevel() { return this.masteryProgress().xpToNextLevel; }
    getXpAtCurrentLevel() { return this.masteryProgress().xpIntoLevel; }
    getTotalMasteryXp() { return this.masteryProgress().totalXp; }
    availableMasteryPoints() { const row = this.masteryRows()[this.selectedWeapon()] ?? {}; return availableMasterySkillPoints(this.masteryLevel(), Number(row.spentSkillPoints ?? 0)); }
    canAllocate(skill: any) { const row = this.masteryRows()[this.selectedWeapon()] ?? {}; const skills = this.masterySkills(); const first = skills.find((s: any) => s.node === 1) ?? skills[0]; return this.draftPoints() < this.masteryLevel() && this.skillRank(skill) < Number(skill.maxRank ?? 5) && (!skill.prerequisite || this.skillRank(skills.find((s: any) => s.id === skill.prerequisite.skillId) ?? {}) >= skill.prerequisite.rank) && (!skill.node || skill.node === 1 || this.skillRank(first) >= 5) }
    stageMastery(skill: any) { if (!this.canAllocate(skill) || this.saving()) return; const category = this.selectedWeapon(); const draft = { ...(this.pendingMastery()[category] ?? {}) }; draft[skill.id] = this.skillRank(skill) + 1; this.pendingMastery.set({ ...this.pendingMastery(), [category]: draft }); }
    resetMasteryDraft() { this.pendingMastery.set({ ...this.pendingMastery(), [this.selectedWeapon()]: {} }); this.error.set(null) }
    hasMasteryDraft() { return Object.keys(this.pendingMastery()[this.selectedWeapon()] ?? {}).length > 0 }
    async applyMastery() { if (!this.hasMasteryDraft()) return; this.saving.set(true); this.error.set(null); try { const category = this.selectedWeapon(); const row = await this.api.post<any>('/characters/mastery/apply', { category, targetRanks: this.draftRanks() }).toPromise(); this.masteryRows.set({ ...this.masteryRows(), [row.category]: row }); this.weaponLevels.set({ ...this.weaponLevels(), [row.category]: row.level }); this.pendingMastery.set({ ...this.pendingMastery(), [category]: {} }) } catch (e: any) { this.error.set(e?.error?.message ?? 'Mastery allocation rejected by server') } finally { this.saving.set(false) } }
    selectWeapon(type: string) { if (!this.masteryCategories.some(([id]) => id === type)) return; if (this.selectedWeapon() !== type) { this.error.set(null); this.selectedWeapon.set(type); } const id = this.character.character()?.id; if (id) this.rememberWeapon(id); else this.pickedEarly = true; }
    selectedWeaponIndex() { const i = this.weaponRows().findIndex(r => r[0] === this.selectedWeapon()); return i < 0 ? 0 : i }
    async selectEmblem(emblem: string | null) {
      if (this.saving()) return;
      this.saving.set(true); this.error.set(null);
      try {
        const c = await this.api.post<Character>('/characters/emblem', { emblem }).toPromise();
        if (c) this.character.applyRealtimeSnapshot(c, c.stateVersion);
      } catch { this.error.set(this.locale.t('Emblem selection failed')); }
      finally { this.saving.set(false); }
    }
    setTab(t: string) { this.tab = t; if (t === 'professions') void this.loadCookingProgress(); if (t === 'quests') void this.loadQuests(); if (t === 'gambits') this.router.navigate(['/play/character'], { queryParams: { tab: 'gambits' } }); else this.router.navigate(['/play/character'], { queryParams: { tab: t } }) }
    value(k: string) { const c = this.character.character() as any; return (c?.[k] ?? 0) + (this.pending()[k] ?? 0) }
    readonly statRows = computed(() => {
        const character = this.character.character();
        const pending = this.pending();
        const preview = new Map((character && Object.keys(pending).length ? attributePreview(character, pending) : [])
            .map(row => [row.key, row]));
        return PREVIEW_STATS.map(([key, , label]) => ({
            key, label, change: key === 'moveSpeed' ? undefined : preview.get(key),
            value: key === 'moveSpeed' ? this.moveSpeed() : character?.[key],
            resource: key === 'maxHp' ? character?.hpCurrent : key === 'maxSp' ? character?.spCurrent : undefined,
            suffix: key === 'criticalChance' || key === 'mdefPercent' ? '%' : key.endsWith('PerTenTicks') ? ' / 10 s' : '',
        }));
    });
    moveSpeed() { const character:any=this.character.character(); const level=Number(character?.level??0); return level>0 ? Number(character?.moveSpeed ?? (50+level)) : '—' }
    elementalResistanceRows(){const c=this.character.character();const values:Record<string,number>=c?.elementalResistances??elementalResistances(c?.elementalAffinity);return ['water','earth','fire','wind','holy','shadow'].map(element=>({element,label:this.locale.t(`${ELEMENT_NAMES[element]} Resistance`),value:Number(values[element]??0)}))}
    attributeBonus(k: string) { const c = this.character.character() as any; const key = k.toUpperCase(); return Number(c?.attributeBonuses?.[key] ?? 0) }
    attributeTooltip(k: string) { const tips: Record<string, string> = { str: 'STR increases Physical ATK.', agi: 'AGI increases Attack Speed and Evasion.', dex: 'DEX increases Accuracy and Cast Time Reduction.', vit: 'VIT increases Max HP and HP Regen.', int: 'INT increases Max SP, SP Regen and Magic ATK.', luk: 'LUK increases Critical Chance.' }; return tips[k] ?? '' }
    delta(k: string) { return this.pending()[k] ?? 0 }
    change(k: string, n: number) { const points = Object.values(this.pending()).reduce((a, b) => a + b, 0); if (n > 0 && (this.character.character()?.unspentAttributePoints ?? 0) - points <= 0) return; const next = { ...this.pending(), [k]: (this.pending()[k] ?? 0) + n }; if (next[k] === 0) delete next[k]; this.pending.set(next) }
    reset() { this.pending.set({}); this.error.set(null) }
    async apply() { if (!Object.keys(this.pending()).length||this.actions.busy('attributes',{})) return; this.saving.set(true); this.error.set(null); try { await this.character.spend(this.pending()); this.pending.set({}) } catch (e: any) { if(!e?.combatActionUncertain)this.error.set(e?.error?.message ?? e?.message ?? 'Allocation rejected by server') } finally { this.saving.set(false) } }
    queuedAllocation() { return Object.entries(this.actions.attributes()?.target.attributes??{}).filter(([,value])=>value>0).map(([key,value])=>`${key.toUpperCase()} +${value}`).join(', ') }
    pendingPoints() { return Object.values(this.pending()).reduce((a, b) => a + b, 0) }
    hasPending() { return Object.keys(this.pending()).length > 0 }
    item(slot: string) { return this.inventory.equipment().find(e => e.slot === slot) } icon(kind: string) { return '/assets/ui/' + kind + '.svg' }
    onDragStart(e: CdkDragStart<any>) { const it = e.source.data; if (it?.itemId) this.inventory.beginDrag(it.itemId) }
    onDragEnd() { this.inventory.endDrag() }
    equipmentDragData(slot: string, it: any) { return { source: 'equipment', slot, id: it.id, characterId: it.characterId, itemId: it.itemId, instanceData: it.instanceData } }
    inventoryDragData(it: any) { return { source: 'inventory', id: it.id, characterId: it.characterId, itemId: it.itemId, quantity: it.quantity, instanceData: it.instanceData } }
    async drop(slot: string, e: CdkDragDrop<any>) { const it = e.item.data; if (!it) return; try { if (it.source !== 'equipment') await this.inventory.equip(slot, it.itemId, it.id); this.selectedItem.set(it) } catch (err: any) { if(!err?.combatActionUncertain)this.error.set(err?.error?.message ?? 'Equipment change rejected by server') } finally { this.inventory.endDrag() } }
    async doubleClickInventory(it: any) { const def: any = this.catalog.item(it.itemId); if (def?.type === 'equipment' && def.slot) { const slot = def.slot === 'accessory' ? (this.inventory.equipment().some(e => e.slot === 'accessoryLeft') ? 'accessoryRight' : 'accessoryLeft') : def.slot; try { await this.inventory.equip(slot, it.itemId, it.id) } catch (err: any) { if(!err?.combatActionUncertain)this.error.set(err?.error?.message ?? 'Equipment change rejected by server') } } }
    async doubleClickEquipped(slot: string) { try { await this.inventory.unequip(slot) } catch (err: any) { if(!err?.combatActionUncertain)this.error.set(err?.error?.message ?? 'Unequip rejected by server') } }
    async dropToInventory(e: CdkDragDrop<any>) { const it = e.item.data; if (it?.source === 'equipment') await this.doubleClickEquipped(it.slot); }
}
