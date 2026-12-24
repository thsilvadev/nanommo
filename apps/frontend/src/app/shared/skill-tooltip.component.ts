import { CommonModule } from '@angular/common';
import { Component, Input, inject, signal } from '@angular/core';
import { skillGates } from '@nanommo/shared';
import { CatalogService } from '../core/catalog.service';
import { LocaleService } from '../core/locale.service';
import { skillTooltipModel } from '../core/skill-tooltip';

@Component({selector:'app-skill-tooltip',standalone:true,imports:[CommonModule],template:`
  <article class="skill-card" [class.skill-card-pending]="pending">
    <header><strong>{{skill.name}}</strong><small *ngIf="skill.maxRank">{{locale.t('Rank')}} {{rank}} / {{skill.maxRank}}</small></header>
    <p class="skill-card-meta">{{locale.t(skill.kind === 'passive' ? 'Passive' : 'Active')}}<ng-container *ngIf="skill.target"> · {{locale.t(targetLabel())}}</ng-container><ng-container *ngIf="skill.element"> · {{locale.t(elementLabel())}}</ng-container><ng-container *ngIf="skill.damageType"> · {{locale.t(skill.damageType === 'physical' ? 'Physical damage' : 'Magic damage')}}</ng-container></p>
    <p class="skill-card-description">{{model.description}}</p>
    <div class="skill-card-effects"><div *ngFor="let row of model.effects"><span>{{row.label}}</span><div class="skill-rank-values"><ng-container *ngFor="let value of displayValues(row.values);let i=index"><em *ngIf="i" aria-hidden="true"> / </em><b [class.skill-value-selected]="rank === i+1">{{format(value)}}{{row.unit}}</b></ng-container></div></div></div>
    <div class="skill-card-resources"><div class="skill-card-metrics"><div *ngFor="let row of model.metrics" class="skill-metric"><i class="skill-metric-icon" [class]="'skill-metric-icon metric-'+row.icon" aria-hidden="true"><svg *ngIf="row.icon !== 'mana'" viewBox="0 0 20 20"><path *ngIf="row.icon === 'cooldown'" d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16 M10 5v5l3 2"/><path *ngIf="row.icon === 'cast'" d="M5 2h10 M5 18h10 M6 2c0 5 8 11 8 16 M14 2c0 5-8 11-8 16"/><path *ngIf="row.icon === 'range'" d="M3 17A14 14 0 0 1 17 3 M3 12a9 9 0 0 1 9-9 M3 7a4 4 0 0 1 4-4"/></svg></i><span>{{row.label}}</span><div class="skill-rank-values"><ng-container *ngFor="let value of displayValues(row.values);let i=index"><em *ngIf="i" aria-hidden="true"> / </em><b [class.skill-value-selected]="displayValues(row.values).length>1 && rank === i+1">{{format(value)}}{{row.unit}}</b></ng-container></div></div></div>@if (skill.id && !iconFailed()) {<img class="skill-card-icon" [src]="iconUrl()" alt="" aria-hidden="true" width="72" height="72" (error)="iconFailed.set(true)">}</div>
    <p *ngIf="model.note" class="skill-card-note">{{model.note}}</p>
    <footer *ngIf="gates().length"><div *ngFor="let gate of gates()">{{locale.t('Requires')}} {{gateNames[gate.skillId] || gate.skillId}} · {{locale.t('Rank')}} {{gate.rank}}</div></footer>
  </article>`})
export class SkillTooltipComponent {
  readonly locale=inject(LocaleService);
  private readonly catalog=inject(CatalogService);
  /** Reset the failed-icon flag whenever the tooltip is reused for another skill. */
  @Input() set skill(value:any){this._skill=value??{};this.iconFailed.set(false);}
  get skill():any{return this._skill;}
  private _skill:any={};
  readonly iconFailed=signal(false);
  @Input() rank=0; @Input() pending=false; /** Names of the skills it asks for, by id. */ @Input() gateNames:Record<string,string>={};
  gates(){return skillGates(this.skill);}
  iconUrl(){return '/assets/ui/skill-icons/'+this.skill.id+'.svg';}
  get model(){const ground=this.skill.effect?.groundStatus;return skillTooltipModel(this.skill,this.locale.locale()==='pt-BR',ground?this.catalog.statusEffect(ground):undefined);}
  displayValues(values:(number|string)[]){return values.every(v=>v===values[0])?values.slice(0,1):values;}
  format(value:number|string){return typeof value==='number'?Number(value.toFixed(2)):value;}
  targetLabel(){return ({self:'Self',ally:'Ally',foe:'Foe',party:'Your party',any:'Self, ally or foe'} as any)[this.skill.target]??this.skill.target;}
  elementLabel(){const value=String(this.skill.element);return value.charAt(0).toUpperCase()+value.slice(1);}
}
