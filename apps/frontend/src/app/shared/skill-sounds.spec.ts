import { GameAudioService } from './game-audio.service';

/** What was heard before the sounds became data (2026-12-24): [sound, ms after the event]. It must not change. */
const TODAY: Record<string, Array<[string, number]>> = {
  power_strike: [['power_strike', 0]],
  heavy_swing: [['heavy_swing_whoosh', 0], ['heavy_swing_impact', 120]],
  blinkstrike: [['blinkstrike', 0]],
  violent_shot: [['violent_shot_release', 0], ['violent_shot_hit', 250]],
  fire_blast: [['fire_blast_impact', 0], ['fire_blast_explosion', 90]],
  light_of_heaven: [['light_of_heaven', 0]],
  wisp_flow: [['wisp_flow', 0]],
  war_cry: [['war_cry', 0]],
  magic_barrier: [['magic_barrier', 0]],
};

describe('skill sounds as data', () => {
  let audio: GameAudioService;
  let heard: Array<[string, number]>;
  let now = 0;
  beforeEach(() => {
    localStorage.clear();
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(1_000_000));
    now = 0;
    heard = [];
    audio = new GameAudioService();
    spyOn(audio, 'play').and.callFake((name: string) => { heard.push([name, now]); });
  });
  afterEach(() => { audio.destroy(); jasmine.clock().uninstall(); });

  const event = (e: Record<string, unknown>) => (audio as any).playBattleEvent(e, { log: { header: { characterSnapshot: { equippedWeaponTypes: ['sword'] } } } });
  const run = (ms: number) => { for (let i = 0; i < ms; i += 10) { now += 10; jasmine.clock().tick(10); } };

  for (const [skillId, layers] of Object.entries(TODAY)) {
    it(`${skillId} sounds as it did`, () => {
      event({ actor: 'character', action: 'use_skill', skillId, target: 'monster', hit: true, damage: 10 });
      run(400);
      expect(heard).toEqual(layers);
    });
  }

  it('every sound of today still comes from the same file', () => {
    const file = (name: string) => (audio as any).fileName(name);
    for (const [name] of Object.values(TODAY).flat()) expect(file(name)).toBe(`tournament/skills/${name}.webm`);
    expect(file('burn')).toBe('tournament/skills/burn.webm');
    expect(file('poisonApply')).toBe('poisonApply.mp3');
    expect(file('heal')).toBe('new_packs/7/heal.mp3');
    expect(file('pot_shatter')).toBe('new_packs/7/potShatter.wav');
    expect(file('sword_hit_1')).toBe('sword_hit_1.wav');
  });

  it('a skill whose own sound is not made yet still sounds like the blow it is', () => {
    const borrowed = [{ sound: 'bash', delayMs: 0, on: 'impact' as const, placeholder: true as const }];
    audio.sounds = { ...audio.sounds, skills: { execute: borrowed, hunters_mark: borrowed } };
    event({ actor: 'character', action: 'use_skill', skillId: 'execute', target: 'monster', hit: true, damage: 10 });
    event({ actor: 'character', action: 'use_skill', skillId: 'hunters_mark', target: 'monster', hit: true, damage: 0 });
    run(400);
    expect(heard).toEqual([['sword_hit_1', 0]]);
  });

  it('Magic Barrier is heard soaking a hit up and breaking, not running out or falling with its holder', () => {
    const at = (tick: number, left: number | null, hp = 100) => (audio as any).playBarriers({ tick, actorStates: { me: { hp, statusEffects: left === null ? [] : [{ type: 'magic_barrier', absorbRemaining: left, expiresAtTick: 50 }] } } }, 'b1');
    at(1, 100); at(2, 100); expect(heard).toEqual([]);
    at(3, 60); at(3, 60); at(4, null);
    expect(heard.map(([sound]) => sound)).toEqual(['barrier_absorb', 'barrier_break']);
    heard = []; at(10, 100); at(50, null); at(20, 100); at(21, null, 0);
    expect(heard).toEqual([]);
  });

  it('Arcane Dynamo is heard when it gives SP back, once for a burst of hits', () => {
    const refund = () => event({ actor: 'character', action: 'sp_refund', target: 'character' });
    refund(); refund(); run(10);
    expect(heard.map(([sound]) => sound)).toEqual(['arcane_dynamo']);
  });

  it('poison and burn sound as they did, and the silk pull has its own', () => {
    event({ actor: 'monster', action: 'status_applied', status: 'poison', target: 'character' });
    event({ actor: 'character', action: 'status_applied', status: 'burn', target: 'monster' });
    event({ actor: 'monster', action: 'move', reason: 'pull', target: 'character' });
    event({ actor: 'character', action: 'status_applied', status: 'stun', target: 'monster' });
    run(400);
    expect(heard.map(([sound]) => sound)).toEqual(['poisonApply', 'burn', 'silk_pull']);
  });
});
