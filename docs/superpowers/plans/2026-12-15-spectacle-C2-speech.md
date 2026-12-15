# Spectacle C2 — speech bubbles and chat speech

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline; the user forbade subagents).

**Goal:** Tournament fighters say short lines in bubbles: their skills, their items, and moments of the fight. When a fighter's owner writes in the global chat, the fighter, if alive, says the message in a chat-style bubble that nothing interrupts.

**Spec:** `docs/superpowers/specs/2026-12-15-tournament-spectacle-design.md` §C2. The lines are in `docs/superpowers/specs/2026-12-15-speech-lines-draft.md` (approved by the user on 2026-12-15).

## Global Constraints

- Only the approved lines, in en and pt. `{item}` is the item's localised name.
- **Line bubbles:**
  - each lasts 2.5 s;
  - one per fighter every 6 s;
  - at most 2 on screen;
  - a skill or item line replaces a quip when both slots are taken;
  - the line is picked from its pool by a hash of (battle id, tick, actor, action), so every viewer sees the same line.
- **Chat bubbles (user-approved):**
  - last 6 s, +1 s per 15 characters beyond 70, at most 10 s;
  - text is cut at 120 characters with "…";
  - never replaced or interrupted: that fighter's lines are suppressed while it shows;
  - removed early only when the fighter dies;
  - not counted against the 2-bubble cap;
  - visually distinct from line bubbles.
- Tournament only, presentation only. Nothing goes to the server.
- Never push; merge into local `develop`.

## Review Focus

- A spectator who joins mid-match must not see bubbles for old events. The bubbles come from `playback.feedback`, which already drops old events.
- A chat from a fighter who is dead or not in the current match shows nothing.
- Hidden tab: no backlog of bubbles on return (`feedback` is suppressed for the first frame).
- Long words in chat must wrap or break, and never overflow the stage.
- A bubble near the screen edge is clamped inside the stage.

---

### Task 1: Lines and director (pure)

**Files:** create `features/play/tournament/speech-lines.ts`, `speech-director.ts` and `speech-director.spec.ts`.

- `SPEECH_LINES: Record<SpeechTrigger, ReadonlyArray<{ en: string; pt: string }>>`. The triggers are:
  - one per skill: `skill:power_strike`, `skill:heavy_swing`, `skill:blinkstrike`, `skill:violent_shot`, `skill:fire_ball`, `skill:fire_blast`, `skill:light_of_heaven`, `skill:wisp_flow`, `skill:war_cry`, `skill:magic_barrier`;
  - item groups: `item:hp`, `item:sp`, `item:elixir`, `item:antidote`, `item:tonic`, `item:fairy`, `item:tea`;
  - moments: `start`, `crit`, `kill`, `low_hp`, `ally_down`, `interrupted`, `blink_blocked`, `win`.
- `itemTrigger(itemId)` maps item ids to their group. Unknown items get no line.
- `chatDurationMs(text)`: 6000 + 1000·ceil(max(0, len − 70) / 15), capped at 10000.
- `chatText(text)`: trimmed; longer than 120 characters → the first 119 + "…".
- `class SpeechDirector`:
  - `constructor(battleId, fighters: Array<{ id; team: 'a' | 'b'; maxHp; position }>)`;
  - `start(nowMs)`: 2 fighters say a `start` line;
  - `onEvents(events: ArenaEvent[], nowMs)`;
  - `say(actorId, text, nowMs): boolean`;
  - `bubbles(nowMs): Array<{ id; actorId; kind: 'line' | 'chat'; line?: { en; pt }; item?: string; text?: string; untilMs }>`.
- **Triggers:**
  - `cast_start` → that skill's line;
  - `use_skill` → that skill's line, only if the same actor did not start casting that skill within the last cast (instant skills);
  - a blocked `use_skill` (`reason: 'blink_blocked'`) → `blink_blocked`;
  - `use_item` → its group;
  - a crit hit → `crit` (35% by hash);
  - `ko` → the killer (the actor of the last damaging hit on the victim) says `kill` (60% by hash), and the nearest living ally of the victim says `ally_down` (60%);
  - an actor's HP in `actorStates` below 25% → `low_hp`, once per life;
  - `cast_interrupted` → `interrupted`;
  - the last `ko` of a team → a living fighter of the other team says `win`.
- **Spec:**
  - same events give the same lines for two directors;
  - Fire Blast's `cast_start` gives a `skill:fire_blast` line, and its `use_skill` adds nothing;
  - a fighter that spoke 3 s ago stays quiet;
  - a third line drops a quip but not a skill line;
  - a chat bubble suppresses that fighter's lines, lasts `chatDurationMs`, ends on `ko`, and is not counted in the cap;
  - `say` for a dead fighter or a stranger returns false;
  - duration and cut rules: 70 → 6 s, 71 → 7 s, 85 → 7 s, 86 → 8 s, 300 → 10 s; 130 characters → 120 ending in "…".

### Task 2: Overlay and wiring

**Files:**
- `arena/arena-scene.component.ts`, `.css` and `.spec.ts`:
  - `ArenaSpectatorSource.speech?(nowMs): ReadonlyArray<{ id; actorId; text; kind: 'line' | 'chat' }>`;
  - `refreshHud` draws a `.arena-speech` element per bubble above its fighter's head anchor (anchor.y − 46), clamped inside the stage (`left` between 90 px and width − 90 px);
  - bubbles without a visible anchor are hidden;
  - elements are removed when their bubble ends;
  - chat bubbles get `.arena-speech--chat`.
- `tournament/tournament.component.ts`:
  - one `SpeechDirector` per battle; `start` runs on the first frame and `onEvents(due)` runs each frame;
  - `speech()` maps bubbles to text in the current locale (`{item}` → the catalogue item name through `locale.t`);
  - it subscribes to `chat:message` (global, `senderCharacterId`) and calls `say` when the sender is alive in the latest frame.
- **Spec:**
  - the scene draws one bubble per spectator bubble with its text, clamps x, and removes it when gone;
  - the chat class is applied.

### Task 3: Docs, merge

- STATUS and ARCHITECTURE entries.
- Commit and merge into local `develop`; no push.
