import { Directive, ElementRef, OnDestroy, effect, inject, input } from '@angular/core';
import { essenceColors, type EssenceItem } from '@nanommo/shared';
import { CatalogService } from '../core/catalog.service';

/**
 * `<img [appEssenceGlow]="row.instanceData" [glowItem]="row.itemId">`: the icon of a piece that holds an essence gets a
 * pulsing outline and sparkles in the essence's colour; two essences take turns, one fading into the other. They are one more layer over the image, laid on its box; only
 * `transform` and `opacity` move (styles.css, `.essence-glow`). Without an essence nothing is added.
 */
@Directive({ selector: 'img[appEssenceGlow]', standalone: true })
export class EssenceGlowDirective implements OnDestroy {
  readonly appEssenceGlow = input.required<unknown>();
  readonly glowItem = input.required<string>();
  private readonly image = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;
  private readonly catalog = inject(CatalogService);
  private layer: HTMLElement | null = null;
  private observer: ResizeObserver | null = null;

  constructor() {
    effect(() => {
      const colors = essenceColors(this.appEssenceGlow(), (id) => this.catalog.item(id) as EssenceItem | undefined);
      if (colors.length) this.show(colors, this.catalog.itemIcon(this.glowItem(), false)); else this.clear();
    });
  }
  ngOnDestroy(): void { this.clear(); }

  private show([first, second = first]: string[], icon: string): void {
    if (!this.layer) {
      this.layer = document.createElement('essence-glow');
      this.layer.className = 'essence-glow';
      this.layer.setAttribute('aria-hidden', 'true');
      this.layer.append(...['glow', 'glow second', 'sparkles'].map((name) => { const part = document.createElement('i'); part.className = name; return part; }));
      this.image.after(this.layer);
      // Also tells when an image that was hidden (a tooltip) gets its size.
      this.observer = new ResizeObserver(() => this.place());
      this.observer.observe(this.image);
    }
    this.layer.classList.toggle('two', second !== first);
    this.layer.style.setProperty('--glow', first);
    this.layer.style.setProperty('--glow-2', second);
    this.layer.querySelectorAll<HTMLElement>('.glow').forEach((part) => { part.style.backgroundImage = `url("${icon}")`; });
    this.place();
  }
  private place(): void {
    if (!this.layer) return;
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = this.image;
    Object.assign(this.layer.style, { left: `${offsetLeft}px`, top: `${offsetTop}px`, width: `${offsetWidth}px`, height: `${offsetHeight}px`, transform: getComputedStyle(this.image).transform });
  }
  private clear(): void { this.observer?.disconnect(); this.observer = null; this.layer?.remove(); this.layer = null; }
}
