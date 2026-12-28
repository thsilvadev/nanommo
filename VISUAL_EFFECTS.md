# Combat visual effects

How skills, battle items, statuses and basic attacks look in the 3D arena, and how to add one.
**A new skill, status or consumable ships with its recipe in the same change.** The frontend build
runs `scripts/validate-visual-effects.js` and fails when something in the catalogues has none.

## The signature

Old-school and readable: between OSRS, WoW and Dark Age of Camelot.

- **Three beats.** *Cast* in the caster's hands → *travel* from caster to target → *impact* on the target,
  exactly on the event that deals the damage. What stays afterwards is a *status aura*.
- **Colour is the element**: fire orange, holy gold, water ice-blue, earth brown, wind mint, shadow violet.
  Non-elemental: steel, poison, nature, hp, sp, blood, web, smoke, crit, rage, moon. Always three tones.
- **Pixels.** 32 px tiles, hard edges, banded light, particles stepping 12 times a second. What flies moves smoothly.
- **Size says strength.** A bigger skill is a bigger flash and more pieces, never a longer wait.
- **Short.** Impacts 200–600 ms, areas 800 ms. Nothing covers the HP bars or the numbers.

## Where it lives

`apps/frontend/src/app/features/play/arena/vfx/`

| File | Job |
| --- | --- |
| `vfx-recipes.ts` | **The only file you normally touch.** Data: one recipe per id, palette, durations. |
| `vfx-projection.ts` | Battle log + instant → which effects are alive, from whom, to whom. Pure. |
| `vfx-quads.ts` | Effects + bodies → textured quads. One branch per kind of piece. Pure. |
| `vfx-atlas.ts` | The 32 px tiles, drawn in code (no image files). |
| `vfx-layer.ts` | One instanced draw call, plus the arrow meshes. |

Everything comes from the log and the server's clock: opening the arena mid-fight shows the right thing, and
the same instant always draws the same picture. Variety comes from `vfxSeed`, never `Math.random()`.

## Adding one

1. Add the entry to `SKILL_VFX`, `ITEM_VFX`, `STATUS_VFX` or (monsters that hit from afar) `BASIC_ATTACK_VFX`,
   under the catalogue id.
2. Pick the colour by element, then compose existing pieces. Look at a neighbour of similar strength.
3. See it: `node tools/arena-assets/preview/vfx-bench.mjs --serve` opens every effect in a loop, with speed and
   zoom (build `@nanommo/shared` first). `… <out-dir> skill:my_skill` writes a strip of frames instead
   (`GPU=1` draws on the graphics card, ten times faster; `REGION=caete` chooses the scenery).
4. Give it its sound in the same change (below). Then `node scripts/validate-visual-effects.js` and `node scripts/validate-skill-sounds.js`:
   both run before the frontend build.

### Its sound

`apps/frontend/src/app/shared/skill-sounds.ts` says what every skill, status and moment sounds like, in layers: `cast` (it begins), `release`
(it is let go), `impact` (it lands), `loop` (while a channel or an area lasts), `end`. What is meant to be silent is listed in `SILENT`, with the reason
beside it. The files come out of `node tools/arena-assets/sounds/build-skill-sounds.mjs`: a recipe over CC0 sources, never a file edited by hand
(who made each source: `public/assets/sounds/skills/CREDITS.md`). The bench page plays them through the game's own audio service, so what is
heard there is what is heard in the game: filter by weapon, N and P for the next and the previous, T marks one to be changed.

```ts
// A ranged frost skill: gathers in the hand, flies straight with a trail, shatters on the target.
frost_lance: {
  color: 'water',
  cast: [{ kind: 'gather', tile: 'shard', size: 0.9 }],
  travel: { tile: 'shard', size: 1, path: 'straight', trail: 'spark' },
  impact: [{ kind: 'flash', size: 1.8, ms: 200 }, { kind: 'burst', tile: 'shard', n: 10, size: 0.36, spread: 1.2 }],
},
```

### Beats of a recipe

| Field | Plays | At |
| --- | --- | --- |
| `cast` | from `cast_start` until the skill resolves (or leaves the hand); a held skill: from `channel_start` to `channel_end` | caster |
| `travel` | 450 ms before the hit, landing on it (`ms` to change; a meteor takes 600) | caster → target |
| `flight` | what the server moves cell by cell (`projectile_start` … `projectile_end`, effect type `projectile`): over each cell on its own tick, at the engine's pace. It takes the place of `travel`, and its hits show `splash` | along its line |
| `impact` | on the hit | target |
| `self` | on the hit | caster |
| `area` | the cells light up during the last second of the cast, then `pieces` on every cell; `fall` is what comes down on each of them, landing on the hit | 3×3 (or `radius`) |
| `ground` | on every cell of what the skill leaves lying there, looping from `ground_start` until `ground_end` (or its `expiresAtTick`) | those cells |
| `splash` | on each extra foe of an area skill, and on whoever meets what it left on the ground or let fly (default: `impact`) | that foe |
| `run` | a charge (effect type `charge`): on each cell its caster runs over, as it passes. The run arrives as the blow lands | those cells |
| `proc` | passives: when the status they cause is applied, or when they return damage (Spines); a skill that heals on a kill (Reaper): as it heals; Guardian Link: each time the guard takes its part, drawn from the ally | whoever got it |
| `spinMs` | a held skill whose caster turns on its feet, weapon held out: one turn in this long, at full speed as each ends (the catalogue's `intervalTicks`) | caster |
| `none` / `noTravel` | the reason why nothing shows / nothing flies; required in those cases | — |

Statuses have `aura` (loops while it lasts), `tick` (periodic damage), `end` (expired or used up), and `body`
for those drawn on the model itself: `stun` (stars and held pose), `ice` (Freeze: climbs with the stacks, the body
keeps moving), `block` (Frost Heart: the whole body shut in ice, standing still), `pulse` (Rage: white glow once a
second), `veil` (Invisible: see-through, or gone for its foes), `souls` (Necromastering: one skull per stack
circling the body, `shared/character-viewer/soul-skulls.ts`, also on the walk between battles and in town) and
`servant` (nothing on the owner: what shows is the servant itself; its `end` is drawn on the servant as it falls). `inElement`: the aura takes
the colour of the element the status carries (Elemental Infusion, on the weapon).

A necromancer's servant is the monster's own model with green eyes and a green rim (`arena/servant-look.ts`). **A new
monster ships with its two eyes in `SERVANT_EYES`**: the bone and the spot in the bone's own space. Look at them with
the bench, `servants:` (each species, the servant in front of the wild one).

### Pieces

`burst`, `flash`, `ring`, `slash`, `sweep`, `whirl` (what a turning blade leaves behind it), `beam`, `rise`, `drip`, `spiral`, `orbit`, `shell`, `gather`, `sprite`,
`icon`, `ground`, `threads`, `bolt`, `streaks`, `blaze` (a standing fire), `flurry` (a cell under a snowstorm), `bomb`: each one is documented at its type in `vfx-recipes.ts`. Paths:
`straight`, `arc`, `zigzag`, `meteor`, `lob` (from the stands), `glide` (a flight's step, level and even). Sizes are metres; a cell is 2.4 m and a character 1.8 m. `perStack`
multiplies by the stacks. Need a new shape? Add a tile (`VFX_TILES` + `vfx-atlas.ts`) before adding a kind.

## Rules of target

- The target is the one in the event, never the actor's current target. Area effects follow the engine's
  `areaRadius` / `areaCenter`; the validator compares them, so what is lit is what is hit.
- A pushed target is hit where it stood. A target that is gone is skipped.
- A miss shows no impact: arrows and other shots fly past. A blow parried by Riposte is no miss: `PARRY_VFX` on whoever parried, and
  the skill's `proc` on whoever struck. An Execute on someone too healthy shows only its cut (`slash`), in grey.
- An interrupted cast ends in a puff of smoke; nothing flies and nothing lights up.
- Items used on oneself are drunk. Items used on someone else are thrown as a bottle of that item's colour.
- The haze of a region is measured from the fighters, not from the lens (`fogShift`): a wide view or a narrow screen never washes them out.

## Light on equipment

- **Refinement: the piece's own light**, one per model in `gear-lights.ts` (SPEC 10.3.1): its noblest colour, lifted. +10 reflects
  (`gear-glint.ts`), +11 adds a thin outline (`gear-aura.ts`), +12 widens it and adds the ember, sparks and stars (`gear-sparks.ts`).
  `finish` says what the piece is made of: metal takes a polish, cloth keeps its paint, a cape is outlined along its hem.
- **Essence: inside the piece**, thin currents in the essence's colour (`essence.color` in `items.json`). Icons use the same colour,
  and with two essences the colours take turns (`essence-glow.directive.ts`).
- Nothing here may cover the paint: light is screened over it, and dark cloth stays dark. Judge a change next to the piece at +0.
- The cost of a crowd at +12: `tools/character-assets/preview/gear-stress.mjs 60 60` ("lit"), two draws more per character.
- Look at both with `tools/character-assets/preview/town-look.mjs`.

## Limits

- Two looping auras per body: control first, then damage over time, then buffs. Statuses in group `free`
  (Stun, Freeze, Rage and the icons) never count. Icons sit beside the head, never over the bars.
- 480 quads on screen. Hits and projectiles are placed first; auras are the first to go.
- The recipe file imports nothing, so that the validator can read it alone.
- The party API does not send passives, so Fearless Focus only lights the arrow tip where they are sent (solo, tournament).

## Tournament

Only the past is revealed, in polls of 850 ms, so it is watched 1.8 s late (`tournament-playback.ts`): enough for
the poll, the slowest flight and the network. If something ever flies for longer than 600 ms, raise that delay;
`tournament-playback.spec.ts` compares the polled fight with the fully known one.

Sudden death (rules v2) has bombs from the stands, with no fighter behind them (`TOURNAMENT_BOMB_*`): the bomb is
lobbed from the nearest stand onto its cell, sits there blinking faster and faster (`bombBlink`, 2 Hz to 12 Hz) with
its 3×3 marked, and blows up with Fire Blast's explosion, once per bomb however many fighters it hits.
