import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy, inject } from '@angular/core';

@Directive({
  selector: '.item-tooltip:not(.diet-tooltip):not(.status-tooltip), .diet-slot, .status-icon, .status-effect-icon',
  standalone: true,
})
export class TooltipPositionDirective implements AfterViewInit, OnDestroy {
  // Pointer and keyboard navigation share one overlay owner across all anchors.
  private static active: TooltipPositionDirective | null = null;
  private anchor!: HTMLElement;
  private readonly host: HTMLElement;
  private readonly zone = inject(NgZone);
  private floating: HTMLElement | null = null;
  private raf = 0;
  private pointer = { x: 0, y: 0 };
  private contentObserver: MutationObserver | null = null;
  private enabled = true;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly onEnter = (e: PointerEvent) => {
    if (!this.enabled) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.show();
  };
  private readonly onMove = (e: PointerEvent) => {
    if (!this.enabled) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.position();
  };
  private readonly cancelHide = () => { if(this.hideTimer){clearTimeout(this.hideTimer);this.hideTimer=null;} };
  private readonly onLeave = () => {
    this.cancelHide(); this.hideTimer=setTimeout(()=>this.hide(),140);
  };
  // A docked card may cover other icons. A finger lifting off it is not leaving: hiding it then would let the browser's
  // click fall through to the icon under it. A tap on it closes it instead.
  private get docked(): boolean { return this.host.classList.contains('tooltip-dock'); }
  private readonly onFloatingLeave = (event: PointerEvent) => { if (!(this.docked && event.pointerType === 'touch')) this.hide(); };
  private readonly onFloatingClick = () => { if (this.docked) this.hide(); };
  private readonly onKeyDown = (event: KeyboardEvent) => { if(event.key==='Escape')this.hide(); };
  private readonly onFocusIn = (e: FocusEvent) => {
    if (!this.enabled) return;
    const target = e.target instanceof HTMLElement ? e.target : this.anchor;
    const rect = target.getBoundingClientRect();
    this.pointer = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    this.show();
  };
  private readonly onFocusOut = (e: FocusEvent) => {
    const next = e.relatedTarget;
    if (next instanceof Node && (this.anchor.contains(next) || this.floating?.contains(next))) return;
    this.hide();
  };
  private readonly onDragStart = () => {
    this.enabled = false;
    this.hide();
  };
  private readonly onDragEnd = () => {
    // Do not reopen the tooltip automatically: the next pointerenter may show it.
    this.enabled = true;
  };

  constructor(element: ElementRef<HTMLElement>) {
    this.host = element.nativeElement;
  }

  ngAfterViewInit(): void {
    this.anchor = this.host.classList.contains('diet-slot') || this.host.classList.contains('status-icon') || this.host.classList.contains('status-effect-icon')
      ? this.host
      : this.host.parentElement as HTMLElement;
    if (!this.anchor) return;
    // Plain DOM work (clone, position, refresh): listeners and timers stay outside the
    // Angular zone, otherwise every pointermove over an item re-checks the whole app.
    this.zone.runOutsideAngular(() => {
      this.anchor.addEventListener('pointerenter', this.onEnter);
      this.anchor.addEventListener('pointermove', this.onMove);
      this.anchor.addEventListener('pointerleave', this.onLeave);
      this.anchor.addEventListener('focusin', this.onFocusIn);
      this.anchor.addEventListener('focusout', this.onFocusOut);
      this.anchor.addEventListener('keydown', this.onKeyDown);
      document.addEventListener('nm:drag-start', this.onDragStart);
      document.addEventListener('nm:drag-end', this.onDragEnd);
    });
  }

  private show() {
    if (!this.enabled) return;
    this.cancelHide();
    let tooltip: HTMLElement | null = null;
    if (this.host.classList.contains('diet-slot')) {
      tooltip = this.host.querySelector('.diet-tooltip') as HTMLElement;
    } else if (this.host.classList.contains('status-icon') || this.host.classList.contains('status-effect-icon')) {
      tooltip = this.host.querySelector('.status-tooltip') as HTMLElement;
    } else {
      tooltip = this.host;
    }
    if (!tooltip) return;
    if (TooltipPositionDirective.active !== this) {
      TooltipPositionDirective.active?.hide();
      TooltipPositionDirective.active = this;
    }
    if (!this.floating) {
      const isStatusTooltip = tooltip.classList.contains('status-tooltip');
      this.floating = tooltip.cloneNode(true) as HTMLElement;
      this.floating.classList.remove('item-tooltip', 'status-tooltip');
      this.floating.classList.add('nm-floating-tooltip');
      if (isStatusTooltip) this.floating.classList.add('nm-status-tooltip');
      this.floating.removeAttribute('style');
      this.floating.addEventListener('pointerenter',this.cancelHide);
      this.floating.addEventListener('pointerleave',this.onFloatingLeave);
      this.floating.addEventListener('click',this.onFloatingClick);
      this.floating.addEventListener('keydown',this.onKeyDown);
      this.floating.addEventListener('focusout',this.onFocusOut);
      this.floating.tabIndex = 0;
      document.body.appendChild(this.floating);
    }
    this.floating.innerHTML = tooltip.innerHTML;
    this.floating.style.display = 'grid';
    this.floating.style.visibility = 'hidden';
    this.contentObserver?.disconnect();
    this.contentObserver = new MutationObserver(() => {
      if (!this.floating || TooltipPositionDirective.active !== this) return;
      const previousScroll = this.floating.scrollTop;
      this.floating.innerHTML = tooltip.innerHTML;
      this.floating.scrollTop = previousScroll;
      this.position();
    });
    this.contentObserver.observe(tooltip, { subtree: true, childList: true, characterData: true, attributes: true });
    this.position();
  }

  private position() {
    if (!this.floating || TooltipPositionDirective.active !== this) return;
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (!this.floating || TooltipPositionDirective.active !== this) return;
      const el = this.floating, margin = 10, gap = 14, scrolled = el.scrollTop;
      if (this.host.classList.contains('tooltip-dock')) { this.dock(el); return; }
      el.style.maxHeight = el.style.overflowY = '';
      const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
      const x = this.pointer.x, y = this.pointer.y;
      const beside = (width: number) => x + gap + width <= vw - margin || x - gap - width >= margin;
      // CSS already cuts its box to the viewport; `scrollWidth` and `scrollHeight` still tell what it holds.
      const tooTall = () => el.scrollHeight > vh - 2 * margin;
      el.classList.remove('tip-stack', 'tip-left', 'tip-above', 'tip-scroll');
      let rect = el.getBoundingClientRect();
      // Gear and the cards of its essences move as one block. No room for them in a line on either side: one under the other.
      if (el.classList.contains('item-cards') && el.childElementCount > 1 && !beside(el.scrollWidth)) {
        const line = rect, fits = el.scrollWidth <= vw - 2 * margin;
        el.classList.add('tip-stack');
        rect = el.getBoundingClientRect();
        if (tooTall() && fits) { el.classList.remove('tip-stack'); rect = line; }
      }
      // The scrollbar takes room too.
      if (tooTall()) { el.classList.add('tip-scroll'); el.scrollTop = scrolled; rect = el.getBoundingClientRect(); }
      const right = x + gap, left = x - rect.width - gap;
      const top = y - rect.height - gap, bottom = y + gap;
      const toRight = right + rect.width <= vw - margin, toLeft = !toRight && left >= margin;
      const nextLeft = toRight ? right : toLeft ? left : Math.max(margin, vw - rect.width - margin);
      const nextTop = top >= margin ? top : bottom + rect.height <= vh - margin ? bottom : Math.max(margin, vh - rect.height - margin);
      // The gear's own card stays next to the cursor.
      el.classList.toggle('tip-left', toLeft);
      el.classList.toggle('tip-above', nextTop === top);
      el.style.left = `${nextLeft}px`;
      el.style.top = `${nextTop}px`;
      el.style.visibility = 'visible';
    });
  }

  /** Touch: at the bottom of the screen, or at the top when that would cover the anchor, cut to the room there is. */
  private dock(el: HTMLElement): void {
    const margin = 8, anchor = this.anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    el.style.maxHeight = el.style.overflowY = '';
    const { width, height } = el.getBoundingClientRect();
    const below = vh - anchor.bottom - 2 * margin, above = anchor.top - 2 * margin;
    const bottom = height <= below || (height > above && below >= above);
    const room = Math.max(0, bottom ? below : above);
    if (height > room) { el.style.maxHeight = `${room}px`; el.style.overflowY = 'auto'; }
    el.style.left = `${Math.max(margin, (vw - width) / 2)}px`;
    el.style.top = `${bottom ? vh - margin - Math.min(height, room) : margin}px`;
    el.style.visibility = 'visible';
  }

  private hide() {
    this.cancelHide();
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    if (TooltipPositionDirective.active === this) TooltipPositionDirective.active = null;
    this.contentObserver?.disconnect();
    this.contentObserver = null;
    if (this.floating) {
      this.floating.style.display = 'none';
      this.floating.style.visibility = 'hidden';
    }
  }

  ngOnDestroy() {
    this.hide();
    this.anchor?.removeEventListener('pointerenter', this.onEnter);
    this.anchor?.removeEventListener('pointermove', this.onMove);
    this.anchor?.removeEventListener('pointerleave', this.onLeave);
    this.anchor?.removeEventListener('focusin', this.onFocusIn);
    this.anchor?.removeEventListener('focusout', this.onFocusOut);
    this.anchor?.removeEventListener('keydown', this.onKeyDown);
    this.cancelHide();
    document.removeEventListener('nm:drag-start', this.onDragStart);
    document.removeEventListener('nm:drag-end', this.onDragEnd);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.floating?.remove();
  }
}
