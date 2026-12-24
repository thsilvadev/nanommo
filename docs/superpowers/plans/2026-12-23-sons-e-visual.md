# Sounds and Visual Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything the six deliveries added can be heard, and looks like one game when seen side by side.

**Architecture:** Skill sounds move from a hand-written map in the audio service to one data file beside the visual recipes, checked by a validator that fails the build like the visual one. Files come from `tools/arena-assets/sounds/prepare-sounds.mjs`.

**Tech Stack:** Angular 18, Web Audio, Node scripts, ffmpeg, three.js.

**Spec:** `docs/superpowers/specs/2026-12-23-rod-armas-e-sons-design.md`, section "Entrega 7". Runs last, after `2026-12-23-bow-sword-greatsword-shield-rune.md`.

## Global Constraints

- Free sounds only, CC0 first. Anything else is listed in `UNLICENSED_ASSETS_README.txt`; every source goes into the sounds' `CREDITS.md`.
- Same style as today's: short (300 to 900 ms, 2 s for channels), no music, no voice, 1 or 2 layers (release, impact), WebM, same loudness as the existing set.
- An area skill is one sound per cast. Repeats within `BURN_REPEAT_MS` are dropped.
- Volume and mute settings rule everything, loops included.
- The user approves sounds and looks before the last commit. Never push or deploy.

## Review Focus

1. **A channel cut short, or the arena closed in the middle:** its loop stops at once. → Task 2
2. **A party of five with servants, all casting:** at most 8 effect voices; the player's own sounds win. → Task 2
3. **Opening the arena in the middle of a fight:** past events make no sound. → Task 2
4. **A browser that blocks audio before the first click:** no error, sound starts after it. → Task 2
5. **A skill added next month without a sound:** the build says which one. → Task 1

---

### Task 1: Sounds as data

**Files:** create `apps/frontend/src/app/shared/skill-sounds.ts`, `scripts/validate-skill-sounds.js`; modify `game-audio.service.ts`, the frontend `prebuild`; test: create `skill-sounds.spec.ts`

**Interfaces:**
- Produces: `SKILL_SOUNDS`, `STATUS_SOUNDS`, `MOMENT_SOUNDS: Record<string, SoundLayer[]>` with `interface SoundLayer { sound: string; delayMs: number; on: 'cast' | 'release' | 'impact' | 'loop' | 'end' }`.

- [ ] **Step 1: Write the failing spec and validator:** every active skill in `skill_trees.json`, player, monster and essence, has a sound; every status a player can see start has one or is in an explicit `SILENT` list with its reason; every named file exists and is credited; no file is unused; today's sounds stay the same.
- [ ] **Step 2: Run them** → FAIL, and the output is the list of sounds to make
- [ ] **Step 3: Implement** with today's sounds as temporary entries marked `placeholder: true`. The validator fails on placeholders from Task 3 on.
- [ ] **Step 4: Commit** `refactor(audio): skill sounds are data, checked at build`

### Task 2: Playing them well

**Files:** `game-audio.service.ts`, arena event binding; test: create `game-audio.skills.spec.ts`

- [ ] **Step 1: Write the failing spec:** loops start on `channel_start` and stop on `channel_end`, on death, on leaving the arena and on mute; the Piercing Shot's flight sound ends with its projectile; priority is own character, target, party, others, with 8 voices; replaying or joining a fight plays nothing from before the current instant; a blocked audio context raises no error.
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run it and the existing audio specs → PASS
- [ ] **Step 5: Commit** `feat(audio): loops, voices and priorities`

### Task 3: The sounds

**Files:** `prepare-sounds.mjs`, `apps/frontend/public/assets/sounds/skills/**`, `CREDITS.md`, `skill-sounds.ts`

- [ ] **Step 1: Choose and prepare**, in families, so each weapon is known by ear:
  - Dagger: thin, fast, whispered (vanish, poison drip, a coin for Steal)
  - Staff: fire roars; ice cracks; Frost Heart closes like a door of ice; Blizzard is a wind loop with a hit per blast
  - Rod: chimes for the healer; low breath and bones for souls, servant and Madness
  - Bow: string and flight; a slow hum for the Piercing Shot; wood creaking for Root
  - Sword: clean steel; a parry ring for Riposte; one heavy beat for Execute, a dull one when it fails
  - Greatsword: weight; three slow whooshes for Whirlwind; ground breaking
  - Shield: bronze; a shout for Provoke
  - Rune: glass and electricity; a clock for Time Rune; one crackle per element of the Infusion
  - Monsters: silk pull, mud, a hiss for Greater Poison, running steps for the fleeing Bandit
  - Moments: essence found, essence socketed, essence split by Dona Zefa, her greeting murmur, mastery point spent, soul captured, servant falls
- [ ] **Step 2: Bench page.** Extend `tools/arena-assets/preview/vfx-bench.mjs --serve` so each effect plays with its sound, with filters by weapon and a "next" key.
- [ ] **Step 3:** Run the validator without placeholders, both specs → PASS. Total size of new files at most 2.5 MB, loaded when first needed.
- [ ] **Step 4: Ask the user to listen** on the bench page; change what they reject.
- [ ] **Step 5: Commit** `feat(audio): sounds for the new skills, statuses and essences`

### Task 4: The visual pass

**Files:** `vfx-recipes.ts`, whatever a finding touches; `VISUAL_EFFECTS.md`

- [ ] **Step 1: Contact sheet.** One image per weapon and one for statuses, monsters and essences, made by the bench, all at arena distance over a light and a dark region.
- [ ] **Step 2: Judge** against `VISUAL_EFFECTS.md`: colour says element, size says strength, pixels stay hard, nothing covers HP bars or numbers. Blizzard, Execute and Life Blow must look the most expensive. Root, Freeze, Stun and Frost Heart must be told apart at a glance.
  - Already found (2026-12-24): in the fog of Kwaiouá Forest, at casting distance, the ice block of Frost Heart almost vanishes with the mage inside.
- [ ] **Step 3: Fix** each finding and rerun the sheet. Five players and five foes with effects running keep 95% of the frame rate they have without them.
- [ ] **Step 4: Show the user** the sheets before and after, and the running bench.
- [ ] **Step 5: Commit** `feat(vfx): one look for the new skills`

### Task 5: Closing the queue

- [ ] **Step 1: Run everything once:** the tests and validators named in the seven plans, plus the API and frontend production builds. Compare with the setup list of the first plan.
- [ ] **Step 2: Docs.** `STATUS.md` with what ran, `VISUAL_EFFECTS.md` (a sound ships with its skill), `CLAUDE.md` (same rule, one line).
- [ ] **Step 3: Player notes** in both languages: what changed, that mastery points came back, and that old Gambits still work.
- [ ] **Step 4: Commit** `docs: progression, skills and essences complete`
