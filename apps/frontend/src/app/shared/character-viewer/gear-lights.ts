/**
 * The light each model of gear gives off when refined: its noblest own colour, lifted, so the outline, the
 * reflection and the sparks belong to the piece. **A new model ships with its light** (SPEC 10.3.1): the
 * frontend build fails without it (scripts/validate-visual-effects.js).
 *
 * `metal` takes a mirror polish; `cloth` keeps its paint and only catches a passing light; a `cape` is cloth
 * in one flat sheet, outlined along its hem.
 */
export type GearFinish = 'metal' | 'cloth' | 'cape';

export const GEAR_LIGHTS: Record<string, readonly [light: string, finish: GearFinish]> = {
  'body-dark-knight': ['#e2cb95', 'metal'], 'body-handpainted-knight': ['#a4c8ff', 'metal'], 'body-peasant': ['#f0d9a8', 'cloth'],
  'body-purple-mage': ['#c39bff', 'cloth'], 'body-ranger': ['#a6d86a', 'cloth'], 'body-red-robe': ['#ffa866', 'cloth'],
  'bow-evil': ['#ff7a86', 'metal'], 'bow-golden': ['#ffe08a', 'metal'], 'bow-wooden': ['#f0b878', 'metal'],
  'cape-barbarian': ['#e6cfae', 'cape'], 'cape-king': ['#8fb0ff', 'cape'], 'cape-knight': ['#ff9a78', 'cape'],
  'cape-mage': ['#ff7ac0', 'cape'], 'cape-rogue': ['#6ff0a8', 'cape'], 'cape-skeleton-rogue': ['#ff86a8', 'cape'],
  'dagger-golden': ['#ffe08a', 'metal'], 'dagger-kaykit': ['#bfe0ea', 'metal'], 'dagger-serrated': ['#cfe0f5', 'metal'],
  'greatsword-big': ['#cfe0f5', 'metal'], 'greatsword-katana': ['#e3d6b0', 'metal'], 'greatsword-kaykit': ['#ffd873', 'metal'],
  'head-knight-helmet': ['#c6dcec', 'metal'], 'head-mage-hat': ['#a9a2ff', 'cloth'], 'head-magician-hat': ['#8cbcff', 'cloth'],
  'head-rogue-hood': ['#ff8fa8', 'metal'], 'head-santa-hat': ['#ffb0a8', 'cloth'], 'head-skeleton-mage-hat': ['#ffab78', 'cloth'],
  'head-warrior-helmet': ['#c2dafa', 'metal'],
  'knife-medieval': ['#cfe0f5', 'metal'],
  'rod-crystal': ['#ff8dff', 'metal'], 'rod-kaykit': ['#7fe0d0', 'metal'], 'rod-orb': ['#4fe8d4', 'metal'],
  'rune-orb': ['#c9a6ff', 'metal'], 'rune-orb-blue': ['#8fb8ff', 'metal'], 'rune-orb-red': ['#ff9a85', 'metal'],
  'shield-celtic-golden': ['#ffe08a', 'metal'], 'shield-heater': ['#e6cda6', 'metal'], 'shield-round': ['#e6cda6', 'metal'],
  'shoes-fire': ['#ff8f5e', 'metal'], 'shoes-holy': ['#fff0c0', 'metal'], 'shoes-peasant': ['#e8c98a', 'metal'],
  'shoes-ranger': ['#eab684', 'metal'], 'shoes-shadow': ['#b7a6e0', 'metal'], 'shoes-water': ['#6fb2ff', 'metal'],
  'shoes-wind': ['#f0d860', 'metal'],
  'staff-ancient-gold': ['#ffe6a0', 'metal'], 'staff-kaykit': ['#7fe8a4', 'metal'], 'staff-skeleton': ['#ffd9a8', 'metal'],
  'sword-claymore': ['#ff8f96', 'metal'], 'sword-golden': ['#ffe08a', 'metal'], 'sword-medieval': ['#cfe0f5', 'metal'],
};
