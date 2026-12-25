import { gambitLineWarning } from './gambit-line-warning';
import { InventoryGrid } from '../play/components';

describe('Deadly Poison in the Gambit and the bag', () => {
  const skill = { id: 'venom_blade', category: 'dagger', kind: 'active', effect: { type: 'weapon_poison', requiresItemId: 'deadly_poison' } };
  const line: any = { action: { id: 'use_skill', params: { skillId: 'venom_blade' } } };
  const ctx = (stock?: Record<string, number>) => ({ skills: [skill], items: [], mastery: [{ weaponType: 'dagger', skillRanks: { venom_blade: 1 } }], equippedWeaponTypes: ['dagger'], stock });

  it('warns on a Venom Blade line when there is no Deadly Poison left', () => {
    expect(gambitLineWarning(line, ctx({}))).toContain('out of stock');
    expect(gambitLineWarning(line, ctx({ deadly_poison: 1 }))).toBe('');
    expect(gambitLineWarning(line, ctx())).toBe('');
  });

  it('offers no Use for an item that only works on a foe', () => {
    const canUse = (definition: any) => InventoryGrid.prototype.canUse.call({ itemDefinition: () => definition }, {});
    expect(canUse({ type: 'consumable', effect: { foeOnly: true } })).toBeFalse();
    expect(canUse({ type: 'consumable', effect: {} })).toBeTrue();
  });
});
