import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ButtonTipDirective } from './button-tip.directive';

@Component({ standalone: true, imports: [ButtonTipDirective], template: '@if (shown) { <button style="position:fixed;left:400px;top:200px;width:40px;height:40px" [appButtonTip]="text">x</button> }' })
class HostComponent { text = 'Backpack (B)'; shown = true; }

describe('Side button tooltip', () => {
  const tip = () => document.querySelector<HTMLElement>('.nm-button-tip');
  function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement); fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    return { fixture, button, fire: (type: string, pointerType = 'mouse') => button.dispatchEvent(new PointerEvent(type, { pointerType })) };
  }
  afterEach(() => expect(tip()).withContext('nothing left behind').toBeNull());

  it('shows at once, left of the button and over the windows, and goes when the pointer leaves', () => {
    const { button, fire, fixture } = setup();
    fire('pointerenter');
    expect(tip()!.textContent).toBe('Backpack (B)');
    const box = tip()!.getBoundingClientRect(), own = button.getBoundingClientRect();
    expect(box.right).toBeLessThan(own.left);
    expect(own.left - box.right).toBeLessThan(16);
    expect((box.top + box.bottom) / 2).toBeCloseTo((own.top + own.bottom) / 2, 0);
    expect(Number(getComputedStyle(tip()!).zIndex)).toBeGreaterThan(900);
    fire('pointerleave');
    expect(tip()).toBeNull();
    fixture.destroy();
  });

  it('follows its text, and leaves with its button', () => {
    const { fixture, fire } = setup();
    fire('pointerenter');
    fixture.componentInstance.text = 'Close map (M)'; fixture.changeDetectorRef.markForCheck(); fixture.detectChanges();
    expect(tip()!.textContent).toBe('Close map (M)');
    fixture.componentInstance.shown = false; fixture.changeDetectorRef.markForCheck(); fixture.detectChanges();
    expect(tip()).toBeNull();
    fixture.destroy();
  });

  it('stays out of the way of a finger', () => {
    const { fixture, fire } = setup();
    fire('pointerenter', 'touch');
    expect(tip()).toBeNull();
    fixture.destroy();
  });
});
