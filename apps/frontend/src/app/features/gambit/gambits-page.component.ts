import { ChangeDetectionStrategy, Component } from '@angular/core';
import { GambitEditorComponent } from './gambit-editor.component';

@Component({
  selector: 'app-gambits-page', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [GambitEditorComponent],
  template: '<app-gambit-editor />',
  styles: [':host, app-gambit-editor { display: block; height: 100%; min-width: 0; min-height: 0; } @media (max-width: 899px) { :host, app-gambit-editor { height: auto; } }'],
})
export class GambitsPageComponent {}
