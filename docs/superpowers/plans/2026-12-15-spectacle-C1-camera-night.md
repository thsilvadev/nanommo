# Spectacle C (part 1) — cinematic camera and day → night with torches

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline, user forbade subagents). Speech bubbles (C2) wait for the user's approval of `docs/superpowers/specs/2026-12-15-speech-lines-draft.md` and get their own plan.

**Goal:** In the tournament arena the automatic camera directs the fight (wide, orbit sweeps, close-ups, low angles), and the stadium goes from noon to sunset (90–120 s) to night with torches lit (≥ 120 s).

**Architecture:** Two pure modules under `apps/frontend/src/app/features/play/arena/stadium/`: `stadium-director.ts` (shot choice from the projected frame) and `stadium-daylight.ts` (light/sky keys from battle time). `arena-runtime.ts` applies the director's shot in `updateCamera` (stadium + auto mode only) and passes battle time to `TournamentStadium.update`; the stadium owns torch meshes and lights. `ArenaFrameInput` gains optional `battleElapsedMs`, set by `tournamentFrame`.

**Spec:** `docs/superpowers/specs/2026-12-15-tournament-spectacle-design.md` (C1, C3)

## Global Constraints

- Tournament stadium only; grind arena unchanged (director and daylight are no-ops without `stadium`).
- `follow` mode always wins; in `auto`, a viewer zoom/yaw/pitch change pauses the director 10 s.
- Min 3 s between cuts except kills; ≤ 1 close/low shot per 6 s (kills exempt); eased moves, a hard cut only on kill close-ups. Shot picks seeded by `battleId` + shot index (Mulberry32 from `@nanommo/shared`).
- Sun position fixed (stadium shadows render once); only colours/intensities change. ≤ 4 `PointLight`s, no shadows on them.
- Night keeps names/bars readable (DOM overlay unaffected) — torches + moonlight keep fighters visible.
- Karma specs run with `CHROME_BIN=/snap/bin/chromium`; component CSS budget 6 kB.

## Review Focus

- Focused fighter dies mid close-up → shot keeps its last cell, no jump to (0,0) → director spec.
- Battle shorter than 90 s → stays noon; long battle (> 300 s, sudden death) → stays night → daylight spec.
- Viewer switches auto → follow mid-shot → follow framing immediately → runtime branch (manual check).
- Reduced motion → no orbit sweeps, no flicker → director/daylight options.
- Replay at result phase (time beyond end) → night stays, no NaN → daylight spec.

---

### Task 1: Daylight keys
**Files:** Create `stadium/stadium-daylight.ts`, `stadium/stadium-daylight.spec.ts`.
**Produces:** `stadiumDaylight(elapsedMs: number | null): { dusk: number; night: number; sun: {color: string; intensity: number}; hemi: {sky: string; ground: string; intensity: number}; sky: {zenith: string; mid: string; horizon: string}; background: string }` (colours as `#rrggbb`) and `torchLight(elapsedMs: number | null, index: number): number` (0..1 ignition; torch i lights over 500 ms from `120_000 + i*150`).
- Keys: noon (0–90 s) = current values; sunset at 105 s; night ≥ 120 s. `null` → noon.
- Spec: noon at 0/89 s equals stadium constants; 105 s is orange-ish (sun red channel > blue); 120 s+ and 400 s equal night; torch 0 is 0 at 119.9 s, 1 at 120.5 s; torch 3 still 0 at 120.3 s.

### Task 2: Torches and lights in the stadium
**Files:** Modify `stadium/tournament-stadium.ts` (+ `update(nowMs, elapsedMs?)`), `stadium/stadium-decor.ts` (torch posts via `box`, `'plain'`), `arena-runtime.ts:24,229`, `tournament/tournament-arena.ts:65-73` (`battleElapsedMs = nowMs - arena.battle.startAtMs`).
- 8 torches on the ring border (corners ±15.6, and x ±7.2 at z −15.6 and +15.6), post 2.4 m dark wood, iron bowl; flame = additive `MeshBasicMaterial` cone+sprite, scaled by `torchLight`, flicker from a seeded sine (none under reduced motion). 4 `PointLight`s (`#ffab52`, distance 22, decay 1.6) at the four corners, intensity `torchLight × 9` with flicker.
- Sky uniforms, sun, hemi and `scene.background` follow `stadiumDaylight`. Extend `tournament-stadium.spec.ts`: 8 torch flames named `arena:stadium:torch-flame-*`, 4 point lights; `update(t, 130_000)` → flames visible, lights > 0; `update(t, 10_000)` → invisible, 0.
- Verify: Karma stadium specs, prod build.

### Task 3: Shot director
**Files:** Create `stadium/stadium-director.ts`, `stadium/stadium-director.spec.ts`.
**Produces:**
```ts
export type DirectorShotKind = 'wide' | 'orbit' | 'close' | 'low';
export interface DirectorShot { kind: DirectorShotKind; focusId: string | null; yawDeg: number; pitchDeg: number; zoom: number; startMs: number; untilMs: number; cut: boolean }
export class StadiumDirector {
  constructor(battleId: string, options?: { calm?: boolean });
  /** Feed each frame: actors (id, row, column, deadAtMs, cast?.skillId/startedAtMs) and floating numbers. */
  observe(actors: ReadonlyArray<{ id: string; row: number; column: number; deadAtMs: number | null; cast: { skillId: string; startedAtMs: number } | null }>, feedback: ReadonlyArray<{ key: string; targetId: string; atMs: number; style: string }>, nowMs: number): void;
  pause(nowMs: number, ms?: number): void;   // default 10_000
  shot(nowMs: number): DirectorShot | null;  // null while paused
  focusCell(id: string): { row: number; column: number } | null; // last known cell, kept after death
}
```
- Moments: kill (new `deadAtMs ≤ now`) → `close` on the victim, `cut: true`, 2.4 s, bypasses hold and rate; crit (`style 'critical'`) → `close` on target, 2 s; cast start of `fire_blast` / `heavy_swing` → `low` on caster, 2.2 s; `light_of_heaven` / `magic_barrier` / `war_cry` → `close` on caster, 2 s.
- Idle rotation when the current shot ends: `wide` 4–7 s, then `orbit` 6 s (yaw −35→+35 or reverse, pitch 24) with probability 0.5 (never under `calm`), seeded.
- close: zoom 0.85, yaw ±(14–28), pitch 9; low: zoom 0.55, yaw ±(10–22), pitch 5; wide: zoom 0, yaw 0, pitch = null-equivalent (runtime keeps the viewer's pitch).
- Spec: hold (crit at +1 s after a cut ignored, at +3.1 s taken); rate (two crits 4 s apart → only first close); kill bypasses both and `cut: true`; dead focus keeps its cell; pause → `shot()` null for 10 s; same inputs → same shots for two instances (determinism); calm → no orbit.

### Task 4: Runtime wiring
**Files:** Modify `arena-runtime.ts` (`setView` pause detection; `updateCamera` director branch; smoothed `cam.yaw/pitch`).
- Only when `this.stadium && view.mode === 'auto' && battle`. Director shot → point = `focusCell(focusId)` (or heat hotspot for `wide`), zoom = shot.zoom (wide: existing heat rule), yaw/pitch eased with τ 650 ms (cut: snap on the shot's first frame). Orbit yaw = lerp over its duration.
- `setView`: if mode stays `auto` and zoom/yaw/pitch differ from the last view → `director.pause(now)`.
- New director per battleId. Verify: Karma arena/stadium specs, prod build, then manual look if a local stack is available.

### Task 5: Docs, commit, merge
- STATUS entry (C1), ARCHITECTURE note (director + daylight are presentation-only, seeded, stadium-only). Commit per task; merge into local `develop`; no push.
