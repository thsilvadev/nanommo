import type { ArenaEvent } from '../arena/arena.types';
import { SPEECH_LINES, SpeechDirector, chatDurationMs, chatText, itemTrigger } from './speech-director';

const fighters = [
  { id: 'a1', team: 'a' as const, maxHp: 1000, position: { row: 0, column: 0 } },
  { id: 'a2', team: 'a' as const, maxHp: 1000, position: { row: 1, column: 0 } },
  { id: 'a3', team: 'a' as const, maxHp: 1000, position: { row: 9, column: 0 } },
  { id: 'b1', team: 'b' as const, maxHp: 1000, position: { row: 0, column: 9 } },
  { id: 'b2', team: 'b' as const, maxHp: 1000, position: { row: 1, column: 9 } },
];
const ev = (tick: number, actorId: string, action: string, payload: Record<string, unknown> = {}, targetIds: string[] = [], actorStates?: ArenaEvent['actorStates']): ArenaEvent =>
  ({ tick, actorId, action, payload, targetIds, actorStates });
const lineOf = (trigger: keyof typeof SPEECH_LINES) => (b: { line?: { en: string } }) => SPEECH_LINES[trigger].some((l) => l.en === b.line?.en);

describe('SpeechDirector', () => {
  it('says the skill line when a cast starts, and nothing more when it lands', () => {
    const d = new SpeechDirector('m1', fighters);
    d.onEvents([ev(2, 'a1', 'cast_start', { skillId: 'fire_blast' }, ['b1'])], 1000);
    expect(d.bubbles(1000).length).toBe(1);
    expect(lineOf('skill:fire_blast')(d.bubbles(1000)[0])).toBeTrue();
    d.onEvents([ev(18, 'a1', 'use_skill', { skillId: 'fire_blast', hit: true, damage: 90 }, ['b1'])], 9000);
    expect(d.bubbles(9000).length).toBe(0);
  });

  it('says an instant skill when it is used', () => {
    const d = new SpeechDirector('m1', fighters);
    d.onEvents([ev(2, 'a1', 'use_skill', { skillId: 'war_cry' }, ['a1'])], 1000);
    expect(lineOf('skill:war_cry')(d.bubbles(1000)[0])).toBeTrue();
  });

  it('picks the same line for every viewer', () => {
    const events = [ev(3, 'a1', 'use_skill', { skillId: 'power_strike', hit: true, damage: 20 }, ['b1']), ev(3, 'b2', 'use_item', { itemId: 'mega_elixir' }, ['b2'])];
    const one = new SpeechDirector('m1', fighters), two = new SpeechDirector('m1', fighters);
    one.onEvents(events, 1000); two.onEvents(events, 1234);
    expect(one.bubbles(1300).map((b) => [b.actorId, b.line, b.item])).toEqual(two.bubbles(1300).map((b) => [b.actorId, b.line, b.item]));
    expect(one.bubbles(1300).find((b) => b.actorId === 'b2')?.item).toBe('mega_elixir');
  });

  it('lets a line last 2.5 s and keeps a fighter quiet for 6 s after speaking', () => {
    const d = new SpeechDirector('m1', fighters);
    d.onEvents([ev(2, 'a1', 'use_skill', { skillId: 'war_cry' }, ['a1'])], 1000);
    expect(d.bubbles(3400).length).toBe(1);
    expect(d.bubbles(3600).length).toBe(0);
    d.onEvents([ev(8, 'a1', 'use_skill', { skillId: 'power_strike' }, ['b1'])], 4000);
    expect(d.bubbles(4000).length).toBe(0);
    d.onEvents([ev(16, 'a1', 'use_skill', { skillId: 'power_strike' }, ['b1'])], 7100);
    expect(d.bubbles(7100).length).toBe(1);
  });

  it('shows at most two lines; a skill line pushes out a quip, never another skill line', () => {
    const d = new SpeechDirector('m1', fighters);
    d.onEvents([ev(2, 'a1', 'cast_interrupted', { skillId: 'fire_ball' }), ev(2, 'a2', 'use_skill', { skillId: 'war_cry' })], 1000);
    expect(d.bubbles(1000).length).toBe(2);
    d.onEvents([ev(3, 'b1', 'use_skill', { skillId: 'magic_barrier' })], 1500);
    const now = d.bubbles(1500);
    expect(now.length).toBe(2);
    expect(now.map((b) => b.actorId).sort()).toEqual(['a2', 'b1']);
    d.onEvents([ev(4, 'b2', 'use_item', { itemId: 'pot_hp_small' })], 1600);
    expect(d.bubbles(1600).map((b) => b.actorId).sort()).toEqual(['a2', 'b1']);
  });

  it('says interrupted casts and blocked Blink Strikes', () => {
    const d = new SpeechDirector('m1', fighters);
    d.onEvents([ev(2, 'a1', 'cast_interrupted', { skillId: 'fire_ball', cause: 'stun' }), ev(2, 'b1', 'use_skill', { skillId: 'blinkstrike', hit: false, reason: 'blink_blocked' })], 1000);
    const bubbles = d.bubbles(1000);
    expect(lineOf('interrupted')(bubbles.find((b) => b.actorId === 'a1')!)).toBeTrue();
    expect(lineOf('blink_blocked')(bubbles.find((b) => b.actorId === 'b1')!)).toBeTrue();
  });

  it('credits a guard that falls with the damage of a friend to the foe who struck, not to the friend', () => {
    // Whatever the odds of a quip: none of these fights may have the friend cheer.
    const cheers = Array.from({ length: 40 }, (_, i) => {
      const d = new SpeechDirector(`m${i}`, fighters);
      d.onEvents([ev(2, 'b1', 'attack', { hit: true, damage: 90 }, ['a1']), ev(2, 'a2', 'damage_shared', { skillId: 'guardian_link', damage: 40 }, ['a1']), ev(2, 'a1', 'ko')], 1000);
      return d.bubbles(1000).filter(lineOf('kill')).map((b) => b.actorId);
    }).flat();
    expect(new Set(cheers)).toEqual(new Set(['b1']));
  });

  it('cries out once per life when HP falls under a quarter', () => {
    const d = new SpeechDirector('m1', fighters);
    d.onEvents([ev(2, 'b1', 'attack', { hit: true, damage: 800 }, ['a1'], { a1: { hp: 200, sp: 0 } })], 1000);
    expect(lineOf('low_hp')(d.bubbles(1000).find((b) => b.actorId === 'a1')!)).toBeTrue();
    d.onEvents([ev(30, 'b1', 'attack', { hit: true, damage: 10 }, ['a1'], { a1: { hp: 190, sp: 0 } })], 9000);
    expect(d.bubbles(9000).some((b) => b.actorId === 'a1')).toBeFalse();
  });

  it('starts the match with two fighters cheering', () => {
    const d = new SpeechDirector('m1', fighters);
    d.start(500);
    const bubbles = d.bubbles(500);
    expect(bubbles.length).toBe(2);
    expect(bubbles.every(lineOf('start'))).toBeTrue();
  });

  it('has a survivor celebrate when the other team falls', () => {
    const d = new SpeechDirector('m1', fighters);
    d.onEvents([ev(2, 'b1', 'ko', {}, ['b1'])], 1000);
    d.onEvents([ev(30, 'b2', 'ko', {}, ['b2'])], 20_000);
    expect(d.bubbles(20_000).some(lineOf('win'))).toBeTrue();
    expect(d.bubbles(20_000).every((b) => b.actorId.startsWith('a'))).toBeTrue();
  });

  it('lets whoever was revived speak again, not only the healer', () => {
    const d = new SpeechDirector('m1', fighters);
    d.onEvents([ev(2, 'a1', 'ko', {}, ['a1'])], 1000);
    expect(d.say('a1', 'hey', 1100)).toBeFalse();
    d.onEvents([ev(8, 'a2', 'revive', {}, ['a1'])], 4000);
    expect(d.say('a1', 'back', 4100)).toBeTrue();
  });

  describe('chat', () => {
    it('lets a living fighter say a chat message that nothing interrupts, and ends it if they die', () => {
      const d = new SpeechDirector('m1', fighters);
      expect(d.say('a1', 'gg everyone', 1000)).toBeTrue();
      d.onEvents([ev(2, 'a1', 'use_skill', { skillId: 'war_cry' })], 1500);
      d.onEvents([ev(2, 'a2', 'use_skill', { skillId: 'war_cry' }), ev(2, 'b1', 'use_skill', { skillId: 'war_cry' })], 1600);
      const bubbles = d.bubbles(1600);
      expect(bubbles.filter((b) => b.actorId === 'a1')).toEqual([jasmine.objectContaining({ kind: 'chat', text: 'gg everyone', untilMs: 7000 })]);
      expect(bubbles.filter((b) => b.kind === 'line').length).toBe(2);
      d.onEvents([ev(4, 'a1', 'ko', {}, ['a1'])], 3000);
      expect(d.bubbles(3000).some((b) => b.actorId === 'a1')).toBeFalse();
      expect(d.say('a1', 'still here?', 3100)).toBeFalse();
    });

    it('ignores messages from people who are not fighting', () => {
      expect(new SpeechDirector('m1', fighters).say('stranger', 'hi', 1000)).toBeFalse();
    });

    it('lasts 6 s, one more second per 15 characters past 70, at most 10 s, and cuts at 120', () => {
      expect(chatDurationMs('x'.repeat(70))).toBe(6000);
      expect(chatDurationMs('x'.repeat(71))).toBe(7000);
      expect(chatDurationMs('x'.repeat(85))).toBe(7000);
      expect(chatDurationMs('x'.repeat(86))).toBe(8000);
      expect(chatDurationMs('x'.repeat(300))).toBe(10000);
      const cut = chatText('y'.repeat(130));
      expect(cut.length).toBe(120);
      expect(cut.endsWith('…')).toBeTrue();
      expect(chatText('  short  ')).toBe('short');
    });
  });

  it('groups items for their lines', () => {
    expect(itemTrigger('pot_hp_large')).toBe('item:hp');
    expect(itemTrigger('pot_sp_small')).toBe('item:sp');
    expect(itemTrigger('greater_elixir')).toBe('item:elixir');
    expect(itemTrigger('tonic_capo')).toBe('item:tonic');
    expect(itemTrigger('fairy_in_a_bottle')).toBe('item:fairy');
    expect(itemTrigger('super_tonic_sapupema_tea')).toBe('item:tea');
    expect(itemTrigger('antidote')).toBe('item:antidote');
    expect(itemTrigger('bread')).toBeNull();
  });
});
