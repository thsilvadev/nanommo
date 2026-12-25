import { CharacterSummary } from './components';

describe('CharacterSummary paper-doll layout', () => {
  const createSummary = (dominantHand: 'left' | 'right'): CharacterSummary => {
    const summary = Object.create(CharacterSummary.prototype) as CharacterSummary;
    Object.defineProperty(summary, 'character', {
      value: { character: () => ({ dominantHand }) },
    });
    summary.slots = [
      { key: 'head', label: 'Head', icon: '' },
      { key: 'body', label: 'Body', icon: '' },
      { key: 'mainHand', label: 'Main Hand', icon: '' },
      { key: 'offHand', label: 'Off Hand', icon: '' },
      { key: 'shoes', label: 'Shoes', icon: '' },
      { key: 'cape', label: 'Cape', icon: '' },
      { key: 'accessoryLeft', label: 'Ring', icon: '' },
      { key: 'accessoryRight', label: 'Ring', icon: '' },
    ];
    return summary;
  };

  it('places the main hand in the physical right-hand position for right-handed characters', () => {
    const summary = createSummary('right');

    expect(summary.leftEquipmentSlots.map(slot => slot.key))
      .toEqual(['head', 'mainHand', 'cape', 'accessoryLeft']);
    expect(summary.rightEquipmentSlots.map(slot => slot.key))
      .toEqual(['body', 'offHand', 'shoes', 'accessoryRight']);
    expect(summary.isMirroredHandSlot('mainHand')).toBeFalse();
    expect(summary.isMirroredHandSlot('offHand')).toBeTrue();
    expect(summary.isMirroredHandSlot('head')).toBeFalse();
    expect(summary.isMirroredHandSlot('body')).toBeFalse();
    expect(summary.isMirroredHandSlot('shoes')).toBeFalse();
    expect(summary.isMirroredHandSlot('cape')).toBeFalse();
  });

  it('places the main hand in the physical left-hand position for left-handed characters', () => {
    const summary = createSummary('left');

    expect(summary.leftEquipmentSlots.map(slot => slot.key))
      .toEqual(['head', 'offHand', 'cape', 'accessoryLeft']);
    expect(summary.rightEquipmentSlots.map(slot => slot.key))
      .toEqual(['body', 'mainHand', 'shoes', 'accessoryRight']);
    expect(summary.isMirroredHandSlot('mainHand')).toBeTrue();
    expect(summary.isMirroredHandSlot('offHand')).toBeFalse();
  });

  it('shows the 3D portrait only once it has loaded, and the initial otherwise', () => {
    const summary = createSummary('right');
    const state = (model: boolean, loaded: boolean, failed: boolean) => {
      Object.defineProperty(summary, 'portrait', { value: () => (model ? { sex: 'male' } : null), configurable: true });
      (summary as any).portraitLoaded = () => loaded;
      (summary as any).portraitFailed = () => failed;
      return summary.showPortraitInitial();
    };
    expect(state(false, false, false)).toBeTrue();
    expect(state(true, false, false)).toBeTrue();
    expect(state(true, true, false)).toBeFalse();
    expect(state(true, true, true)).toBeTrue();
  });

  it('locks Auto Feed only while it is off and the character never cooked', () => {
    const locked = (autoFeed: boolean, cookingXp?: number) => {
      const summary = Object.create(CharacterSummary.prototype) as CharacterSummary;
      Object.defineProperty(summary, 'character', { value: { character: () => ({ autoFeed, cookingXp }) } });
      return summary.autoFeedLocked();
    };
    expect(locked(false, 0)).toBeTrue();
    expect(locked(false, undefined)).toBeTrue();
    expect(locked(false, 5)).toBeFalse();
    expect(locked(true, 0)).toBeFalse();
  });

  it('puts the Auto Feed switch back when the server refuses it', async () => {
    const summary = Object.create(CharacterSummary.prototype) as CharacterSummary;
    Object.defineProperty(summary, 'character', {
      value: {
        character: () => ({ autoFeed: false, cookingXp: 5 }),
        setAutoFeed: () => Promise.reject({ status: 403, error: { code: 'AUTO_FEED_LOCKED' } }),
      },
    });
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = true;

    await summary.toggleAutoFeed({ target: input } as unknown as Event);

    expect(input.checked).toBeFalse();
  });
});

