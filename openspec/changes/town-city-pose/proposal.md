# Proposal

## Why

A town is where players show their gear, relax and socialise. Until now a player stood there in the combat guard: slightly hunched, looking down, weapon in hand. That broke the immersion and hid the equipment. The same review found three visual defects: robes poking through capes, a rune drawn in place of the hand, and bunting crossing over Sierra's square.

## What Changes

- Players in town stand and walk upright: a composed stance for men, one leg crossed in front for women, open hands. NPCs keep their animations.
- Hand items are put away in town: swords, greatswords, staffs, bows and shields on the back, over the cape; daggers, rods and runes at the waist. Someone asleep has the item in hand. A vase is broken with a bare fist.
- The town player card shows the same stance.
- Capes are fitted over whatever is worn, so no body piece pokes through any cape, in town, in battle and in portraits.
- A rune floats over the open, upturned palm of an outstretched arm.
- The plate armour of physical T3/T4 is modelled on the game's own bodies, without a neck piece.
- Sierra's square keeps only the bunting along its north and south sides.

## Capabilities

### New Capabilities

- `town-city-pose`: how a player character stands, walks and carries its gear in town, how capes sit over clothes and how a rune is held.

### Modified Capabilities

None.

## Impact

Frontend only: `shared/character-viewer` (`stow.ts`, `cape-fit.ts`, `rune-hover.ts`, `gear-merge.ts`), `play/town-scene`, generated character assets and `town_scenes.json`. No API, database, migration or game-rule change.
