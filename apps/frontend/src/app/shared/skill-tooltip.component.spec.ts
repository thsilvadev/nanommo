import { TestBed } from '@angular/core/testing';
import { SkillTooltipComponent } from './skill-tooltip.component';
import { LocaleService } from '../core/locale.service';

describe('Comparative skill tooltip',()=>{
  const skill={name:'Light of Heaven',kind:'active',maxRank:5,target:'any',element:'holy',spCostPerRank:30,cooldownTicks:0,baseCastTicks:8,maxRange:8,effect:{type:'self_heal',flatPerRank:50,matkScaleDenominator:20}};
  function render(rank:number,pending=false){
    TestBed.configureTestingModule({imports:[SkillTooltipComponent],providers:[{provide:LocaleService,useValue:{locale:()=> 'en-US',t:(s:string)=>s}}]});
    const f=TestBed.createComponent(SkillTooltipComponent);f.componentInstance.skill=skill;f.componentInstance.rank=rank;f.componentInstance.pending=pending;f.detectChanges();return f;
  }
  it('shows healing, all ranks, labelled resources and zero cooldown',()=>{
    const el:HTMLElement=render(3).nativeElement;
    expect(el.textContent).toContain('maximum HP');expect(el.textContent).toContain('complete 20');
    expect(el.querySelectorAll('.skill-card-effects b').length).toBe(5);
    expect(el.querySelector('.skill-card-effects .skill-value-selected')?.textContent).toContain('150');
    expect(el.querySelector('.metric-cooldown')?.parentElement?.textContent).toContain('0 s');
    expect(el.querySelector('.metric-cast')?.parentElement?.textContent).toContain('4 s');
  });
  it('shows rank-zero comparisons without marking a learned rank',()=>{
    const el:HTMLElement=render(0).nativeElement;expect(el.querySelector('.skill-value-selected')).toBeNull();
  });
  it('distinguishes pending allocation from committed rank',()=>{
    expect(render(2,true).nativeElement.querySelector('.skill-card-pending')).not.toBeNull();
  });
});
