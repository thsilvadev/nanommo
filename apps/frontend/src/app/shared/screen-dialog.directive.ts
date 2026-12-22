import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { TemplatePortal } from '@angular/cdk/portal';
import { Directive, Input, OnDestroy, TemplateRef, ViewContainerRef, inject } from '@angular/core';

interface ScreenDialogContext<T> { $implicit: T }

/**
 * `<ng-template [appScreenDialog]="value" let-value>`: shows the template over the whole screen while there is a value.
 * It is drawn in the CDK overlay container, so it covers every game window, not only the one that opened it.
 */
@Directive({ selector: 'ng-template[appScreenDialog]', standalone: true })
export class ScreenDialogDirective<T> implements OnDestroy {
  private readonly overlay = inject(Overlay);
  private readonly template = inject<TemplateRef<ScreenDialogContext<NonNullable<T>>>>(TemplateRef);
  private readonly container = inject(ViewContainerRef);
  private context: ScreenDialogContext<NonNullable<T>> | null = null;
  private ref: OverlayRef | null = null;

  @Input({ required: true }) set appScreenDialog(value: T) {
    if (value === null || value === undefined) { this.ngOnDestroy(); return; }
    if (this.context) { this.context.$implicit = value; return; }
    this.context = { $implicit: value };
    this.ref = this.overlay.create();
    this.ref.attach(new TemplatePortal(this.template, this.container, this.context));
  }

  ngOnDestroy(): void { this.ref?.dispose(); this.ref = null; this.context = null; }

  static ngTemplateContextGuard<T>(_directive: ScreenDialogDirective<T>, context: unknown): context is ScreenDialogContext<NonNullable<T>> { return true; }
}
