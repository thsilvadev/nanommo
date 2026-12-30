#!/usr/bin/env node
// Mixes the sounds of the skills, statuses and moments of plan 7 from CC0 recordings and a few synthesised tones.
//   node tools/arena-assets/sounds/build-skill-sounds.mjs [--only <name prefix>] [--source <dir>]
// source: the CC0 packs, one folder each (default ~/Documents/Projetos/nanommo-sons-candidatos/skills-cc0, not versioned).
// Writes apps/frontend/public/assets/sounds/skills/*.webm (Opus, mono) and CREDITS.md. Needs ffmpeg with libopus.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../../../apps/frontend/public/assets/sounds/skills');
const arg = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : fallback; };
const only = arg('--only', '');
const source = path.resolve(arg('--source', path.join(os.homedir(), 'Documents/Projetos/nanommo-sons-candidatos/skills-cc0')));
const RATE = 48000;

/** Folder of the pack → [title, author, page on opengameart.org/content/]. All CC0. */
const PACKS = {
  rpg: ['80 CC0 RPG SFX', 'rubberduck', '80-cc0-rpg-sfx'],
  creature: ['80 CC0 creature SFX', 'rubberduck', '80-cc0-creature-sfx'],
  sfx1: ['100 CC0 SFX', 'rubberduck', '100-cc0-sfx'],
  sfx2: ['100 CC0 SFX #2', 'rubberduck', '100-cc0-sfx-2'],
  breaking: ['75 CC0 breaking / falling / hit sfx', 'rubberduck', '75-cc0-breaking-falling-hit-sfx'],
  mud: ['25 CC0 mud sfx', 'rubberduck', '25-cc0-mud-sfx'],
  loops: ['30 CC0 SFX loops', 'rubberduck', '30-cc0-sfx-loops'],
  pack: ['RPG Sound Pack', 'artisticdude', 'rpg-sound-pack'],
  kenney: ['50 RPG sound effects', 'Kenney', '50-rpg-sound-effects'],
  swords: ['20 Sword Sound Effects (Attacks and Clashes)', 'StarNinjas', '20-sword-sound-effects-attacks-and-clashes'],
  electric: ['Electricity Game Sound Pack', 'faxcorp', 'electricity-game-sound-pack'],
  avalanche: ['25 sounds from Avalanche minigame', 'fvcalderan', '25-sounds-from-avalanche-minigame'],
  bones: ['Bones rattle', 'congusbongus', 'bones-rattle'],
  bones2: ['Bones 2', 'AntumDeluge', 'bones-2'],
  freeze: ['Freeze Spell', 'artisticdude', 'freeze-spell-0'],
  ice: ['Ice spells', 'bart', 'ice-spells'],
  clock: ['Ticking clock', 'bart', 'ticking-clock'],
  bells: ['Bell dings/chimes', 'PWL', 'bell-dingschimes'],
  heal: ['Magic words, healing sound effect', 'Spring Spring', 'magic-words-healing-sound-effect'],
  ghost: ['Ghost breath', 'qubodup', 'ghost-breath'],
  moans: ['Ghost monster voice moaning, growling', 'qubodup', 'ghost-monster-voice-moaning-growling'],
};

// --- Recipes -----------------------------------------------------------------------------------------------------------
/** A recording. at: seconds; g: dB over its own peak; rate: speed and pitch; lp/hp: Hz; from/len: the part used; rev: backwards. */
const s = (file, o = {}) => ({ file, ...o });
/** A tone. f → f2 over its length; parts: [multiple, level]; decay: seconds to fall to a third; vib: [Hz, share]; attack: seconds. */
const tone = (f, len, o = {}) => ({ tone: f, len, ...o });
/** Noise in a band that slides from f to f2; swell: where in its length it peaks (0 to 1). */
const wind = (f, f2, len, o = {}) => ({ wind: f, f2, len, ...o });
const BELL = [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.9, 0.1]];
const GLASS = [[1, 1], [2.32, 0.6], [4.25, 0.35], [6.63, 0.2]];
const HORN = [[1, 1], [2, 0.7], [3, 0.55], [4, 0.35], [5, 0.2], [6, 0.12]];
const string = (at, f = 150, g = -4) => [tone(f, 0.22, { f2: f * 0.82, at, g, decay: 0.05, parts: [[1, 1], [2, 0.6], [3, 0.4], [4.1, 0.3], [6.2, 0.2]] }), wind(2600, 900, 0.16, { at: at + 0.015, g: g - 6, swell: 0.15 })];
const run = (files, every, o = {}) => files.map((file, i) => s(file, { ...o, at: (o.at ?? 0) + i * every, g: (o.g ?? 0) + (o.fade ?? 0) * i }));
const chime = (notes, every, o = {}) => notes.map((f, i) => tone(f, o.len ?? 0.7, { at: (o.at ?? 0) + i * every, g: o.g ?? -8, decay: o.decay ?? 0.18, parts: o.parts ?? BELL }));

/**
 * name → { layers, loud: dB of its loudest 200 ms, verb: 0 to 1, loop: seconds of crossfade }. Families, so a weapon is
 * known by ear: Sword clean steel; Greatsword weight; Dagger thin and whispered; Bow string and wood; Staff fire roars, ice
 * cracks; Rod chimes against breath and bones; Shield bronze; Rune glass and electricity.
 */
const SOUNDS = {
  // Sword
  riposte: { loud: -15, layers: [s('pack/sword-unsheathe3.wav'), s('pack/metal-ringing.wav', { at: 0.16, g: -12, rate: 1.2 })] },
  riposte_parry: { loud: -11, verb: 0.15, layers: [s('swords/sword_clash.3.ogg'), tone(1760, 0.8, { g: -7, decay: 0.2, parts: BELL }), s('pack/metal-ringing.wav', { at: 0.02, g: -8, rate: 1.35 })] },
  rupture: { loud: -11, layers: [s('swords/sword.9.ogg', { from: 0.12 }), s('rpg/creature_slime_02.ogg', { at: 0.2, g: -3 }), s('breaking/bfh1_wood_hit_02.ogg', { at: 0.2, g: -5 }), s('creature/spit_03.ogg', { at: 0.3, g: -9, rate: 0.85 })] },
  sunder: { loud: -12, layers: [s('breaking/bfh1_metal_hit_03.ogg'), s('swords/sword_clash.8.ogg', { g: -7, rate: 0.8 }), s('breaking/bfh1_metal_falling_02.ogg', { at: 0.12, g: -8, rate: 0.9 })] },
  execute: { loud: -9, verb: 0.2, layers: [s('swords/sword.8.ogg', { g: -4, rate: 0.85 }), s('sfx1/slam_02.ogg', { at: 0.05, rate: 0.75 }), tone(62, 0.6, { f2: 38, at: 0.05, g: 1, decay: 0.2 }), s('rpg/blade_03.ogg', { at: 0.03, g: -8, rate: 0.8 })] },
  execute_fail: { loud: -16, layers: [s('breaking/bfh1_wood_hit_02.ogg', { rate: 0.8 }), s('sfx1/metal_07.ogg', { g: -9, rate: 0.75, lp: 700 })] },
  rally: { loud: -13, verb: 0.2, layers: [tone(294, 0.22, { g: -5, attack: 0.03, decay: 0.3, parts: HORN }), tone(440, 0.6, { at: 0.2, g: -4, attack: 0.03, decay: 0.35, parts: HORN }), tone(587, 0.55, { at: 0.24, g: -9, attack: 0.03, decay: 0.35, parts: HORN }), s('sfx2/sfx100v2_wood_hit_01.ogg', { g: -6 })] },
  // Greatsword
  whirlwind_loop: { loud: -17, loop: 0.25, layers: [wind(180, 900, 2.25, { g: 0, swell: 0.8, q: 1.2 }), wind(400, 1700, 2.25, { g: -8, swell: 0.82, q: 2 }), wind(120, 160, 2.25, { g: -10, swell: 0.5, q: 0.8, floor: 0.6 })] },
  whirlwind_hit: { loud: -12, layers: [s('sfx1/slam_03.ogg', { rate: 0.9 }), s('swords/sword.5.ogg', { from: 0.1, g: -5, rate: 0.8 })] },
  earthbreaker: { loud: -9, verb: 0.12, layers: [s('sfx1/slam_02.ogg', { rate: 0.7 }), tone(70, 0.5, { f2: 35, g: 0, decay: 0.16 }), s('breaking/bfh1_rock_breaking_01.ogg', { at: 0.03, g: -3, rate: 0.8 }), s('breaking/bfh1_rock_falling_01.ogg', { at: 0.22, g: -8, rate: 0.85 })] },
  blood_rage: { loud: -11, layers: [s('creature/roar_02.ogg', { rate: 0.95 }), s('creature/troll_02.ogg', { g: -4, rate: 0.75 }), ...run(['breaking/bfh1_wood_hit_02.ogg', 'breaking/bfh1_wood_hit_02.ogg'], 0.2, { at: 0.55, g: -3, rate: 0.6, fade: -2 })] },
  last_stand: { loud: -10, verb: 0.2, layers: [...run(['breaking/bfh1_wood_hit_02.ogg', 'breaking/bfh1_wood_hit_02.ogg', 'breaking/bfh1_wood_hit_02.ogg'], 0.28, { rate: 0.55 }), s('sfx1/gong_02.ogg', { g: -7, rate: 0.8 }), s('creature/breath.ogg', { at: 0.3, g: -12, rate: 0.8 })] },
  reaper: { loud: -11, verb: 0.15, layers: [wind(300, 1500, 0.45, { g: -5, swell: 0.75, q: 1.5 }), s('swords/sword.10.ogg', { at: 0.12, g: -3, rate: 0.7 }), s('sfx1/slam_02.ogg', { at: 0.34, g: -3, rate: 0.8 }), s('pack/shade9.wav', { at: 0.2, g: -11, rate: 0.8 })] },
  // Dagger
  shadow_step: { loud: -16, verb: 0.15, layers: [wind(3200, 500, 0.5, { g: -2, swell: 0.12, q: 1.5 }), s('pack/shade1.wav', { g: -9, rate: 1.3 }), s('pack/cloth.wav', { g: -6, rate: 1.2 })] },
  venom_blade: { loud: -15, layers: [s('kenney/drawKnife1.ogg', { g: -3 }), s('mud/mud_06.ogg', { at: 0.2, g: -4, rate: 1.4 }), s('mud/mud_10.ogg', { at: 0.38, g: -7, rate: 1.6 }), s('creature/spit_02.ogg', { at: 0.12, g: -13, rate: 1.4 })] },
  steal: { loud: -15, layers: [s('pack/cloth.wav', { rate: 1.6, g: -4 }), s('pack/coin3.wav', { at: 0.11, g: -2 }), s('rpg/item_coins_01.ogg', { at: 0.18, g: -10, rate: 1.2 })] },
  throatchaser: { loud: -13, layers: [s('swords/sword.4.ogg', { rate: 1.15 }), s('creature/breath.ogg', { at: 0.13, len: 0.22, g: -5, rate: 1.25 }), s('rpg/creature_misc_02.ogg', { at: 0.12, g: -8 })] },
  sand: { loud: -14, layers: [wind(5200, 3000, 0.42, { swell: 0.15, q: 0.7 }), s('rpg/stones_01.ogg', { g: -7, rate: 1.3, hp: 1200 }), s('breaking/bfh1_rock_falling_07.ogg', { at: 0.1, g: -10, rate: 1.4 })] },
  ambush: { loud: -17, layers: [s('kenney/drawKnife2.ogg', { g: -2, rate: 1.1 }), tone(98, 0.6, { f2: 110, g: -7, attack: 0.35, decay: 0.2, parts: [[1, 1], [1.5, 0.5], [2, 0.3]] })] },
  // Bow
  concentration: { loud: -16, verb: 0.2, layers: [s('kenney/creak2.ogg', { g: -3, rate: 0.85 }), ...chime([659, 988], 0.12, { at: 0.5, g: -7, decay: 0.25 })] },
  arrow_rain: { loud: -14, layers: [...string(0, 170), ...string(0.07, 155, -6), ...string(0.14, 185, -7), wind(900, 3200, 0.4, { at: 0.12, g: -10, swell: 0.5, q: 2 })] },
  arrow_rain_hit: { loud: -12, layers: [wind(4200, 1400, 0.25, { g: -8, swell: 0.6, q: 2 }), ...run(['rpg/wood_05.ogg', 'rpg/wood_03.ogg', 'sfx2/sfx100v2_wood_04.ogg', 'rpg/wood_05.ogg', 'rpg/wood_03.ogg'], 0.075, { at: 0.12, g: -1, rate: 1.1, fade: -1.5 })] },
  pinning_shot: { loud: -14, layers: [...string(0, 145)] },
  pinning_hit: { loud: -12, layers: [s('rpg/wood_05.ogg', { rate: 0.95 }), s('kenney/creak1.ogg', { at: 0.08, g: -4, rate: 0.9 }), s('breaking/bfh1_wood_breaking_03.ogg', { at: 0.1, g: -9 }), s('kenney/creak3.ogg', { at: 0.4, g: -7, rate: 0.8 })] },
  hunters_mark: { loud: -14, verb: 0.15, layers: [s('sfx2/sfx100v2_wood_hit_01.ogg', { rate: 0.8 }), s('sfx2/sfx100v2_wood_hit_01.ogg', { at: 0.16, rate: 0.95, g: -2 }), tone(784, 0.6, { at: 0.17, g: -10, decay: 0.16, parts: BELL })] },
  piercing_release: { loud: -11, verb: 0.1, layers: [...string(0, 96, 0), tone(220, 0.5, { f2: 440, g: -7, decay: 0.2, parts: GLASS }), s('rpg/spell_01.ogg', { g: -8, rate: 0.85 })] },
  piercing_flight: { loud: -21, loop: 0.3, layers: [tone(110, 2.3, { g: 0, vib: [5, 0.012], parts: [[1, 1], [1.5, 0.6], [2, 0.5], [3, 0.2]] }), wind(1100, 1100, 2.3, { g: -10, q: 3, floor: 0.7, swell: 0.5 })] },
  piercing_hit: { loud: -11, layers: [s('sfx2/sfx100v2_glass_02.ogg', { g: -2 }), s('rpg/spell_01.ogg', { rate: 1.1, g: -3 }), s('rpg/wood_05.ogg', { g: -4 })] },
  // Staff
  fire_ball: { loud: -11, layers: [s('rpg/spell_fire_07.ogg', { rate: 0.9 }), s('rpg/spell_fire_06.ogg', { g: -3 }), tone(85, 0.4, { f2: 45, g: -3, decay: 0.12 })] },
  blink: { loud: -14, verb: 0.15, layers: [s('rpg/spell_02.ogg', { g: -3 }), wind(500, 3800, 0.25, { g: -4, swell: 0.85, q: 2 }), tone(880, 0.35, { f2: 1320, at: 0.16, g: -10, decay: 0.1, parts: GLASS })] },
  fire_wall: { loud: -13, layers: [s('rpg/spell_fire_03.ogg', { rate: 0.85 }), s('rpg/spell_fire_05.ogg', { g: -3, rate: 0.8 }), s('loops/rolling.ogg', { g: -8, out: 0.4 })] },
  ice_bolt: { loud: -12, layers: [s('ice/ice.wav', { from: 0.08, g: -2, rate: 1.1, out: 0.2 }), s('breaking/bfh1_glass_hit_02.ogg', { at: 0.03, g: -3 }), tone(1480, 0.35, { g: -12, decay: 0.08, parts: GLASS })] },
  frost_heart: { loud: -11, verb: 0.12, layers: [s('freeze/freeze.wav', { from: 0.35, len: 0.9, g: -3, out: 0.3 }), s('sfx1/door_close_04.ogg', { at: 0.42, rate: 0.75, g: 0 }), s('breaking/bfh1_glass_breaking_04.ogg', { at: 0.46, g: -10, rate: 0.8 })] },
  blizzard_loop: { loud: -19, loop: 0.6, layers: [wind(500, 900, 4.6, { q: 1.5, floor: 0.55, swell: 0.4 }), wind(1500, 1100, 4.6, { g: -7, q: 4, floor: 0.35, swell: 0.65 }), s('avalanche/gust.ogg', { at: 0.8, g: -6 })] },
  blizzard_hit: { loud: -15, layers: [s('breaking/bfh1_glass_falling_02.ogg', { g: -3 }), s('ice/ice.wav', { from: 0.1, g: -4, rate: 1.25, out: 0.2 })] },
  // Rod
  dispel: { loud: -15, verb: 0.25, layers: [wind(900, 4200, 0.45, { g: -8, swell: 0.7, q: 1.5 }), ...chime([1047, 1319, 1568], 0.08, { at: 0.12, g: -5 })] },
  saviors_martyr: { loud: -13, verb: 0.35, layers: [s('heal/health_restore.wav', { g: -2, out: 0.5, len: 2.1 }), ...chime([523, 659, 784, 1047], 0.11, { at: 0.1, g: -9, decay: 0.3 })] },
  life_blow: { loud: -11, verb: 0.35, layers: [s('sfx2/sfx100v2_wood_hit_01.ogg', { rate: 0.7 }), wind(400, 3000, 0.7, { g: -8, swell: 0.8 }), tone(262, 1.4, { at: 0.4, g: -7, attack: 0.05, decay: 0.5, parts: HORN }), ...chime([523, 784, 1047, 1568], 0.09, { at: 0.45, g: -6, decay: 0.35, len: 1.1 })] },
  madness: { loud: -13, verb: 0.3, layers: [s('moans/qubodup-GhostMoan01.wav', { len: 1.6, rate: 1.5, out: 0.5, hp: 90 }), s('pack/shade12.wav', { g: -4, rate: 0.75 }), tone(87, 1.3, { g: -8, vib: [6, 0.03], attack: 0.2, decay: 0.8, parts: [[1, 1], [1.06, 0.8], [2.1, 0.4]] })] },
  soul: { loud: -15, verb: 0.3, layers: [s('ghost/ghostbreath.flac', { from: 0.7, len: 0.8, rate: 1.3, out: 0.3 }), tone(330, 0.8, { f2: 494, g: -8, attack: 0.15, decay: 0.3, parts: [[1, 1], [2.01, 0.4]] })] },
  necromancer: { loud: -11, verb: 0.25, layers: [s('bones2/bones-2.ogg', { g: -3 }), ...run(['bones/3.ogg', 'bones/6.ogg', 'bones/1.ogg', 'bones/8.ogg'], 0.13, { at: 0.35, g: -5 }), s('rpg/creature_roar_03.ogg', { at: 0.5, g: -1, rate: 0.75 }), s('pack/shade8.wav', { g: -10, rate: 0.7 })] },
  servant_fell: { loud: -14, verb: 0.2, layers: [...run(['bones/0.ogg', 'bones/4.ogg', 'bones/2.ogg', 'bones/5.ogg', 'bones/9.ogg'], 0.09, { rate: 0.8, fade: -1.5 }), s('pack/shade11.wav', { g: -8, rate: 0.7 })] },
  // Shield
  provoke: { loud: -10, layers: [s('creature/troll_01.ogg', { rate: 1.05 }), s('sfx1/metal_10.ogg', { g: -4 }), s('sfx1/metal_10.ogg', { at: 0.2, g: -5, rate: 1.05 })] },
  guardian_link: { loud: -14, verb: 0.2, layers: [s('rpg/chain_03.ogg', { g: -8, rate: 0.7 }), s('sfx1/gong_02.ogg', { g: -3, rate: 1.2 }), tone(392, 0.8, { at: 0.2, g: -8, decay: 0.3, parts: BELL })] },
  bulwark: { loud: -11, verb: 0.15, layers: [s('sfx1/slam_04.ogg', { rate: 0.8 }), s('sfx1/gong_02.ogg', { at: 0.03, g: -1, rate: 0.75 })] },
  shield_charge: { loud: -10, layers: [s('sfx1/slam_05.ogg', { rate: 0.8 }), s('sfx1/metal_04.ogg', { g: 0 }), s('sfx1/gong_01.ogg', { g: -9, rate: 0.9 })] },
  shield_throw: { loud: -16, layers: [wind(600, 1800, 0.35, { swell: 0.4, q: 2 }), s('pack/metal-ringing.wav', { g: -8, rate: 0.9 })] },
  shield_throw_hit: { loud: -11, layers: [s('sfx1/metal_05.ogg'), s('breaking/bfh1_metal_hit_02.ogg', { g: -4 }), s('pack/metal-ringing.wav', { at: 0.04, g: -12 })] },
  // Rune
  // Heard at every hit: short and well under the blow itself.
  arcane_dynamo: { loud: -20, layers: [s('electric/snaploop.wav', { from: 0.6, len: 0.16, g: -7, hp: 900, out: 0.1 }), tone(587, 0.32, { f2: 1175, g: -2, attack: 0.03, decay: 0.12, parts: GLASS })] },
  barrier_absorb: { loud: -13, verb: 0.2, layers: [tone(330, 0.6, { f2: 294, g: -2, decay: 0.16, parts: GLASS }), wind(900, 300, 0.3, { g: -5, swell: 0.1, q: 1.4 }), s('sfx2/sfx100v2_glass_05.ogg', { g: -8, rate: 0.85 })] },
  barrier_break: { loud: -11, verb: 0.2, layers: [s('breaking/bfh1_glass_breaking_02.ogg', { g: -2 }), s('breaking/bfh1_glass_falling_01.ogg', { at: 0.1, g: -7 }), tone(880, 0.6, { f2: 330, g: -6, decay: 0.2, parts: GLASS }), s('electric/groundhit.wav', { g: -10 })] },
  null_rune: { loud: -13, verb: 0.3, layers: [tone(523, 1.1, { g: -4, attack: 0.02, decay: 0.4, parts: GLASS }), tone(349, 1.1, { g: -6, attack: 0.1, decay: 0.5, parts: GLASS }), s('sfx2/sfx100v2_glass_05.ogg', { g: -6 })] },
  mana_burn: { loud: -12, layers: [s('electric/snaploop.wav', { from: 0.6, len: 0.5, g: -5, out: 0.2 }), tone(660, 0.5, { f2: 165, g: -5, decay: 0.25, parts: GLASS }), s('breaking/bfh1_glass_breaking_02.ogg', { at: 0.1, g: -8 })] },
  infusion: { loud: -17, verb: 0.2, layers: [tone(784, 0.5, { g: -3, decay: 0.12, parts: GLASS }), tone(1175, 0.5, { at: 0.07, g: -5, decay: 0.12, parts: GLASS })] },
  infusion_fire: { loud: -15, layers: [s('rpg/spell_fire_01.ogg', { rate: 1.1 })] },
  infusion_water: { loud: -15, layers: [s('avalanche/splash.ogg', { rate: 1.1 }), s('pack/bubble2.wav', { at: 0.25, g: -6 })] },
  infusion_earth: { loud: -14, layers: [s('rpg/stones_02.ogg', { rate: 0.85 }), s('breaking/bfh1_rock_falling_02.ogg', { at: 0.12, g: -2, rate: 0.75 })] },
  infusion_wind: { loud: -16, layers: [wind(500, 2200, 0.8, { swell: 0.45, q: 1.6 }), s('avalanche/gust.ogg', { g: -4, rate: 1.4, out: 0.3 })] },
  overload: { loud: -12, verb: 0.1, layers: [s('electric/recharge.wav', { from: 4.4, len: 0.75, g: -3, in: 0.2 }), tone(196, 0.75, { f2: 784, g: -7, attack: 0.3, decay: 1, parts: GLASS }), s('electric/groundhit.wav', { at: 0.72, g: 0 })] },
  time_rune: { loud: -14, verb: 0.2, layers: [...run(['clock/ticking clock - tick1.wav', 'clock/ticking clock - tick4.wav', 'clock/ticking clock - tick1.wav', 'clock/ticking clock - tick4.wav'], 0.17, { g: 0, rate: 1.05 }), tone(1047, 0.7, { at: 0.66, g: -6, decay: 0.22, parts: BELL }), s('bells/bell_ding3.wav', { rev: true, len: 0.62, g: -14 })] },
  // Monsters and essences
  monster_blow: { loud: -10, layers: [s('sfx1/slam_03.ogg', { rate: 0.75 }), s('creature/roar_03.ogg', { g: -4, rate: 0.8 }), tone(75, 0.35, { f2: 42, g: -2, decay: 0.12 })] },
  regenerate: { loud: -15, verb: 0.2, layers: [s('creature/burble_01.ogg', { g: -7, rate: 0.8 }), s('heal/health_restore.wav', { len: 1.1, g: -3, rate: 0.85, out: 0.4 })] },
  stun_blow: { loud: -12, layers: [s('sfx1/slam_06.ogg', { rate: 0.95 }), tone(1320, 0.7, { at: 0.08, g: -9, vib: [9, 0.03], decay: 0.25, parts: BELL }), tone(1568, 0.6, { at: 0.2, g: -12, vib: [9, 0.03], decay: 0.2, parts: BELL })] },
  sting: { loud: -14, layers: [s('creature/bug_02.ogg', { g: -4, rate: 1.1 }), s('rpg/blade_01.ogg', { at: 0.08, g: -3, rate: 1.3 }), s('creature/spit_03.ogg', { at: 0.14, g: -5 })] },
  reflection: { loud: -14, verb: 0.25, layers: [tone(988, 0.8, { g: -4, decay: 0.25, parts: GLASS }), wind(5200, 1800, 0.35, { g: -9, swell: 0.1 }), s('sfx2/sfx100v2_glass_05.ogg', { at: 0.05, g: -5, rate: 1.25 })] },
  monster_rage: { loud: -11, layers: [s('creature/roar_02.ogg', { rate: 1.15 }), s('rpg/creature_roar_03.ogg', { g: -4 })] },
  spear: { loud: -12, layers: [wind(700, 2400, 0.2, { g: -4, swell: 0.7, q: 1.5 }), s('swords/sword.6.ogg', { at: 0.1, g: -2, rate: 0.9 }), s('rpg/wood_03.ogg', { at: 0.14, g: -2 })] },
  arcane: { loud: -12, verb: 0.15, layers: [s('rpg/spell_01.ogg', { rate: 0.8 }), s('electric/groundhit.wav', { g: -6 }), tone(311, 0.6, { f2: 233, g: -7, decay: 0.2, parts: GLASS })] },
  psychic: { loud: -13, verb: 0.2, layers: [s('avalanche/spell0.ogg', { g: -2 }), tone(415, 0.8, { f2: 392, g: -6, vib: [11, 0.05], decay: 0.35, parts: [[1, 1], [1.41, 0.6], [2.1, 0.3]] })] },
  moonhush: { loud: -17, verb: 0.35, layers: [wind(3800, 1600, 0.8, { g: -3, swell: 0.3, q: 1 }), s('bells/bell_ding4.wav', { g: -7, rate: 1.3, out: 0.4 })] },
  reveal: { loud: -16, verb: 0.25, layers: [...chime([880, 1175, 1480], 0.07, { parts: GLASS }), wind(1200, 4800, 0.35, { g: -12, swell: 0.7 })] },
  sticky_mud: { loud: -14, layers: [s('mud/mud_04.ogg', { rate: 0.85 }), s('mud/mud_18.ogg', { g: -3 }), s('mud/mud_13.ogg', { at: 0.18, g: -6 })] },
  silk_pull: { loud: -14, layers: [tone(420, 0.25, { f2: 620, decay: 0.07, parts: [[1, 1], [2, 0.6], [3.1, 0.5], [5.2, 0.3]] }), wind(1500, 3600, 0.22, { g: -3, swell: 0.6, q: 2 }), s('kenney/cloth4.ogg', { at: 0.06, g: -4, rate: 1.3 })] },
  greater_poison: { loud: -15, layers: [s('sfx2/sfx100v2_air_02.ogg', { len: 0.55, g: -3, rate: 0.85, out: 0.2 }), s('creature/bug_03.ogg', { at: 0.05, g: -8, rate: 0.8 }), s('mud/mud_10.ogg', { at: 0.3, g: -6, rate: 1.2 })] },
  // Over the sound of the weapon: a bright bite for a critical hit, only air for a miss.
  critical_hit: { loud: -10, verb: 0.08, layers: [s('sfx1/slam_02.ogg', { g: -3, rate: 1.25 }), s('swords/sword_clash.8.ogg', { at: 0.01, g: -8, rate: 1.45 }), tone(1320, 0.4, { f2: 1240, at: 0.02, g: -9, decay: 0.09, parts: BELL }), tone(85, 0.22, { f2: 48, g: -2, decay: 0.08 })] },
  attack_missed: { loud: -17, layers: [wind(700, 3000, 0.26, { swell: 0.55, q: 1.6 }), wind(1800, 900, 0.2, { at: 0.12, g: -7, swell: 0.2, q: 2 })] },
  bandit_flee: { loud: -10, layers: [...run(['kenney/footstep05.ogg', 'kenney/footstep08.ogg', 'kenney/footstep05.ogg', 'kenney/footstep08.ogg', 'kenney/footstep05.ogg', 'kenney/footstep08.ogg'], 0.125, { rate: 1.25, fade: -2.2 }), s('kenney/clothBelt2.ogg', { g: -14, rate: 1.2 })] },
  antidote_ward: { loud: -16, verb: 0.15, layers: [s('pack/bubble2.wav', { g: -4 }), ...chime([784, 988], 0.1, { at: 0.12, g: -5 })] },
  // Moments
  essence_found: { loud: -11, verb: 0.35, layers: [...chime([784, 988, 1175, 1568, 1976], 0.085, { g: -4, decay: 0.3, len: 1.1, parts: GLASS }), wind(1600, 6000, 0.6, { g: -14, swell: 0.7 }), tone(196, 1.2, { g: -9, attack: 0.1, decay: 0.5, parts: HORN })] },
  essence_socketed: { loud: -13, verb: 0.2, layers: [s('rpg/lock_03.ogg', { g: -2 }), s('rpg/item_gem_01.ogg', { at: 0.12, g: -3 }), ...chime([988, 1480], 0.1, { at: 0.2, g: -6, parts: GLASS })] },
  essence_split: { loud: -13, verb: 0.15, layers: [s('breaking/bfh1_glass_hit_01.ogg'), s('breaking/bfh1_glass_falling_01.ogg', { at: 0.08, g: -5 }), s('rpg/item_gem_03.ogg', { at: 0.3, g: -3 }), tone(740, 0.6, { f2: 698, at: 0.1, g: -8, decay: 0.2, parts: GLASS })] },
  zefa_greeting: { loud: -17, verb: 0.08, layers: [s('creature/ooh.ogg', { rate: 0.82 }), s('creature/misc_05.ogg', { at: 0.5, g: -8, rate: 0.85 })] },
  // The strongest thing in the bag: two gulps, a breath in, and it lands. About twice as loud as the plain tonic.
  super_tonic: { loud: -9, verb: 0.25, layers: [s('pack/bubble2.wav', { g: -5, rate: 0.85 }), s('pack/bubble2.wav', { at: 0.15, g: -4, rate: 1.05 }), wind(300, 3600, 0.42, { at: 0.12, g: -9, swell: 0.92, q: 1.5 }), s('sfx1/slam_02.ogg', { at: 0.5, g: -1, rate: 0.7 }), tone(72, 0.7, { f2: 38, at: 0.5, g: 0, decay: 0.22 }), tone(196, 1.1, { at: 0.5, g: -6, attack: 0.02, decay: 0.45, parts: HORN }), tone(294, 1.1, { at: 0.5, g: -8, attack: 0.02, decay: 0.45, parts: HORN }), ...chime([784, 1175, 1568], 0.09, { at: 0.56, g: -8, decay: 0.3, len: 1 })] },
  mastery_point: { loud: -14, verb: 0.2, layers: [s('kenney/bookPlace1.ogg', { g: -3 }), ...chime([587, 880], 0.1, { at: 0.08, g: -4 })] },
};

// --- Mixing ------------------------------------------------------------------------------------------------------------
const gain = (db) => 10 ** (db / 20);
const cache = new Map();
function load(file) {
  if (!cache.has(file)) {
    const full = path.join(source, file);
    if (!fs.existsSync(full)) throw new Error(`missing source ${full}`);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', full, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error(`${file}: ${r.stderr}`);
    cache.set(file, new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~3))));
  }
  return cache.get(file);
}
/** Mulberry32, so the same recipe gives the same sound. */
function random(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; }; }
/** State variable filter; cutoff may slide. mode: 'low' | 'high' | 'band'. */
function filter(x, cutoff, mode, q = 0.707) {
  let low = 0, band = 0; const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const f = 2 * Math.sin(Math.PI * Math.min(0.16, (typeof cutoff === 'function' ? cutoff(i / x.length) : cutoff) / RATE));
    low += f * band; const high = x[i] - low - band / q; band += f * high;
    y[i] = mode === 'low' ? low : mode === 'high' ? high : band;
  }
  return y;
}
const peakOf = (x) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p || 1; };

function render(layer, seed) {
  let x;
  if (layer.file) {
    const all = load(layer.file), top = peakOf(all);
    let first = 0; while (first < all.length && Math.abs(all[first]) < top * 0.02) first++;
    const from = layer.from !== undefined ? Math.round(layer.from * RATE) : Math.max(0, first - 96);
    x = all.slice(from, layer.len ? from + Math.round(layer.len * RATE) : undefined);
    if (layer.rev) x.reverse();
    const rate = layer.rate ?? 1;
    if (rate !== 1) { const y = new Float32Array(Math.floor(x.length / rate)); for (let i = 0; i < y.length; i++) { const at = i * rate, k = Math.floor(at), t = at - k; y[i] = x[k] * (1 - t) + (x[k + 1] ?? 0) * t; } x = y; }
  } else {
    const n = Math.round(layer.len * RATE); x = new Float32Array(n);
    if (layer.tone) {
      const parts = layer.parts ?? [[1, 1]], phase = parts.map(() => 0);
      for (let i = 0; i < n; i++) {
        const t = i / RATE; let f = layer.tone * ((layer.f2 ?? layer.tone) / layer.tone) ** (i / n);
        if (layer.vib) f *= 1 + layer.vib[1] * Math.sin(2 * Math.PI * layer.vib[0] * t);
        parts.forEach(([multiple, level], k) => {
          phase[k] += (2 * Math.PI * f * multiple) / RATE;
          x[i] += level * Math.sin(phase[k]) * (layer.decay ? Math.exp((-t / layer.decay) * (1 + 0.3 * (multiple - 1))) : 1);
        });
        if (layer.attack) x[i] *= Math.min(1, t / layer.attack);
      }
    } else {
      const next = random(seed), swell = layer.swell ?? 0.3, floor = layer.floor ?? 0;
      for (let i = 0; i < n; i++) x[i] = next();
      x = filter(x, (t) => layer.wind * (layer.f2 / layer.wind) ** t, 'band', layer.q ?? 1);
      for (let i = 0; i < n; i++) { const t = i / n, e = t < swell ? t / swell : (1 - t) / (1 - swell); x[i] *= floor + (1 - floor) * Math.sin((e * Math.PI) / 2) ** 2; }
    }
  }
  if (layer.lp) x = filter(x, layer.lp, 'low');
  if (layer.hp) x = filter(x, layer.hp, 'high');
  const inn = Math.round(RATE * (layer.in ?? 0.002)), outN = Math.min(x.length, Math.round(RATE * (layer.out ?? 0.02)));
  for (let i = 0; i < inn && i < x.length; i++) x[i] *= i / inn;
  for (let i = 0; i < outN; i++) x[x.length - 1 - i] *= i / outN;
  const k = gain(layer.g ?? 0) / peakOf(x);
  for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}

/** A small room: four combs and an all-pass. */
function room(x, wet) {
  const y = new Float32Array(x.length + Math.round(RATE * 0.7)), sum = new Float32Array(y.length); y.set(x);
  for (const [ms, back] of [[29.7, 0.72], [37.1, 0.7], [41.1, 0.68], [43.7, 0.66]]) {
    const d = Math.round((ms * RATE) / 1000), line = new Float32Array(y.length);
    for (let i = 0; i < y.length; i++) { line[i] = y[i] + (i >= d ? line[i - d] * back : 0); sum[i] += line[i] / 4; }
  }
  const d = Math.round(0.005 * RATE), pass = new Float32Array(y.length);
  for (let i = 0; i < y.length; i++) pass[i] = -0.7 * sum[i] + (i >= d ? sum[i - d] + 0.7 * pass[i - d] : 0);
  const dull = filter(pass, 4200, 'low');
  for (let i = 0; i < y.length; i++) y[i] += dull[i] * wet;
  return y;
}
const loudest = (x) => {
  const n = Math.min(x.length, RATE / 5); let sum = 0, best = 0;
  for (let i = 0; i < x.length; i++) { sum += x[i] * x[i]; if (i >= n) sum -= x[i - n] * x[i - n]; best = Math.max(best, sum); }
  return 10 * Math.log10(best / (RATE / 5));
};

function mix({ layers, loud, verb, loop }) {
  const parts = layers.map((layer, i) => [Math.round((layer.at ?? 0) * RATE), render(layer, 1000 + i)]);
  let x = new Float32Array(Math.max(...parts.map(([at, part]) => at + part.length)));
  for (const [at, part] of parts) for (let i = 0; i < part.length; i++) x[at + i] += part[i];
  if (verb) x = room(x, verb);
  if (loop) {
    // The last `loop` seconds fade into the first ones: the end of the file is the sample before its start.
    const n = Math.round(loop * RATE), body = x.slice(n);
    for (let i = 0; i < n; i++) { const t = (i / n) * (Math.PI / 2), at = body.length - n + i; body[at] = body[at] * Math.cos(t) + x[i] * Math.sin(t); }
    x = body;
  } else {
    let end = x.length; const floor = peakOf(x) * 0.004; while (end > 1 && Math.abs(x[end - 1]) < floor) end--;
    x = x.slice(0, end); const n = Math.min(x.length, Math.round(RATE * 0.03)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  }
  // To the asked loudness; what passes 0.9 is rounded off rather than cut.
  for (let pass = 0; pass < 4; pass++) { const k = gain(loud - loudest(x)); for (let i = 0; i < x.length; i++) { const v = x[i] * k, a = Math.abs(v); x[i] = a > 0.6 ? Math.sign(v) * (0.6 + 0.3 * Math.tanh((a - 0.6) / 0.3)) : v; } }
  return x;
}

fs.mkdirSync(out, { recursive: true });
let total = 0;
for (const [name, recipe] of Object.entries(SOUNDS)) {
  if (!name.startsWith(only)) continue;
  const x = mix(recipe), file = path.join(out, `${name}.webm`);
  if (x.some((v) => !Number.isFinite(v))) throw new Error(`${name}: not a number`);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '72k', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', file], { input: Buffer.from(x.buffer, x.byteOffset, x.byteLength) });
  if (r.status !== 0) throw new Error(`${name}: ${r.stderr}`);
  const size = fs.statSync(file).size; total += size;
  console.log(`${name.padEnd(18)} ${(x.length / RATE).toFixed(2)} s  ${(size / 1024).toFixed(1).padStart(5)} KB  ${loudest(x).toFixed(1)} dB  peak ${peakOf(x).toFixed(2)}`);
}
console.log(`${(total / 1024).toFixed(0)} KB`);

if (!only) {
  const used = (recipe) => [...new Set(recipe.layers.filter((layer) => layer.file).map((layer) => layer.file))];
  const packs = [...new Set(Object.values(SOUNDS).flatMap(used).map((file) => file.split('/')[0]))].sort();
  fs.writeFileSync(path.join(out, 'CREDITS.md'), `# Skill sounds — credits

Mixed by \`tools/arena-assets/sounds/build-skill-sounds.mjs\`, which holds the recipe of each one. Do not edit by hand: re-run the tool. Every recording is **CC0**; tones and wind are synthesised by the tool.

## Sources

| Folder | Pack | Page | Licence |
|---|---|---|---|
${packs.map((id) => { const [title, author, page] = PACKS[id]; return `| ${id} | ${author} — *${title}* | https://opengameart.org/content/${page} | CC0 |`; }).join('\n')}

## Files

| File | Made from |
|---|---|
${Object.entries(SOUNDS).map(([name, recipe]) => `| \`${name}\` | ${used(recipe).join(', ') || 'synthesised'} |`).join('\n')}
`);
}
