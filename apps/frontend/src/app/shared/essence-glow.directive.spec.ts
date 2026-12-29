import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../core/catalog.service';
import { EssenceGlowDirective } from './essence-glow.directive';
import { ItemIllustrationComponent } from './item-illustration.component';

@Component({ standalone: true, imports: [EssenceGlowDirective, ItemIllustrationComponent],
  template: `<div style="position:relative"><img [appEssenceGlow]="data()" glowItem="body" width="40" height="40"><app-item-illustration itemId="body" [instanceData]="data()" /></div>` })
class Host { readonly data = signal<unknown>(null); }

describe('EssenceGlowDirective', () => {
  function make() {
    TestBed.configureTestingModule({ providers: [{ provide: CatalogService, useValue: { item: (id: string) => (({ slime_essence: { essence: { color: '#ff2fc0' } }, wolf_essence: { essence: { color: '#5fa4ff' } } }) as Record<string, unknown>)[id] ?? { tier: 3 }, itemIcon: () => '/x.png', itemIllustration: () => null } }] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, layer: () => host.querySelector('.essence-glow') as HTMLElement | null, frame: () => host.querySelector('app-item-illustration')! };
  }

  it("lights the icon and the tooltip picture in the essence's colour only while there is an essence; two take turns", () => {
    const { fixture, layer, frame } = make();
    expect(layer()).toBeNull();
    expect(frame().className).toBe('item-illustration');
    fixture.componentInstance.data.set({ essences: ['slime_essence'] });
    fixture.detectChanges();
    expect(layer()!.className).toBe('essence-glow');
    const lights = (el: Element) => ['--glow', '--glow-2'].map((name) => (el as HTMLElement).style.getPropertyValue(name));
    expect(lights(layer()!)).toEqual(['#ff2fc0', '#ff2fc0']);
    expect(lights(frame())).toEqual(['#ff2fc0', '#ff2fc0']);
    expect(layer()!.style.width).toBe('40px');
    expect(layer()!.getAttribute('aria-hidden')).toBe('true');
    expect(frame().className).toBe('item-illustration glows');
    fixture.componentInstance.data.set({ essences: ['slime_essence', 'wolf_essence'] });
    fixture.detectChanges();
    expect(layer()!.className).toBe('essence-glow two');
    expect(frame().className).toBe('item-illustration glows two');
    expect(lights(layer()!)).toEqual(['#ff2fc0', '#5fa4ff']);
    expect(lights(frame())).toEqual(['#ff2fc0', '#5fa4ff']);
    fixture.componentInstance.data.set({ essences: [] });
    fixture.detectChanges();
    expect(layer()).toBeNull();
    expect(frame().className).toBe('item-illustration');
  });

  it('lies exactly on an image that its slot centres with a transform', () => {
    const { fixture, layer } = make();
    const image = fixture.nativeElement.querySelector('img') as HTMLElement;
    image.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)';
    fixture.componentInstance.data.set({ essences: ['slime_essence'] });
    fixture.detectChanges();
    layer()!.style.position = 'absolute'; // styles.css is not loaded here
    const a = image.getBoundingClientRect(), b = layer()!.getBoundingClientRect();
    for (const side of ['left', 'top', 'width', 'height'] as const) expect(b[side]).withContext(side).toBeCloseTo(a[side], 0);
  });
});
