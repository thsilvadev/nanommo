import { projectCombatTimers, persistentCombatTimers, sharedCombatTimers, soloCombatTimers } from './combat-timers';

describe('combat timer projection', () => {
  const start = Date.parse('2026-11-22T12:00:00Z');
  const base = () => ({startAt:new Date(start).toISOString(),tickDurationMs:500,actorId:'hero',snapshot:{cooldowns:{'item:potion':10},cooldownDurations:{'item:potion':20}},events:[] as any[]});
  it('projects carried cooldowns using elapsed time and hides them at zero', () => {
    const rows=projectCombatTimers(base(),start+1000);
    expect(rows[0].id).toBe('potion');expect(rows[0].remainingSeconds).toBe(3.5);expect(rows[0].fraction).toBe(.35);
    expect(projectCombatTimers(base(),start+4500)).toEqual([]);
  });
  it('Time Rune: what is left of each recharge it cut, whoever cast it, and nothing of one that is over', () => {
    const input={...base(),snapshot:{cooldowns:{'skill:a':61,'skill:b':11},cooldownDurations:{'skill:a':80,'skill:b':80}},events:[
      {tick:10,actorId:'friend',targetIds:['hero'],action:'use_skill',payload:{skillId:'time_rune',cooldownsCut:{'skill:a':30,'skill:b':0}}},
      {tick:12,actorId:'friend',targetIds:['other'],action:'use_skill',payload:{skillId:'time_rune',cooldownsCut:{'skill:a':1}}},
    ] as any[]};
    const left=(tick:number)=>projectCombatTimers(input,start+tick*500).map(row=>[row.key,row.remainingSeconds]);
    expect(left(9)).toEqual([['skill:a',25.5],['skill:b',0.5]]);
    expect(left(10)).toEqual([['skill:a',15]]);
    expect(left(14)).toEqual([['skill:a',13]]);
  });
  it('an infused weapon carries its element', () => {
    const input={...base(),snapshot:{statusEffects:[{type:'infused',element:'water',expiresAtTick:60}]}};
    expect(projectCombatTimers(input,start).map(row=>[row.id,row.element])).toEqual([['infused','water']]);
  });
  it('accounts for the executor decrement at tick zero only for opening cooldowns', () => {
    const input={...base(),snapshot:{cooldowns:{'item:potion':1}}};
    expect(projectCombatTimers(input,start)).toEqual([]);
    input.events=[{tick:0,actorId:'hero',action:'use_item',payload:{cooldown:{key:'item:potion',durationTicks:20}}}];
    expect(projectCombatTimers(input,start)[0].remainingSeconds).toBe(10);
  });
  it('restarts a recharge that only runs from the end of its effect', () => {
    const input={...base(),snapshot:{},events:[
      {tick:0,actorId:'hero',action:'use_skill',payload:{skillId:'shadow_step',cooldown:{key:'skill:shadow_step',durationTicks:150}}},
      {tick:10,actorId:'hero',action:'status_expire',payload:{statusId:'invisible',revealed:true,cooldown:{key:'skill:shadow_step',durationTicks:120}}},
    ]};
    expect(projectCombatTimers(input,start+4000)[0].remainingSeconds).toBe(71);
    expect(projectCombatTimers(input,start+5000)[0].remainingSeconds).toBe(60);
    expect(projectCombatTimers(input,start+65000)).toEqual([]);
  });
  it('shows the recharge of a passive essence, from its status or its pull', () => {
    const reactions=[{skillId:'essence_rage',cooldownTicks:120},{skillId:'essence_silk_snare',cooldownTicks:20},{skillId:'essence_spines'}];
    const input={...base(),snapshot:{essence:{reactions}},events:[
      {tick:0,actorId:'hero',action:'status_apply',payload:{statusId:'rage',sourceSkillId:'essence_rage'}},
      {tick:2,actorId:'hero',action:'move',payload:{reason:'pull',sourceSkillId:'essence_silk_snare'}},
      {tick:2,actorId:'foe',action:'status_apply',payload:{statusId:'stun',sourceSkillId:'essence_rage'}},
    ]};
    const rows=projectCombatTimers(input,start+1000);
    expect(rows.map(row=>[row.id,row.remainingSeconds])).toEqual([['essence_rage',59],['essence_silk_snare',10]]);
  });
  it('ignores future events, cast starts, fizzles and other actors', () => {
    const input={...base(),snapshot:{},events:[
      {tick:1,actorId:'hero',action:'cast_start',payload:{skillId:'bolt'}},
      {tick:2,actorId:'hero',action:'cast_fizzle',payload:{skillId:'bolt'}},
      {tick:3,actorId:'other',action:'use_skill',payload:{cooldown:{key:'skill:other',durationTicks:20}}},
      {tick:4,actorId:'hero',action:'use_skill',payload:{cooldown:{key:'skill:bolt',durationTicks:9}}},
    ]};
    expect(projectCombatTimers(input,start+1500)).toEqual([]);
    const timer=projectCombatTimers(input,start+2250)[0];
    expect(timer.id).toBe('bolt');expect(timer.fraction).toBeCloseTo(4.25/4.5);expect(timer.remainingSeconds).toBe(4.25);
    expect(projectCombatTimers(input,start+6500)).toEqual([]);
  });
  it('uses server duration instead of rank-one catalogue duration and excludes zero cooldown', () => {
    const input={...base(),snapshot:{skillDefs:{bolt:{cooldownTicks:100},instant:{cooldownTicks:0}}},events:[
      {tick:0,actorId:'hero',action:'use_skill',payload:{skillId:'bolt',cooldown:{key:'skill:bolt',durationTicks:9}}},
      {tick:0,actorId:'hero',action:'use_skill',payload:{skillId:'instant'}},
    ]};
    expect(projectCombatTimers(input,start+1000).map(row=>row.id)).toEqual(['bolt']);
    expect(projectCombatTimers(input,start+4500)).toEqual([]);
  });
  it('shows status duration in seconds, groups stacks and preserves permanent effects', () => {
    const input={...base(),snapshot:{statusEffects:[{type:'poison',expiresAtTick:10},{type:'poison',expiresAtTick:6},{type:'rage'}]}};
    const statuses=projectCombatTimers(input,start+1000).filter(row=>row.kind==='status');
    expect(statuses.find(row=>row.id==='poison')?.remainingSeconds).toBe(4);
    expect(statuses.find(row=>row.id==='poison')?.stacks).toBe(2);
    expect(statuses.find(row=>row.id==='rage')?.remainingSeconds).toBe(Infinity);
    expect(projectCombatTimers(input,start+5000).some(row=>row.id==='poison')).toBeFalse();
  });
  it('replaces statuses from visible authoritative actor states, including removal', () => {
    const input={...base(),snapshot:{statusEffects:[{type:'poison',expiresAtTick:20}]},events:[
      {tick:2,actorId:'other',action:'status_expire',actorStates:{hero:{statusEffects:[]}}},
    ]};
    expect(projectCombatTimers(input,start+500).some(row=>row.id==='poison')).toBeTrue();
    expect(projectCombatTimers(input,start+1000).some(row=>row.id==='poison')).toBeFalse();
  });
  it('continues absolute deadlines outside battle across reloads', () => {
    const source={consumableCooldowns:{'item:potion':new Date(start+10000).toISOString()},statusEffects:[{type:'fontoura',expiresAt:new Date(start+30000).toISOString()}]};
    const rows=persistentCombatTimers(source,start+5000);
    expect(rows.find(row=>row.id==='potion')?.fraction).toBe(.5);
    expect(rows.find(row=>row.id==='fontoura')?.remainingSeconds).toBe(25);
    expect(persistentCombatTimers(source,start+30000)).toEqual([]);
  });
  it('projects legacy status events and cooldowns without exposing a future use', () => {
    const entry={startAt:new Date(start).toISOString(),endAt:new Date(start+30000).toISOString(),tickDurationMs:500,log:{header:{characterSnapshot:{skillDefs:{bolt:{cooldownTicks:8}}}},events:[
      {tick:1,actor:'character',action:'use_skill',skillId:'bolt'},
      {tick:2,target:'character',action:'status_apply',status:'poison',statusEffects:[{type:'poison',expiresAtTick:8}]},
    ]}};
    expect(soloCombatTimers(entry,'character',start)).toEqual([]);
    const rows=soloCombatTimers(entry,'character',start+1000);
    expect(rows.find(row=>row.id==='poison')?.remainingSeconds).toBe(3);
    expect(rows.find(row=>row.id==='bolt')?.remainingSeconds).toBe(4);
  });
  it('uses effective skill duration for persisted cooldowns after a battle', () => {
    const source={consumableCooldowns:{'skill:bolt':new Date(start+3000).toISOString()},cooldownDurations:{'skill:bolt':9}};
    const timer=persistentCombatTimers(source,start+1000)[0];
    expect(timer.id).toBe('bolt');expect(timer.fraction).toBeCloseTo(2/4.5);
  });
  it('does not render precomputed battle effects before battle starts', () => {
    expect(projectCombatTimers(base(),start-1)).toEqual([]);
  });

  it('each soul is a row of its own with its monster and no end', () => {
    const statusEffects = [{type:'necromastering',monsterId:'mon_slime'},{type:'rage',stacks:2},{type:'necromastering',monsterId:'mon_slime'}];
    const souls = persistentCombatTimers({statusEffects},start).filter(row=>row.id==='necromastering');
    expect(souls.map(row=>row.monsterId)).toEqual(['mon_slime','mon_slime']);
    expect(new Set(souls.map(row=>row.key)).size).toBe(2);
    expect(souls.every(row=>row.remainingSeconds===Infinity&&row.stacks===undefined)).toBeTrue();
  });

  it('the servant is a row with its monster and the time it has left', () => {
    const statusEffects = [{type:'servant',monsterId:'mon_slime',hp:9,expiresAt:new Date(start+300_000).toISOString()}];
    expect(persistentCombatTimers({statusEffects},start+1000).filter(row=>row.id==='servant')).toEqual([jasmine.objectContaining({monsterId:'mon_slime',remainingSeconds:299})]);
  });

  describe('an aura of the other side', () => {
    const at = (tick: number) => start+tick*500;
    const lit = (points: number, expiresAtTick = 60) => ({hp:50,sp:10,statusEffects:[{type:'madness',foesMdefPenalty:points,expiresAtTick}]});
    const plain = {hp:50,sp:10,statusEffects:[]};
    const madness = (rows: Array<{id:string;kind:string}>) => rows.filter(row=>row.id==='madness');
    const party = (events: any[]) => ({id:'b',revision:1,state:'started',startAt:new Date(start).toISOString(),endAt:new Date(start+60000).toISOString(),
      snapshot:{tickDurationMs:500,actors:[
        {id:'ana',name:'Ana',kind:'character',team:'a',snapshot:{...plain,maxHp:50,maxSp:10}},{id:'bia',name:'Bia',kind:'character',team:'a',snapshot:{...plain,maxHp:50,maxSp:10}},
        {id:'wolf',name:'Wolf',kind:'monster',team:'b',snapshot:{...plain,maxHp:50,maxSp:10}},{id:'boar',name:'Boar',kind:'monster',team:'b',snapshot:{...plain,maxHp:50,maxSp:10}},
      ]},log:{events}}) as any;
    const state = (tick: number, actorStates: any) => ({tick,actorId:'ana',action:'status_apply',targetIds:['ana'],payload:{type:'status',statusId:'madness'},actorStates});

    it('is on every foe with the name and the time of its caster, and only a plain status on the caster', () => {
      const battle = party([state(4,{ana:lit(9),bia:plain,wolf:plain,boar:plain})]);
      expect(madness(sharedCombatTimers(battle,'wolf',at(3)))).toEqual([]);
      for (const foe of ['wolf','boar']) expect(madness(sharedCombatTimers(battle,foe,at(10)))).toEqual([jasmine.objectContaining({key:'aura:madness',kind:'status',caster:'Ana',remainingSeconds:25})]);
      expect((madness(sharedCombatTimers(battle,'ana',at(10)))[0] as any).caster).toBeUndefined();
      expect(madness(sharedCombatTimers(battle,'bia',at(10)))).toEqual([]);
      expect(madness(sharedCombatTimers(battle,'wolf',at(60)))).toEqual([]);
    });
    it('is not on a foe that no skill has any effect on, until that ends', () => {
      const spinning = {...plain,statusEffects:[{type:'whirlwind',skillImmune:true,expiresAtTick:17}]};
      const battle = party([state(4,{ana:lit(9),bia:plain,wolf:spinning,boar:plain})]);
      expect([10,16,17].map(tick => madness(sharedCombatTimers(battle,'wolf',at(tick))).length)).toEqual([0,0,1]);
      expect(madness(sharedCombatTimers(battle,'boar',at(10))).length).toBe(1);
    });
    it('names the stronger of two, then whoever is left; a fallen foe shows none', () => {
      const battle = party([
        state(1,{ana:lit(3),bia:lit(15),wolf:plain,boar:plain}), state(5,{ana:lit(3),bia:{...lit(15),hp:0},wolf:plain,boar:{...plain,hp:0}}), state(9,{ana:plain,bia:{...plain,hp:0},wolf:plain,boar:{...plain,hp:0}}),
      ]);
      const who = (id: string, tick: number) => madness(sharedCombatTimers(battle,id,at(tick))).map((row: any)=>row.caster);
      expect([who('wolf',2),who('wolf',6),who('boar',2),who('boar',6),who('wolf',9)]).toEqual([['Bia'],['Ana'],['Bia'],[],[]]);
    });
    it('reaches both monsters of a solo raid, carried over from the fight before too', () => {
      const actors = [
        {id:'hero',name:'Ana',kind:'character',team:'a',snapshot:lit(15,20)},
        {id:'m0',name:'Wolf',kind:'monster',team:'b',encounterRole:'principal',snapshot:plain},{id:'m1',name:'Boar',kind:'monster',team:'b',encounterRole:'raid',snapshot:plain},
      ];
      const entry = {startAt:new Date(start).toISOString(),endAt:new Date(start+60000).toISOString(),tickDurationMs:500,log:{header:{v2Input:{actors,definitions:{}}},v2Events:[]}};
      for (const side of ['monster','raid'] as const) expect(madness(soloCombatTimers(entry,side,at(4))).map((row: any)=>[row.caster,row.remainingSeconds])).toEqual([['Ana',8]]);
    });
  });
});
