import { battleEventText, battleEventTone, battleSideName, visibleBattleEvent } from './battle-event-text';
import { CatalogService } from '../../core/catalog.service';
import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { BattleHistoryEntry, BattleLogDetail } from '../../core/game.models';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { servantLabel, servantName } from '../../shared/servants';

@Component({selector:'app-battle-logs',standalone:true,imports:[CommonModule],templateUrl:'./battle-logs.component.html',styleUrl:'./battle-logs.component.css'})
export class BattleLogsComponent {
  private readonly catalog=inject(CatalogService);
  eventTone=battleEventTone;
  private readonly api=inject(ApiService);
  private readonly character=inject(CharacterStore);
  readonly locale=inject(LocaleService);
  readonly battles=signal<BattleHistoryEntry[]>([]);
  readonly selected=signal<BattleLogDetail|null>(null);
  readonly loading=signal(true); readonly detailLoading=signal(false);
  readonly error=signal<string|null>(null); readonly detailError=signal<string|null>(null);

  constructor(){void this.load();}
  async load(){this.loading.set(true);this.error.set(null);try{this.battles.set(await this.api.get<BattleHistoryEntry[]>('/battles/history').toPromise()??[]);}catch{this.error.set('Unable to load battle logs.');}finally{this.loading.set(false);}}
  async openBattle(battle:BattleHistoryEntry){this.selected.set(null);this.detailError.set(null);this.detailLoading.set(true);try{this.selected.set(await this.api.get<BattleLogDetail>('/battles/'+battle.id).toPromise()??null);}catch{this.detailError.set('Unable to load this battle log.');}finally{this.detailLoading.set(false);}}
  close(){this.selected.set(null);this.detailError.set(null);}
  formatDate(value:string){return new Date(value).toLocaleString(this.locale.locale(), {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});}
  formatDuration(start:string,end:string){const seconds=Math.max(0,Math.round((Date.parse(end)-Date.parse(start))/1000));return seconds<60?seconds+'s':Math.floor(seconds/60)+'m '+seconds%60+'s';}
  /** A fight that ended with the monsters gone is neither a victory nor a defeat. */
  resultLabel(battle:BattleHistoryEntry){return battle.cancellationReason==='flee'?'FLED':battle.escaped&&battle.outcome==='win'?this.locale.t('GOT AWAY'):battle.outcome==='win'?'VICTORY':'DEFEAT';}
  /** The server writes the names in English. */
  localName(name:string){return this.catalog.localName(name);}
  enemies(battle:BattleHistoryEntry){return [battle.monsterName,battle.raidMonsterName].filter(Boolean).map(name=>this.localName(name!)).join(', ');}
  displayEvents(battle:BattleLogDetail){return (battle.log?.events??[]).filter(visibleBattleEvent);}
  eventText(event:any){
    const log:any=this.selected()?.log;
    const player=String(log?.header?.characterSnapshot?.characterName??this.character.character()?.name??'Character');
    const names={character:player,monster:this.localName(String(this.selected()?.monsterName??this.locale.t('Enemy'))),raid:this.selected()?.raidMonsterName&&this.localName(this.selected()!.raidMonsterName!)};
    // Party battles name every actor themselves (allies, numbered foes). A player may be called like a monster.
    const nameOf=(name:string|undefined,servantOf:string|undefined,side:string,id:string|undefined)=>name!==undefined?(servantOf!==undefined?servantName(this.localName(name),servantOf,this.locale):side==='monster'||side==='raid'?this.localName(name):name)
      :battleSideName(side,{...names,servant:servantLabel(log?.events,id,()=>player,this.catalog,this.locale)});
    const actor=nameOf(event.actorName,event.actorServantOf,event.actor,event.actorId), target=nameOf(event.targetName,event.targetServantOf,event.target,event.targetIds?.[0]);
    return battleEventText(event,actor,target,
      (id,kind)=>String(kind==='item'?this.catalog.itemName(id):kind==='status'?this.catalog.statusEffect(id)?.name??id.replace(/_/g,' '):this.catalog.skills().find((s:any)=>s.id===id)?.name??id.replace(/_/g,' ')),this.locale.locale(),event.actor==='character');
  }
}
