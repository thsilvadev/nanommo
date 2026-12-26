import type { ArenaActorDef, ArenaBattle, ArenaEvent } from './arena.types';
import { GrindSpeech, MONSTER_VOICES, MONSTER_VOICE_OF, monsterLines } from './grind-speech';

const actor = (id: string, kind: 'character' | 'monster', monsterId: string | null = null): ArenaActorDef =>
  ({ id, team: kind === 'character' ? 'a' : 'b', kind, name: id, start: { row: 0, column: 0 }, maxHp: 100, maxSp: 0, hp: 100, sp: 0, monsterId, look: null, attackStyle: 'melee', moveSpeed: null }) as ArenaActorDef;
const blow = (tick: number, from: string, to: string, crit = true): ArenaEvent => ({ tick, actorId: from, targetIds: [to], action: 'attack', payload: { hit: true, damage: 5, crit } });
const battle = (id: string, monsterId: string, events: ArenaEvent[], startAtMs = 0): ArenaBattle =>
  ({ id, startAtMs, endAtMs: startAtMs + 60_000, tickMs: 500, actors: [actor('me', 'character'), actor('m0', 'monster', monsterId)], events, flee: null, outcome: 'win', selfId: 'me', mapId: 'map' });
/** Plays a battle at 10 Hz and returns every line said, by actor. */
function play(speech: GrindSpeech, b: ArenaBattle, fromMs = b.startAtMs, ms = 60_000) {
  const said = new Map<string, { actorId: string; text: string; atMs: number }>();
  for (let t = fromMs; t < fromMs + ms; t += 100) for (const x of speech.bubbles(b, t)) if (!said.has(x.id)) said.set(x.id, { actorId: x.actorId, text: x.line!.pt, atMs: t });
  return [...said.values()];
}
const fight = Array.from({ length: 100 }, (_, i) => blow(i + 1, i % 2 ? 'me' : 'm0', i % 2 ? 'm0' : 'me'));

describe('GrindSpeech', () => {
  it('gives every monster of the game a voice', async () => {
    const res = await fetch('/data/monsters.json').catch(() => null);
    const monsters = res?.ok ? ((await res.json()).monsters as Array<{ id: string }>) : Object.keys(MONSTER_VOICE_OF).map((id) => ({ id }));
    expect(monsters.filter((m) => !MONSTER_VOICE_OF[m.id]).map((m) => m.id)).toEqual([]);
    for (const m of monsters) expect(monsterLines(m.id, 'attack')?.length).withContext(m.id).toBeGreaterThan(0);
  });

  it('lets people talk and beasts growl', () => {
    const lines = (id: string) => Object.values(MONSTER_VOICES[MONSTER_VOICE_OF[id]] as Record<string, Array<{ pt: string }>>).flat().map((l) => l.pt);
    const talk = play(new GrindSpeech(), battle('b1', 'mon_bandit', fight)).filter((s) => s.actorId === 'm0');
    const growl = play(new GrindSpeech(), battle('b1', 'mon_direwolf', fight)).filter((s) => s.actorId === 'm0');
    expect(talk.length).toBeGreaterThan(0);
    expect(growl.length).toBeGreaterThan(0);
    for (const s of talk) expect(lines('mon_bandit')).toContain(s.text);
    for (const s of growl) expect(lines('mon_direwolf')).toContain(s.text);
  });

  it('keeps the hero quiet between lines, also from one battle to the next', () => {
    const speech = new GrindSpeech();
    const said = [0, 1, 2, 3].flatMap((i) => play(speech, battle(`b${i}`, 'mon_slime', fight.slice(0, 20), i * 12_000), i * 12_000, 12_000)).filter((s) => s.actorId === 'me');
    expect(said.length).toBeGreaterThan(0);
    for (let i = 1; i < said.length; i++) expect(said[i].atMs - said[i - 1].atMs).toBeGreaterThanOrEqual(14_000);
  });

  it('says nothing about what happened before the arena was open, and the same lines for everyone', () => {
    const late = new GrindSpeech();
    expect(late.bubbles(battle('b1', 'mon_bandit', fight.slice(0, 10)), 40_000)).toEqual([]);
    const b = battle('b7', 'mon_bandit', fight);
    expect(play(new GrindSpeech(), b)).toEqual(play(new GrindSpeech(), b));
  });
});
