import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GambitEditorComponent } from './gambit-editor.component';
import { ApiService } from '../../core/api.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { PartyStore } from '../../core/party.store';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';

describe('Gambit selected skill rank',()=>{
 async function setup(rank?:number){
  const line:any={priority:1,conditions:[{id:'self_hp',params:{}}],action:{id:'use_skill',params:{skillId:'heal',...(rank===undefined?{}:{skillRank:rank})}}};
  const mastery=[{weaponType:'rod',skillRanks:{heal:3}}];
  await TestBed.configureTestingModule({imports:[GambitEditorComponent],providers:[
   {provide:ApiService,useValue:{get:(url:string)=>of(url==='/gambits'?[{id:'page',title:'Page',lines:[line]}]:mastery)}},
   {provide:CharacterStore,useValue:{character:()=>({})}},{provide:InventoryStore,useValue:{load:async()=>{},equipment:()=>[]}},
   {provide:CatalogService,useValue:{load:async()=>{},gambits:()=>({conditions:[{id:'self_hp',scope:'Self',params:[]}],actions:[{id:'use_skill',params:[{name:'skillId',type:'skillRef'},{name:'skillRank',type:'number',optional:true}]}]}),items:()=>[],skills:()=>[{id:'heal',name:'Healing',category:'rod',kind:'active',target:'self'}]}},
   {provide:CombatActionsStore,useValue:{feedback:()=>[],serverActions:()=>[],page:()=>null,busy:()=>false}},{provide:PartyStore,useValue:{actions:()=>[]}},{provide:BrowserNotificationsService,useValue:{hasAcknowledged:()=>true,acknowledge:async()=>{}}}
  ]}).compileComponents();const f=TestBed.createComponent(GambitEditorComponent);await f.whenStable();f.detectChanges();await f.whenStable();f.detectChanges();return {f,line:f.componentInstance.lines()[0]};
 }
 it('offers only learned ranks and persists the chosen lower rank',async()=>{
  const {f,line}=await setup();const select:HTMLSelectElement=f.nativeElement.querySelector('.skill-rank-selector');
  expect(Array.from(select.options).map(o=>o.textContent?.trim())).toEqual(['Select skill...','Healing lv 1','Healing lv 2','Healing lv 3']);
  expect(select.selectedOptions[0].textContent?.trim()).toBe('Healing lv 3');expect(line.action.params?.['skillRank']).toBeUndefined();
  select.value=Array.from(select.options).find(o=>o.textContent?.trim()==='Healing lv 1')!.value;select.dispatchEvent(new Event('change'));f.detectChanges();await f.whenStable();
  expect(line.action.params).toEqual({skillId:'heal',skillRank:1});expect(f.nativeElement.querySelector('.param-row input')).toBeNull();
 });
 it('retains and warns about ranks made unavailable by a reset',async()=>{
  const {f,line}=await setup(2);f.componentInstance.mastery.set([{weaponType:'rod',skillRanks:{}}]);f.detectChanges();await f.whenStable();f.detectChanges();
  expect(f.componentInstance.skillUnavailable(line)).toBeTrue();expect(f.nativeElement.querySelector('.gambit-warning')).not.toBeNull();
  expect(f.nativeElement.querySelector('.skill-rank-selector').selectedOptions[0]?.textContent).withContext(f.nativeElement.querySelector('.skill-rank-selector').outerHTML+' MODEL '+f.componentInstance.skillChoiceValue(line)).toContain('Healing lv 2');expect(line.action.params?.['skillRank']).toBe(2);
 });
});
