import { TestBed } from '@angular/core/testing';
import { SkillTooltipComponent } from './skill-tooltip.component';
import { CatalogService } from '../core/catalog.service';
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
  it('takes what a held storm slows from the status catalogue',()=>{
    const f=render(1);
    TestBed.inject(CatalogService).statusEffects.set([{id:'gale',moveSpeedMultiplier:0.6}]);
    f.componentInstance.skill={name:'Gale',maxRank:4,effect:{type:'channel',matkMultiplier:0.6,flatPerRank:72,durationTicks:20,intervalTicks:2,areaRadius:1,groundStatus:'gale'}};f.detectChanges();
    const rows=Array.from<HTMLElement>(f.nativeElement.querySelectorAll('.skill-card-effects > div')).map(r=>r.textContent);
    expect(rows.length).toBe(2);expect(rows[1]).toBe('Move Speed of foes inside-40%');
  });
  it('shows a cast time that changes by rank, and one line for each skill it asks for',()=>{
    const f=render(1);
    f.componentInstance.gateNames={wisp_flow:'Light Wisp',light_of_heaven:'Light of Heaven'};
    f.componentInstance.skill={id:'dispel',name:'Dispel',kind:'active',maxRank:2,target:'any',spCost:40,baseCastTicks:6,baseCastTicksByRank:[6,2],cooldownTicks:20,ranged:true,maxRange:8,effect:{type:'dispel'},prerequisite:{skillId:'wisp_flow',rank:3},alsoRequires:[{skillId:'light_of_heaven',rank:5}]};f.detectChanges();
    const el:HTMLElement=f.nativeElement;
    expect(el.querySelector('.metric-cast')!.parentElement!.textContent).toContain('3 s / 1 s');
    expect(Array.from(el.querySelectorAll('footer div')).map(d=>d.textContent)).toEqual(['Requires Light Wisp · Rank 3','Requires Light of Heaven · Rank 5']);
  });
  it('Necromastery tells how many souls each rank holds and what each one gives',()=>{
    const f=render(1);
    f.componentInstance.skill={id:'necromastery',name:'Necromastery',kind:'active',maxRank:2,target:'foe',spCost:0,effect:{type:'capture_soul',matkBonus:5,mdefPercentBonus:5}};f.detectChanges();
    const rows=Array.from<HTMLElement>(f.nativeElement.querySelectorAll('.skill-card-effects > div')).map(r=>r.textContent);
    expect(rows).toEqual(['Souls held1 / 2','Magic Attack from each soul+5','Magic Defense from each soul+5']);
  });
  it('Necromancer tells how long the servant lasts at each rank',()=>{
    const f=render(1);
    f.componentInstance.skill={id:'necromancer',name:'Necromancer',kind:'active',maxRank:3,target:'self',spCost:200,baseCastTicks:6,cooldownTicks:60,effect:{type:'summon_servant',applyStatus:'servant',statusDurationTicksByRank:[600,1200,1800]}};f.detectChanges();
    const rows=Array.from<HTMLElement>(f.nativeElement.querySelectorAll('.skill-card-effects > div')).map(r=>r.textContent);
    expect(rows).toEqual(['Duration300 s / 600 s / 900 s']);
  });
  it('distinguishes pending allocation from committed rank',()=>{
    expect(render(2,true).nativeElement.querySelector('.skill-card-pending')).not.toBeNull();
  });
});

describe('Skill tooltip layout',()=>{
  // Real `wisp_flow` (Light Wisp) entry from skill_trees.json, trimmed to the fields the tooltip reads.
  const wispFlow={id:'wisp_flow',name:'Light Wisp',kind:'active',maxRank:5,target:'foe',element:'holy',damageType:'magical',spCost:5,spCostPerRank:5,baseCastTicks:12,cooldownTicks:2,ranged:true,maxRange:7,effect:{type:'magic_damage_light_wisp',base:'matk_plus_rank_and_pre_cost_sp',matkMultiplier:0.5,flatPerRank:20,preCostSpDivisor:0}};
  function render(skill:any,rank=2){
    TestBed.configureTestingModule({imports:[SkillTooltipComponent],providers:[{provide:LocaleService,useValue:{locale:()=> 'en-US',t:(s:string)=>s}}]});
    const f=TestBed.createComponent(SkillTooltipComponent);f.componentInstance.skill=skill;f.componentInstance.rank=rank;f.detectChanges();return f;
  }
  it('renders each metric as one row with label and values side by side',()=>{
    const el:HTMLElement=render(wispFlow).nativeElement;
    const rows=Array.from(el.querySelectorAll('.skill-card-resources .skill-metric'));
    expect(rows.length).toBe(4);
    rows.forEach(r=>expect(getComputedStyle(r).display).toBe('grid'));
    rows.forEach(r=>expect(r.querySelector('span')!.getBoundingClientRect().top)
      .toBeCloseTo(r.querySelector('.skill-rank-values')!.getBoundingClientRect().top,0));
  });
  it('keeps a metric whose ranks share one value on a single line',()=>{
    const el:HTMLElement=render({...wispFlow,spCostPerRank:0,spCost:5}).nativeElement;
    const rows=Array.from(el.querySelectorAll('.skill-card-resources .skill-metric'));
    rows.forEach(r=>expect(r.querySelector('span')!.getBoundingClientRect().top)
      .toBeCloseTo(r.querySelector('.skill-rank-values')!.getBoundingClientRect().top,0));
    const cooldown=el.querySelector('.metric-cooldown')!.parentElement!;
    expect(cooldown.querySelectorAll('.skill-rank-values b').length).toBe(1);
  });
  it('shows the big skill icon in the resources block',()=>{
    const el:HTMLElement=render(wispFlow).nativeElement;
    const img=el.querySelector('.skill-card-resources img.skill-card-icon') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/assets/ui/skill-icons/wisp_flow.svg');
  });
  it('removes the icon when it fails to load',()=>{
    const f=render({...wispFlow,id:'monster_skill_without_icon'});const el:HTMLElement=f.nativeElement;
    const img=el.querySelector('img.skill-card-icon') as HTMLImageElement;
    img.dispatchEvent(new Event('error'));f.detectChanges();
    expect(el.querySelector('img.skill-card-icon')).toBeNull();
  });
  it('renders no icon slot for a skill without an id',()=>{
    const el:HTMLElement=render({...wispFlow,id:undefined}).nativeElement;
    expect(el.querySelector('img.skill-card-icon')).toBeNull();
  });
});
