# Combat VFX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every skill, battle consumable and status effect has its own visual in the 3D arena, and Fire Blast / Ground Slam become 3×3 area attacks.

**Architecture:** Recipes (pure data) → projection (pure: battle + now → live effects) → quads (pure: live effects + world → a flat list of textured quads) → one instanced draw call. Battle timing always comes from the log; projectiles launch early because the log is known.

**Tech Stack:** TypeScript, three.js 0.170, Angular 18 (host only), Karma/Jasmine, Node assertion scripts, esbuild + Playwright for the bench.

**Spec:** `docs/superpowers/specs/2026-12-12-combat-vfx-design.md`

**Execution:** native, in this session (user: "manda ver"). No push; merge into `develop` at the end is the user's call.

## Global Constraints

- No `Math.random()`; variation comes from a seed of battle id + event index.
- Flight 450 ms (meteor 600 ms), never before the caster's previous action. Impact ≤ 600 ms, area ≤ 800 ms. Particles step at 12 fps.
- Rage pulses once per second. At most 2 looping auras per body: control > damage over time > buff.
- At most 300 live quads; auras are dropped first.
- Area drawn = area hit: 3×3 cells, clipped to the grid.
- Fire Blast: centre `target`, Burn rolls on everyone hit. Ground Slam: centre `caster`, Stun only on the main target. Heavy Swing unchanged.
- Root JSON is the source; run `node scripts/sync-frontend-data.js` after editing. No migration, no deploy, no push.
- Projection of the existing 5v10 performance case stays under 0.15 ms per frame.

## Review Focus

1. A push and a hit on the same tick: the impact stays where the target was hit (Task 2).
2. A cast that fizzles, or whose end is not known yet (tournament): smoke or nothing, never a projectile (Task 2).
3. An unknown skill or item id at runtime: a default effect, no exception (Task 2).
4. Status expiring between two events disappears at `expiresAtTick` (Task 3).
5. Battle laid out at a column offset (second battle in a row): cells and area follow the offset (Task 2).

## Files

| File (under `apps/frontend/src/app/features/play/arena/vfx/`) | Responsibility |
|---|---|
| `vfx-recipes.ts` | Types and all recipes; no imports of three or Angular |
| `vfx-projection.ts` | Battle log → timed cues; cues alive at `now` |
| `vfx-quads.ts` | Cues and auras → quads (positions, colours, tiles) |
| `vfx-atlas.ts` | 32 px tiles drawn on a canvas |
| `vfx-layer.ts` | One InstancedMesh that draws the quads |

Also: `scripts/validate-visual-effects.js`, `VISUAL_EFFECTS.md`, `tools/arena-assets/preview/{vfx-entry.ts,vfx-bench.mjs}`.

---

### Task 1: Area rules in the engine

**Files:** `packages/shared/src/types/group-battle.ts`, `packages/shared/src/battle-engine/group-simulator.ts`, `skill_trees.json` + mirror, `apps/frontend/src/app/core/skill-tooltip.ts`, `SPEC.md`; test `apps/api/test/area-skills.test.js`.

**Produces:** `CombatEffectDefinition.areaCenter?: 'caster'|'target'` (default caster), `areaStatus?: 'target'|'all'` (default target).

- [ ] Test: Fire Blast on a target with one foe adjacent to it, one 2 cells away and an ally adjacent → `splash` only for the adjacent foe; over 40 seeds Burn lands on the splash foe at least once and not always; SP and cooldown spent once.
- [ ] Test: Ground Slam with foes adjacent to the caster and one adjacent only to the target → only the former; Stun only on the main target.
- [ ] Run, see both fail; implement; run with `heavy-swing-area.test.js`; all pass.
- [ ] Update descriptions (en, pt tooltip), SPEC, mirror; commit.

### Task 2: Recipes and projection

**Files:** create `vfx-recipes.ts`, `vfx-projection.ts`, `vfx-projection.spec.ts`; modify `arena.types.ts`, `arena-battle.ts` (passives on `ArenaActorDef`), `arena-actions.ts`, `arena-phase.ts`.

**Produces:**
```ts
type VfxAnchor = { actorId: string | null; cell: ArenaCell | null; socket: 'hand'|'body'|'head'|'feet' };
interface VfxLive { key: string; piece: VfxPiece; from: VfxAnchor; to: VfxAnchor; startMs: number; endMs: number; seed: number; color: VfxColor; miss: boolean; count: number }
function vfxAt(battle: ArenaBattle, nowMs: number): VfxLive[]
// vfx-recipes.ts
const SKILL_VFX, ITEM_VFX, STATUS_VFX, BASIC_ATTACK_VFX: Record<string, VfxRecipe | StatusVfx>
function skillVfx(id: string, color?: VfxColor): VfxRecipe   // default when unknown
```
`ArenaFrame.vfx: VfxLive[]` replaces `ArenaActorFrame.projectile`.

- [ ] Tests: Fire Ball flies in the last 450 ms of the cast and lands on the hit; bow, Dune Raider and Violent Shot fly; a miss is flagged; fizzle gives smoke and no flight; open cast gives only the preparation; Fire Blast warns 9 cells in the last second and bursts on them, clipped at the grid edge; each `splash` has its impact; item on self drinks, on another actor flies; push keeps the impact on the original cell; unknown ids use the default; nothing after a flee.
- [ ] Implement; run Karma on the arena specs; commit.

### Task 3: Statuses

**Files:** `arena-positions.ts`, `arena-actor-views.ts`, their specs.

**Produces:** `ArenaActorPose.effects: Array<{ id: string; stacks: number; sinceMs: number; expiresAtMs: number | null }>`.

- [ ] Tests: stacks counted; effect gone at `expiresAtMs` without a new event; Freeze no longer sets `freezeAtMs`; Stun still does; ice height grows over 1/2/3 stacks; Rage tint peaks once per second.
- [ ] Implement; commit.

### Task 4: Drawing

**Files:** create `vfx-quads.ts`, `vfx-atlas.ts`, `vfx-layer.ts`, `vfx-quads.spec.ts`; modify `arena-runtime.ts`.

**Produces:** `emitVfx(input: { live: VfxLive[]; actors: ArenaActorFrame[]; world: VfxWorld; nowMs: number }): VfxQuad[]`, `class VfxLayer { update(quads, camera); dispose() }`.

- [ ] Tests: projectile starts at the hand and ends on the body; same input gives the same quads; 2-aura cap with the stated priority; 300-quad cap drops auras first; every tile named by a recipe exists in the atlas.
- [ ] Implement; arrow mesh driven by the cue; old sparks removed; commit.

### Task 5: Bench, lot 1 review

- [ ] `vfx-bench.mjs <out> [id…]` writes a strip of frames per effect; `--serve` opens the interactive page.
- [ ] Shoot basic attacks, Fire Ball, Fire Blast, Ground Slam; look at them; tune; commit.

### Task 6: Lots 2 and 3 look pass

- [ ] Shoot every skill, item and status; look at each; tune; blue `+N SP` number; commit.

### Task 7: Guard rails and docs

- [ ] `scripts/validate-visual-effects.js` per the spec, wired before `ng build`; prove it fails by removing a recipe.
- [ ] `VISUAL_EFFECTS.md`, `CLAUDE.md`, `SPEC.md`, `ARCHITECTURE.md`, `STATUS.md`; commit.

### Task 8: Tournament

- [ ] Playback delay 1.8 s; the result waits for the scene; test; commit.

### Task 9: Final verification

- [ ] Full Karma, Node tests touched, production build, 5v10 bench timing, review of the whole diff.
