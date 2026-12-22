import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { dragTo } from './drag-testing';

/** What the closed inventory relies on: a hidden drop list that shows as the drag starts can take the drop. */
@Component({
  standalone: true, imports: [CdkDrag, CdkDropList],
  template: `
    <div cdkDropList id="proof-source" [cdkDropListConnectedTo]="['proof-target']" style="position:fixed;left:10px;top:10px;width:60px;height:60px">
      <div class="thing" cdkDrag cdkDragData="ring" (cdkDragStarted)="opens && open.set(true)" style="width:40px;height:40px;background:red"></div>
    </div>
    <div class="window" style="position:fixed;left:300px;top:200px;width:200px;height:200px" [style.visibility]="open() ? 'visible' : 'hidden'">
      <div cdkDropList id="proof-target" (cdkDropListDropped)="dropped.push($event)" style="width:200px;height:200px"></div>
    </div>`,
})
class ProofHost { readonly open = signal(false); opens = true; dropped: CdkDragDrop<unknown>[] = []; }

describe('dropping into a window that opens as the drag starts', () => {
  const setup = () => {
    TestBed.configureTestingModule({ imports: [ProofHost] });
    const fixture = TestBed.createComponent(ProofHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return { host: fixture.componentInstance, refresh: () => fixture.detectChanges(), thing: root.querySelector('.thing')!, target: root.querySelector('#proof-target')! };
  };

  it('reaches the drop list that was hidden when the drag began', async () => {
    const { host, refresh, thing, target } = setup();
    await dragTo(thing, target, refresh);
    expect(host.dropped.length).toBe(1);
    expect(host.dropped[0].item.data).toBe('ring');
    expect(host.dropped[0].container.id).toBe('proof-target');
  });

  it('is never reached while the window stays closed', async () => {
    const { host, refresh, thing, target } = setup();
    host.opens = false;
    await dragTo(thing, target, refresh);
    expect(host.dropped.length).toBe(0);
  });
});
