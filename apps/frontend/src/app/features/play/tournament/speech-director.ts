/**
 * Speech bubbles of the tournament fighters (presentation only): their skills, items and moments of the fight,
 * in the lines the user approved (docs/superpowers/specs/2026-12-15-speech-lines-draft.md), and their owner's
 * global-chat messages. Every viewer sees the same line: the pick is a hash of the battle and the event.
 */
import type { ArenaCell, ArenaEvent } from '../arena/arena.types';
import { channelInterrupted } from '../arena/vfx/vfx-projection';

export interface SpeechLine { en: string; pt: string }

export const SPEECH_LINES = {
  'skill:power_strike': [{ en: 'Power Strike!', pt: 'Golpe Poderoso!' }, { en: 'Feel the steel!', pt: 'Sinta o aço!' }, { en: 'Hrraah!', pt: 'Hrraah!' }],
  'skill:heavy_swing': [{ en: 'Heavy Swing… clear the way!', pt: 'Golpe Pesado… abram caminho!' }, { en: 'Everyone, down!', pt: 'Todo mundo pro chão!' }, { en: 'This blade weighs a ton!', pt: 'Essa lâmina pesa uma tonelada!' }],
  'skill:blinkstrike': [{ en: 'Blinkstrike! Behind you!', pt: 'Golpe Relâmpago! Tô atrás de você!' }, { en: 'Now you see me…', pt: 'Agora você me vê…' }, { en: 'Too slow!', pt: 'Lento demais!' }],
  'skill:violent_shot': [{ en: 'Violent Shot! Back off!', pt: 'Tiro Violento! Pra trás!' }, { en: 'Fly, little arrow!', pt: 'Voa, flechinha!' }, { en: 'Out of my face!', pt: 'Sai da minha frente!' }],
  'skill:fire_ball': [{ en: 'Fire Ball!', pt: 'Bola de Fogo!' }, { en: 'Catch!', pt: 'Pega essa!' }, { en: 'Burn!', pt: 'Queima!' }],
  'skill:fire_blast': [{ en: 'Mighty Fire Blast… come destroy my enemies!', pt: 'Poderosa Explosão de Fogo… venha destruir meus inimigos!' }, { en: 'Feel the inferno!', pt: 'Sintam o inferno!' }, { en: 'Everything burns!', pt: 'Tudo vai queimar!' }],
  'skill:light_of_heaven': [{ en: 'Light of Heaven, heal us!', pt: 'Luz Celestial, nos cure!' }, { en: "Hold on, I've got you!", pt: 'Aguenta firme, tô contigo!' }, { en: 'The light protects!', pt: 'A luz protege!' }],
  'skill:wisp_flow': [{ en: 'Go, little wisp!', pt: 'Vai, fogo-fátuo!' }, { en: 'Light Wisp!', pt: 'Fogo-fátuo!' }, { en: 'Shine on them!', pt: 'Brilha neles!' }],
  'skill:war_cry': [{ en: 'For glory!!', pt: 'Pela glória!!' }, { en: 'Stand your ground!', pt: 'Segurem a linha!' }, { en: 'WAAARGH!', pt: 'AAAAARGH!' }],
  'skill:magic_barrier': [{ en: 'Magic Barrier!', pt: 'Barreira Mágica!' }, { en: 'Not a scratch!', pt: 'Nem um arranhão!' }, { en: 'Shields up!', pt: 'Escudo erguido!' }],
  'item:hp': [{ en: 'Aaah! A potion!', pt: 'Aaah! Uma poção!' }, { en: 'Gulp… much better.', pt: 'Glup… bem melhor.' }],
  'item:sp': [{ en: 'Mana, mana, mana!', pt: 'Mana, mana, mana!' }, { en: 'Refueling!', pt: 'Reabastecendo!' }],
  'item:elixir': [{ en: 'Aaah! {item}!', pt: 'Aaah! {item}!' }, { en: 'Back in the fight!', pt: 'De volta à luta!' }],
  'item:antidote': [{ en: 'Bleh… antidote.', pt: 'Eca… antídoto.' }],
  'item:tonic': [{ en: 'Bottoms up!', pt: 'Saúde!' }, { en: '{item}, here we go!', pt: '{item}, lá vamos nós!' }],
  'item:fairy': [{ en: 'Fairy, save me!', pt: 'Fada, me salva!' }],
  'item:tea': [{ en: 'Tea time, even in battle.', pt: 'Hora do chá, até na batalha.' }],
  start: [{ en: "Let's go!", pt: 'Bora!' }, { en: 'For my team!', pt: 'Pelo meu time!' }],
  crit: [{ en: 'Take that!', pt: 'Toma essa!' }, { en: 'Critical!', pt: 'Crítico!' }, { en: 'Bullseye!', pt: 'Na mosca!' }],
  kill: [{ en: 'Next!', pt: 'Próximo!' }, { en: 'One down!', pt: 'Menos um!' }, { en: 'Stay down!', pt: 'Fica aí no chão!' }],
  low_hp: [{ en: 'Not yet!', pt: 'Ainda não!' }, { en: 'Is that all?', pt: 'Só isso?' }, { en: 'I need help here!', pt: 'Preciso de ajuda aqui!' }],
  ally_down: [{ en: 'Nooo!', pt: 'Nããão!' }, { en: "I'll avenge you!", pt: 'Vou te vingar!' }],
  interrupted: [{ en: 'My spell!', pt: 'Meu feitiço!' }, { en: 'Hey, I was casting!', pt: 'Ei, eu tava conjurando!' }],
  blink_blocked: [{ en: 'Nowhere to land!', pt: 'Não tem onde pousar!' }],
  win: [{ en: 'We won!', pt: 'Ganhamos!' }, { en: 'Too easy!', pt: 'Fácil demais!' }],
} satisfies Record<string, ReadonlyArray<SpeechLine>>;
/** `attack`: an ordinary blow; only the monsters of a hunt have something to say about it. */
export type SpeechTrigger = keyof typeof SPEECH_LINES | 'attack';

/** How a hunt differs from a match (grind-speech.ts): its own lines, less often. The defaults are the tournament's. */
export interface SpeechOptions {
  lines?: (actorId: string, trigger: SpeechTrigger) => ReadonlyArray<SpeechLine> | null;
  /** Chance of each moment being spoken; `skill` and `item` cover all of theirs. */
  odds?: Partial<Record<SpeechTrigger | 'skill' | 'item', number>>;
  /** Silence between two lines of the same fighter. */
  quietMs?: number;
  /** When each fighter last spoke, shared between directors. */
  spokeAt?: Map<string, number>;
}

const ITEM_TRIGGERS: Record<string, SpeechTrigger> = {
  pot_hp_small: 'item:hp', pot_hp_medium: 'item:hp', pot_hp_large: 'item:hp',
  pot_sp_small: 'item:sp', pot_sp_medium: 'item:sp', pot_sp_large: 'item:sp',
  elixir: 'item:elixir', elixir_greater: 'item:elixir', greater_elixir: 'item:elixir', mega_elixir: 'item:elixir',
  antidote: 'item:antidote',
  tonic_fontoura: 'item:tonic', tonic_kombucha: 'item:tonic', tonic_haste_shot: 'item:tonic', tonic_capo: 'item:tonic',
  fairy_in_a_bottle: 'item:fairy', super_tonic_sapupema_tea: 'item:tea',
};
export function itemTrigger(itemId: string): SpeechTrigger | null { return ITEM_TRIGGERS[itemId] ?? null; }

const LINE_MS = 2_500;
const QUIET_MS = 6_000;
const MAX_LINES = 2;
const CHAT_MIN_MS = 6_000, CHAT_MAX_MS = 10_000, CHAT_FREE_CHARS = 70, CHAT_CHARS_PER_S = 15, CHAT_MAX_CHARS = 120;

/** How long an owner's chat message stays over their fighter (user-approved). */
export function chatDurationMs(text: string): number {
  const extra = Math.ceil(Math.max(0, text.length - CHAT_FREE_CHARS) / CHAT_CHARS_PER_S);
  return Math.min(CHAT_MAX_MS, CHAT_MIN_MS + extra * 1000);
}
export function chatText(text: string): string {
  const t = text.trim();
  return t.length > CHAT_MAX_CHARS ? t.slice(0, CHAT_MAX_CHARS - 1) + '…' : t;
}

export interface SpeechBubble {
  id: string; actorId: string; kind: 'line' | 'chat';
  line?: SpeechLine; item?: string; text?: string;
  /** Skill and item lines beat quips. */
  priority: boolean;
  untilMs: number;
}
interface Fighter { id: string; team: 'a' | 'b'; maxHp: number; position: ArenaCell }

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}

export class SpeechDirector {
  private readonly fighters: Map<string, Fighter>;
  private readonly position = new Map<string, ArenaCell>();
  private readonly dead = new Set<string>();
  private readonly lowHpSaid = new Set<string>();
  private readonly casting = new Map<string, string>();
  private readonly lastHitBy = new Map<string, string>();
  private readonly lastSpokeAt: Map<string, number>;
  /** Catching up on events already past: tracked, not spoken. */
  private muted = false;
  private live: SpeechBubble[] = [];
  private serial = 0;
  private started = false;
  private won = false;

  constructor(private readonly battleId: string, fighters: ReadonlyArray<Fighter>, private readonly options: SpeechOptions = {}) {
    this.lastSpokeAt = options.spokeAt ?? new Map<string, number>();
    this.fighters = new Map(fighters.map((f) => [f.id, f]));
    for (const f of fighters) this.position.set(f.id, f.position);
  }

  /** "Battle!": one fighter of each side cheers. */
  start(nowMs: number): void {
    if (this.started) return;
    this.started = true;
    for (const team of ['a', 'b'] as const) {
      const side = [...this.fighters.values()].filter((f) => f.team === team && !this.dead.has(f.id));
      if (side.length) this.line(side[hash(`${this.battleId}:start:${team}`) % side.length].id, 'start', `start:${team}`, nowMs, false);
    }
  }

  onEvents(events: ReadonlyArray<ArenaEvent>, nowMs: number, muted = false): void {
    this.started = true;
    this.muted = muted;
    for (const e of events) {
      const p = e.payload ?? {};
      const seed = `${e.tick}:${e.actorId}:${e.action}`;
      for (const [id, state] of Object.entries(e.actorStates ?? {})) {
        if (state.position) this.position.set(id, state.position);
        const f = this.fighters.get(id);
        if (f && f.maxHp > 0 && state.hp > 0 && state.hp / f.maxHp < 0.25 && !this.lowHpSaid.has(id) && !this.dead.has(id)) {
          this.lowHpSaid.add(id);
          this.line(id, 'low_hp', `${seed}:low:${id}`, nowMs, false);
        }
      }
      const target = e.targetIds?.[0];
      // Guardian Link: the guard's part comes from the friend in the log, but whoever struck the friend dealt it.
      if (e.action === 'damage_shared') { const striker = this.lastHitBy.get(e.actorId); if (target && striker) this.lastHitBy.set(target, striker); }
      else if (target && target !== e.actorId && (Number(p['damage']) > 0)) this.lastHitBy.set(target, e.actorId);
      switch (e.action) {
        case 'cast_start': {
          const skill = String(p['skillId'] ?? '');
          this.casting.set(e.actorId, skill);
          this.skillLine(e.actorId, skill, seed, nowMs);
          break;
        }
        case 'use_skill': {
          const skill = String(p['skillId'] ?? '');
          if (p['reason'] === 'blink_blocked') { this.line(e.actorId, 'blink_blocked', seed, nowMs, false); break; }
          if (this.casting.get(e.actorId) === skill) { this.casting.delete(e.actorId); break; }
          this.skillLine(e.actorId, skill, seed, nowMs);
          if (p['crit'] === true && p['hit'] !== false) this.chance(e.actorId, 'crit', seed, nowMs, 0.35);
          break;
        }
        case 'channel_end':
          if (channelInterrupted(e)) this.line(e.actorId, 'interrupted', seed, nowMs, false);
          break;
        case 'cast_interrupted':
          this.casting.delete(e.actorId);
          this.line(e.actorId, 'interrupted', seed, nowMs, false);
          break;
        case 'use_item': {
          const trigger = itemTrigger(String(p['itemId'] ?? ''));
          if (trigger) this.line(e.actorId, trigger, seed, nowMs, true, String(p['itemId']));
          break;
        }
        case 'ko': this.onKo(e.actorId, seed, nowMs); break;
        // Whoever comes back: the actor is the one who revived them.
        case 'revive': { const back = e.targetIds?.[0] ?? e.actorId; this.dead.delete(back); this.lowHpSaid.delete(back); break; }
        default:
          if (p['crit'] === true && p['hit'] !== false) this.chance(e.actorId, 'crit', seed, nowMs, 0.35);
          else if (Number(p['damage']) > 0 && target !== e.actorId) this.chance(e.actorId, 'attack', seed, nowMs, 0);
      }
    }
    this.muted = false;
  }

  /** The owner of a fighter wrote in the global chat: the fighter says it, if alive in this match. */
  say(actorId: string, text: string, nowMs: number): boolean {
    if (!this.fighters.has(actorId) || this.dead.has(actorId)) return false;
    const said = chatText(text);
    if (!said) return false;
    this.live = this.live.filter((b) => b.actorId !== actorId);
    this.live.push({ id: `chat:${++this.serial}`, actorId, kind: 'chat', text: said, priority: true, untilMs: nowMs + chatDurationMs(said) });
    return true;
  }

  bubbles(nowMs: number): SpeechBubble[] {
    this.live = this.live.filter((b) => b.untilMs > nowMs);
    return this.live;
  }

  private onKo(victim: string, seed: string, nowMs: number): void {
    this.dead.add(victim);
    this.casting.delete(victim);
    this.live = this.live.filter((b) => b.actorId !== victim);
    const fallen = this.fighters.get(victim);
    if (!fallen) return;
    const killer = this.lastHitBy.get(victim);
    if (killer && !this.dead.has(killer)) this.chance(killer, 'kill', `${seed}:kill`, nowMs, 0.6);
    const allies = [...this.fighters.values()].filter((f) => f.team === fallen.team && !this.dead.has(f.id));
    if (!allies.length) {
      if (this.won) return;
      this.won = true;
      const winners = [...this.fighters.values()].filter((f) => f.team !== fallen.team && !this.dead.has(f.id));
      if (winners.length) this.line(winners[hash(`${this.battleId}:${seed}:win`) % winners.length].id, 'win', `${seed}:win`, nowMs, true, undefined, true);
      return;
    }
    const at = this.position.get(victim) ?? fallen.position;
    const distance = (f: Fighter) => { const p = this.position.get(f.id) ?? f.position; return Math.hypot(p.row - at.row, p.column - at.column); };
    const nearest = allies.reduce((best, f) => (distance(f) < distance(best) ? f : best));
    this.chance(nearest.id, 'ally_down', `${seed}:ally`, nowMs, 0.6);
  }

  private skillLine(actorId: string, skill: string, seed: string, nowMs: number): void {
    const trigger = `skill:${skill}`;
    if (trigger in SPEECH_LINES) this.line(actorId, trigger as SpeechTrigger, seed, nowMs, true);
  }

  private chance(actorId: string, trigger: SpeechTrigger, seed: string, nowMs: number, odds: number): void {
    if (this.lucky(this.options.odds?.[trigger] ?? odds, `${seed}:odds`)) this.speak(actorId, trigger, seed, nowMs, false);
  }

  private lucky(odds: number, seed: string): boolean { return (hash(`${this.battleId}:${seed}`) % 1000) / 1000 < odds; }

  /** A line said every time in a match, and by its odds in a hunt. */
  private line(actorId: string, trigger: SpeechTrigger, seed: string, nowMs: number, priority: boolean, item?: string, force = false): void {
    const group = trigger.startsWith('skill:') ? 'skill' : trigger.startsWith('item:') ? 'item' : trigger;
    const odds = this.options.odds?.[group];
    if (odds === undefined || this.lucky(odds, `${seed}:${trigger}:odds`)) this.speak(actorId, trigger, seed, nowMs, priority, item, force);
  }

  private speak(actorId: string, trigger: SpeechTrigger, seed: string, nowMs: number, priority: boolean, item?: string, force = false): void {
    if (this.muted || !this.fighters.has(actorId) || this.dead.has(actorId)) return;
    const pool = this.options.lines ? this.options.lines(actorId, trigger) : trigger === 'attack' ? null : SPEECH_LINES[trigger];
    if (!pool?.length) return;
    const live = this.bubbles(nowMs);
    if (live.some((b) => b.actorId === actorId && b.kind === 'chat')) return;
    if (!force && nowMs - (this.lastSpokeAt.get(actorId) ?? -Infinity) < (this.options.quietMs ?? QUIET_MS)) return;
    const lines = live.filter((b) => b.kind === 'line');
    if (lines.length >= MAX_LINES) {
      const quip = (force || priority) ? lines.find((b) => !b.priority) : undefined;
      if (!quip) return;
      this.live = live.filter((b) => b !== quip);
    }
    this.live = this.live.filter((b) => b.actorId !== actorId);
    this.live.push({
      id: `line:${++this.serial}`, actorId, kind: 'line', priority, item, untilMs: nowMs + LINE_MS,
      line: pool[hash(`${this.battleId}:${seed}:${trigger}`) % pool.length],
    });
    this.lastSpokeAt.set(actorId, nowMs);
  }
}
