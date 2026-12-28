## Why

The essence outline and the refinement shimmer said the same thing (the tier, or silver and gold) and the outline had a faint outer layer that nobody wanted. Players should recognise the monster's essence by its colour, and the tier by the shimmer.

## What Changes

- The essence outline takes the colour of the essence; only its strong rim stays.
- Every essence ships with its icon and its colour, enforced at API startup and before the frontend build.
- The refinement shimmer takes the colour of the piece's tier and only grows stronger from +10 to +12.
- Items on the back hang clear of the cape, so the outline shows on both sides.

## Capabilities

### New Capabilities
- `equipment-light-colours`: the light around and inside equipped pieces.

## Impact

`items.json` (`essence.color`), `packages/shared` (`visibleEssence`, `refineGlint`, `validateEssences`), town and arena looks, `gear-aura.ts`, `gear-glint.ts`, `stow.ts`, icons. No migration. API and frontend should be released together.
