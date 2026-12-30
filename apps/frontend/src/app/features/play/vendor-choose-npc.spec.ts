import { signal } from '@angular/core';
import { VendorPanel } from './components';

describe('Choosing an NPC in the panel', () => {
  it('opens the town, where they speak, from any page and view; choosing nobody goes nowhere', () => {
    const calls: unknown[] = [], choice = signal<unknown>(null);
    const panel = { npcByPointer: false, vendor: { selectNpc: (id: string) => calls.push(id), character: { character: () => ({ currentMapId: 'map_town' }) } },
      town: { approachNpc: (id: string) => calls.push(`walk:${id}`) }, worldView: { townChoice: choice }, router: { navigateByUrl: async (url: string) => { calls.push(url); return true; } } };
    const choose = (value: string) => (VendorPanel.prototype.chooseNpc as Function).call(panel, { value, blur: () => {} });
    choose('');
    expect([calls, choice()]).toEqual([[''], null]);
    choose('william');
    expect([calls.slice(1), choice()]).toEqual([['william', 'walk:william', '/play/grind'], { mapId: 'map_town', mode: 'town' }]);
  });
});
