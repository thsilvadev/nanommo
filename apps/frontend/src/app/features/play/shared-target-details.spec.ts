import { sharedCurrentTarget } from '../../core/party-projection';
import { SharedBattlePanelComponent } from './shared-battle-panel.component';

describe('shared public target details',()=>{
  it('uses public monster identity and snapshot stats for portrait details',()=>{
    const panel:any=Object.create(SharedBattlePanelComponent.prototype);
    // The deliberately limited public API shape has no private engine definitions.
    panel.party={battle:()=>({snapshot:{actors:[{id:'foe',name:'Treant',kind:'monster',team:'b',definitionId:'mon_flamingtreant',snapshot:{hp:70,sp:12,maxHp:100,maxSp:30,atk:25,matk:9,def:7,mdefPercent:15,accuracy:90,evasion:2,critChance:4}}]}})};
    panel.catalog={monster:()=>({drops:[{itemId:'bark',chance:0.25}]}),itemName:()=> 'Bark'};
    panel.pictures={url:(id:string)=>'picture:'+id};
    panel.now=()=>0;
    const target=panel.dropTables()[0];
    expect(target.src).toBe('picture:mon_flamingtreant');
    expect(target.stats.find((row:any)=>row.label==='ATK').value).toBe('25');
    expect(target.stats.find((row:any)=>row.label==='MDEF').value).toBe('15%');
    expect(target.drops).toEqual([{name:'Bark',percent:25}]);
    expect(panel.eventTone({actorId:'foe',action:'regen',payload:{hpGain:5}})).toBe('foe-regen');
  });
});

describe('a monster that got away from a party battle', () => {
  const battle: any = { id: 'sb', startAt: new Date(0).toISOString(), endAt: new Date(60_000).toISOString(), state: 'started', snapshot: { actors: [
    { id: 'c', kind: 'character', team: 'a', snapshot: { hp: 10, sp: 0 } },
    { id: 'foe', name: 'Bandit', kind: 'monster', team: 'b', definitionId: 'mon_bandit', snapshot: { hp: 70, sp: 0 } },
  ] }, log: { events: [
    { tick: 0, actorId: 'c', targetIds: ['foe'], action: 'attack', actorStates: { c: { hp: 10, sp: 0, targetId: 'foe' } } },
    { tick: 10, actorId: 'foe', targetIds: ['foe'], action: 'flee_success' },
  ] } };

  it('is no longer a target and its portrait says so', () => {
    expect(sharedCurrentTarget(battle, 'c', 4000)).toBe('foe');
    expect(sharedCurrentTarget(battle, 'c', 5000)).toBeNull();
    const panel: any = Object.create(SharedBattlePanelComponent.prototype);
    panel.party = { battle: () => battle };
    panel.catalog = { monster: () => ({ drops: [] }), itemName: () => '' };
    panel.pictures = { url: () => '' };
    panel.now = () => 4000;
    expect(panel.dropTables()[0].gone).toBeFalse();
    panel.now = () => 5000;
    expect(panel.dropTables()[0].gone).toBeTrue();
  });
});

