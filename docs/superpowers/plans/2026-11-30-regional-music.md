# Regional music controller implementation plan

> **For agentic workers:** Use superpowers:executing-plans; user approved implementation in this session.

**Goal:** Reliable regional music following confirmed arrivals with cancellable crossfades.
**Architecture:** GameAudioService resolves playlists and settings; MusicController owns media, explicit state, fades, retries and lifecycle.
**Tech Stack:** Angular 18, TypeScript, HTMLAudioElement, Jasmine/Karma.
**Spec:** docs/superpowers/specs/2026-11-30-regional-music-design.md (approved).

## Global Constraints

No dependencies. Preserve playlists, event seek and combat effects. Switch on confirmed currentMapId only. Preserve track within a region. Crossfade 850 ms; initial fade 900 ms.

## Review Focus

- Stale play completions and ended events cannot revive old regions.
- Autoplay waits for gestures; transient errors recover without settings.
- Hidden-tab fades and volume changes cannot leave outgoing music running.
- Media errors and exhausted playlists cannot generate busy retry loops.
- Destroy/restart cannot retain media or browser listeners.

### Task 1: Reproduce the broken recovery

**Files:** apps/frontend/src/app/shared/game-audio.service.spec.ts.
**Interface:** Existing service behavior, controlled browser media and animation frames.
- [x] Add failing regressions: transient AbortError recovers automatically; ended outgoing track never resumes or clears pending recovery.
- [x] Run the focused audio specs and observe both failures.

### Task 2: Own music playback in a controller

**Files:** apps/frontend/src/app/shared/music-controller.ts, music-controller.spec.ts, game-audio.service.ts, game-audio.service.spec.ts.
**Interfaces:** MusicController.update(region: MusicRegion | null), setVolume(volume: number), destroy(); exported MusicRegion with id, tracks, optional seekSeconds. Read-only state for diagnostics. Service continues to poll authoritative currentMapId.
- [x] Add controller tests for crossfade gains, races, automatic bounded retries, gesture recovery, failed playlists, visibility recovery and teardown; observe failure before implementation.
- [x] Implement one generation-owned playback lifecycle and retry policy. Transient retries use 250/500/1000 ms; all exhausted tracks wait for online/visible recovery or a new region. Outgoing ended callbacks only dispose.
- [x] Integrate service and migrate tests that previously asserted private playback bookkeeping to controller behavior. Retain battle and event integration coverage.
- [x] Run focused specs; run full frontend suite and production build/typecheck. Report unrelated failures explicitly.
- [x] Request independent code review, address important findings with regression tests, revalidate affected checks.

## Execution ledger

- Design approved by user; direct implementation in this session authorized.
- Baseline: 37 audio assertions passed, Karma launcher failed on snap wrapper shutdown. Use direct Chromium binary with correct runtime environment for subsequent runs.
- Workspace: use a dedicated codex branch in the current checkout, preserving local reviewability; no merge/push.

- Task 1 complete: two regressions failed against the previous implementation (37 existing tests passed).
- Controller/integration: 60 focused tests pass; production build succeeds with existing size-budget warnings; spec typecheck succeeds.
- Ruling: Track startup has a 15-second timeout, then tries an alternative — avoids retaining an old region forever on a never-settling network request.
- Independent review: three P2 findings, being reproduced before fixes: stale retained resume, event seek lost after first load failure, first touch autoplay activation.
- Review fixes: all three findings reproduced as failing browser tests, fixed, and independently rechecked by the reviewer; no important findings remain.
- Ruling: an in-flight resume is disposed on arrival instead of retained — it was previously silent and a late completion must not wake the old region. With no audible outgoing track, the destination uses the 900 ms initial fade.
- Touch recovery follows activation events in the HTML Standard (mouse press; touch/pen release), with keyboard and touchend support.
- Initial full frontend suite: 796/796 passed. Final suite includes three additional regressions.

## Final validation

- Task 2 complete: 799/799 frontend tests passed, including 63 audio/controller tests. Command: `CHROME_BIN=/snap/chromium/current/usr/lib/chromium-browser/chrome pnpm test --watch=false --browsers=ChromeHeadless` (exit 0).
- `pnpm build`: exit 0; frontend data sync changed zero files; size-budget warnings remain.
- `pnpm exec tsc --noEmit -p tsconfig.spec.json`: exit 0.
- `git diff --check`: clean.
- Independent reviewer verified all three review fixes against actual transpiled controller; no important remaining findings.
- Work remains as local, uncommitted changes on `codex/regional-music-transitions`, ready for user review. No merge/push.
