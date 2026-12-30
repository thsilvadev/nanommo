import { fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { PlayComponent } from './play.component';
import { BattleStore } from '../../core/game.store';

describe('party resource notification reconciliation',()=>{
  it('reads personal resources once after reconnect, with the battle resync also bound',fakeAsync(()=>{
    const events=new Map<string,Subject<any>>(),connection=new Subject<any>();
    const socket={connect:()=>{},onConnectionState:()=>connection,on:(event:string)=>{
      let subject=events.get(event);if(!subject){subject=new Subject();events.set(event,subject);}return subject;
    }};
    const character={load:jasmine.createSpy('character.load').and.resolveTo()},inventory={load:jasmine.createSpy('inventory.load').and.resolveTo()};
    // Keep the real reconnect consumer and resync; only the HTTP reads are replaced.
    const battle:any=Object.create(BattleStore.prototype);
    Object.assign(battle,{socket,_state:{set:()=>{}},_death:{set:()=>{}},load:jasmine.createSpy('battle.load').and.resolveTo()});
    const play:any=Object.create(PlayComponent.prototype);
    Object.assign(play,{actions:{start:()=>{},stop:()=>{}},character,inventory,battle,socket,
      loginMusic:{fadeOut:()=>Promise.resolve()},browserNotifications:{syncExistingSubscription:()=>{}},
      town:{start:()=>{},stop:()=>{}},party:{start:()=>{},stop:()=>{}},social:{start:()=>{},stop:()=>{}},patchNotes:{load:()=>Promise.resolve()},quests:{fresh:()=>Promise.resolve()},gameAudio:{start:()=>{},destroy:()=>{}},
      catalog:{load:()=>Promise.resolve()},progression:{loadMastery:()=>Promise.resolve()},gamePreload:{start:()=>{}},townScene:{},tryShowConnectionTip:()=>{}});
    play.ngOnInit();connection.next('connected');tick(100);flushMicrotasks();
    character.load.calls.reset();inventory.load.calls.reset();battle.load.calls.reset();
    connection.next('disconnected');connection.next('connected');tick(100);flushMicrotasks();
    expect(character.load).toHaveBeenCalledTimes(1);
    expect(inventory.load).toHaveBeenCalledTimes(1);
    expect(battle.load).toHaveBeenCalledTimes(1);
    play.ngOnDestroy();battle.ngOnDestroy();
  }));
  it('reloads personal snapshots after a party action and releases the subscription on exit',fakeAsync(()=>{
    const events=new Map<string,Subject<any>>();const connection=new Subject<string>();
    const character={load:jasmine.createSpy('character.load').and.resolveTo()},inventory={load:jasmine.createSpy('inventory.load').and.resolveTo()},battle={load:jasmine.createSpy('battle.load').and.resolveTo(),bindEvents:()=>{},unbindEvents:()=>{}};
    const play:any=Object.create(PlayComponent.prototype);
    Object.assign(play,{actions:{start:()=>{},stop:()=>{}},character,inventory,battle,loginMusic:{fadeOut:()=>Promise.resolve()},browserNotifications:{syncExistingSubscription:()=>{}},socket:{connect:()=>{},onConnectionState:()=>connection,on:(event:string)=>{let subject=events.get(event);if(!subject){subject=new Subject();events.set(event,subject);}return subject;}},town:{start:()=>{},stop:()=>{}},party:{start:()=>{},stop:()=>{}},social:{start:()=>{},stop:()=>{}},patchNotes:{load:()=>Promise.resolve()},quests:{fresh:()=>Promise.resolve()},gameAudio:{start:()=>{},destroy:()=>{}},catalog:{load:()=>Promise.resolve()},progression:{loadMastery:()=>Promise.resolve()},gamePreload:{start:()=>{}},townScene:{}});
    play.ngOnInit();flushMicrotasks();character.load.calls.reset();inventory.load.calls.reset();battle.load.calls.reset();
    events.get('party:actionUpdated')?.next({refresh:true});tick(100);flushMicrotasks();
    expect(character.load).toHaveBeenCalledTimes(1);expect(inventory.load).toHaveBeenCalledTimes(1);expect(battle.load).toHaveBeenCalledTimes(1);
    play.ngOnDestroy();events.get('party:actionUpdated')?.next({refresh:true});tick(100);flushMicrotasks();
    expect(character.load).toHaveBeenCalledTimes(1);
  }));
  describe('party events that carry the authoritative snapshot',()=>{
    function setup(){
      const events=new Map<string,Subject<any>>();const connection=new Subject<string>();
      const character={load:jasmine.createSpy('character.load').and.resolveTo(),applyRealtimeSnapshot:jasmine.createSpy('character.applyRealtimeSnapshot')};
      const inventory={load:jasmine.createSpy('inventory.load').and.resolveTo(),applyRealtimeSnapshot:jasmine.createSpy('inventory.applyRealtimeSnapshot')};
      const battle={load:jasmine.createSpy('battle.load').and.resolveTo(),bindEvents:()=>{},unbindEvents:()=>{}};
      const play:any=Object.create(PlayComponent.prototype);
      Object.assign(play,{actions:{start:()=>{},stop:()=>{}},character,inventory,battle,loginMusic:{fadeOut:()=>Promise.resolve()},browserNotifications:{syncExistingSubscription:()=>{}},socket:{connect:()=>{},onConnectionState:()=>connection,on:(event:string)=>{let subject=events.get(event);if(!subject){subject=new Subject();events.set(event,subject);}return subject;}},town:{start:()=>{},stop:()=>{}},party:{start:()=>{},stop:()=>{}},social:{start:()=>{},stop:()=>{}},patchNotes:{load:()=>Promise.resolve()},quests:{fresh:()=>Promise.resolve()},gameAudio:{start:()=>{},destroy:()=>{}},catalog:{load:()=>Promise.resolve()},progression:{loadMastery:()=>Promise.resolve()},gamePreload:{start:()=>{}},townScene:{}});
      play.ngOnInit();flushMicrotasks();character.load.calls.reset();inventory.load.calls.reset();battle.load.calls.reset();
      return {play,events,character,inventory,battle};
    }
    const hydrated={refresh:true,stateRevision:9,characterAfter:{id:'hero'},inventoryAfter:[{id:'row'}]};

    it('applies the pushed snapshot instead of re-reading /characters and /inventory',fakeAsync(()=>{
      const {play,events,character,inventory,battle}=setup();
      events.get('party:actionUpdated')!.next(hydrated);events.get('battle:sharedUpdated')!.next(hydrated);tick(100);flushMicrotasks();
      expect(character.applyRealtimeSnapshot).toHaveBeenCalledWith(hydrated.characterAfter,9);
      expect(inventory.applyRealtimeSnapshot).toHaveBeenCalledWith(hydrated.inventoryAfter,9,undefined);
      expect(character.load).not.toHaveBeenCalled();expect(inventory.load).not.toHaveBeenCalled();
      expect(battle.load).toHaveBeenCalledTimes(1);
      play.ngOnDestroy();
    }));

    it('reads nothing for teammate regeneration notices (sent every 10 s)',fakeAsync(()=>{
      const {play,events,character,inventory,battle}=setup();
      events.get('party:updated')!.next({refresh:true,reason:'resources'});tick(100);flushMicrotasks();
      expect(character.load).not.toHaveBeenCalled();expect(inventory.load).not.toHaveBeenCalled();expect(battle.load).not.toHaveBeenCalled();
      play.ngOnDestroy();
    }));

    it('a regeneration notice in the same burst does not cancel the read a bare event still needs',fakeAsync(()=>{
      const {play,events,character,inventory,battle}=setup();
      events.get('party:updated')!.next({refresh:true});events.get('party:updated')!.next({refresh:true,reason:'resources'});tick(100);flushMicrotasks();
      expect(character.load).toHaveBeenCalledTimes(1);expect(inventory.load).toHaveBeenCalledTimes(1);expect(battle.load).toHaveBeenCalledTimes(1);
      play.ngOnDestroy();
    }));
  });
});
