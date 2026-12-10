import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TooltipPositionDirective } from './tooltip-position.directive';

@Component({standalone:true,imports:[TooltipPositionDirective],template:`
  <button class="item-anchor">Item<span class="item-tooltip"><strong>Item details</strong></span></button>
  <button class="skill-anchor">Skill<span class="item-tooltip mastery-tooltip">Skill details</span></button>
  <button class="other-skill-anchor">Other skill<span class="item-tooltip mastery-tooltip">Other skill details</span></button>`})
class TooltipHost {}

describe('Floating tooltip switching',()=>{
  const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
  const visible=()=>Array.from(document.querySelectorAll<HTMLElement>('.nm-floating-tooltip')).filter(el=>el.style.display!=='none'&&el.style.visibility==='visible');
  beforeEach(async()=>{await TestBed.configureTestingModule({imports:[TooltipHost]}).compileComponents();});

  it('immediately closes the old item or skill tooltip when another opens',async()=>{
    const f=TestBed.createComponent(TooltipHost);f.detectChanges();
    const anchors=Array.from(f.nativeElement.querySelectorAll('button')) as HTMLElement[];
    anchors[0].dispatchEvent(new PointerEvent('pointerenter',{clientX:20,clientY:20}));await frame();
    const old=visible()[0];expect(visible().length).toBe(1);
    anchors[0].dispatchEvent(new PointerEvent('pointerleave'));
    anchors[1].dispatchEvent(new PointerEvent('pointerenter',{clientX:50,clientY:20}));
    expect(old.style.display).toBe('none');await frame();
    expect(visible().map(el=>el.textContent)).toEqual(['Skill details']);
    anchors[1].dispatchEvent(new PointerEvent('pointerleave'));
    anchors[2].dispatchEvent(new PointerEvent('pointerenter',{clientX:80,clientY:20}));await frame();
    expect(visible().map(el=>el.textContent)).toEqual(['Other skill details']);
    await new Promise(resolve=>setTimeout(resolve,160));
    expect(visible().map(el=>el.textContent)).toEqual(['Other skill details']);
    f.destroy();expect(visible().length).toBe(0);
  });

  it('keeps unchanged tooltip nodes and updates the overlay on a source mutation', async () => {
    const fixture = TestBed.createComponent(TooltipHost);
    fixture.detectChanges();
    const anchor: HTMLElement = fixture.nativeElement.querySelector('.item-anchor');
    anchor.dispatchEvent(new PointerEvent('pointerenter', { clientX: 20, clientY: 20 }));
    await frame();
    const overlay = visible()[0];
    const original = overlay.firstElementChild;
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(overlay.firstElementChild).toBe(original);

    anchor.querySelector('strong')!.textContent = 'Updated details';
    await frame();
    expect(overlay.textContent).toBe('Updated details');
  });

  it('cancels stale positioning frames and replaces keyboard-focused tooltips',async()=>{
    const f=TestBed.createComponent(TooltipHost);f.detectChanges();
    const anchors=Array.from(f.nativeElement.querySelectorAll('button')) as HTMLElement[];
    anchors[0].dispatchEvent(new PointerEvent('pointerenter',{clientX:20,clientY:20}));
    anchors[0].dispatchEvent(new PointerEvent('pointerleave'));
    anchors[1].dispatchEvent(new FocusEvent('focusin',{bubbles:true}));await frame();
    const floating=Array.from(document.querySelectorAll<HTMLElement>('.nm-floating-tooltip'));
    expect(floating[0].style.display).toBe('none');expect(floating[0].style.visibility).toBe('hidden');
    expect(visible().map(el=>el.textContent)).toEqual(['Skill details']);
    f.destroy();
    const next=TestBed.createComponent(TooltipHost);next.detectChanges();
    next.nativeElement.querySelector('button').dispatchEvent(new FocusEvent('focusin',{bubbles:true}));await frame();
    expect(visible().map(el=>el.textContent)).toEqual(['Item details']);next.destroy();
  });
});
