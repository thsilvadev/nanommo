/**
 * The sounds of skills, statuses and game moments, as data. `scripts/validate-skill-sounds.js` reads this file before the
 * frontend build: a new skill, status or moment without a sound does not ship. It must import nothing.
 */

/** One sound of a skill: which, how long after the event, and at which part of it. */
export interface SoundLayer {
  sound: string;
  delayMs: number;
  on: 'cast' | 'release' | 'impact' | 'loop' | 'end';
  /** Borrowed from another thing until its own is made; the game does not play it yet. */
  placeholder?: true;
}

/** Every sound a layer may name → its file under assets/sounds/. */
export const SOUND_FILES = {
  power_strike: 'tournament/skills/power_strike.webm',
  heavy_swing_whoosh: 'tournament/skills/heavy_swing_whoosh.webm',
  heavy_swing_impact: 'tournament/skills/heavy_swing_impact.webm',
  blinkstrike: 'tournament/skills/blinkstrike.webm',
  violent_shot_release: 'tournament/skills/violent_shot_release.webm',
  violent_shot_hit: 'tournament/skills/violent_shot_hit.webm',
  fire_blast_impact: 'tournament/skills/fire_blast_impact.webm',
  fire_blast_explosion: 'tournament/skills/fire_blast_explosion.webm',
  light_of_heaven: 'tournament/skills/light_of_heaven.webm',
  wisp_flow: 'tournament/skills/wisp_flow.webm',
  war_cry: 'tournament/skills/war_cry.webm',
  magic_barrier: 'tournament/skills/magic_barrier.webm',
  burn: 'tournament/skills/burn.webm',
  arrow_hit_1: 'arrow_hit_1.wav',
  bash: 'bash.wav',
  dagger_hit_1: 'dagger_hit_1.wav',
  enemy_hit_1: 'enemy_hit_1.wav',
  enemy_hit_2: 'enemy_hit_2.wav',
  fire_hit_1: 'fire_hit_1.wav',
  fire_hit_2: 'fire_hit_2.wav',
  greatsword_hit_1: 'greatsword_hit_1.wav',
  hand_hit_1: 'hand_hit_1.wav',
  light_hit_1: 'light_hit_1.wav',
  sword_hit_1: 'sword_hit_1.wav',
  eGem: 'eGem.mp3',
  npcDialogue: 'npcDialogue.mp3',
  poisonApply: 'poisonApply.mp3',
  respec: 'respec.mp3',
  refineSuccess: 'refineSuccess.mp3',
  potion_drink: 'potion_drink.mp3',
  flee: 'flee.mp3',
  heal: 'new_packs/7/heal.mp3',
  pot_shatter: 'new_packs/7/potShatter.wav',
  boughtItemFromNpc: 'new_packs/2/boughtItemFromNpc.mp3',
} as const;
export type LayerSound = keyof typeof SOUND_FILES;

/** Active skills (player, monster, essence). */
export const SKILL_SOUNDS: Record<string, SoundLayer[]> = {
  // Sword
  power_strike: [{ sound: 'power_strike', delayMs: 0, on: 'impact' }],
  riposte: [{ sound: 'sword_hit_1', delayMs: 0, on: 'cast', placeholder: true }],
  rupture: [{ sound: 'sword_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  sunder: [{ sound: 'bash', delayMs: 0, on: 'impact', placeholder: true }],
  execute: [{ sound: 'greatsword_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  // Greatsword
  heavy_swing: [{ sound: 'heavy_swing_whoosh', delayMs: 0, on: 'release' }, { sound: 'heavy_swing_impact', delayMs: 120, on: 'impact' }],
  whirlwind: [{ sound: 'heavy_swing_whoosh', delayMs: 0, on: 'loop', placeholder: true }],
  earthbreaker: [{ sound: 'bash', delayMs: 0, on: 'impact', placeholder: true }, { sound: 'heavy_swing_impact', delayMs: 120, on: 'impact', placeholder: true }],
  blood_rage: [{ sound: 'war_cry', delayMs: 0, on: 'cast', placeholder: true }],
  reaper: [{ sound: 'greatsword_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  // Dagger
  blinkstrike: [{ sound: 'blinkstrike', delayMs: 0, on: 'impact' }],
  shadow_step: [{ sound: 'blinkstrike', delayMs: 0, on: 'cast', placeholder: true }],
  venom_blade: [{ sound: 'poisonApply', delayMs: 0, on: 'cast', placeholder: true }],
  steal: [{ sound: 'boughtItemFromNpc', delayMs: 0, on: 'impact', placeholder: true }],
  throatchaser: [{ sound: 'dagger_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  sand_in_the_eyes: [{ sound: 'heavy_swing_whoosh', delayMs: 0, on: 'impact', placeholder: true }],
  // Bow
  violent_shot: [{ sound: 'violent_shot_release', delayMs: 0, on: 'release' }, { sound: 'violent_shot_hit', delayMs: 250, on: 'impact' }],
  concentration: [{ sound: 'war_cry', delayMs: 0, on: 'cast', placeholder: true }],
  arrow_rain: [{ sound: 'violent_shot_release', delayMs: 0, on: 'release', placeholder: true }, { sound: 'arrow_hit_1', delayMs: 250, on: 'impact', placeholder: true }],
  pinning_shot: [{ sound: 'violent_shot_release', delayMs: 0, on: 'release', placeholder: true }, { sound: 'arrow_hit_1', delayMs: 250, on: 'impact', placeholder: true }],
  hunters_mark: [{ sound: 'arrow_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  piercing_shot: [{ sound: 'violent_shot_release', delayMs: 0, on: 'release', placeholder: true }, { sound: 'wisp_flow', delayMs: 0, on: 'loop', placeholder: true }, { sound: 'arrow_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  // Staff
  fire_ball: [{ sound: 'fire_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  fire_blast: [{ sound: 'fire_blast_impact', delayMs: 0, on: 'impact' }, { sound: 'fire_blast_explosion', delayMs: 90, on: 'impact' }],
  blink: [{ sound: 'blinkstrike', delayMs: 0, on: 'cast', placeholder: true }],
  fire_wall: [{ sound: 'burn', delayMs: 0, on: 'cast', placeholder: true }],
  ice_bolt: [{ sound: 'light_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  frost_heart: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast', placeholder: true }],
  blizzard: [{ sound: 'wisp_flow', delayMs: 0, on: 'loop', placeholder: true }, { sound: 'light_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  // Rod
  light_of_heaven: [{ sound: 'light_of_heaven', delayMs: 0, on: 'impact' }],
  wisp_flow: [{ sound: 'wisp_flow', delayMs: 0, on: 'impact' }],
  dispel: [{ sound: 'magic_barrier', delayMs: 0, on: 'impact', placeholder: true }],
  saviors_martyr: [{ sound: 'light_of_heaven', delayMs: 0, on: 'impact', placeholder: true }],
  life_blow: [{ sound: 'heal', delayMs: 0, on: 'impact', placeholder: true }],
  madness: [{ sound: 'war_cry', delayMs: 0, on: 'cast', placeholder: true }],
  necromastery: [{ sound: 'light_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  necromancer: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast', placeholder: true }],
  // Shield
  war_cry: [{ sound: 'war_cry', delayMs: 0, on: 'cast' }],
  provoke: [{ sound: 'war_cry', delayMs: 0, on: 'cast', placeholder: true }],
  guardian_link: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast', placeholder: true }],
  bulwark: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast', placeholder: true }],
  shield_charge: [{ sound: 'bash', delayMs: 0, on: 'impact', placeholder: true }],
  shield_throw: [{ sound: 'bash', delayMs: 0, on: 'impact', placeholder: true }],
  // Rune
  magic_barrier: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast' }],
  null_rune: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast', placeholder: true }],
  mana_burn: [{ sound: 'fire_blast_impact', delayMs: 0, on: 'impact', placeholder: true }],
  elemental_infusion: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast', placeholder: true }],
  overload: [{ sound: 'fire_blast_impact', delayMs: 0, on: 'cast', placeholder: true }],
  time_rune: [{ sound: 'respec', delayMs: 0, on: 'cast', placeholder: true }],
  // Monsters
  monster_skill_massive_damage: [{ sound: 'enemy_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_self_heal: [{ sound: 'heal', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_stun: [{ sound: 'bash', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_ice_bolt: [{ sound: 'light_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_pickpocket: [{ sound: 'boughtItemFromNpc', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_poison_sting: [{ sound: 'poisonApply', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_scorpion_sting: [{ sound: 'poisonApply', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_magic_reflection: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast', placeholder: true }],
  monster_skill_rage: [{ sound: 'war_cry', delayMs: 0, on: 'cast', placeholder: true }],
  monster_skill_opening_spear: [{ sound: 'enemy_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_arcane_surge: [{ sound: 'fire_hit_2', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_sting: [{ sound: 'poisonApply', delayMs: 0, on: 'cast', placeholder: true }],
  monster_skill_psychic_overload: [{ sound: 'fire_hit_2', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_moonhush: [{ sound: 'magic_barrier', delayMs: 0, on: 'impact', placeholder: true }],
  monster_skill_reveal: [{ sound: 'light_hit_1', delayMs: 0, on: 'cast', placeholder: true }],
  // Essences
  essence_sting: [{ sound: 'poisonApply', delayMs: 0, on: 'cast', placeholder: true }],
  essence_enraged_strike: [{ sound: 'power_strike', delayMs: 0, on: 'impact', placeholder: true }],
  essence_ground_slam: [{ sound: 'bash', delayMs: 0, on: 'impact', placeholder: true }],
  essence_moonhush: [{ sound: 'magic_barrier', delayMs: 0, on: 'impact', placeholder: true }],
  essence_magic_reflection: [{ sound: 'magic_barrier', delayMs: 0, on: 'cast', placeholder: true }],
  essence_regenerate: [{ sound: 'heal', delayMs: 0, on: 'impact', placeholder: true }],
  essence_pickpocket: [{ sound: 'boughtItemFromNpc', delayMs: 0, on: 'impact', placeholder: true }],
};

/** Statuses, heard as they start. */
export const STATUS_SOUNDS: Record<string, SoundLayer[]> = {
  poison: [{ sound: 'poisonApply', delayMs: 0, on: 'impact' }],
  burn: [{ sound: 'burn', delayMs: 0, on: 'impact' }],
  antidote_ward: [{ sound: 'potion_drink', delayMs: 0, on: 'cast', placeholder: true }],
  ambush: [{ sound: 'blinkstrike', delayMs: 0, on: 'cast', placeholder: true }],
  rally: [{ sound: 'war_cry', delayMs: 0, on: 'cast', placeholder: true }],
  last_stand: [{ sound: 'war_cry', delayMs: 0, on: 'cast', placeholder: true }],
  sticky_mud: [{ sound: 'hand_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
};

/** What is neither a skill nor a status. */
export const MOMENT_SOUNDS: Record<string, SoundLayer[]> = {
  essence_found: [{ sound: 'eGem', delayMs: 0, on: 'impact', placeholder: true }],
  essence_socketed: [{ sound: 'refineSuccess', delayMs: 0, on: 'impact', placeholder: true }],
  essence_split: [{ sound: 'pot_shatter', delayMs: 0, on: 'impact', placeholder: true }],
  zefa_greeting: [{ sound: 'npcDialogue', delayMs: 0, on: 'impact', placeholder: true }],
  mastery_point_spent: [{ sound: 'respec', delayMs: 0, on: 'impact', placeholder: true }],
  soul_captured: [{ sound: 'light_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  servant_fell: [{ sound: 'enemy_hit_2', delayMs: 0, on: 'impact', placeholder: true }],
  silk_pull: [{ sound: 'heavy_swing_whoosh', delayMs: 0, on: 'impact', placeholder: true }],
  monster_greater_poison: [{ sound: 'poisonApply', delayMs: 0, on: 'impact', placeholder: true }],
  bandit_flee: [{ sound: 'flee', delayMs: 0, on: 'impact', placeholder: true }],
  riposte_parry: [{ sound: 'sword_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  execute_fail: [{ sound: 'hand_hit_1', delayMs: 0, on: 'impact', placeholder: true }],
  infusion_fire: [{ sound: 'fire_hit_1', delayMs: 0, on: 'cast', placeholder: true }],
  infusion_water: [{ sound: 'wisp_flow', delayMs: 0, on: 'cast', placeholder: true }],
  infusion_earth: [{ sound: 'bash', delayMs: 0, on: 'cast', placeholder: true }],
  infusion_wind: [{ sound: 'blinkstrike', delayMs: 0, on: 'cast', placeholder: true }],
};

/** Statuses that start without a sound of their own, and why. */
export const SILENT: Record<string, string> = {
  war_cry_def: 'The skill or essence that gives it sounds at the same instant.',
  magic_barrier: 'The skill or essence that gives it sounds at the same instant.',
  magic_reflection: 'The skill or essence that gives it sounds at the same instant.',
  tip_of_pain: 'The skill or essence that gives it sounds at the same instant.',
  rage: 'The skill or essence that gives it sounds at the same instant.',
  invisible: 'The skill or essence that gives it sounds at the same instant.',
  venom_blade: 'The skill or essence that gives it sounds at the same instant.',
  concentrated: 'The skill or essence that gives it sounds at the same instant.',
  hunters_mark: 'The skill or essence that gives it sounds at the same instant.',
  riposte: 'The skill or essence that gives it sounds at the same instant.',
  whirlwind: 'The skill or essence that gives it sounds at the same instant.',
  blood_rage: 'The skill or essence that gives it sounds at the same instant.',
  provoke: 'The skill or essence that gives it sounds at the same instant.',
  provoked: 'The skill or essence that gives it sounds at the same instant.',
  guarded: 'The skill or essence that gives it sounds at the same instant.',
  bulwark: 'The skill or essence that gives it sounds at the same instant.',
  null_rune: 'The skill or essence that gives it sounds at the same instant.',
  infused: 'The skill or essence that gives it sounds at the same instant.',
  overload: 'The skill or essence that gives it sounds at the same instant.',
  frost_heart: 'The skill or essence that gives it sounds at the same instant.',
  blizzard: 'The skill or essence that gives it sounds at the same instant.',
  madness: 'The skill or essence that gives it sounds at the same instant.',
  servant: 'The skill or essence that gives it sounds at the same instant.',
  violent_shot_slow: 'The skill or essence that gives it sounds at the same instant.',
  root: 'The skill or essence that gives it sounds at the same instant.',
  sunder: 'The skill or essence that gives it sounds at the same instant.',
  blind: 'The skill or essence that gives it sounds at the same instant.',
  freeze: 'The ice skill that freezes sounds at the same instant.',
  bleed: 'The blow or skill that causes it sounds at the same instant.',
  stun: 'The blow or skill that causes it sounds at the same instant.',
  disarm: 'The blow or skill that causes it sounds at the same instant.',
  silence: 'The blow or skill that causes it sounds at the same instant.',
  heavy_slow: 'Comes with the fire of Flaming Pound, and Burn sounds then.',
  slow: 'No skill, monster or item applies it today.',
  fontoura: 'The tonic already sounds as it is drunk.',
  kombucha: 'The tonic already sounds as it is drunk.',
  haste_shot: 'The tonic already sounds as it is drunk.',
  capo: 'The tonic already sounds as it is drunk.',
  physical_reflection: 'A monster gains it from being struck, and the blow sounds.',
  prowess: 'A monster gains it from being struck, and the blow sounds.',
  magic_prowess: 'A monster gains it from being struck, and the blow sounds.',
  web_pack: 'Lands with a monster blow, which sounds.',
  overheated: 'Begins with the damaging skill that spent Overload, and that skill sounds.',
  necromastering: 'The soul being captured sounds then (moment soul_captured).',
};
