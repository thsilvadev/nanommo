import { CombatActionsStore } from '../../core/combat-actions.store';
import { ActionStateComponent } from '../../shared/action-state.component';
import { FormsModule } from '@angular/forms';
import { combatIntentStatus, CombatIntentResponse } from '../../core/combat-intent';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, signal, computed, OnInit, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { CharacterStore } from '../../core/game.store';
import { PartyStore } from '../../core/party.store';
import { GambitPage } from '../../core/game.models';
import { ArenaCameraSelectorComponent } from './arena/arena-camera-selector.component';
import { MapBoard } from './components';
import { IdleChatComponent } from './idle-chat.component';
import { TooltipPositionDirective } from './tooltip-position.directive';
import { LocaleService } from '../../core/locale.service';
/** The height of the chat over the canvas (`--chat-height`, idle-chat.component.css). */
const CHAT_HEIGHT=198;
/** Closed: its title and message field. */
const CHAT_CLOSED_HEIGHT=64;
const CHAT_OPEN_KEY='nanommo.chat.open';
const readChatOpen=()=>{try{return localStorage.getItem(CHAT_OPEN_KEY)!=='false';}catch{return true;}};
@Component({selector:'app-grind',standalone:true,imports:[CommonModule,ActionStateComponent,FormsModule,MapBoard,IdleChatComponent,TooltipPositionDirective,ArenaCameraSelectorComponent],templateUrl:'./grind.component.html',styleUrl:'./grind.component.css',styles:[`.nm-floating-tooltip.stance-tooltip{width:min(310px,calc(100vw - 20px));min-width:210px;max-width:calc(100vw - 20px);padding:12px 14px;background:linear-gradient(145deg,#21170f,#100b07);border-color:#a98750;box-shadow:0 8px 24px #000d,inset 0 0 0 1px #4b3521;display:flex;flex-direction:column;gap:7px}.nm-floating-tooltip.stance-tooltip strong{color:#f0d9ac;font:bold 18px/1.15 Georgia,serif;letter-spacing:.3px}.nm-floating-tooltip.stance-tooltip span{color:#d0bea0;font:13px/1.45 Arial,sans-serif}`]})
export class GrindComponent implements OnInit {
  /** How much of the canvas's bottom the chat covers: nothing on narrow screens, where it sits below. */
  readonly chatInset=computed(()=>this.narrow()?0:this.chatOpen()?CHAT_HEIGHT:CHAT_CLOSED_HEIGHT);
  readonly chatOpen=signal(readChatOpen());
  readonly board=viewChild(MapBoard);
  private readonly narrow=signal(false);
  setChatOpen(open:boolean){this.chatOpen.set(open);try{localStorage.setItem(CHAT_OPEN_KEY,String(open));}catch{/* storage blocked: kept until the page closes */}}
  constructor(){
    const narrow=window.matchMedia('(max-width: 899px)'),update=()=>this.narrow.set(narrow.matches);
    update();narrow.addEventListener('change',update);
    inject(DestroyRef).onDestroy(()=>narrow.removeEventListener('change',update));
  }
  readonly actions=inject(CombatActionsStore);
  readonly activating=computed(()=>this.actions.feedback().find(row=>row.kind==='gambit_activate')??null);
  readonly activatingName=computed(()=>this.gambits().find(page=>page.id===this.activating()?.target.pageId)?.title??'');
  readonly party=inject(PartyStore);
  readonly canControlStance=computed(()=>!this.party.party() || this.party.party()?.leaderCharacterId===this.character.character()?.id);
  readonly api=inject(ApiService);
  private readonly router=inject(Router);
  readonly locale=inject(LocaleService);
  readonly character=inject(CharacterStore);
  readonly gambits=signal<GambitPage[]>([]);
  readonly loading=signal(false);
  /** Of the Gambit select; the stances have their own, next to them. */
  readonly error=signal<string|null>(null);
  readonly stanceError=signal<string|null>(null);
  readonly huntMode=computed<'hunting'|'gathering'|null>(()=>{const stance=this.character.character()?.lastGrindStance;return stance==='hunting'||stance==='gathering'?stance:null;});
  
  /** The stance that shows as selected: none in town, and none on a trip, where only Traveling does (the choice is kept for the arrival). */
  readonly shownStance=computed(()=>{const c=this.character.character();return c?.status==='town'||c?.travelIntent?null:this.huntMode();});

  readonly activeGambitId=computed(()=>{
    const activeId=this.character.character()?.activeGambitPageId;
    const gambitList=this.gambits();
    if(!activeId||gambitList.length===0)return'';
    const found=gambitList.find(g=>g.id===activeId);
    return found?activeId:'';
  });

  ngOnInit(){
    // The mode is derived directly from the CharacterStore, never mirrored in local UI state.
    // PlayComponent owns the initial Character load; this component only reacts to store updates.
    void this.loadGambits();
  }

  async selectStance(stance:'hunting'|'gathering'){
    // On a trip even the kept stance is a choice: it ends the trip.
    if(this.loading()||!this.canControlStance()||!this.huntMode()||(this.huntMode()===stance&&!this.character.character()?.travelIntent))return;
    this.loading.set(true);this.stanceError.set(null);
    try{const response=await this.api.post<any>('/maps/stance',{stance}).toPromise();this.character.applyConfirmedStance(stance,response?.character);}
    catch(e:any){this.stanceError.set(e?.error?.message??'Unable to change stance');}
    finally{this.loading.set(false);}
  }

  async loadGambits(){
    try{
      const pages=await this.api.get<GambitPage[]>('/gambits').toPromise()??[];
      this.gambits.set(pages);
    }catch{
      this.error.set('Unable to load Gambits');
    }
  }

  /** The page in the selector, open for editing. */
  editGambit(){void this.router.navigate(['/play/gambits'],{queryParams:{page:this.activeGambitId()}});}

  async selectGambit(pageId:string,select?:HTMLSelectElement){
    const previous=this.character.character()?.activeGambitPageId;
    // Out of the select at once, or the window keys would keep typing in it.
    if(select){select.value=this.activeGambitId();select.blur();}
    if(!pageId||pageId===previous||this.actions.busy('gambit_activate',{pageId}))return;
    this.loading.set(true);
    this.error.set(null);
    try{
      const response=await this.actions.run('gambit_activate',{pageId},id=>this.api.put<CombatIntentResponse>('/gambits/'+pageId+'/activate',{clientRequestId:id}).toPromise());
      if(combatIntentStatus(response)==='applied')this.character.applyPatch(response?.character??{activeGambitPageId:pageId});

    }catch(e:any){
      if(!e?.combatActionUncertain)this.error.set(e?.error?.message??e?.message??'Unable to activate Gambit');
    }finally{
      this.loading.set(false);
      if(select)select.value=this.activeGambitId();
    }
  }
}
