# Spectacle A — fixes and betting UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (user chose inline execution, no subagents). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bots and unconfigured players use their weapon skills; no arena flash before the fade-to-black; 200 s preparation; team-coloured bet buttons with per-team bettor lists; Soul Tokens in the tournament header.

**Architecture:** Server changes stay in `apps/api/src/modules/tournament/` (pure helpers in `tournament-loadout.ts` / `tournament-settlement.ts`, wired in `tournament.service.ts`). Client changes stay in `apps/frontend/src/app/features/play/tournament/`.

**Tech Stack:** NestJS 10, Angular 18 standalone + signals, Node assertion tests.

**Spec:** `docs/superpowers/specs/2026-12-15-tournament-spectacle-design.md` (Package A)

## Global Constraints

- Work in worktree `.claude/worktrees/tournament-spectacle-design`; branch `worktree-tournament-spectacle-design`. At the end, merge into local `develop`. **Never push.**
- Build order before node tests: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`.
- UI strings via `LocaleService.t()`, adding pt-BR entries to `core/locale.service.ts` `TRANSLATIONS`.
- Team colours come from `[data-team]` → `--team` (`apps/frontend/src/styles.css:939-947`); never hard-code a team hex in components.
- No migration expected. If one is needed, write it and do not run it.
- STATUS.md entry at the end (dated 2026-12-15, newest at top) listing exactly what was validated.

## Review Focus

- A fighter whose mastery lacks node 2 (players' mastery is rolled): the default page must not reference a skill they lack, or `gambitAlert` blocks lock-in → test in Task 1.
- A fighter with no main-hand weapon (unarmed player): defaults must fall back to potions + attack → test in Task 1.
- Late poll (>4.5 s after `startedAt`): no curtain, but also no flash of the bracket → manual check in Task 2.
- Bettor with a deleted character (`c.name` null) and the house stake: list must render, not crash → test in Task 4.
- Many bettors on one side: list must scroll inside the wager panel, not push the layout → manual check in Task 4.

---

### Task 0: Worktree setup

- [ ] **Step 1:** `pnpm install` in the worktree root. Expected: completes, `node_modules/` present.
- [ ] **Step 2:** `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Expected: exit 0.
- [ ] **Step 3:** Baseline: `node apps/api/test/tournament-area-skills.test.js && node apps/api/test/tournament-gambit.test.js`. Expected: both print their pass lines.

### Task 1: Default gambits per weapon (#7)

**Files:**
- Modify: `apps/api/src/modules/tournament/tournament-loadout.ts:28-35`
- Modify: `apps/api/src/modules/tournament/tournament.service.ts:132,214,399,434`
- Test: `apps/api/test/tournament-default-gambits.test.js` (create)

**Interfaces:**
- Produces: `defaultTournamentGambits(category: string | undefined, ranks: Record<string, number>): any[]` and `fighterDefaultGambits(data: DataService, gear: TournamentGear[], mastery: TournamentMastery[]): any[]` (main-hand `weaponType` → that category's mastery ranks → `defaultTournamentGambits`). `DEFAULT_TOURNAMENT_GAMBITS` stays exported (equal to `defaultTournamentGambits(undefined, {})`) for existing callers/tests.

- [ ] **Step 1: Write the failing test** — data stub as in `tournament-area-skills.test.js`.

```js
const lines = (cat, ranks) => defaultTournamentGambits(cat, ranks).map(l => [l.conditions[0].id, l.action.id, l.action.params?.skillId ?? l.action.params?.itemId ?? null]);
const potions = [['self_hp','use_item','pot_hp_large'], ['self_sp','use_item','pot_sp_large']];
assert.deepEqual(lines('dagger', { double_strike: 5, blinkstrike: 5 }), [...potions, ['foe_furthest','use_skill','blinkstrike'], ['foe_nearest','attack',null]]);
assert.deepEqual(lines('staff', { fire_ball: 5, fire_blast: 5 }), [...potions, ['foe_nearest','use_skill','fire_blast'], ['foe_nearest','use_skill','fire_ball'], ['foe_nearest','attack',null]]);
assert.deepEqual(lines('staff', { fire_ball: 3 }), [...potions, ['foe_nearest','use_skill','fire_ball'], ['foe_nearest','attack',null]]);
assert.deepEqual(lines('rod', { light_of_heaven: 5, wisp_flow: 5 }), [...potions, ['ally_hp','use_skill','light_of_heaven'], ['foe_nearest','use_skill','wisp_flow'], ['foe_nearest','attack',null]]);
assert.deepEqual(defaultTournamentGambits('rod', { light_of_heaven: 5 })[2].conditions[0].params, { comparator: 'lt', unit: 'percent', value: 50 });
for (const [cat, skill] of [['sword','power_strike'], ['greatsword','heavy_swing'], ['bow','violent_shot']])
  assert.deepEqual(lines(cat, { [skill]: 5 }), [...potions, ['foe_nearest','use_skill',skill], ['foe_nearest','attack',null]]);
assert.deepEqual(lines(undefined, {}), [...potions, ['foe_nearest','attack',null]]);
assert.deepEqual(fighterDefaultGambits(data, [], []).length, 3); // unarmed
// priorities are 1..n, every line enabled
// Integration: a staff bot built with tournamentActor + defaults vs a dummy emits use_skill fire_blast or fire_ball within 120 ticks of simulateBattleV2 (tournamentRulesVersion 1).
```

- [ ] **Step 2:** Build API, run `node apps/api/test/tournament-default-gambits.test.js`. Expected: FAIL (`defaultTournamentGambits is not a function`).
- [ ] **Step 3: Implement** both functions in `tournament-loadout.ts`. Weapon table (skill lines in this order, each emitted only when `ranks[skillId] >= 1`): dagger `foe_furthest→blinkstrike`; sword `foe_nearest→power_strike`; greatsword `foe_nearest→heavy_swing`; bow `foe_nearest→violent_shot`; staff `foe_nearest→fire_blast`, `foe_nearest→fire_ball`; rod `ally_hp {comparator:'lt',unit:'percent',value:50}→light_of_heaven`, `foe_nearest→wisp_flow`. Action shape `{ id:'use_skill', params:{ skillId } }`. Then replace the four `DEFAULT_TOURNAMENT_GAMBITS` uses in `tournament.service.ts` with `fighterDefaultGambits(this.data, <that fighter's gear>, <that fighter's mastery>)` (at `:132` use the local `gear` and the mastery array computed in the same object — hoist it to a `const mastery` first).
- [ ] **Step 4:** Rebuild API; run the new test plus `tournament-area-skills`, `tournament-gambit*`, `tournament-battle`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(tournament): default gambits use each weapon's skills`.

### Task 2: No arena before the black (#8)

**Files:**
- Modify: `apps/frontend/src/app/features/play/tournament/tournament-battle-intro.component.ts`
- Modify: `apps/frontend/src/app/features/play/tournament/tournament.component.html:47-52`, `tournament.component.css`

- [ ] **Step 1:** In `tournament.component.html`, inside `.broadcast`, render `<div class="pre-curtain" aria-hidden="true">` while `state?.match?.phase === 'simulating'`. CSS: absolute inset 0, black, `z-index: 8`, fade-in `0.8s ease-in both`; `prefers-reduced-motion` → no animation, still opaque.
- [ ] **Step 2:** Intro curtain keyframes become `0%, 40% { opacity: 1 } 100% { opacity: 0 }` over `2.4s`, and "Battle!" starts at `2400 + delay` (was 3000). The curtain must be opaque on its very first frame (`animation-fill-mode: both` with the 0% keyframe at 1). Keep the `elapsed < 4500` rule; when it's skipped, nothing renders (arena appears directly).
- [ ] **Step 3:** Verify: `pnpm --filter @nanommo/frontend build --configuration production` exits 0. Manual check on the local dev stack (`pnpm dev:local`, GM tournament): betting → black fade → black → arena fades in → "Battle!", with no frame of arena before black. Record result in STATUS.
- [ ] **Step 4: Commit** `fix(tournament): fade to black before the arena appears`.

### Task 3: 200 s preparation (#10)

**Files:** Modify `apps/api/src/modules/tournament/tournament.service.ts:139,198`; Test: extend `apps/api/test/tournament-default-gambits.test.js` (source contract).

- [ ] **Step 1: Failing test** — read `tournament.service.ts` source; assert it contains `TOURNAMENT_PREPARATION_MS = 200_000` and no `300_000`/`295_000`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Add `const TOURNAMENT_PREPARATION_MS = 200_000;` and `const BOT_LOCK_AFTER_MS = 5_000;` near `TOURNAMENT_RESULT_MS`; use `now + TOURNAMENT_PREPARATION_MS` at `:139` and `<= TOURNAMENT_PREPARATION_MS - BOT_LOCK_AFTER_MS` at `:198`.
- [ ] **Step 4:** Rebuild, run → PASS.
- [ ] **Step 5: Commit** `feat(tournament): 200 s preparation`.

### Task 4: Bettors per team + team-coloured bet buttons (#5, #4)

**Files:**
- Modify: `apps/api/src/modules/tournament/tournament-settlement.ts` (pure helper), `tournament.service.ts:494-528`
- Modify: `apps/frontend/src/app/features/play/tournament/tournament.component.html:100-125`, `tournament.component.css`, `tournament.component.ts` (typing only), `core/locale.service.ts`
- Test: `apps/api/test/tournament-bettors.test.js` (create)

**Interfaces:**
- Produces: `groupBettors(rows: Array<{ name: string | null; side: TournamentSide; amount: number | string }>, houseSides: TournamentSide[], houseStake: number): Record<TournamentSide, Array<{ name: string | null; amount: number; house?: true }>>`; `publicMatch.bettors` of that type.

- [ ] **Step 1: Failing test**

```js
const g = groupBettors([{name:'Ana',side:'a',amount:'50'},{name:'Bo',side:'a',amount:200},{name:null,side:'b',amount:10}], ['b'], 100);
assert.deepEqual(g.a, [{name:'Bo',amount:200},{name:'Ana',amount:50}]);
assert.deepEqual(g.b, [{name:null,amount:10},{name:null,amount:100,house:true}]);
assert.deepEqual(groupBettors([], [], 100), { a: [], b: [] });
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `groupBettors` (sort amount desc, then name; house rows last). In the service, query `SELECT c.name, w.side, w.amount FROM tournament_wagers w LEFT JOIN characters c ON c.id=w.character_id WHERE w.match_id=$1` and add `bettors: groupBettors(rows, houseSides, HOUSE_BET_ST)` to `publicMatch` (every phase except `cancelled`).
- [ ] **Step 4:** Rebuild, run → PASS.
- [ ] **Step 5: Client.** In `#wagerBody`, each `.bet-team` block holds: team name, pool·odds, its own bet button (moved from `.bet-controls`; amount input stays shared above), then `<ul class="bettors">` with `name — amount ST` rows (`name ?? locale.t('Unknown')`, house row `locale.t('the house')`). Button: `[attr.data-team]="entry.team"`, class `bet-button`; CSS `background: var(--team); border-color: var(--team); color: #1b1510;` hover `filter: brightness(1.12)`, disabled `opacity:.45`. For `black` and `purple`, `brown` set `color: #f4ead8` via `.bet-button[data-team="black"], …`. `.bettors { max-height: 7.5em; overflow-y: auto; }`. Add pt-BR for `Unknown` ("Desconhecido").
- [ ] **Step 6:** Frontend prod build exits 0; manual check with 0, 1 and many bettors; visual check of contrast on all 9 team colours.
- [ ] **Step 7: Commit** `feat(tournament): bettor lists and team-coloured bet buttons`.

### Task 5: Soul Tokens in the tournament header (#14)

**Files:** Modify `tournament.component.html:30-33`, `tournament.component.css`.

- [ ] **Step 1:** In `.tournament-actions`, before `<app-game-settings />`: `@if (character.character(); as c) { <span class="resource soul-token" [title]="locale.t('Soul Tokens')"><img src="/assets/ui/soul-token.svg" alt="Soul Tokens"> {{c.soulTokens | number}}</span> }` (import `DecimalPipe` if not present). CSS mirrors `play.component.css:130-164` for `.resource.soul-token` (13px, `#c8ad62`, 30px icon, no filter).
- [ ] **Step 2:** Prod build exits 0; manual: header shows ST; placing a bet decreases it (existing `applyPatch` path).
- [ ] **Step 3: Commit** `feat(tournament): show Soul Tokens in the header`.

### Task 6: Docs and merge

- [ ] **Step 1:** STATUS.md entry (2026-12-15, Package A): changes + exact commands run + manual checks + "no migration".
- [ ] **Step 2:** Commit `docs: status for spectacle package A`.
- [ ] **Step 3:** Merge is done after package B (same branch) unless the user asks for A alone: `git -C <main checkout> merge --no-ff worktree-tournament-spectacle-design` on `develop`. No push.
