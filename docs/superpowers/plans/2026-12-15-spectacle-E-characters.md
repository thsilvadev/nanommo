# Spectacle E — two-handed greatsword and preparation showcase

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline; the user forbade subagents).

**Goal:** A greatsword is held in both hands at the waist on the side opposite the dominant hand, tip dragging on the ground, and attacks with a rising diagonal slash. During tournament preparation, the two empty boxes beside the chat show the 40 drawn fighters, 20 per box, 10 s each, doing a pre-fight routine.

**Architecture:**
- **Greatsword:** a procedural pose module `shared/character-viewer/greatsword-pose.ts` in the style of `bow-shot.ts`. It reuses the two-bone IK, now exported from a small `arm-ik.ts`. It runs after the mixer in `CharacterRig` (portraits, creator, podium), in `TownCharacter.drive` (arena) and in `TownCharacter.update` (town).
- **Showcase:** a pure schedule module `tournament/prep-showcase.ts` plus a `TournamentShowcaseComponent` with one `app-character-viewer` per box. It is driven by the preparation deadline, so every viewer sees the same fighter at the same moment.

**Spec:** `docs/superpowers/specs/2026-12-15-tournament-spectacle-design.md` (E1, E2)

## Global Constraints

- Waist hold on the side opposite the dominant hand. Right-handed holds on the left hip, left-handed on the right hip; bots default to right-handed.
- The blade hangs down and back with its tip on the ground. The attack is a rising diagonal slash.
- Damage numbers stay in sync: a character's melee swing starts on its hit, so the slash crosses the front early (progress ≈ 0.18 of `CLIP_SECONDS.Attack`).
- The pose blends off during Dead / Stun / Kneel / Gather / sit / sleep / dance, and fades during hit flinches.
- Showcase layout: left box = the 20 fighters of the first 4 teams (bracket colour order), right box = the last 4 teams. Each fighter shows for 10 s, so 20 × 10 s = 200 s.
  - Index = floor((200 s − (deadline − now)) / 10 s), clamped to 0..19. The 9th "Idle Lords" team is excluded.
- Showcase weapon: allies show their real gear. Opponents (and bots) show `equip_<main>_t1` of their first `main` weapon category, and no weapon when there is none.
- The showcase is hidden below 1100 px wide. New styles go in a separate CSS file (component CSS budget).
- Never push; merge into local `develop`.

## Review Focus

- Left-handed greatsword: the mirrored clips must not fight the IK. Hold on the right hip → rig spec with `dominantHand: 'left'`.
- A greatsword with a shield or rune in the off hand: the off hand stays on its own item (no IK). → keys spec.
- Showcase opened mid-preparation (e.g. 137 s left) shows fighter index 6, not 0 → schedule spec.
- The roster has fewer than 20 fighters on a side (e.g. a cancelled entry): modulo the side's count → schedule spec.
- Deadline passed while still in preparation (server lag): stays on the last fighter, no crash → schedule spec.

---

### Task 1: Greatsword pose module
**Files:**
- Create `shared/character-viewer/arm-ik.ts` (move `twoBoneIk`, `aimBone`, `orientBone` out of `bow-shot.ts`, exported; `bow-shot.ts` imports them).
- Create `shared/character-viewer/greatsword-pose.ts` and `greatsword-pose.spec.ts`.

**Produces:**
```ts
export interface HeldGreatsword { side: 'right' | 'left'; grip: THREE.Matrix4 /* item frame in hand-bone space; blade along +Y */; length: number /* grip → tip, metres */; offHandFree: boolean }
export interface GreatswordKeys { hand: THREE.Vector3 /* dominant hand, body space (+Z forward, character's right = −X) */; blade: THREE.Vector3 /* unit */; twist: number /* spine yaw, rad */; grounded: number /* 0..1 tip-on-ground correction */ }
export function greatswordKeys(side: 'right' | 'left', slash: number | null, body: { hipY: number; chestY: number; headY: number; hipX: number }): GreatswordKeys
export function groundBlade(hand: THREE.Vector3, blade: THREE.Vector3, length: number): THREE.Vector3 // pitch so tip y = 0.02
export class GreatswordState { weight: number; restore(): void /* like BowShotState */ }
export function poseGreatsword(state: GreatswordState, bones: Map<string, THREE.Bone>, root: THREE.Object3D, held: HeldGreatsword | null, slash: number | null, target: number /* 0..1 hold weight */, dtMs: number): void
```
- Keys (body space, `out` = −1 for right-handers): the hold puts the hand at the opposite hip (x sign = −out), slightly in front (z ≈ +0.15), blade down-back-outwards and grounded.
  - Slash keys: load at 0.06, front mid-height at 0.18 (blade forward), high on the dominant side at 0.32 (blade up), held to 0.55, then back to the hold at 1.
  - Spine twist goes from −out·0.25 at load to +out·0.3 at the top.
- Off-hand grip = dominant hand − blade · 0.14 (towards the pommel).
- Spec (pure keys):
  - the hold is on the opposite hip for both hands;
  - the blade points down (y < −0.3) and back (z < 0) in the hold;
  - `groundBlade` puts the tip at y = 0.02 for hand y 0.95 and length 1.3;
  - at slash 0.18 the blade z > 0.5 (forward); at 0.32 blade y > 0.5 and hand x sign = out;
  - slash null equals the hold.
- Verify: Karma `greatsword-pose.spec.ts`, then `bow-shot`/rig specs still green.

### Task 2: Wire into the rigs
**Files:** `character-rig.ts` (greatsword item → `HeldGreatsword` from `item.matrix` + bbox; pose after `applyAnimationState`; handle method `greatswordTip(): [number, number, number] | null`), `character-viewer.types.ts`, `town-character.ts` (arena: from `plan.weapons` + `gripMatrix(template.fists[side], 'greatsword')` + `gear.rigid` bbox; town: bones map for every player body, `restore()` before `mixer.update`, pose after it), `character-viewer.component.spec.ts`.
- Attack with a greatsword: like the bow, `applyAnimationState` gets the state without the Attack one-shot (CombatIdle legs and guard), and the slash is procedural.
- Spec (rig, real assets as in the bow spec):
  - a right-handed character with `equip_greatsword_t1` in Idle has `hand_r` at body x > 0 (left hip) and `hand_l` within 0.2 m of `hand_r`;
  - its tip has y < 0.15;
  - left-handed mirrors it (x < 0);
  - Attack at 18% → the tip is in front (z > 0.4).
- Verify: Karma character-viewer + town-character specs; prod build; preview shot of an arena greatsword (shoot-arena with a greatsword look) inspected.

### Task 3: Showcase schedule
**Files:** Create `features/play/tournament/prep-showcase.ts`, `prep-showcase.spec.ts`.
```ts
export const SHOWCASE_SLOT_MS = 10_000; export const PREPARATION_MS = 200_000;
export function showcaseSides(roster: ShowcaseFighter[], colors: readonly string[]): [ShowcaseFighter[], ShowcaseFighter[]] // first 4 colours | last 4, roster order within a team; idle-lords never
export function showcaseIndex(count: number, deadlineMs: number, nowMs: number): { index: number; slotStartMs: number } // per Global Constraints; count 0 → index −1
export function showcaseLoadout(f: ShowcaseFighter, viewerTeam: string | null, item: (id: string) => { weaponType?: string } | undefined): { equipment: VisibleEquipment; hands: { main: HandWeaponType | null; off: HandWeaponType | null }; weapon: string | null }
export function prefightRoutine(weapon: HandWeaponType | null, slotStartMs: number, seed: number): (nowMs: number) => AnimationState
```
- Routines (10 s, offsets from the slot start):
  - **Blades:** Kneel/Gather "sharpening" 0–3.6 s, then CombatIdle with practice Attacks at 5.0 s and 7.6 s.
  - **Staff/rod:** Idle, cast ("warming up") 1.5–6 s, then CombatIdle.
  - **Bow:** CombatIdle with shots at 2.5 s and 6.5 s.
  - **Unarmed:** Idle, then Dance from 5 s.
  - `loopOffsetMs` comes from the seed.
- Spec:
  - sides split 20/20 by colour order;
  - index at 137 s left = 6, at 199 s left = 0;
  - past the deadline = 19; 15 fighters → modulo 15;
  - an opponent with main `['greatsword']` gets `mainHand: 'equip_greatsword_t1'` and hides their real gear, while an ally keeps their own gear;
  - the blade routine at slot + 5.1 s plays Attack, at + 1 s plays Gather; the staff routine at + 3 s casts.

### Task 4: Showcase component
**Files:**
- Create `tournament/tournament-showcase.component.ts` and `tournament-showcase.css`.
- Modify `tournament.component.html` (inside the preparation block, after `.prep-teams`, two hosts `side="left|right"`) and `tournament.component.ts` (imports; pass `roster`, `colors`, `deadline`, `viewerTeam`).
- Component behaviour:
  - a 1 s signal clock;
  - computes the current fighter, loadout and routine;
  - `app-character-viewer framing="portrait"` keyed by fighter id, with a CSS fade on change;
  - caption: name, team colour bar, weapon icon (`catalog.item(id)?.icon`).
- Placement: the two boxes sit absolutely at the lobby's bottom-left and bottom-right, height `var(--chat-height)`, beside the chat; they are hidden under 1100 px.
- Spec: the component renders two viewers with the right names for a fake 40-fighter roster at a fixed clock, and none when `phase !== 'preparation'`.
- Verify: Karma tournament specs, prod build, preview screenshot if possible.

### Task 5: Docs, merge
- STATUS entry (E), ARCHITECTURE note (procedural greatsword like the bow; showcase driven by the deadline), commit, merge into local `develop`, no push.
