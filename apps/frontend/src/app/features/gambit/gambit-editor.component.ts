import { LocaleService } from '../../core/locale.service';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { ActionStateComponent } from '../../shared/action-state.component';
import { conditionScopeOf, GAMBIT_ITEM_TARGETS, isSelectorCondition, itemTargetErrorFor, itemTargetsForScope, koSkillError, legacyItemTarget, lineScopeOf, lineTargetSide, normalizeElement, normalizeLegacyGambitLines, skillFitsScopes, skillTargetOf, type GambitItemTarget, type GrantedSkill } from '@nanommo/shared';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Component, effect, inject, signal, Input, Output, EventEmitter, OnInit, DoCheck, OnDestroy } from '@angular/core';
import { AutosaveQueue, autosaveLabel, type AutosaveStatus } from '../play/tournament/autosave-queue';
import { CdkDrag, CdkDropList, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { combatIntentStatus, CombatIntentResponse } from '../../core/combat-intent';
import { PartyStore } from '../../core/party.store';
import { ApiService } from '../../core/api.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { GambitLine, GambitPage } from '../../core/game.models';
import { CatalogService } from '../../core/catalog.service';
import { ELEMENT_NAMES } from '../../core/element-names';
import { gambitLineWarning } from './gambit-line-warning';
import { GambitCardsStore } from '../play/arena/gambit-cards/gambit-cards.store';
import { gambitLineScope } from '../play/arena/gambit-cards/gambit-card-model';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';

@Component({selector:'app-gambit-editor',standalone:true,imports:[CommonModule,ActionStateComponent,FormsModule,CdkDrag,CdkDropList],templateUrl:'./gambit-editor.component.html',styleUrl:'./gambit-editor.component.css'})
export class GambitEditorComponent implements OnInit, DoCheck, OnDestroy {
 @Input() tournament = false;
 /** The page to open on; without it, the active one. */
 @Input() openPage: string | null = null;
 @Input() tournamentMastery: any[] = [];
 @Input() tournamentItems: string[] = [];
 @Input() tournamentWeapons: string[] = [];
 @Input() tournamentGranted: GrantedSkill[] = [];
 @Output() tournamentSaved = new EventEmitter<void>();
 ngOnInit() { void this.load(); void this.loadOptions(); }
 /** "+ And", switched by the server (GAMBIT_TWO_CONDITIONS_ENABLED). Hidden until it says yes. */
 readonly twoConditions=signal(false);
 private async loadOptions(){try{const options=await this.api.get<{twoConditions:boolean}>('/gambits/options').toPromise();this.twoConditions.set(options?.twoConditions===true);}catch{/* stays hidden */}}
 /** Tournament mode saves itself (no Save Page): edits batch into few PUTs, see AutosaveQueue. */
 readonly autosaveStatus=signal<AutosaveStatus>('idle');
 private autosave:AutosaveQueue|null=null;
 autosaveLabel(){return autosaveLabel(this.autosaveStatus());}
 private lastSeenState:string|null=null;
 ngDoCheck(){
   if(!this.tournament)return;
   const p=this.page();if(!p)return;
   const state=this.pageState(p);
   if(state===this.lastSeenState)return;
   const first=this.lastSeenState===null;this.lastSeenState=state;
   if(first||!this.pageDirty(p.id))return;
   this.autosave??=new AutosaveQueue(async()=>{await this.save();if(this.error())throw new Error(this.error()!);},status=>this.autosaveStatus.set(status));
   this.autosave.schedule();
 }
 /** Sends any pending tournament Gambit edits now (before the padlock locks the setup). */
 async flushTournament():Promise<void>{await this.autosave?.flush();}
 ngOnDestroy(){const queue=this.autosave;if(queue)void queue.flush().catch(()=>undefined).finally(()=>queue.dispose());}
 readonly locale=inject(LocaleService);
 readonly actions=inject(CombatActionsStore);
 private readonly cards=inject(GambitCardsStore);
 private readonly ownSaveRequests=new Set<string>();
 readonly party=inject(PartyStore);readonly api=inject(ApiService);readonly character=inject(CharacterStore);readonly inventory=inject(InventoryStore);readonly catalog=inject(CatalogService);readonly notifications=inject(BrowserNotificationsService);
 pages=signal<GambitPage[]>([]);active=signal(0);saving=signal(false);validation=signal<any[]>([]);error=signal<string|null>(null);mastery=signal<any[]>([]);private savedStates=signal<Record<string,string>>({});private readonly pendingSaves=new Map<string,{pageId:string;savedState:string}>();private readonly pendingSaveGeneration=signal(0);
 constructor(){effect(()=>{
   this.pendingSaveGeneration();
   const terminalActions=[...this.party.actions(),...this.actions.serverActions()];
   for(const row of this.actions.feedback()){
     if(this.ownSaveRequests.has(row.clientRequestId)||row.kind!=='gambit_update'||row.phase==='sending'||row.phase==='failed'||this.pendingSaves.has(row.id)||terminalActions.some(action=>action.id===row.id&&action.status!=='pending'))continue;
     const page=this.pages().find(page=>page.id===row.target.pageId),draft=row.target.draft;
     if(!page||!draft)continue;
     const queued={title:draft.title??page.title,lines:draft.lines??page.lines};
     const dirty=this.pageDirty(page.id);
     this.pendingSaves.set(row.id,{pageId:page.id,savedState:JSON.stringify(queued)});
     this.pendingSaveGeneration.update(value=>value+1);
     if(!dirty){page.title=queued.title;page.lines=JSON.parse(JSON.stringify(queued.lines));this.pages.set([...this.pages()]);}
   }
   for(const action of terminalActions){
     this.actions.acknowledge(action);
     const pending=this.pendingSaves.get(action.id);if(!pending||action.status==='pending')continue;
     this.pendingSaves.delete(action.id);this.pendingSaveGeneration.update(value=>value+1);
     if(action.status==='applied')this.savedStates.update(states=>({...states,[pending.pageId]:pending.savedState}));
     else if(action.status==='failed'||action.status==='cancelled')this.error.set(action.result?.message??action.message??'Gambit save rejected');
   }
 },{allowSignalWrites:true});}

 async load(){try{if(this.tournament){const row=await this.api.get<any>('/gambits/tournament').toPromise();const page={id:'tournament',slotIndex:0,title:'Tournament Gambit',lines:row?.lines??[]} as GambitPage;for(const line of page.lines)this.migrateLegacyLine(line);this.pages.set([page]);this.savedStates.set({[page.id]:this.pageState(page)});await this.catalog.load();return;}const p=await this.api.get<GambitPage[]>('/gambits').toPromise();const loaded=p??[];const priorStates=Object.fromEntries(loaded.map(page=>[page.id,this.pageState(page)]));for(const page of loaded)for(const line of page.lines??[])this.migrateLegacyLine(line);this.pages.set(loaded);this.savedStates.set(priorStates);const c=this.character.character();const asked=(p??[]).findIndex(x=>x.id===this.openPage);const i=asked>=0?asked:(p??[]).findIndex(x=>x.id===c?.activeGambitPageId);this.active.set(i>=0?i:0);await Promise.all([this.catalog.load(),this.inventory.load()]);this.mastery.set(await this.api.get<any[]>('/characters/weapon-proficiency').toPromise()??[])}catch(e:any){this.error.set(e?.error?.message??'Unable to load Gambits')}}
 migrateLegacyLine(line:any){for(const node of [...(line.conditions??[]),line.action]){if(!node)continue;if(['light','ice','lightning'].includes(node.element))node.element=normalizeElement(node.element);if(node.params&&['light','ice','lightning'].includes(node.params.element))node.params.element=normalizeElement(node.params.element);}if(line.conditions)line.conditions=normalizeLegacyGambitLines([line])[0].conditions;const condition=line.conditions?.[0];if(!condition)return;if(condition.id==='always'){line.conditions[0]={id:'self_hp',params:{comparator:'gt',unit:'value',value:0}}}else if(condition.id==='upon_death'){line.conditions[0]={id:'self_has_status',params:{status:'ko'}};line.action={id:'use_item',params:{itemId:'fairy_in_a_bottle'}};return}if(condition.id==='foe_element_is'){line.conditions[0]={id:'foe_element_weak',params:{element:condition.params?.['element']??condition['element']}}}if(['wait','defend'].includes(line.action?.id)){line.action={id:'attack',params:{}}}}
 page(){return this.pages()[this.active()]??null}
 displayTitle(page:GambitPage){const title=page.title ?? '';const match=/^Page (\d+)$/.exec(title);return match ? `${this.locale.t('Page')} ${match[1]}` : title==='Default Gambit'?this.locale.t('Default Gambit'):title || `${this.locale.t('Page')} ${page.slotIndex+1}`;}
 private pageState(page:GambitPage){return JSON.stringify({title:page.title??'',lines:page.lines??[]})}
 pagePending(pageId:string){this.pendingSaveGeneration();return this.actions.busy('gambit_update',{pageId})||[...this.pendingSaves.values()].some(save=>save.pageId===pageId)}
 pageUnsubmitted(pageId:string){this.pendingSaveGeneration();const pending=[...this.pendingSaves.values()].find(save=>save.pageId===pageId);const page=this.pages().find(page=>page.id===pageId);return !!page&&(pending?pending.savedState!==this.pageState(page):this.pageDirty(pageId))}
 pageDirty(pageId:string){const page=this.pages().find(row=>row.id===pageId);return !!page&&this.savedStates()[pageId]!==this.pageState(page)}
 updateTitle(page:GambitPage,value:string){page.title=value;this.pages.set([...this.pages()])}
 setEnabled(line:GambitLine,value:boolean){line.enabled=value;this.pages.set([...this.pages()])}
 lines(){return this.page()?.lines??[]}
 addLine(){const p=this.page();if(!p||p.lines.length>=20)return;p.lines=[...p.lines,{priority:p.lines.length+1,conditions:[{id:'self_hp',params:{comparator:'gt',unit:'value',value:0}}],action:{id:'attack'},enabled:true}];this.pages.set([...this.pages()])}
 remove(i:number){const p=this.page();if(!p)return;p.lines=p.lines.filter((_,n)=>n!==i).map((x,n)=>({...x,priority:n+1}));this.pages.set([...this.pages()])}
 reorder(e:CdkDragDrop<GambitLine[]>){const p=this.page();if(!p)return;moveItemInArray(p.lines,e.previousIndex,e.currentIndex);p.lines=p.lines.map((x,n)=>({...x,priority:n+1}));this.pages.set([...this.pages()])}
 updateLine(i:number,key:string,value:any){const p=this.page();if(!p)return;(p.lines[i] as any)[key]=value;this.pages.set([...this.pages()])}
 conditionOptions(){return this.catalog.gambits().conditions} actionOptions(){return this.catalog.gambits().actions}
 /** The dropdown of condition `index`: one lowest/highest/nearest/furthest condition per line, and with two only of the action's side. */
 conditionsForScope(scope:string,line?:any,index=0){const conditions=line?.conditions??[];const taken=conditions.some((row:any,i:number)=>i!==index&&isSelectorCondition(row.id));return this.conditionOptions().filter((condition:any)=>condition.scope===scope&&!(isSelectorCondition(condition.id)&&(taken||this.selectorOffSide(line,index,condition.id))))}
 private selectorOffSide(line:any,index:number,id:string):boolean{const conditions=line?.conditions??[];if(conditions.length<2)return false;const hypothetical=conditions.map((row:any,i:number)=>i===index?{id}:row);const side=this.chosenSide(line,hypothetical);return !!side&&side!==conditionScopeOf(id)}
 /** Where the action lands, or undefined while no skill or item is chosen. */
 private chosenSide(line:any,conditions:any[]):GambitItemTarget|undefined{const action=line.action;const itemId=action?.params?.itemId??action?.itemId;const skillId=action?.params?.skillId??action?.skillId;return lineTargetSide(action?.id,conditions,{itemTarget:itemId?this.itemTarget(line):undefined,skillTarget:skillId?skillTargetOf(this.catalog.skills().find((s:any)=>s.id===skillId),action?.params?.target,conditions):undefined})}
 /** The side the action must stay on: that of a selector on a two-condition line. */
 private selectorSide(line:any):GambitItemTarget|undefined{const conditions=line?.conditions??[];const selector=conditions.length>1?conditions.find((row:any)=>isSelectorCondition(row.id)):undefined;return selector?conditionScopeOf(selector.id):undefined}
 /** Who this line may use the skill on, of those the skill asks about (Null Rune, Time Rune). */
 skillTargets(line:any,skill:any=this.lineSkill(line)):GambitItemTarget[]{const side=this.selectorSide(line);return (skill?.targets??[]).filter((target:GambitItemTarget)=>!side||target===side)}
 skillTarget(line:any):string{return skillTargetOf(this.lineSkill(line),line?.action?.params?.target,line?.conditions??[])??''}
 skillTargetLabel(target:string){return this.locale.t(({self:'On me',ally:'On an ally',foe:'On a foe'} as any)[target])}
 private lineSkill(line:any):any{if(line?.action?.id!=='use_skill')return undefined;const id=line.action.params?.skillId??line.action.skillId;return this.catalog.skills().find((s:any)=>s.id===id)}
 private skillAllowed(line:any,skill:any):boolean{const scopes=this.scopesOf(line).map(scope=>scope.toLowerCase());const side=this.selectorSide(line);if(skill.targets)return !!this.skillTargets(line,skill).length&&!koSkillError(line.conditions??[],skill);const conditions=line.conditions??[];const lands=lineTargetSide('use_skill',conditions,{skillTarget:skill.target});return skillFitsScopes(skill.target,scopes)&&!koSkillError(conditions,skill)&&(!side||lands===side)}
 /** An either-side skill on an Ally + Foe line: say that the first condition picks who it lands on. */
 firstConditionPicks(line:any):boolean{if(line?.action?.id!=='use_skill')return false;const scopes=this.scopesOf(line);const skill=this.lineSkill(line);return scopes.includes('Ally')&&scopes.includes('Foe')&&skill?.target==='any'&&!skill.targets}
 private scopesOf(line:any):string[]{return (line?.conditions??[]).map((row:any)=>this.conditionOptions().find((condition:any)=>condition.id===row.id)?.scope??'Self')}
 /** Colours the line as its arena card. */
 conditionScope(line:any){return gambitLineScope(line,this.conditionOptions(),this.catalog.skills())??'Self'}
 isKoCondition(line:any){return (line?.conditions??[]).some((condition:any)=>condition.id==='self_has_status'&&(condition.params?.status??condition.status)==='ko')}
 actionOptionsForLine(line:any){const options=this.actionOptions();if(this.isKoCondition(line))return options.filter(x=>x.id==='use_item');const side=this.selectorSide(line);return this.cannotAttack(line)||(side&&side!=='foe')?options.filter(x=>x.id!=='attack'):options}
 private cannotAttack(line:any){return (line?.conditions??[]).some((condition:any)=>condition.id==='self_cannot_attack')}
 /** Enum values of a condition param. KO takes no second condition, so a line with two does not offer it for Self. */
 specValues(spec:any,line:any,node:any):string[]{return node.id==='self_has_status'&&line.conditions.length>1?spec.values.filter((value:string)=>value!=='ko'):spec.values}
 addCondition(line:GambitLine){if(line.conditions.length>=2||this.isKoCondition(line))return;line.conditions=[...line.conditions,{id:'self_hp',params:{comparator:'gt',unit:'value',value:0}}];this.fitAction(line);this.pages.set([...this.pages()])}
 removeCondition(line:GambitLine,index:number){line.conditions=line.conditions.filter((_,i)=>i!==index);this.fitAction(line);this.pages.set([...this.pages()])}
 /** After the conditions change: an action they no longer allow is replaced. */
 private fitAction(line:any){const action=line.action;if(action?.id==='attack'){if(!this.actionOptionsForLine(line).some(x=>x.id==='attack'))line.action={id:'use_skill',params:{}};return}if(action?.id!=='use_skill')return this.fitItemAction(line);const skillId=action.params?.skillId??action.skillId;const skill=skillId?this.catalog.skills().find((s:any)=>s.id===skillId):undefined;if(skill&&!this.skillAllowed(line,skill))line.action={id:'use_skill',params:{}};else if(skill?.targets&&!this.skillTargets(line).includes(this.skillTarget(line) as GambitItemTarget))line.action.params={...line.action.params,target:this.skillTargets(line)[0]}}
 /** Use item targets this line's condition allows: Self → Self; Ally → Ally, Self; Foe → Foe, Self. */
 itemTargetsForLine(line:any):GambitItemTarget[]{if(this.isKoCondition(line))return ['self'];const conditions=line?.conditions??[];const side=this.selectorSide(line);const targets=[...new Set([lineScopeOf(conditions),...conditions.map((c:any)=>conditionScopeOf(c.id))].flatMap(itemTargetsForScope))];return side?targets.filter(target=>target===side):targets}
 /** Who this line uses its item on (lines saved before `target` keep the old rule). */
 itemTarget(line:any):GambitItemTarget{const raw=line?.action?.params?.target??line?.action?.target;if(GAMBIT_ITEM_TARGETS.includes(raw))return raw;const itemId=line?.action?.params?.itemId??line?.action?.itemId;return legacyItemTarget((line?.conditions??[]).map((c:any)=>String(c.id??'')),(this.catalog.item(itemId) as any)?.effect?.type)}
 actionKey(line:any){return line?.action?.id==='use_item'?'use_item:'+this.itemTarget(line):line?.action?.id}
 conditionKey(index:number){return index}
 actionChoiceKey(_index:number,choice:{key:string}){return choice.key}
 /** The action dropdown: attack/skill as in the catalogue, Use item split by target. */
 actionChoicesForLine(line:any){const label:Record<GambitItemTarget,string>={self:'Use item (Self)...',ally:'Use item (Ally)...',foe:'Use item (Foe)...'};const out:{key:string;label:string}[]=[];for(const a of this.actionOptionsForLine(line)){if(a.id==='use_item')for(const t of this.itemTargetsForLine(line))out.push({key:'use_item:'+t,label:this.locale.t(label[t])});else out.push({key:a.id,label:this.locale.t(a.label)});}return out} paramSpecs(node:any,kind:'condition'|'action',line?:any){if(kind==='action'&&this.isKoCondition(line)&&node?.id==='use_item'&&!this.itemOptionsForLine(line).length)return [];const options=kind==='condition'?this.conditionOptions():this.actionOptions();return (options.find(x=>x.id===node?.id)?.params??[]).filter((spec:any)=>spec.name!=='skillRank'&&(spec.name!=='stacks'||!!this.catalog.statusEffect(this.paramValue(node,'status'))?.stackable))} paramValue(node:any,name:string){return node?.params?.[name]??node?.[name]??''} setParam(node:any,name:string,value:any){const params:any={...(node.params??{}),[name]:value};if(value===undefined||(name==='status'&&!this.catalog.statusEffect(value)?.stackable))delete params.stacks;if(value===undefined){delete params[name];delete node[name]}if(params.stacks!==undefined){const max=this.maxStacks(params.status);if(Number(params.stacks)<1)delete params.stacks;else if(Number(params.stacks)>max)params.stacks=max}if(node.id==='self_surrounded'&&Number(params.value)>8)params.value=8;node.params=params;const line=this.lines().find((row:any)=>row.conditions?.includes(node));if(line&&this.isKoCondition(line)){line.action={id:'use_item',params:{itemId:'fairy_in_a_bottle',target:'self'}}}else if(line)this.fitAction(line);this.pages.set([...this.pages()])} changeCondition(line:GambitLine,index:number,id:string){line.conditions[index]={id,params:id==='foe_in_range'?{value:'0'}:id==='self_surrounded'?{value:2}:{}};this.fitAction(line);this.pages.set([...this.pages()])} changeAction(line:GambitLine,key:string){line.action=key.startsWith('use_item:')?{id:'use_item',params:{target:key.slice('use_item:'.length)}}:{id:key,params:{}};this.pages.set([...this.pages()])}
 /** After a condition change: keep Use item on a target the new condition allows, and drop an item that no longer fits. */
 fitItemAction(line:any){if(line?.action?.id!=='use_item')return;const targets=this.itemTargetsForLine(line);const target=targets.includes(this.itemTarget(line))?this.itemTarget(line):targets[0];const itemId=line.action.params?.itemId??line.action.itemId;line.action={id:'use_item',params:{target,...(itemId&&this.itemOptionsForLine({...line,action:{id:'use_item',params:{target}}}).some((i:any)=>i.id===itemId)?{itemId}:{})}}} showParamLabel(name:string){return name==='stacks'} paramLabel(name:string){return ({value:'Value',unit:'Unit',comparator:'Operator',status:'Status',element:'Element',stacks:'Min. stacks'} as any)[name]??name.replace(/([A-Z])/g,' $1').replace(/^./,x=>x.toUpperCase())} paramOptionLabel(value:string){const fixed=({lt:'<',gt:'>',percent:'%',value:'Absolute',ko:'KO'} as any)[value];return fixed?this.locale.t(fixed):this.catalog.statusEffect(value)?.name??this.locale.t(value)} itemOptions(){if(this.tournament)return this.catalog.items().filter(item=>this.tournamentItems.includes(item.id));/* Known items, and anything in the bag (an item can reach it without being recorded as known). */const known=new Set<string>([...((this.character.character() as any)?.knownItemIds??[]),...(this.inventory?.items?.()??[]).map((row:any)=>String(row.itemId))]);return this.catalog.items().filter(x=>known.has(x.id)&&x.type==='consumable'&&!x.id.startsWith('food_')&&(x as any).type!=='food')} itemOptionsForLine(line:any){const base=this.isKoCondition(line)?this.tournament?[]:this.catalog.items().filter(x=>x.id==='fairy_in_a_bottle'):this.itemOptions();const target=this.itemTarget(line);const conditions=line?.conditions??[];return base.filter((item:any)=>!itemTargetErrorFor(target,conditions,item))} itemDiscoveryKey(id:string){return 'gambit:item:'+id} skillDiscoveryKey(id:string){return 'gambit:skill:'+id} async selectDiscoveredOption(kind:'item'|'skill',id:string){await this.notifications.acknowledge(kind==='item'?this.itemDiscoveryKey(id):this.skillDiscoveryKey(id))} skillOptions(line?:any){return this.catalog.skills().filter(x=>x.kind==='active'&&this.learnedSkillRank(x)>0&&(!line||this.skillAllowed(line,x)))} skillUnavailable(line:any){if(line?.action?.id!=='use_skill')return false;const id=line.action.params?.skillId??line.action.skillId;if(!id)return false;const skill=this.catalog.skills().find((s:any)=>s.id===id);const learned=this.learnedSkillRank(skill),rank=line.action.params?.skillRank??line.action.skillRank;return !skill||learned<1||(rank!==undefined&&(!Number.isInteger(rank)||rank<1||rank>learned))} valueForInput(spec:any,value:any){return spec.type!=='number'?value:spec.optional&&(value===''||value===null)?undefined:Number(value??0)} inputMin(spec:any){return spec.min??null} maxStacks(status:any):number{const def:any=this.catalog.statusEffect(status);return def?.stackable?Number(def.maxStacks??1):1}
 inputMax(spec:any,node:any){if(spec.name==='stacks')return this.maxStacks(this.paramValue(node,'status'));return spec.name==='value'&&node?.params?.unit==='percent'?100:spec.max??null}

 lineWarning(line: any): string {
   return gambitLineWarning(line, {
     skills: this.catalog.skills(),
     items: this.catalog.items(),
     mastery: this.currentMastery().map(row => ({ weaponType: row.weaponType, skillRanks: (row.skillRanks ?? {}) as Record<string, number> })),
     equippedWeaponTypes: this.tournament
       ? this.tournamentWeapons
       : this.inventory.equipment().map(row => this.catalog.item(row.itemId)?.weaponType).filter((w): w is any => !!w),
     granted: this.grantedSkills(),
     tournament: this.tournament ? { items: this.tournamentItems } : undefined,
     level: this.tournament ? undefined : (this.character.character() as any)?.level,
     t: (en) => this.locale.t(en)
   });
 }
 private currentMastery(){return this.tournament?this.tournamentMastery.map(row=>({weaponType:row.category,skillRanks:row.ranks})):this.mastery()}
 learnedSkillRank(skill:any){return Math.max(this.grantedSkills().find(row=>row.id===skill?.id)?.level??0,Number(this.currentMastery().find(row=>row.weaponType===skill?.category)?.skillRanks?.[skill?.id]??0))}
 /** What the worn essences give: of the tournament setup's gear, or of the character's. */
 private grantedSkills():GrantedSkill[]{return this.tournament?this.tournamentGranted:this.character.character()?.grantedSkills??[]}
 skillChoices(line:any){return this.skillOptions(line).flatMap((skill:any)=>Array.from({length:this.learnedSkillRank(skill)},(_,i)=>({key:skill.id+':'+(i+1),skillId:skill.id,label:this.skillRankLabel(skill,i+1)})))}
 skillChoiceValue(line:any){const id=String(this.paramValue(line.action,'skillId'));if(!id)return '';const skill=this.catalog.skills().find((s:any)=>s.id===id);return id+':'+(line.action.params?.skillRank??line.action.skillRank??this.learnedSkillRank(skill))}
 skillChoiceKey(_index:number,choice:{key:string}){return choice.key}
 skillChoicesForLine(line:any){const choices=this.skillChoices(line);return this.skillChoiceMissing(line)?[...choices,{key:this.skillChoiceValue(line),skillId:String(this.paramValue(line.action,'skillId')),label:this.savedSkillChoiceLabel(line),unavailable:true}]:choices}
 skillChoiceMissing(line:any){const value=this.skillChoiceValue(line);return !!value&&!this.skillChoices(line).some((choice:any)=>choice.key===value)}
 savedSkillChoiceLabel(line:any){const id=String(this.paramValue(line.action,'skillId'));const skill=this.catalog.skills().find((s:any)=>s.id===id);const rank=line.action.params?.skillRank??line.action.skillRank;return this.skillRankLabel(skill??{name:id},rank,true)}
 /** A skill whose ranks are not levels of one thing (Elemental Infusion) names each of them. */
 private skillRankLabel(skill:any,rank?:number,unavailable=false){const element=ELEMENT_NAMES[skill.effect?.elementByRank?.[Number(rank)-1]];const text=rank===undefined?'{skill}':element?'{skill}: {element}':'{skill} lv {rank}';return this.locale.t(unavailable?text+' (unavailable)':text).replace('{skill}',skill.name).replace('{element}',element?this.locale.t(element):'').replace('{rank}',String(rank))}
 selectSkillChoice(line:any,value:string){if(!value){line.action={id:'use_skill',params:{}};}else {const split=value.lastIndexOf(':');const skillId=value.slice(0,split),skillRank=Number(value.slice(split+1));if(!this.skillChoices(line).some((choice:any)=>choice.key===value))return;const skill=this.catalog.skills().find((s:any)=>s.id===skillId) as any;if(skill?.targets){const asked=this.lineSkill(line)?.id===skillId?line.action.params?.target:undefined,allowed=this.skillTargets(line,skill),target=skillTargetOf(skill,asked,line.conditions??[]) as GambitItemTarget;line.action={id:'use_skill',params:{skillId,skillRank,target:allowed.includes(target)?target:allowed[0]}};}else line.action={id:'use_skill',params:{skillId,skillRank}};void this.selectDiscoveredOption('skill',skillId);}this.pages.set([...this.pages()])}
 normalizeLegacyLines(){for(const p of this.pages()){for(const line of p.lines){line.conditions=(line.conditions?.length?line.conditions.slice(0,2):[{id:'always'}]) as any;if(line.conditions[0]?.id==='always'){line.conditions[0]={id:'self_hp',params:{comparator:'gt',unit:'value',value:0}};}if(line.conditions[0]?.id==='upon_death'){line.conditions[0]={id:'self_has_status',params:{status:'ko'}};line.action={id:'use_item',params:{itemId:'fairy_in_a_bottle',target:'self'}};}delete (line as any).combinator;line.conditions=normalizeLegacyGambitLines([line])[0].conditions;for(const condition of line.conditions){if(condition.id==='foe_element_is'){condition.id='foe_element_weak';condition.params={element:condition.params?.['element']??condition['element']};delete condition['element']}}if(this.isKoCondition(line)){line.action={id:'use_item',params:{itemId:'fairy_in_a_bottle',target:'self'}}}else if(['wait','defend'].includes(line.action?.id)){line.action={id:'attack',params:{}}}for(const node of [line.action]){if(node?.params===undefined){const specs=this.paramSpecs(node,'action');const params:any={};for(const spec of specs)if(node[spec.name]!==undefined)params[spec.name]=node[spec.name];if(Object.keys(params).length){node.params=params;for(const spec of specs)delete node[spec.name]}}}if(line.action?.id==='use_item'){const target=this.itemTarget(line);line.action.params={...(line.action.params??{}),target};delete (line.action as any).target}}}this.pages.set([...this.pages()])}
 async save(){const p=this.page();if(!p||!this.pageUnsubmitted(p.id)||this.saving())return;this.normalizeLegacyLines();const payload={title:p.title,lines:JSON.parse(JSON.stringify(p.lines)) as GambitLine[]};const savedState=JSON.stringify(payload);this.saving.set(true);this.error.set(null);this.validation.set([]);try{if(this.tournament){const saved=await this.api.put<any>('/gambits/tournament',payload).toPromise();this.savedStates.update(states=>({...states,[p.id]:savedState}));await this.adoptLineIds(p,saved);this.tournamentSaved.emit();return;}const response=await this.actions.run('gambit_update',{pageId:p.id,draft:payload},id=>{this.ownSaveRequests.add(id);return this.api.put<CombatIntentResponse>('/gambits/'+p.id,{...payload,clientRequestId:id}).toPromise();});const status=combatIntentStatus(response);if(status==='pending'&&response?.intent){this.pendingSaves.set(response.intent.id,{pageId:p.id,savedState});this.pendingSaveGeneration.update(value=>value+1);}else{this.savedStates.update(states=>({...states,[p.id]:savedState}));await this.adoptLineIds(p,response);}this.cards.invalidate();}catch(e:any){this.validation.set(e?.error?.fieldErrors??[]);if(!e?.combatActionUncertain)this.error.set(e?.error?.message?.map?.((row:string)=>row.replace(/^([^:]*: )?(.*)$/,(_,path,text)=>(path??'')+this.locale.t(text))).join('\n')??e?.error?.message??e?.message??'Gambit save rejected')}finally{this.saving.set(false)}}
 /**
  * After an applied save: the server gives new lines their ids. Take them (from the response, or by reading the
  * pages when it carries no lines, as in a party) so the next save sends the same ids. Only while the page still
  * is exactly what was saved; an edit made meanwhile keeps its lines, and they get ids with the next save.
  */
 private async adoptLineIds(page:GambitPage,response:any):Promise<void>{
   let saved:GambitLine[]|undefined=Array.isArray(response?.lines)?response.lines:undefined;
   if(!saved&&!this.tournament){try{saved=(await this.api.get<GambitPage[]>('/gambits').toPromise())?.find(row=>row.id===page.id)?.lines;}catch{return;}}
   if(!saved||this.pageDirty(page.id)||saved.length!==page.lines.length)return;
   if(!page.lines.some((line,i)=>line.id!==saved![i]?.id))return;
   page.lines=page.lines.map((line,i)=>saved![i]?.id?{...line,id:saved![i].id}:line);
   this.savedStates.update(states=>({...states,[page.id]:this.pageState(page)}));
   this.pages.set([...this.pages()]);
 }
 async activate(){const p=this.page();if(!p||this.actions.busy('gambit_activate',{pageId:p.id}))return;this.error.set(null);try{const response=await this.actions.run('gambit_activate',{pageId:p.id},id=>this.api.put<CombatIntentResponse>('/gambits/'+p.id+'/activate',{clientRequestId:id}).toPromise());if(combatIntentStatus(response)==='applied')this.character.applyPatch(response?.character??{activeGambitPageId:p.id});}catch(e:any){if(!e?.combatActionUncertain)this.error.set(e?.error?.message??e?.message??'Page activation rejected')}}
 conditionLabel(id:string){return this.conditionOptions().find(x=>x.id===id)?.label??id} actionLabel(id:string){return this.actionOptions().find(x=>x.id===id)?.label??id}
}
