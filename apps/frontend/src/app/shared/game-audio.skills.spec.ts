import { GameAudioService } from './game-audio.service';
import { MAX_BATTLE_VOICES } from './battle-voices';
import { SoundLayer } from './skill-sounds';

/** The table is the spec's own: the real entries change as sounds are made. */
const layer = (sound: string, on: SoundLayer['on'], delayMs = 0, placeholder = false) =>
  ({ sound, on, delayMs, ...(placeholder ? { placeholder: true as const } : {}) }) as SoundLayer;

const TABLE = {
  skills: {
    blizzard: [layer('wisp_flow', 'loop'), layer('light_hit_1', 'impact')],
    whirlwind: [layer('heavy_swing_whoosh', 'loop')],
    piercing_shot: [layer('violent_shot_release', 'release'), layer('wisp_flow', 'loop'), layer('arrow_hit_1', 'impact'), layer('respec', 'end')],
    fire_ball: [layer('burn', 'cast'), layer('fire_hit_1', 'impact')],
    war_cry: [layer('war_cry', 'cast')],
    essence_ground_slam: [layer('power_strike', 'impact')],
    monster_skill_stun: [layer('heal', 'impact')],
    shield_charge: [layer('bash', 'impact', 0, true)],
    elemental_infusion: [layer('magic_barrier', 'cast')],
    necromastery: [layer('respec', 'impact')],
  },
  statuses: { rally: [layer('war_cry', 'cast')], poison: [layer('poisonApply', 'impact')], stun: [layer('bash', 'impact', 0, true)] },
  moments: {
    soul_captured: [layer('light_hit_1', 'impact')], servant_fell: [layer('enemy_hit_2', 'impact')], riposte_parry: [layer('sword_hit_1', 'impact')],
    execute_fail: [layer('hand_hit_1', 'impact')], infusion_fire: [layer('fire_hit_2', 'cast')], bandit_flee: [layer('flee', 'impact')],
    monster_greater_poison: [layer('eGem', 'impact')], essence_found: [layer('refineSuccess', 'impact')], essence_split: [layer('pot_shatter', 'impact', 0, true)],
  },
};

describe('GameAudioService skills, loops and voices', () => {
  const START = 1_000_000;
  let audio: GameAudioService;
  let made: Array<{ file: string; el: HTMLAudioElement }>;
  let paused: Set<HTMLMediaElement>;
  let now: number;

  beforeEach(() => {
    localStorage.clear();
    jasmine.clock().install();
    now = START;
    jasmine.clock().mockDate(new Date(now));
    made = [];
    paused = new Set();
    spyOn(HTMLMediaElement.prototype, 'play').and.callFake(function (this: HTMLAudioElement) {
      made.push({ file: this.src.split('/assets/sounds/')[1], el: this });
      return Promise.resolve();
    });
    spyOn(HTMLMediaElement.prototype, 'pause').and.callFake(function (this: HTMLMediaElement) { paused.add(this); });
    audio = new GameAudioService();
    audio.sounds = TABLE;
  });
  afterEach(() => { audio.destroy(); jasmine.clock().uninstall(); });

  const heard = () => made.map(({ file }) => file.replace(/^.*\//, '').replace(/\.\w+$/, ''));
  const live = () => audio.liveLoops();
  const ev = (tick: number, actorId: string, action: string, targetIds: string[] = [], payload: Record<string, unknown> = {}) => ({ tick, actorId, action, targetIds, payload });
  const actor = (id: string, kind = 'character') => ({ id, kind, team: kind === 'character' ? 'a' : 'b' });
  const ACTORS = [actor('me'), actor('ally'), actor('ally2'), actor('foe', 'monster'), actor('foe2', 'monster')];
  const view = (events: any[], id = 'shared-1', endMs = 60_000) => ({
    id, startAt: new Date(START).toISOString(), endAt: new Date(START + endMs).toISOString(),
    snapshot: { tickDurationMs: 500, actors: ACTORS }, log: { events },
  });
  let battle: any;
  const share = (events: any[], selfWeapons: string[] = ['sword']) => {
    battle = view(events);
    (audio as any).shared = { battle: () => battle, selfId: () => 'me', selfWeaponTypes: () => selfWeapons };
  };
  /** The party poll at `tick` of the battle. */
  const at = (tick: number) => {
    now = START + tick * 500;
    jasmine.clock().mockDate(new Date(now));
    (audio as any).updateSharedBattleAudio(now);
  };
  const channel = (who = 'me', skillId = 'blizzard', start = 1, end?: number, cause = 'done') => [
    ev(start, who, 'use_skill', ['foe'], { skillId }),
    ev(start, who, 'channel_start', ['foe'], { skillId, groundId: 1, endsAtTick: start + 10 }),
    ...(end === undefined ? [] : [ev(end, who, 'channel_end', [who], { skillId, groundId: 1, cause })]),
  ];

  it('holds a channel with a loop from channel_start to channel_end', () => {
    share(channel('me', 'blizzard', 1, 6));
    at(0); at(1);
    expect(live()).toBe(1);
    expect(made[0].el.loop).toBeTrue();
    expect(heard()).toEqual(['wisp_flow']);
    at(5);
    expect(live()).toBe(1);
    at(6);
    expect(live()).toBe(0);
    expect(paused.has(made[0].el)).toBeTrue();
  });

  it('gives a blizzard blast one hit, however many it reaches', () => {
    const splash = (tick: number, target: string) => ev(tick, 'me', 'splash', [target], { skillId: 'blizzard', groundId: 1, damage: 5, hit: true });
    share([...channel('me', 'blizzard', 1), splash(3, 'foe'), splash(3, 'foe2'), splash(5, 'foe'), splash(5, 'foe2')]);
    at(0); at(1); at(3); at(5);
    expect(heard().filter((s) => s === 'light_hit_1').length).toBe(2);
  });

  it('gives an area skill one sound per cast, and none to a skill that is not held for its splashes', () => {
    share([ev(1, 'me', 'use_skill', ['foe'], { skillId: 'essence_ground_slam', damage: 9, hit: true }),
      ev(1, 'me', 'splash', ['foe2'], { skillId: 'essence_ground_slam', damage: 9, hit: true })]);
    at(0); at(1);
    expect(heard()).toEqual(['power_strike']);
  });

  it('flies the arrow from projectile_start to projectile_end, with a hit on each foe it meets', () => {
    share([
      ev(1, 'me', 'use_skill', ['foe'], { skillId: 'piercing_shot', damage: 0, hit: true }),
      ev(1, 'me', 'projectile_start', [], { skillId: 'piercing_shot', projectileId: 7 }),
      ev(2, 'me', 'splash', ['foe'], { skillId: 'piercing_shot', projectileId: 7, damage: 4, hit: true }),
      ev(3, 'me', 'splash', ['foe2'], { skillId: 'piercing_shot', projectileId: 7, damage: 4, hit: true }),
      ev(4, 'me', 'projectile_end', [], { skillId: 'piercing_shot', projectileId: 7 }),
    ]);
    at(0); at(1);
    expect(heard()).toEqual(['violent_shot_release', 'wisp_flow']);
    expect(live()).toBe(1);
    at(2); at(3);
    expect(live()).toBe(1);
    at(4);
    expect(live()).toBe(0);
    expect(heard()).toEqual(['violent_shot_release', 'wisp_flow', 'arrow_hit_1', 'arrow_hit_1', 'respec']);
  });

  it('stops the loop when its caster falls', () => {
    share([...channel(), ev(3, 'me', 'ko', ['me'], { type: 'lifecycle' })]);
    at(0); at(1);
    expect(live()).toBe(1);
    at(3);
    expect(live()).toBe(0);
  });

  it('stops the loop at the end of the fight, when the battle goes away and when another begins', () => {
    share(channel());
    at(0); at(1);
    at(120);
    expect(live()).toBe(0);
    share(channel()); battle.id = 'shared-2';
    at(1);
    expect(live()).toBe(1);
    battle = null;
    at(2);
    expect(live()).toBe(0);
    share(channel()); battle.id = 'shared-3';
    at(2);
    expect(live()).toBe(1);
    battle = view([], 'shared-4');
    at(3);
    expect(live()).toBe(0);
  });

  it('stops the loop on mute, on effects off, on leaving the arena and on destroy', () => {
    const ways = [() => audio.toggleMute(), () => audio.toggleMute('effects'), () => audio.setVolume(0, 'effects'), () => audio.stopLoops(), () => audio.destroy()];
    ways.forEach((stop, i) => {
      localStorage.clear();
      audio.muted.set(false); audio.effectsMuted.set(false); audio.volume.set(0.7); audio.effectsVolume.set(1);
      share(channel()); battle.id = `b${i}`;
      at(1);
      expect(live()).toBe(1);
      stop();
      expect(live()).toBe(0);
    });
  });

  it('starts no loop while muted', () => {
    audio.toggleMute();
    share(channel());
    at(0); at(1);
    expect(live()).toBe(0);
    expect(made).toEqual([]);
  });

  it('turns a running loop down with the effects volume', () => {
    share(channel());
    at(0); at(1);
    audio.setVolume(0.5, 'effects');
    expect(made[0].el.volume).toBeCloseTo(0.7 * 0.5);
  });

  it('stops the loops when the character leaves the map', () => {
    let mapId = 'map_a';
    share(channel());
    audio.start({ character: () => ({ currentMapId: mapId, level: 1 }) }, {}, {}, null, (audio as any).shared);
    const tick = () => { jasmine.clock().tick(100); };
    now = START + 500; jasmine.clock().mockDate(new Date(now));
    tick();
    expect(live()).toBe(1);
    mapId = 'map_b';
    tick();
    expect(live()).toBe(0);
  });

  it('joining in the middle plays nothing from before, but the channel still running is heard', () => {
    share([ev(1, 'me', 'use_skill', ['foe'], { skillId: 'war_cry' }), ev(1, 'ally', 'status_apply', ['me'], { statusId: 'rally' }),
      ...channel('ally', 'whirlwind', 2), ...channel('foe', 'whirlwind', 2, 4), ev(2, 'me', 'projectile_start', [], { skillId: 'piercing_shot', projectileId: 1 })]);
    at(8);
    expect(heard()).toEqual(['heavy_swing_whoosh']);
    expect(live()).toBe(1);
  });

  it('plays a cast layer as the casting starts and the rest as it resolves', () => {
    share([ev(1, 'me', 'cast_start', ['foe'], { skillId: 'fire_ball' }), ev(5, 'me', 'use_skill', ['foe'], { skillId: 'fire_ball', damage: 9, hit: true })]);
    at(0); at(1);
    expect(heard()).toEqual(['burn']);
    at(5);
    expect(heard()).toEqual(['burn', 'fire_hit_1']);
  });

  it('plays the skill of whoever casts it: monster, essence and ally', () => {
    share([ev(1, 'foe', 'use_skill', ['me'], { skillId: 'monster_skill_stun', damage: 9, hit: true }),
      ev(1, 'ally', 'use_skill', ['ally'], { skillId: 'war_cry' })]);
    at(0); at(1);
    expect(heard()).toEqual(['heal', 'war_cry']);
  });

  it('keeps today\'s sound for a placeholder layer', () => {
    share([ev(1, 'me', 'use_skill', ['foe'], { skillId: 'shield_charge', damage: 9, hit: true }),
      ev(1, 'me', 'status_apply', ['foe'], { statusId: 'stun' })]);
    at(0); at(1);
    expect(heard()).toEqual(['sword_hit_1']);
  });

  it('plays a status as it is first applied, not on a refresh or a tick, and again once it has ended', () => {
    const apply = (tick: number, target = 'me') => ev(tick, 'ally', 'status_apply', [target], { statusId: 'rally' });
    share([apply(1), apply(3), apply(5, 'ally'), ev(7, 'me', 'status_expire', ['me'], { statusId: 'rally' }), apply(9)]);
    at(0); at(1); at(3);
    expect(heard()).toEqual(['war_cry']);
    at(5);
    expect(heard().length).toBe(2);
    at(9);
    expect(heard().length).toBe(3);
  });

  it('plays the moments of a battle, each instead of what it replaces', () => {
    share([
      ev(1, 'me', 'use_skill', ['foe'], { skillId: 'necromastery', reaction: true }),
      ev(3, 'servant:me', 'ko', ['servant:me'], {}),
      ev(5, 'me', 'attack', ['foe'], { parried: true, damage: 0, hit: true }),
      ev(7, 'me', 'cast_fizzle', ['foe'], { skillId: 'execute' }),
      ev(9, 'me', 'use_skill', ['me'], { skillId: 'elemental_infusion', infusedElement: 'fire' }),
      ev(11, 'foe', 'flee_start', ['foe'], {}), ev(13, 'foe', 'flee_success', ['foe'], {}),
      ev(15, 'foe', 'status_apply', ['me'], { statusId: 'poison', sourceSkillId: 'monster_skill_greater_poison' }),
    ]);
    for (let tick = 0; tick <= 15; tick++) at(tick);
    expect(heard()).toEqual(['light_hit_1', 'enemy_hit_2', 'sword_hit_1', 'hand_hit_1', 'fire_hit_2', 'flee', 'eGem']);
  });

  it('adds the critical hit to the sound of the weapon, and gives a miss its own, once for an area', () => {
    audio.sounds = { ...TABLE, moments: { ...TABLE.moments, critical_hit: [layer('respec', 'impact')], attack_missed: [layer('heal', 'impact')] } };
    const blow = (tick: number, target: string, extra: object) => ev(tick, 'me', 'attack', [target], { damage: 9, hit: true, ...extra });
    share([blow(1, 'foe', { crit: true }), blow(3, 'foe', { hit: false, damage: 0 }), blow(5, 'foe', { hit: false, damage: 0 }), blow(5, 'foe2', { hit: false, damage: 0 }), blow(7, 'foe', { immune: true, hit: false, damage: 0 })]);
    at(0); at(1);
    expect(heard()).toEqual(['respec', 'sword_hit_1']);
    at(3);
    expect(heard().slice(2)).toEqual(['heal']);
    at(5); at(7);
    expect(heard().slice(3)).toEqual(['heal']);
  });

  it('plays a moment on request only once its sound is made', () => {
    expect(audio.playMoment('essence_split')).toBeFalse();
    expect(audio.playMoment('essence_found')).toBeTrue();
    expect(heard()).toEqual(['refineSuccess']);
  });

  it('plays the essence found once for a won battle that dropped one', () => {
    const resolved = { entryId: 'e1', drops: [{ itemId: 'essence_slime' }, { itemId: 'essence_slime' }] };
    (audio as any).updateResolvedAudio({ lastResolved: () => resolved });
    (audio as any).updateResolvedAudio({ lastResolved: () => resolved });
    expect(heard()).toEqual(['refineSuccess']);
  });

  describe('voices', () => {
    const crowd = (n: number) => Array.from({ length: n }, () => ev(1, 'ally', 'attack', ['foe2'], { damage: 3, hit: true }));
    const sounding = () => made.filter(({ el }) => !paused.has(el));

    it('keeps at most eight battle sounds, the oldest of the least important giving way', () => {
      share([...crowd(8), ev(1, 'me', 'attack', ['foe'], { damage: 3, hit: true })]);
      at(0); at(1);
      expect(MAX_BATTLE_VOICES).toBe(8);
      expect(sounding().length).toBe(8);
      expect(paused.has(made[0].el)).toBeTrue();
      expect(made.length).toBe(9);
    });

    it('drops a new sound that matters less than all that is playing', () => {
      share([...Array.from({ length: 8 }, () => ev(1, 'me', 'attack', ['foe'], { damage: 3, hit: true })), ...crowd(1)]);
      at(0); at(1);
      expect(made.length).toBe(8);
      expect(paused.size).toBe(0);
    });

    it('ranks own, then target, then party, then others', () => {
      share([ev(1, 'me', 'attack', ['foe'], { damage: 3, hit: true }),
        ev(2, 'foe2', 'use_skill', ['ally2'], { skillId: 'monster_skill_stun' }),
        ev(2, 'ally', 'use_skill', ['ally'], { skillId: 'war_cry' }),
        ev(2, 'foe', 'use_skill', ['ally'], { skillId: 'essence_ground_slam' })]);
      for (let tick = 0; tick <= 2; tick++) at(tick);
      for (let i = 0; i < 4; i++) (audio as any).voiced(3, () => audio.play('respec'));
      // Full. One more of my own each time takes, in this order: the stranger's, the ally's, the target's.
      const gone = () => [...paused].map((el) => made.find((m) => m.el === el)!.file.replace(/^.*\//, '').replace(/\.\w+$/, ''));
      for (let i = 0; i < 4; i++) (audio as any).voiced(3, () => audio.play('respec'));
      expect(gone()).toEqual(['heal', 'war_cry', 'power_strike', 'sword_hit_1']);
    });

    it('never drops a loop of the player\'s own character', () => {
      share([...channel('me', 'whirlwind'), ...Array.from({ length: 10 }, () => ev(2, 'me', 'attack', ['foe'], { damage: 3, hit: true }))]);
      at(0); at(1); at(2);
      expect(live()).toBe(1);
      expect(sounding().length).toBe(8);
    });

    it('frees a place when a sound ends, and leaves interface sounds out of the count', () => {
      share(crowd(8));
      at(0); at(1);
      audio.play('respec');
      expect(paused.size).toBe(0);
      made[0].el.dispatchEvent(new Event('ended'));
      (audio as any).voiced(0, () => audio.play('respec'));
      expect(paused.size).toBe(0);
    });
  });

  describe('solo battles', () => {
    const entry = (events: any[], extra: Record<string, unknown> = {}) => ({
      id: 'entry-1', startAt: new Date(START).toISOString(), endAt: new Date(START + 60_000).toISOString(), tickDurationMs: 500, ...extra,
      log: { events: [], v2Events: events, header: { characterSnapshot: { equippedWeaponTypes: ['sword'] }, v2Input: { actors: [actor('char'), actor('foe', 'monster')] } } },
    });
    let active: any;
    const solo = (tick: number) => { jasmine.clock().mockDate(new Date(START + tick * 500)); (audio as any).updateBattleAudio({ active: () => active }); };

    it('reads the battle\'s own V2 log: the channel is held and let go', () => {
      active = entry(channel('char', 'whirlwind', 1, 5));
      solo(0); solo(1);
      expect(live()).toBe(1);
      solo(5);
      expect(live()).toBe(0);
    });

    it('stops the loop when the fight is over, fled or gone', () => {
      for (const [i, end] of [() => solo(120), () => { active = entry([], { id: 'x', startAt: new Date(START + 90_000).toISOString() }); solo(2); },
        () => { active = null; solo(2); }, () => { active = { ...active, cancelledAt: new Date(START + 600).toISOString() }; solo(2); }].entries()) {
        active = { ...entry(channel('char', 'whirlwind')), id: `entry-${i}` };
        solo(1);
        expect(live()).toBe(1);
        end();
        expect(live()).toBe(0);
      }
    });
  });

  describe('tournament', () => {
    const arena = (events: any[], id = 'match-1') => ({ id, startAtMs: START, endAtMs: START + 30_000, tickMs: 500, events, selfId: 'me' });

    it('holds a fighter\'s channel until it ends, the match ends or the spectator leaves', () => {
      const events = channel('a', 'whirlwind', 1, 9);
      audio.setTournamentEffectsActive(true);
      audio.syncTournamentLoops(arena(events) as any, START + 500);
      expect(live()).toBe(1);
      // The channel_end was too old to be handed over (a hidden tab): the log still stops it.
      audio.syncTournamentLoops(arena(events) as any, START + 9_000);
      expect(live()).toBe(0);
      audio.syncTournamentLoops(arena(channel('a', 'whirlwind'), 'match-2') as any, START + 500);
      expect(live()).toBe(1);
      audio.syncTournamentLoops(arena(channel('a', 'whirlwind'), 'match-2') as any, START + 30_000);
      expect(live()).toBe(0);
      audio.syncTournamentLoops(arena(channel('a', 'whirlwind'), 'match-3') as any, START + 500);
      audio.setTournamentEffectsActive(false);
      expect(live()).toBe(0);
    });

    it('starts the loop from the event of the match', () => {
      audio.setTournamentEffectsActive(true);
      audio.playTournamentEvent(ev(1, 'a', 'channel_start', ['b'], { skillId: 'whirlwind' }), [], 'match-1');
      expect(live()).toBe(1);
      audio.playTournamentEvent(ev(2, 'a', 'channel_end', ['a'], { skillId: 'whirlwind', cause: 'stun' }), [], 'match-1');
      expect(live()).toBe(0);
    });
  });

  it('never throws when audio is blocked or missing', () => {
    (HTMLMediaElement.prototype.play as jasmine.Spy).and.returnValue(Promise.reject(new Error('NotAllowedError')));
    share([...channel(), ev(2, 'me', 'attack', ['foe'], { damage: 3, hit: true })]);
    expect(() => { at(0); at(1); at(2); audio.stopLoops(); }).not.toThrow();
    spyOn(window, 'Audio').and.throwError('no audio');
    share(channel()); battle.id = 'other';
    expect(() => { at(1); at(2); audio.play('levelUp'); audio.preview(TABLE.skills.piercing_shot); jasmine.clock().tick(5_000); }).not.toThrow();
    expect(live()).toBe(0);
  });

  it('can play a skill for listening, placeholders and loop included', () => {
    audio.preview(TABLE.skills.piercing_shot, 1_000);
    jasmine.clock().tick(1);
    expect(live()).toBe(1);
    jasmine.clock().tick(2_000);
    expect(live()).toBe(0);
    expect(heard()).toEqual(['violent_shot_release', 'wisp_flow', 'arrow_hit_1', 'respec']);
  });
});
