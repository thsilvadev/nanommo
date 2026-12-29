## Decisions

- **Colours leave the server, ids do not.** `visibleEssence` sends up to two colours per visible slot, in the order the essences went in.
- **The refinement light belongs to the model** (`gear-lights.ts`), picked from its own palette. Models shared by two tiers share it.
- **Refinement owns the outline, essences own the inside.** Mixing the essences of a set into one colour was tried and dropped: thin currents of different colours no longer clash.
- **The paint always shows.** Light is screened over it in the hue of the texture; dark cloth stays dark; capes and cloth take no metal polish.
- **The rim is widened across the screen**, not along the normal, and sits a little behind the piece. A cape faces the viewer, so its rim points from its middle to its hem.
- **Light is painted on the vertices**, so any mix of pieces and levels is one material.
- **Sparks and stars are one skinned mesh of small squares per outfit**, moved by the graphics card from a shared clock.
