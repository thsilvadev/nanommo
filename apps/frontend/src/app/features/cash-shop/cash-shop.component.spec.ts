import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { CashShopComponent } from './cash-shop.component';
import { ApiService } from '../../core/api.service';
import { CharacterStore } from '../../core/game.store';

describe('CashShopComponent', () => {
  it('shows account capacities and applies a confirmed purchase snapshot', async () => {
    const current = signal<any>({ id:'c', name:'Hero', soulTokens:5000, inventoryCapacity:50, warehouseCapacity:15, gambitPageCapacity:3, appearance:{hair:0,hairColor:0} });
    const apply = jasmine.createSpy('apply');
    const post = jasmine.createSpy('post').and.returnValue(of({ ...current(), soulTokens:0, inventoryCapacity:55, stateVersion:2 }));
    TestBed.configureTestingModule({imports:[CashShopComponent],providers:[{provide:CharacterStore,useValue:{character:current,applyRealtimeSnapshot:apply}},{provide:ApiService,useValue:{post}}]});
    const fixture=TestBed.createComponent(CashShopComponent);fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('50 / 75');
    await fixture.componentInstance.open('inventory');fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('50 → 55 / 75');
    await fixture.componentInstance.confirm();
    expect(post).toHaveBeenCalledWith('/characters/shop/expansions',jasmine.objectContaining({kind:'inventory',requestId:jasmine.any(String)}));
    expect(apply).toHaveBeenCalledWith(jasmine.objectContaining({inventoryCapacity:55}),2);
  });
  it('does not charge a name that is unchanged', async () => {
    const current=signal<any>({name:'Hero',soulTokens:25000,inventoryCapacity:50,warehouseCapacity:15,gambitPageCapacity:3});
    const post=jasmine.createSpy('post');
    TestBed.configureTestingModule({imports:[CashShopComponent],providers:[{provide:CharacterStore,useValue:{character:current}},{provide:ApiService,useValue:{post}}]});
    const component=TestBed.createComponent(CashShopComponent).componentInstance;
    await component.open('rename');await component.confirm();expect(post).not.toHaveBeenCalled();
  });
});
