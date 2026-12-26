import { DestroyRef, Directive, ElementRef, effect, inject, input } from '@angular/core';

/**
 * The name and key of a round side button, shown at once to its left. It lives in the body: the windows open over the
 * canvas and would cover it. A finger gets none (the tap already opens the thing). Needs its own aria-label on the button.
 */
@Directive({
  selector: '[appButtonTip]', standalone: true,
  host: { '(pointerenter)': "$event.pointerType !== 'touch' && show()", '(pointerleave)': 'hide()', '(focus)': 'onFocus()', '(blur)': 'hide()' },
})
export class ButtonTipDirective {
  readonly appButtonTip = input.required<string>();
  private readonly button = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private tip: HTMLElement | null = null;

  constructor() {
    effect(() => { const text = this.appButtonTip(); if (this.tip) this.tip.textContent = text; });
    inject(DestroyRef).onDestroy(() => this.hide());
  }

  protected onFocus(): void { if (this.button.matches(':focus-visible')) this.show(); }

  protected show(): void {
    this.hide();
    const box = this.button.getBoundingClientRect();
    this.tip = document.createElement('div');
    this.tip.className = 'nm-button-tip';
    this.tip.setAttribute('aria-hidden', 'true');
    this.tip.textContent = this.appButtonTip();
    this.tip.style.right = `${document.documentElement.clientWidth - box.left + 10}px`;
    this.tip.style.top = `${box.top + box.height / 2}px`;
    document.body.append(this.tip);
  }

  protected hide(): void { this.tip?.remove(); this.tip = null; }
}
