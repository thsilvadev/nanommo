# Design

The full design, with the approaches considered, is in `docs/superpowers/specs/2026-12-28-pose-de-cidade-design.md`.

- **Own animations.** `tools/character-assets/city-poses.mjs` solves the two stances and the walk by inverse kinematics on our own skeletons and adds them to `animations.glb`. Without those clips (an older cached file) the town falls back to `Idle` and `Walk`.
- **Everything stays one mesh.** Items put away are baked into the same fused `Gear` mesh, on `spine_03` or `pelvis`, so a town character costs no extra draw call. In the hand and put away are two cached geometries.
- **Measured, not hand-placed.** `stow.ts` rests each item on the surface of what is worn; `cape-fit.ts` leans the cape and tucks the clothes under it, checked in frames of the real standing and walking clips (`cape-poses.ts`), because sleeves go where the arms go. New body pieces, capes and weapons need no per-pair numbers.
- **The rune is its own object** in battle and portraits (like the bow), because it bobs; the arm is posed over the animation and eases back whenever the arm has something else to do.
