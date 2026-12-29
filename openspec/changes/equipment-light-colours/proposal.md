## Why

Refinement in the tier's colour covered the piece: the golden shield lost its gold, magic robes looked worse at +12 than at +0, and +11 looked like +12. The solid outline in the essence's colour made a set with four essences look stitched together. Refinement must impress more at each step without hiding what is beautiful in the gear.

## What Changes

- Each model of gear shines in a light of its own that harmonises with it.
- +10 reflects; +11 adds a thin outline; +12 a wider one, an inner glow, sparks and stars. Tier 3 and up also has a rare star at +11.
- Essences leave the outline: thin currents in their colour climb inside the piece.
- Icons of essenced gear glow in the essence's colour; two essences take turns.
- Every essence ships with its icon and its colour, and every model of gear with its light, enforced before the frontend build (the colour also at API startup).
- Items on the back hang clear of the cape, so the outline shows on both sides.

## Capabilities

### New Capabilities
- `equipment-light-colours`: the light around and inside equipped pieces.

## Impact

`items.json` (`essence.color`), `packages/shared` (`visibleEssence`, `refineGlint`, `validateEssences`), town and arena looks, `gear-lights.ts`, `gear-glint.ts`, `gear-aura.ts`, `gear-sparks.ts`, `stow.ts`, icons. No migration. API and frontend should be released together.
