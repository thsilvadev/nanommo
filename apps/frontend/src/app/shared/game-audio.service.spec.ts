import { DOUBLE_HIT_GAP_MS, GameAudioService } from './game-audio.service';
import { SOLO_V2_ENTRY } from '../features/play/arena/fixtures/solo-v2.fixture';

describe('GameAudioService battle event routing', () => {
  let audio: GameAudioService;
  beforeEach(() => {
    localStorage.clear();
    audio = new GameAudioService();
    spyOn(audio, 'play');
  });

  afterEach(() => {
    audio.destroy();
  });

  it('varies the monster incoming-hit effect only for monster-to-character damage', () => {
    const event = { actor: 'monster', action: 'attack', target: 'character', hit: true, damage: 12 };
    (audio as any).playBattleEvent(event, { log: { header: {} } });
    (audio as any).playBattleEvent(event, { log: { header: {} } });
    expect(audio.play).toHaveBeenCalledWith('enemy_hit_1');
    expect(audio.play).toHaveBeenCalledWith('enemy_hit_2');
  });

  it('does not route character damage to a future PvP opponent through monster-hit audio', () => {
    (audio as any).playBattleEvent({ actor: 'character', action: 'attack', target: 'opponent', hit: true, damage: 12 }, { log: { header: {} } });
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('uses the fighter weapon from either team and cancels pending effects when the spectator leaves', () => {
    jasmine.clock().install();
    try {
      audio.setTournamentEffectsActive(true);
      audio.playTournamentEvent({ action: 'attack', payload: { hit: true, damage: 20, damageComponents: [10, 10] } }, ['bow']);
      expect(audio.play).toHaveBeenCalledOnceWith('arrow_hit_1');
      audio.setTournamentEffectsActive(false);
      jasmine.clock().tick(DOUBLE_HIT_GAP_MS);
      audio.playTournamentEvent({ action: 'attack', payload: { hit: true, damage: 20 } }, ['bow']);
      expect(audio.play).toHaveBeenCalledTimes(1);
    } finally { jasmine.clock().uninstall(); }
  });

  it('routes ranged weapon damage to arrow hit audio', () => {
    (audio as any).playBattleEvent({ actor: 'character', action: 'attack', target: 'monster', hit: true, damage: 12, damageType: 'ranged' }, { log: { header: { characterSnapshot: { equippedWeaponTypes: ['bow'] } } } });
    expect(audio.play).toHaveBeenCalledWith('arrow_hit_1');
  });

  it('plays the matching fire and light-wisp skill effects', () => {
    const entry = { log: { header: { characterSnapshot: {} } } };
    (audio as any).playBattleEvent({ actor: 'character', action: 'use_skill', skillId: 'fire_ball', target: 'monster', damage: 20 }, entry);
    (audio as any).playBattleEvent({ actor: 'character', action: 'use_skill', skillId: 'fire_blast', target: 'monster', damage: 20 }, entry);
    (audio as any).playBattleEvent({ actor: 'character', action: 'use_skill', skillId: 'light_wisp', target: 'monster', damage: 20 }, entry);
    expect(audio.play).toHaveBeenCalledWith('fire_ball');
    expect(audio.play).toHaveBeenCalledWith('fire_blast_impact');
    expect(audio.play).toHaveBeenCalledWith('light_hit_1');
  });

  describe('skill sounds', () => {
    const entry = { log: { header: { characterSnapshot: { equippedWeaponTypes: ['sword'] } } } };
    const skill = (skillId: string, extra: Record<string, unknown> = {}) =>
      (audio as any).playBattleEvent({ actor: 'character', action: 'use_skill', skillId, target: 'monster', hit: true, damage: 30, ...extra }, entry);

    it('plays a skill its own sound instead of the weapon hit', () => {
      skill('power_strike');
      expect(audio.play).toHaveBeenCalledOnceWith('power_strike');
    });

    it('plays self and ally skills too (War Cry, Magic Barrier), whatever the target', () => {
      skill('war_cry', { target: 'character', damage: 0 });
      skill('magic_barrier', { target: 'ally', damage: 0 });
      expect(audio.play).toHaveBeenCalledWith('war_cry');
      expect(audio.play).toHaveBeenCalledWith('magic_barrier');
    });

    it('layers a whoosh and an impact for Heavy Swing, an arrow release and hit for Violent Shot', () => {
      jasmine.clock().install();
      try {
        skill('heavy_swing');
        expect(audio.play).toHaveBeenCalledOnceWith('heavy_swing_whoosh');
        jasmine.clock().tick(120);
        expect(audio.play).toHaveBeenCalledWith('heavy_swing_impact');
        skill('violent_shot');
        expect(audio.play).toHaveBeenCalledWith('violent_shot_release');
        jasmine.clock().tick(250);
        expect(audio.play).toHaveBeenCalledWith('violent_shot_hit');
      } finally { jasmine.clock().uninstall(); }
    });

    it('plays an area skill once even when it reports one event per foe', () => {
      for (let i = 0; i < 3; i++) skill('war_cry');
      expect(audio.play).toHaveBeenCalledOnceWith('war_cry');
    });

    it('stays silent when Blink Strike finds no free cell', () => {
      skill('blinkstrike', { hit: false, damage: 0, reason: 'blink_blocked' });
      expect(audio.play).not.toHaveBeenCalled();
    });

    it('plays the Burn sound once when one blast burns several fighters at the same moment', () => {
      audio.setTournamentEffectsActive(true);
      for (let i = 0; i < 4; i++) audio.playTournamentEvent({ action: 'status_apply', payload: { type: 'status', statusId: 'burn', sourceSkillId: 'fire_blast' } }, []);
      expect(audio.play).toHaveBeenCalledOnceWith('burn');
    });

    it('thuds once when a bomb from the stands lands, blows it once per bomb with the approved blast, and plays no alert tick', () => {
      jasmine.clock().install();
      try {
        jasmine.clock().mockDate(new Date(1_000_000));
        const playAt = spyOn(audio, 'playAt');
        audio.setTournamentEffectsActive(true);
        const cell = { row: 5, column: 5 };
        audio.playTournamentEvent({ action: 'tournament_bomb_land', payload: { type: 'action', bombId: 0, cell, explodesAtTick: 9 } }, []);
        expect(playAt).toHaveBeenCalledOnceWith('bomb_land' as any, { volume: jasmine.any(Number), rate: 1 });
        expect(audio.play).not.toHaveBeenCalled();
        jasmine.clock().tick(3000);
        for (const who of ['a1', 'b2']) audio.playTournamentEvent({ action: 'tournament_bomb_explode', payload: { type: 'action', bombId: 0, cell, damage: 350, damageType: 'pure' } }, []);
        expect(audio.play).withContext('its per-fighter damage is silent').not.toHaveBeenCalled();
        audio.playTournamentEvent({ action: 'tournament_bomb_blast', payload: { type: 'action', bombId: 0, cell } }, []);
        jasmine.clock().tick(100);
        audio.playTournamentEvent({ action: 'tournament_bomb_blast', payload: { type: 'action', bombId: 0, cell } }, []);
        jasmine.clock().tick(500);
        expect(audio.play).withContext('one blast, the 200 ms dedupe kept').toHaveBeenCalledOnceWith('bomb_blast' as any);
        jasmine.clock().tick(400);
        audio.playTournamentEvent({ action: 'tournament_bomb_blast', payload: { type: 'action', bombId: 1, cell } }, []);
        jasmine.clock().tick(1000);
        expect((audio.play as jasmine.Spy).calls.allArgs()).withContext('the next bomb blows too; no Fire Blast layer, no tick').toEqual([['bomb_blast'], ['bomb_blast']]);
        expect(playAt).withContext('the thud only on landing').toHaveBeenCalledTimes(1);
      } finally { jasmine.clock().uninstall(); }
    });

    it('plays every bomb handed over in one batch, once per bombId, and again for the next match', () => {
      const playAt = spyOn(audio, 'playAt');
      audio.setTournamentEffectsActive(true);
      const cell = { row: 5, column: 5 };
      const blast = (bombId: number, match = 'm1') => audio.playTournamentEvent({ action: 'tournament_bomb_blast', payload: { type: 'action', bombId, cell } }, [], match);
      const land = (bombId: number, match = 'm1') => audio.playTournamentEvent({ action: 'tournament_bomb_land', payload: { type: 'action', bombId, cell, explodesAtTick: 20 } }, [], match);
      blast(3); blast(4);
      expect((audio.play as jasmine.Spy).calls.allArgs()).withContext('two bombs in one tick of the audio timer').toEqual([['bomb_blast'], ['bomb_blast']]);
      blast(4);
      expect(audio.play).withContext('the same bomb twice').toHaveBeenCalledTimes(2);
      land(5); land(6); land(6);
      expect(playAt).toHaveBeenCalledTimes(2);
      blast(3, 'm2');
      expect(audio.play).withContext('bomb ids start over in the next match').toHaveBeenCalledTimes(3);
    });

    it('maps the approved bomb sounds to shipped files', () => {
      for (const name of ['land', 'fuse', 'blast']) expect((audio as any).fileName(`bomb_${name}`)).toBe(`tournament/bomb/${name}.webm`);
    });

    it('maps every approved skill sound to a shipped file', () => {
      const names = ['power_strike', 'heavy_swing_whoosh', 'heavy_swing_impact', 'blinkstrike', 'violent_shot_release', 'violent_shot_hit',
        'fire_blast_impact', 'fire_blast_explosion', 'light_of_heaven', 'wisp_flow', 'war_cry', 'magic_barrier', 'burn'];
      for (const name of names) expect((audio as any).fileName(name)).toBe(`tournament/skills/${name}.webm`);
    });
  });

  it('a Double Strike plays one dagger hit per blow', () => {
    jasmine.clock().install();
    try {
      const entry = { log: { header: { characterSnapshot: { equippedWeaponTypes: ['dagger'] } } } };
      (audio as any).playBattleEvent({ actor: 'character', action: 'attack', target: 'monster', hit: true, damage: 40, damageComponents: [21, 19] }, entry);
      expect((audio.play as jasmine.Spy).calls.allArgs()).toEqual([['dagger_hit_1']]);
      jasmine.clock().tick(DOUBLE_HIT_GAP_MS);
      expect((audio.play as jasmine.Spy).calls.allArgs()).toEqual([['dagger_hit_1'], ['dagger_hit_1']]);
      (audio.play as jasmine.Spy).calls.reset();
      (audio as any).playBattleEvent({ actor: 'character', action: 'attack', target: 'monster', hit: true, damage: 20 }, entry);
      jasmine.clock().tick(1000);
      expect((audio.play as jasmine.Spy).calls.count()).toBe(1);
    } finally { jasmine.clock().uninstall(); }
  });

  it('a party battle passes the Double Strike blows on to the hit sounds', () => {
    const play = spyOn(audio as any, 'playBattleEvent') as jasmine.Spy;
    const battle = { id: 'b', startAt: new Date(0).toISOString(), endAt: new Date(60_000).toISOString(), snapshot: { tickDurationMs: 500, actors: [{ id: 'me', kind: 'character' }, { id: 'm', kind: 'monster' }] },
      log: { events: [{ tick: 1, actorId: 'me', targetIds: ['m'], action: 'attack', payload: { type: 'action', damage: 40, hit: true, damageComponents: [21, 19] } }] } };
    (audio as any).shared = { battle: () => battle, selfId: () => 'me', selfWeaponTypes: () => ['dagger'] };
    (audio as any).lastSharedBattleId = 'b'; (audio as any).lastSharedEventIndex = -1;
    (audio as any).updateSharedBattleAudio(2000);
    expect(play.calls.mostRecent().args[0].damageComponents).toEqual([21, 19]);
  });

  it('plays the Light of Heaven sound on any target', () => {
    const entry = { log: { header: { characterSnapshot: { equippedWeaponTypes: ['rod'] } } } };
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(1_000_000));
    try {
      for (const target of ['character', 'monster']) { (audio as any).playBattleEvent({ actor: 'character', action: 'use_skill', skillId: 'light_of_heaven', target, damage: 0 }, entry); jasmine.clock().tick(1000); }
      (audio as any).playBattleEvent({ actor: 'character', action: 'use_skill', skillId: 'light_of_heaven', target: 'monster', damage: 120 }, entry);
      expect((audio.play as jasmine.Spy).calls.allArgs()).toEqual([['light_of_heaven'], ['light_of_heaven'], ['light_of_heaven']]);
    } finally { jasmine.clock().uninstall(); }
  });

  it('plays the sting for Scorpion Sting, and its poison with the status', () => {
    const entry = { log: { header: {} } };
    (audio as any).playBattleEvent({ actor: 'character', action: 'use_skill', skillId: 'monster_skill_scorpion_sting', target: 'monster', damage: 60 }, entry);
    expect((audio.play as jasmine.Spy).calls.allArgs()).toEqual([['sting']]);
  });

  it('plays poison sounds for poison application and damage events', () => {
    const entry = { log: { header: {} } };
    (audio as any).playBattleEvent({ actor: 'monster', action: 'status_applied', status: 'poison', target: 'character' }, entry);
    (audio as any).playBattleEvent({ actor: 'character', action: 'status_applied', status: 'poison', target: 'monster' }, entry);
    (audio as any).playBattleEvent({ actor: 'monster', action: 'status_damage', status: 'poison', target: 'character', damage: 3 }, entry);
    expect(audio.play).toHaveBeenCalledWith('poisonApply');
    expect(audio.play).toHaveBeenCalledWith('poisonDamage');
  });







  it('persists game audio volume and mute preferences', () => {
    audio.setVolume(0.42);
    expect(localStorage.getItem('nanommo:game-audio-volume')).toBe('0.42');
    expect(localStorage.getItem('nanommo:game-audio-muted')).toBe('false');
    audio.toggleMute();
    expect(localStorage.getItem('nanommo:game-audio-muted')).toBe('true');
    audio.toggleMute();
    expect(localStorage.getItem('nanommo:game-audio-muted')).toBe('false');
  });

  it('keeps General, Effects and Music volume/mute channels independently persisted', () => {
    audio.setVolume(0.6, 'general');
    audio.setVolume(0.35, 'effects');
    audio.setVolume(0.8, 'music');
    expect(audio.volume()).toBe(0.6);
    expect(audio.effectsVolume()).toBe(0.35);
    expect(audio.musicVolume()).toBe(0.8);
    audio.toggleMute('effects');
    expect(audio.effectsMuted()).toBeTrue();
    expect(audio.muted()).toBeFalse();
    expect(audio.musicMuted()).toBeFalse();
    expect(localStorage.getItem('nanommo:game-audio-effects-volume')).toBe('0.35');
    expect(localStorage.getItem('nanommo:game-audio-music-volume')).toBe('0.8');
  });

  it('plays the potion sound for potion-use events', () => {
    (audio as any).playBattleEvent({ actor: 'character', action: 'use_item', itemId: 'pot_hp_small', target: 'character' }, { log: { header: {} } });
    expect(audio.play).toHaveBeenCalledWith('potion_drink');
  });

  it('plays flee audio only after a confirmed flee resolution', () => {
    (audio as any).updateResolvedAudio({ lastResolved: () => ({ entryId: 'battle-flee-1', cancellationReason: 'flee', drops: [] }) });
    expect(audio.play).toHaveBeenCalledWith('flee');
  });

  it('maps every new region and its numbered maps to the intended playlist', () => {
    const region = (mapId: string) => (audio as any).regionFor(mapId);
    expect(region('map_emperial_capital_caelum').id).toBe('caelum');
    expect(region('map_green_grounds_5').tracks).toEqual(['green-grounds.mp3', 'green-grounds_2.mp3', 'green-grounds_3.mp3']);
    expect(region('map_caete_5').tracks).toEqual(['caete.mp3', 'caete_2.mp3', 'caete_3.mp3']);
    expect(region('map_forest_ruins_3').tracks).toEqual(['forest-ruins.mp3', 'forest-ruins_2.mp3', 'forest-ruins_3.mp3', 'forest-ruins_4.mp3', 'forest-ruins_5.mp3']);
    expect(region('map_gods_bridge').tracks).toEqual(['gods-bridge.mp3']);
    expect(region('map_ipora_beach_4').tracks).toEqual(['ipora-beach.mp3', 'ipora-beach_2.mp3']);
    expect(region('map_ipora_beach_1').tracks).toEqual(['ipora-beach.mp3', 'ipora-beach_2.mp3']);
    expect(region('map_kwaioua_forest_6').tracks).toEqual(['kwaioua-forest.mp3', 'kwaioua-forest_2.mp3', 'kwaioua-forest_3.mp3']);
    expect(region('map_menace_hills_3').tracks).toEqual(['menace-hills.mp3', 'menace-hills_2.mp3', 'menace-hills_3.mp3']);
    expect(region('map_outpost').tracks).toEqual(['outpost.mp3']);
    expect(region('map_wastelands_2').tracks).toEqual(['wastelands.mp3', 'wastelands_2.mp3', 'wastelands_3.mp3']);
    expect(region('map_aramaia_city').tracks).toEqual(['aramaia-city.mp3']);
  });

  it('resolves all newly added interaction effects to their copied runtime paths', () => {
    expect((audio as any).fileName('foodCooked')).toBe('new_packs/2/foodCooked.mp3');
    expect((audio as any).fileName('gather')).toBe('new_packs/2/gather.mp3');
    expect((audio as any).fileName('eGem')).toBe('eGem.mp3');
    expect((audio as any).fileName('flee')).toBe('flee.mp3');
    expect((audio as any).fileName('mailInbox')).toBe('new_packs/4/mailInbox.mp3');
    expect((audio as any).fileName('saveTown')).toBe('new_packs/5/save.mp3');
    expect((audio as any).fileName('boughtItemFromNpc')).toBe('new_packs/2/boughtItemFromNpc.mp3');
    expect((audio as any).fileName('soldItemToNpc')).toBe('new_packs/2/soldItemToNpc.ogg');
    expect((audio as any).fileName('putInStorage')).toBe('new_packs/2/putInStorage.ogg');
    expect((audio as any).fileName('takeFromStorage')).toBe('new_packs/2/takeFromStorage.ogg');
    expect((audio as any).fileName('postItemOnMarket')).toBe('new_packs/2/postItemOnMarket.ogg');
  });
});

describe('GameAudioService solo battles', () => {
  it('plays the hits of a real solo queue entry as the battle reaches them', () => {
    const audio = new GameAudioService();
    spyOn(audio, 'play');
    const entry = { ...SOLO_V2_ENTRY, log: { ...SOLO_V2_ENTRY.log, header: { ...SOLO_V2_ENTRY.log.header, characterSnapshot: { ...SOLO_V2_ENTRY.log.header.characterSnapshot, equippedWeaponTypes: ['bow'] } } } };
    const store = { active: () => entry };
    const start = Date.parse(entry.startAt);
    const clock = spyOn(Date, 'now');
    for (let t = start; t <= Date.parse(entry.endAt); t += 100) { clock.and.returnValue(t); (audio as any).updateBattleAudio(store); }
    const hits = entry.log.events.filter((e: any) => e.actor === 'character' && e.action === 'attack' && e.hit !== false && e.damage > 0).length;
    expect(hits).toBeGreaterThan(0);
    expect((audio.play as jasmine.Spy).calls.allArgs().filter(([name]) => name === 'arrow_hit_1').length).toBe(hits);
    audio.destroy();
  });
});

describe('GameAudioService party battles', () => {
  const view = (events: any[], startAt = 1_000_000) => ({
    id: 'shared-1', revision: 1, state: 'started', startAt: new Date(startAt).toISOString(), endAt: new Date(startAt + 60_000).toISOString(),
    snapshot: { tickDurationMs: 500, actors: [
      { id: 'me', kind: 'character', team: 'a', snapshot: { hp: 100, sp: 10, maxHp: 100, maxSp: 10 } },
      { id: 'ally', kind: 'character', team: 'a', snapshot: { hp: 100, sp: 10, maxHp: 100, maxSp: 10 } },
      { id: 'wolf', kind: 'monster', team: 'b', snapshot: { hp: 100, sp: 0, maxHp: 100, maxSp: 0 } },
    ] },
    log: { events },
  });
  let audio: GameAudioService;
  let battle: any;
  beforeEach(() => {
    localStorage.clear();
    audio = new GameAudioService();
    spyOn(audio, 'play');
    (audio as any).shared = { battle: () => battle, selfId: () => 'me', selfWeaponTypes: () => ['bow'] };
  });
  afterEach(() => audio.destroy());

  it('plays my hits, the hits I take and my items as the battle reaches them', () => {
    battle = view([
      { tick: 2, actorId: 'me', targetIds: ['wolf'], action: 'attack', payload: { type: 'action', damage: 30, hit: true, damageType: 'physical' } },
      { tick: 4, actorId: 'wolf', targetIds: ['me'], action: 'attack', payload: { type: 'action', damage: 9, hit: true } },
      { tick: 6, actorId: 'me', targetIds: ['me'], action: 'use_item', payload: { type: 'action', itemId: 'potion_red' } },
    ]);
    const start = 1_000_000;
    (audio as any).updateSharedBattleAudio(start + 500);
    expect(audio.play).not.toHaveBeenCalled();
    (audio as any).updateSharedBattleAudio(start + 1000);
    expect(audio.play).toHaveBeenCalledWith('arrow_hit_1');
    (audio as any).updateSharedBattleAudio(start + 2100);
    expect(audio.play).toHaveBeenCalledWith('enemy_hit_1');
    (audio as any).updateSharedBattleAudio(start + 3000);
    expect(audio.play).toHaveBeenCalledWith('potion_drink');
    expect(audio.play).toHaveBeenCalledTimes(3);
    (audio as any).updateSharedBattleAudio(start + 3500);
    expect(audio.play).toHaveBeenCalledTimes(3);
  });

  it('a servant strikes and is struck with the sounds of the monster it is, never with a weapon', () => {
    const servant = 'servant:me:mon_slime:0';
    battle = view([
      { tick: 1, actorId: servant, targetIds: ['wolf'], action: 'attack', payload: { type: 'action', damage: 30, hit: true } },
      { tick: 2, actorId: 'wolf', targetIds: [servant], action: 'attack', payload: { type: 'action', damage: 9, hit: true } },
      { tick: 3, actorId: servant, targetIds: ['wolf'], action: 'attack', payload: { type: 'action', damage: 0, hit: false } },
    ]);
    (audio as any).updateSharedBattleAudio(1_000_000);
    (audio as any).updateSharedBattleAudio(1_000_000 + 2000);
    expect((audio.play as jasmine.Spy).calls.allArgs()).toEqual([['enemy_hit_1'], ['enemy_hit_2'], ['attack_missed']]);
  });

  it("plays an ally's blows with the ally's own weapon and the hits allies take, like the tournament", () => {
    (audio as any).shared.weaponTypesOf = (id: string) => (id === 'ally' ? ['sword'] : id === 'me' ? ['bow'] : []);
    battle = view([
      { tick: 1, actorId: 'ally', targetIds: ['wolf'], action: 'attack', payload: { type: 'action', damage: 30, hit: true } },
      { tick: 2, actorId: 'wolf', targetIds: ['ally'], action: 'attack', payload: { type: 'action', damage: 9, hit: true } },
      { tick: 3, actorId: 'ally', targetIds: ['ally'], action: 'use_item', payload: { type: 'action', itemId: 'potion_red' } },
    ]);
    (audio as any).updateSharedBattleAudio(1_000_000);
    (audio as any).updateSharedBattleAudio(1_000_000 + 2000);
    expect(audio.play).toHaveBeenCalledWith('sword_hit_1');
    expect(audio.play).toHaveBeenCalledWith('enemy_hit_1');
    expect(audio.play).toHaveBeenCalledWith('potion_drink');
    expect(audio.play).not.toHaveBeenCalledWith('arrow_hit_1');
  });

  it('does not replay a battle that was over before it was first seen', () => {
    battle = view([{ tick: 2, actorId: 'me', targetIds: ['wolf'], action: 'attack', payload: { type: 'action', damage: 30, hit: true } }]);
    (audio as any).updateSharedBattleAudio(1_000_000 + 120_000);
    expect(audio.play).not.toHaveBeenCalled();
  });
});

describe('GameAudioService music transition ownership', () => {
  let service: any;
  let tracks: any[];
  let frames: Map<number,FrameRequestCallback>;
  let now: number;
  let nextFrame: number;
  let makeTrack: (src?: string) => any;
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  const advance = (milliseconds:number) => {
    now += milliseconds;
    const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(now));
  };
  beforeEach(() => {
    localStorage.clear();service=new GameAudioService();tracks=[];frames=new Map();now=0;nextFrame=0;
    spyOn(performance,'now').and.callFake(()=>now);
    spyOn(window,'requestAnimationFrame').and.callFake(callback=>{frames.set(++nextFrame,callback);return nextFrame;});
    spyOn(window,'cancelAnimationFrame').and.callFake(id=>{frames.delete(id);});
    makeTrack = function(src?:string){
      const listeners = new Map<string, () => void>();
      const track:any={src,volume:0,currentTime:0,paused:true,ended:false,loop:false,preload:'',addEventListener:(name:string, callback:()=>void)=>listeners.set(name,callback),removeEventListener:(name:string)=>listeners.delete(name),end:()=>{track.paused=true;track.ended=true;listeners.get('ended')?.();}};
      track.play=jasmine.createSpy('play').and.callFake(()=>{track.paused=false;return Promise.resolve();});
      track.pause=jasmine.createSpy('pause').and.callFake(()=>{track.paused=true;});
      tracks.push(track);return track;
    };
    spyOn(window,'Audio').and.callFake(makeTrack);
  });
  afterEach(()=>{service.destroy();frames.clear();});
  for (const [from, to, file] of [
    ['map_town', 'map_green_grounds_1', 'green-grounds.mp3'],
    ['map_green_grounds_1', 'map_town', 'sierra-village.mp3'],
    ['map_green_grounds_1', 'map_menace_hills_1', 'menace-hills.mp3'],
    ['map_caete_1', 'map_forest_ruins_1', 'forest-ruins.mp3'],
    ['map_wastelands_1', 'map_aramaia_city', 'aramaia-city.mp3'],
  ]) {
    it(`changes music on confirmed arrival from ${from} to ${to}, including teleport`, async () => {
      jasmine.clock().install();
      try {
        let character: any = { currentMapId: from, level: 1 };
        service.start({ character: () => character }, {}, {});
        jasmine.clock().tick(100); await flush(); advance(900);
        // A travel request, deferred battle or teleport animation leaves the origin authoritative.
        character = { ...character, status: 'travelling', travelIntent: { destinationMapId: to, waitingForBattle: true } };
        jasmine.clock().tick(500); await flush();
        expect(tracks.length).toBe(1);
        character = { ...character, currentMapId: to, travelIntent: null };
        jasmine.clock().tick(100); await flush(); advance(850);
        expect(tracks[1].src).toBe('/assets/sounds/' + file);
        expect(tracks[1].volume).toBe(.7); expect(tracks[0].paused).toBeTrue();
      } finally { jasmine.clock().uninstall(); }
    });
  }
  it('preserves music when arriving in another grind map of the same region', async () => {
    service.updateMusic('map_green_grounds_1'); await flush(); advance(900);
    tracks[0].currentTime = 55;
    service.updateMusic('map_green_grounds_2'); await flush();
    expect(tracks.length).toBe(1); expect(tracks[0].currentTime).toBe(55);
  });
  it('can restart after the play view is destroyed without reviving its previous tracks', async () => {
    jasmine.clock().install();
    try {
      service.start({ character: () => ({ currentMapId: 'map_town', level: 1 }) }, {}, {});
      jasmine.clock().tick(100); await flush(); advance(900); service.destroy();
      service.start({ character: () => ({ currentMapId: 'map_caete_1', level: 1 }) }, {}, {});
      jasmine.clock().tick(100); await flush(); advance(900);
      expect(tracks[0].paused).toBeTrue(); expect(tracks[1].volume).toBe(.7);
    } finally { jasmine.clock().uninstall(); }
  });
  it('recovers a transient destination interruption without a gesture or volume change', async () => {
    jasmine.clock().install();
    try {
      service.updateMusic('map_town'); await flush(); advance(1000);
      (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
        const track: any = makeTrack(src);
        let interrupted = true;
        track.play.and.callFake(() => {
          if (interrupted) { interrupted = false; return Promise.reject(new DOMException('Interrupted', 'AbortError')); }
          track.paused = false; return Promise.resolve();
        });
        return track;
      });
      service.updateMusic('map_caete_1'); await flush();
      jasmine.clock().tick(250); await flush(); advance(1000);
      expect(tracks[1].paused).toBeFalse();
      expect(tracks[0].paused).toBeTrue();
      expect(service.musicController.state).not.toBe('blocked');
    } finally { jasmine.clock().uninstall(); }
  });
  it('does not replay an ended outgoing region or disarm a blocked destination retry', async () => {
    service.updateMusic('map_town'); await flush(); advance(1000);
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?: string) {
      const track: any = makeTrack(src);
      track.play.and.returnValue(Promise.reject(new DOMException('Gesture required', 'NotAllowedError')));
      return track;
    });
    service.updateMusic('map_caete_1'); await flush();
    tracks[0].end();
    service.updateMusic('map_caete_1'); await flush();
    expect(tracks[0].paused).toBeTrue();
    expect(service.musicController.state).toBe('blocked');
    expect(tracks[1].paused).toBeTrue();
  });
  it('mutes both sides of a crossfade and cannot be unmuted by a later frame', async () => {
    service.updateMusic('map_town');await flush();advance(1000);
    service.updateMusic('map_caete_1');await flush();advance(200);
    service.setVolume(0);
    expect(tracks.every(track=>track.volume===0)).toBeTrue();
    advance(200);
    expect(tracks.every(track=>track.volume===0)).toBeTrue();
    advance(500);
    expect(tracks[0].paused).toBeTrue();
  });
  it('keeps the retained track audible if a region change interrupts its initial fade-in', async () => {
    service.updateMusic('map_town');await flush();
    // The first fade has not rendered yet; the user immediately changes areas.
    expect(tracks[0].volume).toBe(0);
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?:string){
      const track:any={src,volume:0,currentTime:0,paused:true,addEventListener:()=>{},removeEventListener:()=>{}};
      track.play=()=>Promise.reject(new DOMException('User gesture required','NotAllowedError'));
      track.pause=()=>{};tracks.push(track);return track;
    });
    service.updateMusic('map_caete_1');await flush();
    expect(tracks[0].paused).toBeFalse();
    expect(tracks[0].volume).toBe(.7);
  });
  it('honors the Music channel while a stop fade is running', async () => {
    service.updateMusic('map_town');await flush();advance(1000);
    service.updateMusic('unknown');
    service.setVolume(0,'music');advance(100);
    expect(tracks.every(track=>track.volume===0)).toBeTrue();
  });
  it('does not let a stale play completion unlock the next pending track', async () => {
    let resolveOld!:()=>void,resolveNext!:()=>void;
    service.updateMusic('map_town');await flush();advance(1000);
    // Leave the next region waiting for media startup.
    (window.Audio as unknown as jasmine.Spy).and.callFake(function(src?:string){
      const track:any={src,volume:0,currentTime:0,paused:false,addEventListener:()=>{},removeEventListener:()=>{}};
      track.pause=jasmine.createSpy('pause').and.callFake(()=>track.paused=true);
      const promise=new Promise<void>(resolve=>{if(src?.includes('caete'))resolveOld=resolve;else resolveNext=resolve;});
      track.play=jasmine.createSpy('play').and.returnValue(promise);tracks.push(track);return track;
    });
    service.updateMusic('map_caete_1');
    service.updateMusic('map_wastelands_1');
    resolveOld();await flush();
    service.setVolume(.6);
    expect(tracks[2].play).toHaveBeenCalledTimes(1);
    resolveNext();await flush();advance(1000);
    expect(tracks[2].paused).toBeFalse();
    expect(tracks.slice(0,2).every(track=>track.paused)).toBeTrue();
  });
  it('coalesces concurrent resume requests instead of creating competing fades', async () => {
    let resolvePlay!:()=>void;
    service.updateMusic('map_town');await flush();advance(1000);
    const track=tracks[0];track.paused=true;
    track.play.and.returnValue(new Promise<void>(resolve=>{resolvePlay=resolve;}));track.play.calls.reset();
    service.updateMusic('map_town');service.updateMusic('map_town');
    expect(track.play).toHaveBeenCalledTimes(1);
    track.paused=false;resolvePlay();await flush();advance(1000);
    expect(track.paused).toBeFalse();
  });
  it('recovers paused regional music from a normal keyboard gesture without settings', async () => {
    service.updateMusic('map_town');await flush();advance(1000);
    const track=tracks[0];track.paused=true;let blocked=true;
    track.play.and.callFake(()=>{
      if(blocked){blocked=false;return Promise.reject(new DOMException('User gesture required','NotAllowedError'));}
      track.paused=false;return Promise.resolve();
    });
    service.updateMusic('map_town');await flush();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
    await flush();advance(1000);
    expect(track.paused).toBeFalse();expect(track.volume).toBe(.7);
    expect(service.musicController.state).not.toBe('blocked');
  });
  it('removes autoplay retry listeners on destroy', async () => {
    service.updateMusic('map_town');await flush();advance(1000);
    const track=tracks[0];track.paused=true;
    track.play.and.returnValue(Promise.reject(new DOMException('User gesture required','NotAllowedError')));
    service.updateMusic('map_town');await flush();
    const remove=spyOn(document,'removeEventListener').and.callThrough();
    service.destroy();
    expect(remove.calls.allArgs().some(args=>args[0]==='pointerdown')).toBeTrue();
    expect(remove.calls.allArgs().some(args=>args[0]==='keydown')).toBeTrue();
  });
});

describe('GameAudioService positional effects', () => {
  it('playAt scales the effects volume and sets the playback rate', () => {
    const created: HTMLAudioElement[] = [];
    const RealAudio = window.Audio;
    (window as any).Audio = function (src: string) { const a = new RealAudio(src); spyOn(a, 'play').and.resolveTo(); created.push(a); return a; };
    try {
      const audio = new GameAudioService();
      audio.volume.set(0.8);
      audio.effectsVolume.set(0.5);
      audio.muted.set(false);
      audio.effectsMuted.set(false);
      audio.playAt('pot_shatter', { volume: 0.5, rate: 1.1 });
      expect(created.length).toBe(1);
      expect(created[0].src).toContain('/assets/sounds/new_packs/7/potShatter.wav');
      expect(created[0].volume).toBeCloseTo(0.2, 5);
      expect(created[0].playbackRate).toBeCloseTo(1.1, 5);
      audio.effectsMuted.set(true);
      audio.playAt('pot_shatter', { volume: 1, rate: 1 });
      expect(created.length === 1 || created[1].volume === 0).toBeTrue();
    } finally {
      (window as any).Audio = RealAudio;
    }
  });
});

describe('GameAudioService Smashing Spree music', () => {
  let service: any;
  let tracks: any[];
  let event: { key: string; startsAt: number; now: number } | null;
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  const source = { eventMusic: () => event };
  const playing = () => tracks.filter((t) => !t.paused);
  beforeEach(() => {
    localStorage.clear(); service = new GameAudioService(); tracks = []; event = null;
    spyOn(window, 'requestAnimationFrame').and.returnValue(1);
    spyOn(window, 'cancelAnimationFrame');
    spyOn(window, 'Audio').and.callFake(function (src?: string) {
      const track: any = { src, volume: 0, currentTime: 0, paused: true, loop: false, preload: '', readyState: 1, duration: 310, addEventListener: () => {}, removeEventListener: () => {} };
      track.play = jasmine.createSpy('play').and.callFake(() => { track.paused = false; return Promise.resolve(); });
      track.pause = jasmine.createSpy('pause').and.callFake(() => { track.paused = true; });
      tracks.push(track); return track;
    });
    service.eventMusic = source;
  });
  afterEach(() => { service.destroy(); });

  it('replaces the Sierra music while the event runs, joining at its elapsed time, then goes back to Sierra', async () => {
    service.updateMusic('map_town'); await flush();
    expect(tracks[0].src).toContain('sierra-village.mp3');

    // Arrives (or the event starts) 90 s in: the event track starts 90 s in.
    event = { key: 'ss-1', startsAt: 1_000_000, now: 1_090_000 };
    service.updateMusic('map_town'); await flush();
    expect(tracks[1].src).toContain('new_packs/7/eventMusic.mp3');
    expect(tracks[1].currentTime).toBe(90);
    expect(tracks[1].paused).toBeFalse();

    // Polling during the event changes nothing.
    service.updateMusic('map_town'); await flush();
    expect(tracks.length).toBe(2);

    // Over (time out or all prizes found): back to Sierra's own track, from the top.
    event = null;
    service.updateMusic('map_town'); await flush();
    expect(tracks[2].src).toContain('sierra-village.mp3');
    expect(tracks[2].currentTime).toBe(0);
    expect(tracks[2].paused).toBeFalse();
  });

  it('leaving stops the event music; coming back rejoins it where the event is now', async () => {
    event = { key: 'ss-1', startsAt: 0, now: 30_000 };
    service.updateMusic('map_town'); await flush();
    expect(tracks[0].currentTime).toBe(30);

    // Leaves town: the store reports no event, the destination's music plays.
    event = null;
    service.updateMusic('map_green_grounds_0'); await flush();
    expect(tracks[1].src).toContain('green-grounds');
    expect(tracks[1].paused).toBeFalse();

    // Back two minutes later: the event track again, 150 s in.
    event = { key: 'ss-1', startsAt: 0, now: 150_000 };
    service.updateMusic('map_town'); await flush();
    expect(tracks[2].src).toContain('eventMusic.mp3');
    expect(tracks[2].currentTime).toBe(150);
  });

  it('measures the join point when the track can actually start (autoplay held it back)', async () => {
    let allow = false;
    (window.Audio as unknown as jasmine.Spy).and.callFake(function (src?: string) {
      const track: any = { src, volume: 0, currentTime: 0, paused: true, loop: false, preload: '', readyState: 1, duration: 310, addEventListener: () => {}, removeEventListener: () => {} };
      track.play = jasmine.createSpy('play').and.callFake(() => (allow ? (track.paused = false, Promise.resolve()) : Promise.reject(new DOMException('Gesture required', 'NotAllowedError'))));
      track.pause = jasmine.createSpy('pause');
      tracks.push(track); return track;
    });
    event = { key: 'ss-1', startsAt: 0, now: 10_000 };
    service.updateMusic('map_town'); await flush();
    expect(service.musicController.state).toBe('blocked');
    event = { key: 'ss-1', startsAt: 0, now: 70_000 };
    allow = true;
    document.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(tracks[0].currentTime).toBe(70);
    expect(tracks[0].paused).toBeFalse();
  });

  it('a new event restarts the event track from its own start', async () => {
    event = { key: 'ss-1', startsAt: 0, now: 200_000 };
    service.updateMusic('map_town'); await flush();
    event = { key: 'ss-2', startsAt: 500_000, now: 500_000 };
    service.updateMusic('map_town'); await flush();
    expect(tracks.length).toBe(2);
    expect(tracks[1].currentTime).toBe(0);
    expect(playing()).toContain(tracks[1]);
  });

  it('start() takes the event source and destroy() forgets it', () => {
    const fresh: any = new GameAudioService();
    fresh.start({ character: () => null }, {}, {}, source);
    expect(fresh.eventMusic).toBe(source);
    fresh.destroy();
    expect(fresh.eventMusic).toBeNull();
  });
});

describe('GameAudioService tournament crowd', () => {
  let audio: GameAudioService;
  let played: Array<{ src: string; loop: boolean; volume: number; paused: boolean }>;
  beforeEach(() => {
    localStorage.clear();
    audio = new GameAudioService();
    played = [];
    spyOn(audio as any, 'playEffect').and.callFake((el: HTMLAudioElement) => played.push({ src: el.src, loop: el.loop, volume: el.volume, paused: false }));
    spyOn(HTMLMediaElement.prototype, 'play').and.returnValue(Promise.resolve());
  });
  afterEach(() => audio.destroy());

  it('loops a murmur under the match while the tournament is on screen, and stops it when the spectator leaves', () => {
    audio.setTournamentEffectsActive(true);
    audio.startCrowd('a');
    const bed = (audio as any).crowdBed as HTMLAudioElement;
    expect(bed.src).toContain('tournament/crowd/bed_a.webm');
    expect(bed.loop).toBeTrue();
    expect(bed.volume).toBeGreaterThan(0);
    const pause = spyOn(bed, 'pause').and.callThrough();
    audio.setTournamentEffectsActive(false);
    expect(pause).toHaveBeenCalled();
    expect((audio as any).crowdBed).toBeNull();
  });

  it('silences the murmur at once when effects are muted, and brings it back', () => {
    audio.setTournamentEffectsActive(true);
    audio.startCrowd('b');
    const bed = (audio as any).crowdBed as HTMLAudioElement;
    audio.toggleMute('effects');
    expect(bed.volume).toBe(0);
    audio.toggleMute('effects');
    expect(bed.volume).toBeGreaterThan(0);
    audio.setVolume(0);
    expect(bed.volume).toBe(0);
  });

  it('does not start a second murmur for the same match', () => {
    audio.setTournamentEffectsActive(true);
    audio.startCrowd('a');
    const bed = (audio as any).crowdBed;
    audio.startCrowd('a');
    expect((audio as any).crowdBed).toBe(bed);
  });

  it('plays crowd reactions only while the tournament is on screen', () => {
    audio.playCrowd('ko');
    expect(played.length).toBe(0);
    audio.setTournamentEffectsActive(true);
    audio.playCrowd('ko');
    audio.playCrowd('crit');
    audio.playCrowd('aoe');
    audio.playCrowd('swell');
    expect(played.map((p) => p.src.replace(/.*crowd\//, ''))).toEqual([
      jasmine.stringMatching(/^ko_[ab]\.webm$/), jasmine.stringMatching(/^crit_[ab]\.webm$/), 'aoe.webm', jasmine.stringMatching(/^swell_[ab]\.webm$/),
    ]);
  });
});

describe('GameAudioService tournament bomb fuse', () => {
  let audio: GameAudioService;
  beforeEach(() => {
    localStorage.clear();
    audio = new GameAudioService();
    spyOn(HTMLMediaElement.prototype, 'play').and.returnValue(Promise.resolve());
  });
  afterEach(() => audio.destroy());
  const fuse = () => (audio as any).bombFuse as HTMLAudioElement | null;

  it('hisses one shared loop while bombs burn, louder with more of them up to a cap, and stops when none is left', () => {
    audio.setTournamentEffectsActive(true);
    audio.setBombFuses(1);
    const loop = fuse()!;
    expect(loop.src).toContain('tournament/bomb/fuse.webm');
    expect(loop.loop).toBeTrue();
    const one = loop.volume;
    expect(one).toBeGreaterThan(0);
    audio.setBombFuses(3);
    expect(fuse()).withContext('overlapping bombs share the loop').toBe(loop);
    const three = loop.volume;
    expect(three).toBeGreaterThan(one);
    audio.setBombFuses(12);
    expect(loop.volume).withContext('capped').toBe(three);
    const pause = spyOn(loop, 'pause').and.callThrough();
    audio.setBombFuses(0);
    expect(pause).toHaveBeenCalled();
    expect(fuse()).toBeNull();
  });

  it('stops the fuse when the spectator leaves, and never starts one off the tournament', () => {
    audio.setBombFuses(1);
    expect(fuse()).toBeNull();
    audio.setTournamentEffectsActive(true);
    audio.setBombFuses(2);
    const pause = spyOn(fuse()!, 'pause').and.callThrough();
    audio.setTournamentEffectsActive(false);
    expect(pause).toHaveBeenCalled();
    expect(fuse()).toBeNull();
    audio.setTournamentEffectsActive(true);
    audio.setBombFuses(1);
    const again = spyOn(fuse()!, 'pause').and.callThrough();
    audio.destroy();
    expect(again).toHaveBeenCalled();
    expect(fuse()).toBeNull();
  });

  it('follows the effects volume and mute at once', () => {
    audio.setTournamentEffectsActive(true);
    audio.setBombFuses(1);
    const loop = fuse()!;
    audio.toggleMute('effects');
    expect(loop.volume).toBe(0);
    audio.toggleMute('effects');
    expect(loop.volume).toBeGreaterThan(0);
    const full = loop.volume;
    audio.setVolume(0.5, 'effects');
    expect(loop.volume).toBeCloseTo(full / 2, 5);
    audio.setVolume(0);
    expect(loop.volume).toBe(0);
  });
});
