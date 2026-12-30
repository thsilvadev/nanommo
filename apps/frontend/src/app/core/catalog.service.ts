import { unmetEquipmentRequirement, ELEMENTS, essenceCapacity, essenceIds, elementalResistances, isNpcInSeason, itemAffinity, normalizeElement, weaponElement, refinementDirectStatGain, refinementLevel } from '@nanommo/shared';

import { ELEMENT_NAMES } from './element-names';
import { itemLines, type ItemLine, type Wearer } from './item-tooltip-lines';
import { essenceEffect } from './essence-text';
/** Essences and the refinement gems have a looping picture (`<id>_alpha.png`) in the frameless set. */
const isAnimatedItem=(item:any):boolean=>item?.type==='essence'||(item?.usableFor??[]).includes('equipment_refinement');

import { Injectable, Signal, WritableSignal, computed, signal } from '@angular/core';
import { GambitCatalog, ItemDefinition, MonsterDefinition, WeaponCurve } from './game.models';
import { LocaleService } from './locale.service';
/** In the monsters' drops: the server only turns it into an item when it falls. */
export const RANDOM_CONSUMABLE = 'item_consumable_random_map_tier';

@Injectable({providedIn:'root'})
export class CatalogService {
 constructor(private readonly locale: LocaleService){locale.bindNames?.(english=>this.localName(english));}
 /** English name -> name in the player's language, for the sentences the server writes. */
 private readonly rawRows:Signal<any[]>[]=[];
 private readonly names=computed(()=>{const names=new Map<string,string>(),locale=this.locale.locale();for(const rows of this.rawRows)for(const row of rows()){const own=row.locales?.[locale]?.name;if(own&&row.name&&!names.has(row.name))names.set(row.name,own);}return names;});
 /** `english` as this player reads it: an item, monster, map, skill or status, or foes in a row ("Slime ×2, Toxic Bee 3"). */
 localName(english:string):string{return this.names().get(english)??english.split(', ').map(one=>{const [,own,number]=/^(.*?)( [×#]?\d+)?$/.exec(one)!;return (this.names().get(own)??own)+(number??'');}).join(', ');}
 /** Catalogue rows in the player's language: every screen reads `name`, `description`… as they come, without asking which language it is. */
 private translated<T extends object>():WritableSignal<T[]>{
  const rows=signal<T[]>([]);this.rawRows.push(rows);
  const view=computed(()=>{const locale=this.locale.locale();return rows().map((row:any)=>({...row,...(locale==='pt-BR'&&row.descriptionPt?{description:row.descriptionPt}:{}),...row.locales?.[locale]}) as T);});
  return Object.assign(view,{set:(value:T[])=>rows.set(value),update:(change:(value:T[])=>T[])=>rows.update(change),asReadonly:()=>view}) as unknown as WritableSignal<T[]>;
 }
 readonly items=this.translated<ItemDefinition>();readonly equippedEquipment=signal<any[]>([]);readonly monsters=this.translated<MonsterDefinition>();readonly maps=this.translated<any>();readonly gambits=signal<GambitCatalog>({meta:{},conditions:[],actions:[]});readonly weaponCurve=signal<WeaponCurve[]>([]);readonly skills=this.translated<any>();readonly statusEffects=this.translated<any>();readonly npcCatalog=signal<any[]>([]);readonly npcVendor=signal<any|null>(null);private loadPromise:Promise<void>|null=null;
 private readonly npcPriceRecipes = signal<any[]>([]);
 // Item illustrations (cidades vivas §11): id -> file, from a manifest fetched once on first use.
 // A missing or broken manifest means no illustrations; tooltips then show the item icon.
 static readonly ILLUSTRATIONS_BASE='/assets/ui/items/illustrations/';
 private readonly illustrationFiles=signal<Record<string,string>>({});
 private illustrationsPromise:Promise<void>|null=null;
 loadItemIllustrations():Promise<void>{
  if(!this.illustrationsPromise)this.illustrationsPromise=fetch(CatalogService.ILLUSTRATIONS_BASE+'manifest.json')
   .then(r=>r.ok?r.json():null)
   .then((m:any)=>{const items=m&&typeof m.items==='object'&&m.items?m.items:{};this.illustrationFiles.set(Object.fromEntries(Object.entries(items).filter(([,f])=>typeof f==='string'&&/^[\w.-]+$/.test(f as string))) as Record<string,string>);})
   .catch(()=>this.illustrationFiles.set({}));
  return this.illustrationsPromise;
 }
 itemIllustration(id:string):string|null{void this.loadItemIllustrations();const file=this.illustrationFiles()[id];return file?CatalogService.ILLUSTRATIONS_BASE+file:null;}
 readonly npcPriceData = {
   getItemById: (id: string) => this.item(id),
   getNpcCatalog: () => ({ npcs: this.npcCatalog() }),
   getNpcVendor: () => this.npcVendor(),
   getCookingRecipes: () => this.npcPriceRecipes()[0],
   getAlchemyRecipes: () => this.npcPriceRecipes()[1],
   getBlacksmithRecipes: () => this.npcPriceRecipes()[2],
 };
 async load():Promise<void>{if(this.loadPromise)return this.loadPromise;const pending=(async()=>{const get=async<T>(p:string)=>fetch('/data/'+p).then(r=>{if(!r.ok)throw new Error('Unable to load catalogue '+p);return r.json() as Promise<T>});const [i,m,mp,g,w,s,se,npcs,vendor,...recipes]=await Promise.all([get<any>('items.json'),get<any>('monsters.json'),get<any>('maps.json'),get<GambitCatalog>('gambit_catalog.json'),get<WeaponCurve[]>('weapon_xp_curve.json'),get<any>('skill_trees.json'),get<any>('status_effects.json'),get<any>('npc_catalog.json'),get<any>('npc_vendor.json'),get<any>('cooking_recipes.json'),get<any>('alchemy_recipes.json'),get<any>('blacksmith_recipes.json')]);this.npcPriceRecipes.set(recipes);this.items.set([...(i.consumables??[]),...(i.equipment??[]),...(i.monsterParts??[]),...(i.materials??[]),...(i.essences??[])]);this.monsters.set(m.monsters??[]);this.maps.set(mp.maps??[]);this.gambits.set(g);this.weaponCurve.set(w);this.skills.set([...Object.values(s.trees??{}).flat(),...(s.monsterSkills??[]).map((skill:any)=>({...skill,category:'monster'})),...(s.essenceSkills??[]).map((skill:any)=>({...skill,category:'essence'}))]);this.statusEffects.set(se.statusEffects??[]);this.npcCatalog.set(npcs.npcs??[]);this.npcVendor.set(vendor??null);})();this.loadPromise=pending.catch(error=>{this.loadPromise=null;throw error});return this.loadPromise;}
 setEquippedEquipment(rows:any[]){this.equippedEquipment.set(rows??[]);}
 /** The player's own character, for marking the requirements it does not meet yet. */
 private wearer:()=>{level:number;str:number}|null|undefined=()=>null;
 bindWearer(read:()=>{level:number;str:number}|null|undefined){this.wearer=read;}
 statusEffect(id:string){return this.statusEffects().find(x=>x.id===id);}
 item(id:string){return this.items().find(x=>x.id===id);}
 itemTierClass(id:string){const item:any=this.item(id);const tier=Number(item?.tier??0);return item?.type==='equipment' && Number.isInteger(tier) && tier>=2 && tier<=5?'tier-'+tier:'';}
 itemTitleClass(id:string,instanceData?:any){
  const item:any=this.item(id);if(item?.type!=='equipment')return '';
  const tier=Number(item.tier??1);const level=refinementLevel(instanceData);
  return ['equipment-title',Number.isInteger(tier)&&tier>=1&&tier<=5?'tier-'+tier:'',level>=10?'refinement-'+level:''].filter(Boolean).join(' ');
 }
 itemName(id:string,instanceData?:any){if(id===RANDOM_CONSUMABLE)return this.locale.t('Random consumable');const item:any=this.item(id);if(!item)return id;const name=this.locale.localized(item,'name',item.name)||id;const level=Math.max(0,Math.min(12,Math.floor(Number(instanceData?.refinementLevel??0))));return level?name+' +'+level:name;}
 itemTypeLabel(idOrType:string){
  const item:any=this.item(idOrType);const type=String(item?.type??idOrType??'');
  const labels:Record<string,string>={equipment:'Equipment',monster_part:'Monster Part',material:'Material',essence:'Essence',consumable:'Consumable',food:'Consumable'};
  return this.locale.t(labels[type]??'Item');
 }
 craftItemName(id:string,instanceData?:any){return this.item(id)?this.itemName(id,instanceData):this.locale.t('Item');}
 /**
  * Tooltip lines are read from templates on every change detection. Building them
  * fresh each time returned new arrays of new objects, so every *ngFor over them
  * destroyed and recreated its DOM (hundreds of nodes per pass in the inventory).
  * They are memoized per (item, instance, slot) and dropped whenever a catalogue,
  * the equipped gear or the locale changes. The arrays are frozen: callers only read.
  */
 private tooltipMemo=new Map<string,readonly any[]>();
 private tooltipMemoDeps:unknown[]=[];
 private memoTooltip(kind:string,itemId:string,instanceData:any,equippedSlot:string|undefined,build:()=>any[]):any[]{
  const deps=[this.items(),this.equippedEquipment(),this.monsters(),this.maps(),this.skills(),this.statusEffects(),this.weaponCurve(),this.npcVendor(),this.npcPriceRecipes(),this.locale.locale(),this.wearer()?.level,this.wearer()?.str];
  if(deps.length!==this.tooltipMemoDeps.length||deps.some((d,i)=>d!==this.tooltipMemoDeps[i])){this.tooltipMemo.clear();this.tooltipMemoDeps=deps;}
  let instanceKey='';
  if(instanceData!=null){try{instanceKey=JSON.stringify(instanceData);}catch{return build();}}
  const key=kind+'|'+itemId+'|'+(equippedSlot??'')+'|'+instanceKey;
  let lines=this.tooltipMemo.get(key);
  if(!lines){
   if(this.tooltipMemo.size>=2000)this.tooltipMemo.clear();
   lines=Object.freeze(build());
   this.tooltipMemo.set(key,lines);
  }
  return lines as any[];
 }
 itemTooltipLines(itemId:string,instanceData?:any,equippedSlot?:string,ownWorn=false):any[]{return this.memoTooltip(ownWorn?'own':'item',itemId,instanceData,equippedSlot,()=>this.computeItemTooltipLines(itemId,instanceData,equippedSlot,ownWorn));}
 craftItemTooltipLines(id:string,instanceData?:any,wearer?:{level:number;str:number}|null):any[]{return this.memoTooltip('craft',id,instanceData,wearer?wearer.level+':'+wearer.str:undefined,()=>this.computeCraftItemTooltipLines(id,instanceData,wearer??undefined));}
 private linesOf(item:any,context:{stats?:ItemLine[];wearer?:Wearer;crafting?:boolean}):ItemLine[]{
  return itemLines(item,{...context,portuguese:this.locale.locale()==='pt-BR',note:item?.showDescription?this.locale.localized(item,'description',item.description):'',skill:this.skillById,professions:this.professionsUsing(item?.id),statusName:status=>this.locale.localized(this.statusEffect(status),'name')});
 }
 private professionsUsing(id:string):string[]{
  return ['cooking','alchemy','blacksmithing'].filter((_,index)=>(this.npcPriceRecipes()[index]?.recipes??[]).some((recipe:any)=>(recipe.ingredients??[]).some((row:any)=>row.itemId===id)));
 }
 private computeCraftItemTooltipLines(id:string,instanceData?:any,wearer?:Wearer){
  const item:any=this.item(id);return this.linesOf(item,{wearer,crafting:!instanceData,stats:[...this.equipmentStatLines(id,instanceData),...this.handNotes(item)]});
 }
 private handNotes(item:any):ItemLine[]{
  const note=(text:string)=>({label:'',value:this.locale.t(text),note:true,warning:true});
  return [...(item?.weaponType==='bow'?[note('Bows reduce precision by a half')]:[]),
   ...(item?.slot==='mainHand'&&item.secondaryHand===true?[note('Can also be equipped in the off hand, where its weapon ATK is halved')]:[])];
 }
 private computeItemTooltipLines(itemId:string,instanceData?:any,equippedSlot?:string,ownWorn=false){
  const d:any=this.item(itemId);if(!d)return [];
  // Requirements are checked to put gear on, so a worn piece is never marked.
  const wearer=this.wearer()??undefined;
  const stats=[...this.equipmentStatLines(itemId,instanceData,equippedSlot),...this.handNotes(d)];
  if(d.type==='equipment'&&!equippedSlot)stats.push(...this.equipmentComparisonLines(itemId,instanceData));
  // The player's own worn gear stays on, but once taken off it only goes back when its requirements are met.
  if(ownWorn&&equippedSlot&&wearer&&unmetEquipmentRequirement(d,wearer))stats.push({label:'',value:this.locale.t('If you take this off, you can\'t wear it again yet.'),warning:true,note:true});
  return this.linesOf(d,{stats,wearer:equippedSlot?undefined:wearer});
 }
 private skillById=(id:string):any=>this.skills().find((skill:any)=>skill.id===id);
 essenceEffect(id:string):string{return essenceEffect((this.item(id) as any)?.essence,this.skillById,this.locale.locale()==='pt-BR');}
 /** One line for each essence of a piece, and one for each socket still free. A piece that takes none says nothing. */
 private socketLines(item:any,instanceData:any):ItemLine[]{
  const held=essenceIds(instanceData);
  return [...held.filter(id=>this.item(id)).map(id=>{const essenceName=this.itemName(id);return {label:this.locale.t('Essence'),value:essenceName.replace(/ Essence$|^Essência d[ao] /,'')+' · '+this.essenceEffect(id),essenceId:id,essenceName};}),
   ...Array.from({length:Math.max(0,essenceCapacity(item)-held.length)},()=>({label:'',value:this.locale.t('Empty socket'),freeSocket:true}))];
 }
 elementName(element:unknown){return this.locale.t(ELEMENT_NAMES[normalizeElement(element)])}
 elementResistanceLabel(element:string){return this.locale.t(`${ELEMENT_NAMES[element]} Resistance`)}
 private equipmentComparisonLines(itemId:string,instanceData?:any){
  const item:any=this.item(itemId);if(item?.type!=='equipment')return [];
  const rows=this.equippedEquipment();
  const candidateSlot=String(item.slot??'');
  const comparisonSlot=candidateSlot==='accessory'
    ? (rows.some(row=>row.slot==='accessoryLeft')?'accessoryLeft':rows.some(row=>row.slot==='accessoryRight')?'accessoryRight':'')
    : candidateSlot;
  if(!comparisonSlot)return [];
  const equipped=rows.find(row=>row.slot===comparisonSlot);
  if(!equipped)return [];
  const current:any=this.item(equipped.itemId);if(current?.type!=='equipment')return [];
  const values=(definition:any,data:any,slot:string)=>{
   const result:Record<string,number>={};
   const fixed=definition.fixedStats??{};
   const refine=Math.max(0,Math.min(12,Math.floor(Number(data?.refinementLevel??0))));
   const add=(key:string,value:number)=>{if(Number.isFinite(value)&&value!==0)result[key]=(result[key]??0)+value;};
   const refinedFixed:Record<string,number>={};
   for(const key of ['atk','matk','def','mdef']){
    const base=fixed[key];
    // Match effectiveItemDefinition(): a refinement bonus exists only when the
    // catalogue item actually owns a non-zero base value for that direct stat.
    if(base===undefined||base===null||!Number.isFinite(Number(base))||Number(base)===0)continue;
    const refinementGain=refinementDirectStatGain(definition,key);
    refinedFixed[key]=Number(base)+refinementGain*refine;
   }
   for(const key of ['def','mdef','maxHp','maxSp','moveSpeed'])add(key,Number(refinedFixed[key]??fixed[key]??0));
   if(definition.slot==='shoes')for(const [element,value] of Object.entries(elementalResistances(itemAffinity(definition))))add('resistance:'+element,value);
   if(slot==='mainHand'||slot==='offHand'){
    let attack=Number(refinedFixed['atk']??0);
    if(slot==='offHand')attack=Math.floor(attack/2);
    add('atk',attack);
   }
   if(slot==='mainHand')add('matk',Number(refinedFixed['matk']??0));
   for(const [key,value] of Object.entries(fixed.statBonus??{})){
    const normalized=String(key).toUpperCase()==='SOR'?'LUK':String(key).toUpperCase();
    add(normalized,Number(value));
   }
   const attr=String(data?.rolledAttribute??'').toUpperCase();
   const attrKey=attr==='SOR'?'LUK':attr;
   add(attrKey,Number(data?.rolledValue??0));
   const stat=String(data?.rolledStat??'');
   const statValue=Number(data?.rolledStatValue??0);
   const statKey:Record<string,string>={hp:'maxHp',sp:'maxSp',defense:'def',criticalPercent:'criticalChance',atkSpeed:'attackSpeed',castTimeReduction:'castTimeReduction',accuracy:'accuracy',evasion:'evasion',atk:'atk',matk:'matk'};
   if(stat&&statValue){
    const key=statKey[stat]??stat;
    let value=statValue;
    if(key==='atk'&&slot==='offHand'&&definition.weaponType&&!['shield','rune'].includes(String(definition.weaponType)))value=Math.floor(value/2);
    if(key!=='matk'||slot==='mainHand')add(key,value);
   }
   for(const id of new Set(essenceIds(data)))for(const [key,value] of Object.entries((this.item(id) as any)?.essence?.stats??{}))add(key,Number(value));
   return result;
  };
  const candidate=values(item,instanceData,comparisonSlot);const previous=values(current,equipped.instanceData,comparisonSlot);
  const labels:Record<string,string>={atk:'Attack',matk:'Magic ATK',def:'Defense',mdef:'MDEF',maxHp:'Max HP',maxSp:'Max SP',moveSpeed:'Move Speed',STR:'STR',AGI:'AGI',DEX:'DEX',VIT:'VIT',INT:'INT',LUK:'LUK',accuracy:'Accuracy',evasion:'Evasion',criticalChance:'Critical Chance',attackSpeed:'Attack Speed',castTimeReduction:'Cast Time Reduction'};
  const keys=[...new Set([...Object.keys(candidate),...Object.keys(previous)])];
  const changes=keys.map(key=>({key,delta:(candidate[key]??0)-(previous[key]??0)})).filter(row=>row.delta!==0);
  if(!changes.length)return [];
  return [{label:'',value:this.locale.t('Compared with what you wear'),comparisonHeader:true},...changes.map(({key,delta})=>({label:key.startsWith('resistance:')?this.elementResistanceLabel(key.slice(11)):this.locale.t(labels[key]??key),value:`${delta>0?'+':''}${delta}${key.startsWith('resistance:')?' pp':key==='criticalChance'?'%':''}`,comparison:true,comparisonPositive:delta>0,comparisonNegative:delta<0}))];
 }

 equipmentStatLines(itemId:string,instanceData?:any,equippedSlot?:string){
  const item:any=this.item(itemId);if(item?.type!=='equipment')return [];
  const lines:any[]=[];const fixed=item.fixedStats??{};const refine=refinementLevel(instanceData);
  const signed=(value:number,suffix='')=>`${value<0?'':'+'}${value}${suffix}`;
  const breakdown=(base:number,bonus:number,suffix='')=>signed(base,suffix)+(bonus?` (${signed(bonus,suffix)})`:'');
  // Stored rolls already contain refinement. Only a persisted base can split them reliably.
  const rollBreakdown=(total:number,savedBase:unknown,suffix='')=>{
   const base=savedBase!==undefined&&savedBase!==null&&Number.isFinite(Number(savedBase))?Number(savedBase):total;
   return breakdown(base,total-base,suffix);
  };
  const labels:Record<string,string>={atk:'Attack',matk:'Magic ATK',def:'Defense',mdef:'MDEF',maxHp:'Max HP',maxSp:'Max SP',moveSpeed:'Move Speed'};
  for(const key of ['atk','matk','def','mdef','maxHp','maxSp','moveSpeed']){
   const base=fixed[key];if(base===undefined||base===null||!Number(base))continue;
   const bonus=['atk','matk','def','mdef'].includes(key)?refinementDirectStatGain(item,key)*refine:0;
   if(key==='atk'&&equippedSlot==='offHand'&&item.weaponType&&!['shield','rune'].includes(String(item.weaponType))){
    const effectiveBase=Math.floor(Number(base)/2);const effectiveTotal=Math.floor((Number(base)+bonus)/2);
    lines.push({label:this.locale.t(labels[key]),originalValue:breakdown(Number(base),bonus),value:breakdown(effectiveBase,effectiveTotal-effectiveBase)});
   }
   else lines.push({label:this.locale.t(labels[key]),value:breakdown(Number(base),bonus)});
  }
  for(const [key,value] of Object.entries(fixed.statBonus??{})){const n=Number(value);if(n)lines.push({label:this.locale.t(key.toLowerCase()),value:`+${n}`});}
  const rolledAttribute=String(instanceData?.rolledAttribute??'');const rolledValue=Number(instanceData?.rolledValue??0);
  if(rolledAttribute&&rolledValue)lines.push({label:this.locale.t(rolledAttribute.toLowerCase()),value:rollBreakdown(rolledValue,instanceData?.refinementBaseRolledValue),rolledAttribute:true});
  const rolledStat=String(instanceData?.rolledStat??'');const rolledStatValue=Number(instanceData?.rolledStatValue??0);
  const statLabels:Record<string,string>={atk:'Attack',matk:'Magic ATK',castTimeReduction:'Cast Time Reduction',accuracy:'Accuracy',criticalPercent:'Critical Chance',atkSpeed:'Attack Speed',hp:'Max HP',sp:'Max SP',evasion:'Evasion',defense:'Defense'};
  if(rolledStat&&rolledStatValue)lines.push({label:this.locale.t(statLabels[rolledStat]??rolledStat),value:rollBreakdown(rolledStatValue,instanceData?.refinementBaseRolledStatValue,rolledStat==='criticalPercent'?'%':''),rolledStat:true});
  if(item.slot==='shoes'){
   const affinity=itemAffinity(item);
   if(affinity!=='neutral')lines.push({label:this.locale.t('Elemental Affinity'),value:this.elementName(affinity)});
   const resistances=elementalResistances(affinity);
   for(const element of ELEMENTS){const value=resistances[element];if(value)lines.push({label:this.elementResistanceLabel(element),value:`${value>0?'+':''}${value}%`});}
  }
  if(item.weaponType&&weaponElement(item,instanceData)!=='neutral')lines.push({label:this.locale.t('Attack Element'),value:this.elementName(weaponElement(item,instanceData))});
  lines.push(...this.socketLines(item,instanceData));
  return lines;
 }
 townNpcsForMap(mapId:string){
  const map=this.maps().find(row=>row.id===mapId);
  const catalogue=this.npcCatalog();
  const vendor=this.npcVendor();
  const ids:string[]=Array.isArray(map?.npcIds)?map.npcIds:(mapId==='map_town'?[String(vendor?.id??'william'),...catalogue.map(row=>String(row.id))]:[]);
  return ids.filter(id=>isNpcInSeason(catalogue,id,Date.now())).map(id=>{
   if(id===vendor?.id)return {id:vendor.id,name:this.locale.localized(vendor,'name',vendor.name),location:vendor.location,types:['vendor'],greeting:this.locale.localized(vendor,'greeting',vendor.greeting??vendor.vendor?.greeting)};
   const npc=catalogue.find(row=>row.id===id&&row.location==='town');
   return npc?{...npc,id:npc.id,name:this.locale.localized(npc,'name',npc.name),location:npc.location,types:Array.isArray(npc.types)?npc.types:[],greeting:this.locale.localized(npc,'greeting',npc.greeting??npc.vendor?.greeting),monologue:this.locale.localized(npc,'monologue',npc.monologue)}:null;
  }).filter((npc):npc is NonNullable<typeof npc>=>npc!==null);
 }
 /** Icon of an item. An essence shows its still picture until its loop, which is not on the loading screen, has downloaded. */
 itemIcon(id:string,framed=false){
  const item=this.item(id);
  if(framed||!isAnimatedItem(item)||item?.type==='essence'&&!this.essenceLoopReady(id))return this.iconPath(id,framed,'.svg');
  return this.iconPath(id,false,'_alpha.png');
 }
 /** Icon the loading screen downloads: as itemIcon(), but the still picture of an essence, and asks for no loop. */
 itemPreloadIcon(id:string){const item=this.item(id);return item?.type==='essence'?this.iconPath(id,false,'.svg'):this.itemIcon(id);}
 private iconPath(id:string,framed:boolean,ending:string){const type=this.item(id)?.type;const folder=type==='equipment'?'equipment':type==='monster_part'?'monster_parts':type==='material'?'materials':type==='essence'?'essences':'consumables';return `/assets/ui/items/${framed?'svg':'svg-noframe'}/${folder}/${id}${ending}`;}
 private readonly readyLoops=signal<Record<string,HTMLImageElement>>({});
 private readonly askedLoops=new Set<string>();
 /** Asks for the loop the first time the essence is shown; a loop that fails leaves the still picture. */
 private essenceLoopReady(id:string):boolean{
  if(!this.askedLoops.has(id)){this.askedLoops.add(id);this.loadLoop(this.iconPath(id,false,'_alpha.png')).then(image=>this.readyLoops.update(ready=>({...ready,[id]:image})),()=>undefined);}
  return id in this.readyLoops();
 }
 private async loadLoop(url:string):Promise<HTMLImageElement>{const image=new Image();image.src=url;await image.decode();return image;}
 mapList(){return this.maps()} monster(id:string){return this.monsters().find(x=>x.id===id);}
}
