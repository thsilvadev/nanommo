import { GrindInfo } from './components';
import { battleEventText, battleEventTone, visibleBattleEvent } from './battle-event-text';

describe('party heal text', () => {
  it('tells what the others got back, in both languages', () => {
    const heal = { action: 'splash', payload: { type: 'action', skillId: 'saviors_martyr', healAmount: 120, hit: true } };
    const name = () => "Savior's Martyr";
    expect(battleEventText(heal, 'Ana', 'Bia', name)).toBe("Ana's Savior's Martyr also restores 120 HP to Bia.");
    expect(battleEventText(heal, 'Ana', 'Bia', name, 'pt-BR')).toBe("Savior's Martyr de Ana também curou Bia em 120 de HP.");
  });
});

describe('Rune text', () => {
  const say = (event: object, name: string, locale?: string) => battleEventText({ action: 'use_skill', payload: { type: 'action', hit: true, damage: 0, ...event } }, 'Ana', 'Bia', () => name, locale);
  it('Elemental Infusion says the element, not a level', () => {
    expect(say({ skillId: 'elemental_infusion', skillRank: 2, infusedElement: 'water' }, 'Elemental Infusion')).toBe('Ana uses Elemental Infusion: Water on Bia.');
    expect(say({ skillId: 'elemental_infusion', skillRank: 4, infusedElement: 'wind' }, 'Elemental Infusion', 'pt-BR')).toContain('Elemental Infusion: Vento');
  });
  it('Mana Burn says the SP that went, with or without damage', () => {
    const burn = { skillId: 'mana_burn', skillRank: 2, spBurned: 60, damage: 48 }, none = { ...burn, damage: 0, immune: true };
    expect([say(burn, 'Mana Burn'), say(none, 'Mana Burn')]).toEqual(["Ana's Mana Burn lv 2 burns 60 SP of Bia for 48 damage.", "Ana's Mana Burn lv 2 burns 60 SP of Bia, but it does no damage at all."]);
    expect([say(burn, 'Mana Burn', 'pt-BR'), say(none, 'Mana Burn', 'pt-BR')]).toEqual(['Mana Burn nv. 2 de Ana queimou 60 de SP de Bia e causou 48 de dano.', 'Mana Burn nv. 2 de Ana queimou 60 de SP de Bia, mas não causou dano nenhum.']);
  });
  it('Time Rune says whose cooldowns are shorter', () => {
    const cut = { skillId: 'time_rune', skillRank: 1, cooldownsCut: { 'skill:heal': 4 } };
    expect([say(cut, 'Time Rune'), say(cut, 'Time Rune', 'pt-BR')]).toEqual(["Ana's Time Rune lv 1 shortens the cooldowns of Bia.", 'Time Rune nv. 1 de Ana encurtou as recargas de Bia.']);
  });
});

describe('soul text', () => {
  it('tells whose soul was kept, in both languages', () => {
    const soul = { action: 'use_skill', payload: { type: 'action', skillId: 'necromastery', damage: 0, hit: true, reaction: true } };
    expect(battleEventText(soul, 'Ana', 'Slime', () => 'Necromastery')).toBe('Ana keeps the soul of Slime with Necromastery.');
    expect(battleEventText(soul, 'Ana', 'Slime', () => 'Necromastery', 'pt-BR')).toBe('Ana guardou a alma de Slime com Necromastery.');
  });
});

describe('servant text', () => {
  it('tells that a servant joined, in both languages', () => {
    const join = { action: 'servant_join', payload: { type: 'servant', monsterId: 'mon_slime', name: 'Slime' } };
    expect(battleEventText(join, 'Slime of Ana', 'Ana', id => id)).toBe('Slime of Ana joins the fight!');
    expect(battleEventText(join, 'Slime de Ana', 'Ana', id => id, 'pt-BR')).toBe('Slime de Ana entrou na luta!');
  });

  it('says nothing of the servant that was already standing, nor of a soul that gives way to a newer one', () => {
    const join = (tick: number) => visibleBattleEvent({ action: 'servant_join', tick, payload: { type: 'servant' } });
    expect([join(0), join(6)]).toEqual([false, true]);
    const gone = (payload: object) => visibleBattleEvent({ action: 'status_expire', tick: 6, payload: { type: 'status', statusId: 'necromastering', ...payload } });
    expect([gone({ replaced: true }), gone({})]).toEqual([false, true]);
    expect(visibleBattleEvent({ action: 'status_expire', tick: 6, statusId: 'necromastering', replaced: true })).withContext('the flat solo log').toBeFalse();
  });
});

describe('battle movement text', () => {
  const text = (event: any) => battleEventText(event, 'thiagoarcher', 'Bandit', id => id);

  it('names the caster and pushed target for shared Violent Shot events', () => {
    expect(text({ action: 'move', payload: { type: 'move', from: { row: 0, column: 1 }, to: { row: 0, column: 7 }, reason: 'push' } }))
      .toBe('thiagoarcher pushes Bandit for ( 6 ) spaces -->.');
  });

  it('uses the same active wording for solo and historical push events', () => {
    expect(text({ action: 'move', fromPosition: 1, toPosition: 7, spacesMoved: 6, reason: 'violent_shot_push', sourceSkillId: 'violent_shot' }))
      .toBe('thiagoarcher pushes Bandit for ( 6 ) spaces -->.');
  });

  it('uses the actual displacement direction and singular for one space', () => {
    expect(text({ action: 'move', payload: { from: { column: 5 }, to: { column: 4 }, reason: 'push' } }))
      .toBe('thiagoarcher pushes Bandit for ( 1 ) space <--.');
  });

  it('a body moved aside', () => {
    const shove = { action: 'move', payload: { type: 'move', from: { row: 8, column: 9 }, to: { row: 7, column: 9 }, reason: 'shove' } };
    expect([battleEventText(shove, 'Slime', 'Hero', () => ''), battleEventText(shove, 'Slime', 'Hero', () => '', 'pt-BR')]).toEqual(["Slime moves Hero's body out of the way.", 'Slime tirou o corpo de Hero do caminho.']);
  });

  it('names the skill that pulled and whom it pulled', () => {
    const pull = { action: 'move', payload: { type: 'move', from: { row: 5, column: 0 }, to: { row: 5, column: 8 }, reason: 'pull', sourceSkillId: 'monster_skill_silk_snare' } };
    expect(battleEventText(pull, 'Giant Spider', 'Hero', () => 'Silk Snare')).toBe("Giant Spider's Silk Snare pulls Hero for ( 8 ) spaces.");
  });

  it('says the pull in Portuguese', () => {
    const pull = { action: 'move', payload: { type: 'move', from: { row: 5, column: 0 }, to: { row: 5, column: 8 }, reason: 'pull', sourceSkillId: 'monster_skill_silk_snare' } };
    expect(battleEventText(pull, 'Giant Spider', 'Hero', () => 'Silk Snare', 'pt-BR')).toBe('Giant Spider puxou Hero com Silk Snare por ( 8 ) casas.');
  });

  it('keeps ordinary approach movement as movement rather than a push', () => {
    expect(text({ action: 'move', fromPosition: 1, toPosition: 2, spacesMoved: 1, reason: 'approach_out_of_range_action' }))
      .toBe('thiagoarcher moves ( 1 ) space →.');
  });

  it('a Heavy Swing splash reads as an extra hit of that skill', () => {
    const splash = { action: 'splash', actor: 'character', payload: { type: 'action', skillId: 'heavy_swing', damage: 240, hit: true } };
    expect(battleEventText(splash, 'Hero', 'Slime', (id) => (id === 'heavy_swing' ? 'Heavy Swing' : id))).toBe("Hero's Heavy Swing also hits Slime for 240 damage.");
    expect(battleEventTone(splash)).toBe('outgoing');
  });
});


describe('party battle log tones', () => {
  it("an ally's blow is outgoing and a foe's blow on an ally is incoming", () => {
    expect(battleEventTone({ action: 'attack', actor: 'ally', target: 'monster', damage: 30 })).toBe('outgoing');
    expect(battleEventTone({ action: 'attack', actor: 'monster', target: 'ally', damage: 9 })).toBe('incoming');
    expect(battleEventTone({ action: 'attack', actor: 'character', target: 'monster', damage: 5 })).toBe('outgoing');
  });
});

describe('monster escape lines', () => {
  const text = (action: string, locale?: string) => battleEventText({ action }, 'Bandit', 'Bandit', (id) => id, locale);
  it('says who got away, in the player\'s language, and never that it fell', () => {
    expect(text('flee_success')).toBe('Bandit got away.');
    expect(text('flee_success', 'pt-BR')).toBe('Bandit escapou.');
    expect(text('flee_cancel', 'pt-BR')).toBe('A fuga de Bandit foi interrompida.');
  });
});

describe('the raider in the Grind panel', () => {
  it('is numbered when it has the name of the monster it joins', () => {
    const names: Record<string, string> = { mon_direwolf: 'Dire Wolf', mon_bandit: 'Bandit' };
    const panel = Object.assign(Object.create(GrindInfo.prototype), { monster: (id: string) => ({ name: names[id] }), lastEvent: () => null, pictures: { url: () => '' }, monsterDrops: () => [] });
    const raider = (monsterId: string) => panel.raider({ monsterId, log: { header: { raidMonsterId: 'mon_direwolf', raidSnapshot: { hp: 10, level: 9 } } } }).name;
    expect(raider('mon_direwolf')).toBe('Dire Wolf 2');
    expect(raider('mon_bandit')).toBe('Dire Wolf');
  });
});

describe('Root and immunities', () => {
  const say = (event: any, locale?: string) => battleEventText(event, 'Bandit', 'Golem', (id) => (id === 'stun' ? 'Stun' : id), locale);
  it('says the roots are why it did not get away', () => {
    const held = { action: 'flee_fail', payload: { type: 'flee', chancePercent: 0, cause: 'root' } };
    expect(say(held)).toBe('The roots kept Bandit from getting away.');
    expect(say(held, 'pt-BR')).toBe('As raízes não deixaram Bandit fugir.');
    expect(say({ action: 'flee_fail', payload: { type: 'flee', chancePercent: 40 } })).toBe('Bandit failed to get away.');
  });
  it('says what a boss does not suffer', () => {
    const immune = (effect: string) => ({ action: 'immune', payload: { type: 'immune', effect } });
    expect([say(immune('stun')), say(immune('stun'), 'pt-BR')]).toEqual(['Golem is immune to Stun.', 'Golem é imune a Stun.']);
    const spinning = { action: 'use_skill', payload: { type: 'action', skillId: 'violent_shot', damage: 0, hit: true, immune: true, reason: 'no_effect' } };
    expect(say(spinning)).toMatch(/has no effect on Golem\.$/);
    expect(say(spinning, 'pt-BR')).toMatch(/não teve efeito nenhum em Golem\.$/);
    expect([say(immune('push')), say(immune('push'), 'pt-BR')]).toEqual(['Nobody can push Golem.', 'Ninguém consegue empurrar Golem.']);
    expect([say(immune('pull')), say(immune('pull'), 'pt-BR')]).toEqual(['Nobody can pull Golem.', 'Ninguém consegue puxar Golem.']);
  });
});

describe('Shield skills in the log', () => {
  const say = (event: any, locale?: string) => battleEventText(event, 'Ana', 'Bruno', (id) => id, locale);
  it('says who took the damage for whom', () => {
    const shared = { action: 'damage_shared', payload: { type: 'action', skillId: 'guardian_link', damage: 20, hit: true } };
    expect(say(shared)).toBe('Bruno takes 20 damage in place of Ana.');
    expect(say(shared, 'pt-BR')).toBe('Bruno tomou 20 de dano no lugar de Ana.');
    expect(visibleBattleEvent(shared)).toBeTrue();
    expect([battleEventTone({ ...shared, actor: 'ally', target: 'character' }), battleEventTone({ ...shared, actor: 'monster', target: 'monster' })]).toEqual(['incoming', 'outgoing']);
  });
  it('says how far the charge ran', () => {
    const run = (to: number) => ({ action: 'move', payload: { type: 'move', from: { row: 5, column: 1 }, to: { row: 5, column: to }, reason: 'charge' } });
    expect(say(run(5))).toBe('Ana charges ( 4 ) spaces at Bruno.');
    expect(say(run(5), 'pt-BR')).toBe('Ana correu ( 4 ) casas para cima de Bruno.');
    expect(say(run(2), 'pt-BR')).toBe('Ana correu ( 1 ) casa para cima de Bruno.');
  });
});

describe('someone goes invisible', () => {
  const say = (event: any, locale?: 'pt-BR') => battleEventText(event, 'Bandit', 'Ana', id => id, locale);
  it('says who lost sight of whom', () => {
    expect(say({ action: 'target_lost', payload: { type: 'target' } })).toBe('Bandit loses sight of Ana.');
    expect(say({ action: 'target_lost', payload: { type: 'target' } }, 'pt-BR')).toBe('Bandit perdeu Ana de vista.');
  });
  it('says it was found, and only then', () => {
    const end = (revealed?: true) => ({ action: 'status_expire', payload: { type: 'status', statusId: 'invisible', revealed } });
    expect(say(end(true))).toBe('Ana is revealed!');
    expect(say(end(true), 'pt-BR')).toBe('Ana foi descoberto.');
    expect(say(end())).not.toContain('revealed');
  });
});

describe('Steal', () => {
  const event = { action: 'steal', payload: { type: 'action', skillId: 'steal', itemId: 'mat_herbs' } };
  const say = (own: boolean, locale?: 'pt-BR') => battleEventText(event, 'Ana', 'Slime', () => 'Herbs', locale, own);
  it('tells the thief what it got', () => {
    expect(say(true)).toBe('You stole Herbs.');
    expect(say(true, 'pt-BR')).toBe('Você roubou Herbs.');
  });
  it('names an ally who stole', () => {
    expect(say(false)).toBe('Ana stole Herbs.');
    expect(say(false, 'pt-BR')).toBe('Ana roubou Herbs.');
  });
});

describe('Staff skills in the log', () => {
  const NAMES: Record<string, string> = { fire_wall: 'Fire Wall', ice_bolt: 'Ice Bolt' };
  const text = (event: any, locale?: string) => battleEventText(event, 'Hero', 'Wolf', (id) => NAMES[id] ?? id, locale);
  const move = (reason: string, from: number, to: number) => ({ action: 'move', payload: { type: 'move', from: { row: 5, column: from }, to: { row: 5, column: to }, reason, ...(reason === 'knockback' ? { sourceSkillId: 'fire_wall' } : {}) } });

  it('a blow on someone who takes no damage is not a miss', () => {
    const blow = { action: 'attack', payload: { type: 'action', damage: 0, hit: true, immune: true } };
    expect(text(blow)).toBe('Hero hits Wolf, but it does no damage at all.');
    expect(text(blow, 'pt-BR')).toBe('Hero acertou Wolf, mas não causou dano nenhum.');
    expect(text({ action: 'use_skill', payload: { ...blow.payload, skillId: 'ice_bolt' } })).toBe("Hero's Ice Bolt hits Wolf, but it does no damage at all.");
    expect(text({ action: 'attack', payload: { type: 'action', damage: 0, hit: false } })).toBe('Hero misses Wolf!');
  });

  it('the wall hits, throws back and ends in its own words', () => {
    const hit = { action: 'splash', payload: { type: 'action', skillId: 'fire_wall', groundId: 0, damage: 30, hit: true } };
    expect(text(hit)).toBe("Hero's Fire Wall hits Wolf for 30 damage.");
    expect(text(hit, 'pt-BR')).toBe('Fire Wall de Hero atingiu Wolf e causou 30 de dano.');
    expect(text(move('knockback', 2, 4))).toBe("Hero's Fire Wall throws Wolf ( 2 ) spaces back.");
    expect(text(move('knockback', 2, 3), 'pt-BR')).toBe('Fire Wall de Hero jogou Wolf ( 1 ) casa para trás.');
    expect(text({ action: 'ground_end', payload: { type: 'ground', groundId: 0, skillId: 'fire_wall' } }, 'pt-BR')).toBe('Fire Wall de Hero acabou.');
    expect(visibleBattleEvent({ action: 'ground_start' })).withContext('the skill line already says it').toBeFalse();
  });

  it('a slow arrow hits in the same words, and its way is for the arena only', () => {
    const hit = { action: 'splash', payload: { type: 'action', skillId: 'fire_wall', projectileId: 0, damage: 30, hit: true } };
    expect(text(hit)).toBe("Hero's Fire Wall hits Wolf for 30 damage.");
    expect(text(hit, 'pt-BR')).toBe('Fire Wall de Hero atingiu Wolf e causou 30 de dano.');
    expect(['projectile_start', 'projectile_end'].filter((action) => visibleBattleEvent({ action }))).toEqual([]);
  });

  it('a held skill says why it stopped, and nothing when it ran its course', () => {
    const end = (cause: string) => ({ action: 'channel_end', payload: { type: 'channel', skillId: 'fire_wall', groundId: 0, cause } });
    expect(text(end('stun'))).toBe('Hero could not keep Fire Wall going.');
    expect(text(end('displaced'), 'pt-BR')).toBe('Hero não conseguiu manter Fire Wall.');
    expect(['done', 'death', 'stun', 'silence', 'displaced'].filter((cause) => visibleBattleEvent(end(cause)))).toEqual(['stun', 'silence', 'displaced']);
    expect(visibleBattleEvent({ action: 'channel_end', cause: 'done' })).withContext('the flat solo log').toBeFalse();
    expect(visibleBattleEvent({ action: 'channel_start' })).toBeFalse();
  });

  it('Blink says how far it went', () => {
    expect(text(move('blink', 4, 9))).toBe('Hero blinks ( 5 ) spaces away.');
    expect(text(move('blink', 4, 9), 'pt-BR')).toBe('Hero se teleportou para ( 5 ) casas de distância.');
  });
});

describe('life drawn and damage returned', () => {
  const names: Record<string, string> = { essence_lifesteal: 'Lifesteal', essence_spines: 'Spines' };
  const say = (event: any, locale?: string) => battleEventText(event, 'Ana', 'Slime', (id) => names[id] ?? id, locale);

  it('says who healed, with what, and by how much', () => {
    const steal = { action: 'lifesteal', payload: { skillId: 'essence_lifesteal', healAmount: 7 } };
    expect(say(steal)).toBe('Ana gets 7 HP back with Lifesteal.');
    expect(say(steal, 'pt-BR')).toBe('Ana recuperou 7 de HP com Lifesteal.');
    expect(battleEventTone(steal)).toBe('healing');
  });

  it('says what came back to the attacker', () => {
    const spines = { action: 'reflect', payload: { skillId: 'essence_spines', damage: 9 } }, mirror = { action: 'reflect', payload: { damage: 30 } };
    expect(say(spines)).toBe("Ana's Spines returns 9 damage to Slime.");
    expect(say(spines, 'pt-BR')).toBe('Spines de Ana devolveu 9 de dano a Slime.');
    expect(say(mirror)).toBe('Ana returns 30 damage to Slime.');
    expect(say(mirror, 'pt-BR')).toBe('Ana devolveu 30 de dano a Slime.');
    expect(battleEventTone({ ...mirror, actor: 'monster' })).toBe('incoming');
  });
});

describe('Sword skills in the log', () => {
  const text = (event: any, language?: string) => battleEventText(event, 'Hero', 'Wolf', (id) => ({ execute: 'Execute', riposte: 'Riposte' } as Record<string, string>)[id] ?? id, language);

  it('a parry is no miss, and says what came back', () => {
    const parried = { action: 'attack', payload: { type: 'action', damage: 0, hit: false, parried: true } };
    expect(battleEventText(parried, 'Wolf', 'Hero', (id) => id)).toBe("Hero parries Wolf's attack!");
    expect(battleEventText(parried, 'Wolf', 'Hero', (id) => id, 'pt-BR')).toBe('Hero aparou o ataque de Wolf!');
    const back = { action: 'reflect', payload: { type: 'action', skillId: 'riposte', damage: 12, damageType: 'physical', hit: true } };
    for (const language of ['en', 'pt-BR']) expect(text(back, language)).toMatch(/Riposte.*12|12.*Riposte/);
  });

  it('an Execute with nothing to show for it says why', () => {
    const wasted = { action: 'use_skill', payload: { type: 'action', skillId: 'execute', damage: 0, hit: false, reason: 'too_healthy' } };
    expect(text(wasted)).toBe("Wolf is too healthy: Hero's Execute does nothing.");
    expect(text(wasted, 'pt-BR')).toBe('Wolf ainda tem vida demais: Execute de Hero não fez nada.');
  });
});
