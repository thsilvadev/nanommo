import { LevelUp, LevelUpStore } from './level-up.store';

describe('LevelUpStore', () => {
  let store: LevelUpStore, heard: LevelUp[];
  beforeEach(() => { store = new LevelUpStore(); heard = []; store.happened$.subscribe((one) => heard.push(one)); });

  it('says nothing about a level it sees for the first time', () => {
    store.observe([{ characterId: 'me', level: 7 }, { characterId: 'ana', level: 3 }]);
    expect(heard).toEqual([]);
  });

  it('tells once of each level up, whichever list brings it first', () => {
    store.observe([{ characterId: 'me', level: 7 }, { characterId: 'ana', level: 3 }]);
    store.observe([{ characterId: 'me', level: 8 }]);
    store.observe([{ characterId: 'me', level: 8 }, { characterId: 'ana', level: 5 }]);
    expect(heard).toEqual([{ characterId: 'me', level: 8 }, { characterId: 'ana', level: 5 }]);
  });

  it('is not fooled by an old answer that arrives late, nor by a row without a level', () => {
    for (const level of [7, 8, 7, 8, undefined]) store.observe([{ characterId: 'me', level }]);
    expect(heard.length).toBe(1);
  });
});
