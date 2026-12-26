import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { GambitEditorComponent } from './gambit-editor.component';

@Component({
  selector: 'app-gambits-page', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [GambitEditorComponent],
  template: '<app-gambit-editor [openPage]="openPage" />',
  styles: [':host, app-gambit-editor { display: block; height: 100%; min-width: 0; min-height: 0; } @media (max-width: 899px) { :host, app-gambit-editor { height: auto; } }'],
})
export class GambitsPageComponent {
  /** `?page=<id>`: the pencil beside the arena's gambit selector. */
  protected readonly openPage = inject(ActivatedRoute).snapshot.queryParamMap.get('page');
}
