import { prefightRoutine, showcaseIndex, showcaseLoadout, showcaseSides, type ShowcaseFighter } from './prep-showcase';

const COLORS = ['yellow', 'green', 'white', 'black', 'purple', 'brown', 'blue', 'red'];
const roster: ShowcaseFighter[] = COLORS.flatMap((team) => [0, 1, 2, 3, 4].map((i) => ({ id: `${team}-${i}`, name: `${team} ${i}`, team })));
const items: Record<string, { weaponType?: string }> = {
  equip_greatsword_t1: { weaponType: 'greatsword' }, equip_bow_t1: { weaponType: 'bow' }, equip_sword_t3: { weaponType: 'sword' }, equip_shield_t2: { weaponType: 'shield' }, equip_knife: { weaponType: 'dagger' },
};
const item = (id: string) => items[id];

describe('prep showcase', () => {
  it('puts the first four teams on the left and the last four on the right, in bracket order', () => {
    const [left, right] = showcaseSides([...roster, { id: 'lord', name: 'Lord', team: 'idle-lords' }], COLORS);
    expect(left.length).toBe(20);
    expect(right.length).toBe(20);
    expect(left[0].id).toBe('yellow-0');
    expect(left[19].id).toBe('black-4');
    expect(right[0].id).toBe('purple-0');
    expect([...left, ...right].some((f) => f.team === 'idle-lords')).toBeFalse();
  });

  it('shows each fighter for 5 s, counted from the start of the 100 s preparation', () => {
    const deadline = 1_000_000;
    expect(showcaseIndex(20, deadline, deadline - 100_000)).toEqual({ index: 0, slotStartMs: deadline - 100_000 });
    expect(showcaseIndex(20, deadline, deadline - 99_000).index).toBe(0);
    expect(showcaseIndex(20, deadline, deadline - 68_500)).toEqual({ index: 6, slotStartMs: deadline - 70_000 });
    expect(showcaseIndex(20, deadline, deadline + 5_000).index).toBe(19);
    expect(showcaseIndex(15, deadline, deadline - 20_000).index).toBe(16 % 15);
    expect(showcaseIndex(0, deadline, deadline - 20_000).index).toBe(-1);
  });

  it('shows an ally with their own gear, and an opponent with a plain weapon of their main mastery', () => {
    const ally = showcaseLoadout({ id: 'a', name: 'A', team: 'red', gear: [{ slot: 'mainHand', itemId: 'equip_sword_t3' }, { slot: 'offHand', itemId: 'equip_shield_t2' }, { slot: 'body', itemId: 'equip_body_phys_t3' }] }, item);
    expect(ally.equipment).toEqual({ mainHand: 'equip_sword_t3', offHand: 'equip_shield_t2', body: 'equip_body_phys_t3' });
    expect(ally.hands).toEqual({ main: 'sword', off: 'shield' });
    expect(ally.weapon).toBe('sword');
    const foe = showcaseLoadout({ id: 'b', name: 'B', team: 'blue', main: ['shield', 'greatsword'] }, item);
    expect(foe.equipment).toEqual({ mainHand: 'equip_greatsword_t1' });
    expect(foe.hands).toEqual({ main: 'greatsword', off: null });
    const novice = showcaseLoadout({ id: 'c', name: 'C', team: 'blue', main: [] }, item);
    expect(novice).toEqual({ equipment: {}, hands: { main: null, off: null }, weapon: null });
  });

  it('dresses an opponent in their draw-time gear; real gear wins over it; with neither it falls back to a plain weapon', () => {
    const showcaseGear = [{ slot: 'body', itemId: 'equip_body_magic_t1' }, { slot: 'mainHand', itemId: 'equip_knife' }];
    const foe = showcaseLoadout({ id: 'b', name: 'B', team: 'blue', main: ['greatsword'], showcaseGear }, item);
    expect(foe.equipment.body).toBe('equip_body_magic_t1');
    expect(foe.hands.main).toBe('dagger');
    const both = showcaseLoadout({ id: 'a', name: 'A', team: 'red', gear: [{ slot: 'mainHand', itemId: 'equip_sword_t3' }], showcaseGear }, item);
    expect(both.equipment).toEqual({ mainHand: 'equip_sword_t3' });
    const none = showcaseLoadout({ id: 'c', name: 'C', team: 'blue', main: ['greatsword'], showcaseGear: [] }, item);
    expect(none.equipment).toEqual({ mainHand: 'equip_greatsword_t1' });
  });

  it('gives every weapon its own pre-fight routine, inside one 5 s slot', () => {
    const start = 5_000_000;
    const blade = prefightRoutine('greatsword', start, 3);
    expect(blade(start + 500).oneShot?.clip).toBe('Gather');
    expect(blade(start + 2550).oneShot?.clip).toBe('Attack');
    expect(blade(start + 3900).oneShot?.clip).toBe('Attack');
    expect(blade(start + 4990).oneShot).toBeUndefined();
    const staff = prefightRoutine('staff', start, 3);
    expect(staff(start + 1500).cast).toEqual({ startedAtMs: start + 750, endsAtMs: start + 3000 });
    expect(staff(start + 3500).cast).toBeUndefined();
    const bow = prefightRoutine('bow', start, 3);
    expect(bow(start + 1300).oneShot?.clip).toBe('Attack');
    expect(prefightRoutine(null, start, 3)(start + 3000).base).toBe('Dance');
  });
});
