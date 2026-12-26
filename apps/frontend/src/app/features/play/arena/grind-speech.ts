/**
 * Speech of a hunt (presentation only): the party says the tournament's skill and item lines, now and then, and the
 * monsters answer: people talk, everything else growls, buzzes or hisses. Same rules as the tournament (SpeechDirector),
 * quieter, since battles follow one another without end. Every party member sees the same line.
 */
import { SPEECH_LINES, SpeechDirector, type SpeechBubble, type SpeechLine, type SpeechTrigger } from '../tournament/speech-director';
import type { ArenaBattle } from './arena.types';

type Lines = ReadonlyArray<SpeechLine>;
type MonsterTrigger = 'start' | 'attack' | 'crit' | 'low_hp' | 'kill' | 'interrupted' | 'ally_down' | 'win';
/** A sound is written the same in both languages. */
const sounds = (...texts: string[]): Lines => texts.map((text) => ({ en: text, pt: text }));

/** What a voice says; `any` covers every moment without lines of its own. */
type Voice = { any?: Lines } & Partial<Record<MonsterTrigger, Lines>>;

export const MONSTER_VOICES = {
  outlaw: {
    start: [{ en: 'Your gold or your life!', pt: 'O ouro ou a vida!' }, { en: 'Look what we have here…', pt: 'Olha só o que apareceu…' }, { en: 'Wrong road, friend.', pt: 'Pegou o caminho errado, parceiro.' }],
    attack: [{ en: 'Hand it over!', pt: 'Passa tudo!' }, { en: 'Hold still!', pt: 'Fica quieto aí!' }],
    crit: [{ en: 'Ha! Felt that?', pt: 'Rá! Sentiu essa?' }],
    low_hp: [{ en: 'Wait, wait! We can talk!', pt: 'Calma, calma! Vamos conversar!' }, { en: "This wasn't the plan…", pt: 'Não era esse o plano…' }],
    kill: [{ en: 'Easy money.', pt: 'Dinheiro fácil.' }],
    interrupted: [{ en: 'Hey! Not fair!', pt: 'Ei! Assim não vale!' }],
    ally_down: [{ en: "You'll pay for that!", pt: 'Você vai pagar por isso!' }],
    win: [{ en: 'Check their pockets!', pt: 'Revista os bolsos!' }],
  },
  forest: {
    start: [{ en: 'The forest does not want you here.', pt: 'A mata não quer você aqui.' }, { en: 'Not one step further!', pt: 'Nem mais um passo!' }],
    attack: [{ en: 'Leave!', pt: 'Vá embora!' }, { en: 'For the forest!', pt: 'Pela mata!' }],
    crit: [{ en: 'The forest never misses!', pt: 'A mata não erra!' }],
    low_hp: [{ en: 'The roots hold me up…', pt: 'As raízes me seguram…' }, { en: "I won't fall here!", pt: 'Eu não caio aqui!' }],
    kill: [{ en: 'Back to the earth.', pt: 'Volte pra terra.' }],
    interrupted: [{ en: 'You broke the chant!', pt: 'Você quebrou o canto!' }],
    ally_down: [{ en: 'The forest will remember!', pt: 'A mata vai lembrar disso!' }],
    win: [{ en: 'Silence, at last.', pt: 'Silêncio, enfim.' }],
  },
  arcane: {
    start: [{ en: 'A new test subject!', pt: 'Uma cobaia nova!' }, { en: 'The moon told me you would come.', pt: 'A lua me contou que você viria.' }],
    attack: [{ en: 'Breathe in… slowly.', pt: 'Respira fundo… devagar.' }, { en: 'Fascinating!', pt: 'Fascinante!' }],
    crit: [{ en: 'Precisely as calculated.', pt: 'Exatamente como calculei.' }],
    low_hp: [{ en: 'My notes! My notes!', pt: 'Minhas anotações!' }, { en: 'An unexpected result…', pt: 'Que resultado inesperado…' }],
    kill: [{ en: 'Experiment concluded.', pt: 'Experimento encerrado.' }],
    interrupted: [{ en: 'I had almost finished!', pt: 'Eu tava quase acabando!' }],
    ally_down: [{ en: 'A pity. Next sample!', pt: 'Uma pena. Próxima amostra!' }],
    win: [{ en: 'Science wins again.', pt: 'A ciência venceu de novo.' }],
  },
  sentinel: {
    start: [{ en: 'Halt. Intruder.', pt: 'Alto. Intruso.' }, { en: 'Nobody passes.', pt: 'Ninguém passa.' }],
    attack: [{ en: 'Out.', pt: 'Fora.' }, { en: 'Defend… the ruins…', pt: 'Defender… as ruínas…' }],
    low_hp: [{ en: 'Cracks… in the stone…', pt: 'Rachaduras… na pedra…' }],
    kill: [{ en: 'Intruder removed.', pt: 'Intruso removido.' }],
    any: sounds('Krrrk…', 'Grrrum…'),
  },
  skeleton: {
    start: [{ en: 'Join me in the grave!', pt: 'Vem pra cova comigo!' }, { en: 'I served a king… once.', pt: 'Eu já servi a um rei…' }],
    attack: [{ en: 'En garde!', pt: 'Em guarda!' }, { en: 'Rattle, rattle!', pt: 'Trec, trec, trec!' }],
    crit: [{ en: 'Right to the bone!', pt: 'Direto no osso!' }],
    low_hp: [{ en: "I've died before…", pt: 'Já morri antes…' }, { en: 'My ribs!', pt: 'Minhas costelas!' }],
    kill: [{ en: 'One more for the crypt.', pt: 'Mais um pra cripta.' }],
    ally_down: [{ en: 'He was all bones anyway.', pt: 'Aquele ali já era só osso.' }],
    win: [{ en: 'For the king!', pt: 'Pelo rei!' }],
    any: sounds('Kkkrrr…'),
  },
  ghost: { any: sounds('Uuuuuh…', 'Aaaaaah…', 'Huuuuu!') },
  beast: { any: sounds('Grrr!', 'Grrrrr…', 'RAAAWR!'), low_hp: sounds('Grrr… rrr…') },
  bull: { any: sounds('Grrrunf!', 'Hmmpf!', 'GRRROAR!') },
  horse: { any: sounds('Hiiirrr!', 'Brrrf!') },
  slime: { any: sounds('Blorp!', 'Blub… blub…', 'Splosh!') },
  buzz: { any: sounds('Bzzzz!', 'Bzz… bzz…', 'BZZZT!') },
  chitter: { any: sounds('Skrrii!', 'Tk-tk-tk…', 'Krrrsh!') },
  bat: { any: sounds('Skriii!', 'Iiiik!') },
  snake: { any: sounds('Ssssss…', 'Tssss!') },
  plant: { any: sounds('Shhhrrr…', 'Krrraak!', 'Grrruuum…') },
  golem: { any: sounds('GRRRUM!', 'Krrrk…', 'BRRROOM!') },
  wisp: { any: sounds('Fwoosh!', 'Vrrrumm…', 'Tzzz!') },
} satisfies Record<string, Voice>;
export type MonsterVoice = keyof typeof MONSTER_VOICES;

export const MONSTER_VOICE_OF: Record<string, MonsterVoice> = {
  mon_slime: 'slime', mon_fieldbat: 'bat', mon_mutantbee: 'buzz', mon_thornsprout: 'plant', mon_mudcrawler: 'chitter',
  mon_direwolf: 'beast', mon_gravelhorn: 'bull', mon_mudflatcrocodile: 'beast', mon_sandscorpion: 'chitter', mon_ridgebreaker: 'bull',
  mon_saltfangcrab: 'chitter', mon_needlebackstalker: 'beast', mon_giantspider: 'chitter', mon_duneraider: 'outlaw', mon_venomviper: 'snake',
  mon_bandit: 'outlaw', mon_giantmosquito: 'buzz', mon_rootboundbrute: 'plant', mon_unicorn: 'horse', mon_kwaiouaranger: 'forest',
  mon_giantmantis: 'chitter', mon_flamingtreant: 'plant', mon_moonleafarcanist: 'arcane', mon_mirageStalker: 'beast', mon_arcanewisp: 'wisp',
  mon_sacredforestguardian: 'forest', mon_aramaianwarden: 'forest', mon_ruinsguardian: 'sentinel', mon_boneknight: 'skeleton',
  mon_brokensentinel: 'sentinel', mon_cindergolem: 'golem', mon_wraith: 'ghost',
};

/** Of the party's own moments, the ones worded for a match do not fit a hunt. */
const HUNT_LINES: Partial<Record<SpeechTrigger, Lines>> = {
  start: [{ en: "Let's go!", pt: 'Bora!' }, { en: 'Here they come!', pt: 'Lá vêm eles!' }, { en: 'My turn!', pt: 'Deixa comigo!' }],
  win: [{ en: 'Too easy!', pt: 'Fácil demais!' }, { en: 'Who is next?', pt: 'Quem é o próximo?' }, { en: 'Any good loot?', pt: 'Caiu alguma coisa boa?' }],
};

export function monsterLines(monsterId: string | null, trigger: SpeechTrigger): Lines | null {
  const voice: Voice = MONSTER_VOICES[MONSTER_VOICE_OF[monsterId ?? ''] ?? 'beast'];
  return (voice as Partial<Record<string, Lines>>)[trigger] ?? voice.any ?? null;
}

const HUNT_QUIET_MS = 14_000;
/** An event older than this when first seen (the tab was hidden, the arena just opened) is not spoken late. */
const STALE_MS = 1_500;
/** How often each moment is worth a line in a hunt. */
const HUNT_ODDS = { start: 0.35, skill: 0.4, item: 0.5, attack: 0.12, crit: 0.35, low_hp: 0.6, kill: 0.4, ally_down: 0.6, interrupted: 0.7, blink_blocked: 0.7, win: 0.35 };

export class GrindSpeech {
  private battleId: string | null = null;
  private director: SpeechDirector | null = null;
  private next = 0;
  /** When each party member last spoke: kept from one battle to the next. */
  private readonly spokeAt = new Map<string, number>();

  bubbles(battle: ArenaBattle | null, nowMs: number): ReadonlyArray<SpeechBubble> {
    if (battle && battle.id !== this.battleId) this.open(battle, nowMs);
    if (!this.director) return [];
    if (battle) this.feed(battle, nowMs);
    // The id names the battle: a new director numbers its lines from 1 again.
    return this.director.bubbles(nowMs).map((b) => ({ ...b, id: `${this.battleId}:${b.id}` }));
  }

  private open(battle: ArenaBattle, nowMs: number): void {
    this.battleId = battle.id;
    this.next = 0;
    const kinds = new Map(battle.actors.map((a) => [a.id, a]));
    // Monster ids repeat from battle to battle: only the party's silence carries over.
    for (const id of [...this.spokeAt.keys()]) if (kinds.get(id)?.kind !== 'character') this.spokeAt.delete(id);
    this.director = new SpeechDirector(battle.id, battle.actors.map((a) => ({ id: a.id, team: a.team, maxHp: a.maxHp, position: a.start })), {
      quietMs: HUNT_QUIET_MS, odds: HUNT_ODDS, spokeAt: this.spokeAt,
      lines: (id, trigger) => {
        const actor = kinds.get(id);
        if (actor?.kind === 'character') return trigger === 'attack' ? null : HUNT_LINES[trigger] ?? SPEECH_LINES[trigger];
        return monsterLines(actor?.monsterId ?? null, trigger);
      },
    });
    if (nowMs - battle.startAtMs < STALE_MS) this.director.start(nowMs);
  }

  private feed(battle: ArenaBattle, nowMs: number): void {
    const due = [];
    const until = Math.min(nowMs, battle.endAtMs, battle.flee?.atMs ?? Infinity);
    for (; this.next < battle.events.length; this.next++) {
      const event = battle.events[this.next];
      if (battle.startAtMs + event.tick * battle.tickMs > until) break;
      due.push(event);
    }
    const fresh = due.filter((e) => nowMs - (battle.startAtMs + e.tick * battle.tickMs) < STALE_MS);
    const stale = due.slice(0, due.length - fresh.length);
    if (stale.length) this.director!.onEvents(stale, nowMs, true);
    if (fresh.length) this.director!.onEvents(fresh, nowMs);
  }
}
